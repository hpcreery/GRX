import { readdirSync, readFileSync } from "node:fs"
import { join, relative, resolve, sep } from "node:path"
import ts from "typescript"
import type { Plugin } from "vite"

export type SearchEntry = {
  id: string
  group: string
  page: string
  section: string
  url: string
  hash: string
  text: string
}

const VIRTUAL_ID = "virtual:docs-search-index"
const RESOLVED_ID = `\0${VIRTUAL_ID}`

// Object keys whose string values are identifiers or config rather than readable content.
const IGNORED_KEYS = new Set(["key", "id", "to", "language", "kind", "variant", "type", "color", "size"])

type Section = { id: string; title: string; text: string[] }

function collectFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return collectFiles(path)
    return path.endsWith(".tsx") ? [path] : []
  })
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

function jsxAttribute(node: ts.JsxOpeningLikeElement, name: string): ts.JsxAttribute | undefined {
  return node.attributes.properties.find((prop): prop is ts.JsxAttribute => ts.isJsxAttribute(prop) && prop.name.getText() === name)
}

function literalValue(node: ts.Node | undefined): string | undefined {
  if (!node) return undefined
  if (ts.isJsxExpression(node)) return literalValue(node.expression)
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  return undefined
}

function plainText(node: ts.Node): string {
  const parts: string[] = []
  const walk = (child: ts.Node): void => {
    if (ts.isJsxAttributes(child)) return
    if (ts.isJsxText(child)) parts.push(child.text)
    else if (ts.isStringLiteral(child) || ts.isNoSubstitutionTemplateLiteral(child)) parts.push(child.text)
    ts.forEachChild(child, walk)
  }
  walk(node)
  return clean(parts.join(" "))
}

function extractRoute(source: string, fileName: string): { pageTitle: string; sections: Section[] } {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)

  // Top-level string constants rendered through <Snippet code={name} /> belong to the section that renders them.
  const constants = new Map<string, string>()
  for (const statement of sf.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      const value = literalValue(declaration.initializer)
      if (ts.isIdentifier(declaration.name) && value !== undefined) constants.set(declaration.name.text, value)
    }
  }

  const snippetConstant = (attribute: ts.JsxAttribute): string | undefined => {
    if (attribute.name.getText() !== "code" || !attribute.initializer || !ts.isJsxExpression(attribute.initializer)) return undefined
    const expression = attribute.initializer.expression
    return expression && ts.isIdentifier(expression) && constants.has(expression.text) ? expression.text : undefined
  }

  const usedConstants = new Set<string>()
  const findUsedConstants = (node: ts.Node): void => {
    if (ts.isJsxAttribute(node)) {
      const name = snippetConstant(node)
      if (name) usedConstants.add(name)
    }
    ts.forEachChild(node, findUsedConstants)
  }
  findUsedConstants(sf)

  const sections: Section[] = [{ id: "", title: "", text: [] }]
  let pageTitle = ""
  const push = (text: string): void => {
    const value = clean(text)
    if (/[A-Za-z0-9]/.test(value)) sections[sections.length - 1].text.push(value)
  }

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && usedConstants.has(node.name.text)) return

    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "Title") {
      const headingId = literalValue(jsxAttribute(node.openingElement, "id")?.initializer)
      const title = plainText(node)
      if (headingId) {
        sections.push({ id: headingId, title, text: [] })
        if (!pageTitle && jsxAttribute(node.openingElement, "order")?.initializer?.getText() === "{1}") pageTitle = title
      } else {
        push(title)
      }
      return
    }

    if (ts.isJsxAttribute(node)) {
      const name = snippetConstant(node)
      if (name) push(constants.get(name) as string)
      else if (node.name.getText() === "code") push(literalValue(node.initializer) ?? "")
      return
    }

    if (ts.isJsxText(node)) {
      push(node.text)
      return
    }

    if (ts.isCallExpression(node) && node.expression.getText().startsWith("createFileRoute")) return

    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const parent = node.parent
      if (ts.isPropertyAssignment(parent) && parent.name === node) return
      if (ts.isPropertyAssignment(parent) && IGNORED_KEYS.has(parent.name.getText())) return
      push(node.text)
      return
    }

    ts.forEachChild(node, visit)
  }
  visit(sf)

  return { pageTitle, sections }
}

function routeUrl(routesDir: string, file: string): string {
  const parts = relative(routesDir, file)
    .replace(/\.tsx$/, "")
    .split(sep)
  if (parts[parts.length - 1] === "index") parts.pop()
  return `/${parts.join("/")}`
}

// Previews are rendered from data in previews.ts rather than from JSX, so index them separately.
function extractPreviews(source: string, startMarker: string, endMarker: string): { id: string; title: string; description: string }[] {
  const start = source.indexOf(startMarker)
  const end = source.indexOf(endMarker, start)
  if (start === -1 || end === -1) return []
  const block = source.slice(start, end)
  const matches = block.matchAll(/id: "([^"]+)",\s*title: "([^"]+)",\s*description: "((?:[^"\\]|\\.)*)"/g)
  return Array.from(matches, (match) => ({ id: match[1], title: match[2], description: match[3].replace(/\\"/g, '"') }))
}

export function buildSearchIndex(root: string): SearchEntry[] {
  const routesDir = resolve(root, "src/routes")
  const entries: SearchEntry[] = []
  const pageTitles = new Map<string, string>()

  for (const file of collectFiles(routesDir).sort()) {
    if (relative(routesDir, file).startsWith("__root")) continue

    const url = routeUrl(routesDir, file)
    const { pageTitle, sections } = extractRoute(readFileSync(file, "utf8"), file)
    const page = pageTitle || url
    const group = url.startsWith("/viewer") ? "Viewer" : url.startsWith("/engine") ? "Engine" : "Docs"
    pageTitles.set(url, page)

    for (const section of sections) {
      const text = section.text.join(" ")
      if (!section.id && !text) continue
      entries.push({
        id: `${url}#${section.id}`,
        group,
        page,
        section: section.id ? section.title : "",
        url,
        hash: section.id,
        text,
      })
    }
  }

  const previewsSource = readFileSync(resolve(root, "src/docs/previews.ts"), "utf8")
  const previewGroups = [
    { url: "/engine/symbols", items: extractPreviews(previewsSource, "export const symbolPreviews", "export const shapePreviews") },
    { url: "/engine/shapes", items: extractPreviews(previewsSource, "export const shapePreviews", "export const frameworkSnippets") },
  ]
  for (const { url, items } of previewGroups) {
    for (const item of items) {
      entries.push({
        id: `${url}#${item.id}`,
        group: "Engine",
        page: pageTitles.get(url) ?? url,
        section: item.title,
        url,
        hash: item.id,
        text: item.description,
      })
    }
  }

  return entries
}

export function docsSearchIndex(): Plugin {
  let root = process.cwd()
  return {
    name: "docs-search-index",
    configResolved(config) {
      root = config.root
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined
    },
    load(id) {
      if (id !== RESOLVED_ID) return undefined
      return `export default ${JSON.stringify(buildSearchIndex(root))}`
    },
    handleHotUpdate({ file, server }) {
      const isContent = file.includes(`${sep}src${sep}routes${sep}`) || file.endsWith(`${sep}docs${sep}previews.ts`)
      if (!isContent) return undefined
      const module = server.moduleGraph.getModuleById(RESOLVED_ID)
      if (module) {
        server.moduleGraph.invalidateModule(module)
        server.ws.send({ type: "full-reload" })
      }
      return undefined
    },
  }
}
