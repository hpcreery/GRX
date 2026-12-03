import { Alert, Anchor, Code, Divider, Stack, Tabs, Text, Title } from "@mantine/core"
import { IconInfoCircle } from "@tabler/icons-react"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { JSX } from "react"
import { Snippet } from "../../components/Snippet"

export const Route = createFileRoute("/engine/library")({
  component: LibraryPage,
})

const setupShell = `# from the workspace root
pnpm install

# build the packages the engine depends on, then the engine itself
pnpm --filter @grx/artwork-format build
pnpm --filter @grx/engine build

# optional: run the engine demo and the engine tests
pnpm --filter @grx/engine dev
pnpm --filter @grx/engine test`

const dependencyJson = `{
  "dependencies": {
    "@grx/artwork-format": "workspace:*",
    "@grx/engine": "workspace:*"
  }
}`

const initCode = `import { Renderer } from "@grx/engine"

// The container is the element the engine draws into. It must have a size.
const container = document.getElementById("engine-host") as HTMLElement
const renderer = new Renderer({
  container,
  attributes: { powerPreference: "high-performance", antialias: false },
})

// Every command is sent to the engine worker, so every call returns a Promise.
await renderer.interface.create_project("main")
await renderer.interface.create_step("main", "main")

// A view is a window onto one step. It reacts to the mouse, touch and keyboard.
const view = document.getElementById("view") as HTMLElement
const viewId = renderer.addManagedView(view, { project: "main", step: "main" })

// Resolves when the GPU context and shaders are ready.
await renderer.onLoad(() => console.log("GRX is ready"))`

const importCode = `import type { data } from "@grx/engine"

async function loadFile(url: string, layer: string, format: data.importPlugins.importFormatName) {
  const buffer = await (await fetch(url)).arrayBuffer()

  // The importer creates the layer for you, then fills it with artwork.
  const { errors } = await renderer.interface._import_file(buffer, format, {
    project: "main",
    step: "main",
    layer,
  })
  if (errors.length > 0) console.warn(\`\${layer} imported with errors\`, errors)
}

await loadFile("/boards/top-copper.gbr", "top-copper", "RS-274X")
await loadFile("/boards/drill.drl", "drill", "NC")
await loadFile("/boards/outline.dxf", "outline", "DXF")
await loadFile("/chips/inverter.gds", "inverter", "GDSII")

// Show everything
await renderer.interface.update_view_zoom_fit_artwork(viewId)`

const importInputCode = `import { data } from "@grx/engine"

// Import files the user picked with <input type="file" multiple>
input.addEventListener("change", async () => {
  for (const file of Array.from(input.files ?? [])) {
    const extension = file.name.split(".").pop()?.toLowerCase() ?? ""

    // Pick the format from the extension, like the viewer does
    const format =
      data.importPlugins.importFormatList.find((name) => data.importPlugins.importFormats[name].matchFile(extension)) ??
      data.importPlugins.defaultImportFormat

    await renderer.interface._import_file(await file.arrayBuffer(), format, {
      project: "main",
      step: "main",
      layer: file.name,
    })
  }
  await renderer.interface.update_view_zoom_fit_artwork(viewId)
})`

const artworkCode = `import { Line, Pad, Surface, Contour, Contour_Line_Segment } from "@grx/artwork-format/shape"
import { RoundSymbol, RectangleSymbol } from "@grx/artwork-format/symbol"

await renderer.interface.create_layer("main", "my-layer")

// Replace everything on the layer with these shapes
await renderer.interface.create_step_layer_artwork("main", "main", "my-layer", [
  new Pad({ x: 0, y: 0, symbol: new RoundSymbol({ outer_dia: 1, inner_dia: 0 }) }),
  new Pad({ x: 3, y: 0, symbol: new RectangleSymbol({ width: 2, height: 1, inner_dia: 0 }) }),
  new Line({ xs: 0, ys: 2, xe: 3, ye: 2, symbol: new RoundSymbol({ outer_dia: 0.2, inner_dia: 0 }) }),
])

// Add a single shape and get back its index, then change or remove it
const index = await renderer.interface.create_step_layer_shape("main", "main", "my-layer", new Pad({ x: 5, y: 5, symbol: new RoundSymbol({ outer_dia: 1, inner_dia: 0 }) }))
await renderer.interface.update_step_layer_shape("main", "main", "my-layer", index, new Pad({ x: 6, y: 6, symbol: new RoundSymbol({ outer_dia: 2, inner_dia: 0 }) }))
await renderer.interface.delete_step_layer_shape("main", "main", "my-layer", index)

// Read the artwork back
const shapes = await renderer.interface.read_step_layer_artwork("main", "main", "my-layer")
const histogram = await renderer.interface.read_layer_histogram("main", "main", "my-layer")`

