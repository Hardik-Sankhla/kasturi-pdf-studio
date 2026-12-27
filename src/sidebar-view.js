"use strict";
/*
 * Kasturi Research & PDF Studio — Native Right-Sidebar ItemView (MIT License)
 * Docks cleanly in Obsidian's rightmost split alongside Backlinks, Outlinks, Tags, Properties & Outline.
 */
import { ItemView, Notice } from "obsidian";
import {
  ANNOTATING_MODES,
  DEFAULT_QUICK_TAGS,
  LIBRARY_STATUSES,
  OBSERVATION_TYPES,
  PALETTE,
  VIEW_TYPE_KASTURI_LIBRARY,
  VIEW_TYPE_KASTURI_SIDEBAR,
  colorName,
  createIconEl,
  formatTagsCsv,
  h,
  normalizeObservationType,
  normalizeSpace,
  observationMeta,
  parseTags
} from "./constants.js";
import { ensureLibraryEntry, getLibrarySummary, scanVaultPdfs } from "./library-sync.js";
import {
  HighlightSearchModal,
  exportAnnotatedBibliography,
  exportStudyFlashcards,
  exportSynthesisMatrix
} from "./deliverables.js";
import {
  SHARE_RATIOS,
  SHARE_THEMES,
  buildGithubReadmeSnippet,
  buildGithubStatsSvg,
  buildSocialCaption,
  computeLiveShareStats,
  openShareableStudio,
  renderShareCardCanvas
} from "./shareables.js";
import { ensureParentFolder } from "./library-sync.js";

