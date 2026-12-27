# Kasturi Research & PDF Studio

**Kasturi 🌸 — Official Obsidian Theme Ecosystem** *(Companion Plugin — id: `kasturi-pdf-studio`)*  
Made with ❤️ &amp; 🌸 by [Hardik Sankhla](https://github.com/Hardik-Sankhla) (https://github.com/Hardik-Sankhla)

Zero-reload PDF annotations, structured research observations, offline library progress tracking, two-way fenced Companion Markdown sync, 1-click research deliverable exporters, and Social / GitHub Profile README shareable flex cards for **Obsidian**. All annotations and library metadata live safely in local `data.json` + Markdown notes—never mutating your `.pdf` files on disk.

<p align="center">
  <img src="./assets/kasturi-pdf-studio-tour.gif" alt="Kasturi Research &amp; PDF Studio Interactive Tour" width="94%" />
</p>

> Full HD MP4: [`./assets/kasturi-pdf-studio-tour.mp4`](./assets/kasturi-pdf-studio-tour.mp4)

---

## Modular Architecture (`src/` → `main.js` via `esbuild`)

| Module | Responsibility |
| :--- | :--- |
| `src/constants.js` | Kasturi swatches, observation types (`Note`, `Claim`, `Evidence`, `Method`, `Question`, `Limitation`), SVG icon shapes, DOM helpers |
| `src/popover.js` | Viewport-clamped floating selection popover, quick swatches, observation type pills, quick-tag chips, zero focus-theft controls |
| `src/library-sync.js` | Offline reading progress tracker (`pagechanging`), auto-resume page on reopen, vault PDF indexer, two-way fenced Companion Note sync (`<!-- kasturi-annotations:start/end -->`) |
| `src/deliverables.js` | Cross-PDF search modal + 1-click exporters for **Literature Synthesis Matrix**, **Study Flashcards Pack**, and **Annotated Bibliography Dossier** |
| `src/shareables.js` | Client-side Canvas PNG wrapped card generator (16:9 / 1:1 / 9:16) + GitHub profile `README.md` Dark/Light SVG stats card exporter |
| `src/main.js` | Unified Obsidian plugin lifecycle (`kasturi-pdf-studio`), PDF.js overlay rendering, drawer UI, command palette, and settings |

---

## Features &amp; Controls

- **Context-Aware Floating Selection Popover:** Highlight/Underline toggle, 6 calibrated swatches, Observation Type pills (`Note`, `Claim`, `Evidence`, `Method`, `Question`, `Limitation`), `#tags` with 1-click quick chips (`+definition`, `+question`, `+thesis`, `+results`, `+compute`, `+insight`), `Save` (`Ctrl/Cmd+Enter`), `Save & Copy Link`, and `Cancel` (`Esc`).
- **Offline Library & Two-Way Companion Notes:** Tracks current page, page count, and active reading time per PDF, resumes at your last page on reopen, and syncs highlights/progress inside fenced `<!-- kasturi-annotations:start/end -->` blocks under `Library/Notes/<Title> - Notes.md` without touching user prose outside the fence.
- **1-Click Research Deliverable Exporters:** Generate **Literature Synthesis Matrix (`.md`)**, **Study Flashcards Pack (`.md` with collapsible `<details>`)**, and **Annotated Bibliography Dossier (`.md`)** directly from the drawer or Command Palette.
- **Social Shareables & GitHub Profile README Studio:** Render high-res PNG flex cards and standalone Dark/Light GitHub stats SVGs + copy-ready Markdown snippets.
- **Zero-`!important` Stylesheet:** Scoped selector specificity built with zero `!important` overrides.

---

## Installation

1. Install **Kasturi Research & PDF Studio** via BRAT (`Hardik-Sankhla/kasturi-pdf-studio`), the Kasturi installer, or download `manifest.json`, `main.js`, and `styles.css` from [Releases](https://github.com/Hardik-Sankhla/kasturi-pdf-studio/releases/latest) into `<YourVault>/.obsidian/plugins/kasturi-pdf-studio/`.
2. Enable **Kasturi Research & PDF Studio** under **Settings → Community plugins**.

---

## Permissions &amp; Privacy

- **Local-First Sidecar Storage:** Annotations, observations, and reading progress stay in Obsidian plugin data (`data.json`) and local Markdown files inside your vault. Zero telemetry, zero external API calls.
- **Explicit Export & Clipboard Actions:** Copying quotes, Markdown snippets, or card images runs only on explicit user click.

---

<p align="center">
  <strong>Kasturi 🌸 — Official Obsidian Theme Ecosystem</strong> · v1.1.0 (<a href="./CHANGELOG.md">Changelog</a>)<br/>
  Made with ❤️ &amp; 🌸 by <a href="https://github.com/Hardik-Sankhla">Hardik Sankhla</a> · <a href="./LICENSE">MIT License</a>.
</p>
