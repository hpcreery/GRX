import { existsSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import type { Contour, Surface } from "@grx/artwork-format/shape"
import type { BoundingBox } from "@grx/artwork-format/types"
import { describe, expect, it } from "vitest"
import type { PathCmd, VectorDoc } from "../contours-vtracer/pkg/vtracer_wasm.js"
import {
  type ContourizePlan,
  createMaskImage,
  createPixelToWorld,
  DEFAULT_DIMENSION,
  loadVtracer,
  type MaskImage,
  maskStride,
  pathCommandsToPolygons,
  planContourization,
  traceMask,
  vectorDocToSurfaces,
  writeTileToMask,
} from "./contour-utils"

const bounds = (minX: number, minY: number, maxX: number, maxY: number): BoundingBox => ({ min: [minX, minY], max: [maxX, maxY] })

const move = (x: number, y: number): PathCmd => ({ MoveTo: { x, y } })
const line = (x: number, y: number): PathCmd => ({ LineTo: { x, y } })
const square = (x: number, y: number, size: number): PathCmd[] => [
  move(x, y),
  line(x + size, y),
  line(x + size, y + size),
  line(x, y + size),
  "Close",
]
const doc = (...shapes: PathCmd[][][]): VectorDoc => ({
  width: 0,
  height: 0,
  shapes: shapes.map((subpaths) => ({
    paint: { Solid: { r: 0, g: 0, b: 0, a: 255 } },
    path: { subpaths: subpaths.map((commands) => ({ commands })) },
  })),
})
const identity = (point: { x: number; y: number }): { x: number; y: number } => point

function contourPoints(contour: Contour): { x: number; y: number }[] {
  return [{ x: contour.xs, y: contour.ys }, ...contour.segments.map((segment) => ({ x: segment.x, y: segment.y }))]
}

function contourArea(contour: Contour): number {
  const points = contourPoints(contour)
  let area = 0
  for (let i = 0; i < points.length - 1; i++) area += points[i].x * points[i + 1].y - points[i + 1].x * points[i].y
  return Math.abs(area / 2)
}

/** Island area minus hole area. */
function surfaceArea(surface: Surface): number {
  return surface.contours.reduce((total, contour) => total + (contour.poly_type === 1 ? 1 : -1) * contourArea(contour), 0)
}

describe("planContourization", () => {
  it("covers the image with non-overlapping tiles, including smaller edge tiles", () => {
    const plan = planContourization(bounds(0, 0, 25, 13), { resolution: 10, tileSize: 100 })
    expect([plan.width, plan.height]).toEqual([250, 130])
    expect([plan.tileWidth, plan.tileHeight]).toEqual([100, 100])
    expect(plan.tiles).toHaveLength(3 * 2)

    const covered = new Uint8Array(plan.width * plan.height)
    for (const tile of plan.tiles) {
      expect(tile.x + tile.width).toBeLessThanOrEqual(plan.width)
      expect(tile.y + tile.height).toBeLessThanOrEqual(plan.height)
      for (let y = tile.y; y < tile.y + tile.height; y++) {
        for (let x = tile.x; x < tile.x + tile.width; x++) covered[y * plan.width + x]++
      }
    }
    expect(covered.every((count) => count === 1)).toBe(true)
  })

  it("renders small images as a single tile of exactly the image size", () => {
    const plan = planContourization(bounds(0, 0, 3, 2), { resolution: 10, tileSize: 1024 })
    expect(plan.tiles).toEqual([{ x: 0, y: 0, width: 30, height: 20 }])
    expect([plan.tileWidth, plan.tileHeight]).toEqual([30, 20])
  })

  it("anchors the image at the top-left of the bounds and does not add pixels for floating point noise", () => {
    const plan = planContourization(bounds(-2, 5, 8.1, 7), { resolution: 10 })
    expect(plan.origin).toEqual({ x: -2, y: 7 })
    expect(plan.width).toBe(101)
    expect(plan.height).toBe(20)
    // 1 bit per pixel, rows padded to whole bytes
    expect(plan.imageBytes).toBe(13 * 20)
  })

  it("defaults to fitting the longest side in the default dimension", () => {
    const plan = planContourization(bounds(0, 0, 400, 100))
    expect(plan.width).toBe(DEFAULT_DIMENSION)
    expect(plan.height).toBe(DEFAULT_DIMENSION / 4)
    expect(plan.resolution).toBeCloseTo(DEFAULT_DIMENSION / 400)
  })

  it("never plans a default image above maxPixels", () => {
    const plan = planContourization(bounds(0, 0, 10, 10), { maxPixels: 5000 })
    expect(plan.width * plan.height).toBeLessThanOrEqual(5000)
  })

  it("rejects images above maxPixels and suggests a workable resolution", () => {
    const options = { resolution: 100, maxPixels: 1_000_000 }
    let message = ""
    try {
      planContourization(bounds(0, 0, 100, 100), options)
    } catch (error) {
      expect(error).toBeInstanceOf(RangeError)
      message = (error as Error).message
    }
    const suggested = Number(/at most ([\d.]+) px\/unit/.exec(message)?.[1])
    expect(suggested).toBeGreaterThan(0)
    const plan = planContourization(bounds(0, 0, 100, 100), { ...options, resolution: suggested })
    expect(plan.width * plan.height).toBeLessThanOrEqual(options.maxPixels)
  })

  it.each([
    ["non-finite bounds", bounds(0, 0, Number.POSITIVE_INFINITY, 1), {}],
    ["inverted bounds", bounds(1, 0, 0, 1), {}],
    ["empty bounds", bounds(1, 1, 1, 1), {}],
    ["zero resolution", bounds(0, 0, 1, 1), { resolution: 0 }],
    ["fractional tile size", bounds(0, 0, 1, 1), { tileSize: 10.5 }],
  ])("rejects %s", (_name, box, options) => {
    expect(() => planContourization(box, options)).toThrow(RangeError)
  })
})

describe("writeTileToMask", () => {
  /** Reads the packed mask back as rows of "#" (filled) and "." (empty). */
  const picture = (mask: MaskImage): string[] =>
    Array.from({ length: mask.height }, (_, y) =>
      Array.from({ length: mask.width }, (_, x) => ((mask.data[y * maskStride(mask.width) + (x >> 3)] >> (7 - (x & 7))) & 1 ? "#" : ".")).join(""),
    )

  it("packs rows MSB first and pads them to whole bytes", () => {
    const mask = createMaskImage(10, 2)
    expect(mask.data).toHaveLength(2 * 2)
    // One pixel at the very start and one at the very end of each row.
    const tile = { x: 0, y: 0, width: 10, height: 2 }
    const pixels = new Uint8Array(10 * 2 * 4)
    for (const [column, row] of [
      [0, 0],
      [9, 0],
      [0, 1],
      [9, 1],
    ])
      pixels[((1 - row) * 10 + column) * 4 + 3] = 255
    writeTileToMask(mask, tile, pixels, 128)
    expect(Array.from(mask.data)).toEqual([0b10000000, 0b01000000, 0b10000000, 0b01000000])
  })

  it("flips GL's bottom-up rows, thresholds alpha and places the tile at its offset", () => {
    const mask = createMaskImage(11, 4)
    const tile = { x: 6, y: 1, width: 3, height: 2 }
    // Bottom row first: the bottom row is fully opaque, the top row only has its middle pixel at the threshold.
    const alpha = [255, 255, 255, 0, 128, 127]
    const pixels = new Uint8Array(alpha.flatMap((a) => [10, 20, 30, a]))
    writeTileToMask(mask, tile, pixels, 128)

    expect(picture(mask)).toEqual(["...........", ".......#...", "......###..", "..........."])
  })

  it("leaves pixels that are already set alone", () => {
    const mask = createMaskImage(8, 1)
    writeTileToMask(mask, { x: 0, y: 0, width: 4, height: 1 }, new Uint8Array([0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 128)
    writeTileToMask(mask, { x: 4, y: 0, width: 4, height: 1 }, new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0]), 128)
    expect(picture(mask)).toEqual(["#.....#."])
  })

  it("rejects pixel buffers that are too small", () => {
    expect(() => writeTileToMask(createMaskImage(4, 4), { x: 0, y: 0, width: 2, height: 2 }, new Uint8Array(15), 128)).toThrow(RangeError)
  })
})

describe("pathCommandsToPolygons", () => {
  it("drops repeated points, including a closing point equal to the start", () => {
    const [polygon] = pathCommandsToPolygons([move(0, 0), line(4, 0), line(4, 0), line(4, 4), line(0, 0), "Close"])
    expect(polygon).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
    ])
  })

  it("drops polygons without area", () => {
    expect(pathCommandsToPolygons([move(0, 0), line(5, 0), "Close"])).toEqual([])
    expect(pathCommandsToPolygons([move(0, 0), line(5, 5), line(10, 10), "Close"])).toEqual([])
  })

  it("starts a new polygon on every MoveTo", () => {
    const polygons = pathCommandsToPolygons([...square(0, 0, 2).slice(0, -1), ...square(10, 10, 2)])
    expect(polygons).toHaveLength(2)
  })

  it("flattens cubics to within a quarter pixel", () => {
    // Four cubics approximating a circle of radius 100 centered on the origin.
    const k = 0.5522847498 * 100
    const circle: PathCmd[] = [
      move(100, 0),
      {
        CubicTo: [
          { x: 100, y: k },
          { x: k, y: 100 },
          { x: 0, y: 100 },
        ],
      },
      {
        CubicTo: [
          { x: -k, y: 100 },
          { x: -100, y: k },
          { x: -100, y: 0 },
        ],
      },
      {
        CubicTo: [
          { x: -100, y: -k },
          { x: -k, y: -100 },
          { x: 0, y: -100 },
        ],
      },
      {
        CubicTo: [
          { x: k, y: -100 },
          { x: 100, y: -k },
          { x: 100, y: 0 },
        ],
      },
      "Close",
    ]
    const [polygon] = pathCommandsToPolygons(circle)
    expect(polygon.length).toBeGreaterThan(16)
    for (const point of polygon) expect(Math.abs(Math.hypot(point.x, point.y) - 100)).toBeLessThan(0.3)
  })

  it("rejects drawing before MoveTo and non-finite coordinates", () => {
    expect(() => pathCommandsToPolygons([line(1, 1)])).toThrow(/MoveTo/)
    expect(() => pathCommandsToPolygons([move(0, 0), line(Number.NaN, 1)])).toThrow(/non-finite/)
  })
})

