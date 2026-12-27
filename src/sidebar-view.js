"use strict";
/*
 * Kasturi Research & PDF Studio — Context-Aware Right-Sidebar ItemViews (MIT License)
 * Calm, clickable, high-signal inspector across Markdown/Vault Mode, PDF Studio & Library.
 */
import { ItemView, Notice } from "obsidian";
import {
  INK_BAR_SWATCHES,
  LIBRARY_STATUSES,
  OBSERVATION_TYPES,
  VIEW_TYPE_KASTURI_LIBRARY,
  VIEW_TYPE_KASTURI_SIDEBAR,
  colorName,
  createIconEl,
  formatTagsCsv,
  h,
  normalizeObservationType,
  observationMeta
} from "./constants.js";
import { ensureLibraryEntry, getLibrarySummary, scanVaultPdfs } from "./library-sync.js";
import {
  HighlightSearchModal,
  exportAnnotatedBibliography,
  exportStudyFlashcards,
  exportSynthesisMatrix
} from "./deliverables.js";

const STATUS_SHORT_LABEL = {
  unread: "Unread",
  reading: "Reading",
  completed: "Done",
  reference: "Ref"
};

export class KasturiStudioSidebarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.activeTab = "tools"; // "tools" (Annotate) | "notes"
    this.editingId = null;
    this.notesFilter = { query: "", color: "", tag: "", obs: "" };
    this.tabBtns = {};
    this.panes = {};
    this.ui = {};
    this._wordCountCache = { path: "", words: null };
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
    this.build();
    this.refresh();
  }

  async onClose() {
    this.contentEl.empty();
  }

  setTab(tab) {
    this.activeTab = tab === "notes" ? "notes" : "tools";
    for (const [k, btn] of Object.entries(this.tabBtns)) btn.classList.toggle("is-active", k === this.activeTab);
    for (const [k, pane] of Object.entries(this.panes)) pane.classList.toggle("is-active", k === this.activeTab);
    this.refresh();
  }

  beginEdit(_path, id) {
    this.editingId = id;
    this.setTab("notes");
  }

  build() {
    const root = this.contentEl;
    root.empty();
    root.addClass("kasturi-sidebar-root");

    this.ui.brandText = h("span", { text: "Reading & Notes" });
    this.ui.searchTopBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small is-ghost",
      icon: ["search", 13],
      label: "Search all highlights",
      title: "Search Highlights & @Claims",
      onClick: () => new HighlightSearchModal(this.app, this.plugin).open()
    });
    this.ui.undoBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small is-ghost",
      icon: ["undo", 13],
      label: "Undo",
      title: "Undo (Ctrl+Z)",
      onClick: () => this.plugin.undo()
    });
    this.ui.redoBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small is-ghost",
      icon: ["redo", 13],
      label: "Redo",
      title: "Redo (Ctrl+Y)",
      onClick: () => this.plugin.redo()
    });
    this.ui.libraryTopBtn = h("button", {
      cls: "pdf-studio-icon-btn is-small is-ghost",
      icon: ["book", 13],
      label: "Open Kasturi Library",
      title: "Switch to Kasturi Library",
      onClick: () => void this.plugin.openLibrarySidebar()
    });

    const topBar = h("div", { cls: "pdf-studio-sb-topbar" }, [
      h("div", { cls: "pdf-studio-sb-brand" }, [createIconEl("sparkles", 13), this.ui.brandText]),
      h("div", { cls: "pdf-studio-sb-tools" }, [
        this.ui.undoBtn,
        this.ui.redoBtn,
        this.ui.searchTopBtn,
        this.ui.libraryTopBtn
      ])
    ]);

    this.ui.vaultPane = this.buildVaultContextPane();
    this.ui.pdfPane = this.buildPdfContextPane();

    root.appendChild(topBar);
    root.appendChild(this.ui.vaultPane);
    root.appendChild(this.ui.pdfPane);
    this.setTab(this.activeTab);
  }

  buildVaultContextPane() {
    this.ui.noteTitle = h("div", { cls: "pdf-studio-vault-title", text: "Obsidian Workspace" });
    this.ui.noteFolder = h("span", { cls: "pdf-studio-vault-chip", text: "Vault Root" });
    this.ui.noteStats = h("div", { cls: "pdf-studio-vault-meta", text: "Active Markdown view" });

    const copyLinkBtn = h(
      "button",
      {
        cls: "pdf-studio-btn is-small",
        title: "Copy Obsidian wikilink for active note",
        onClick: async () => {
          const ctx = this.plugin.activeMarkdownContext();
          if (!ctx) {
            new Notice("Open a note first");
            return;
          }
          const wiki = `[[${ctx.path}|${ctx.title}]]`;
          await this.plugin.copyText(wiki);
          new Notice(`Copied ${wiki}`);
        }
      },
      [createIconEl("link", 12), h("span", { text: "Copy Wikilink" })]
    );

    const openLibDashBtn = h(
      "button",
      {
        cls: "pdf-studio-btn is-small",
        title: "Open Library Dashboard.md",
        onClick: () => void this.app.workspace.openLinkText("Library Dashboard.md", "", false)
      },
      [createIconEl("layoutDashboard", 12), h("span", { text: "Open Library" })]
    );

    const activeNoteCard = h("div", { cls: "pdf-studio-vault-card" }, [
      h("div", { cls: "pdf-studio-label-row" }, [
        h("span", { cls: "pdf-studio-label", text: "Active Note" }),
        this.ui.noteFolder
      ]),
      this.ui.noteTitle,
      this.ui.noteStats,
      h("div", { cls: "pdf-studio-vault-actions" }, [copyLinkBtn, openLibDashBtn])
    ]);

    this.ui.vaultContinueList = h("div", { cls: "pdf-studio-vault-list" });
    const scanTrigger = h("button", {
      cls: "pdf-studio-text-action",
      text: "Scan PDFs",
      title: "Index all vault PDFs",
      onClick: async () => {
        const n = await scanVaultPdfs(this.plugin);
        new Notice(n > 0 ? `Indexed ${n} new PDF(s)` : "Vault PDFs up to date");
        this.renderVaultContext();
      }
    });
    const continueSection = h("div", { cls: "pdf-studio-vault-section" }, [
      h("div", { cls: "pdf-studio-label-row" }, [
        h("span", { cls: "pdf-studio-label", text: "Continue Reading" }),
        scanTrigger
      ]),
      this.ui.vaultContinueList
    ]);

    this.ui.vaultRecentList = h("div", { cls: "pdf-studio-vault-list" });
    const recentHint = h("span", { cls: "pdf-studio-vault-sub", text: "Click to insert quote" });
    const recentSection = h("div", { cls: "pdf-studio-vault-section" }, [
      h("div", { cls: "pdf-studio-label-row" }, [
        h("span", { cls: "pdf-studio-label", text: "Recent Highlights" }),
        recentHint
      ]),
      this.ui.vaultRecentList
    ]);

    return h("div", { cls: "pdf-studio-vault-pane" }, [activeNoteCard, continueSection, recentSection]);
  }

  buildPdfContextPane() {
    const tabsStrip = h("div", { cls: "pdf-studio-tabs pdf-studio-sb-tabs" });
    for (const [id, label] of [
      ["tools", "Annotate"],
      ["notes", "Notes (0)"]
    ]) {
      const btn = h("button", {
        cls: `pdf-studio-tab${this.activeTab === id ? " is-active" : ""}`,
        text: label,
        data: { tab: id },
        onClick: () => this.setTab(id)
      });
      this.tabBtns[id] = btn;
      tabsStrip.appendChild(btn);
    }

    // Unified Document Progress & Segmented Status Strip (Zero white OS <select> menus!)
    this.ui.libPageLabel = h("span", { cls: "pdf-studio-doc-page", text: "Page 1" });
    this.ui.libTimeLabel = h("span", { cls: "pdf-studio-doc-time", text: "0m read" });
    this.ui.libNoteBtn = h("button", {
      cls: "pdf-studio-row-icon",
      icon: ["note", 13],
      label: "Open Companion Note",
      title: "Open Companion Markdown Note",
      onClick: () => {
        const m = this.plugin.activeMount();
        const path = m && this.plugin.pathOf(m);
        if (path) void this.plugin.openCompanionNote(path);
      }
    });

    this.ui.statusPills = {};
    const statusBar = h("div", { cls: "pdf-studio-status-pills" });
    for (const st of LIBRARY_STATUSES) {
      const pill = h("button", {
        cls: "pdf-studio-status-pill",
        text: STATUS_SHORT_LABEL[st] || st,
        data: { status: st },
        title: `Mark document as ${st}`,
        onClick: () => {
          const m = this.plugin.activeMount();
          const path = m && this.plugin.pathOf(m);
          if (path) {
            this.plugin.setLibraryStatus(path, st);
            this.refresh();
          }
        }
      });
      this.ui.statusPills[st] = pill;
      statusBar.appendChild(pill);
    }

    this.ui.libProgressFill = h("div", { cls: "pdf-studio-lib-fill" });
    this.ui.libCard = h("div", { cls: "pdf-studio-doc-strip pdf-studio-doc-card" }, [
      h("div", { cls: "pdf-studio-doc-top" }, [
        this.ui.libPageLabel,
        h("div", { cls: "pdf-studio-doc-right" }, [this.ui.libTimeLabel, this.ui.libNoteBtn])
      ]),
      statusBar,
      h("div", { cls: "pdf-studio-doc-track" }, [this.ui.libProgressFill])
    ]);

    const toolsPane = this.buildToolsPane();
    const notesPane = this.buildNotesPane();
    this.panes = { tools: toolsPane, notes: notesPane };

    return h("div", { cls: "pdf-studio-pdf-pane" }, [
      tabsStrip,
      this.ui.libCard,
      h("div", { cls: "pdf-studio-sb-body" }, [toolsPane, notesPane])
    ]);
  }

  buildToolsPane() {
    this.ui.modeBtns = {};
    const modeBar = h("div", { cls: "pdf-studio-modes" });
    for (const [mode, ic, label] of [
      ["select", "cursor", "Select text"],
      ["highlight", "highlighter", "Highlighter"],
      ["underline", "underline", "Underline"],
      ["note", "note", "Observation / Note"],
      ["eraser", "eraser", "Eraser"]
    ]) {
      const btn = h("button", {
        cls: "pdf-studio-mode",
        icon: [ic, 14],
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

    this.ui.swatches = [];
    const inkDots = h("div", { cls: "pdf-studio-ink-dots" });
    for (const c of INK_BAR_SWATCHES) {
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
      inkDots.appendChild(sw);
    }

    const customInput = activeDocument.createElement("input");
    customInput.type = "color";
    customInput.className = "pdf-studio-custom-color-input";
    customInput.value = this.plugin.settings.color || "#f5e0dc";
    customInput.setAttribute("aria-label", "Custom highlight color");
    customInput.addEventListener("input", () => {
      const m = this.plugin.activeMount();
      if (m) this.plugin.onSwatchClick(m, customInput.value);
      else this.plugin.setColor(customInput.value);
    });
    this.ui.customColorInput = customInput;

    const customLabel = activeDocument.createElement("label");
    customLabel.className = "pdf-studio-color-custom";
    customLabel.title = "Pick custom ink color";
    customLabel.appendChild(createIconEl("plus", 11));
    customLabel.appendChild(customInput);
    this.ui.customColorBtn = customLabel;
    inkDots.appendChild(customLabel);

    this.ui.opacityValue = h("span", { cls: "pdf-studio-value" });
    this.ui.opacity = h("input", { cls: "pdf-studio-slider is-inline" });
    this.ui.opacity.type = "range";
    this.ui.opacity.min = "20";
    this.ui.opacity.max = "75";
    this.ui.opacity.step = "1";
    this.ui.opacity.setAttribute("aria-label", "Highlight opacity");
    this.ui.opacity.addEventListener("input", () => this.plugin.setOpacity(Number(this.ui.opacity.value) / 100));

    const inkBar = h("div", { cls: "pdf-studio-ink-bar" }, [inkDots, this.ui.opacity]);

    const actBtn = (ic, text, fn, extra = "") =>
      h("button", { cls: `pdf-studio-btn is-small ${extra}`, onClick: fn }, [createIconEl(ic, 13), h("span", { text })]);

    const actions = h("div", { cls: "pdf-studio-actions" }, [
      actBtn("highlighter", "Highlight", () => { const m = this.plugin.activeMount(); if (m) this.plugin.applyAction(m, "highlight"); }, "is-primary"),
      actBtn("note", "+ Observation", () => { const m = this.plugin.activeMount(); if (m) this.plugin.openSelectionPopoverForCurrent(m, { expanded: true, focusNote: true }); }),
      actBtn("quote", "Copy Quote", () => { const m = this.plugin.activeMount(); if (m) this.plugin.copySelection(m, "quote"); }),
      actBtn("callout", "Copy Callout", () => { const m = this.plugin.activeMount(); if (m) this.plugin.copySelection(m, "callout"); }),
      actBtn("trash", "Clear Page", () => { const m = this.plugin.activeMount(); if (m) this.plugin.clearCurrentPage(m); }, "is-subtle-danger is-wide")
    ]);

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
    for (const [label, value] of [["Fit", "page-width"], ["100%", 1], ["125%", 1.25]]) {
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

    return h("div", { cls: "pdf-studio-pane", data: { pane: "tools" } }, [
      h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: "Tool" }), modeBar]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label pdf-studio-label-row" }, [h("span", { text: "Ink & Opacity" }), this.ui.opacityValue]),
        inkBar
      ]),
      h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: "Selection" }), actions]),
      h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: "Paper & Zoom" }), paperRow, zoomRow])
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

  refresh() {
    if (!this.ui.vaultPane || !this.ui.pdfPane) return;
    const m = this.plugin.activeMount();
    const path = m ? this.plugin.pathOf(m) : null;
    const isPdf = Boolean(m && path);

    this.ui.brandText.textContent = isPdf ? "Kasturi Studio" : "Reading & Notes";
    this.ui.undoBtn.hidden = !isPdf;
    this.ui.redoBtn.hidden = !isPdf;

    this.ui.pdfPane.hidden = !isPdf;
    this.ui.vaultPane.hidden = isPdf;

    if (isPdf) {
      this.renderPdfContext(m, path);
    } else {
      this.renderVaultContext();
    }
  }

  renderVaultContext() {
    const ctx = this.plugin.activeMarkdownContext();
    if (ctx) {
      this.ui.noteTitle.textContent = ctx.title;
      this.ui.noteFolder.textContent = ctx.folder;
      if (ctx.wordCount != null) {
        const mins = Math.max(1, Math.round(ctx.wordCount / 220));
        this.ui.noteStats.textContent = `${ctx.wordCount} words · ~${mins} min read`;
      } else if (this._wordCountCache.path === ctx.path && this._wordCountCache.words != null) {
        const mins = Math.max(1, Math.round(this._wordCountCache.words / 220));
        this.ui.noteStats.textContent = `${this._wordCountCache.words} words · ~${mins} min read`;
      } else {
        this.ui.noteStats.textContent = ctx.path;
        if (ctx.file && typeof this.app.vault.cachedRead === "function") {
          void this.app.vault.cachedRead(ctx.file).then((raw) => {
            const stripped = String(raw || "")
              .replace(/^---\n[\s\S]*?\n---\n?/, " ")
              .replace(/```[\s\S]*?```/g, " ")
              .replace(/[#>*`[\]()!_-]/g, " ")
              .trim();
            const words = stripped ? stripped.split(/\s+/).filter(Boolean).length : 0;
            this._wordCountCache = { path: ctx.path, words };
            if (this.ui.noteStats) {
              const mins = Math.max(1, Math.round(words / 220));
              this.ui.noteStats.textContent = `${words} words · ~${mins} min read`;
            }
          });
        }
      }
    } else {
      this.ui.noteTitle.textContent = "Obsidian Workspace";
      this.ui.noteFolder.textContent = "Vault Mode";
      this.ui.noteStats.textContent = "Open any note or PDF to inspect";
    }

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
          lastReadAt: 0
        });
      }
    }
    const queue = Array.from(byPath.values())
      .filter((i) => i.status !== "archived")
      .sort((a, b) => {
        const scoreA = (a.status === "reading" ? 2 : 0) + (a.lastReadAt ? 1 : 0);
        const scoreB = (b.status === "reading" ? 2 : 0) + (b.lastReadAt ? 1 : 0);
        return scoreB - scoreA || (b.lastReadAt || 0) - (a.lastReadAt || 0);
      })
      .slice(0, 3);

    this.ui.vaultContinueList.replaceChildren();
    if (!queue.length) {
      this.ui.vaultContinueList.appendChild(
        h("div", { cls: "pdf-studio-vault-empty" }, [
          h("span", { text: "No PDFs indexed yet." }),
          h("button", {
            cls: "pdf-studio-btn is-small",
            text: "Scan Vault PDFs",
            onClick: async () => {
              const n = await scanVaultPdfs(this.plugin);
              new Notice(n > 0 ? `Indexed ${n} new PDF(s)` : "No PDF files found in vault");
              this.renderVaultContext();
            }
          })
        ])
      );
    } else {
      for (const it of queue) {
        const pct = it.totalPages > 0 ? it.percentComplete : it.currentPage > 1 ? 10 : 0;
        const pageStr = it.totalPages > 0 ? `p.${it.currentPage}/${it.totalPages} · ${pct}%` : `p.${it.currentPage}`;
        const noteBtn = h("button", {
          cls: "pdf-studio-row-icon pdf-studio-row-reveal",
          icon: ["note", 12],
          label: "Open Companion Note",
          title: "Open Companion Markdown Note",
          onClick: (e) => {
            e.stopPropagation();
            void this.plugin.openCompanionNote(it.path);
          }
        });
        const itemRow = h(
          "div",
          {
            cls: "pdf-studio-vault-read-item is-interactive",
            title: `Click to resume at page ${it.currentPage || 1}`,
            onClick: () => void this.plugin.openPdfAtPage(it.path, it.currentPage || 1)
          },
          [
            h("div", { cls: "pdf-studio-vault-read-top" }, [
              h("span", { cls: "pdf-studio-sb-lib-title", text: it.title }),
              h("div", { cls: "pdf-studio-row-right" }, [
                h("span", { cls: "pdf-studio-vault-page", text: pageStr }),
                noteBtn
              ])
            ]),
            h("div", { cls: "pdf-studio-lib-track" }, [
              h("div", { cls: "pdf-studio-lib-fill", style: { width: `${pct}%` } })
            ]),
            h("div", { cls: "pdf-studio-vault-read-foot" }, [
              h("span", {
                cls: "pdf-studio-vault-sub",
                text: `${it.annotationsCount} highlight${it.annotationsCount === 1 ? "" : "s"} · Click row to resume`
              }),
              createIconEl("chevronRight", 12)
            ])
          ]
        );
        this.ui.vaultContinueList.appendChild(itemRow);
      }
    }

    const recents = this.plugin.getRecentHighlights(4);
    this.ui.vaultRecentList.replaceChildren();
    if (!recents.length) {
      this.ui.vaultRecentList.appendChild(
        h("div", {
          cls: "pdf-studio-empty",
          text: "Open any PDF and highlight passages to quote them into your notes."
        })
      );
    } else {
      for (const item of recents) {
        const obs = observationMeta(item.observationType);
        const insertAction = h("button", {
          cls: "pdf-studio-row-icon pdf-studio-row-reveal",
          icon: ["quote", 11],
          label: "Insert Quote",
          title: "Insert quote into active Markdown note",
          onClick: (e) => {
            e.stopPropagation();
            void this.plugin.insertQuoteIntoActiveNote(item);
          }
        });
        const openPdfAction = h("button", {
          cls: "pdf-studio-row-icon pdf-studio-row-reveal",
          icon: ["book", 11],
          label: "Open PDF",
          title: `Open ${item.pdfTitle} at page ${item.page}`,
          onClick: (e) => {
            e.stopPropagation();
            void this.plugin.openPdfAtAnnotation(item.pdfPath, item);
          }
        });
        const quoteCard = h(
          "div",
          {
            cls: "pdf-studio-quote-card is-interactive",
            title: "Click to insert formatted quote into active note",
            style: { "--pdf-studio-color": item.color || "#f5e0dc" },
            onClick: () => void this.plugin.insertQuoteIntoActiveNote(item)
          },
          [
            h("div", { cls: "pdf-studio-note-card-head" }, [
              h("span", { cls: "pdf-studio-note-page", text: `${item.pdfTitle} · p.${item.page}` }),
              obs.id !== "note"
                ? h("span", { cls: "pdf-studio-card-obs", text: obs.label, style: { "--pdf-studio-obs-color": obs.color } })
                : null,
              h("span", { cls: "pdf-studio-spacer" }),
              insertAction,
              openPdfAction
            ]),
            item.selectedText ? h("div", { cls: "pdf-studio-note-quote", text: item.selectedText }) : null,
            item.note ? h("div", { cls: "pdf-studio-note-body", text: item.note }) : null
          ]
        );
        this.ui.vaultRecentList.appendChild(quoteCard);
      }
    }
  }

  renderPdfContext(m, path) {
    const entry = ensureLibraryEntry(this.plugin, path, (m.viewer && m.viewer.pagesCount) || 0);
    const cur = entry.currentPage || 1;
    const total = entry.totalPages || 0;
    const pct = entry.status === "completed" ? 100 : total > 0 ? Math.min(100, Math.round((cur / total) * 100)) : 0;
    this.ui.libCard.title = entry.title || path.split("/").pop();
    this.ui.libPageLabel.textContent = total > 0 ? `p. ${cur} / ${total} (${pct}%)` : `p. ${cur}`;
    this.ui.libTimeLabel.textContent = `${Math.round(entry.readingTimeMinutes || 0)}m read`;
    this.ui.libProgressFill.style.width = `${pct}%`;

    for (const [st, pill] of Object.entries(this.ui.statusPills || {})) {
      pill.classList.toggle("is-active", st === entry.status);
    }

    for (const [mode, btn] of Object.entries(this.ui.modeBtns || {})) {
      btn.classList.toggle("is-active", mode === this.plugin.toolMode);
    }
    const curHex = String(this.plugin.settings.color || "").toLowerCase();
    let matchedCurated = false;
    for (const sw of this.ui.swatches || []) {
      const isMatch = sw.dataset.color.toLowerCase() === curHex;
      if (isMatch) matchedCurated = true;
      sw.classList.toggle("is-active", isMatch);
    }
    if (this.ui.customColorBtn && this.ui.customColorInput) {
      this.ui.customColorInput.value = this.plugin.settings.color || "#f5e0dc";
      this.ui.customColorBtn.classList.toggle("is-active", !matchedCurated && Boolean(curHex));
      this.ui.customColorBtn.style.setProperty("--pdf-studio-color", this.plugin.settings.color || "#f5e0dc");
    }

    for (const [mode, btn] of Object.entries(this.ui.paperBtns || {})) {
      btn.classList.toggle("is-active", mode === this.plugin.settings.paperMode);
    }
    const pctOpacity = Math.round(this.plugin.settings.opacity * 100);
    if (this.ui.opacity) this.ui.opacity.value = String(pctOpacity);
    if (this.ui.opacityValue) this.ui.opacityValue.textContent = `${pctOpacity}%`;
    if (this.ui.undoBtn) this.ui.undoBtn.disabled = this.plugin.undoStack.length === 0;
    if (this.ui.redoBtn) this.ui.redoBtn.disabled = this.plugin.redoStack.length === 0;

    this.renderNotesPane();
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
          text: annotated.length
            ? "No observations match the filter."
            : "Select PDF text and click a color swatch or + Observation."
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
              cls: "pdf-studio-row-icon pdf-studio-row-reveal",
              icon: ["pencil", 12],
              label: "Edit",
              onClick: (e) => {
                e.stopPropagation();
                this.editingId = a.id;
                this.renderNotesPane();
              }
            }),
            h("button", {
              cls: "pdf-studio-row-icon pdf-studio-row-reveal",
              icon: ["trash", 12],
              label: "Delete",
              onClick: (e) => {
                e.stopPropagation();
                if (m) this.plugin.removeAnnotations(m, [a.id]);
              }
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
}

/*
 * Dedicated Permanent Right-Sidebar "Kasturi Library" Tab View
 * Single telemetry bar, interactive clickable rows, and calm export strip.
 */
export class KasturiLibrarySidebarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.librarySearch = "";
    this.libraryStatusFilter = "all";
    this.filterBtns = {};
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
      h("div", { cls: "pdf-studio-sb-tools" }, [
        h("button", {
          cls: "pdf-studio-icon-btn is-small is-ghost",
          icon: ["refresh", 13],
          label: "Index Vault PDFs",
          title: "Scan & index all vault PDFs",
          onClick: async () => {
            const n = await scanVaultPdfs(this.plugin);
            new Notice(n > 0 ? `Indexed ${n} new PDF(s)` : "All PDFs already indexed");
            this.refresh();
          }
        }),
        h("button", {
          cls: "pdf-studio-icon-btn is-small is-ghost",
          icon: ["search", 13],
          label: "Search all highlights",
          title: "Search Highlights & @Claims",
          onClick: () => new HighlightSearchModal(this.app, this.plugin).open()
        }),
        h("button", {
          cls: "pdf-studio-icon-btn is-small is-ghost",
          icon: ["layoutDashboard", 13],
          label: "Open Library Dashboard",
          title: "Open Library Dashboard.md",
          onClick: () => void this.app.workspace.openLinkText("Library Dashboard.md", "", "tab")
        }),
        h("button", {
          cls: "pdf-studio-icon-btn is-small is-ghost",
          icon: ["highlighter", 13],
          label: "Switch to Kasturi Studio",
          title: "Switch to Reading & Notes / PDF Studio",
          onClick: () => void this.plugin.openSidebarTab("tools")
        })
      ])
    ]);

    this.ui.libKpis = h("div", { cls: "pdf-studio-sb-kpis" });

    const filterRow = h("div", { cls: "pdf-studio-status-pills is-lib-filter" });
    for (const [id, label] of [
      ["all", "All"],
      ["reading", "Reading"],
      ["completed", "Done"]
    ]) {
      const btn = h("button", {
        cls: `pdf-studio-status-pill${this.libraryStatusFilter === id ? " is-active" : ""}`,
        text: label,
        onClick: () => {
          this.libraryStatusFilter = id;
          for (const [k, el] of Object.entries(this.filterBtns)) el.classList.toggle("is-active", k === id);
          this.refresh();
        }
      });
      this.filterBtns[id] = btn;
      filterRow.appendChild(btn);
    }

    this.ui.libSearch = h("input", { cls: "pdf-studio-notes-search" });
    this.ui.libSearch.type = "text";
    this.ui.libSearch.placeholder = "Filter books, papers, authors...";
    this.ui.libSearch.addEventListener("input", () => {
      this.librarySearch = this.ui.libSearch.value.trim().toLowerCase();
      this.refresh();
    });

    this.ui.libraryList = h("div", { cls: "pdf-studio-sb-lib-list" });

    const exportFooter = h("div", { cls: "pdf-studio-sb-footer" }, [
      h("span", { cls: "pdf-studio-label", text: "Export" }),
      h("div", { cls: "pdf-studio-deliverables-bar" }, [
        h("button", { cls: "pdf-studio-btn is-small", text: "Matrix", onClick: () => void exportSynthesisMatrix(this.plugin) }),
        h("button", { cls: "pdf-studio-btn is-small", text: "Flashcards", onClick: () => void exportStudyFlashcards(this.plugin) }),
        h("button", { cls: "pdf-studio-btn is-small", text: "Bib", onClick: () => void exportAnnotatedBibliography(this.plugin) })
      ])
    ]);

    root.appendChild(topBar);
    root.appendChild(this.ui.libKpis);
    root.appendChild(filterRow);
    root.appendChild(this.ui.libSearch);
    root.appendChild(this.ui.libraryList);
    root.appendChild(exportFooter);
  }

  refresh() {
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
      const timeLabel = totalMins >= 60 ? `${(totalMins / 60).toFixed(1)}h` : `${totalMins}m`;
      this.ui.libKpis.replaceChildren(
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Active" }), h("span", { cls: "pdf-studio-value", text: `${readingCnt}/${allItems.length}` })]),
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Avg" }), h("span", { cls: "pdf-studio-value", text: `${avgPct}%` })]),
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Marks" }), h("span", { cls: "pdf-studio-value", text: String(totalMarks) })]),
        h("div", { cls: "pdf-studio-sb-kpi" }, [h("span", { cls: "pdf-studio-label", text: "Study" }), h("span", { cls: "pdf-studio-value", text: timeLabel })])
      );
    }

    let items = allItems;
    if (this.libraryStatusFilter !== "all") {
      items = items.filter((i) => i.status === this.libraryStatusFilter);
    }
    if (this.librarySearch) {
      items = items.filter((i) => `${i.title} ${i.author || ""} ${i.path}`.toLowerCase().includes(this.librarySearch));
    }
    items.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));

    this.ui.libraryList.replaceChildren();
    if (!items.length) {
      this.ui.libraryList.appendChild(h("div", { cls: "pdf-studio-empty", text: "No matching items in Library." }));
      return;
    }

    for (const it of items) {
      const noteBtn = h("button", {
        cls: "pdf-studio-row-icon pdf-studio-row-reveal",
        icon: ["note", 12],
        label: "Open Companion Note",
        title: "Open Companion Markdown Note",
        onClick: (e) => {
          e.stopPropagation();
          void this.plugin.openCompanionNote(it.path);
        }
      });
      const row = h(
        "div",
        {
          cls: "pdf-studio-sb-lib-item is-interactive",
          title: `Click to open ${it.title} at page ${it.currentPage || 1}`,
          onClick: () => void this.plugin.openPdfAtPage(it.path, it.currentPage || 1)
        },
        [
          h("div", { cls: "pdf-studio-sb-lib-top" }, [
            h("span", { cls: "pdf-studio-sb-lib-title", text: it.title }),
            h("div", { cls: "pdf-studio-row-right" }, [
              h("span", { cls: "pdf-studio-value", text: it.totalPages ? `${it.percentComplete}%` : STATUS_SHORT_LABEL[it.status] || it.status }),
              noteBtn
            ])
          ]),
          h("div", { cls: "pdf-studio-lib-track" }, [
            h("div", { cls: "pdf-studio-lib-fill", style: { width: `${it.percentComplete}%` } })
          ]),
          h("div", { cls: "pdf-studio-sb-lib-foot" }, [
            h("span", {
              cls: "pdf-studio-vault-sub",
              text: `p.${it.currentPage}${it.totalPages ? "/" + it.totalPages : ""} · ${it.annotationsCount} marks`
            }),
            createIconEl("chevronRight", 12)
          ])
        ]
      );
      this.ui.libraryList.appendChild(row);
    }
  }
}
