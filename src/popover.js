"use strict";
/*
 * Kasturi Workbench — Ultra-Compact Two-Tier Selection Popover & Micro-Editor (MIT License)
 */
import { Notice } from "obsidian";
import {
  DEFAULT_QUICK_TAGS,
  OBSERVATION_TYPES,
  POPOVER_SWATCHES,
  createIconEl,
  formatTagsCsv,
  h,
  normalizeObservationType,
  normalizeSpace,
  observationMeta,
  parseTags
} from "./constants.js";

function buildQuickTagRow(quickTags, tagInput) {
  const chipBtns = [];
  const chipRow = h("div", { cls: "pdf-studio-chips" });
  const syncChips = () => {
    const active = new Set(parseTags(tagInput.value));
    for (const c of chipBtns) c.classList.toggle("is-active", active.has(c.dataset.tag));
  };
  for (const rawTag of quickTags || DEFAULT_QUICK_TAGS) {
    const clean = String(rawTag).replace(/^#+/, "").toLowerCase();
    if (!clean) continue;
    const chip = h("button", {
      cls: "pdf-studio-chip",
      text: `+${clean}`,
      data: { tag: clean },
      onClick: () => {
        const list = parseTags(tagInput.value);
        const idx = list.indexOf(clean);
        if (idx >= 0) list.splice(idx, 1);
        else list.push(clean);
        tagInput.value = formatTagsCsv(list);
        syncChips();
      }
    });
    chipBtns.push(chip);
    chipRow.appendChild(chip);
  }
  tagInput.addEventListener("input", syncChips);
  syncChips();
  return { chipRow, syncChips };
}

function buildObservationRow(initialType, onChange) {
  let current = normalizeObservationType(initialType);
  const obsRow = h("div", { cls: "pdf-studio-obs-row" });
  const btns = [];
  const sync = () => {
    for (const b of btns) b.classList.toggle("is-active", b.dataset.obs === current);
  };
  for (const obs of OBSERVATION_TYPES) {
    const btn = h("button", {
      cls: "pdf-studio-obs-pill",
      text: obs.label,
      data: { obs: obs.id },
      title: `Classify as ${obs.label}`,
      style: { "--pdf-studio-obs-color": obs.color },
      onClick: () => {
        current = obs.id;
        sync();
        if (onChange) onChange(current);
      }
    });
    btns.push(btn);
    obsRow.appendChild(btn);
  }
  sync();
  return { obsRow, getValue: () => current };
}

function computeSafeBounds(m) {
  const outerRect = m && m.container ? m.container.getBoundingClientRect() : null;
  const vcRect = m && m.viewerContainer ? m.viewerContainer.getBoundingClientRect() : null;
  const base = outerRect && vcRect
    ? {
        left: Math.max(outerRect.left, vcRect.left),
        top: Math.max(outerRect.top, vcRect.top),
        right: Math.min(outerRect.right, vcRect.right),
        bottom: Math.min(outerRect.bottom, vcRect.bottom)
      }
    : outerRect || vcRect || { left: 0, top: 0, right: 800, bottom: 600 };

  let top = base.top;
  const tb = m && m.container && m.container.querySelector(".pdf-toolbar");
  if (tb) {
    const tbRect = tb.getBoundingClientRect();
    if (tbRect && tbRect.height > 0) top = Math.max(top, tbRect.bottom + 6);
  }
  return {
    left: base.left,
    top,
    right: Math.max(base.left, base.right),
    bottom: Math.max(top, base.bottom),
    width: Math.max(0, base.right - base.left),
    height: Math.max(0, base.bottom - top)
  };
}

function applyClampedBox(m, el, desiredViewportLeft, desiredViewportTop, fallbackW, fallbackH) {
  if (!el) return;
  const bounds = computeSafeBounds(m);
  const pad = 8;
  const rect = el.getBoundingClientRect();
  const elW = rect.width || fallbackW;
  const elH = rect.height || fallbackH;

  const minLeft = bounds.left + pad;
  const maxLeft = Math.max(minLeft, bounds.right - elW - pad);
  const minTop = bounds.top;
  const maxTop = Math.max(minTop, bounds.bottom - elH - pad);

  const vLeft = Math.min(Math.max(minLeft, desiredViewportLeft), maxLeft);
  const vTop = Math.min(Math.max(minTop, desiredViewportTop), maxTop);

  const op = el.offsetParent || el.parentElement;
  const opRect = op ? op.getBoundingClientRect() : { left: 0, top: 0 };
  const opLeft = vLeft - opRect.left - (op ? op.clientLeft || 0 : 0) + (op ? op.scrollLeft || 0 : 0);
  const opTop = vTop - opRect.top - (op ? op.clientTop || 0 : 0) + (op ? op.scrollTop || 0 : 0);

  el.style.left = `${Math.round(opLeft)}px`;
  el.style.top = `${Math.round(opTop)}px`;
  el.style.right = "auto";
}

function getLiveAnchorRect(anchorOrSnap) {
  if (!anchorOrSnap) return null;
  if (anchorOrSnap.anchorRange && typeof anchorOrSnap.anchorRange.getBoundingClientRect === "function") {
    try {
      const live = anchorOrSnap.anchorRange.getBoundingClientRect();
      if (live && (live.width > 0 || live.height > 0)) return live;
    } catch (_e) {
      /* detached range falls back to snapshot anchorRect */
    }
  }
  return anchorOrSnap.anchorRect || anchorOrSnap;
}

function attachFloatingObservers(m, cleanupKey, repositionFn) {
  if (!m || !m.ui) return;
  if (typeof m.ui[cleanupKey] === "function") {
    m.ui[cleanupKey]();
    m.ui[cleanupKey] = null;
  }
  const cleanups = [];
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(() => repositionFn());
    if (m.container) ro.observe(m.container);
    if (m.viewerContainer && m.viewerContainer !== m.container) ro.observe(m.viewerContainer);
    cleanups.push(() => ro.disconnect());
  }
  if (m.viewerContainer) {
    const onScroll = () => repositionFn();
    m.viewerContainer.addEventListener("scroll", onScroll, { passive: true });
    cleanups.push(() => m.viewerContainer.removeEventListener("scroll", onScroll));
  }
  m.ui[cleanupKey] = () => {
    for (const fn of cleanups) {
      try {
        fn();
      } catch (_e) {
        /* ignore */
      }
    }
  };
}