describe("vectorDocToSurfaces", () => {
  it("makes the largest subpath the island and the rest holes, whatever the order", () => {
    for (const subpaths of [
      [square(0, 0, 10), square(2, 2, 3)],
      [square(2, 2, 3), square(0, 0, 10)],
    ]) {
      const [surface, ...rest] = vectorDocToSurfaces(doc(subpaths), identity)
      expect(rest).toHaveLength(0)
      expect(surface.polarity).toBe(1)
      expect(surface.contours.map((contour) => contour.poly_type)).toEqual([1, 0])
      expect(surface.contours.map(contourArea)).toEqual([100, 9])
    }
  })

  it("closes every contour explicitly", () => {
    const [surface] = vectorDocToSurfaces(doc([square(1, 1, 4)]), identity)
    const [contour] = surface.contours
    expect(contour.segments).toHaveLength(4)
    expect(contour.segments.at(-1)).toMatchObject({ x: contour.xs, y: contour.ys })
  })

  it("maps pixels to world with the plan's origin and resolution, flipping y", () => {
    const plan = planContourization(bounds(10, 50, 20, 60), { resolution: 4 })
    const [surface] = vectorDocToSurfaces(doc([square(0, 0, 8)]), createPixelToWorld(plan))
    expect(surface.contours[0].xs).toBe(10)
    expect(surface.contours[0].ys).toBe(60)
    expect(contourPoints(surface.contours[0]).map(({ x, y }) => [x, y])).toEqual([
      [10, 60],
      [12, 60],
      [12, 58],
      [10, 58],
      [10, 60],
    ])
  })

  it("skips shapes that have no usable area and numbers the surfaces it keeps", () => {
    const surfaces = vectorDocToSurfaces(doc([[move(0, 0), line(1, 1), "Close"]], [square(0, 0, 5)], [square(9, 9, 5)]), identity)
    expect(surfaces.map((surface) => surface.index)).toEqual([0, 1])
  })
})

