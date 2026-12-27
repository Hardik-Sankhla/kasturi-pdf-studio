# Changelog — Kasturi PDF Studio

**Kasturi 🌸 — Official Obsidian Theme** *(Companion Plugin)*  
Made with ❤️ & 🌸 by [Hardik Sankhla](https://github.com/Hardik-Sankhla) (`https://github.com/Hardik-Sankhla`)

This plugin follows [Semantic Versioning](https://semver.org/).

---

## [1.1.0] — 2026-12-28 *(Offline Reading & Personal Library OS Release)*

### Added
- **Context-Aware Floating Selection Popover:** Near-selection `.pdf-studio-popover` clamped inside `.pdf-viewer-container` with `Highlight` / `Underline` toggle, 6-color quick swatch strip (`#f5e0dc` Rosewater active ring), note textarea, custom tag input with quick-tag chips (`+definition`, `+question`, `+thesis`, `+results`, `+compute`, `+insight`), `Save` (`Ctrl/Cmd+Enter`), `Save & Copy Link`, and `Cancel` (`Esc`) without stealing the active PDF selection.
- **Schema v3 Tags & Library Metadata:** Non-destructive migration preserving v2 coordinates while adding per-annotation `tags[]` and per-PDF `store.library[path]` (`title`, `author`, `status`, `currentPage`, `totalPages`, `rating`, `coverColor`, `readingTimeMinutes`, `lastReadAt`, `addedAt`, `notePath`).
- **Offline Reading Progress & Auto-Resume:** Tracks `currentPage` / `totalPages` on `pagechanging` and `pagesinit`, accumulates idle-aware reading time, and automatically resumes reopening PDFs to the saved page.
- **Two-Way Fenced Companion Note Sync:** Syncs reading frontmatter and highlighted blocks inside fenced `<!-- kasturi-annotations:start -->` ... `<!-- kasturi-annotations:end -->` markers under `Library/Notes/<Title> - Notes.md` while preserving all user-written prose outside the markers and syncing frontmatter edits back to `data.json`.
- **Vault-Wide Search & Library Indexing Commands:** Added `Kasturi Library: Search all highlights & notes` modal, `Scan & Index Vault PDFs`, `Open Companion Library Note`, and `Add Note to Selection`, plus a live Library Status card and filtered Notes tab inside the PDF drawer.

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