export class KasturiStudioSidebarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.activeTab = "tools"; // "tools" | "notes" | "library" | "share"
    this.editingId = null;
    this.notesFilter = { query: "", color: "", tag: "", obs: "" };
    this.librarySearch = "";
    this.shareState = {
      mode: "reading",
      themeId: "kasturiDark",
      ratioId: "post",
      handle: "@kasturi.reader",
      showGithub: false
    };
    this.tabBtns = {};
    this.panes = {};
    this.ui = {};
  }

  getViewType() {
    return VIEW_TYPE_KASTURI_SIDEBAR;
  }

  getDisplayText() {
    return "Kasturi Studio";
  }

  getIcon() {
    return "highlighter";
  }

  async onOpen() {
    try {
      const savedHandle = typeof localStorage !== "undefined" && localStorage.getItem("kasturi-share-handle");
      if (savedHandle) this.shareState.handle = savedHandle;
    } catch (_e) {
      /* storage unavailable */
    }
    this.build();
    this.refresh();
  }

  async onClose() {
    this.contentEl.empty();
  }

  setTab(tab) {
    this.activeTab = tab;
    for (const [k, btn] of Object.entries(this.tabBtns)) btn.classList.toggle("is-active", k === tab);
    for (const [k, pane] of Object.entries(this.panes)) pane.classList.toggle("is-active", k === tab);
    this.refresh();
  }

  beginEdit(path, id) {
    this.activeTab = "notes";
    this.editingId = id;
    this.setTab("notes");
  }

  build() {
    const root = this.contentEl;
    root.empty();
    root.addClass("kasturi-sidebar-root");

    // Top ultra-compact navigation bar
    this.ui.undoBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small",
      icon: ["undo", 13],
      label: "Undo",
      title: "Undo (Ctrl+Z)",
      onClick: () => this.plugin.undo()
    });
    this.ui.redoBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small",
      icon: ["redo", 13],
      label: "Redo",
      title: "Redo (Ctrl+Y)",
      onClick: () => this.plugin.redo()
    });
    this.ui.searchBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small",
      icon: ["search", 13],
      label: "Search all highlights",
      title: "Search All Highlights & @Claims",
      onClick: () => new HighlightSearchModal(this.app, this.plugin).open()
    });

    /* From Uiverse.io by yaroslavas2001 - https://uiverse.io/yaroslavas2001/lovely-fox-50 (MIT) */
    const mkFlexBtn = (label, onClick) => h(
      "button",
      { cls: "kasturi-flex-btn is-compact", title: "Open Kasturi Flex Share Studio", onClick },
      [
        h("div", { cls: "kasturi-flex-wrap" }, [
          h("span", { cls: "kasturi-flex-text", text: label }),
          ...[1, 2, 3, 4, 5, 6].map((i) =>
            h("div", { cls: `kasturi-flex-flower kf-${i}` }, [
              h("div", { cls: "kasturi-flex-petal p1" }),
              h("div", { cls: "kasturi-flex-petal p2" }),
              h("div", { cls: "kasturi-flex-petal p3" }),
              h("div", { cls: "kasturi-flex-petal p4" })
            ])
          )
        ])
      ]
    );

    this.ui.shareTopBtn = mkFlexBtn("Flex", () => this.setTab("share"));

    const topBar = h("div", { cls: "pdf-studio-sb-topbar" }, [
      h("div", { cls: "pdf-studio-sb-brand" }, [
        createIconEl("sparkles", 13),
        h("span", { text: "Kasturi Studio" })
      ]),
      h("div", { cls: "pdf-studio-row" }, [this.ui.shareTopBtn, this.ui.searchBtn, this.ui.undoBtn, this.ui.redoBtn])
    ]);

    const permanentNav = h("div", { cls: "pdf-studio-sb-quicknav" }, [
      h("button", {
        cls: "pdf-studio-btn is-small pdf-studio-sb-nav-library",
        icon: ["book", 12],
        text: "Library",
        title: "Open Library in Right Sidebar",
        onClick: () => void this.plugin.openLibrarySidebar()
      }),
      h("button", {
        cls: "pdf-studio-btn is-small is-primary pdf-studio-sb-nav-libdash",
        icon: ["layoutDashboard", 12],
        text: "Library Dash",
        title: "Open Library Dashboard.md",
        onClick: () => void this.app.workspace.openLinkText("Library Dashboard.md", "", "tab")
      }),
      h("button", {
        cls: "pdf-studio-btn is-small pdf-studio-sb-nav-homedash",
        icon: ["home", 12],
        text: "Home",
        title: "Open Dashboard.md",
        onClick: () => void this.app.workspace.openLinkText("Dashboard.md", "", "tab")
      })
    ]);

    const tabsStrip = h("div", { cls: "pdf-studio-tabs pdf-studio-sb-tabs" });
    for (const [id, label] of [
      ["tools", "Studio"],
      ["notes", "Notes (0)"],
      ["library", "Library"],
      ["share", "Flex"]
    ]) {
      const btn = h("button", {
        cls: `pdf-studio-tab${id === "share" ? " is-shareflex" : ""}${this.activeTab === id ? " is-active" : ""}`,
        text: label,
        data: { tab: id },
        onClick: () => this.setTab(id)
      });
      this.tabBtns[id] = btn;
      tabsStrip.appendChild(btn);
    }

    // Active PDF Compact Library Bar
    this.ui.libDocName = h("div", { cls: "pdf-studio-sb-doc", text: "Open a PDF to annotate" });
    this.ui.libStatus = h("select", { cls: "pdf-studio-lib-select" });
    for (const st of LIBRARY_STATUSES) {
      const opt = activeDocument.createElement("option");
      opt.value = st;
      opt.textContent = st.charAt(0).toUpperCase() + st.slice(1);
      this.ui.libStatus.appendChild(opt);
    }
    this.ui.libStatus.addEventListener("change", () => {
      const m = this.plugin.activeMount();
      const path = m && this.plugin.pathOf(m);
      if (path) this.plugin.setLibraryStatus(path, this.ui.libStatus.value);
    });
    this.ui.libPageLabel = h("span", { cls: "pdf-studio-value", text: "—" });
    this.ui.libProgressFill = h("div", { cls: "pdf-studio-lib-fill" });
    this.ui.libTimeLabel = h("span", { cls: "pdf-studio-label", text: "0m" });
    this.ui.libNoteBtn = h("button", {
      cls: "pdf-studio-btn is-small",
      icon: ["book", 12],
      text: "Note",
      title: "Open Companion Markdown Note",
      onClick: () => {
        const m = this.plugin.activeMount();
        const path = m && this.plugin.pathOf(m);
        if (path) void this.plugin.openCompanionNote(path);
        else new Notice("Open a PDF first");
      }
    });

    this.ui.libCard = h("div", { cls: "pdf-studio-lib-card" }, [
      this.ui.libDocName,
      h("div", { cls: "pdf-studio-lib-row" }, [this.ui.libStatus, this.ui.libPageLabel]),
      h("div", { cls: "pdf-studio-lib-track" }, [this.ui.libProgressFill]),
      h("div", { cls: "pdf-studio-lib-row" }, [this.ui.libTimeLabel, this.ui.libNoteBtn])
    ]);

    // Pane 1: Studio Tools
    const toolsPane = this.buildToolsPane();
    // Pane 2: Notes & Deliverables
    const notesPane = this.buildNotesPane();
    // Pane 3: Compact Vault Library
    const libraryPane = this.buildLibraryPane();
    // Pane 4: Inline Social Shareables & GitHub README
    const sharePane = this.buildSharePane();

    this.panes = { tools: toolsPane, notes: notesPane, library: libraryPane, share: sharePane };
    const bodyWrap = h("div", { cls: "pdf-studio-sb-body" }, [toolsPane, notesPane, libraryPane, sharePane]);

    root.appendChild(topBar);
    root.appendChild(permanentNav);
    root.appendChild(tabsStrip);
    root.appendChild(this.ui.libCard);
    root.appendChild(bodyWrap);
    this.setTab(this.activeTab);
  }

  buildToolsPane() {
    this.ui.modeBtns = {};
    const modeBar = h("div", { cls: "pdf-studio-modes" });
    for (const [mode, ic, label] of [
      ["select", "cursor", "Select text (compact pill)"],
      ["highlight", "highlighter", "Highlighter"],
      ["underline", "underline", "Underline"],
      ["note", "note", "Observation / Note"],
      ["eraser", "eraser", "Eraser"]
    ]) {
      const btn = h("button", {
        cls: "pdf-studio-mode",
        icon: [ic, 15],
        label,
        title: label,
        data: { mode },
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.onModeClick(m, mode);
          else this.plugin.setMode(mode);
        }
      });
      this.ui.modeBtns[mode] = btn;
      modeBar.appendChild(btn);
    }

    this.ui.recent = h("div", { cls: "pdf-studio-recent" });
    this.ui.swatches = [];
    const palette = h("div", { cls: "pdf-studio-palette" });
    for (const c of PALETTE) {
      const sw = h("button", {
        cls: "pdf-studio-swatch",
        label: c.name,
        title: c.name,
        data: { color: c.hex },
        style: { "--pdf-studio-color": c.hex },
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.onSwatchClick(m, c.hex);
          else this.plugin.setColor(c.hex);
        }
      });
      this.ui.swatches.push(sw);
      palette.appendChild(sw);
    }

    this.ui.opacityValue = h("span", { cls: "pdf-studio-value" });
    this.ui.opacity = h("input", { cls: "pdf-studio-slider" });
    this.ui.opacity.type = "range";
    this.ui.opacity.min = "20";
    this.ui.opacity.max = "75";
    this.ui.opacity.step = "1";
    this.ui.opacity.addEventListener("input", () => this.plugin.setOpacity(Number(this.ui.opacity.value) / 100));

    this.ui.paperBtns = {};
    const paperRow = h("div", { cls: "pdf-studio-segment" });
    for (const [mode, label] of [["default", "Default"], ["sepia", "Sepia"], ["dark", "Dark"]]) {
      const btn = h("button", {
        cls: "pdf-studio-seg-btn",
        text: label,
        data: { paper: mode },
        onClick: () => this.plugin.setPaper(mode)
      });
      this.ui.paperBtns[mode] = btn;
      paperRow.appendChild(btn);
    }

    const zoomRow = h("div", { cls: "pdf-studio-segment" });
    for (const [label, value] of [["80%", 0.8], ["100%", 1], ["125%", 1.25], ["Fit", "page-width"]]) {
      zoomRow.appendChild(
        h("button", {
          cls: "pdf-studio-seg-btn",
          text: label,
          onClick: () => {
            const m = this.plugin.activeMount();
            if (!m || !m.viewer) return;
            if (typeof value === "number") m.viewer.currentScale = value;
            else m.viewer.currentScaleValue = value;
          }
        })
      );
    }

    const actBtn = (ic, text, fn, extra = "") =>
      h("button", { cls: `pdf-studio-btn is-small ${extra}`, onClick: fn }, [createIconEl(ic, 13), h("span", { text })]);
    const actions = h("div", { cls: "pdf-studio-actions" }, [
      actBtn("highlighter", "Highlight", () => { const m = this.plugin.activeMount(); if (m) this.plugin.applyAction(m, "highlight"); }, "is-primary"),
      actBtn("note", "+ Obs", () => { const m = this.plugin.activeMount(); if (m) this.plugin.openSelectionPopoverForCurrent(m, { expanded: true, focusNote: true }); }),
      actBtn("quote", "Quote", () => { const m = this.plugin.activeMount(); if (m) this.plugin.copySelection(m, "quote"); }),
      actBtn("callout", "Callout", () => { const m = this.plugin.activeMount(); if (m) this.plugin.copySelection(m, "callout"); }),
      actBtn("trash", "Clear Page", () => { const m = this.plugin.activeMount(); if (m) this.plugin.clearCurrentPage(m); }, "is-danger is-wide")
    ]);

    return h("div", { cls: "pdf-studio-pane", data: { pane: "tools" } }, [
      h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: "Mode" }), modeBar]),
      h("div", { cls: "pdf-studio-quick" }, [h("span", { cls: "pdf-studio-label", text: "Recent" }), this.ui.recent]),
      h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: "Highlight Ink" }), palette]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label pdf-studio-label-row" }, [h("span", { text: "Opacity" }), this.ui.opacityValue]),
        this.ui.opacity
      ]),
      h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: "Paper & Zoom" }), paperRow, zoomRow]),
      h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: "Selection Actions" }), actions])
    ]);
  }

  buildNotesPane() {
    this.ui.notesSearch = h("input", { cls: "pdf-studio-notes-search" });
    this.ui.notesSearch.type = "text";
    this.ui.notesSearch.placeholder = "Filter @claim, #tags, quotes...";
    this.ui.notesSearch.addEventListener("input", () => {
      this.notesFilter.query = this.ui.notesSearch.value.trim().toLowerCase();
      this.renderNotesPane();
    });

    const actBtn = (ic, text, fn, extra = "") =>
      h("button", { cls: `pdf-studio-btn is-small ${extra}`, onClick: fn }, [createIconEl(ic, 12), h("span", { text })]);

    const deliverablesBar = h("div", { cls: "pdf-studio-deliverables-bar" }, [
      actBtn("exportFile", "Sync", () => {
        const m = this.plugin.activeMount();
        if (m) void this.plugin.exportMarkdown(m);
      }),
      actBtn("matrix", "Matrix", () => void exportSynthesisMatrix(this.plugin)),
      actBtn("cards", "Cards", () => void exportStudyFlashcards(this.plugin)),
      actBtn("book", "Bib", () => void exportAnnotatedBibliography(this.plugin))
    ]);

    this.ui.notesFilterBar = h("div", { cls: "pdf-studio-filter-row" });
    this.ui.notesList = h("div", { cls: "pdf-studio-notes" });

    return h("div", { cls: "pdf-studio-pane", data: { pane: "notes" } }, [
      deliverablesBar,
      this.ui.notesSearch,
      this.ui.notesFilterBar,
      this.ui.notesList
    ]);
  }

  buildLibraryPane() {
    this.ui.libSearch = h("input", { cls: "pdf-studio-notes-search" });
    this.ui.libSearch.type = "text";
    this.ui.libSearch.placeholder = "Filter books & papers...";
    this.ui.libSearch.addEventListener("input", () => {
      this.librarySearch = this.ui.libSearch.value.trim().toLowerCase();
      this.renderLibraryPane();
    });

    const scanBtn = h("button", {
      cls: "pdf-studio-btn is-small is-primary",
      text: "Index",
      title: "Scan & index all vault PDFs",
      onClick: async () => {
        const n = await scanVaultPdfs(this.plugin);
        new Notice(n > 0 ? `Indexed ${n} new PDF(s)` : "All PDFs already indexed");
        this.renderLibraryPane();
      }
    });

    this.ui.libKpis = h("div", { cls: "pdf-studio-sb-kpis" });
    const delivRow = h("div", { cls: "pdf-studio-deliverables-bar" }, [
      h("button", { cls: "pdf-studio-btn is-small", text: "Matrix", onClick: () => void exportSynthesisMatrix(this.plugin) }),
      h("button", { cls: "pdf-studio-btn is-small", text: "Flashcards", onClick: () => void exportStudyFlashcards(this.plugin) }),
      h("button", { cls: "pdf-studio-btn is-small", text: "Bib", onClick: () => void exportAnnotatedBibliography(this.plugin) }),
      h("button", {
        cls: "pdf-studio-btn is-small",
        text: "Full",
        title: "Open Library Dashboard tab",
        onClick: () => void this.app.workspace.openLinkText("Library Dashboard.md", "", "tab")
      })
    ]);

    this.ui.libraryList = h("div", { cls: "pdf-studio-sb-lib-list" });
    return h("div", { cls: "pdf-studio-pane", data: { pane: "library" } }, [
      this.ui.libKpis,
      delivRow,
      h("div", { cls: "pdf-studio-row" }, [this.ui.libSearch, scanBtn]),
      this.ui.libraryList
    ]);
  }

  buildSharePane() {
    const mkSelect = (opts, cur, onChange) => {
      const sel = activeDocument.createElement("select");
      sel.className = "pdf-studio-lib-select";
      for (const [val, txt] of opts) {
        const o = activeDocument.createElement("option");
        o.value = val;
        o.textContent = txt;
        if (val === cur) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener("change", () => onChange(sel.value));
      return sel;
    };

    const modeSel = mkSelect(
      [["reading", "Reading"], ["workspace", "Build"], ["dual", "Dual OS"]],
      this.shareState.mode,
      (v) => { this.shareState.mode = v; this.renderSharePane(); }
    );
    const themeSel = mkSelect(
      Object.values(SHARE_THEMES).map((t) => [t.id, t.label]),
      this.shareState.themeId,
      (v) => { this.shareState.themeId = v; this.renderSharePane(); }
    );
    const ratioSel = mkSelect(
      Object.values(SHARE_RATIOS).map((r) => [r.id, r.label]),
      this.shareState.ratioId,
      (v) => { this.shareState.ratioId = v; this.renderSharePane(); }
    );

    const handleIn = h("input", { cls: "pdf-studio-notes-search" });
    handleIn.type = "text";
    handleIn.value = this.shareState.handle;
    handleIn.placeholder = "@handle";
    handleIn.addEventListener("input", () => {
      this.shareState.handle = handleIn.value;
      try { localStorage.setItem("kasturi-share-handle", handleIn.value); } catch (_e) {}
      this.renderSharePane();
    });

    this.ui.shareCanvas = h("canvas", { cls: "pdf-studio-sb-canvas" });
    this.ui.shareGhImg = activeDocument.createElement("img");
    this.ui.shareGhImg.className = "pdf-studio-sb-svg-img";
    this.ui.shareGhImg.alt = "GitHub Profile SVG";

    const popoutBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small",
      icon: ["expand", 12],
      label: "Open Large Preview",
      title: "Popout Large Studio",
      onClick: () => openShareableStudio(this.app, this.plugin, this.shareState)
    });

    const savePngBtn = h("button", {
      cls: "pdf-studio-btn is-small is-primary",
      text: "Save PNG",
      onClick: () => {
        this.ui.shareCanvas.toBlob(async (blob) => {
          if (!blob) return;
          const folder = this.plugin.settings.shareablesFolder || "Attachments/Shareables";
          const stats = computeLiveShareStats(this.plugin, this.app);
          const p = `${folder}/kasturi-${this.shareState.mode}-${stats.date}.png`;
          if (this.app.vault.createBinary) {
            await ensureParentFolder(this.app, p);
            const buf = await blob.arrayBuffer();
            const ex = this.app.vault.getAbstractFileByPath(p);
            if (ex && this.app.vault.modifyBinary) await this.app.vault.modifyBinary(ex, buf);
            else await this.app.vault.createBinary(p, buf);
          }
          const url = URL.createObjectURL(blob);
          const a = activeDocument.createElement("a");
          a.href = url;
          a.download = `kasturi-${this.shareState.mode}-${stats.date}.png`;
          a.click();
          URL.revokeObjectURL(url);
          new Notice(`Saved PNG to ${p}`);
        }, "image/png");
      }
    });

    const copyPngBtn = h("button", {
      cls: "pdf-studio-btn is-small",
      text: "Copy Img",
      onClick: () => {
        this.ui.shareCanvas.toBlob(async (blob) => {
          if (!blob) return;
          try {
            if (typeof ClipboardItem !== "undefined" && navigator.clipboard && navigator.clipboard.write) {
              await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
              new Notice("Copied PNG to clipboard");
              return;
            }
          } catch (_e) {}
          new Notice("Use Save PNG here");
        }, "image/png");
      }
    });

    const copyCapBtn = h("button", {
      cls: "pdf-studio-btn is-small",
      text: "Caption",
      onClick: async () => {
        const stats = computeLiveShareStats(this.plugin, this.app);
        await this.plugin.copyText(buildSocialCaption(stats));
        new Notice("Copied social caption");
      }
    });

    const saveSvgBtn = h("button", {
      cls: "pdf-studio-btn is-small",
      text: "Save GH SVGs",
      onClick: async () => {
        const folder = this.plugin.settings.shareablesFolder || "Attachments/Shareables";
        const stats = computeLiveShareStats(this.plugin, this.app);
        await ensureParentFolder(this.app, `${folder}/kasturi-stats.svg`);
        for (const [fn, tid] of [["kasturi-stats.svg", "kasturiDark"], ["kasturi-stats-light.svg", "alabasterLight"]]) {
          const svg = buildGithubStatsSvg(stats, { themeId: tid, mode: this.shareState.mode, handle: this.shareState.handle });
          const p = `${folder}/${fn}`;
          const ex = this.app.vault.getAbstractFileByPath(p);
          if (ex) await this.app.vault.modify(ex, svg);
          else await this.app.vault.create(p, svg);
        }
        new Notice(`Saved Dark + Light SVGs to ${folder}/`);
      }
    });

    const copyGhMdBtn = h("button", {
      cls: "pdf-studio-btn is-small",
      text: "Copy README.md",
      onClick: async () => {
        const stats = computeLiveShareStats(this.plugin, this.app);
        await this.plugin.copyText(buildGithubReadmeSnippet(stats, { svgPath: "./assets/kasturi-stats.svg" }));
        new Notice("Copied GitHub profile README.md snippet");
      }
    });

    return h("div", { cls: "pdf-studio-pane", data: { pane: "share" } }, [
      h("div", { cls: "pdf-studio-sb-share-grid" }, [modeSel, themeSel, ratioSel, popoutBtn]),
      handleIn,
      this.ui.shareCanvas,
      h("div", { cls: "pdf-studio-deliverables-bar" }, [savePngBtn, copyPngBtn, copyCapBtn]),
      h("div", { cls: "pdf-studio-label", text: "GitHub Profile README Card" }),
      this.ui.shareGhImg,
      h("div", { cls: "pdf-studio-deliverables-bar" }, [saveSvgBtn, copyGhMdBtn])
    ]);
  }

  refresh() {
    if (!this.ui.libStatus) return;
    const m = this.plugin.activeMount();
    const path = m ? this.plugin.pathOf(m) : null;

    if (path) {
      const entry = ensureLibraryEntry(this.plugin, path, (m.viewer && m.viewer.pagesCount) || 0);
      this.ui.libDocName.textContent = entry.title || path.split("/").pop();
      if (this.ui.libStatus.value !== entry.status) this.ui.libStatus.value = entry.status;
      const cur = entry.currentPage || 1;
      const total = entry.totalPages || 0;
      const pct = entry.status === "completed" ? 100 : total > 0 ? Math.min(100, Math.round((cur / total) * 100)) : 0;
      this.ui.libPageLabel.textContent = total > 0 ? `p.${cur}/${total} (${pct}%)` : `p.${cur}`;
      this.ui.libProgressFill.style.width = `${pct}%`;
      this.ui.libTimeLabel.textContent = `${Math.round(entry.readingTimeMinutes || 0)}m read`;
    } else {
      this.ui.libDocName.textContent = "No active PDF — Vault Mode";
      this.ui.libPageLabel.textContent = "Ready";
      this.ui.libProgressFill.style.width = "0%";
      this.ui.libTimeLabel.textContent = "Kasturi OS";
    }

    for (const [mode, btn] of Object.entries(this.ui.modeBtns || {})) {
      btn.classList.toggle("is-active", mode === this.plugin.toolMode);
    }
    for (const sw of this.ui.swatches || []) {
      sw.classList.toggle("is-active", sw.dataset.color === this.plugin.settings.color);
    }
    for (const [mode, btn] of Object.entries(this.ui.paperBtns || {})) {
      btn.classList.toggle("is-active", mode === this.plugin.settings.paperMode);
    }
    const pct = Math.round(this.plugin.settings.opacity * 100);
    if (this.ui.opacity) this.ui.opacity.value = String(pct);
    if (this.ui.opacityValue) this.ui.opacityValue.textContent = `${pct}%`;
    if (this.ui.undoBtn) this.ui.undoBtn.disabled = this.plugin.undoStack.length === 0;
    if (this.ui.redoBtn) this.ui.redoBtn.disabled = this.plugin.redoStack.length === 0;

    if (this.ui.recent) {
      this.ui.recent.replaceChildren();
      for (const hex of this.plugin.settings.recentColors || []) {
        this.ui.recent.appendChild(
          h("button", {
            cls: `pdf-studio-swatch is-small${hex === this.plugin.settings.color ? " is-active" : ""}`,
            label: colorName(hex),
            data: { color: hex },
            style: { "--pdf-studio-color": hex },
            onClick: () => {
              const mount = this.plugin.activeMount();
              if (mount) this.plugin.onSwatchClick(mount, hex);
              else this.plugin.setColor(hex);
            }
          })
        );
      }
    }

    this.renderNotesPane();
    if (this.activeTab === "library") this.renderLibraryPane();
    if (this.activeTab === "share") this.renderSharePane();
  }

  renderNotesPane() {
    if (!this.ui.notesList) return;
    const m = this.plugin.activeMount();
    const path = m ? this.plugin.pathOf(m) : null;
    const allItems = path ? this.plugin.sortedAnnotations(path) : [];
    const annotated = allItems.filter(
      (a) => a.note || (a.tags && a.tags.length) || normalizeObservationType(a.observationType) !== "note"
    );
    if (this.tabBtns.notes) this.tabBtns.notes.textContent = `Notes (${annotated.length})`;

    if (this.ui.notesFilterBar) {
      this.ui.notesFilterBar.replaceChildren();
      for (const hex of Array.from(new Set(allItems.map((a) => a.color).filter(Boolean))).slice(0, 6)) {
        this.ui.notesFilterBar.appendChild(
          h("button", {
            cls: `pdf-studio-filter-dot${this.notesFilter.color === hex ? " is-active" : ""}`,
            label: `Filter ${colorName(hex)}`,
            style: { "--pdf-studio-color": hex },
            onClick: () => {
              this.notesFilter.color = this.notesFilter.color === hex ? "" : hex;
              this.renderNotesPane();
            }
          })
        );
      }
      for (const obsId of Array.from(new Set(allItems.map((a) => normalizeObservationType(a.observationType)).filter((o) => o !== "note")))) {
        const meta = observationMeta(obsId);
        this.ui.notesFilterBar.appendChild(
          h("button", {
            cls: `pdf-studio-obs-pill is-clickable${this.notesFilter.obs === obsId ? " is-active" : ""}`,
            text: meta.label,
            style: { "--pdf-studio-obs-color": meta.color },
            onClick: () => {
              this.notesFilter.obs = this.notesFilter.obs === obsId ? "" : obsId;
              this.renderNotesPane();
            }
          })
        );
      }
      for (const tg of Array.from(new Set(allItems.flatMap((a) => a.tags || []))).slice(0, 8)) {
        this.ui.notesFilterBar.appendChild(
          h("button", {
            cls: `pdf-studio-tag-pill is-clickable${this.notesFilter.tag === tg ? " is-active" : ""}`,
            text: `#${tg}`,
            onClick: () => {
              this.notesFilter.tag = this.notesFilter.tag === tg ? "" : tg;
              this.renderNotesPane();
            }
          })
        );
      }
    }

    const q = this.notesFilter.query;
    const filtered = allItems.filter((a) => {
      const obsId = normalizeObservationType(a.observationType);
      if (!q && !this.notesFilter.color && !this.notesFilter.tag && !this.notesFilter.obs && !a.note && !(a.tags && a.tags.length) && obsId === "note") {
        return false;
      }
      if (this.notesFilter.color && a.color !== this.notesFilter.color) return false;
      if (this.notesFilter.tag && !(a.tags || []).includes(this.notesFilter.tag)) return false;
      if (this.notesFilter.obs && obsId !== this.notesFilter.obs) return false;
      if (q) {
        const hay = `@${obsId} ${a.selectedText} ${a.note} ${(a.tags || []).map((t) => `#${t}`).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    this.ui.notesList.replaceChildren();
    if (!filtered.length) {
      this.ui.notesList.appendChild(
        h("div", {
          cls: "pdf-studio-empty",
          text: path
            ? annotated.length
              ? "No observations match the filter."
              : "Select PDF text and click a color dot or Obs pill."
            : "Open any PDF or switch to Library / Share tabs above."
        })
      );
      return;
    }

    for (const a of filtered) {
      const obs = observationMeta(a.observationType);
      const isEditing = this.editingId === a.id;

      if (isEditing && m) {
        let curObs = obs.id;
        const noteBox = h("textarea", { cls: "pdf-studio-note-input" });
        noteBox.value = a.note || "";
        const tagBox = h("input", { cls: "pdf-studio-popover-tags" });
        tagBox.value = formatTagsCsv(a.tags || []);
        const obsStrip = h("div", { cls: "pdf-studio-obs-row" });
        const obsBtns = [];
        for (const o of OBSERVATION_TYPES) {
          const ob = h("button", {
            cls: `pdf-studio-obs-pill${curObs === o.id ? " is-active" : ""}`,
            text: o.short,
            data: { obs: o.id },
            style: { "--pdf-studio-obs-color": o.color },
            onClick: () => {
              curObs = o.id;
              for (const b of obsBtns) b.classList.toggle("is-active", b.dataset.obs === curObs);
            }
          });
          obsBtns.push(ob);
          obsStrip.appendChild(ob);
        }
        const inlineCard = h("div", { cls: "pdf-studio-note-card is-active", style: { "--pdf-studio-color": a.color } }, [
          h("div", { cls: "pdf-studio-note-card-head" }, [
            h("span", { cls: "pdf-studio-note-page", text: `Edit · Page ${a.page}` }),
            h("span", { cls: "pdf-studio-spacer" }),
            h("button", { cls: "pdf-studio-btn is-small", text: "Cancel", onClick: () => { this.editingId = null; this.renderNotesPane(); } }),
            h("button", {
              cls: "pdf-studio-btn is-small is-primary",
              text: "Save",
              onClick: () => {
                this.editingId = null;
                this.plugin.saveNote(m, a.id, noteBox.value, tagBox.value, curObs);
              }
            })
          ]),
          obsStrip,
          noteBox,
          tagBox
        ]);
        this.ui.notesList.appendChild(inlineCard);
        continue;
      }

      const tagsWrap =
        a.tags && a.tags.length
          ? h("div", { cls: "pdf-studio-card-tags" }, a.tags.map((t) => h("span", { cls: "pdf-studio-tag-pill", text: `#${t}` })))
          : null;
      const card = h(
        "div",
        {
          cls: "pdf-studio-note-card",
          data: { id: a.id },
          style: { "--pdf-studio-color": a.color }
        },
        [
          h("div", { cls: "pdf-studio-note-card-head" }, [
            h("span", { cls: "pdf-studio-note-page", text: `p.${a.page}` }),
            obs.id !== "note"
              ? h("span", { cls: "pdf-studio-card-obs", text: obs.label, style: { "--pdf-studio-obs-color": obs.color } })
              : null,
            h("span", { cls: "pdf-studio-spacer" }),
            h("button", {
              cls: "pdf-studio-icon-btn is-small",
              icon: ["pencil", 12],
              label: "Edit",
              onClick: () => { this.editingId = a.id; this.renderNotesPane(); }
            }),
            h("button", {
              cls: "pdf-studio-icon-btn is-small",
              icon: ["trash", 12],
              label: "Delete",
              onClick: () => { if (m) this.plugin.removeAnnotations(m, [a.id]); }
            })
          ]),
          tagsWrap,
          a.selectedText ? h("div", { cls: "pdf-studio-note-quote", text: a.selectedText }) : null,
          a.note ? h("div", { cls: "pdf-studio-note-body", text: a.note }) : null
        ]
      );
      card.addEventListener("click", () => { if (m) this.plugin.jumpTo(m, a.id); });
      this.ui.notesList.appendChild(card);
    }
  }

  renderLibraryPane() {
    if (!this.ui.libraryList) return;
    const summary = getLibrarySummary(this.plugin);
    const byPath = new Map(summary.map((s) => [s.path, s]));
    for (const f of this.app.vault.getFiles()) {
      if (String(f.extension || "").toLowerCase() === "pdf" && !byPath.has(f.path)) {
        byPath.set(f.path, {
          path: f.path,
          title: f.basename || f.name.replace(/\.pdf$/i, ""),
          status: "unread",
          currentPage: 1,
          totalPages: 0,
          percentComplete: 0,
          annotationsCount: 0,
          readingTimeMinutes: 0,
          lastReadAt: f.stat?.mtime || 0
        });
      }
    }
    const allItems = Array.from(byPath.values());

    if (this.ui.libKpis) {
      const readingCnt = allItems.filter((i) => i.status === "reading").length;
      const totalMarks = allItems.reduce((s, i) => s + (i.annotationsCount || 0), 0);
      const totalMins = Math.round(allItems.reduce((s, i) => s + (i.readingTimeMinutes || 0), 0));
      const tracked = allItems.filter((i) => i.totalPages > 0 || i.percentComplete > 0);
      const avgPct = tracked.length ? Math.round(tracked.reduce((s, i) => s + i.percentComplete, 0) / tracked.length) : 0;
      this.ui.libKpis.replaceChildren(
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Reading" }), h("span", { cls: "pdf-studio-value", text: `${readingCnt}/${allItems.length}` })]),
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Progress" }), h("span", { cls: "pdf-studio-value", text: `${avgPct}%` })]),
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Marks" }), h("span", { cls: "pdf-studio-value", text: String(totalMarks) })]),
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Study" }), h("span", { cls: "pdf-studio-value", text: `${totalMins}m` })])
      );
    }

    let items = allItems;
    if (this.librarySearch) {
      items = items.filter((i) => `${i.title} ${i.author || ""} ${i.path}`.toLowerCase().includes(this.librarySearch));
    }
    items.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));

    this.ui.libraryList.replaceChildren();
    if (!items.length) {
      this.ui.libraryList.appendChild(h("div", { cls: "pdf-studio-empty", text: "No PDFs matched." }));
      return;
    }

    for (const it of items) {
      const row = h("div", { cls: "pdf-studio-sb-lib-item" }, [
        h("div", { cls: "pdf-studio-sb-lib-top" }, [
          h("span", { cls: "pdf-studio-sb-lib-title", text: it.title }),
          h("span", { cls: "pdf-studio-value", text: it.totalPages ? `${it.percentComplete}%` : it.status })
        ]),
        h("div", { cls: "pdf-studio-lib-track" }, [
          h("div", { cls: "pdf-studio-lib-fill", style: { width: `${it.percentComplete}%` } })
        ]),
        h("div", { cls: "pdf-studio-sb-lib-foot" }, [
          h("span", { cls: "pdf-studio-label", text: `p.${it.currentPage}${it.totalPages ? "/" + it.totalPages : ""} · ${it.annotationsCount} marks` }),
          h("div", { cls: "pdf-studio-row" }, [
            h("button", {
              cls: "pdf-studio-btn is-small",
              text: "Note",
              onClick: () => void this.plugin.openCompanionNote(it.path)
            }),
            h("button", {
              cls: "pdf-studio-btn is-small is-primary",
              text: it.currentPage > 1 ? `p.${it.currentPage}` : "Open",
              onClick: () => void this.plugin.openPdfAtPage(it.path, it.currentPage || 1)
            })
          ])
        ])
      ]);
      this.ui.libraryList.appendChild(row);
    }
  }

  renderSharePane() {
    if (!this.ui.shareCanvas) return;
    const stats = computeLiveShareStats(this.plugin, this.app);
    renderShareCardCanvas(this.ui.shareCanvas, stats, this.shareState);
    if (this.ui.shareGhImg) {
      const svg = buildGithubStatsSvg(stats, this.shareState);
      this.ui.shareGhImg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }
  }
}