const layersCode = `const { interface: api } = renderer

// Inspect the project
await api.read_projects()                 // ["main"]
await api.read_steps_list("main")         // ["main"]
await api.read_layers_list("main")        // ["top-copper", "drill", ...]

// Manage layers
await api.update_layer_name("main", "drill", "drill-plated")
await api.update_layer_position("main", "drill-plated", 0) // move to the first position
await api.delete_layer("main", "outline")

// Per view layer appearance. Colors are [r, g, b] with values from 0 to 1.
await api.update_view_layer_color(viewId, "top-copper", [0.85, 0.55, 0.1])
await api.update_view_layer_visibility(viewId, "drill-plated", false)
await api.update_view_layer_transform(viewId, "top-copper", { rotation: 90, mirror_x: 1 })
await api.read_view_layer_color(viewId, "top-copper")
await api.read_view_layer_visibility(viewId, "top-copper")`

const viewCode = `const { interface: api } = renderer

// Navigate
await api.update_view_zoom_fit_artwork(viewId)       // zoom to fit
await api.zoom_at_point(viewId, 400, 300, 120)       // zoom in at canvas pixel (400, 300)
await api.zoom_at_point(viewId, 400, 300, -120)      // zoom out
await api.update_view_transform(viewId, { position: [10, 5], zoom: 4 })

// Display modes
await api.update_view_settings(viewId, { OUTLINE_MODE: true })   // outline of every feature
await api.update_view_settings(viewId, { SKELETON_MODE: true })  // skeleton of lines and arcs
await api.update_view_settings(viewId, { ENABLE_3D: true, PERSPECTIVE_3D: false }) // orthographic 3D
await api.update_view_settings(viewId, { ENABLE_3D: false })     // back to 2D

// Engine wide settings
await api.update_engine_settings({
  SNAP_MODE: "EDGE",      // "OFF" | "EDGE" | "CENTER"
  COLOR_BLEND: "Contrast", // "Contrast" | "Overlay" | "Opaque"
  ZOOM_TO_CURSOR: true,
  SHOW_DATUMS: true,
})
await api.update_grid_settings({ enabled: true, type: "lines", spacing_x: 5, spacing_y: 5 })
await api.update_measurement_settings({ units: "mil" })`

const pointerCode = `import { PointerEvents, types } from "@grx/engine"

// Choose what the primary mouse button does: MOVE, SELECT or MEASURE
renderer.pointerSettings.mode = types.PointerMode.SELECT

// Features under the cursor after a click in SELECT mode
renderer.pointer.addEventListener(PointerEvents.POINTER_SELECT, (event) => {
  const selection = (event as CustomEvent).detail
  console.log("selected", selection)
})

// World coordinates under the cursor
renderer.pointer.addEventListener(PointerEvents.POINTER_MOVE, (event) => {
  const { x, y } = (event as CustomEvent<{ x: number; y: number }>).detail
  console.log(x, y)
})

// Measurements, created by clicking twice in MEASURE mode
renderer.pointerSettings.mode = types.PointerMode.MEASURE
const measurements = await renderer.interface.read_view_measurement(viewId)
await renderer.interface.clear_view_measurements(viewId)

// Clear the selection
await renderer.interface.delete_view_selection(viewId)`

const outputCode = `// Download the current canvas as grx-screenshot.png
renderer.downloadImage()

// Rendering statistics for debugging
const stats = await renderer.engine.getStats()
console.log(stats.engine.actualFPS)

// Sharper rendering on HiDPI screens
renderer.canvasSettings.hidpi = true

// Release the worker, the GPU context and all event handlers
await renderer.destroy()`

const reactCode = `import { Renderer } from "@grx/engine"
import { useEffect, useRef } from "react"

export function ArtworkView({ url }: { url: string }) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!hostRef.current) return
    const renderer = new Renderer({ container: hostRef.current })
    let alive = true

    ;(async () => {
      await renderer.interface.create_project("main")
      await renderer.interface.create_step("main", "main")
      const viewId = renderer.addManagedView(hostRef.current!, { project: "main", step: "main" })
      const buffer = await (await fetch(url)).arrayBuffer()
      if (!alive) return
      await renderer.interface._import_file(buffer, "RS-274X", { project: "main", step: "main", layer: "artwork" })
      await renderer.interface.update_view_zoom_fit_artwork(viewId)
    })()

    return () => {
      alive = false
      renderer.destroy()
    }
  }, [url])

  return <div ref={hostRef} style={{ width: "100%", height: 480 }} />
}`

