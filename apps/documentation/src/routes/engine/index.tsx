import { Anchor, Stack, Text, Title } from "@mantine/core"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { JSX } from "react"

export const Route = createFileRoute("/engine/")({
  component: OverviewPage,
})

export function OverviewPage(): JSX.Element {
  return (
    <Stack id="page-content" gap="xl">
      <Stack gap="md">
        <Title id="overview" order={1}>
          GRX Engine Documentation
        </Title>
        <Text c="dimmed" size="sm">
          The GRX engine is the WebGL 2.0 renderer and data model behind the viewer. Use it to display and edit EDA manufacturing artwork in your own
          application.
        </Text>
        <Text c="dimmed" size="sm">
          Start with{" "}
          <Anchor component={Link} to="/engine/library">
            Library Usage
          </Anchor>{" "}
          for the commands you will run most often, then browse the{" "}
          <Anchor component={Link} to="/engine/symbols">
            Symbols
          </Anchor>{" "}
          and{" "}
          <Anchor component={Link} to="/engine/shapes">
            Shapes
          </Anchor>{" "}
          galleries or copy a framework setup from{" "}
          <Anchor component={Link} to="/engine/integration">
            Integration
          </Anchor>
          .
        </Text>
      </Stack>
    </Stack>
  )
}
