import { CodeHighlight } from "@mantine/code-highlight"
import type { JSX } from "react"

type SnippetProps = {
  code: string
  language?: string
}

export function Snippet({ code, language = "typescript" }: SnippetProps): JSX.Element {
  return <CodeHighlight code={code} language={language} radius="md" withBorder styles={{ code: { padding: 10 } }} />
}
