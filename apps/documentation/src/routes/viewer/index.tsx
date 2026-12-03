import { Card, SimpleGrid, Stack, Text, Title } from "@mantine/core"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { JSX } from "react"

export const Route = createFileRoute("/viewer/")({
  component: ViewerPage,
})

const pages = [
  { to: "/viewer/requirements", title: "System Requirements", description: "What your computer and browser need to run GRX." },
  { to: "/viewer/install", title: "Installation", description: "Download the desktop app or run the viewer from source." },
  { to: "/viewer/read-file", title: "Reading Files", description: "Open Gerber, NC, GDSII and DXF files as layers." },
  { to: "/viewer/shortcuts", title: "Keyboard Shortcuts", description: "Hotkeys for pointer modes, display modes, snapping and 3D." },
  { to: "/viewer/mouse", title: "Mouse and Gestures", description: "Pan, zoom, rotate, select and measure." },
] as const

export function ViewerPage(): JSX.Element {
  return (
    <Stack id="page-content" gap="md">
      <Title id="viewer" order={1}>
        GRX Viewer
      </Title>
      <Text c="dimmed" size="sm">
        GRX is a GPU-accelerated, free and open source viewer for EDA manufacturing artwork. It currently supports Gerber, NC drill, GDSII and DXF
        files, and everything runs locally on your computer.
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        {pages.map((page) => (
          <Card key={page.to} component={Link} to={page.to} withBorder radius="lg" p="lg">
            <Text fw={600}>{page.title}</Text>
            <Text c="dimmed" size="sm">
              {page.description}
            </Text>
          </Card>
        ))}
      </SimpleGrid>
    </Stack>
  )
}
