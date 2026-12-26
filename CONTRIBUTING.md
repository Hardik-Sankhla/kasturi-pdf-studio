# Contributing to Kasturi PDF Studio

Thank you for helping improve **Kasturi PDF Studio**!

## Development Setup

```bash
git clone https://github.com/Hardik-Sankhla/kasturi-pdf-studio.git
cd kasturi-pdf-studio
npm ci
npm run build
```

Edit source logic in `src/main.js` and styling in `styles.css`.

## Guidelines

1. **Zero `.pdf` Mutation:** Keep all annotations and notes strictly inside plugin sidecar `data.json` (`loadData()` / `saveData()`).
2. **Obsidian API & Security:** Avoid `innerHTML` / `outerHTML` HTML injection, avoid `!important` in `styles.css`, and use `activeDocument` / `ownerDocument` + `window.setTimeout` so popout windows work reliably.
3. **Verification Before Opening a PR:**
   - Run `npm run build` and verify `main.js` builds cleanly with zero syntax errors.
   - Check that `styles.css` contains zero `!important` rules and balanced braces.
   - Include reproduction steps or screenshots for UI fixes.
