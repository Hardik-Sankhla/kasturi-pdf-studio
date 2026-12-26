# Kasturi PDF Studio

**Kasturi 🌸 — Official Obsidian Theme** *(Companion Plugin)*  
Made with ❤️ &amp; 🌸 by [Hardik Sankhla](https://github.com/Hardik-Sankhla) (https://github.com/Hardik-Sankhla)

Zero-reload PDF highlights, underlines, paper modes, and text-anchored notes for **Obsidian** stored safely in sidecar `data.json`—never modifying your `.pdf` files on disk.

<p align="center">
  <img src="./assets/kasturi-pdf-studio-tour.gif" alt="Kasturi PDF Studio Interactive Tour" width="94%" />
</p>

> Full HD MP4: [`./assets/kasturi-pdf-studio-tour.mp4`](./assets/kasturi-pdf-studio-tour.mp4)

---

## Installation

### Option 1: One-Command Terminal Installer (Paired with Kasturi Theme)

```bash
# Linux / macOS
curl -fsSL https://raw.githubusercontent.com/Hardik-Sankhla/obsidian-kasturi/main/install.sh | bash
# Pick [2] Recommended Setup

# Windows PowerShell
irm https://raw.githubusercontent.com/Hardik-Sankhla/obsidian-kasturi/main/install.ps1 | iex
```

### Option 2: Install via Obsidian BRAT

1. Install **BRAT** from Obsidian Community Plugins.
2. Click **Add Beta plugin** → enter `Hardik-Sankhla/kasturi-pdf-studio`.
3. Enable **Kasturi PDF Studio** under **Settings → Community plugins**.

### Option 3: Manual Download

Download `manifest.json`, `main.js`, and `styles.css` from [Releases](https://github.com/Hardik-Sankhla/kasturi-pdf-studio/releases/latest) into `<YourVault>/.obsidian/plugins/kasturi-pdf-studio/` and enable **Kasturi PDF Studio** in **Settings → Community plugins**.

---

## Features &amp; Controls

- **Zero Focus-Theft Mode Bar:** Cursor (`Select`), Highlighter, Underline, Anchored Note, Eraser.
- **Instant Shortcuts:** `Ctrl+Z` / `Ctrl+Y` undo/redo stacks (up to 200 steps per session).
- **20 Calibrated Shades + Recent Bar:** Designed for `multiply` blending in Default/Sepia and `screen` blending in Dark mode, with a `20%–75%` live Opacity slider.
- **Text-Anchored Marginalia &amp; Export:** Inline note editor popover without covering PDF prose, clickable page pins that pulse on jump, `Notes (n)` drawer tab, **Copy quote**, **Copy callout**, and one-click **Export notes to Markdown**.
- **Command Palette &amp; Settings Tab:** Includes `Toggle PDF Studio drawer`, `Highlight`, `Underline`, `Add note`, `Cycle PDF paper mode`, `Export annotations`, and `Undo`/`Redo` commands plus a Settings tab for defaults and orphan entry pruning.
- **Virtualization &amp; Touch Ready:** Handles PDF.js async `pagerendered` pulsing across distant pages, automatic `vault.on("delete")` cleanup, and touch/stylus (`pointerup`) selection capture alongside `mouseup`.
- **Works With Any Theme:** Bundles zero-`!important` `styles.css` and automatically inherits **Kasturi** Rosewater (`#f5e0dc`) / Rose-Berry (`#b4506a`) tokens when paired with the [Kasturi theme](https://github.com/Hardik-Sankhla/obsidian-kasturi).

---

## Permissions &amp; Privacy

- **Local-First Sidecar Storage:** Annotations and attached notes are stored locally in Obsidian's plugin data (`data.json` via `loadData()` / `saveData()`). `.pdf` files are never altered.
- **Explicit Clipboard Write Only:** Clicking **Copy quote** or **Copy callout** copies the selected text (or Obsidian Markdown quote/callout) to your clipboard via `navigator.clipboard.writeText()`. The plugin never reads the clipboard and makes zero network requests.

---

<p align="center">
  <strong>Kasturi 🌸 — Official Obsidian Theme Ecosystem</strong> · v1.0.2 (<a href="./CHANGELOG.md">Changelog</a>)<br/>
  Made with ❤️ &amp; 🌸 by <a href="https://github.com/Hardik-Sankhla">Hardik Sankhla</a> (<a href="https://github.com/Hardik-Sankhla">https://github.com/Hardik-Sankhla</a>) · <a href="./LICENSE">MIT License</a>.
</p>
