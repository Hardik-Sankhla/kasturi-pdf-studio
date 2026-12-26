# Changelog — Kasturi PDF Studio

**Kasturi 🌸 — Official Obsidian Theme** *(Companion Plugin)*  
Made with ❤️ & 🌸 by [Hardik Sankhla](https://github.com/Hardik-Sankhla) (`https://github.com/Hardik-Sankhla`)

This plugin follows [Semantic Versioning](https://semver.org/).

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
