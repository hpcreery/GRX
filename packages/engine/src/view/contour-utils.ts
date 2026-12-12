import { Contour, Contour_Line_Segment, Surface } from "@grx/artwork-format/shape"
import type { Binary, BoundingBox } from "@grx/artwork-format/types"
import type { PathCmd, VectorDoc, Options as VtracerOptions } from "../contours-vtracer/pkg/vtracer_wasm.js"

export const DEFAULT_TILE_SIZE = 2048
/**
 * 2^28 pixels (16384 x 16384). The stitched mask is only 1 bit per pixel, so the limit that matters is the tracer's
 * working memory inside the wasm module: measured at about 4.8 bytes per pixel (1.5 GB at this size, 2.6 GB at 2^29).
 * At 2^30 pixels it exceeds the 4 GiB a wasm32 module can address and aborts.
 */
export const DEFAULT_MAX_PIXELS = 1 << 28
/** Longest image side, in pixels, when no resolution is requested. */
export const DEFAULT_DIMENSION = 2048

const CUBIC_FLATTEN_TOLERANCE_PX = 0.25
const CUBIC_FLATTEN_MAX_DEPTH = 10

export interface Point2D {
  x: number
  y: number
}

/** A rectangle of the stitched image in pixels. The origin is the top-left corner of the image. */
export interface Tile {
  x: number
  y: number
  width: number
  height: number
}

export interface PlanOptions {
  /** Pixels per world unit. Higher is more accurate and more expensive. Defaults to fitting the longest side in {@link DEFAULT_DIMENSION} pixels. */
  resolution?: number
  /** Upper bound for the stitched image area in pixels. Defaults to {@link DEFAULT_MAX_PIXELS}. */
  maxPixels?: number
  /** Largest tile edge in pixels. Defaults to {@link DEFAULT_TILE_SIZE}. */
  tileSize?: number
}

export interface ContourizePlan {
  /** World coordinate of the image's top-left corner. */
  origin: Point2D
  /** Pixels per world unit. */
  resolution: number
  width: number
  height: number
  /** Size of the framebuffer every tile is rendered into. Tiles on the right/bottom edge may be smaller. */
  tileWidth: number
  tileHeight: number
  tiles: Tile[]
  /** Size of the stitched 1-bit mask in bytes. */
  imageBytes: number
}

/**
 * A stitched 1-bit-per-pixel mask in the PBM/TIFF layout vtracer reads: MSB first, every row starting on a byte
 * boundary, so `data` holds `height * ceil(width / 8)` bytes. A set bit is a filled pixel.
 */
export interface MaskImage {
  data: Uint8Array
  width: number
  height: number
}

export type TraceOptions = Omit<VtracerOptions, "clustering" | "preset">

/**
 * Splits a world-space region into a grid of tiles at the requested resolution.
 * The image is anchored at the top-left (min x, max y) of the bounds and is rounded up to whole pixels.
 * @throws RangeError when the bounds or options are invalid or the image would exceed `maxPixels`
 */
export function planContourization(bounds: BoundingBox, options: PlanOptions = {}): ContourizePlan {
  const { maxPixels = DEFAULT_MAX_PIXELS, tileSize = DEFAULT_TILE_SIZE } = options
  const extentX = bounds.max[0] - bounds.min[0]
  const extentY = bounds.max[1] - bounds.min[1]

  if (![extentX, extentY, bounds.min[0], bounds.max[1]].every(Number.isFinite) || extentX < 0 || extentY < 0 || (extentX === 0 && extentY === 0)) {
    throw new RangeError("Contourization bounds must be finite and have a positive extent")
  }
  if (!Number.isInteger(maxPixels) || maxPixels < 1) throw new RangeError("maxPixels must be a positive integer")
  if (!Number.isInteger(tileSize) || tileSize < 1) throw new RangeError("tileSize must be a positive integer")

  let resolution = options.resolution
  if (resolution === undefined) {
    const dimension = Math.max(1, Math.min(DEFAULT_DIMENSION, Math.floor(Math.sqrt(maxPixels)) - 1))
    resolution = dimension / Math.max(extentX, extentY)
  } else if (!Number.isFinite(resolution) || resolution <= 0) {
    throw new RangeError("resolution must be a positive, finite number of pixels per unit")
  }
  console.log(`Planning contourization with resolution: ${resolution}`)

  // Subtract a tiny epsilon so floating point noise does not add a whole extra pixel.
  const width = Math.max(1, Math.ceil(extentX * resolution - 1e-6))
  const height = Math.max(1, Math.ceil(extentY * resolution - 1e-6))
  if (width * height > maxPixels) {
    const maxResolution = resolution * Math.sqrt(maxPixels / (width * height))
    throw new RangeError(
      `Contourizing at ${resolution} px/unit needs a ${width}x${height} image (${width * height} px), above the ${maxPixels} px limit. ` +
        `Use a resolution of at most ${Math.floor(maxResolution * 0.99 * 1e6) / 1e6} px/unit, a smaller region, or raise maxPixels.`,
    )
  }

  const tileWidth = Math.min(tileSize, width)
  const tileHeight = Math.min(tileSize, height)
  const tiles: Tile[] = []
  for (let y = 0; y < height; y += tileHeight) {
    for (let x = 0; x < width; x += tileWidth) {
      tiles.push({ x, y, width: Math.min(tileWidth, width - x), height: Math.min(tileHeight, height - y) })
    }
  }

  return {
    origin: { x: bounds.min[0], y: bounds.max[1] },
    resolution,
    width,
    height,
    tileWidth,
    tileHeight,
    tiles,
    imageBytes: height * maskStride(width),
  }
}