export function positionPopover(m, popover, anchorOrSnap) {
  const host = (m && (m.viewerContainer || m.container)) || null;
  if (!host || !popover) return;
  const bounds = computeSafeBounds(m);
  const popRect = popover.getBoundingClientRect();
  const expanded = popover.classList.contains("is-expanded");
  const popW = popRect.width || (expanded ? 276 : 228);
  const popH = popRect.height || (expanded ? 196 : 36);
  const pad = 8;

  let vLeft = bounds.left + Math.max(pad, (bounds.width - popW) / 2);
  let vTop = bounds.top + 4;

  const anchorRect = getLiveAnchorRect(anchorOrSnap);
  if (anchorRect) {
    const centerX = (anchorRect.left + anchorRect.right) / 2;
    vLeft = centerX - popW / 2;
    if (anchorRect.top - popH - 6 >= bounds.top) {
      vTop = anchorRect.top - popH - 6;
    } else if (anchorRect.bottom + 6 + popH <= bounds.bottom - pad) {
      vTop = anchorRect.bottom + 6;
    } else {
      vTop = bounds.bottom - popH - pad;
    }
  }
  applyClampedBox(m, popover, vLeft, vTop, popW, popH);
}

export function positionNoteEditor(m, editor, id) {
  if (!m || !editor) return;
  const bounds = computeSafeBounds(m);
  const edRect = editor.getBoundingClientRect();
  const edW = edRect.width || 280;
  const edH = edRect.height || 240;
  let desiredLeft = bounds.right - edW - 10;
  let desiredTop = bounds.top + 4;
  const pin = id && m.pdfViewerEl ? m.pdfViewerEl.querySelector(`.pdf-studio-pin[data-id="${id}"]`) : null;
  if (pin) {
    const pr = pin.getBoundingClientRect();
    if (pr && pr.height > 0) desiredTop = pr.top - 12;
  }
  applyClampedBox(m, editor, desiredLeft, desiredTop, edW, edH);
}

