"use strict";
/*
 * Kasturi Research & PDF Studio — Context-Aware Selection Popover & Inline Note Editor (MIT License)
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
  return {
    obsRow,
    getValue: () => current
  };
}

export function positionPopover(m, popover, anchorRect) {
  const vc = m.viewerContainer;
  if (!vc || !popover) return;
  const vcRect = vc.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();
  const popW = popRect.width || 312;
  const popH = popRect.height || 240;
  const pad = 10;

  let left = Math.max(pad, (vcRect.width - popW) / 2);
  let top = 16;

  if (anchorRect) {
    const relLeft = anchorRect.left - vcRect.left;
    const relRight = anchorRect.right - vcRect.left;
    const relTop = anchorRect.top - vcRect.top;
    const relBottom = anchorRect.bottom - vcRect.top;
    const centerX = (relLeft + relRight) / 2;
    left = Math.min(Math.max(pad, centerX - popW / 2), Math.max(pad, vcRect.width - popW - pad));
    if (relBottom + popH + pad <= vcRect.height) {
      top = relBottom + 8;
    } else if (relTop - popH - pad >= 0) {
      top = relTop - popH - 8;
    } else {
      top = Math.max(pad, vcRect.height - popH - pad);
    }
  }
  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
}

export function closeSelectionPopover(m) {
  if (m && m.ui && m.ui.popover) m.ui.popover.remove();
  if (m && m.ui) m.ui.popover = null;
}

export function openSelectionPopover(plugin, m, snap, opts = {}) {
  if (!snap || !m.viewerContainer) return null;
  closeSelectionPopover(m);

  let markType = opts.type === "underline" || plugin.toolMode === "underline" ? "underline" : "highlight";
  let activeColor = opts.color || plugin.settings.color;

  const noteInput = h("textarea", { cls: "pdf-studio-popover-note" });
  noteInput.placeholder = "Write an observation or note...";
  noteInput.rows = 2;

  const tagInput = h("input", { cls: "pdf-studio-popover-tags" });
  tagInput.type = "text";
  tagInput.placeholder = "# Tags, separated by commas";

  const { obsRow, getValue: getObservationType } = buildObservationRow(opts.observationType || "note");
  const { chipRow } = buildQuickTagRow(plugin.settings.quickTagChips, tagInput);

  const swatchBtns = [];
  const updateSwatches = () => {
    for (const b of swatchBtns) {
      b.classList.toggle("is-active", b.dataset.color.toLowerCase() === activeColor.toLowerCase());
    }
  };

  const modeBtn = h(
    "button",
    {
      cls: "pdf-studio-popover-mode",
      title: "Toggle Highlight / Underline",
      onClick: () => {
        markType = markType === "highlight" ? "underline" : "highlight";
        modeBtn.replaceChildren(
          createIconEl(markType === "underline" ? "underline" : "highlighter", 14),
          h("span", { text: markType === "underline" ? "Underline" : "Highlight" })
        );
        modeBtn.classList.toggle("is-underline", markType === "underline");
      }
    },
    [createIconEl(markType === "underline" ? "underline" : "highlighter", 14), h("span", { text: markType === "underline" ? "Underline" : "Highlight" })]
  );

  const swatchStrip = h("div", { cls: "pdf-studio-popover-swatches" });
  for (const sw of POPOVER_SWATCHES) {
    const btn = h("button", {
      cls: "pdf-studio-popover-swatch",
      label: sw.name,
      title: sw.name,
      data: { color: sw.hex },
      style: { "--pdf-studio-color": sw.hex },
      onClick: () => {
        activeColor = sw.hex;
        plugin.setColor(sw.hex);
        updateSwatches();
      }
    });
    swatchBtns.push(btn);
    swatchStrip.appendChild(btn);
  }
  updateSwatches();

  const commit = async (copyAfter) => {
    const noteText = normalizeSpace(noteInput.value) ? noteInput.value.trim() : "";
    const tags = parseTags(tagInput.value);
    const observationType = getObservationType();
    const items = plugin.applySnapshot(m, snap, markType, {
      color: activeColor,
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
      new Notice("Saved highlight & copied link");
    }
    return items;
  };

  const popover = h("div", { cls: "pdf-studio-popover" }, [
    h("div", { cls: "pdf-studio-popover-head" }, [
      modeBtn,
      swatchStrip,
      h("button", {
        cls: "pdf-studio-icon-btn is-small",
        icon: ["close", 13],
        label: "Close",
        onClick: () => closeSelectionPopover(m)
      })
    ]),
    obsRow,
    noteInput,
    tagInput,
    chipRow,
    h("div", { cls: "pdf-studio-popover-foot" }, [
      h("button", {
        cls: "pdf-studio-btn",
        text: "Cancel",
        onClick: () => closeSelectionPopover(m)
      }),
      h("span", { cls: "pdf-studio-spacer" }),
      h("button", {
        cls: "pdf-studio-icon-btn",
        icon: ["link", 14],
        label: "Save & Copy Link",
        title: "Save & Copy Link",
        onClick: () => void commit(true)
      }),
      h("button", {
        cls: "pdf-studio-btn is-primary pdf-studio-popover-save",
        text: "Save",
        onClick: () => void commit(false)
      })
    ])
  ]);

  // Never steal text selection when interacting with swatches/chips/pills.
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
      void commit(false);
    }
    e.stopPropagation();
  };
  noteInput.addEventListener("keydown", onInputKey);
  tagInput.addEventListener("keydown", onInputKey);

  m.viewerContainer.appendChild(popover);
  m.ui.popover = popover;
  positionPopover(m, popover, snap.anchorRect);
  if (opts.focusNote) noteInput.focus();
  return popover;
}

export function closeNoteEditor(m) {
  if (m && m.ui && m.ui.noteEditor) m.ui.noteEditor.remove();
  if (m && m.ui) m.ui.noteEditor = null;
}

export function openNoteEditor(plugin, m, id) {
  const a = plugin.find(plugin.pathOf(m), id);
  if (!a) return;
  plugin.closeNoteEditor(m);

  const textarea = h("textarea", { cls: "pdf-studio-note-input" });
  textarea.placeholder = "Write an observation or note about this passage…";
  textarea.value = a.note || "";

  const tagInput = h("input", { cls: "pdf-studio-popover-tags" });
  tagInput.type = "text";
  tagInput.placeholder = "# Tags, separated by commas";
  tagInput.value = formatTagsCsv(a.tags || []);

  const { obsRow, getValue: getObservationType } = buildObservationRow(a.observationType || "note");
  const { chipRow } = buildQuickTagRow(plugin.settings.quickTagChips, tagInput);

  const editor = h("div", { cls: "pdf-studio-note-editor", data: { id } }, [
    h("div", { cls: "pdf-studio-note-editor-head" }, [
      h("span", { cls: "pdf-studio-note-editor-title" }, [
        createIconEl("note", 14),
        h("span", { text: `${observationMeta(a.observationType).label} · Page ${a.page}` })
      ]),
      h("button", { cls: "pdf-studio-icon-btn", icon: ["close", 14], label: "Close", onClick: () => plugin.closeNoteEditor(m) })
    ]),
    h("div", { cls: "pdf-studio-note-editor-quote", text: a.selectedText, style: { "--pdf-studio-color": a.color } }),
    obsRow,
    textarea,
    tagInput,
    chipRow,
    h("div", { cls: "pdf-studio-note-editor-foot" }, [
      a.note
        ? h("button", {
            cls: "pdf-studio-btn is-danger",
            text: "Delete note",
            onClick: () => plugin.saveNote(m, id, "", a.tags, getObservationType())
          })
        : null,
      h("span", { cls: "pdf-studio-spacer" }),
      h("button", { cls: "pdf-studio-btn", text: "Cancel", onClick: () => plugin.closeNoteEditor(m) }),
      h("button", {
        cls: "pdf-studio-btn is-primary pdf-studio-note-save",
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
  plugin.toggleDrawer(m, true, "notes");
  plugin.renderNotes(m);
  textarea.focus();
}
