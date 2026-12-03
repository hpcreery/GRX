import { Button, Highlight, Kbd, Text } from "@mantine/core"
import { useOs } from "@mantine/hooks"
import { Spotlight, spotlight } from "@mantine/spotlight"
import { IconFileText, IconHash, IconSearch } from "@tabler/icons-react"
import { useNavigate } from "@tanstack/react-router"
import MiniSearch from "minisearch"
import type { JSX } from "react"
import { useEffect, useMemo, useState } from "react"
import type { SearchEntry } from "../../plugins/docs-search-index"

type Result = SearchEntry & { terms: string[] }

const MAX_RESULTS = 30
const SNIPPET_RADIUS = 70

function createSearch(entries: SearchEntry[]): MiniSearch<SearchEntry> {
  const search = new MiniSearch<SearchEntry>({
    fields: ["section", "page", "text"],
    storeFields: ["group", "page", "section", "url", "hash", "text"],
    searchOptions: {
      boost: { section: 3, page: 2 },
      prefix: true,
      // short terms stay exact, otherwise fuzzy matching adds noisy hits
      fuzzy: (term) => (term.length > 4 ? 0.2 : false),
      combineWith: "AND",
    },
  })
  search.addAll(entries)
  return search
}

// Show the part of the text around the first matched term so the user sees why it matched.
function makeSnippet(text: string, terms: string[]): string {
  if (!text) return ""
  const lower = text.toLowerCase()
  const positions = terms.map((term) => lower.indexOf(term.toLowerCase())).filter((index) => index >= 0)
  const first = positions.length > 0 ? Math.min(...positions) : 0
  const start = Math.max(0, first - SNIPPET_RADIUS)
  const end = Math.min(text.length, first + SNIPPET_RADIUS * 2)
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`
}

export function DocsSearchButton(): JSX.Element {
  const os = useOs()
  const modifier = os === "macos" ? "⌘" : "Ctrl"
  return (
    <Button
      variant="default"
      c="dimmed"
      fw={400}
      w={220}
      leftSection={<IconSearch size={16} stroke={1.5} />}
      rightSection={<Kbd size="xs">{modifier} K</Kbd>}
      justify="space-between"
      onClick={spotlight.open}
      visibleFrom="xs"
      aria-label="Search documentation"
    >
      Search
    </Button>
  )
}

export function DocsSearch(): JSX.Element {
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [search, setSearch] = useState<MiniSearch<SearchEntry> | null>(null)
  const [entries, setEntries] = useState<SearchEntry[]>([])

  // The index is generated at build time and loaded on first use to keep the initial bundle small.
  useEffect(() => {
    let cancelled = false
    import("virtual:docs-search-index").then((module) => {
      if (cancelled) return
      setEntries(module.default)
      setSearch(createSearch(module.default))
    })
    return () => {
      cancelled = true
    }
  }, [])

  const results = useMemo<Result[]>(() => {
    if (!search) return []
    if (!query.trim()) {
      return entries.filter((entry) => !entry.hash || entry.section === "").map((entry) => ({ ...entry, terms: [] }))
    }
    return search.search(query).slice(0, MAX_RESULTS) as unknown as Result[]
  }, [search, entries, query])

  const grouped = useMemo(() => {
    const groups = new Map<string, Result[]>()
    for (const result of results) {
      groups.set(result.group, [...(groups.get(result.group) ?? []), result])
    }
    return Array.from(groups.entries())
  }, [results])

  const open = (result: Result): void => {
    navigate({ to: result.url, hash: result.hash || undefined })
  }

  return (
    <Spotlight.Root query={query} onQueryChange={setQuery} shortcut={["mod + K", "/"]} scrollable maxHeight={480}>
      <Spotlight.Search placeholder="Search the documentation…" leftSection={<IconSearch size={18} stroke={1.5} />} />
      <Spotlight.ActionsList>
        {grouped.length > 0 ? (
          grouped.map(([group, items]) => (
            <Spotlight.ActionsGroup key={group} label={group}>
              {items.map((result) => {
                const isPage = !result.section || result.section === result.page
                const snippet = makeSnippet(result.text, result.terms)
                return (
                  <Spotlight.Action key={result.id} onClick={() => open(result)}>
                    {isPage ? <IconFileText size={18} stroke={1.5} /> : <IconHash size={18} stroke={1.5} />}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <Highlight highlight={result.terms} fw={600} size="sm">
                        {isPage ? result.page : `${result.page} › ${result.section}`}
                      </Highlight>
                      {snippet && (
                        <Highlight highlight={result.terms} size="xs" c="dimmed" lineClamp={2}>
                          {snippet}
                        </Highlight>
                      )}
                    </div>
                  </Spotlight.Action>
                )
              })}
            </Spotlight.ActionsGroup>
          ))
        ) : (
          <Spotlight.Empty>
            <Text size="sm">{search ? "Nothing found" : "Loading search index…"}</Text>
          </Spotlight.Empty>
        )}
      </Spotlight.ActionsList>
    </Spotlight.Root>
  )
}
