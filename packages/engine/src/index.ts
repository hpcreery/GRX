import * as Comlink from "comlink"
// import type { DataInterface } from "./data/interface"
// import cozetteFont from "./data/shape/text/cozette/CozetteVector.ttf?url"
import cozetteFont from "./data/shape/text/cozette/CozetteVector.ttf?arraybuffer"
import { fontInfo as cozetteFontInfo } from "./data/shape/text/cozette/font"
import type { Engine, EngineInterface, QuerySelection } from "./engine"
import EngineWorker from "./engine?worker&inline"
import { PointerMode } from "./types"
import { scaleDOMRect, UID } from "./utils"

export * as constants from "./constants"
export * as data from "./data"
export * as engine from "./engine"
export * as settings from "./settings"
export * as types from "./types"
export * as utils from "./utils"
export * as transform from "./view/shape-transform"

export interface RenderEngineFrontendConfig {
  container?: HTMLElement
  attributes?: WebGLContextAttributes | undefined
}

interface PointerCoordinates {
  x: number
  y: number
}

export interface PointerSettings {
  mode: PointerMode
}

export interface CanvasSettings {
  hidpi: boolean
  dpr: number
}

export const PointerEvents = {
  POINTER_DOWN: "pointerdown",
  POINTER_UP: "pointerup",
  POINTER_MOVE: "pointermove",
  POINTER_HOVER: "pointerhover",
  POINTER_SELECT: "pointerselect",
} as const

export type PointerEvent = CustomEvent<PointerCoordinates>

export class Renderer {
  public pointerSettings: PointerSettings = new Proxy(
    {
      mode: PointerMode.MOVE,
    },
    {
      set: (target, name, value): boolean => {
        if (name === "mode") {
          this.managedViews.forEach((viewElement) => {
            if (value === PointerMode.MOVE) viewElement.style.cursor = "grab"
            if (value === PointerMode.SELECT) viewElement.style.cursor = "crosshair"
            if (value === PointerMode.MEASURE) {
              viewElement.style.cursor = "crosshair"
              // this.settings.SHOW_DATUMS = true
              this.engine.interface.update_engine_settings({ SHOW_DATUMS: true })
            }
          })
        }
        Reflect.set(target, name, value)
        return true
      },
    },
  )

  public canvasSettings: CanvasSettings = new Proxy(
    {
      hidpi: false,

      get dpr(): number {
        return this.hidpi ? window.devicePixelRatio : 1
      },
    },
    {
      set: (target, name, value): boolean => {
        Reflect.set(target, name, value)
        if (name === "hidpi") {
          this.resize()
        }
        this.sendFontData()
        return true
      },
    },
  )

  public canvasGL: HTMLCanvasElement
  public managedViews: HTMLElement[] = []
  public readonly CONTAINER: HTMLElement

  public pointer: EventTarget = new EventTarget()
  private pointerCache: globalThis.PointerEvent[] = []
  private previousPointerEvent: { event: globalThis.PointerEvent; time: number } | null = null

  private engineWorker: Worker
  public engine: Comlink.Remote<typeof Engine>
  public interface: Comlink.Remote<typeof EngineInterface>

  constructor({ container, attributes }: RenderEngineFrontendConfig) {
    if (container == null) {
      container = this.createContainer()
    }
    this.CONTAINER = container

    this.canvasGL = this.createCanvas()

    const offscreenCanvasGL = this.canvasGL.transferControlToOffscreen()

    this.engineWorker = new EngineWorker()
    this.engine = Comlink.wrap<typeof Engine>(this.engineWorker)
    this.engine
      .init(Comlink.transfer(offscreenCanvasGL, [offscreenCanvasGL]), {
        attributes,
        container: this.CONTAINER.getBoundingClientRect(),
      })
      .then(() => {
        this.resize()
      })
    this.interface = this.engine.interface

    this.sendFontData()
    new ResizeObserver(() => this.resize()).observe(this.CONTAINER)
    this.engine.render()
    this.pollViews()
  }

