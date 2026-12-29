import { ItemView, Notice } from "obsidian";
import {
  ANNOTATING_MODES,
  INK_BAR_SWATCHES,
  LIBRARY_STATUSES,
  VIEW_TYPE_KASTURI_LIBRARY,
  VIEW_TYPE_KASTURI_SIDEBAR,
  basenameOf,
  colorName,
  createIconEl,
  h,
  observationMeta
} from "./constants.js";
import { HighlightSearchModal } from "./deliverables.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const STATUS_LABEL_MAP = {
  unread: "Unread",
  reading: "Reading",
  completed: "Completed",
  reference: "Reference"
};

const MODE_META = [
  { id: "select", label: "Select", icon: "cursor" },
  { id: "highlight", label: "Highlight", icon: "highlighter" },
  { id: "underline", label: "Underline", icon: "underline" },
  { id: "note", label: "Note", icon: "note" },
  { id: "eraser", label: "Eraser", icon: "eraser" }
];

const FLAVOR_OPTIONS = [
  { id: "dusk", label: "Dusk", swatch: "#262225", accent: "#f5e0dc" },
  { id: "midnight", label: "Midnight", swatch: "#000000", accent: "#f5e0dc" },
  { id: "vellum", label: "Vellum", swatch: "#faf8f5", accent: "#b4506a" },
  { id: "alabaster", label: "Alabaster", swatch: "#ffffff", accent: "#b4506a" }
];

const PAPER_OPTIONS = [
  { id: "none", label: "Plain" },
  { id: "dots", label: "Dots" },
  { id: "grid", label: "Grid" },
  { id: "ruled", label: "Ruled" }
];

const NAV_ITEMS = [
  { id: "home", label: "HOME", target: "Dashboard.md", tag: "MAIN" },
  { id: "library", label: "LIBRARY", target: "Library Dashboard.md", tag: "PDFS" },
  { id: "kanban", label: "KANBAN", target: "Kanban Dashboard.md", tag: "BOARD" },
  { id: "kasturi", label: "KASTURI", target: "Projects/Kasturi/00_INDEX.md", tag: "THEME" },
  { id: "systems", label: "SYSTEMS", target: "ML Systems Dashboard.md", tag: "ML" },
  { id: "career", label: "ENG & CAREER", target: "Career Dashboard.md", tag: "CAREER" },
  { id: "reading", label: "READING & NOTES", target: null, tag: "NOTES" },
  { id: "appearance", label: "APPEARANCE", target: null, tag: "STUDIO" }
];

function createResetArrowIcon() {
  const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("kasturi-svg-icon");
  const p1 = doc.createElementNS(SVG_NS, "path");
  p1.setAttribute("d", "M9 14L4 9l5-5");
  const p2 = doc.createElementNS(SVG_NS, "path");
  p2.setAttribute("d", "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11");
  svg.appendChild(p1);
  svg.appendChild(p2);
  return svg;
}

