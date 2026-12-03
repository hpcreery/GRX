import { Divider, Group, Kbd, Stack, Text, Title } from "@mantine/core"
import { createFileRoute } from "@tanstack/react-router"
import type { JSX } from "react"
import { DocTable } from "../../components/DocTable"

export const Route = createFileRoute("/viewer/shortcuts")({
  component: ShortcutsPage,
})

type Shortcut = {
  keys: string[]
  action: string
  description: string
}

type ShortcutGroup = {
  id: string
  title: string
  note?: string
  shortcuts: Shortcut[]
}

const groups: ShortcutGroup[] = [
  {
    id: "general",
    title: "General",
    shortcuts: [
      { keys: ["/"], action: "Command Finder", description: "Open the command finder to search and run any viewer action." },
      { keys: ["F"], action: "Zoom Fit", description: "Zoom and center the view on all artwork." },
      { keys: ["I"], action: "Toggle Datums", description: "Show or hide datum points." },
      { keys: ["Arrow keys"], action: "Pan", description: "Nudge the view in small steps. Click the canvas first so it has keyboard focus." },
    ],
  },
  {
    id: "pointer-modes",
    title: "Pointer modes",
    shortcuts: [
      { keys: ["A"], action: "Move mode", description: "Drag to pan and rotate the view." },
      { keys: ["S"], action: "Select mode", description: "Click to select features and inspect them." },
      { keys: ["D"], action: "Measure mode", description: "Click two points to measure the distance between them." },
    ],
  },
  {
    id: "display",
    title: "Display modes",
    shortcuts: [
      { keys: ["O"], action: "Toggle Outline Mode", description: "Show only the outline of every feature." },
      { keys: ["P"], action: "Toggle Skeleton Mode", description: "Show the skeleton of lines and arcs and the outline of other features." },
    ],
  },
  {
    id: "snap",
    title: "Snap modes",
    note: "Snapping applies to the select and measure tools.",
    shortcuts: [
      { keys: ["Shift", "O"], action: "Snap off", description: "Disable snapping." },
      { keys: ["Shift", "E"], action: "Snap to edge", description: "Snap to the edges of features." },
      { keys: ["Shift", "C"], action: "Snap to center", description: "Snap to the centers of features." },
    ],
  },
  {
    id: "3d",
    title: "3D view",
    shortcuts: [
      { keys: ["Alt", "O"], action: "3D Orthographic", description: "Switch to the orthographic 3D view." },
      { keys: ["Alt", "P"], action: "3D Perspective", description: "Switch to the perspective 3D view." },
      { keys: ["Alt", "I"], action: "3D Off", description: "Return to the flat 2D view." },
    ],
  },
  {
    id: "layers",
    title: "Layer list",
    shortcuts: [
      { keys: ["Enter"], action: "Accept rename", description: "Confirm a new layer name while renaming a layer." },
      { keys: ["Esc"], action: "Cancel rename", description: "Discard changes while renaming a layer." },
    ],
  },
]

function Keys({ keys }: { keys: string[] }): JSX.Element {
  return (
    <Group gap={4} wrap="nowrap">
      {keys.map((key, index) => (
        <Group key={key} gap={4} wrap="nowrap">
          {index > 0 && (
            <Text span c="dimmed" size="xs">
              +
            </Text>
          )}
          <Kbd>{key}</Kbd>
        </Group>
      ))}
    </Group>
  )
}

export function ShortcutsPage(): JSX.Element {
  return (
    <Stack id="page-content" gap="md">
      <Title id="keyboard-shortcuts" order={1}>
        Keyboard Shortcuts
      </Title>
      <Text c="dimmed" size="sm">
        Shortcuts work anywhere in the viewer except while typing in a text field. The same list is available inside the viewer from the help button
        in the bottom right corner. Every action can also be reached from the command finder.
      </Text>
      {groups.map((group) => (
        <Stack key={group.id} gap="xs">
          <Divider my="md" />
          <Title id={group.id} order={2}>
            {group.title}
          </Title>
          {group.note && (
            <Text c="dimmed" size="sm">
              {group.note}
            </Text>
          )}
          <DocTable
            columns={[
              { key: "shortcut", label: "Shortcut", width: 180 },
              { key: "action", label: "Action", width: 220 },
              { key: "description", label: "Description" },
            ]}
            rows={group.shortcuts.map((shortcut) => ({
              shortcut: <Keys keys={shortcut.keys} />,
              action: shortcut.action,
              description: shortcut.description,
            }))}
          />
        </Stack>
      ))}
      <Divider my="md" />
      <Title id="command-finder" order={2}>
        Command finder
      </Title>
      <Text c="dimmed" size="sm">
        Press <Kbd>/</Kbd> to open the command finder, type part of an action name, and press <Kbd>Enter</Kbd>. It includes actions without a
        shortcut, such as opening the settings, grid settings, and engine settings dialogs or clearing all measurements.
      </Text>
    </Stack>
  )
}