/*
 * Dedicated Permanent Right-Sidebar "Kasturi Library" Tab View
 * Renders full compact Library KPIs, Deliverables & Shelf beside Backlinks/Outlinks/Tags/Properties/Outline.
 */
export class KasturiLibrarySidebarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.librarySearch = "";
    this.ui = {};
  }

  getViewType() {
    return VIEW_TYPE_KASTURI_LIBRARY;
  }

  getDisplayText() {
    return "Library";
  }

  getIcon() {
    return "book-open";
  }

  async onOpen() {
    this.build();
    this.refresh();
  }

  async onClose() {
    this.contentEl.empty();
  }

  build() {
    const root = this.contentEl;
    root.empty();
    root.addClass("kasturi-sidebar-root");

    const topBar = h("div", { cls: "pdf-studio-sb-topbar" }, [
      h("div", { cls: "pdf-studio-sb-brand" }, [
        createIconEl("book", 13),
        h("span", { text: "Kasturi Library" })
      ]),
      h("div", { cls: "pdf-studio-row" }, [
        h("button", {
          cls: "pdf-studio-icon-btn is-small",
          icon: ["search", 13],
          label: "Search all highlights",
          title: "Search Highlights & @Claims",
          onClick: () => new HighlightSearchModal(this.app, this.plugin).open()
        }),
        h("button", {
          cls: "kasturi-flex-btn is-compact",
          title: "Flex Reading Card & GitHub README",
          onClick: () => void this.plugin.openSidebarTab("share", { mode: "reading" })
        }, [
          h("div", { cls: "kasturi-flex-wrap" }, [
            h("span", { cls: "kasturi-flex-text", text: "Flex" }),
            ...[1, 2, 3, 4, 5, 6].map((i) =>
              h("div", { cls: `kasturi-flex-flower kf-${i}` }, [
                h("div", { cls: "kasturi-flex-petal p1" }),
                h("div", { cls: "kasturi-flex-petal p2" }),
                h("div", { cls: "kasturi-flex-petal p3" }),
                h("div", { cls: "kasturi-flex-petal p4" })
              ])
            )
          ])
        ])
      ])
    ]);

    const permanentNav = h("div", { cls: "pdf-studio-sb-quicknav" }, [
      h("button", {
        cls: "pdf-studio-btn is-small is-primary pdf-studio-sb-nav-libdash",
        icon: ["layoutDashboard", 12],
        text: "Library Dash",
        title: "Open Library Dashboard.md",
        onClick: () => void this.app.workspace.openLinkText("Library Dashboard.md", "", "tab")
      }),
      h("button", {
        cls: "pdf-studio-btn is-small pdf-studio-sb-nav-homedash",
        icon: ["home", 12],
        text: "Home",
        title: "Open Dashboard.md",
        onClick: () => void this.app.workspace.openLinkText("Dashboard.md", "", "tab")
      }),
      h("button", {
        cls: "pdf-studio-btn is-small",
        icon: ["sparkles", 12],
        text: "Studio",
        title: "Open Kasturi Studio Tools",
        onClick: () => void this.plugin.openSidebarTab("tools")
      })
    ]);

    this.ui.libKpis = h("div", { cls: "pdf-studio-sb-kpis" });
    const delivRow = h("div", { cls: "pdf-studio-deliverables-bar" }, [
      h("button", { cls: "pdf-studio-btn is-small", text: "Matrix", onClick: () => void exportSynthesisMatrix(this.plugin) }),
      h("button", { cls: "pdf-studio-btn is-small", text: "Flashcards", onClick: () => void exportStudyFlashcards(this.plugin) }),
      h("button", { cls: "pdf-studio-btn is-small", text: "Bib", onClick: () => void exportAnnotatedBibliography(this.plugin) }),
      h("button", {
        cls: "pdf-studio-btn is-small",
        text: "Tracker",
        title: "Open Library/Library Tracker.base",
        onClick: () => void this.app.workspace.openLinkText("Library/Library Tracker.base", "", "tab")
      })
    ]);

    this.ui.libSearch = h("input", { cls: "pdf-studio-notes-search" });
    this.ui.libSearch.type = "text";
    this.ui.libSearch.placeholder = "Search books, papers, authors...";
    this.ui.libSearch.addEventListener("input", () => {
      this.librarySearch = this.ui.libSearch.value.trim().toLowerCase();
      this.refresh();
    });

    const scanBtn = h("button", {
      cls: "pdf-studio-btn is-small is-primary",
      text: "Index",
      title: "Scan & index all vault PDFs",
      onClick: async () => {
        const n = await scanVaultPdfs(this.plugin);
        new Notice(n > 0 ? `Indexed ${n} new PDF(s)` : "All PDFs already indexed");
        this.refresh();
      }
    });

    this.ui.libraryList = h("div", { cls: "pdf-studio-sb-lib-list" });
    root.appendChild(topBar);
    root.appendChild(permanentNav);
    root.appendChild(this.ui.libKpis);
    root.appendChild(delivRow);
    root.appendChild(h("div", { cls: "pdf-studio-row" }, [this.ui.libSearch, scanBtn]));
    root.appendChild(this.ui.libraryList);
  }

  refresh() {
    KasturiStudioSidebarView.prototype.renderLibraryPane.call(this);
  }
}
