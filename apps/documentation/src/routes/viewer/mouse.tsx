import { Anchor, Divider, Kbd, List, Stack, Text, Title } from "@mantine/core"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { JSX } from "react"
import { DocTable } from "../../components/DocTable"

export const Route = createFileRoute("/viewer/mouse")({
  component: MousePage,
})

type Gesture = {
  gesture: string
  result: string
}

const viewGestures: Gesture[] = [
  {
    gesture: "Scroll wheel",
    result: "Zoom in and out. Zooms toward the cursor by default; turn off Zoom To Cursor in Engine Settings to zoom toward the view center.",
  },
  { gesture: "Left-button drag (Move mode)", result: "Pan the view." },
  { gesture: "Middle-button drag (Move mode)", result: "Rotate the view. This switches on the 3D view the first time." },
  { gesture: "Double-click middle button (Move mode)", result: "Leave the 3D view and reset the rotation." },
  { gesture: "Double-click", result: "Zoom to fit all artwork." },
  { gesture: "Two-finger pinch (touch)", result: "Zoom in and out while panning with the midpoint of the fingers." },
  { gesture: "Right-click", result: "Open the context menu." },
]

const modeGestures: { mode: string; key: string; gestures: Gesture[] }[] = [
  {
    mode: "Move",
    key: "A",
    gestures: [{ gesture: "Left-button drag", result: "Pan. The cursor changes to a grabbing hand while dragging." }],
  },
  {
    mode: "Select",
    key: "S",
    gestures: [
      { gesture: "Click", result: "Select the features under the cursor. Details appear in the feature panel." },
      { gesture: "Right-click, Clear Selection", result: "Remove the current selection." },
    ],
  },
  {
    mode: "Measure",
    key: "D",
    gestures: [
      { gesture: "First click", result: "Place the start point of a measurement." },
      { gesture: "Move the cursor", result: "The measurement follows the cursor." },
      { gesture: "Second click", result: "Finish and keep the measurement." },
      { gesture: "Right-click, Clear Measurements", result: "Remove all measurements." },
    ],
  },
]

const layerGestures: Gesture[] = [
  { gesture: "Click a layer name", result: "Show or hide the layer." },
  { gesture: "Click the colored dot of a layer", result: "Open the color picker for the layer." },
  { gesture: "Drag the grip handle of a layer up or down", result: "Change the stacking order of the layer." },
  { gesture: "Swipe a layer left (or scroll sideways over it)", result: "Reveal the delete button for that layer." },
  { gesture: "Right-click a layer", result: "Rename, change color, transform, hide or show, open the feature histogram, or delete the layer." },
  { gesture: "Right-click the layer list background", result: "Hide all, show all, or delete all layers." },
  { gesture: "Drag the right edge of the layer sidebar", result: "Resize the sidebar." },
]

function GestureTable({ rows }: { rows: Gesture[] }): JSX.Element {
  return (
    <DocTable
      columns={[
        { key: "gesture", label: "Gesture", width: 300 },
        { key: "result", label: "Result" },
      ]}
      rows={rows.map((row) => ({ gesture: row.gesture, result: row.result }))}
    />
  )
}

export function MousePage(): JSX.Element {
  return (
    <Stack id="page-content" gap="md">
      <Title id="mouse-and-gestures" order={1}>
        Mouse and Gestures
      </Title>
      <Text c="dimmed" size="sm">
        Navigate the artwork with a mouse, trackpad, or touch screen. What the primary button does depends on the active pointer mode, which you
        choose from the toolbar in the top right or with the <Kbd>A</Kbd>, <Kbd>S</Kbd>, and <Kbd>D</Kbd> keys. See{" "}
        <Anchor component={Link} to="/viewer/shortcuts">
          Keyboard Shortcuts
        </Anchor>{" "}
        for the full list.
      </Text>

      <Divider my="md" />
      <Title id="navigating" order={2}>
        Navigating the view
      </Title>
      <GestureTable rows={viewGestures} />

      <Divider my="md" />
      <Title id="pointer-modes" order={2}>
        Pointer modes
      </Title>
      {modeGestures.map((mode) => (
        <Stack key={mode.mode} gap="xs">
          <Title id={`${mode.mode.toLowerCase()}-mode`} order={3}>
            {mode.mode} mode (<Kbd>{mode.key}</Kbd>)
          </Title>
          <GestureTable rows={mode.gestures} />
        </Stack>
      ))}
      <Text c="dimmed" size="sm">
        Entering Measure mode also turns on datums so the measurement end points are visible. Use <Kbd>Shift</Kbd> + <Kbd>E</Kbd> or <Kbd>Shift</Kbd>{" "}
        + <Kbd>C</Kbd> to snap the select and measure points to feature edges or centers.
      </Text>

      <Divider my="md" />
      <Title id="canvas-context-menu" order={2}>
        Canvas context menu
      </Title>
      <Text c="dimmed" size="sm">
        Right-click the canvas to open a menu with these actions:
      </Text>
      <List spacing="xs" size="sm">
        <List.Item>Download Screenshot: save the current view as a PNG image.</List.Item>
        <List.Item>Clear Measurements: remove all measurements.</List.Item>
        <List.Item>Clear Selection: deselect all features.</List.Item>
      </List>

      <Divider my="md" />
      <Title id="layer-list" order={2}>
        Layer list
      </Title>
      <GestureTable rows={layerGestures} />

      <Divider my="md" />
      <Title id="touch" order={2}>
        Touch screens
      </Title>
      <Text c="dimmed" size="sm">
        On touch screens a one-finger drag pans the view in Move mode and tapping acts like a left click in Select and Measure mode. Use two fingers
        to pinch-zoom.
      </Text>
    </Stack>
  )
}