/** Bytes per row of a packed mask. */
export function maskStride(width: number): number {
  return Math.ceil(width / 8)
}

/** Creates a mask in which every pixel starts out empty. */
export function createMaskImage(width: number, height: number): MaskImage {
  return { data: new Uint8Array(height * maskStride(width)), width, height }
}

/**
 * Copies one rendered tile into the stitched mask, thresholding the alpha channel.
 * @param mask destination image, top-left origin
 * @param tile destination rectangle within `mask`
 * @param pixels RGBA pixels read back from GL for exactly `tile.width x tile.height`, i.e. bottom row first
 * @param alphaThreshold alpha (0-255) at or above which a pixel counts as filled
 */
export function writeTileToMask(mask: MaskImage, tile: Tile, pixels: Uint8Array, alphaThreshold: number): void {
  if (pixels.length < tile.width * tile.height * 4) {
    throw new RangeError(`Tile pixel buffer is too small: expected ${tile.width * tile.height * 4} bytes, got ${pixels.length}`)
  }
  const { data, width } = mask
  const stride = maskStride(width)
  for (let row = 0; row < tile.height; row++) {
    // GL rows run bottom to top; the mask runs top to bottom.
    let source = (tile.height - 1 - row) * tile.width * 4 + 3
    const rowStart = (tile.y + row) * stride
    for (let column = 0, x = tile.x; column < tile.width; column++, x++, source += 4) {
      if (pixels[source] >= alphaThreshold) data[rowStart + (x >> 3)] |= 0x80 >> (x & 7)
    }
  }
}

/** Maps pixel coordinates of the stitched image back to world coordinates. */
export function createPixelToWorld(plan: Pick<ContourizePlan, "origin" | "resolution">): (point: Point2D) => Point2D {
  const { origin, resolution } = plan
  return (point) => ({ x: origin.x + point.x / resolution, y: origin.y - point.y / resolution })
}

/** Where to load the wasm from, as accepted by the web build's init function. */
export type VtracerWasm = BufferSource | WebAssembly.Module | URL | Request | Response | string

interface VtracerModule {
  vectorize_bits(data: Uint8Array, width: number, height: number, options: TraceOptions): VectorDoc
  /** Only the web build has an init function; the Node build instantiates itself when imported. */
  default?: (input?: { module_or_path: VtracerWasm | Promise<VtracerWasm> }) => Promise<unknown>
}

let vtracer: Promise<VtracerModule> | undefined

/**
 * Loads and initializes the vtracer wasm module once.
 * @param wasm optional wasm bytes or module; needed where the default `fetch` of the module URL is unavailable (e.g. Node)
 */
export function loadVtracer(wasm?: VtracerWasm): Promise<VtracerModule> {
  vtracer ??= (async () => {
    const module = (await import("../contours-vtracer/pkg/vtracer_wasm.js")) as unknown as VtracerModule
    if (typeof module.default === "function") await module.default(wasm === undefined ? undefined : { module_or_path: wasm })
    return module
  })().catch((error) => {
    vtracer = undefined
    throw error
  })
  return vtracer
}

/**
 * Traces the filled pixels of a mask. Holes come back as extra subpaths of the shape that contains them.
 * The mask is passed as is, at 1 bit per pixel; vtracer always traces it as a binary image.
 */
export async function traceMask(image: MaskImage, options: TraceOptions = {}): Promise<VectorDoc> {
  const { vectorize_bits } = await loadVtracer()
  try {
    return vectorize_bits(image.data, image.width, image.height, { mode: "polygon", filterSpeckle: 0, ...options })
  } catch (error) {
    // A wasm trap is how running out of memory shows up. Anything else (bad input) already has a readable message.
    if (error instanceof WebAssembly.RuntimeError) {
      throw new Error(
        `vtracer ran out of memory tracing a ${image.width}x${image.height} mask. Lower the resolution or contourize a smaller region.`,
        {
          cause: error,
        },
      )
    }
    throw error
  }
}

function midpoint(first: Point2D, second: Point2D): Point2D {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
}

function squaredDistanceToSegment(point: Point2D, start: Point2D, end: Point2D): number {
  const lineX = end.x - start.x
  const lineY = end.y - start.y
  const lengthSquared = lineX * lineX + lineY * lineY
  const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - start.x) * lineX + (point.y - start.y) * lineY) / lengthSquared))
  const deltaX = point.x - (start.x + projection * lineX)
  const deltaY = point.y - (start.y + projection * lineY)
  return deltaX * deltaX + deltaY * deltaY
}

