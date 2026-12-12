import type { Surface } from "@grx/artwork-format/shape"
import type { BoundingBox } from "@grx/artwork-format/types"
import { mat3, type mat4, type vec2, vec4 } from "gl-matrix"
import type REGL from "regl"
import { defaultViewSettings, settings } from "../settings"
import { SNAP_MODES_MAP } from "../types"
import { MacroShaderCollection } from "./buffer-collections"
import {
  type ContourizePlan,
  createMaskImage,
  createPixelToWorld,
  DEFAULT_TILE_SIZE,
  type MaskImage,
  type PlanOptions,
  planContourization,
  type TraceOptions,
  traceMask,
  vectorDocToSurfaces,
  writeTileToMask,
} from "./contour-utils"
import { ShapeRenderer, type ShapeRendererProps } from "./shape-renderer"
import type { DrawWorldContext } from "./view"

export type ContourizerProps = ShapeRendererProps

export interface ContourizeOptions extends PlanOptions {
  /** World-space region to contourize. Defaults to the bounding box of the artwork. */
  bounds?: BoundingBox
  /** Coverage (0 exclusive to 1 inclusive) a pixel needs to count as filled. Defaults to 0.5. */
  threshold?: number
  /** Options passed through to vtracer. */
  trace?: TraceOptions
  /** Aborts between tiles. */
  signal?: AbortSignal
}

interface TileProps {
  framebuffer: REGL.Framebuffer2D
  matrix: mat3
  inverseMatrix: mat3
  resolution: vec2
  zoom: number
  position: vec2
}

interface TileUniforms {
  u_Transform: mat3
  u_InverseTransform: mat3
  u_Transform3D: mat4
  u_ZOffset: number
  u_Perspective3D: boolean
  u_Resolution: vec2
  u_PixelSize: number
  u_OutlineMode: boolean
  u_SkeletonMode: boolean
  u_SnapMode: number
  u_PointerPosition: vec2
  u_PointerDown: boolean
  u_QueryMode: boolean
  u_Time: number
  u_Color: vec4
}

interface TileAttributes {
  a_Vertex_Position: vec2[]
}

/**
 * Converts artwork into surfaces: the artwork is rasterized into a binary mask, which is traced into polygons.
 *
 * The mask is rendered one fixed-size tile at a time and stitched into a single 1-bit-per-pixel buffer before tracing, so
 * the accuracy (`resolution`, in pixels per world unit) is not limited by the GPU's framebuffer size and the GPU memory
 * in use stays at one tile. The stitched mask is tiny; what grows with the image area is the tracer's own working memory
 * inside wasm. Use {@link Contourizer.plan} to inspect the image size before running, and `maxPixels` to cap it.
 */
export class Contourizer extends ShapeRenderer {
  private drawTile: REGL.DrawCommand<REGL.DefaultContext, TileProps>

  constructor(props: ContourizerProps) {
    super(props)

    const viewSettings = { ...defaultViewSettings, OUTLINE_MODE: false, SKELETON_MODE: false }
    const identity3D = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    const prop = <K extends keyof TileProps>(name: K): REGL.DynamicVariable<TileProps[K]> => this.regl.prop<TileProps, K>(name)

    this.drawTile = this.regl<TileUniforms, TileAttributes, TileProps, DrawWorldContext, REGL.DefaultContext>({
      context: {
        viewSettings,
        transformMatrix: prop("matrix"),
        transform: (_context, props) => ({
          viewBox: { x: 0, y: 0, width: props.resolution[0], height: props.resolution[1] },
          zoom: props.zoom,
          position: props.position,
          velocity: [0, 0],
          dragging: false,
          rotation: [0, 0],
        }),
        resolution: prop("resolution"),
        zOffset: 0,
        preRender: undefined,
      },
      framebuffer: prop("framebuffer"),
      viewport: (_context, props) => ({ x: 0, y: 0, width: props.resolution[0], height: props.resolution[1] }),
      scissor: { enable: false },
      depth: { enable: true, mask: true, func: "greater", range: [0, 1] },
      cull: { enable: false, face: "front" },
      uniforms: {
        u_Transform: prop("matrix"),
        u_InverseTransform: prop("inverseMatrix"),
        u_Transform3D: identity3D,
        u_ZOffset: 0,
        u_Perspective3D: false,
        u_Resolution: prop("resolution"),
        // Coverage is thresholded, so a wide anti-aliasing band (2 in the viewer) would only bias edges outward.
        u_PixelSize: 1,
        u_OutlineMode: false,
        u_SkeletonMode: false,
        u_SnapMode: SNAP_MODES_MAP[settings.SNAP_MODE],
        u_PointerPosition: [0, 0],
        u_PointerDown: false,
        u_QueryMode: false,
        u_Time: 0,
        u_Color: vec4.fromValues(1, 1, 1, 1),
      },
      attributes: {
        a_Vertex_Position: [
          [-1, -1],
          [+1, -1],
          [-1, +1],
          [+1, +1],
          [-1, +1],
          [+1, -1],
        ],
      },
      primitive: "triangles",
      count: 6,
      offset: 0,
    })
  }

