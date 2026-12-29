const PDF_SELECTION_KEYS = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "End",
  "Home",
  "PageDown",
  "PageUp",
  "Shift"
]);

export function shouldCacheLiveSelection(event, pdfViewerEl, selection) {
  const target = event && event.target;
  if (
    !target ||
    !pdfViewerEl ||
    typeof pdfViewerEl.contains !== "function" ||
    !selection ||
    selection.rangeCount < 1 ||
    selection.isCollapsed ||
    !selection.anchorNode
  ) {
    return false;
  }

  const key = String(event.key || "");
  const isSelectionKey = PDF_SELECTION_KEYS.has(key) ||
    Boolean((event.ctrlKey || event.metaKey) && key.toLowerCase() === "a");
  if (!isSelectionKey) return false;

  const isEditableTarget = typeof target.closest === "function" &&
    Boolean(target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']"));
  if (isEditableTarget) return false;

  const targetInViewer = pdfViewerEl.contains(target);
  const targetWrapsViewer = typeof target.contains === "function" && target.contains(pdfViewerEl);
  return (targetInViewer || targetWrapsViewer) && pdfViewerEl.contains(selection.anchorNode);
}