  public addManagedView(view: HTMLElement, attributes: { project: string; step: string }): string {
    const { project, step } = attributes
    let id = UID()
    if (view.id == null || view.id === "") {
      view.id = id
    } else {
      id = view.id
    }
    this.managedViews.push(view)
    this.engine.interface.create_view(id, project, step, scaleDOMRect(view.getBoundingClientRect(), this.canvasSettings.dpr))
    this.addControls(view)
    return id
  }

  private createContainer(): HTMLElement {
    const container = document.createElement("div")
    container.style.cursor = "auto"
    container.style.top = "0px"
    container.style.left = "0px"
    container.style.width = "100vw"
    container.style.height = "100vh"
    container.style.pointerEvents = "none"
    container.style.position = "absolute"
    document.body.append(container)
    return container
  }

  public removeManagedView(view: HTMLElement): void {
    this.managedViews.splice(this.managedViews.indexOf(view), 1)
  }

  public async onLoad(callback: () => void): Promise<void> {
    await this.engine.onLoad()
    callback()
  }

  private createCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas")
    const dpr = this.canvasSettings.dpr
    const width = this.CONTAINER.clientWidth
    const height = this.CONTAINER.clientHeight

    // Set physical pixel dimensions for HiDPI (before transferControlToOffscreen)
    canvas.width = width * dpr
    canvas.height = height * dpr