export class KasturiStudioSidebarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tab = "studio";
    this.query = "";
    this.navOpen = true;
    this.glimpseId = "reading";
    this.activeMountKey = null;
    this.ui = {};
    this.rowMap = new Map();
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
    this.ui = {};
    this.rowMap.clear();
  }

  openLink(path) {
    if (!path) return;
    if (typeof this.app?.workspace?.openLinkText === "function") {
      this.app.workspace.openLinkText(path, "", false);
      return;
    }
    const targetFile = this.app?.vault?.getAbstractFileByPath?.(path);
    const leaf = this.app?.workspace?.getLeaf?.(false);
    if (targetFile && leaf?.openFile) {
      leaf.openFile(targetFile);
    }
  }

  listFilesInFolder(prefix, limit = 4) {
    try {
      const cleanFolder = String(prefix || "").replace(/\/+$/g, "");
      const vault = this.app?.vault;
      const folderObj =
        (typeof vault?.getFolderByPath === "function" && vault.getFolderByPath(cleanFolder)) ||
        vault?.getAbstractFileByPath?.(cleanFolder);
      if (folderObj && Array.isArray(folderObj.children)) {
        const collected = [];
        const walk = (nodes) => {
          for (const node of nodes) {
            if (!node) continue;
            if (Array.isArray(node.children)) walk(node.children);
            else if (typeof node.path === "string" && node.path.endsWith(".md")) collected.push(node);
          }
        };
        walk(folderObj.children);
        return collected.sort((a, b) => (b.stat?.mtime || 0) - (a.stat?.mtime || 0)).slice(0, limit);
      }
      const files = typeof vault?.getMarkdownFiles === "function"
        ? vault.getMarkdownFiles()
        : (typeof vault?.getFiles === "function" ? vault.getFiles() : []);
      return (files || [])
        .filter((f) => typeof f?.path === "string" && f.path.startsWith(prefix) && f.path.endsWith(".md"))
        .sort((a, b) => (b.stat?.mtime || 0) - (a.stat?.mtime || 0))
        .slice(0, limit);
    } catch (_e) {
      return [];
    }
  }

  toggleNavMenu() {
    this.navOpen = !this.navOpen;
    this.syncNavUI();
  }

  setGlimpse(id) {
    if (!id) return;
    if (this.glimpseId !== id) {
      this.glimpseId = id;
      this.syncNavActiveRow();
      this.renderGlimpse();
    }
  }

  syncNavActiveRow() {
    for (const [id, rowEl] of this.rowMap.entries()) {
      rowEl.classList.toggle("is-active", this.glimpseId === id);
    }
  }

  syncNavUI() {
    const isPdf = Boolean(this.plugin.activeMount());
    if (this.ui.menuBtn) {
      this.ui.menuBtn.classList.toggle("is-open", this.navOpen);
      this.ui.menuBtn.setAttribute("aria-expanded", String(this.navOpen));
    }
    if (isPdf) {
      if (this.ui.pdfNavDrawer) {
        this.ui.pdfNavDrawer.hidden = !this.navOpen;
        if (this.navOpen) {
          this.populatePdfNavDrawer();
        } else {
          this.ui.pdfNavDrawer.replaceChildren();
        }
      }
    } else {
      if (this.ui.pdfNavDrawer) this.ui.pdfNavDrawer.replaceChildren();
      if (this.ui.navMenu) this.ui.navMenu.hidden = !this.navOpen;
      if (this.ui.navToggleHint) this.ui.navToggleHint.hidden = this.navOpen;
    }
    this.syncNavActiveRow();
  }

  makeNavMenu() {
    const menu = h("nav", { cls: "pdf-studio-nav-menu", label: "Kasturi quick navigator" });
    menu.setAttribute("role", "navigation");
    this.rowMap.clear();

    for (const item of NAV_ITEMS) {
      const badgeEl = h("span", { cls: "pdf-studio-nav-tag", text: item.tag });
      const row = h("button", {
        cls: "pdf-studio-nav-row",
        data: { navId: item.id },
        onClick: () => {
          this.setGlimpse(item.id);
          if (item.target) {
            this.openLink(item.target);
          } else if (item.id === "reading" && !this.plugin.activeMount()) {
            this.navOpen = false;
            this.syncNavUI();
          }
        }
      }, [
        h("span", { cls: "pdf-studio-nav-label", text: item.label }),
        h("span", { cls: "pdf-studio-nav-meta" }, [
          badgeEl,
          h("span", { cls: "pdf-studio-nav-chevron", text: "->" })
        ])
      ]);
      row._tagEl = badgeEl;

      const previewFn = () => this.setGlimpse(item.id);
      row.addEventListener("mouseenter", previewFn);
      row.addEventListener("focus", previewFn);

      this.rowMap.set(item.id, row);
      menu.appendChild(row);
    }
    return menu;
  }

  makePdfNavDrawer() {
    const drawer = h("div", { cls: "pdf-studio-pdf-nav-drawer" });
    drawer.hidden = true;
    return drawer;
  }

  populatePdfNavDrawer() {
    const drawer = this.ui.pdfNavDrawer;
    if (!drawer) return;
    drawer.replaceChildren();
    const drawerBody = h("div", { cls: "pdf-studio-glimpse-body pdf-studio-glimpse-compact" });
    const menu = h("nav", { cls: "pdf-studio-nav-menu pdf-studio-nav-menu-compact", label: "Kasturi PDF quick jump" });
    for (const item of NAV_ITEMS.slice(0, 6)) {
      const row = h("button", {
        cls: "pdf-studio-nav-row",
        data: { navId: item.id },
        onClick: () => {
          this.navOpen = false;
          this.syncNavUI();
          this.openLink(item.target);
        }
      }, [
        h("span", { cls: "pdf-studio-nav-label", text: item.label }),
        h("span", { cls: "pdf-studio-nav-meta" }, [
          h("span", { cls: "pdf-studio-nav-tag", text: item.tag }),
          h("span", { cls: "pdf-studio-nav-chevron", text: "->" })
        ])
      ]);
      row.addEventListener("mouseenter", () => this.renderGlimpseInto(drawerBody, item.id));
      row.addEventListener("focus", () => this.renderGlimpseInto(drawerBody, item.id));
      menu.appendChild(row);
    }
    this.renderGlimpseInto(drawerBody, "home");
    drawer.append(menu, h("div", { cls: "pdf-studio-glimpse pdf-studio-glimpse-compact-wrap" }, [drawerBody]));
  }

  updateNavTags(telemetry) {
    const flavor = this.plugin.getThemeState?.().flavor || "dusk";
    const map = {
      home: "MAIN",
      library: `${telemetry.activeLib || 0} active`,
      kanban: `${telemetry.tasksOpen || 0} open`,
      kasturi: `${telemetry.kasturiCount || 0} docs`,
      systems: `${telemetry.mlCount || 0} notes`,
      career: `${telemetry.careerCount || 0} docs`,
      reading: `${telemetry.totalMarks || 0}`,
      appearance: flavor.toUpperCase()
    };
    for (const [id, row] of this.rowMap.entries()) {
      if (row._tagEl && map[id] !== undefined) {
        row._tagEl.textContent = map[id];
      }
    }
  }

  build() {
    const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
    this.contentEl.replaceChildren();
    this.contentEl.classList.add("kasturi-sidebar-root");

    /* ---------------- 1. Unified Compact Header (<= 36px) ---------------- */
    const menuBtn = h("button", {
      cls: "pdf-studio-icon-btn pdf-studio-menu-btn is-open",
      icon: ["menu", 15],
      label: "Toggle Kasturi Command Navigator",
      title: "Toggle Kasturi Command Navigator (☰)",
      onClick: () => this.toggleNavMenu()
    });
    menuBtn.setAttribute("aria-expanded", "true");

    const brandText = h("span", { cls: "pdf-studio-sb-brand-text", text: "Reading & Notes" });
    const brandWrap = h("div", { cls: "pdf-studio-sb-brand" }, [menuBtn, brandText]);

    const undoBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["undo", 14],
      label: "Undo annotation",
      title: "Undo last annotation",
      onClick: () => this.plugin.undo()
    });
    const redoBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["redo", 14],
      label: "Redo annotation",
      title: "Redo annotation",
      onClick: () => this.plugin.redo()
    });
    const resetBtn = h("button", {
      cls: "pdf-studio-icon-btn pdf-studio-reset-btn",
      label: "Reset Default Layout",
      title: "Restore default Kasturi sidebars & main dashboard",
      onClick: () => void this.plugin.resetWorkspaceLayout?.()
    }, [createResetArrowIcon()]);

    const searchBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["search", 14],
      label: "Search highlights & observations",
      title: "Search all highlights, observations & tags",
      onClick: () => new HighlightSearchModal(this.app, this.plugin).open()
    });
    const libBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["book", 14],
      label: "Open Library sidebar",
      title: "Open permanent Library shelf",
      onClick: () => void this.plugin.openLibrarySidebar()
    });

    const topbar = h("div", { cls: "pdf-studio-sb-topbar" }, [
      brandWrap,
      h("div", { cls: "pdf-studio-sb-tools" }, [undoBtn, redoBtn, resetBtn, searchBtn, libBtn])
    ]);

    /* ---------------- 2A. Markdown / Vault Mode: One-Stop ☰ Selector + Glimpse ---------------- */
    const navMenu = this.makeNavMenu();

    const showNavBarBtn = h("button", {
      cls: "pdf-studio-mini-btn",
      text: "Show Menu",
      onClick: () => {
        this.navOpen = true;
        this.syncNavUI();
      }
    });
    const navToggleHint = h("div", { cls: "pdf-studio-nav-collapsed-bar" }, [
      h("span", { cls: "pdf-studio-label", text: "Inspector Mode" }),
      showNavBarBtn
    ]);
    navToggleHint.hidden = true;

    const glimpseBody = h("div", { cls: "pdf-studio-glimpse-body" });
    const glimpseBox = h("section", { cls: "pdf-studio-glimpse" }, [glimpseBody]);
    glimpseBox.setAttribute("aria-live", "polite");

    const vaultPane = h("div", { cls: "pdf-studio-vault-pane" }, [
      navMenu,
      navToggleHint,
      glimpseBox
    ]);

    /* ---------------- 2B. PDF Reader Mode Controls ---------------- */
    const pdfNavDrawer = this.makePdfNavDrawer();

    const studioTab = h("button", {
      cls: "pdf-studio-tab is-active",
      text: "Annotate",
      data: { tab: "studio" },
      onClick: () => {
        this.tab = "studio";
        this.refresh();
      }
    });
    const notesTab = h("button", {
      cls: "pdf-studio-tab",
      text: "Notes (0)",
      data: { tab: "notes" },
      onClick: () => {
        this.tab = "notes";
        this.refresh();
      }
    });
    const tabs = h("div", { cls: "pdf-studio-tabs" }, [studioTab, notesTab]);

    const statusPage = h("span", { cls: "pdf-studio-doc-page", text: "Page 1" });
    const statusTime = h("span", { cls: "pdf-studio-doc-time", text: "0m" });
    const openNoteBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["note", 14],
      label: "Open Companion Note",
      title: "Open companion Markdown note",
      onClick: () => {
        const m = this.plugin.activeMount();
        if (m) void this.plugin.openCompanionNote(this.plugin.pathOf(m));
      }
    });
    const statusFill = h("div", { cls: "pdf-studio-lib-fill" });
    const statusTrack = h("div", { cls: "pdf-studio-doc-track" }, [statusFill]);

    const statusPills = h("div", { cls: "pdf-studio-status-pills" });
    const statusPillEls = new Map();
    for (const sId of LIBRARY_STATUSES) {
      const pill = h("button", {
        cls: "pdf-studio-status-pill",
        text: STATUS_LABEL_MAP[sId] || sId,
        data: { status: sId },
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.setLibraryStatus(this.plugin.pathOf(m), sId);
        }
      });
      statusPillEls.set(sId, pill);
      statusPills.appendChild(pill);
    }

    const docStrip = h("div", { cls: "pdf-studio-doc-strip pdf-studio-doc-card" }, [
      h("div", { cls: "pdf-studio-doc-top" }, [
        statusPage,
        h("div", { cls: "pdf-studio-doc-right" }, [statusTime, openNoteBtn])
      ]),
      statusTrack,
      statusPills
    ]);

    const modeGroup = h("div", { cls: "pdf-studio-modes" });
    for (const md of MODE_META) {
      const btn = h("button", {
        cls: "pdf-studio-mode",
        icon: [md.icon, 14],
        label: md.label,
        title: md.label,
        data: { mode: md.id },
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.onModeClick(m, md.id);
        }
      });
      modeGroup.appendChild(btn);
    }

    const inkDots = h("div", { cls: "pdf-studio-ink-dots" });
    for (const c of INK_BAR_SWATCHES) {
      const sw = h("button", {
        cls: "pdf-studio-swatch",
        label: c.name,
        title: c.name,
        data: { hex: c.hex },
        style: { background: c.hex },
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.onSwatchClick(m, c.hex);
          else this.plugin.setColor(c.hex);
        }
      });
      inkDots.appendChild(sw);
    }

    const customPickerInput = doc.createElement("input");
    customPickerInput.type = "color";
    customPickerInput.className = "pdf-studio-custom-color-input";
    customPickerInput.value = this.plugin.settings.color || "#f5e0dc";
    customPickerInput.setAttribute("aria-label", "Custom highlight color");
    customPickerInput.addEventListener("input", (e) => {
      this.plugin.setColor(e.target.value.toLowerCase());
    });
    const customPickerLabel = doc.createElement("label");
    customPickerLabel.className = "pdf-studio-color-custom";
    customPickerLabel.title = "Custom highlight color";
    customPickerLabel.append(createIconEl("plus", 12), customPickerInput);

    const recentRow = h("div", { cls: "pdf-studio-recent" });
    const opacityValue = h("span", { cls: "pdf-studio-value", text: "45%" });

    const opacitySlider = doc.createElement("input");
    opacitySlider.type = "range";
    opacitySlider.className = "pdf-studio-slider is-inline";
    opacitySlider.min = "0.20";
    opacitySlider.max = "0.75";
    opacitySlider.step = "0.05";
    opacitySlider.value = String(this.plugin.settings.opacity || 0.45);
    opacitySlider.setAttribute("aria-label", "Highlight opacity");
    opacitySlider.addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      opacityValue.textContent = `${Math.round(v * 100)}%`;
      this.plugin.setOpacity(v);
    });

    const inkBar = h("div", { cls: "pdf-studio-ink-bar" }, [
      inkDots,
      customPickerLabel,
      opacitySlider,
      opacityValue
    ]);

    const paperSeg = h("div", { cls: "pdf-studio-segment" });
    for (const p of [
      { id: "default", label: "Default" },
      { id: "sepia", label: "Sepia" },
      { id: "dark", label: "Dark" }
    ]) {
      paperSeg.appendChild(
        h("button", {
          cls: "pdf-studio-seg-btn",
          text: p.label,
          data: { paper: p.id },
          onClick: () => this.plugin.setPaper(p.id)
        })
      );
    }

    const zoomSeg = h("div", { cls: "pdf-studio-segment" });
    for (const z of [
      { v: "0.85", label: "85%" },
      { v: "1.0", label: "100%" },
      { v: "1.25", label: "125%" },
      { v: "page-fit", label: "Fit" }
    ]) {
      zoomSeg.appendChild(
        h("button", {
          cls: "pdf-studio-seg-btn",
          text: z.label,
          data: { zoom: z.v },
          onClick: () => {
            const m = this.plugin.activeMount();
            if (m?.viewer) {
              m.viewer.currentScaleValue = z.v;
            }
          }
        })
      );
    }

    const hlSelBtn = h("button", {
      cls: "pdf-studio-btn pdf-studio-btn-primary",
      icon: ["highlighter", 14],
      text: "Highlight",
      onClick: () => {
        const m = this.plugin.activeMount();
        if (m) this.plugin.applyAction(m, "highlight");
      }
    });
    const obsSelBtn = h("button", {
      cls: "pdf-studio-btn",
      icon: ["note", 14],
      text: "+ Obs",
      onClick: () => {
        const m = this.plugin.activeMount();
        if (m) this.plugin.openSelectionPopoverForCurrent(m, { expanded: true, focusNote: true });
      }
    });
    const quoteSelBtn = h("button", {
      cls: "pdf-studio-btn",
      icon: ["quote", 14],
      text: "Quote",
      onClick: () => {
        const m = this.plugin.activeMount();
        if (m) this.plugin.copySelection(m, "quote");
      }
    });
    const calloutSelBtn = h("button", {
      cls: "pdf-studio-btn",
      icon: ["callout", 14],
      text: "Callout",
      onClick: () => {
        const m = this.plugin.activeMount();
        if (m) this.plugin.copySelection(m, "callout");
      }
    });
    const clearPageBtn = h("button", {
      cls: "pdf-studio-btn pdf-studio-btn-danger",
      icon: ["eraser", 14],
      text: "Clear Page",
      onClick: () => {
        const m = this.plugin.activeMount();
        if (m) this.plugin.clearCurrentPage(m);
      }
    });

    const studioPane = h("div", { cls: "pdf-studio-pane is-active", data: { pane: "studio" } }, [
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label", text: "MODE" }),
        modeGroup
      ]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label-row" }, [
          h("span", { cls: "pdf-studio-label", text: "HIGHLIGHT INK" }),
          recentRow
        ]),
        inkBar
      ]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label", text: "PAPER & ZOOM" }),
        paperSeg,
        zoomSeg
      ]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label", text: "SELECTION ACTIONS" }),
        h("div", { cls: "pdf-studio-actions" }, [hlSelBtn, obsSelBtn, quoteSelBtn, calloutSelBtn]),
        clearPageBtn
      ])
    ]);

    const searchInput = doc.createElement("input");
    searchInput.type = "search";
    searchInput.className = "pdf-studio-notes-search";
    searchInput.placeholder = "Filter notes, quotes, #tags...";
    searchInput.addEventListener("input", () => {
      this.query = searchInput.value;
      this.renderNotes();
    });

    const notesList = h("div", { cls: "pdf-studio-notes" });
    const deliverablesBar = h("div", { cls: "pdf-studio-deliverables-bar" }, [
      h("button", {
        cls: "pdf-studio-btn",
        text: "Matrix",
        title: "Export Literature Synthesis Matrix (.md)",
        onClick: () => void this.plugin.exportSynthesisMatrix?.()
      }),
      h("button", {
        cls: "pdf-studio-btn",
        text: "Cards",
        title: "Export Study Flashcards Pack (.md)",
        onClick: () => void this.plugin.exportStudyFlashcards?.()
      }),
      h("button", {
        cls: "pdf-studio-btn",
        text: "Bib",
        title: "Export Annotated Bibliography (.md)",
        onClick: () => void this.plugin.exportAnnotatedBibliography?.()
      })
    ]);
    const notesPane = h("div", { cls: "pdf-studio-pane", data: { pane: "notes" } }, [
      searchInput,
      notesList,
      deliverablesBar
    ]);

    const pdfPane = h("div", { cls: "pdf-studio-pdf-pane" }, [
      tabs,
      docStrip,
      studioPane,
      notesPane
    ]);

    this.ui = {
      menuBtn,
      brandText,
      undoBtn,
      redoBtn,
      resetBtn,
      vaultPane,
      navMenu,
      navToggleHint,
      glimpseBody,
      pdfNavDrawer,
      pdfPane,
      studioTab,
      notesTab,
      statusPage,
      statusTime,
      statusFill,
      statusPillEls,
      studioPane,
      notesPane,
      modeGroup,
      inkDots,
      customPickerInput,
      recentRow,
      opacitySlider,
      opacityValue,
      paperSeg,
      notesList
    };

    this.contentEl.append(topbar, pdfNavDrawer, vaultPane, pdfPane);
  }

  renderGlimpse() {
    if (!this.ui.glimpseBody) return;
    this.renderGlimpseInto(this.ui.glimpseBody, this.glimpseId);
  }

  renderGlimpseInto(container, id) {
    if (!container) return;
    container.replaceChildren();

    if (id === "reading") {
      this.renderReadingGlimpse(container);
      return;
    }
    if (id === "appearance") {
      this.renderAppearanceGlimpse(container);
      return;
    }

    const telemetry = this.plugin.getQuickTelemetry?.() || {
      notesCount: 0,
      pdfCount: 0,
      tasksDone: 0,
      tasksOpen: 0,
      taskPct: 0,
      activeLib: 0,
      totalMarks: 0,
      mlCount: 0,
      engCount: 0,
      careerCount: 0,
      kasturiCount: 0
    };

    const headTitleMap = {
      home: "Workspace Home",
      library: "Personal Library & Research",
      kanban: "Kanban Sprint Board",
      kasturi: "Kasturi OS Project",
      systems: "ML Systems Hub",
      career: "Engineering & Career"
    };
    const subMap = {
      home: `${telemetry.notesCount} notes · ${telemetry.tasksDone} done · ${telemetry.tasksOpen} open`,
      library: `${telemetry.activeLib} reading · ${telemetry.pdfCount} PDFs · ${telemetry.totalMarks} marks`,
      kanban: `${telemetry.taskPct}% sprint completion across boards`,
      kasturi: `v1.1.1 · Unified Theme, PDF Studio & OS`,
      systems: `${telemetry.mlCount} ML Systems specs, chapters & guides`,
      career: `${telemetry.careerCount} Career + ${telemetry.engCount} Engineering docs`
    };
    const ctaMap = {
      home: "Open Home Dashboard",
      library: "Open Library Dashboard",
      kanban: "Open Kanban Board",
      kasturi: "Open Kasturi Hub",
      systems: "Open ML Systems",
      career: "Open Career Hub"
    };
    const targetMap = Object.fromEntries(NAV_ITEMS.filter((x) => x.target).map((x) => [x.id, x.target]));

    container.append(
      h("div", { cls: "pdf-studio-glimpse-head" }, [
        h("div", { cls: "pdf-studio-glimpse-kicker", text: `GLIMPSE // ${id.toUpperCase()}` }),
        h("div", { cls: "pdf-studio-glimpse-title", text: headTitleMap[id] || "Kasturi" }),
        h("div", { cls: "pdf-studio-glimpse-sub", text: subMap[id] || "" })
      ])
    );

    if (id === "home") {
      container.append(
        h("div", { cls: "pdf-studio-glimpse-stats" }, [
          h("div", { cls: "pdf-studio-glimpse-stat" }, [
            h("span", { cls: "pdf-studio-glimpse-val", text: String(telemetry.notesCount) }),
            h("span", { cls: "pdf-studio-glimpse-lbl", text: "Notes" })
          ]),
          h("div", { cls: "pdf-studio-glimpse-stat" }, [
            h("span", { cls: "pdf-studio-glimpse-val", text: `${telemetry.taskPct}%` }),
            h("span", { cls: "pdf-studio-glimpse-lbl", text: "Tasks" })
          ]),
          h("div", { cls: "pdf-studio-glimpse-stat" }, [
            h("span", { cls: "pdf-studio-glimpse-val", text: String(telemetry.totalMarks) }),
            h("span", { cls: "pdf-studio-glimpse-lbl", text: "Marks" })
          ])
        ]),
        h("div", { cls: "pdf-studio-vault-actions" }, [
          h("button", {
            cls: "pdf-studio-mini-btn",
            text: "Library",
            onClick: () => this.openLink("Library Dashboard.md")
          }),
          h("button", {
            cls: "pdf-studio-mini-btn",
            text: "Kanban",
            onClick: () => this.openLink("Kanban Dashboard.md")
          })
        ])
      );
    } else if (id === "library") {
      const items = (this.plugin.getLibrarySummary?.() || []).slice(0, 3);
      if (!items.length) {
        container.append(h("div", { cls: "pdf-studio-vault-empty", text: "Open any PDF or click Scan PDFs to track reading." }));
      } else {
        const list = h("div", { cls: "pdf-studio-vault-list" });
        for (const it of items) {
          const pct = it.percentComplete || 0;
          list.appendChild(
            h("button", {
              cls: "pdf-studio-vault-read-item pdf-studio-glimpse-row-btn",
              onClick: () => void this.plugin.openPdfAtPage(it.path, it.currentPage || 1)
            }, [
              h("div", { cls: "pdf-studio-vault-read-top" }, [
                h("span", { cls: "pdf-studio-vault-read-name", text: it.title || basenameOf(it.path) }),
                h("span", { cls: "pdf-studio-vault-page", text: `p.${it.currentPage || 1}${pct ? ` · ${pct}%` : ""}` })
              ]),
              h("div", { cls: "pdf-studio-lib-track" }, [
                h("div", { cls: "pdf-studio-lib-fill", style: { width: `${Math.max(4, pct)}%` } })
              ])
            ])
          );
        }
        container.append(list);
      }
    } else {
      const presets = id === "kasturi"
        ? [
          { title: "Kasturi Command Index", path: "Projects/Kasturi/00_INDEX.md" },
          { title: "Kasturi Sprint Kanban", path: "Projects/Kasturi/Kasturi Kanban.md" },
          { title: "Release & Feature Log", path: "Projects/Kasturi/Release & Feature Log.md" }
        ]
        : id === "career"
          ? [
            { title: "Career & Prep Dashboard", path: "Career Dashboard.md" },
            { title: "Engineering Dashboard", path: "Engineering Dashboard.md" }
          ]
          : null;

      const list = h("div", { cls: "pdf-studio-glimpse-list" });
      if (presets) {
        for (const link of presets) {
          list.appendChild(
            h("button", {
              cls: "pdf-studio-glimpse-file-btn",
              onClick: () => this.openLink(link.path)
            }, [
              h("span", { cls: "pdf-studio-glimpse-file-name", text: link.title }),
              h("span", { cls: "pdf-studio-glimpse-file-tag", text: "->" })
            ])
          );
        }
      } else {
        const folder = id === "kanban" ? "Projects/" : "ML Systems/";
        const files = this.listFilesInFolder(folder, 4);
        if (files.length) {
          for (const f of files) {
            list.appendChild(
              h("button", {
                cls: "pdf-studio-glimpse-file-btn",
                onClick: () => this.openLink(f.path)
              }, [
                h("span", { cls: "pdf-studio-glimpse-file-name", text: f.basename || basenameOf(f.path) }),
                h("span", { cls: "pdf-studio-glimpse-file-tag", text: "->" })
              ])
            );
          }
        } else {
          list.appendChild(h("div", { cls: "pdf-studio-vault-empty", text: `Click below to open ${headTitleMap[id]}.` }));
        }
      }
      container.append(list);
    }

    container.append(
      h("button", {
        cls: "pdf-studio-btn pdf-studio-btn-primary pdf-studio-glimpse-cta",
        text: ctaMap[id] || "Open",
        onClick: () => this.openLink(targetMap[id])
      })
    );
  }

  renderReadingGlimpse(container) {
    const noteCtx = this.plugin.activeMarkdownContext?.();

    const copyLinkBtn = h("button", {
      cls: "pdf-studio-mini-btn",
      icon: ["link", 12],
      text: "Copy Wikilink",
      onClick: () => {
        if (!noteCtx) return;
        const target = noteCtx.file?.basename || noteCtx.title;
        void this.plugin.copyText(`[[${target}]]`);
        new Notice(`Copied [[${target}]]`);
      }
    });
    const openLibBtn = h("button", {
      cls: "pdf-studio-mini-btn",
      icon: ["book", 12],
      text: "Open Library",
      onClick: () => {
        if (typeof this.app?.workspace?.openLinkText === "function") {
          this.app.workspace.openLinkText("Library Dashboard.md", "", false);
        } else {
          void this.plugin.openLibrarySidebar();
        }
      }
    });

    const noteCard = h("div", { cls: "pdf-studio-vault-card" }, [
      h("div", { cls: "pdf-studio-label-row" }, [
        h("span", { cls: "pdf-studio-label", text: "ACTIVE NOTE" }),
        h("span", { cls: "pdf-studio-vault-chip", text: "Vault Mode" })
      ]),
      h("div", {
        cls: "pdf-studio-vault-title",
        text: noteCtx ? noteCtx.title : "Obsidian Workspace"
      }),
      h("div", {
        cls: "pdf-studio-vault-sub",
        text: noteCtx
          ? `${noteCtx.folder === "/" ? "Vault Root" : noteCtx.folder}${noteCtx.wordCount != null ? ` · ${noteCtx.wordCount} words` : ""}`
          : "Open any note or PDF to inspect"
      }),
      h("div", { cls: "pdf-studio-vault-actions" }, [copyLinkBtn, openLibBtn])
    ]);

    const scanBtn = h("button", {
      cls: "pdf-studio-mini-btn",
      text: "Scan PDFs",
      onClick: async () => {
        const added = await this.plugin.scanVaultPdfs();
        new Notice(added > 0 ? `Indexed ${added} new PDF(s)` : "Library up to date");
        this.refresh();
      }
    });

    const continueSection = h("div", { cls: "pdf-studio-vault-section" }, [
      h("div", { cls: "pdf-studio-label-row" }, [
        h("span", { cls: "pdf-studio-label", text: "CONTINUE READING" }),
        scanBtn
      ])
    ]);

    const libItems = (this.plugin.getLibrarySummary?.() || []).slice(0, 3);
    if (!libItems.length) {
      continueSection.appendChild(
        h("div", { cls: "pdf-studio-vault-empty", text: "Open any PDF or click Scan PDFs to track reading." })
      );
    } else {
      const list = h("div", { cls: "pdf-studio-vault-list" });
      for (const it of libItems) {
        const pct = it.percentComplete || 0;
        const row = h("div", {
          cls: "pdf-studio-vault-read-item",
          onClick: () => void this.plugin.openPdfAtPage(it.path, it.currentPage || 1)
        }, [
          h("div", { cls: "pdf-studio-vault-read-top" }, [
            h("span", { cls: "pdf-studio-vault-read-name", text: it.title || basenameOf(it.path) }),
            h("span", { cls: "pdf-studio-vault-page", text: `p.${it.currentPage || 1}${it.totalPages ? `/${it.totalPages}` : ""}${pct ? ` · ${pct}%` : ""}` })
          ]),
          h("div", { cls: "pdf-studio-lib-track" }, [
            h("div", { cls: "pdf-studio-lib-fill", style: { width: `${Math.max(4, pct)}%` } })
          ])
        ]);
        row.setAttribute("role", "button");
        row.tabIndex = 0;
        list.appendChild(row);
      }
      continueSection.appendChild(list);
    }

    const recentSection = h("div", { cls: "pdf-studio-vault-section" }, [
      h("div", { cls: "pdf-studio-label-row" }, [
        h("span", { cls: "pdf-studio-label", text: "RECENT HIGHLIGHTS" }),
        h("span", { cls: "pdf-studio-vault-meta", text: "Click to insert" })
      ])
    ]);

    const recent = this.plugin.getRecentHighlights?.(4) || [];
    if (!recent.length) {
      recentSection.appendChild(
        h("div", { cls: "pdf-studio-vault-empty", text: "Highlight passages inside any PDF to quote them here." })
      );
    } else {
      const list = h("div", { cls: "pdf-studio-vault-list" });
      for (const rec of recent) {
        const snippet = (rec.selectedText || rec.note || "PDF annotation").slice(0, 96);
        const card = h("button", {
          cls: "pdf-studio-quote-card",
          title: "Click to insert blockquote into active note",
          style: { "border-left": `3px solid ${rec.color || "#f5e0dc"}` },
          onClick: () => void this.plugin.insertQuoteIntoActiveNote(rec)
        }, [
          h("div", { cls: "pdf-studio-quote-foot" }, [
            h("span", { cls: "pdf-studio-vault-page", text: `${rec.pdfTitle || basenameOf(rec.pdfPath)} · p.${rec.page}` }),
            h("span", { cls: "pdf-studio-vault-meta", text: observationMeta(rec.observationType).label })
          ]),
          h("div", { cls: "pdf-studio-note-quote", text: snippet }),
          rec.note ? h("div", { cls: "pdf-studio-note-body", text: rec.note.slice(0, 72) }) : null
        ]);
        list.appendChild(card);
      }
      recentSection.appendChild(list);
    }

    container.append(noteCard, continueSection, recentSection);
  }

  renderAppearanceGlimpse(container) {
    const state = this.plugin.getThemeState?.() || { flavor: "dusk", paper: "none", petalsOff: false };

    const flavorGrid = h("div", { cls: "pdf-studio-appearance-grid" });
    for (const fl of FLAVOR_OPTIONS) {
      const btn = h("button", {
        cls: `pdf-studio-flavor-btn${state.flavor === fl.id ? " is-active" : ""}`,
        data: { flavor: fl.id },
        onClick: () => {
          this.plugin.applyThemeFlavor?.(fl.id);
          this.refresh();
        }
      }, [
        h("span", { cls: "pdf-studio-flavor-dot", style: { background: fl.swatch, "border-color": fl.accent } }),
        h("span", { text: fl.label })
      ]);
      flavorGrid.appendChild(btn);
    }

    const paperGrid = h("div", { cls: "pdf-studio-segment" });
    for (const pp of PAPER_OPTIONS) {
      paperGrid.appendChild(
        h("button", {
          cls: `pdf-studio-seg-btn${state.paper === pp.id ? " is-active" : ""}`,
          text: pp.label,
          data: { paperBg: pp.id },
          onClick: () => {
            this.plugin.applyPaperMode?.(pp.id);
            this.refresh();
          }
        })
      );
    }

    const petalsBtn = h("button", {
      cls: `pdf-studio-btn${!state.petalsOff ? " pdf-studio-btn-primary" : ""}`,
      text: state.petalsOff ? "Petals: Off" : "Petals: Active",
      onClick: () => {
        this.plugin.togglePetals?.();
        this.refresh();
      }
    });
    const resetBtn = h("button", {
      cls: "pdf-studio-btn",
      text: "Reset Layout",
      onClick: () => void this.plugin.resetWorkspaceLayout?.()
    });
    const shareBtn = h("button", {
      cls: "pdf-studio-btn",
      icon: ["share", 13],
      text: "Open Share Studio",
      onClick: () => void this.plugin.openShareModal?.("dual")
    });

    container.append(
      h("div", { cls: "pdf-studio-glimpse-head" }, [
        h("div", { cls: "pdf-studio-glimpse-kicker", text: "GLIMPSE // APPEARANCE" }),
        h("div", { cls: "pdf-studio-glimpse-title", text: "Kasturi Theme & Layout" }),
        h("div", { cls: "pdf-studio-glimpse-sub", text: `Flavor: ${state.flavor} · Paper: ${state.paper}` })
      ]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label", text: "THEME FLAVOR" }),
        flavorGrid
      ]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label", text: "NOTEBOOK SURFACE" }),
        paperGrid
      ]),
      h("div", { cls: "pdf-studio-section" }, [
        h("div", { cls: "pdf-studio-label", text: "WORKSPACE ACTIONS" }),
        h("div", { cls: "pdf-studio-actions" }, [petalsBtn, resetBtn]),
        shareBtn
      ])
    );
  }

  updateProgressOnly(targetPath) {
    if (!this.ui.pdfPane || this.ui.pdfPane.hidden) return;
    const mount = this.plugin.activeMount();
    if (!mount) return;
    const path = this.plugin.pathOf(mount);
    if (targetPath && path !== targetPath) return;
    const entry = this.plugin.ensureLibraryEntry(path, (mount.viewer && mount.viewer.pagesCount) || 0);
    const activePage = mount.viewer?.currentPageNumber || entry?.currentPage || 1;
    const totalPages = entry?.totalPages || mount.viewer?.pagesCount || 0;
    const pct = entry?.status === "completed" ? 100 : totalPages > 0 ? Math.min(100, Math.round((activePage / totalPages) * 100)) : 0;
    if (this.ui.statusPage) {
      this.ui.statusPage.textContent = totalPages > 0 ? `Page ${activePage} / ${totalPages} · ${pct}%` : `Page ${activePage}`;
    }
    if (this.ui.statusTime) {
      this.ui.statusTime.textContent = `${Math.round(entry?.readingTimeMinutes || 0)}m`;
    }
    if (this.ui.statusFill) {
      this.ui.statusFill.style.width = `${Math.max(4, pct)}%`;
    }
  }

  refresh() {
    if (!this.ui.pdfPane) return;
    const mount = this.plugin.activeMount();
    const isPdf = Boolean(mount);
    const mountKey = mount ? this.plugin.pathOf(mount) : null;
    if (mountKey !== this.activeMountKey) {
      this.activeMountKey = mountKey;
      this.navOpen = !isPdf;
    }

    this.ui.brandText.textContent = isPdf ? "Kasturi Studio" : "Reading & Notes";
    this.ui.undoBtn.hidden = !isPdf;
    this.ui.redoBtn.hidden = !isPdf;
    this.ui.vaultPane.hidden = isPdf;
    this.ui.pdfPane.hidden = !isPdf;

    if (!isPdf) {
      if (this.navOpen) {
        const telemetry = this.plugin.getQuickTelemetry?.();
        if (telemetry) this.updateNavTags(telemetry);
      }
      this.syncNavUI();
      this.renderGlimpse();
      return;
    }

    this.syncNavUI();

    const isNoted = (a) => Boolean(a.note && a.note.trim()) || (Array.isArray(a.tags) && a.tags.length > 0) || (a.observationType && a.observationType !== "note");
    const path = this.plugin.pathOf(mount);
    const entry = this.plugin.ensureLibraryEntry(path, (mount.viewer && mount.viewer.pagesCount) || 0);
    const all = this.plugin.list(path);
    const notedCount = all.filter(isNoted).length;
    const activePage = mount.viewer?.currentPageNumber || entry?.currentPage || 1;
    const totalPages = entry?.totalPages || mount.viewer?.pagesCount || 0;
    const pct = entry?.status === "completed" ? 100 : totalPages > 0 ? Math.min(100, Math.round((activePage / totalPages) * 100)) : 0;

    this.ui.notesTab.textContent = `Notes (${notedCount})`;
    this.ui.studioTab.classList.toggle("is-active", this.tab === "studio");
    this.ui.notesTab.classList.toggle("is-active", this.tab === "notes");
    this.ui.studioPane.classList.toggle("is-active", this.tab === "studio");
    this.ui.notesPane.classList.toggle("is-active", this.tab === "notes");

    this.ui.statusPage.textContent = totalPages > 0 ? `Page ${activePage} / ${totalPages} · ${pct}%` : `Page ${activePage}`;
    this.ui.statusTime.textContent = `${Math.round(entry?.readingTimeMinutes || 0)}m`;
    this.ui.statusFill.style.width = `${Math.max(4, pct)}%`;

    for (const [stId, pillEl] of this.ui.statusPillEls.entries()) {
      pillEl.classList.toggle("is-active", entry?.status === stId);
    }

    for (const btn of this.ui.modeGroup.querySelectorAll(".pdf-studio-mode")) {
      btn.classList.toggle("is-active", btn.dataset.mode === this.plugin.toolMode);
    }
    for (const sw of this.ui.inkDots.querySelectorAll(".pdf-studio-swatch")) {
      sw.classList.toggle("is-active", sw.dataset.hex === this.plugin.settings.color);
    }
    if (this.ui.customPickerInput) {
      this.ui.customPickerInput.value = /^#[0-9a-fA-F]{6}$/.test(this.plugin.settings.color || "")
        ? this.plugin.settings.color
        : "#f5e0dc";
    }

    this.ui.recentRow.replaceChildren();
    for (const hex of (this.plugin.settings.recentColors || []).slice(0, 3)) {
      const dot = h("button", {
        cls: `pdf-studio-recent-dot${hex === this.plugin.settings.color ? " is-active" : ""}`,
        label: `Recent ${colorName(hex)}`,
        title: `Recent: ${colorName(hex)}`,
        style: { background: hex },
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.onSwatchClick(m, hex);
          else this.plugin.setColor(hex);
        }
      });
      this.ui.recentRow.appendChild(dot);
    }

    const op = this.plugin.settings.opacity || 0.45;
    this.ui.opacitySlider.value = String(op);
    this.ui.opacityValue.textContent = `${Math.round(op * 100)}%`;

    for (const pb of this.ui.paperSeg.querySelectorAll(".pdf-studio-seg-btn")) {
      pb.classList.toggle("is-active", pb.dataset.paper === this.plugin.settings.paperMode);
    }

    if (this.tab === "notes") {
      this.renderNotes();
    }
  }

  renderNotes() {
    if (!this.ui.notesList) return;
    this.ui.notesList.replaceChildren();

    const mount = this.plugin.activeMount();
    const path = mount ? this.plugin.pathOf(mount) : null;
    if (!path) return;

    const isNoted = (a) => Boolean(a.note && a.note.trim()) || (Array.isArray(a.tags) && a.tags.length > 0) || (a.observationType && a.observationType !== "note");
    const q = this.query.trim().toLowerCase();
    const allSorted = this.plugin.sortedAnnotations(path);
    const baseList = q || this.showAllMarks ? allSorted : allSorted.filter(isNoted);
    const plainCount = allSorted.length - allSorted.filter(isNoted).length;
    const list = baseList.filter((a) => {
      if (!q) return true;
      return (a.selectedText || "").toLowerCase().includes(q)
        || (a.note || "").toLowerCase().includes(q)
        || (a.observationType || "").toLowerCase().includes(q)
        || (a.tags || []).some((t) => `#${t}`.toLowerCase().includes(q));
    });

    if (!list.length) {
      this.ui.notesList.appendChild(
        h("div", {
          cls: "pdf-studio-empty",
          text: q ? "No matching annotations." : (plainCount > 0 ? `${plainCount} plain highlight(s) captured.` : "Select PDF text or add an observation.")
        })
      );
      if (!q && !this.showAllMarks && plainCount > 0) {
        this.ui.notesList.appendChild(
          h("button", {
            cls: "pdf-studio-mini-btn",
            text: `Show plain highlights (${plainCount})`,
            onClick: () => {
              this.showAllMarks = true;
              this.renderNotes();
            }
          })
        );
      }
      return;
    }

    for (const a of list) {
      const obs = observationMeta(a.observationType);
      const editBtn = h("button", {
        cls: "pdf-studio-icon-btn pdf-studio-row-reveal",
        icon: ["pencil", 12],
        label: "Edit annotation",
        title: "Edit",
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.openNoteEditor(m, a.id);
        }
      });
      const delBtn = h("button", {
        cls: "pdf-studio-icon-btn pdf-studio-row-reveal",
        icon: ["trash", 12],
        label: "Delete annotation",
        title: "Delete",
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.removeAnnotations(m, [a.id]);
        }
      });

      const card = h("div", {
        cls: "pdf-studio-note-card",
        style: { "--pdf-studio-note-accent": a.color || "#f5e0dc" },
        onClick: () => {
          const m = this.plugin.activeMount();
          if (m) this.plugin.jumpTo(m, a.id);
        }
      }, [
        h("div", { cls: "pdf-studio-note-card-head" }, [
          h("span", { cls: "pdf-studio-note-page", text: `p. ${a.page}` }),
          h("div", { cls: "pdf-studio-row-right" }, [
            h("span", { cls: "pdf-studio-card-obs", text: obs.label }),
            editBtn,
            delBtn
          ])
        ]),
        a.selectedText ? h("div", { cls: "pdf-studio-note-quote", text: a.selectedText.slice(0, 120) }) : null,
        a.note ? h("div", { cls: "pdf-studio-note-body", text: a.note }) : null,
        (a.tags || []).length > 0
          ? h("div", { cls: "pdf-studio-card-tags" }, (a.tags || []).map((t) => h("span", { cls: "pdf-studio-tag-pill", text: `#${t}` })))
          : null
      ]);
      this.ui.notesList.appendChild(card);
    }
  }
}