// The wasm package is a build artifact (git-ignored), so the end-to-end tests only run where it has been built.
const wasmUrl = new URL("../contours-vtracer/pkg/vtracer_wasm_bg.wasm", import.meta.url)

describe.skipIf(!existsSync(fileURLToPath(wasmUrl)))("contourization pipeline (vtracer wasm)", () => {
  const RESOLUTION = 2
  const SIZE = 96
  // World region whose top-left is (10, 100); with 2 px/unit that is a 96x96 image.
  const region = bounds(10, 100 - SIZE / RESOLUTION, 10 + SIZE / RESOLUTION, 100)

  // Ring [10,70)^2 with a [30,50)^2 hole, a pad inside that hole, and a lone island in the corner.
  const filled = (x: number, y: number): boolean => {
    const ring = x >= 10 && x < 70 && y >= 10 && y < 70 && !(x >= 30 && x < 50 && y >= 30 && y < 50)
    const pad = x >= 36 && x < 44 && y >= 36 && y < 44
    const island = x >= 80 && x < 90 && y >= 80 && y < 90
    return ring || pad || island
  }

  /** Stitches the mask tile by tile, in the order and orientation GL's readPixels returns them. */
  function renderMask(tileSize: number): { plan: ContourizePlan; mask: MaskImage } {
    const plan = planContourization(region, { resolution: RESOLUTION, tileSize })
    const mask = createMaskImage(plan.width, plan.height)
    for (const tile of plan.tiles) {
      const pixels = new Uint8Array(tile.width * tile.height * 4)
      for (let row = 0; row < tile.height; row++) {
        for (let column = 0; column < tile.width; column++) {
          const glRow = tile.height - 1 - row
          pixels[(glRow * tile.width + column) * 4 + 3] = filled(tile.x + column, tile.y + row) ? 255 : 0
        }
      }
      writeTileToMask(mask, tile, pixels, 128)
    }
    return { plan, mask }
  }

  async function contourize(tileSize: number, mode: "pixel" | "polygon"): Promise<Surface[]> {
    await loadVtracer(readFileSync(fileURLToPath(wasmUrl)))
    const { plan, mask } = renderMask(tileSize)
    return vectorDocToSurfaces(await traceMask(mask, { mode }), createPixelToWorld(plan))
  }

  it("turns islands, holes and nested pads into surfaces with exact world coordinates", async () => {
    const surfaces = await contourize(1024, "pixel")
    expect(surfaces).toHaveLength(3)

    const ring = surfaces.find((surface) => surface.contours.length === 2)
    const [pad, island] = surfaces.filter((surface) => surface !== ring).sort((a, b) => surfaceArea(a) - surfaceArea(b))
    if (!ring) throw new Error("expected a ring surface")
    // Pixel areas divided by RESOLUTION^2.
    expect(surfaceArea(ring)).toBeCloseTo((60 * 60 - 20 * 20) / RESOLUTION ** 2, 6)
    expect(ring.contours.map((contour) => contour.poly_type)).toEqual([1, 0])
    expect(contourArea(ring.contours[1])).toBeCloseTo((20 * 20) / RESOLUTION ** 2, 6)
    expect(surfaceArea(pad)).toBeCloseTo((8 * 8) / RESOLUTION ** 2, 6)
    expect(surfaceArea(island)).toBeCloseTo((10 * 10) / RESOLUTION ** 2, 6)

    const xs = contourPoints(ring.contours[0]).map((point) => point.x)
    const ys = contourPoints(ring.contours[0]).map((point) => point.y)
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([10 + 10 / RESOLUTION, 10 + 70 / RESOLUTION])
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([100 - 70 / RESOLUTION, 100 - 10 / RESOLUTION])
  })

  it("gives the same result however the image is cut into tiles", async () => {
    const reference = await contourize(1024, "pixel")
    for (const tileSize of [96, 50, 32, 7]) {
      const surfaces = await contourize(tileSize, "pixel")
      expect(JSON.stringify(surfaces)).toBe(JSON.stringify(reference))
    }
  })

  it("keeps polygon mode close to the exact area", async () => {
    const exact = (await contourize(1024, "pixel")).reduce((total, surface) => total + surfaceArea(surface), 0)
    const approximate = (await contourize(32, "polygon")).reduce((total, surface) => total + surfaceArea(surface), 0)
    expect(Math.abs(approximate - exact) / exact).toBeLessThan(0.02)
  })
})