export function LibraryPage(): JSX.Element {
  return (
    <Stack id="page-content" gap="md">
      <Title id="library-usage" order={1}>
        Using GRX as a library
      </Title>
      <Text c="dimmed" size="sm">
        The viewer is built on two workspace packages that you can use in your own application:{" "}
        <Text span fw={700}>
          @grx/engine
        </Text>{" "}
        renders and manages artwork and{" "}
        <Text span fw={700}>
          @grx/artwork-format
        </Text>{" "}
        provides the shapes and symbols used to describe it. This page lists the commands you will use most.
      </Text>

      <Divider my="md" />
      <Title id="setup" order={2}>
        Set up
      </Title>
      <Text c="dimmed" size="sm">
        GRX is developed as a pnpm monorepo. Clone the repository, install, and build the packages. To use them in an app inside the same workspace,
        add them as workspace dependencies.
      </Text>
      <Snippet language="shell" code={setupShell} />
      <Snippet language="json" code={dependencyJson} />
      <Alert variant="light" icon={<IconInfoCircle />} title="Browser requirements">
        The engine draws with WebGL 2.0 inside a web worker using an offscreen canvas, so it only runs in a browser (or Electron) environment.
      </Alert>

      <Divider my="md" />
      <Title id="create-renderer" order={2}>
        Create a renderer
      </Title>
      <Text c="dimmed" size="sm">
        A{" "}
        <Text span fw={700}>
          Renderer
        </Text>{" "}
        owns the engine worker. Data lives in a{" "}
        <Text span fw={700}>
          project
        </Text>
        , a project contains{" "}
        <Text span fw={700}>
          steps
        </Text>
        , and each step contains{" "}
        <Text span fw={700}>
          layers
        </Text>{" "}
        of artwork. A{" "}
        <Text span fw={700}>
          view
        </Text>{" "}
        displays one step.
      </Text>
      <Snippet code={initCode} />

      <Divider my="md" />
      <Title id="read-files" order={2}>
        Read files
      </Title>
      <Text c="dimmed" size="sm">
        Pass the file contents as an <Code>ArrayBuffer</Code> together with the format name. Available formats are <Code>RS-274X</Code>,{" "}
        <Code>RS-274X (Legacy)</Code>, <Code>NC</Code>, <Code>GDSII</Code> and <Code>DXF</Code>. The result lists any parser errors.
      </Text>
      <Tabs defaultValue="url" variant="pills" radius="sm" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="url">From a URL</Tabs.Tab>
          <Tabs.Tab value="input">From a file input</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="url" pt="md">
          <Snippet code={importCode} />
        </Tabs.Panel>
        <Tabs.Panel value="input" pt="md">
          <Snippet code={importInputCode} />
        </Tabs.Panel>
      </Tabs>

      <Divider my="md" />
      <Title id="create-artwork" order={2}>
        Create artwork in code
      </Title>
      <Text c="dimmed" size="sm">
        Skip the importers and describe artwork directly with shapes and symbols. See{" "}
        <Anchor component={Link} to="/engine/shapes">
          Shapes
        </Anchor>{" "}
        and{" "}
        <Anchor component={Link} to="/engine/symbols">
          Symbols
        </Anchor>{" "}
        for everything available.
      </Text>
      <Snippet code={artworkCode} />

      <Divider my="md" />
      <Title id="layers" order={2}>
        Manage layers
      </Title>
      <Snippet code={layersCode} />

      <Divider my="md" />
      <Title id="view-settings" order={2}>
        Control the view
      </Title>
      <Snippet code={viewCode} />

      <Divider my="md" />
      <Title id="pointer" order={2}>
        Pointer, selection and measurements
      </Title>
      <Text c="dimmed" size="sm">
        Mouse and touch controls are built into every managed view and match the viewer, see{" "}
        <Anchor component={Link} to="/viewer/mouse">
          Mouse and Gestures
        </Anchor>
        . Keyboard shortcuts belong to the viewer app, so wire your own keys to the commands below.
      </Text>
      <Snippet code={pointerCode} />

      <Divider my="md" />
      <Title id="output-and-cleanup" order={2}>
        Screenshots, statistics and cleanup
      </Title>
      <Snippet code={outputCode} />

      <Divider my="md" />
      <Title id="react-example" order={2}>
        Complete React example
      </Title>
      <Snippet code={reactCode} language="tsx" />
      <Text c="dimmed" size="sm">
        For Svelte and Vue see{" "}
        <Anchor component={Link} to="/engine/integration">
          Integration
        </Anchor>
        .
      </Text>
    </Stack>
  )
}