  /**
   * Works out the image and tile layout for the given options without rendering anything.
   * @returns undefined when there is nothing to contourize: no bounds were given and the artwork is empty
   * @throws RangeError when the options are invalid or the image would exceed `maxPixels`
   */
  public plan(options: ContourizeOptions = {}): ContourizePlan | undefined {
    const bounds = options.bounds ?? this.getBoundingBox()
    if (!options.bounds && !Number.isFinite(bounds.min[0] + bounds.min[1] + bounds.max[0] + bounds.max[1])) return undefined
    const { limits } = this.regl
    const maxTileSize = Math.min(limits.maxTextureSize, limits.maxRenderbufferSize, ...limits.maxViewportDims)
    return planContourization(bounds, { ...options, tileSize: Math.min(options.tileSize ?? DEFAULT_TILE_SIZE, maxTileSize) })
  }

  /**
   * Renders the artwork tile by tile and stitches the result into one 1-bit-per-pixel mask in which a set bit is a filled pixel.
   * Only one tile-sized framebuffer exists at a time, and it is released before returning.
   */
  public rasterize(plan: ContourizePlan, options: Pick<ContourizeOptions, "threshold" | "signal"> = {}): MaskImage {
    const { threshold = 0.5, signal } = options
    if (!(threshold > 0 && threshold <= 1)) throw new RangeError("threshold must be greater than 0 and at most 1")
    const alphaThreshold = Math.max(1, Math.round(threshold * 255))

    // Uploads to the GPU are debounced; make sure the artwork is current before rendering it.
    this.shapeShaderAttachments.flush()
    MacroShaderCollection.flush()
    const mask = createMaskImage(plan.width, plan.height)
    const scratch = new Uint8Array(plan.tileWidth * plan.tileHeight * 4)
    const framebuffer = this.regl.framebuffer({ width: plan.tileWidth, height: plan.tileHeight, depth: true })
    try {
      for (const tile of plan.tiles) {
        console.log(`Rendering tile: ${tile.x}, ${tile.y}, ${tile.width}x${tile.height}`)
        signal?.throwIfAborted()
        this.renderTile(framebuffer, plan, tile)
        const pixels = scratch.subarray(0, tile.width * tile.height * 4)
        // The image's top rows are the framebuffer's top rows, which GL addresses from the bottom.
        this.regl.read({ framebuffer, x: 0, y: plan.tileHeight - tile.height, width: tile.width, height: tile.height, data: pixels })
        writeTileToMask(mask, tile, pixels, alphaThreshold)
      }
    } finally {
      framebuffer.destroy()
    }
    return mask
  }

  /**
   * Converts the artwork to surfaces. Each connected filled region becomes one surface, with holes as hole contours.
   * Coordinates are in the artwork's world units and accurate to roughly one pixel at the chosen `resolution`.
   */
  public async contourize(options: ContourizeOptions = {}): Promise<Surface[]> {
    const plan = this.plan(options)
    if (!plan) return []
    // The mask goes out of scope as soon as tracing is done, before the traced document is converted.
    const doc = await this.trace(plan, options)
    return vectorDocToSurfaces(doc, createPixelToWorld(plan))
  }

  private trace(plan: ContourizePlan, options: ContourizeOptions): ReturnType<typeof traceMask> {
    return traceMask(this.rasterize(plan, options), options.trace)
  }

  private renderTile(framebuffer: REGL.Framebuffer2D, plan: ContourizePlan, tile: { x: number; y: number }): void {
    const zoom = plan.resolution
    // Maps world coordinates so the tile's top-left pixel lands on the framebuffer's top-left pixel.
    const position: vec2 = [-plan.origin.x * zoom - tile.x, plan.origin.y * zoom - tile.y]
    const matrix = mat3.projection(mat3.create(), plan.tileWidth, plan.tileHeight)
    mat3.translate(matrix, matrix, position)
    mat3.scale(matrix, matrix, [zoom, -zoom])
    const inverseMatrix = mat3.invert(mat3.create(), matrix)
    if (!inverseMatrix) throw new Error("Tile transform is not invertible")

    // Datums are annotations, not artwork.
    const showDatums = settings.SHOW_DATUMS
    settings.SHOW_DATUMS = false
    try {
      this.drawTile({ framebuffer, matrix, inverseMatrix, resolution: [plan.tileWidth, plan.tileHeight], zoom, position }, () => {
        this.regl.clear({ framebuffer, color: [0, 0, 0, 0], depth: 0 })
        this.render()
      })
    } finally {
      settings.SHOW_DATUMS = showDatums
    }
  }
}