/** Appends a polyline approximating the cubic to `out`, excluding `start`. Coordinates are pixels, so the tolerance is in pixels. */
function flattenCubic(start: Point2D, control1: Point2D, control2: Point2D, end: Point2D, out: Point2D[], depth = 0): void {
  const toleranceSquared = CUBIC_FLATTEN_TOLERANCE_PX * CUBIC_FLATTEN_TOLERANCE_PX
  if (
    depth >= CUBIC_FLATTEN_MAX_DEPTH ||
    (squaredDistanceToSegment(control1, start, end) <= toleranceSquared && squaredDistanceToSegment(control2, start, end) <= toleranceSquared)
  ) {
    out.push(end)
    return
  }
  const startControl1 = midpoint(start, control1)
  const controls = midpoint(control1, control2)
  const control2End = midpoint(control2, end)
  const left = midpoint(startControl1, controls)
  const right = midpoint(controls, control2End)
  const center = midpoint(left, right)
  flattenCubic(start, startControl1, left, center, out, depth + 1)
  flattenCubic(center, right, control2End, end, out, depth + 1)
}

function assertFinite(point: Point2D): Point2D {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error("vtracer returned a non-finite path coordinate")
  return point
}

/** Removes repeated points, including a trailing point that repeats the start. Returns undefined when no area is left. */
function cleanPolygon(points: Point2D[]): Point2D[] | undefined {
  const cleaned: Point2D[] = []
  for (const point of points) {
    const previous = cleaned[cleaned.length - 1]
    if (!previous || previous.x !== point.x || previous.y !== point.y) cleaned.push(point)
  }
  const first = cleaned[0]
  const last = cleaned[cleaned.length - 1]
  if (cleaned.length > 1 && first.x === last.x && first.y === last.y) cleaned.pop()
  return cleaned.length >= 3 && signedArea(cleaned) !== 0 ? cleaned : undefined
}

function signedArea(points: Point2D[]): number {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    area += current.x * next.y - next.x * current.y
  }
  return area / 2
}

/**
 * Converts vtracer path commands into closed polygons. Cubic segments are flattened because contours only support lines and arcs.
 * @throws Error when the commands draw before a `MoveTo` or contain non-finite coordinates
 */
export function pathCommandsToPolygons(commands: readonly PathCmd[]): Point2D[][] {
  const polygons: Point2D[][] = []
  let current: Point2D[] | undefined
  const finish = (): void => {
    const polygon = current && cleanPolygon(current)
    if (polygon) polygons.push(polygon)
    current = undefined
  }

  for (const command of commands) {
    if (command === "Close") {
      finish()
    } else if ("MoveTo" in command) {
      finish()
      current = [assertFinite(command.MoveTo)]
    } else if (!current) {
      throw new Error("vtracer path draws before MoveTo")
    } else if ("LineTo" in command) {
      current.push(assertFinite(command.LineTo))
    } else {
      const [control1, control2, end] = command.CubicTo
      assertFinite(control1)
      assertFinite(control2)
      flattenCubic(current[current.length - 1], control1, control2, assertFinite(end), current)
    }
  }
  finish()
  return polygons
}

function polygonToContour(polygon: Point2D[], polyType: Binary, toWorld: (point: Point2D) => Point2D): Contour {
  const start = toWorld(polygon[0])
  const contour = new Contour({ poly_type: polyType, xs: start.x, ys: start.y })
  for (let i = 1; i < polygon.length; i++) {
    contour.addSegment(new Contour_Line_Segment(toWorld(polygon[i])))
  }
  // Contours are closed explicitly, like every other producer of surfaces.
  contour.addSegment(new Contour_Line_Segment({ x: start.x, y: start.y }))
  return contour
}

/**
 * Converts a traced document into surfaces: every shape becomes one surface whose outer boundary is an island contour
 * and whose remaining subpaths are hole contours.
 * The outer boundary is the subpath with the largest area, so the result does not depend on winding or subpath order.
 * @param toWorld maps the document's pixel coordinates to world coordinates
 */
export function vectorDocToSurfaces(doc: VectorDoc, toWorld: (point: Point2D) => Point2D): Surface[] {
  const surfaces: Surface[] = []
  for (const shape of doc.shapes) {
    const polygons = shape.path.subpaths.flatMap((subpath) => pathCommandsToPolygons(subpath.commands))
    if (polygons.length === 0) continue

    let outer = 0
    let outerArea = Math.abs(signedArea(polygons[0]))
    for (let i = 1; i < polygons.length; i++) {
      const area = Math.abs(signedArea(polygons[i]))
      if (area > outerArea) {
        outer = i
        outerArea = area
      }
    }

    const surface = new Surface({ polarity: 1, index: surfaces.length })
    surface.addContour(polygonToContour(polygons[outer], 1, toWorld))
    polygons.forEach((polygon, i) => {
      if (i !== outer) surface.addContour(polygonToContour(polygon, 0, toWorld))
    })
    surfaces.push(surface)
  }
  return surfaces
}
