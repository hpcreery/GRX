import { Alert, Anchor, Badge, Code, Divider, Group, List, Stack, Text, Title } from "@mantine/core"
import { IconInfoCircle } from "@tabler/icons-react"
import { createFileRoute, Link } from "@tanstack/react-router"
import type { JSX } from "react"
import { DocTable } from "../../components/DocTable"

export const Route = createFileRoute("/viewer/read-file")({
  component: ReadFilePage,
})

const formats: { format: string; description: string; extensions: string[] }[] = [
  { format: "RS-274X", description: "Gerber (X1, X2 and X3)", extensions: [".gbr", ".geb", ".gerber", ".gbx"] },
  { format: "RS-274X (Legacy)", description: "Fallback Gerber parser. Never picked automatically, select it manually.", extensions: [] },
  { format: "NC", description: "Drill and rout files: XNC, IPC-NC-349, Excellon", extensions: [".nc", ".drl", ".dr", ".rt", ".xnc"] },
  { format: "GDSII", description: "GDSII stream files", extensions: [".gds", ".gdsii", ".gds2"] },
  { format: "DXF", description: "AutoCAD drawing exchange files", extensions: [".dxf"] },
]

export function ReadFilePage(): JSX.Element {
  return (
    <Stack id="page-content" gap="md">
      <Title id="read-file" order={1}>
        Reading Files
      </Title>
      <Text c="dimmed" size="sm">
        Load artwork into the viewer by dragging files onto the window or by using the upload button. Every file becomes its own layer.
      </Text>

      <Divider my="md" />
      <Title id="add-files" order={2} mb="xs">
        1. Add files
      </Title>
      <Text c="dimmed" size="sm">
        There are two ways to bring files in. Both accept multiple files at once.
      </Text>
      <List spacing="xs" size="sm" type="ordered">
        <List.Item>
          <Text span fw={700}>
            Drag and drop:
          </Text>{" "}
          drag one or more files from your file manager anywhere onto the viewer window. A full-screen drop area appears while you are dragging.
        </List.Item>
        <List.Item>
          <Text span fw={700}>
            Upload button:
          </Text>{" "}
          click{" "}
          <Text span fw={700}>
            Upload Artwork
          </Text>{" "}
          at the top of the layer sidebar on the left and select one or more files in the system file picker.
        </List.Item>
      </List>

      <Divider my="md" />
      <Title id="identify" order={2} mb="xs">
        2. Confirm layer name and format
      </Title>
      <Text c="dimmed" size="sm">
        After you choose files, the{" "}
        <Text span fw={700}>
          Layer Identification
        </Text>{" "}
        dialog opens with one row per file.
      </Text>
      <List spacing="xs" size="sm">
        <List.Item>
          <Text span fw={700}>
            Layer Name:
          </Text>{" "}
          defaults to the file name. Edit it if you want a different name. Layer names must be unique within the project.
        </List.Item>
        <List.Item>
          <Text span fw={700}>
            File format:
          </Text>{" "}
          detected from the file extension (see the table below). If the extension is unknown the viewer falls back to <Code>RS-274X</Code>, so change
          the format if the guess is wrong.
        </List.Item>
      </List>
      <Text c="dimmed" size="sm">
        Press{" "}
        <Text span fw={700}>
          Open
        </Text>{" "}
        to import every file in the dialog. Close the dialog to cancel the import.
      </Text>

      <Title id="supported-formats" order={3} mt="md">
        Supported formats
      </Title>
      <DocTable
        columns={[
          { key: "format", label: "Format", width: 190 },
          { key: "description", label: "Description" },
          { key: "extensions", label: "Detected extensions", width: 260 },
        ]}
        rows={formats.map((row) => ({
          format: <Badge variant="light">{row.format}</Badge>,
          description: row.description,
          extensions:
            row.extensions.length > 0 ? (
              <Group gap={4}>
                {row.extensions.map((extension) => (
                  <Code key={extension}>{extension}</Code>
                ))}
              </Group>
            ) : (
              <Text size="sm" c="dimmed">
                None, select manually
              </Text>
            ),
        }))}
      />
      <Text c="dimmed" size="xs">
        Extension matching is case-insensitive. Files with other extensions, such as <Code>.GTL</Code> or <Code>.cmp</Code>, are opened as{" "}
        <Code>RS-274X</Code> by default, so pick the correct format in the dialog when opening them.
      </Text>

      <Divider my="md" />
      <Title id="import-progress" order={2} mb="xs">
        3. Import progress and errors
      </Title>
      <Text c="dimmed" size="sm">
        A notification tracks each file while it is parsed.
      </Text>
      <List spacing="xs" size="sm">
        <List.Item>
          <Text span fw={700}>
            Yellow, spinning:
          </Text>{" "}
          the file is being imported.
        </List.Item>
        <List.Item>
          <Text span fw={700}>
            Green:
          </Text>{" "}
          the file imported cleanly and the new layer appears in the layer sidebar.
        </List.Item>
        <List.Item>
          <Text span fw={700}>
            Orange:
          </Text>{" "}
          the file imported but the parser reported errors. The notification stays open until dismissed and lets you review the list of import errors.
        </List.Item>
        <List.Item>
          <Text span fw={700}>
            Red:
          </Text>{" "}
          the file could not be read or parsed. The notification contains the error message. Check that the format selected in the dialog matches the
          file.
        </List.Item>
      </List>
      <Alert variant="light" icon={<IconInfoCircle />} title="Your data stays local">
        Files are read and parsed on your own computer. Nothing is uploaded to a server.
      </Alert>

      <Divider my="md" />
      <Title id="after-import" order={2} mb="xs">
        After the import
      </Title>
      <Text c="dimmed" size="sm">
        Imported layers are listed in the layer sidebar. Press <Code>F</Code> or double-click the canvas to zoom to fit all artwork. Right-click a
        layer to rename it, change its color, transform it, hide it, view its feature histogram, or delete it, and drag layers up and down to change
        their stacking order.
      </Text>
      <Text c="dimmed" size="sm">
        Continue with{" "}
        <Anchor component={Link} to="/viewer/shortcuts">
          Keyboard Shortcuts
        </Anchor>{" "}
        and{" "}
        <Anchor component={Link} to="/viewer/mouse">
          Mouse and Gestures
        </Anchor>
        .
      </Text>
    </Stack>
  )
}
