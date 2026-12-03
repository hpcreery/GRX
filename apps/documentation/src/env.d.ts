/// <reference types="vite/client" />

declare const __APP_VERSION__: string

declare module "virtual:docs-search-index" {
  import type { SearchEntry } from "../plugins/docs-search-index"
  const entries: SearchEntry[]
  export default entries
}
