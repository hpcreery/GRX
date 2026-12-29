import type { Units } from "@grx/artwork-format/types"
import type { vec4 } from "gl-matrix"
import { ColorBlend, SnapMode } from "./types"

export interface MeasurementSettings {
  units: Units
}

export const measurementSettings: MeasurementSettings = {
  units: "mm",
}

// GENERAL SETTINGS
export interface RenderSettings {
  FPS: number
  MSPFRAME: number
  SNAP_MODE: SnapMode
  COLOR_BLEND: ColorBlend
  BACKGROUND_COLOR: vec4
  ZOOM_TO_CURSOR: boolean
  SHOW_DATUMS: boolean
}

export const settings: RenderSettings = {
  MSPFRAME: 1000 / 60,
  get FPS(): number {
    return 1000 / this.MSPFRAME
  },
  set FPS(value: number) {
    this.MSPFRAME = 1000 / value
  },
  SNAP_MODE: SnapMode.OFF,
  COLOR_BLEND: ColorBlend.CONTRAST,
  BACKGROUND_COLOR: [0, 0, 0, 0],
  ZOOM_TO_CURSOR: true,
  SHOW_DATUMS: false,
}

// VIEW SETTINGS
export interface ViewSettings {
  MAX_ZOOM: number
  MIN_ZOOM: number
  ENABLE_3D: boolean
  PERSPECTIVE_3D: boolean
  OUTLINE_MODE: boolean
  SKELETON_MODE: boolean
  /** Render layers as a stack of slices so they appear extruded in 3D. */
  LAYER_EXTRUSION: boolean
}

export const defaultViewSettings: ViewSettings = {
  MAX_ZOOM: 10000,
  MIN_ZOOM: 0.0001,
  ENABLE_3D: false,
  PERSPECTIVE_3D: true,
  OUTLINE_MODE: false,
  SKELETON_MODE: false,
  LAYER_EXTRUSION: true,
}

// GRID SETTINGS
export interface GridSettings {
  enabled: boolean
  color: vec4
  spacing_x: number
  spacing_y: number
  offset_x: number
  offset_y: number
  _type: number
  type: "dots" | "lines"
}

export const gridSettings: GridSettings = {
  enabled: true,
  color: [0.5, 0.5, 0.5, 1.0],
  spacing_x: 1,
  spacing_y: 1,
  offset_x: 0,
  offset_y: 0,
  _type: 0,
  get type(): "dots" | "lines" {
    return this._type === 0 ? "dots" : "lines"
  },
  set type(value: "dots" | "lines") {
    switch (value) {
      case "dots":
        this._type = 0
        break
      case "lines":
        this._type = 1
        break
      default:
        this._type = 0
    }
  },
}

// ORIGIN SETTINGS
export interface OriginRenderProps {
  enabled: boolean
}

export const origin: OriginRenderProps = {
  enabled: true,
}

export const dpr: number = 1