export function closeSelectionPopover(m) {
  if (m && m.ui && typeof m.ui.popoverCleanup === "function") {
    m.ui.popoverCleanup();
    m.ui.popoverCleanup = null;
  }
  if (m && m.ui && m.ui.popover) m.ui.popover.remove();
  if (m && m.ui) m.ui.popover = null;
}

export function openSelectionPopover(plugin, m, snap, opts = {}) {
  if (!snap || !m.viewerContainer) return null;
  closeSelectionPopover(m);

  let markType = opts.type === "underline" || plugin.toolMode === "underline" ? "underline" : "highlight";
  let activeColor = opts.color || plugin.settings.color;
  let expanded = Boolean(opts.expanded || opts.focusNote);

  const noteInput = h("textarea", { cls: "pdf-studio-popover-note" });
  noteInput.placeholder = "Observation or note...";
  noteInput.rows = 2;

  const tagInput = h("input", { cls: "pdf-studio-popover-tags" });
  tagInput.type = "text";
  tagInput.placeholder = "#tags (comma separated)";

  const { obsRow, getValue: getObservationType } = buildObservationRow(opts.observationType || "note");
  const { chipRow } = buildQuickTagRow(plugin.settings.quickTagChips, tagInput);

  const swatchBtns = [];
  const updateSwatches = () => {
    for (const b of swatchBtns) {
      b.classList.toggle("is-active", b.dataset.color.toLowerCase() === activeColor.toLowerCase());
    }
  };

  const commitHighlight = async (colorOverride, typeOverride, copyAfter = false, includeFields = false) => {
    const color = colorOverride || activeColor;
    const type = typeOverride || markType;
    const noteText = includeFields && normalizeSpace(noteInput.value) ? noteInput.value.trim() : "";
    const tags = includeFields ? parseTags(tagInput.value) : [];
    const observationType = includeFields ? getObservationType() : "note";
    const items = plugin.applySnapshot(m, snap, type, {
      color,
      note: noteText,
      tags,
      observationType,
      openNote: false
    });
    closeSelectionPopover(m);
    if (copyAfter && items && items.length) {
      const path = plugin.pathOf(m);
      const page = items[0].page;
      const obsLabel = observationMeta(observationType).label;
      const link = `[[${path}#page=${page}|p. ${page}]]`;
      const payload = noteText
        ? `> [!quote] ${obsLabel} · ${link}\n> ${snap.text}\n>\n> **Note:** ${noteText}`
        : `> ${snap.text}\n> — ${link}`;
      await plugin.copyText(payload);
      new Notice("Highlighted & copied link");
    }
    return items;
  };

  const modeBtn = h(
    "button",
    {
      cls: `pdf-studio-popover-mode${markType === "underline" ? " is-underline" : ""}`,
      title: "Toggle Highlight / Underline",
      label: "Toggle Highlight or Underline",
      onClick: () => {
        if (!expanded) {
          // 1-click instant underline in compact capsule mode!
          void commitHighlight(activeColor, "underline", false, false);
          return;
        }
        markType = markType === "highlight" ? "underline" : "highlight";
        modeBtn.replaceChildren(createIconEl(markType === "underline" ? "underline" : "highlighter", 13));
        modeBtn.classList.toggle("is-underline", markType === "underline");
      }
    },
    [createIconEl(markType === "underline" ? "underline" : "highlighter", 13)]
  );

  const swatchStrip = h("div", { cls: "pdf-studio-popover-swatches" });
  for (const sw of POPOVER_SWATCHES) {
    const btn = h("button", {
      cls: "pdf-studio-popover-swatch",
      label: sw.name,
      title: expanded ? sw.name : `Highlight (${sw.name})`,
      data: { color: sw.hex },
      style: { "--pdf-studio-color": sw.hex },
      onClick: () => {
        activeColor = sw.hex;
        plugin.setColor(sw.hex);
        updateSwatches();
        // In compact capsule mode, clicking a color dot immediately highlights!
        if (!expanded) {
          void commitHighlight(sw.hex, markType, false, false);
        }
      }
    });
    swatchBtns.push(btn);
    swatchStrip.appendChild(btn);
  }
  updateSwatches();

  const bodyWrap = h("div", { cls: "pdf-studio-popover-body" }, [
    obsRow,
    noteInput,
    tagInput,
    chipRow,
    h("div", { cls: "pdf-studio-popover-foot" }, [
      h("button", {
        cls: "pdf-studio-btn is-small",
        text: "Cancel",
        onClick: () => closeSelectionPopover(m)
      }),
      h("span", { cls: "pdf-studio-spacer" }),
      h("button", {
        cls: "pdf-studio-icon-btn is-small",
        icon: ["link", 13],
        label: "Save & Copy Link",
        title: "Save & Copy Obsidian Link",
        onClick: () => void commitHighlight(activeColor, markType, true, true)
      }),
      h("button", {
        cls: "pdf-studio-btn is-small is-primary pdf-studio-popover-save",
        text: "Save",
        onClick: () => void commitHighlight(activeColor, markType, false, true)
      })
    ])
  ]);

  let popover = null;
  let expandBtn = null;
  const syncExpanded = () => {
    if (popover) popover.classList.toggle("is-expanded", expanded);
    if (expandBtn) expandBtn.classList.toggle("is-active", expanded);
    bodyWrap.style.display = expanded ? "flex" : "none";
    for (const b of swatchBtns) {
      b.title = expanded ? b.getAttribute("aria-label") : `Highlight (${b.getAttribute("aria-label")})`;
    }
    if (popover) positionPopover(m, popover, snap);
  };

  expandBtn = h(
    "button",
    {
      cls: "pdf-studio-popover-expand",
      title: "Add Observation, Note & Tags",
      label: "Expand observation and note editor",
      onClick: () => {
        expanded = !expanded;
        syncExpanded();
      }
    },
    [createIconEl("note", 13), h("span", { text: "Obs" })]
  );

  const quickCopyBtn = h("button", {
    cls: "pdf-studio-icon-btn is-small",
    icon: ["quote", 12],
    label: "Highlight & Copy Quote",
    title: "Highlight & Copy Quote",
    onClick: () => void commitHighlight(activeColor, markType, true, expanded)
  });

  const sidebarFocusBtn = h("button", {
    cls: "pdf-studio-icon-btn is-small",
    icon: ["sidebar", 12],
    label: "Open Kasturi Right Sidebar",
    title: "Open Right Sidebar Studio",
    onClick: () => {
      if (plugin && typeof plugin.openSidebarTab === "function") void plugin.openSidebarTab("notes");
    }
  });

  popover = h("div", { cls: `pdf-studio-popover${expanded ? " is-expanded" : ""}` }, [
    h("div", { cls: "pdf-studio-popover-head" }, [
      swatchStrip,
      modeBtn,
      expandBtn,
      quickCopyBtn,
      sidebarFocusBtn
    ]),
    bodyWrap
  ]);

  // Never steal text selection when interacting with buttons/swatches/chips.
  popover.addEventListener("mousedown", (e) => {
    if (!(e.target.closest && e.target.closest("input, textarea, select"))) e.preventDefault();
    e.stopPropagation();
  });
  const onInputKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeSelectionPopover(m);
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey || e.target === tagInput)) {
      e.preventDefault();
      void commitHighlight(activeColor, markType, false, true);
    }
    e.stopPropagation();
  };
  noteInput.addEventListener("keydown", onInputKey);
  tagInput.addEventListener("keydown", onInputKey);

  m.viewerContainer.appendChild(popover);
  m.ui.popover = popover;
  syncExpanded();
  attachFloatingObservers(m, "popoverCleanup", () => {
    if (m.ui.popover) positionPopover(m, m.ui.popover, snap);
  });
  if (opts.focusNote) noteInput.focus();
  return popover;
}

