# AGENTS.md — Kasturi Workbench (`kasturi-pdf-studio`)

Strict architectural, release, and Obsidian Community Directory rules for this repository. Every automated agent and contributor must follow these invariants without exception.

## 1. Locked Canonical Naming & Identifiers
- **`manifest.json` `"id"`:** `kasturi-pdf-studio` *(NEVER change the plugin ID or repository slug; changing either breaks installed users' upgrades, download counters, and `data.json` sidecar storage).*
- **`manifest.json` `"name"`:** `Kasturi Workbench` *(Permanent umbrella brand — never rename based on feature additions).*
- **Companion Ecosystem Brands:**
  - Theme (`obsidian-kasturi`): `Kasturi`
  - Reference Vault (`kasturi-workspace-os`): `Kasturi Workspace OS`
- **`manifest.json` `"author"`:** `Hardik Sankhla` *(Plain ASCII text, zero emojis).*
- **Forbidden Directory Tokens in `manifest.json`:** NEVER include `PDF`, `EPUB`, `Obsidian`, `Plugin`, `Theme`, `&`, or emojis in `manifest.json` `name` or `author`. Keep `description` strictly English, concise, and free of the word `"Obsidian"`.

## 2. GitHub Release & Directory Bot Synchronization
Obsidian's Community Directory validates `manifest.json` against the **latest GitHub Release assets**, and flags `"No release matches your manifest version"` whenever `main` advances ahead of published tags.
1. Every version or `manifest.json` update MUST use a bare SemVer tag **without** a `v` prefix (e.g., `1.2.0`), matching both `manifest.json` (`"version"`) and a corresponding entry in `versions.json` + `package.json`.
2. Before tagging or pushing, run `npm run build`, `node --check main.js`, and unit/E2E verification tests (`npm test` / Playwright suite).
3. Push `main` AND the matching SemVer tag together (`git push origin main <version>`) so the GitHub Release workflow attaches attested `main.js`, `manifest.json`, and `styles.css`.
4. After the workflow succeeds, click **Check for new releases** on `https://community.obsidian.md/account/plugins/kasturi-pdf-studio`.

## 3. Code, DOM & CSS Architecture Hygiene
- **Zero Dynamic Code Execution & Unsafe DOM:** NEVER use `eval()`, `new Function()`, `vault.adapter`, `innerHTML`, `outerHTML`, or `insertAdjacentHTML`. Build all UI with Obsidian DOM helpers (`createEl`, `createDiv`, `DocumentFragment`).
- **Single Source of Truth (`styles.css`):** PDF Viewer / Workbench styles live solely in `styles.css`. Never duplicate `.pdf-studio-*` or `.pdf-drawer-*` rules in `theme.css` or CSS snippets.
- **Pixel-Locked Overlays & Compositor Performance:**
  - Anchor `.pdf-studio-layer` and normalized selection coordinates to `.textLayer` (falling back to `.canvasWrapper` / `.page`).
  - Keep `mix-blend-mode: normal` on `.pdf-studio-mark` highlights and `.page::after` tints, with zero `backdrop-filter: blur(...)` on scroll/overlay paths and `contain: layout style;` on `.pdfViewer .page`.
  - Keep `styles.css` with **zero `!important`** and **zero `sakura`** references.
- **Scoped Events & Virtualized Explorer Safety:**
  - Scope `pointerup`, `mouseup`, and `keyup` selection listeners strictly to `.pdfViewer` / `.pdf-viewer-container`, exiting immediately on collapsed selections; exit `pagerendered`/`textlayerrendered` early on unannotated pages.
  - Order File Explorer root items exclusively via `FileExplorerView.getSortedFolderItems` in native `display: block` flow (never apply CSS `display: flex` or `order` on `.nav-files-container > div`), and always invalidate `vChildren` / `infinityScroll` caches cleanly.
- **Sentence-Case UI Strings:** Use clean sentence case for all Command Palette titles and Settings headings without redundant plugin-name prefixes.
