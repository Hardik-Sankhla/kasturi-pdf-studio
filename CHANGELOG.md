# Changelog — Kasturi Workbench

**Kasturi — Official Obsidian Theme Ecosystem** *(Companion Plugin — `kasturi-pdf-studio`)*  
Made by [Hardik Sankhla](https://github.com/Hardik-Sankhla) (`https://github.com/Hardik-Sankhla`)

This plugin follows [Semantic Versioning](https://semver.org/).

---

## [1.2.0] — 2026-12-30 *(Canonical Rename to Kasturi Workbench, Geometry Lock & Listener Scoping)*

### Changed & Fixed
- **Canonical Community Directory Branding (`manifest.json`, `package.json`, `src/*.js`, `assets/kasturi-workbench-icon.svg`):** Locked plugin display `name` to `"Kasturi Workbench"` (keeping `"id": "kasturi-pdf-studio"` and repository slug unchanged), plain-text `author: "Hardik Sankhla"`, and updated sidebar & toolbar icon to Lucide `"layers"`.
- **Pixel-Locked `.textLayer` / `.canvasWrapper` Coordinates (`src/main.js`, `styles.css`):** Normalized `snapshotRange()` boxes and proportional `.pdf-studio-layer` bounds directly against `:scope > .textLayer` (falling back to `:scope > .canvasWrapper` and `.page`), synced live on `scalechanging`, and added `contain: layout style` on `.pdfViewer .page`.
- **GPU Compositor Optimization (`styles.css`, `src/constants.js`):** Replaced `mix-blend-mode: multiply` / `screen` on highlight marks and sepia page wash with `mix-blend-mode: normal` + calibrated `rgba()` fills (`hexToRgba`), and removed `backdrop-filter: blur(8px)` from `.pdf-studio-popover`.
- **`ResizeObserver` & Scroll Popover Clamping (`src/popover.js`):** Clamped selection popover & note editor strictly inside `.pdf-container` ∩ `.pdf-viewer-container` below `.pdf-toolbar.bottom + 6`, repositioning live via `ResizeObserver` + passive scroll listeners against `snap.anchorRange`.
- **Scoped Selection Listeners & `O(1)` Page Fast-Path (`src/main.js`):** Moved `pointerup` / `mouseup` / `keyup` off `activeDocument` onto `.pdf-viewer-container` / `.pdfViewer` with synchronous `!sel || sel.isCollapsed` early exit, added `O(1)` annotated-page Set skip + `DocumentFragment` batching in `renderPage()`, and added single-mount `refreshDrawer(m)`.

---

## [1.1.6] — 2026-12-29 *(Late PDF Toolbar Mount Recovery)*

### Fixed
- **Late Toolbar Host Appearance (`src/main.js`, `src/toolbar-strip.mjs`):** If the PDF toolbar host is not present at the first plugin mount, wait for the `.pdf-container`'s direct children to change and attach the Studio controls when the host appears. Reuse the strip if PDF.js replaces its toolbar and disconnect the observer after attachment or leaf teardown.

---

## [1.1.5] — 2026-12-29 *(PDF Selection Input Fast Path)*

### Fixed & Optimized
- **Scoped Live Selection Caching (`src/main.js`, `src/selection-cache.mjs`):** Skip full range snapshots on ordinary keyups and only cache keyboard selection changes targeted inside a PDF viewer, avoiding unnecessary selection-tree traversal while typing in sidebar/popover controls.

---

## [1.1.4] — 2026-12-29 *(Large-Folder `infinityScroll` Cache Invalidation & Portal Showcase Update)*

### Fixed
- **`infinityScroll` Reorder Cache Invalidation &amp; `hidden` State Healing (`src/main.js`):** Fixed an edge case in Obsidian's `vChildren.setChildren` (`parent === owner` skipping `info.computed = false` invalidation when root folders/files are reordered) and added full `fileItems` `info.hidden = false; info.computed = false` + `infinityScroll.invalidateAll()` + `compute(true)` healing on load/unload. Expanding multiple directories with 20–100+ files now renders and scrolls every item seamlessly without disappeared folders or virtualizer gaps.

---

## [1.1.3] — 2026-12-29 *(Obsidian Community Directory Compliance, Native Virtualizer Sort & Ribbon Icon Fix)*

### Fixed
- **Restored Canonical Directory Name &amp; Eliminated Dynamic Code Execution (`manifest.json`, `src/main.js`, `src/shareables.js`):** Restored `"name": "Kasturi PDF Studio"` in `manifest.json` to match the registered Obsidian Community Directory entry, removed `new Function(...)` and `vault.adapter.read(...)` completely so `main.js` passes static analysis with `0` dynamic code execution, standardized Command Palette names &amp; Settings headings to strict sentence case without redundant plugin-name prefixes, and documented write-only clipboard &amp; local vault enumeration scopes in `README.md`.
- **Native `FileExplorerView.getSortedFolderItems` Root Sorting (`src/main.js`):** Replaced CSS `display: flex` + `order` sorting on `.nav-files-container > div` with a native JavaScript sort inside `FileExplorerView.getSortedFolderItems(folder)` (affecting only vault root items and restoring cleanly on `onunload()`), plus folder-scoped `getFolderByPath` lookups in `listFilesInFolder()`. Eliminates virtual-scroller (`vInfinityScroll`) spacer desynchronization, mid-tree black gaps, and culled root dashboards when large folders expand.
- **Full-Size Leftmost Ribbon Reset Icon (`src/main.js`):** Switched `addRibbonIcon` to Obsidian's built-in `24×24` Lucide `"undo-2"` icon (and scaled `"kasturi-reset-layout"` by `4.1667×` for Obsidian's `100×100` `addIcon` viewBox) so the top-left layout reset button renders crisp and full-sized instead of a 1px speck.
- **Zero-Annotation `renderAll`/`clearOverlays` Fast Exit (`src/main.js`):** Skips `querySelectorAll(".pdf-studio-layer")` DOM scans across 2,000+ page PDFs when no overlay layers exist (`!items.length && !m.hasLayers`).

---

## [1.1.2] — 2026-12-28 *(Large-PDF Zero-Lag Engine & Focus-Loop Hotfix)*

### Fixed & Optimized
- **Eliminated `revealLeaf` Focus-Stealing &amp; `layout-change` Loop (`src/main.js`):** Removed automatic `ensureSidebarLeaf(true)` calls from `onActiveOrOpen()` and coalesced `file-open` / `active-leaf-change` / `layout-change` bursts into a single 16ms pass so opening large PDFs never hijacks focus or prevents switching to `Backlinks`, `Library`, or `Outline`.
- **Safe Main-Leaf `openPdfAtPage` &amp; Bounded Mount Backoff (`src/main.js`, `src/library-sync.js`):** Opening PDFs from the right sidebar now targets an unpinned main workspace content leaf (`openFile` + `pendingPageJumps` deferred cleanly until `pagesinit`) instead of setting `viewer.currentPageNumber` before `pagesCount` loads, and replaced the permanent `1000ms` polling `setInterval` with an idle-zero backoff mount check and `O(1)` root-only File Explorer observer (`subtree: false`).
- **Zero-I/O &amp; Zero-Scan PDF Page Scrolling (`5.1 ms` / 100 pages):** Removed continuous Markdown companion-note disk rewrites (`scheduleNoteSync`) from passive `pagechanging` scroll ticks, added a 15s TTL cache to `getQuickTelemetry()` (skipped completely in PDF mode), added `O(1)` `updateProgressOnly()` &amp; fast-exit `renderPage()`, and replaced the heavy 3-stage GPU `filter: sepia(...)` canvas shader with a lightweight `.page::after` warm vellum overlay.

---

## [1.1.1] — 2026-12-28 *(One-Stop Command Navigator, Live Cursor Glimpse & 1-Click Layout Reset)*

### Added & Fixed
- **One-Stop Right Sidebar w/ `☰` Architectural Selector &amp; Cursor-Responsive Glimpse (`src/sidebar-view.js`, `styles.css`):** Added a crisp 3-line `☰` menu trigger revealing an uppercase hairline navigator (`HOME`, `LIBRARY`, `KANBAN`, `KASTURI`, `SYSTEMS`, `ENG &amp; CAREER`, `READING &amp; NOTES`, `APPEARANCE`). Hovering any row updates the live Glimpse preview pane instantaneously with real telemetry, clickable shelf/file items, and 1-click **Appearance Studio** controls (`Dusk`, `Midnight`, `Vellum`, `Alabaster`, notebook stationery, ambient petals, and `Open Share Studio`).
- **Leftmost `↩` Reset Default Layout Ribbon Action (`src/main.js`, `styles.css`):** Added a dedicated curved reset-arrow button (`order: -1`) at the top of the leftmost vertical ribbon, inside sidebar topbars, and in Command Palette (`kasturi-pdf-studio:reset-workspace-layout`) to restore default left (`Files`, `Search`, `Bookmarks`), main (`Dashboard.md`), and right (`Kasturi Studio`, `Library`, native panes) workspace splits in one click.
- **Lazy PDF Quick-Jump &amp; Notes Deliverables Strip:** Deferred PDF-mode `☰` drawer rendering cleanly so Vault Mode keeps zero duplicate DOM nodes, fixed Active Note `wordCount` / wikilink metadata, and added a compact `Matrix | Cards | Bib` deliverables strip inside the `Notes` tab.

---

## [1.1.0] — 2026-12-28 *(Offline Reading, Docked Research Studio & Personal Library OS Release)*

### Added & Redesigned
- **Context-Aware Right Sidebar (`Reading & Notes` / `Kasturi Studio` & `Kasturi Library`):** Replaced the legacy in-pane pull drawer, native `<select>` dropdowns, and heavy button grids with calm permanent Obsidian Right Sidebar tabs (`VIEW_TYPE_KASTURI_SIDEBAR` + `VIEW_TYPE_KASTURI_LIBRARY`). Automatically switches between **Vault / Markdown Mode** (`Reading & Notes`: Active Note Card, clickable Continue Reading rows with hover note icons, and click-to-insert Recent Highlights) and **PDF Reader Mode** (`Kasturi Studio`: `Annotate | Notes (n)` tabs, compact page-progress & 4-pill `Unread | Reading | Done | Ref` status card, 5 tools, single-row 6-ink + `+` custom color picker + inline Opacity slider, `2×2` actions + `Clear Page`, Paper + Zoom controls). `Kasturi Library` features a single slim 4-cell telemetry bar, `All | Reading | Done` filter strip, clickable shelf rows, and bottom export bar.
- **Compact Two-Tier Floating Selection Popover (`src/popover.js`):** Near-selection capsule (40px collapsed Tier 1) clamped inside `.pdf-viewer-container` with Light (`Vellum`/`Alabaster`) and Dark (`Dusk`/`Midnight`) contrast calibration, `Highlight` / `Underline` toggle, 5-color quick swatch strip, Observation Type pills (`Note`, `Claim`, `Evidence`, `Method`, `Question`, `Limitation`), `#tags` input with quick-tag chips (`+definition`, `+question`, `+thesis`, `+results`, `+compute`, `+insight`), `Save` (`Ctrl/Cmd+Enter`), `Save & Copy Link`, and `Cancel` (`Esc`) without stealing the active PDF selection.
- **Modular ES Architecture (`src/` → `esbuild`):** Organized plugin source cleanly into `src/constants.js`, `src/popover.js`, `src/library-sync.js`, `src/deliverables.js`, `src/shareables.js`, `src/sidebar-view.js`, and `src/main.js` under the existing `kasturi-pdf-studio` ID.
- **Schema v3 Tags, Research Observations & Library Metadata:** Non-destructive migration preserving v2 coordinates while adding per-annotation `obsType`, `tags[]`, and per-PDF `store.library[path]` (`title`, `author`, `status`, `currentPage`, `totalPages`, `rating`, `coverColor`, `readingTimeMinutes`, `lastReadAt`, `addedAt`, `notePath`).
- **Offline Reading Progress, Auto-Resume & Two-Way Companion Notes (`src/library-sync.js`):** Tracks `currentPage` / `totalPages` on `pagechanging` and `pagesinit`, accumulates idle-aware reading time, resumes reopening PDFs to the saved page, and mirrors highlights/observations inside fenced `<!-- kasturi-annotations:start -->` ... `<!-- kasturi-annotations:end -->` blocks under `Library/Notes/<Title> - Notes.md`.
- **1-Click Research Deliverables & Shareables (`src/deliverables.js`, `src/shareables.js`):** Added **Literature Synthesis Matrix**, **Study & Exam Flashcards Pack**, and **Annotated Bibliography Dossier** exporters, cross-PDF search modal, and centered wide curved Social PNG + GitHub Profile SVG modal studio (`.kasturi-wide-modal`, `860px` / `16px` radius).
- **File Explorer Priority Helper (`syncFileExplorerOrder`):** Stamps non-invasive `data-kpath` attributes on Obsidian File Explorer items so `Library/` and core folders appear cleanly in logical order without numeric prefixes or CSS `:has()`.

---

## [1.0.2] — 2026-12-26 *(Build Provenance & CSS Specificity Release)*

### Added & Fixed
- **Zero-`!important` Stylesheet (`styles.css`):** Replaced all 79 `!important` declarations with scoped `body .pdf-container` / drawer selector specificity while maintaining 100% computed style parity.
- **Reproducible `esbuild` Build Pipeline:** Added `package.json`, `package-lock.json`, `esbuild.config.mjs`, and `src/main.js` source layout so `npm ci && npm run build` reproduces `main.js` deterministically.
- **GitHub Build Provenance Attestations:** Added `.github/workflows/release.yml` using `actions/attest-build-provenance@v4` to sign `main.js`, `styles.css`, and `manifest.json` on every tagged release.
- **Documentation & Hygiene:** Added [`CONTRIBUTING.md`](./CONTRIBUTING.md) and explicit Clipboard Access / privacy documentation in [`README.md`](./README.md).

---

## [1.0.1] — 2026-12-26 *(Obsidian Community Review Compliance Release)*

### Fixed & Hardened
- **Zero-`innerHTML` DOM Rendering:** Replaced HTML template strings in SVG icons (`createIconEl`) and drawer toggle updates (`replaceChildren`) with strict `createElementNS` SVG DOM construction.
- **Obsidian API & Popout Window Compatibility:** Switched DOM event hooks (`hookDocument(activeDocument)` + `container.ownerDocument`) and timers (`window.setTimeout` / `window.clearTimeout`) to support popout windows and pass `eslint-plugin-obsidianmd` (`recommended` & `recommendedWithLocalesEn`) with zero errors or warnings.
- **Settings UI & Manifest Alignment:** Replaced manual `<h2>` heading in `PdfStudioSettingTab` with `new Setting(containerEl).setHeading()`, standardized sentence-case controls, wrapped top-level scope in a clean IIFE, and aligned `minAppVersion` to `1.6.0`.

---

## [1.0.0] — 2026-12-26 *(First Stable Public Release)*

### Added & Hardened
- **Obsidian Command Palette Integration (`addCommand`):** Registered 8 hotkey-bindable commands (`toggle-drawer`, `highlight-selection`, `underline-selection`, `add-note-selection`, `cycle-paper-mode`, `export-annotations-markdown`, `undo-annotation`, `redo-annotation`).
- **Async Distant-Page Pulse Continuation:** Pending jumps from the Notes tab now persist until PDF.js finishes rendering unrendered distant pages (`pagerendered`), centering and pulsing both the annotation bar and note pin reliably.
- **Lifecycle Cleanup & Settings Tab (`PluginSettingTab`):** Added `vault.on("delete")` sidecar cleanup plus a dedicated Settings tab to customize default color, opacity (`20%–75%`), paper mode, auto-open drawer behavior, prune orphaned PDF entries, and reset defaults.
- **Touch & Stylus Selection Support:** Added `pointerup` selection capture with event deduplication alongside `mouseup`, preserving `"isDesktopOnly": false`.

---

## [0.9.0] — 2026-12-26 *(Pre-1.0 Stabilization Release)*

- Aligned version to `0.9.0` with `versions.json`, zero-reload sidecar persistence in `data.json`, 20-shade palette, `Ctrl+Z` / `Ctrl+Y` history stacks, `Default / Sepia / Dark` paper modes, and Markdown marginalia export.