export function closeNoteEditor(m) {
  if (m && m.ui && typeof m.ui.noteEditorCleanup === "function") {
    m.ui.noteEditorCleanup();
    m.ui.noteEditorCleanup = null;
  }
  if (m && m.ui && m.ui.noteEditor) m.ui.noteEditor.remove();
  if (m && m.ui) m.ui.noteEditor = null;
}

export function openNoteEditor(plugin, m, id) {
  const a = plugin.find(plugin.pathOf(m), id);
  if (!a) return;

  // Prefer focusing the inline editor inside the docked Right Sidebar when available!
  if (plugin && typeof plugin.editInSidebar === "function" && plugin.editInSidebar(plugin.pathOf(m), id)) {
    return;
  }

  plugin.closeNoteEditor(m);

  const textarea = h("textarea", { cls: "pdf-studio-note-input" });
  textarea.placeholder = "Write an observation or note about this passage…";
  textarea.value = a.note || "";

  const tagInput = h("input", { cls: "pdf-studio-popover-tags" });
  tagInput.type = "text";
  tagInput.placeholder = "#tags (comma separated)";
  tagInput.value = formatTagsCsv(a.tags || []);

  const { obsRow, getValue: getObservationType } = buildObservationRow(a.observationType || "note");
  const { chipRow } = buildQuickTagRow(plugin.settings.quickTagChips, tagInput);

  const editor = h("div", { cls: "pdf-studio-note-editor", data: { id } }, [
    h("div", { cls: "pdf-studio-note-editor-head" }, [
      h("span", { cls: "pdf-studio-note-editor-title" }, [
        createIconEl("note", 13),
        h("span", { text: `${observationMeta(a.observationType).label} · p.${a.page}` })
      ]),
      h("button", { cls: "pdf-studio-icon-btn is-small", icon: ["close", 13], label: "Close", onClick: () => plugin.closeNoteEditor(m) })
    ]),
    h("div", { cls: "pdf-studio-note-editor-quote", text: a.selectedText, style: { "--pdf-studio-color": a.color } }),
    obsRow,
    textarea,
    tagInput,
    chipRow,
    h("div", { cls: "pdf-studio-note-editor-foot" }, [
      a.note
        ? h("button", {
            cls: "pdf-studio-btn is-small is-danger",
            text: "Delete",
            onClick: () => plugin.saveNote(m, id, "", a.tags, getObservationType())
          })
        : null,
      h("span", { cls: "pdf-studio-spacer" }),
      h("button", { cls: "pdf-studio-btn is-small", text: "Cancel", onClick: () => plugin.closeNoteEditor(m) }),
      h("button", {
        cls: "pdf-studio-btn is-small is-primary pdf-studio-note-save",
        text: "Save",
        onClick: () => plugin.saveNote(m, id, textarea.value, tagInput.value, getObservationType())
      })
    ])
  ]);

  editor.addEventListener("mousedown", (e) => {
    if (!(e.target.closest && e.target.closest("input, textarea, select"))) e.preventDefault();
    e.stopPropagation();
  });
  const onEdKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      plugin.closeNoteEditor(m);
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey || e.target === tagInput)) {
      e.preventDefault();
      plugin.saveNote(m, id, textarea.value, tagInput.value, getObservationType());
    }
    e.stopPropagation();
  };
  textarea.addEventListener("keydown", onEdKey);
  tagInput.addEventListener("keydown", onEdKey);

  m.container.appendChild(editor);
  m.ui.noteEditor = editor;
  m.editingId = id;
  positionNoteEditor(m, editor, id);
  attachFloatingObservers(m, "noteEditorCleanup", () => {
    if (m.ui.noteEditor) positionNoteEditor(m, m.ui.noteEditor, id);
  });
  textarea.focus();
}