export class KasturiLibrarySidebarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.query = "";
    this.statusFilter = "all";
    this.ui = {};
  }

  getViewType() {
    return VIEW_TYPE_KASTURI_LIBRARY;
  }

  getDisplayText() {
    return "Kasturi Library";
  }

  getIcon() {
    return "book-open";
  }

  async onOpen() {
    this.build();
    this.refresh();
  }

  async onClose() {
    this.ui = {};
  }

  build() {
    const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
    this.contentEl.replaceChildren();
    this.contentEl.classList.add("kasturi-sidebar-root");

    const resetBtn = h("button", {
      cls: "pdf-studio-icon-btn pdf-studio-reset-btn",
      label: "Reset Default Layout",
      title: "Restore default Kasturi layout",
      onClick: () => void this.plugin.resetWorkspaceLayout?.()
    }, [createResetArrowIcon()]);

    const scanBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["book", 14],
      label: "Scan vault PDFs",
      title: "Scan vault for PDFs",
      onClick: async () => {
        const added = await this.plugin.scanVaultPdfs();
        new Notice(added > 0 ? `Indexed ${added} new PDF(s)` : "Library up to date");
        this.refresh();
      }
    });

    const dashBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["layoutDashboard", 14],
      label: "Open Library Dashboard",
      title: "Open Library Dashboard",
      onClick: () => {
        if (typeof this.app?.workspace?.openLinkText === "function") {
          this.app.workspace.openLinkText("Library Dashboard.md", "", false);
        }
      }
    });

    const topbar = h("div", { cls: "pdf-studio-sb-topbar" }, [
      h("div", { cls: "pdf-studio-sb-brand" }, [h("span", { cls: "pdf-studio-sb-brand-text", text: "Kasturi Library" })]),
      h("div", { cls: "pdf-studio-sb-tools" }, [resetBtn, scanBtn, dashBtn])
    ]);

    const kpis = h("div", { cls: "pdf-studio-sb-kpis" });
    const search = doc.createElement("input");
    search.type = "search";
    search.className = "pdf-studio-notes-search";
    search.placeholder = "Filter books, papers, notes...";
    search.addEventListener("input", () => {
      this.query = search.value;
      this.renderList();
    });

    const filterPills = h("div", { cls: "pdf-studio-status-pills is-lib-filter" });
    const filterMap = new Map();
    for (const f of ["all", ...LIBRARY_STATUSES]) {
      const btn = h("button", {
        cls: `pdf-studio-status-pill${f === "all" ? " is-active" : ""}`,
        text: f === "all" ? "All" : (STATUS_LABEL_MAP[f] || f),
        onClick: () => {
          this.statusFilter = f;
          for (const [k, el] of filterMap.entries()) el.classList.toggle("is-active", k === f);
          this.renderList();
        }
      });
      filterMap.set(f, btn);
      filterPills.appendChild(btn);
    }

    const list = h("div", { cls: "pdf-studio-sb-lib-list" });
    const matrixBtn = h("button", {
      cls: "pdf-studio-btn pdf-studio-btn-primary",
      text: "Synthesis Matrix",
      onClick: () => void this.plugin.exportSynthesisMatrix()
    });
    const deckBtn = h("button", {
      cls: "pdf-studio-btn",
      text: "Flashcard Pack",
      onClick: () => void this.plugin.exportStudyFlashcards()
    });
    const footer = h("div", { cls: "pdf-studio-sb-footer" }, [matrixBtn, deckBtn]);

    this.ui = { kpis, list };
    this.contentEl.append(topbar, kpis, search, filterPills, list, footer);
  }

  updateProgressOnly(targetPath) {
    if (!this.ui.pdfPane || this.ui.pdfPane.hidden) return;
    const mount = this.plugin.activeMount();
    if (!mount) return;
    const path = this.plugin.pathOf(mount);
    if (targetPath && path !== targetPath) return;
    const entry = this.plugin.ensureLibraryEntry(path, (mount.viewer && mount.viewer.pagesCount) || 0);
    const activePage = mount.viewer?.currentPageNumber || entry?.currentPage || 1;
    const totalPages = entry?.totalPages || mount.viewer?.pagesCount || 0;
    const pct = entry?.status === "completed" ? 100 : totalPages > 0 ? Math.min(100, Math.round((activePage / totalPages) * 100)) : 0;
    if (this.ui.statusPage) {
      this.ui.statusPage.textContent = totalPages > 0 ? `Page ${activePage} / ${totalPages} · ${pct}%` : `Page ${activePage}`;
    }
    if (this.ui.statusTime) {
      this.ui.statusTime.textContent = `${Math.round(entry?.readingTimeMinutes || 0)}m`;
    }
    if (this.ui.statusFill) {
      this.ui.statusFill.style.width = `${Math.max(4, pct)}%`;
    }
  }

  refresh() {
    if (!this.ui.kpis) return;
    const entries = this.plugin.getLibrarySummary?.() || [];
    const readingCount = entries.filter((e) => e.status === "reading").length;
    const completedCount = entries.filter((e) => e.status === "completed").length;
    const totalMarks = entries.reduce((sum, e) => sum + (e.annotationsCount || 0), 0);

    this.ui.kpis.replaceChildren(
      h("div", { cls: "pdf-studio-sb-kpi" }, [
        h("div", { cls: "pdf-studio-label", text: "Books" }),
        h("div", { cls: "pdf-studio-value", text: String(entries.length) })
      ]),
      h("div", { cls: "pdf-studio-sb-kpi" }, [
        h("div", { cls: "pdf-studio-label", text: "Active" }),
        h("div", { cls: "pdf-studio-value", text: String(readingCount) })
      ]),
      h("div", { cls: "pdf-studio-sb-kpi" }, [
        h("div", { cls: "pdf-studio-label", text: "Done" }),
        h("div", { cls: "pdf-studio-value", text: String(completedCount) })
      ]),
      h("div", { cls: "pdf-studio-sb-kpi" }, [
        h("div", { cls: "pdf-studio-label", text: "Marks" }),
        h("div", { cls: "pdf-studio-value", text: String(totalMarks) })
      ])
    );
    this.renderList();
  }

  renderList() {
    if (!this.ui.list) return;
    this.ui.list.replaceChildren();
    const q = this.query.trim().toLowerCase();
    const entries = (this.plugin.getLibrarySummary?.() || [])
      .filter((e) => this.statusFilter === "all" || e.status === this.statusFilter)
      .filter((e) => !q || (e.title || "").toLowerCase().includes(q) || (e.path || "").toLowerCase().includes(q));

    if (!entries.length) {
      this.ui.list.appendChild(
        h("div", { cls: "pdf-studio-empty", text: "No PDFs indexed yet. Click Scan vault PDFs above." })
      );
      return;
    }

    for (const item of entries) {
      const pct = item.percentComplete || 0;
      const openPdf = h("button", {
        cls: "pdf-studio-mini-btn",
        text: `Resume p.${item.currentPage || 1}`,
        onClick: () => void this.plugin.openPdfAtPage(item.path, item.currentPage || 1)
      });
      const openNote = h("button", {
        cls: "pdf-studio-mini-btn",
        text: "Note",
        onClick: () => void this.plugin.openCompanionNote(item.path)
      });

      this.ui.list.appendChild(
        h("div", { cls: "pdf-studio-sb-lib-item" }, [
          h("div", { cls: "pdf-studio-sb-lib-top" }, [
            h("span", { cls: "pdf-studio-sb-lib-title", text: item.title || basenameOf(item.path) }),
            h("span", { cls: "pdf-studio-vault-chip", text: STATUS_LABEL_MAP[item.status] || item.status })
          ]),
          h("div", { cls: "pdf-studio-sb-lib-foot" }, [
            h("span", { cls: "pdf-studio-vault-meta", text: `p.${item.currentPage || 1}${item.totalPages ? `/${item.totalPages}` : ""} · ${item.annotationsCount || 0} marks` }),
            h("span", { cls: "pdf-studio-vault-page", text: `${pct}%` })
          ]),
          h("div", { cls: "pdf-studio-lib-track" }, [
            h("div", { cls: "pdf-studio-lib-fill", style: { width: `${Math.max(4, pct)}%` } })
          ]),
          h("div", { cls: "pdf-studio-vault-actions" }, [openPdf, openNote])
        ])
      );
    }
  }
}
