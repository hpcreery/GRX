import { Paper, Table, Text } from "@mantine/core"
import type { JSX, ReactNode } from "react"

export type DocTableColumn = {
  key: string
  label: string
  width?: number | string
}

type DocTableProps = {
  columns: DocTableColumn[]
  rows: Record<string, ReactNode>[]
}

export function DocTable({ columns, rows }: DocTableProps): JSX.Element {
  return (
    <Paper withBorder radius="md" style={{ overflow: "hidden" }} bg="var(--mantine-color-default)">
      <Table.ScrollContainer minWidth={480} type="native">
        <Table
          // striped
          highlightOnHover
          // stripedColor="light-dark(var(--mantine-color-gray-0), rgba(255, 255, 255, 0.03))"
          verticalSpacing="sm"
          horizontalSpacing="md"
          // bg="var(--mantine-color-body)"
        >
          <Table.Thead bg="var(--mantine-color-default-hover)">
            <Table.Tr>
              {columns.map((column) => (
                <Table.Th key={column.key} w={column.width}>
                  <Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: "0.05em" }}>
                    {column.label}
                  </Text>
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row, index) => (
              <Table.Tr key={index}>
                {columns.map((column, columnIndex) => (
                  <Table.Td key={column.key} fw={columnIndex === 0 ? 600 : undefined} fz="sm">
                    {row[column.key]}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  )
}
