# Kasturi Workbench

**Kasturi — Official Obsidian Theme Ecosystem** *(Companion Plugin — id: `kasturi-pdf-studio`)*
Made by [Hardik Sankhla](https://github.com/Hardik-Sankhla) (https://github.com/Hardik-Sankhla)

Zero-reload PDF annotations, structured research observations, offline library progress tracking, two-way fenced Companion Markdown sync, 1-click research deliverable exporters, and Social / GitHub Profile README shareable cards for **Obsidian**. All annotations and library metadata live safely in local `data.json` + Markdown notes—never mutating your `.pdf` files on disk.

<p align="center">
  <img src="./assets/kasturi-pdf-studio-tour.gif" alt="Kasturi Workbench Interactive Tour" width="94%" />
</p>

> Full HD 60fps MP4: [`./assets/kasturi-pdf-studio-tour.mp4`](./assets/kasturi-pdf-studio-tour.mp4)

### Visual Showcase (`1440×900` @ 2x DPR)

| Split Workspace, Floating Capsule &amp; 6-Ink Workbench | Personal Library &amp; Research OS (`Library Dashboard.md`) |
|---|---|
| ![Kasturi Workbench Split View](./assets/kasturi-hero-preview.png) | ![Personal Library OS](./assets/kasturi-library-dashboard.png) |

| Right Sidebar Notes &amp; Deliverable Sync | Warm Sepia &amp; Dark Inverted Paper Modes |
|---|---|
| ![Right Sidebar Notes &amp; Export](./assets/kasturi-notes-export.png) | ![Sepia &amp; Dark Paper Modes](./assets/kasturi-pdf-paper-modes.png) |

| Kasturi Share Studio (PNG Cards &amp; GitHub README SVG) | |
|---|---|
| ![Kasturi Share Studio](./assets/kasturi-flex-studio.png) | |

---

## Modular Architecture (`src/` → `main.js` via `esbuild`)

| Module | Responsibility |
| :--- | :--- |
| `src/constants.js` | Kasturi swatches, observation types (`Note`, `Claim`, `Evidence`, `Method`, `Question`, `Limitation`), SVG icon shapes, DOM helpers |
| `src/popover.js` | Viewport &amp; `.pdf-toolbar` clamped floating selection popover (`ResizeObserver` + scroll), quick swatches, observation pills, zero focus theft |
| `src/library-sync.js` | Offline reading progress tracker (`pagechanging`), auto-resume page on reopen, vault PDF indexer, two-way fenced Companion Note sync (`<!-- kasturi-annotations:start/end -->`) |
| `src/deliverables.js` | Cross-PDF search modal + 1-click exporters for **Literature Synthesis Matrix**, **Study Flashcards Pack**, and **Annotated Bibliography Dossier** |
| `src/shareables.js` | Client-side Canvas PNG share card generator (16:9 / 1:1 / 9:16) + GitHub profile `README.md` Dark/Light SVG stats card exporter |
| `src/sidebar-view.js` | Context-aware Right Sidebar (`Reading &amp; Notes` in Markdown/Vault mode, `Kasturi Workbench` 6-ink single-row + `2×2` actions in PDF mode) &amp; permanent `Kasturi Library` view |
| `src/main.js` | Unified Obsidian plugin lifecycle (`kasturi-pdf-studio`), context leaf tracking (`activeMount`, `activeMarkdownContext`, `insertQuoteIntoActiveNote`), PDF.js overlay rendering, compact toolbar strip, native `FileExplorerView.getSortedFolderItems` root priority helper, commands, and settings |

---

## Features &amp; Controls

- **Context-Aware Floating Selection Popover:** Compact two-tier capsule calibrated for both Dark (`Dusk`/`Midnight`) and Light (`Vellum`/`Alabaster`) modes with Highlight/Underline toggle, 5 calibrated quick swatches, Observation Type pills (`Note`, `Claim`, `Evidence`, `Method`, `Question`, `Limitation`), `#tags` with 1-click quick chips (`+definition`, `+question`, `+thesis`, `+results`, `+compute`, `+insight`), `Save` (`Ctrl/Cmd+Enter`), `Save &amp; Copy Link`, and `Cancel` (`Esc`).
- **One-Stop Right Sidebar w/ `☰` Navigator &amp; Live Cursor Glimpse (`Reading &amp; Notes` / `Kasturi Workbench` &amp; `Kasturi Library`):** Calm topbar (`<= 36px`) featuring a 3-line `☰` selector menu (`HOME`, `LIBRARY`, `KANBAN`, `KASTURI`, `SYSTEMS`, `ENG &amp; CAREER`, `READING &amp; NOTES`, `APPEARANCE`) whose live preview pane responds instantaneously to cursor hover (telemetry, shelf items, or 1-click theme/stationery controls) before clicking through. Automatically flips between **Markdown / Vault Mode** (`Reading &amp; Notes`: Active Note metadata + `Copy Wikilink`/`Open Library`, clickable `Continue Reading` rows to resume PDFs in one click, and clickable `Recent Highlights` cards) and **PDF Reader Mode** (`Workbench`: `Annotate` \| `Notes` w/ `Matrix | Cards | Bib` export bar, inline `4-pill` status bar, 5 tools, single-row `6`-ink + `+` custom picker + inline Opacity slider, `2×2` actions, and Paper/Zoom controls).
- **1-Click Workspace Layout Reset (`↩` Leftmost Ribbon Button):** Dedicated curved reset-arrow action pinned at the top of Obsidian's leftmost ribbon, sidebar topbars, and Command Palette (`Reset workspace layout to default`) to restore broken or accidentally dragged sidebars immediately.
- **Offline Library &amp; Two-Way Companion Notes:** Tracks current page, page count, and active reading time per PDF, resumes at your last page on reopen, and syncs highlights/observations inside fenced `<!-- kasturi-annotations:start/end -->` blocks under `Library/Notes/<Title> - Notes.md` without touching user prose outside the fence.
- **1-Click Research Deliverable Exporters:** Generate **Literature Synthesis Matrix (`.md`)**, **Study Flashcards Pack (`.md` with collapsible `<details>`)**, and **Annotated Bibliography Dossier (`.md`)** directly from the Right Sidebar or Command Palette.
- **Social Shareables &amp; GitHub Profile Studio:** Centered wide curved popup (`860px`, `16px` radius) exporting high-DPI PNG share cards (`16:9`, `1:1`, `9:16`) and standalone Dark/Light GitHub stats SVGs via header `Share` buttons or Command Palette.
- **Zero-`!important` &amp; Zero-`backdrop-filter` Stylesheet:** Scoped selector specificity built with zero `!important`, zero `:has()`, zero `backdrop-filter: blur(...)`, `contain: layout style`, and `mix-blend-mode: normal` RGBA overlays.

---

## Installation

1. Install **Kasturi Workbench** from the Obsidian Community Plugins directory, via BRAT (`Hardik-Sankhla/kasturi-pdf-studio`), or download `manifest.json`, `main.js`, and `styles.css` from [Releases](https://github.com/Hardik-Sankhla/kasturi-pdf-studio/releases/latest) into `<YourVault>/.obsidian/plugins/kasturi-pdf-studio/`.
2. Enable **Kasturi Workbench** under **Settings → Community plugins**.

---

## Permissions &amp; Privacy

- **Local-First Sidecar Storage:** Annotations, structured observations, and reading progress stay strictly inside Obsidian's plugin data (`data.json` via `loadData()` / `saveData()`) and local Markdown files inside your vault. `.pdf` binaries are never altered on disk.
- **Zero Network &amp; Zero Dynamic Code Execution:** Makes `0` external network requests (`0` telemetry, `0` analytics) and executes `0` dynamic scripts (`0` `eval()` or `new Function()` calls). Built deterministically from `src/` with GitHub SLSA artifact provenance attestations so `npm ci && npm run build` reproduces `main.js` byte-for-byte.
- **Write-Only Clipboard Access (User-Initiated Only):** Calls `navigator.clipboard.writeText()` / `navigator.clipboard.write()` strictly when you explicitly click **Copy quote**, **Copy callout**, **Copy Wikilink**, or **Copy PNG / SVG / Markdown** in the Share Studio. Never reads your system clipboard (`0` `clipboard.read()` / `readText()` calls).
- **Local Vault Enumeration Scope:** Uses `vault.getFiles()` / `vault.getMarkdownFiles()` strictly in local memory when indexing `.pdf` files for your offline library (`Index vault PDFs`) and computing local workspace note/task counts. File paths and contents never leave your vault.

---

<p align="center">
  <strong>Kasturi — Official Obsidian Theme Ecosystem</strong> · v1.2.0 (<a href="./CHANGELOG.md">Changelog</a>)<br/>
  Made by <a href="https://github.com/Hardik-Sankhla">Hardik Sankhla</a> · <a href="./LICENSE">MIT License</a>.
</p>