    // Set CSS display size
    canvas.style.width = `${String(width)}px`
    canvas.style.height = `${String(height)}px`
    canvas.style.position = "absolute"
    canvas.style.top = "0px"
    canvas.style.left = "0px"
    canvas.style.pointerEvents = "none"
    canvas.style.zIndex = "0"
    this.CONTAINER.appendChild(canvas)
    return canvas
  }

  private resize(): void {
    const { width, height } = this.CONTAINER.getBoundingClientRect()

    this.canvasGL.style.width = `${String(width)}px`
    this.canvasGL.style.height = `${String(height)}px`
    // Only update engine bounding box and DPR - engine will resize offscreen canvas
    this.engine.interface.update_engine_bounding_box(scaleDOMRect(this.CONTAINER.getBoundingClientRect(), this.canvasSettings.dpr))

    this.managedViews.forEach((node) => {
      this.engine.interface.update_view_box_from_dom_rect(node.id, scaleDOMRect(node.getBoundingClientRect(), this.canvasSettings.dpr))
    })
  }

  public async pollViews(): Promise<void> {
    this.resize()
    requestAnimationFrame(() => this.pollViews())
  }

  private async addControls(element: HTMLElement): Promise<void> {
    if (!element.id) {
      throw new Error("Element must have a 'id' attribute")
    }
    const engine = this.engine
    const sendPointerEvent = async (mouse: MouseEvent, event_type: (typeof PointerEvents)[keyof typeof PointerEvents]): Promise<void> => {
      const [x, y] = await getMouseWorldCoordinates(mouse)
      this.pointer.dispatchEvent(
        new CustomEvent<PointerCoordinates>(event_type, {
          detail: { x, y },
        }),
      )
    }

    /**
     * Get mouse coordinates relative to the canvas. These are not true canvas coordinates, as the y axis is flipped.
     * @param e MouseEvent
     * @returns [x, y] coordinates relative to the canvas. Y axis is flipped. [0,0] is bottom-left corner. Similar to WebGL coordinates.
     */
    const getMouseCanvasCoordinates = (e: MouseEvent): [number, number] => {
      // Get the mouse position relative to the canvas
      const { x, y, height } = scaleDOMRect(element.getBoundingClientRect(), this.canvasSettings.dpr)
      return [e.clientX * this.canvasSettings.dpr - x, height - (e.clientY * this.canvasSettings.dpr - y)]
    }

    /**
     * Get mouse world coordinates from mouse event
     * @param element HTMLElement canvas element
     * @param e MouseEvent
     * @returns [x, y] world coordinates
     */
    const getMouseWorldCoordinates = async (e: MouseEvent): Promise<[number, number]> => {
      return this.engine.interface.read_world_position_from_canvas_position(element.id, ...getMouseCanvasCoordinates(e), 0)
    }

    const removePointerCache = (ev: globalThis.PointerEvent): void => {
      // Remove this event from the target's cache
      const index = this.pointerCache.findIndex((cachedEv) => cachedEv.pointerId === ev.pointerId)
      this.pointerCache.splice(index, 1)
    }

    await engine.interface.update_view_box_from_dom_rect(element.id, scaleDOMRect(element.getBoundingClientRect(), this.canvasSettings.dpr))

    element.style.cursor = "grab"
    // keydown events (arrow key panning) only reach elements that can take focus
    if (element.tabIndex < 0) element.tabIndex = 0
    element.style.outline = "none"

    element.onwheel = async (e): Promise<void> => {
      const { x: offsetX, y: offsetY, width, height } = scaleDOMRect(element.getBoundingClientRect(), this.canvasSettings.dpr)
      const settings = await engine.interface.read_engine_settings()

      const moveScale = this.canvasSettings.dpr
      const mouseX = e.x * moveScale
      const mouseY = e.y * moveScale
      const mouseScrollY = e.deltaY * moveScale

      if (settings.ZOOM_TO_CURSOR) {
        engine.interface.zoom_at_point(element.id, mouseX - offsetX, mouseY - offsetY, -mouseScrollY)
      } else {
        engine.interface.zoom_at_point(element.id, width / 2, height / 2, -mouseScrollY)
      }
    }
    element.onpointerdown = async (e): Promise<void> => {
      if (e.button == 2) return // ignore
      sendPointerEvent(e, PointerEvents.POINTER_DOWN)
      const [xcanvas, ycanvas] = getMouseCanvasCoordinates(e)
      this.pointerCache.push(e)
      if (this.pointerSettings.mode === PointerMode.MOVE) {
        element.style.cursor = "grabbing"
        await engine.interface.view_pointer_grab(element.id)
        if (e.buttons == 4) {
          if (this.previousPointerEvent && this.previousPointerEvent.event.buttons === 4 && this.previousPointerEvent.time + 200 > Date.now()) {
            await engine.interface.update_view_settings(element.id, { ENABLE_3D: false })
            await engine.interface.update_view_transform(element.id, { rotation: [0, 0] })
          }
        }
      } else if (this.pointerSettings.mode === PointerMode.SELECT) {
        element.style.cursor = "wait"
        const features = await engine.interface.read_view_select(element.id, [xcanvas, ycanvas])
        console.log("Selected features:", features)
        this.pointer.dispatchEvent(
          new CustomEvent<QuerySelection[]>(PointerEvents.POINTER_SELECT, {
            detail: features,
          }),
        )
        element.style.cursor = "crosshair"
      } else if (this.pointerSettings.mode === PointerMode.MEASURE) {
        element.style.cursor = "crosshair"
        const [xcanvas, ycanvas] = getMouseCanvasCoordinates(e)
        const currentMeasurement = await engine.interface.read_view_current_measurement(element.id)
        if (currentMeasurement != null) {
          engine.interface.finish_view_measurement(element.id, [xcanvas, ycanvas])
        } else {
          engine.interface.create_view_measurement(element.id, [xcanvas, ycanvas])
        }
      }
      this.previousPointerEvent = { event: e, time: Date.now() }
    }
    element.onpointerup = async (e): Promise<void> => {
      sendPointerEvent(e, PointerEvents.POINTER_UP)
      if (this.pointerSettings.mode === PointerMode.MOVE) {
        element.style.cursor = "grab"
        await engine.interface.view_pointer_release(element.id)
      }
      removePointerCache(e)
    }
    element.onpointercancel = async (e): Promise<void> => {
      sendPointerEvent(e, PointerEvents.POINTER_UP)
      if (this.pointerSettings.mode === PointerMode.MOVE) {
        await engine.interface.view_pointer_release(element.id)
      }
      removePointerCache(e)
    }
    element.onpointerleave = async (e): Promise<void> => {
      sendPointerEvent(e, PointerEvents.POINTER_UP)
      if (this.pointerSettings.mode === PointerMode.MOVE) {
        await engine.interface.view_pointer_release(element.id)
      }
      removePointerCache(e)
    }
    element.onpointerenter = async (e): Promise<void> => {
      sendPointerEvent(e, PointerEvents.POINTER_HOVER)
    }
    element.onpointermove = async (e): Promise<void> => {
      sendPointerEvent(e, PointerEvents.POINTER_MOVE)
      const index = this.pointerCache.findIndex((cachedEv) => cachedEv.pointerId === e.pointerId)
      this.pointerCache[index] = e

      const moveScale = this.canvasSettings.dpr
      const mouseX = e.clientX * moveScale
      const mouseY = e.clientY * moveScale
      const mouseMovementX = e.movementX * moveScale
      const mouseMovementY = e.movementY * moveScale

      if (this.pointerSettings.mode === PointerMode.MEASURE) {
        element.style.cursor = "crosshair"
        const [xcanvas, ycanvas] = getMouseCanvasCoordinates(e)
        engine.interface.update_view_measurement(element.id, [xcanvas, ycanvas])
      }

      if (!(await engine.interface.read_pointer_grab(element.id))) {
        await sendPointerEvent(e, PointerEvents.POINTER_HOVER)
        return
      }

      if (this.pointerSettings.mode === PointerMode.MOVE) {
        // If more than 2 pointers are down, check for pinch gestures
        if (this.pointerCache.length >= 2) {
          const p1 = this.pointerCache[0]
          const p2 = this.pointerCache[1]
          const startDistance = Math.hypot(p1.clientX - p2.clientX, p1.clientY - p2.clientY)
          const endDistance = Math.hypot(
            p1.clientX + p1.movementX - (p2.clientX + p2.movementX),
            p1.clientY + p1.movementY - (p2.clientY + p2.movementY),
          )
          const zoomFactor = ((startDistance - endDistance) / this.pointerCache.length) * moveScale
          const settings = await engine.interface.read_engine_settings()
          const { x: offsetX, y: offsetY, width, height } = scaleDOMRect(element.getBoundingClientRect(), this.canvasSettings.dpr)
          if (settings.ZOOM_TO_CURSOR) {
            engine.interface.zoom_at_point(element.id, mouseX - offsetX, mouseY - offsetY, zoomFactor)
          } else {
            engine.interface.zoom_at_point(element.id, width / 2, height / 2, zoomFactor)
          }
          engine.interface.view_move(element.id, mouseMovementX / this.pointerCache.length, mouseMovementY / this.pointerCache.length)
        } else {
          // if middle mouse button is pressed, rotate the view instead of moving it
          if (e.buttons == 4) {
            const engineSettings = await engine.interface.read_view_settings(element.id)
            if (!engineSettings.ENABLE_3D) {
              await engine.interface.update_view_settings(element.id, { ENABLE_3D: true })
              await engine.interface.update_view_transform(element.id, { rotation: [0, 0] })
            }
            await engine.interface.view_rotate(element.id, mouseMovementY, mouseMovementX)
          } else {
            await engine.interface.view_move(element.id, mouseMovementX, mouseMovementY)
          }
        }
      }
    }
    element.ondblclick = async (_e): Promise<void> => {
      await engine.interface.update_view_zoom_fit_artwork(element.id)
    }
    element.onkeydown = async (e): Promise<void> => {
      // if (e.key === 'Escape') {
      //   await engine.cancelMeasurement()
      //   this.pointerSettings.mode = 'move'
      //   element.style.cursor = 'grab'
      // }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        const isDragging = await engine.interface.read_pointer_grab(element.id)
        if (isDragging) return
        // this.engine.then((engine) => {
        // })
        engine.interface.view_pointer_grab(element.id)
        switch (e.key) {
          case "ArrowUp":
            engine.interface.view_move(element.id, 0, 10)
            break
          case "ArrowDown":
            engine.interface.view_move(element.id, 0, -10)
            break
          case "ArrowLeft":
            engine.interface.view_move(element.id, 10, 0)
            break
          case "ArrowRight":
            engine.interface.view_move(element.id, -10, 0)
            break
        }
        engine.interface.view_pointer_release(element.id)
      }
    }
  }

  private sendFontData(): void {
    const f = new FontFace("cozette", cozetteFont)
    // or setup as url
    // const f = new FontFace("cozette", `url(${cozetteFont})`)
    f.load().then((font) => {
      const scale = this.canvasSettings.dpr
      document.fonts.add(font)
      const canvas = document.createElement("canvas")
      const context = canvas.getContext("2d")
      if (!context) throw new Error("Could not get 2d context")
      canvas.width = cozetteFontInfo.textureSize[0] * scale
      canvas.height = cozetteFontInfo.textureSize[1] * scale
      context.font = `${cozetteFontInfo.fontSize[1] * scale}px cozette`
      context.fillStyle = "white"
      context.textBaseline = "top"
      context.lineWidth = 3 * scale
      context.strokeStyle = "black"
      const characters = Object.keys(cozetteFontInfo.characterLocation)
      for (let i = 0; i < characters.length; i++) {
        const char = characters[i]
        context.strokeText(char, cozetteFontInfo.characterLocation[char].x * scale, cozetteFontInfo.characterLocation[char].y * scale)
        context.fillText(char, cozetteFontInfo.characterLocation[char].x * scale, cozetteFontInfo.characterLocation[char].y * scale)
      }

      const imageData = context.getImageData(0, 0, cozetteFontInfo.textureSize[0] * scale, cozetteFontInfo.textureSize[1] * scale)
      console.log("Font data sent to engine", imageData)
      this.engine.initializeFontRenderer(imageData.data, this.canvasSettings.dpr)

      // download font image sample
      // const canvasUrl = canvas.toDataURL("image/png", 1);
      // const createEl = document.createElement('a');
      // createEl.href = canvasUrl;
      // createEl.download = "font.png";
      // createEl.click();
      // createEl.remove();
    })
  }

  /**
   * TODO: Make download image only download a certain view
   */
  public downloadImage(): void {
    const canvasUrl = this.canvasGL.toDataURL("image/png", 1)
    const createEl = document.createElement("a")
    createEl.href = canvasUrl
    createEl.download = "grx-screenshot.png"
    createEl.click()
    createEl.remove()
  }

  public async test(viewId: string, layerName: string): Promise<void> {
    console.log("Test method called")
    const imageData = await this.engine.interface.read_view_layer_contours(viewId, layerName)
    console.log("Image data from test method", imageData)
    const canvas = document.createElement("canvas")
    canvas.width = imageData.width
    canvas.height = imageData.height
    const context = canvas.getContext("2d")
    if (context) {
      context.putImageData(imageData, 0, 0)
      document.body.appendChild(canvas)
    }
  }

  // public async getStats(): Promise<Stats> {
  //   return this.engine.getStats()
  // }

  public async destroy(): Promise<void> {
    this.engine.destroy()
    this.engine[Comlink.releaseProxy]()
    this.engineWorker.terminate()

    this.CONTAINER.childNodes.forEach((node) => {
      if (node instanceof HTMLElement) {
        node.onwheel = null
        node.onmousedown = null
        node.onmouseup = null
        node.onmousemove = null
        node.onresize = null
        node.onpointerdown = null
        node.onpointerup = null
        node.onpointermove = null
        node.onpointercancel = null
        node.onpointerleave = null
        node.remove()
      }
    })

    this.CONTAINER.innerHTML = ""
    this.CONTAINER.onwheel = null
    this.CONTAINER.onmousedown = null
    this.CONTAINER.onmouseup = null
    this.CONTAINER.onmousemove = null
    this.CONTAINER.onresize = null
    this.CONTAINER.onpointerdown = null
    this.CONTAINER.onpointerup = null
    this.CONTAINER.onpointermove = null
    this.CONTAINER.onpointercancel = null
    this.CONTAINER.onpointerleave = null
  }
}
