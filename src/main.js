"use strict";
/*
 * Kasturi Workbench — Unified Plugin Entrypoint (MIT License)
 * Made by Hardik Sankhla (https://github.com/Hardik-Sankhla)
 *
 * Clean-room modular architecture: native Right Sidebar dock, ultra-compact two-tier floating popover,
 * zero-reload PDF overlays, offline reading tracker, two-way fenced Markdown sync,
 * 1-click research deliverable exporters, and inline Social / GitHub Profile shareables.
 */
import { MarkdownView, Notice, Plugin, PluginSettingTab, Setting, addIcon } from "obsidian";
import {
  ANNOTATING_MODES,
  CACHE_TTL_MS,
  DEFAULT_QUICK_TAGS,
  DEFAULT_SETTINGS,
  MAX_HISTORY,
  PALETTE,
  SAVE_DEBOUNCE_MS,
  VIEW_TYPE_KASTURI_LIBRARY,
  VIEW_TYPE_KASTURI_SIDEBAR,
  basenameOf,
  clone,
  colorName,
  createIconEl,
  h,
  hexToRgba,
  mergeLineBoxes,
  normalizeObservationType,
  normalizeSpace,
  observationMeta,
  parseTags,
  round5,
  uid
} from "./constants.js";
import {
  closeNoteEditor,
  closeSelectionPopover,
  openNoteEditor,
  openSelectionPopover
} from "./popover.js";
import {
  ensureLibraryEntry,
  getLibrarySummary,
  handleMetadataChanged,
  handlePageChanging,
  handlePagesInit,
  migrateStore,
  scanVaultPdfs,
  scheduleNoteSync,
  setLibraryStatus,
  syncCompanionNote,
  tickReadingTime
} from "./library-sync.js";
import {
  HighlightSearchModal,
  buildMarkdown,
  exportAnnotatedBibliography,
  exportStudyFlashcards,
  exportSynthesisMatrix
} from "./deliverables.js";
import { openShareableStudio } from "./shareables.js";
import { KasturiLibrarySidebarView, KasturiStudioSidebarView } from "./sidebar-view.js";
import { shouldCacheLiveSelection } from "./selection-cache.mjs";
import { mountToolbarStripWhenAvailable } from "./toolbar-strip.mjs";

class PdfStudioPlugin extends Plugin {
  async onload() {
    this.store = migrateStore((await this.loadData()) || {});
    this.settings = this.store.settings;
    this.toolMode = "select";
    this.undoStack = [];
    this.redoStack = [];
    this.mounts = new Map();
    this.hookedDocs = new WeakSet();
    this.lastMainLeaf = null;
    this.saveTimer = null;
    this.syncTimers = new Map();
    this.syncingNotePaths = new Set();
    this.pulse = null;
    this.pulseTimer = null;
    this.lastCopied = "";
    this.lastActiveInteraction = Date.now();
    this._lastUpAt = 0;
    this._lastUpTarget = null;
    this._lastUpType = "";
    this._feObservers = new WeakMap();
    this._feObserverList = [];
    this.pendingPageJumps = new Map();
    this._telemetryCache = null;
    this._telemetryAt = 0;
    this._activeTimer = null;
    this._mountRetryTimer = null;
    this._mountRetryStep = 0;

    this.registerView(VIEW_TYPE_KASTURI_SIDEBAR, (leaf) => new KasturiStudioSidebarView(leaf, this));
    this.registerView(VIEW_TYPE_KASTURI_LIBRARY, (leaf) => new KasturiLibrarySidebarView(leaf, this));

    const onChange = () => this.scheduleActiveOrOpen();
    const ws = this.app.workspace;
    this.registerEvent(ws.on("layout-change", onChange));
    this.registerEvent(ws.on("active-leaf-change", onChange));
    this.registerEvent(ws.on("file-open", onChange));
    this.registerEvent(this.app.vault.on("create", () => {
      this._telemetryCache = null;
      this.syncFileExplorerOrder();
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      this._telemetryCache = null;
      this.onRename(file, oldPath);
      this.syncFileExplorerOrder();
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => {
      this._telemetryCache = null;
      this.onDelete(file);
      this.syncFileExplorerOrder();
    }));
    this.registerEvent(this.app.metadataCache.on("changed", (file) => handleMetadataChanged(this, file)));
    this.hookDocument(activeDocument);
    this.registerCommands();
    if (typeof addIcon === "function") {
      addIcon(
        "kasturi-reset-layout",
        '<g transform="scale(4.1667)"><path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>'
      );
    }
    if (typeof this.addRibbonIcon === "function") {
      const resetEl = this.addRibbonIcon("undo-2", "Reset Kasturi Default Workspace Layout", () => {
        void this.resetWorkspaceLayout();
      });
      if (resetEl && resetEl.addClass) {
        resetEl.addClass("kasturi-reset-ribbon-btn");
        resetEl.setAttribute("data-kasturi-reset", "true");
      }
    }
    this.addSettingTab(new PdfStudioSettingTab(this.app, this));

    this.registerInterval(window.setInterval(() => tickReadingTime(this), 30000));
    ws.onLayoutReady(async () => {
      this.ensureMounts();
      this.syncFileExplorerOrder();
      await this.ensureSidebarLeaf(false);
      await this.ensureLibrarySidebarLeaf(false);
      this.refreshSidebars();
    });
  }

  /**
   * Order root File Explorer folders & dashboards natively inside Obsidian's FileExplorerView
   * `getSortedFolderItems` so Obsidian's virtual scroller (`vInfinityScroll`) and folder collapse
   * spacers stay 100% synchronized in native `display: block` flow (zero CSS flex/order voids).
   */
  getKasturiRootRank(path, isFolder) {
    const ranks = {
      "Library": 1,
      "Daily Logs": 2,
      "Inbox": 3,
      "Projects": 4,
      "ML Systems": 5,
      "Engineering & Study": 6,
      "Career & Jobs": 7,
      "Templates": 8,
      "Attachments": 9,
      "Examples": 10,
      "Dashboard.md": 20,
      "Library Dashboard.md": 21,
      "Kanban Dashboard.md": 22,
      "ML Systems Dashboard.md": 23,
      "Engineering Dashboard.md": 24,
      "Career Dashboard.md": 25,
      "Notebook Showcase.md": 30,
      "Canvas Showcase.canvas": 31,
      "README.md": 32
    };
    if (path && Object.prototype.hasOwnProperty.call(ranks, path)) {
      return ranks[path];
    }
    return isFolder ? 12 : 35;
  }

  syncFileExplorerOrder() {
    const ws = this.app && this.app.workspace;
    if (!ws || typeof ws.getLeavesOfType !== "function") return;
    if (!this._feSortCleanups) this._feSortCleanups = [];
    const plugin = this;

    const leaves = ws.getLeavesOfType("file-explorer") || [];
    for (const leaf of leaves) {
      const view = leaf && leaf.view;
      if (!view) continue;

      if (typeof view.getSortedFolderItems === "function") {
        const healAndResort = (v) => {
          const inf = v && v.tree && v.tree.infinityScroll;
          if (v && v.fileItems && typeof v.fileItems === "object") {
            for (const key of Object.keys(v.fileItems)) {
              const dom = v.fileItems[key];
              if (dom && dom.info) {
                dom.info.computed = false;
                dom.info.hidden = false;
              }
            }
          }
          if (inf && inf.rootEl && inf.rootEl.info) {
            inf.rootEl.info.computed = false;
            inf.rootEl.info.hidden = false;
          }
          if (typeof v.sort === "function" && v.ready) v.sort();
          else if (typeof v.requestSort === "function") v.requestSort();
          else if (typeof v.sort === "function") v.sort();
          if (inf && typeof inf.invalidateAll === "function") inf.invalidateAll();
          if (inf && typeof inf.compute === "function") inf.compute(true);
        };

        if (!view.__kasturiSortPatched) {
          const origGetSorted = view.getSortedFolderItems;
          view.getSortedFolderItems = function (folder, ...args) {
            const items = origGetSorted.call(this, folder, ...args);
            const isRoot =
              !folder ||
              (typeof folder.isRoot === "function" && folder.isRoot()) ||
              !folder.path ||
              folder.path === "/";
            if (!isRoot || !Array.isArray(items) || items.length <= 1) return items;
            const sorted = items.slice().sort((a, b) => {
              const fa = (a && a.file) || a;
              const fb = (b && b.file) || b;
              const pa = (fa && fa.path) || "";
              const pb = (fb && fb.path) || "";
              const dirA = Boolean((fa && Array.isArray(fa.children)) || (a && a.vChildren));
              const dirB = Boolean((fb && Array.isArray(fb.children)) || (b && b.vChildren));
              return plugin.getKasturiRootRank(pa, dirA) - plugin.getKasturiRootRank(pb, dirB);
            });
            // Obsidian's vChildren.setChildren skips info.computed invalidation when parent === owner;
            // explicitly invalidate moved root items so infinityScroll re-measures exact heights.
            let orderChanged = false;
            for (let i = 0; i < sorted.length; i++) {
              const it = sorted[i];
              if (items[i] !== it) orderChanged = true;
              if (it && it.info) {
                if (orderChanged) it.info.computed = false;
                if (it.info.hidden) {
                  it.info.hidden = false;
                  it.info.computed = false;
                }
              }
            }
            const inf = this && this.tree && this.tree.infinityScroll;
            if (orderChanged && inf && inf.rootEl && inf.rootEl.info) {
              inf.rootEl.info.computed = false;
            }
            return sorted;
          };
          view.__kasturiSortPatched = true;
          this._feSortCleanups.push(() => {
            if (view.__kasturiSortPatched) {
              view.getSortedFolderItems = origGetSorted;
              delete view.__kasturiSortPatched;
              healAndResort(view);
            }
          });
          healAndResort(view);
        }
        continue;
      }

      // Never mutate DOM children directly if Obsidian's virtualized tree is present
      if (view.tree && view.tree.infinityScroll) continue;

      // Static DOM fallback for headless test harnesses without FileExplorerView.getSortedFolderItems
      const container = view.containerEl;
      if (!container) continue;
      const rootList =
        container.querySelector(".tree-item.mod-root > .nav-folder-children") ||
        container.querySelector(".nav-files-container > div");
      if (!rootList || !rootList.children) continue;
      const entries = [];
      let needsSort = false;
      let prevRank = -Infinity;
      for (const child of Array.from(rootList.children)) {
        if (!child.classList || !child.classList.contains("tree-item")) continue;
        const selfEl = child.querySelector(":scope > .tree-item-self[data-path]");
        const p = (selfEl && selfEl.dataset && selfEl.dataset.path) || "";
        const isDir = child.classList.contains("nav-folder");
        const rank = this.getKasturiRootRank(p, isDir);
        if (p && child.getAttribute("data-kpath") !== p) child.setAttribute("data-kpath", p);
        if (rank < prevRank) needsSort = true;
        prevRank = rank;
        entries.push({ child, rank });
      }
      if (needsSort) {
        entries.sort((a, b) => a.rank - b.rank);
        for (const e of entries) rootList.appendChild(e.child);
      }
    }
  }

  scheduleActiveOrOpen() {
    if (this._activeTimer) return;
    this._activeTimer = window.setTimeout(() => {
      this._activeTimer = null;
      this.onActiveOrOpen();
    }, 16);
  }

  onActiveOrOpen() {
    if (this._activeTimer) {
      window.clearTimeout(this._activeTimer);
      this._activeTimer = null;
    }
    this.ensureMounts();
    this.syncFileExplorerOrder();
    const ws = this.app && this.app.workspace;
    const leaf = ws && ws.activeLeaf;
    if (leaf && !this.isSidebarLeaf(leaf)) {
      this.lastMainLeaf = leaf;
    }
    this.refreshSidebars();
  }

  hookDocument(doc) {
    if (!doc || this.hookedDocs.has(doc)) return;
    this.hookedDocs.add(doc);
    const markActive = () => {
      this.lastActiveInteraction = Date.now();
    };
    this.registerDomEvent(
      doc,
      "keydown",
      (e) => {
        markActive();
        this.onKeyDown(e);
      },
      true
    );
    this.registerDomEvent(doc, "pointerdown", markActive, true);
    this.registerDomEvent(doc, "wheel", markActive, { passive: true });
  }

  onunload() {
    if (this._activeTimer) {
      window.clearTimeout(this._activeTimer);
      this._activeTimer = null;
    }
    if (this._mountRetryTimer) {
      window.clearTimeout(this._mountRetryTimer);
      this._mountRetryTimer = null;
    }
    if (this._feSortCleanups) {
      for (const fn of this._feSortCleanups) {
        try {
          fn();
        } catch (_e) {
          /* ignore */
        }
      }
      this._feSortCleanups = [];
    }
    if (this._feObserverList) {
      for (const obs of this._feObserverList) {
        try {
          obs.disconnect();
        } catch (_e) {
          /* ignore */
        }
      }
      this._feObserverList = [];
    }
    if (this.pulseTimer) {
      window.clearTimeout(this.pulseTimer);
      this.pulseTimer = null;
    }
    if (this.saveTimer) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    for (const t of this.syncTimers.values()) window.clearTimeout(t);
    this.syncTimers.clear();
    void this.saveData(this.store);
    for (const m of this.mounts.values()) this.teardown(m);
    this.mounts.clear();
  }

  /* ---------------- right sidebar management ---------------- */

  getSidebarViews() {
    const views = [];
    for (const viewType of [VIEW_TYPE_KASTURI_SIDEBAR, VIEW_TYPE_KASTURI_LIBRARY]) {
      const leaves = this.app.workspace.getLeavesOfType(viewType) || [];
      for (const leaf of leaves) {
        if (leaf && leaf.view) views.push(leaf.view);
      }
    }
    return views;
  }

  async ensureLibrarySidebarLeaf(reveal = false) {
    const ws = this.app.workspace;
    let leaf = (ws.getLeavesOfType(VIEW_TYPE_KASTURI_LIBRARY) || [])[0] || null;
    if (!leaf && typeof ws.getRightLeaf === "function") {
      leaf = ws.getRightLeaf(false);
      if (leaf && typeof leaf.setViewState === "function") {
        await leaf.setViewState({ type: VIEW_TYPE_KASTURI_LIBRARY, active: Boolean(reveal) });
      }
    }
    if (leaf && reveal && typeof ws.revealLeaf === "function") {
      await ws.revealLeaf(leaf);
    }
    return leaf;
  }

  async openLibrarySidebar() {
    const leaf = await this.ensureLibrarySidebarLeaf(true);
    if (leaf && leaf.view && typeof leaf.view.refresh === "function") {
      leaf.view.refresh();
      return true;
    }
    return false;
  }

  async ensureSidebarLeaf(reveal = false) {
    const ws = this.app.workspace;
    let leaf = (ws.getLeavesOfType(VIEW_TYPE_KASTURI_SIDEBAR) || [])[0] || null;
    if (!leaf && typeof ws.getRightLeaf === "function") {
      leaf = ws.getRightLeaf(false);
      if (leaf && typeof leaf.setViewState === "function") {
        await leaf.setViewState({ type: VIEW_TYPE_KASTURI_SIDEBAR, active: Boolean(reveal) });
      }
    }
    if (leaf && reveal && typeof ws.revealLeaf === "function") {
      await ws.revealLeaf(leaf);
    }
    return leaf;
  }

  async openSidebarTab(tab = "tools", opts = {}) {
    const leaf = await this.ensureSidebarLeaf(true);
    if (!leaf || !leaf.view) return false;
    if (opts && opts.mode && leaf.view.shareState) {
      leaf.view.shareState.mode = opts.mode;
    }
    if (typeof leaf.view.setTab === "function") {
      leaf.view.setTab(tab);
    }
    return true;
  }

  editInSidebar(path, id) {
    const ws = this.app && this.app.workspace;
    const leaves = (ws && typeof ws.getLeavesOfType === "function" && ws.getLeavesOfType(VIEW_TYPE_KASTURI_SIDEBAR)) || [];
    const view = leaves[0] && leaves[0].view;
    if (!view || typeof view.beginEdit !== "function") return false;
    if (typeof ws.revealLeaf === "function") {
      void ws.revealLeaf(leaves[0]);
    }
    view.beginEdit(path, id);
    return true;
  }

  refreshSidebars() {
    for (const view of this.getSidebarViews()) {
      if (typeof view.refresh === "function") view.refresh();
    }
  }

  updateActivePdfProgress(path) {
    for (const view of this.getSidebarViews()) {
      if (typeof view.updateProgressOnly === "function") {
        view.updateProgressOnly(path);
      }
    }
  }

  getDefaultWorkspaceLayout() {
    return {
      main: {
        id: "kasturi-main-split",
        type: "split",
        direction: "vertical",
        children: [
          {
            id: "kasturi-main-tabs",
            type: "tabs",
            children: [
              {
                id: "kasturi-main-dashboard",
                type: "leaf",
                state: {
                  type: "markdown",
                  state: { file: "Dashboard.md", mode: "preview", source: false },
                  icon: "lucide-file",
                  title: "Dashboard"
                }
              }
            ]
          }
        ]
      },
      left: {
        id: "kasturi-left-split",
        type: "split",
        direction: "horizontal",
        width: 300,
        collapsed: false,
        children: [
          {
            id: "kasturi-left-tabs",
            type: "tabs",
            children: [
              {
                id: "kasturi-left-files",
                type: "leaf",
                state: {
                  type: "file-explorer",
                  state: { sortOrder: "alphabetical", autoReveal: false, showSearch: false, searchQuery: "" },
                  icon: "lucide-folder-closed",
                  title: "Files"
                }
              },
              {
                id: "kasturi-left-search",
                type: "leaf",
                state: {
                  type: "search",
                  state: { query: "", matchingCase: false, explainSearch: false, collapseAll: false, extraContext: false, sortOrder: "alphabetical" },
                  icon: "lucide-search",
                  title: "Search"
                }
              },
              {
                id: "kasturi-left-bookmarks",
                type: "leaf",
                state: {
                  type: "bookmarks",
                  state: { showSearch: false, searchQuery: "" },
                  icon: "lucide-bookmark",
                  title: "Bookmarks"
                }
              }
            ],
            currentTab: 0
          }
        ]
      },
      right: {
        id: "kasturi-right-split",
        type: "split",
        direction: "horizontal",
        width: 340,
        collapsed: false,
        children: [
          {
            id: "kasturi-right-tabs",
            type: "tabs",
            children: [
              {
                id: "kasturi-right-studio",
                type: "leaf",
                state: { type: VIEW_TYPE_KASTURI_SIDEBAR, state: {}, icon: "layers", title: "Kasturi Workbench" }
              },
              {
                id: "kasturi-right-library",
                type: "leaf",
                state: { type: VIEW_TYPE_KASTURI_LIBRARY, state: {}, icon: "book-open", title: "Library" }
              },
              {
                id: "kasturi-right-backlinks",
                type: "leaf",
                state: {
                  type: "backlink",
                  state: { file: "Dashboard.md", collapseAll: false, extraContext: false, sortOrder: "alphabetical", showSearch: false, searchQuery: "", backlinkCollapsed: false, unlinkedCollapsed: true },
                  icon: "links-coming-in",
                  title: "Backlinks"
                }
              },
              {
                id: "kasturi-right-outlinks",
                type: "leaf",
                state: {
                  type: "outgoing-link",
                  state: { file: "Dashboard.md", linksCollapsed: false, unlinkedCollapsed: true },
                  icon: "links-going-out",
                  title: "Outgoing links"
                }
              },
              {
                id: "kasturi-right-tags",
                type: "leaf",
                state: {
                  type: "tag",
                  state: { sortOrder: "frequency", useHierarchy: true, showSearch: false, searchQuery: "" },
                  icon: "lucide-tags",
                  title: "Tags"
                }
              },
              {
                id: "kasturi-right-properties",
                type: "leaf",
                state: {
                  type: "all-properties",
                  state: { sortOrder: "frequency", showSearch: false, searchQuery: "" },
                  icon: "lucide-archive",
                  title: "All properties"
                }
              },
              {
                id: "kasturi-right-outline",
                type: "leaf",
                state: {
                  type: "outline",
                  state: { file: "Dashboard.md", followCursor: false, showSearch: false, searchQuery: "" },
                  icon: "lucide-list",
                  title: "Outline"
                }
              }
            ],
            currentTab: 0
          }
        ]
      }
    };
  }

  async resetWorkspaceLayout() {
    const ws = this.app && this.app.workspace;
    if (!ws) return false;
    try {
      if (typeof ws.changeLayout === "function") {
        await ws.changeLayout(this.getDefaultWorkspaceLayout());
      } else {
        if (ws.leftSplit && typeof ws.leftSplit.expand === "function") ws.leftSplit.expand();
        if (ws.rightSplit && typeof ws.rightSplit.expand === "function") ws.rightSplit.expand();
        const feLeaves = (typeof ws.getLeavesOfType === "function" && ws.getLeavesOfType("file-explorer")) || [];
        if (!feLeaves.length && typeof ws.getLeftLeaf === "function") {
          const leftLeaf = ws.getLeftLeaf(false);
          if (leftLeaf && typeof leftLeaf.setViewState === "function") {
            await leftLeaf.setViewState({ type: "file-explorer", active: true });
          }
        } else if (feLeaves[0] && typeof ws.revealLeaf === "function") {
          await ws.revealLeaf(feLeaves[0]);
        }
        await this.ensureSidebarLeaf(true);
        await this.ensureLibrarySidebarLeaf(false);
        if (typeof ws.openLinkText === "function") {
          await ws.openLinkText("Dashboard.md", "", false);
        }
      }
      this.ensureMounts();
      this.syncFileExplorerOrder();
      this.refreshSidebars();
      new Notice("Restored default Kasturi workspace layout");
      return true;
    } catch (e) {
      new Notice("Could not reset layout cleanly: " + (e?.message || e));
      return false;
    }
  }

  getThemeState() {
    const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
    const cl = doc.body.classList;
    const isLight = cl.contains("theme-light");
    const flavor = isLight
      ? cl.contains("kasturi-alabaster") ? "alabaster" : "vellum"
      : cl.contains("kasturi-midnight") ? "midnight" : "dusk";
    const paper = cl.contains("kasturi-bg-dots") || cl.contains("kasturi-dots")
      ? "dots"
      : cl.contains("kasturi-bg-grid") || cl.contains("kasturi-grid")
        ? "grid"
        : cl.contains("kasturi-bg-ruled") || cl.contains("kasturi-ruled")
          ? "ruled"
          : "none";
    return {
      flavor,
      paper,
      petalsOff: cl.contains("kasturi-petals-off")
    };
  }

  applyThemeFlavor(flavorId) {
    const isLight = flavorId === "vellum" || flavorId === "alabaster";
    const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
    const cl = doc.body.classList;
    cl.toggle("theme-dark", !isLight);
    cl.toggle("theme-light", isLight);
    cl.toggle("kasturi-midnight", flavorId === "midnight");
    cl.toggle("kasturi-alabaster", flavorId === "alabaster");
    try {
      if (typeof this.app.changeTheme === "function") {
        this.app.changeTheme(isLight ? "moonstone" : "obsidian");
      } else if (this.app.vault && typeof this.app.vault.setConfig === "function") {
        this.app.vault.setConfig("theme", isLight ? "moonstone" : "obsidian");
      }
      const ss = this.app.plugins && this.app.plugins.plugins && this.app.plugins.plugins["obsidian-style-settings"];
      if (ss && ss.settingsManager && typeof ss.settingsManager.setSetting === "function") {
        ss.settingsManager.setSetting(
          "kasturi-theme-settings",
          isLight ? "kasturi-light-flavor" : "kasturi-dark-flavor",
          `kasturi-${flavorId}`
        );
      }
    } catch (_) {}
    this.refreshSidebars();
  }

  applyPaperMode(paperId) {
    const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
    const cl = doc.body.classList;
    cl.remove("kasturi-bg-none", "kasturi-bg-dots", "kasturi-bg-grid", "kasturi-bg-ruled", "kasturi-dots", "kasturi-grid", "kasturi-ruled");
    const targetCls = paperId === "none" ? "kasturi-bg-none" : `kasturi-bg-${paperId}`;
    cl.add(targetCls);
    try {
      const ss = this.app.plugins && this.app.plugins.plugins && this.app.plugins.plugins["obsidian-style-settings"];
      if (ss && ss.settingsManager && typeof ss.settingsManager.setSetting === "function") {
        ss.settingsManager.setSetting("kasturi-theme-settings", "kasturi-notebook-paper", targetCls);
      }
    } catch (_) {}
    this.refreshSidebars();
  }

  togglePetals() {
    const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
    const off = doc.body.classList.toggle("kasturi-petals-off");
    try {
      const ss = this.app.plugins && this.app.plugins.plugins && this.app.plugins.plugins["obsidian-style-settings"];
      if (ss && ss.settingsManager && typeof ss.settingsManager.setSetting === "function") {
        ss.settingsManager.setSetting("kasturi-theme-settings", "kasturi-petals-off", off);
      }
    } catch (_) {}
    this.refreshSidebars();
    return off;
  }

  async openShareModal(mode = "dual") {
    await this.openShareableModal({ mode, popout: true });
    return true;
  }

  getQuickTelemetry() {
    const now = Date.now();
    if (this._telemetryCache && now - this._telemetryAt < 15000) {
      return {
        ...this._telemetryCache,
        recentHighlights: this.getRecentHighlights(3)
      };
    }
    const files = (this.app && this.app.vault && typeof this.app.vault.getFiles === "function" && this.app.vault.getFiles()) || [];
    const mdFiles = files.filter((f) => String(f.extension || "").toLowerCase() === "md");
    const pdfFiles = files.filter((f) => String(f.extension || "").toLowerCase() === "pdf");
    const mc = this.app && this.app.metadataCache;
    let tasksDone = 0;
    let tasksOpen = 0;
    const openInboxTasks = [];
    const kasturiTasks = [];
    let mlCount = 0;
    let engCount = 0;
    let careerCount = 0;
    let kasturiCount = 0;

    for (const f of mdFiles) {
      const p = String(f.path || "");
      if (p.startsWith("ML Systems/")) mlCount++;
      else if (p.startsWith("Engineering & Study/")) engCount++;
      else if (p.startsWith("Career & Jobs/")) careerCount++;
      else if (p.startsWith("Projects/Kasturi/")) kasturiCount++;

      const cache = mc && typeof mc.getFileCache === "function" ? mc.getFileCache(f) : null;
      const list = (cache && cache.listItems) || [];
      for (const li of list) {
        if (li.task === undefined) continue;
        if (String(li.task).toLowerCase() === "x") tasksDone++;
        else tasksOpen++;
      }
    }
    const libItems = getLibrarySummary(this);
    const activeLib = libItems.filter((i) => i.status === "reading").length;
    const trackedLib = libItems.filter((i) => i.totalPages > 0 || i.percentComplete > 0);
    const avgPct = trackedLib.length ? Math.round(trackedLib.reduce((s, i) => s + i.percentComplete, 0) / trackedLib.length) : 0;
    const totalMarks = Object.values(this.store.annotations || {}).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
    const totalTasks = tasksDone + tasksOpen;
    const taskPct = totalTasks ? Math.round((tasksDone / totalTasks) * 100) : 0;
    const result = {
      notesCount: mdFiles.length,
      pdfCount: Math.max(pdfFiles.length, libItems.length),
      tasksDone,
      tasksOpen,
      taskPct,
      activeLib,
      avgPct,
      totalMarks,
      mlCount,
      engCount,
      careerCount,
      kasturiCount,
      openInboxTasks,
      kasturiTasks,
      recentHighlights: this.getRecentHighlights(3)
    };
    this._telemetryCache = result;
    this._telemetryAt = now;
    return result;
  }

  /* ---------------- persistence & library delegation ---------------- */

  scheduleSave(delayMs = SAVE_DEBOUNCE_MS) {
    if (this.saveTimer) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.saveData(this.store);
    }, delayMs);
  }

  list(path) {
    if (!this.store.annotations[path]) this.store.annotations[path] = [];
    return this.store.annotations[path];
  }

  peek(path) {
    return (path && this.store.annotations[path]) || [];
  }

  find(path, id) {
    return this.peek(path).find((a) => a.id === id) || null;
  }

  ensureLibraryEntry(path, totalPages = 0) {
    return ensureLibraryEntry(this, path, totalPages);
  }

  setLibraryStatus(path, status) {
    setLibraryStatus(this, path, status);
  }

  async scanVaultPdfs() {
    return scanVaultPdfs(this);
  }

  getLibrarySummary() {
    return getLibrarySummary(this);
  }

  async syncCompanionNote(path) {
    return syncCompanionNote(this, path);
  }

  async openCompanionNote(path) {
    if (!path) return null;
    const target = await syncCompanionNote(this, path);
    if (target) await this.app.workspace.openLinkText(target, "", "tab");
    return target;
  }

  async exportSynthesisMatrix(opts = {}) {
    return exportSynthesisMatrix(this, opts);
  }

  async exportStudyFlashcards(opts = {}) {
    return exportStudyFlashcards(this, opts);
  }

  async exportAnnotatedBibliography(opts = {}) {
    return exportAnnotatedBibliography(this, opts);
  }

  async openShareableModal(opts = {}) {
    openShareableStudio(this.app, this, opts);
  }

  onRename(file, oldPath) {
    if (!file || !oldPath) return;
    let changed = false;
    if (this.store.annotations[oldPath]) {
      this.store.annotations[file.path] = this.store.annotations[oldPath];
      delete this.store.annotations[oldPath];
      changed = true;
    }
    if (this.store.library[oldPath]) {
      this.store.library[file.path] = this.store.library[oldPath];
      delete this.store.library[oldPath];
      changed = true;
    }
    for (const u of this.undoStack) if (u.path === oldPath) u.path = file.path;
    for (const r of this.redoStack) if (r.path === oldPath) r.path = file.path;
    if (changed) {
      this.scheduleSave();
      for (const m of this.mounts.values()) {
        if (this.pathOf(m) === file.path) this.renderAll(m);
      }
      this.refreshSidebars();
    }
  }

  onDelete(file) {
    if (!file || !file.path) return;
    let changed = false;
    if (this.store.annotations[file.path]) {
      delete this.store.annotations[file.path];
      this.undoStack = this.undoStack.filter((u) => u.path !== file.path);
      this.redoStack = this.redoStack.filter((r) => r.path !== file.path);
      changed = true;
    }
    if (this.store.library[file.path]) {
      delete this.store.library[file.path];
      changed = true;
    }
    if (changed) {
      this.scheduleSave();
      this.refreshSidebars();
    }
  }

  pruneOrphans() {
    let removed = 0;
    for (const p of Object.keys(this.store.annotations)) {
      if (!this.app.vault.getAbstractFileByPath(p)) {
        delete this.store.annotations[p];
        removed++;
      }
    }
    for (const p of Object.keys(this.store.library)) {
      if (!this.app.vault.getAbstractFileByPath(p)) {
        delete this.store.library[p];
        removed++;
      }
    }
    if (removed > 0) this.scheduleSave();
    return removed;
  }

  isSidebarLeaf(leaf) {
    if (!leaf) return true;
    const vt =
      (leaf.view && typeof leaf.view.getViewType === "function" && leaf.view.getViewType()) ||
      (leaf.getViewState && leaf.getViewState().type) ||
      "";
    if (
      vt === VIEW_TYPE_KASTURI_SIDEBAR ||
      vt === VIEW_TYPE_KASTURI_LIBRARY ||
      vt === "file-explorer" ||
      vt === "search" ||
      vt === "bookmarks" ||
      vt === "starred" ||
      vt === "tag" ||
      vt === "outline" ||
      vt === "backlink" ||
      vt === "outgoing-link" ||
      vt === "all-properties" ||
      vt === "properties" ||
      vt === "localgraph"
    ) {
      return true;
    }
    const ws = this.app && this.app.workspace;
    if (ws && ws.rootSplit && typeof leaf.getRoot === "function") {
      try {
        return leaf.getRoot() !== ws.rootSplit;
      } catch (_e) {
        /* ignore */
      }
    }
    return false;
  }

  activeContentLeaf() {
    const ws = this.app && this.app.workspace;
    if (!ws) return null;
    const leaf = ws.activeLeaf;
    if (leaf && !this.isSidebarLeaf(leaf)) {
      this.lastMainLeaf = leaf;
      return leaf;
    }
    if (this.lastMainLeaf && this.lastMainLeaf.view) {
      if (this.mounts.has(this.lastMainLeaf)) return this.lastMainLeaf;
      const vt = typeof this.lastMainLeaf.view.getViewType === "function" ? this.lastMainLeaf.view.getViewType() : "";
      const allOfType = vt && typeof ws.getLeavesOfType === "function" ? ws.getLeavesOfType(vt) || [] : [];
      if (!allOfType.length || allOfType.includes(this.lastMainLeaf)) {
        return this.lastMainLeaf;
      }
    }
    if (ws.rootSplit && typeof ws.getMostRecentLeaf === "function") {
      const recent = ws.getMostRecentLeaf(ws.rootSplit);
      if (recent && !this.isSidebarLeaf(recent)) {
        this.lastMainLeaf = recent;
        return recent;
      }
    }
    return null;
  }

  activeMount() {
    this.ensureMounts();
    const contentLeaf = this.activeContentLeaf();
    if (contentLeaf) {
      return this.mounts.get(contentLeaf) || null;
    }
    const pdfLeaf = this.app.workspace.getLeavesOfType("pdf")[0];
    return (pdfLeaf && this.mounts.get(pdfLeaf)) || null;
  }

  activeMarkdownContext() {
    const leaf = this.activeContentLeaf();
    const view = leaf && leaf.view;
    const file = view && view.file;
    if (file && String(file.extension || "").toLowerCase() === "pdf") return null;
    const activeMd =
      !file && typeof this.app.workspace.getActiveViewOfType === "function"
        ? this.app.workspace.getActiveViewOfType(MarkdownView)
        : null;
    const targetView = file ? view : activeMd;
    const targetFile = (targetView && targetView.file) || file || null;
    if (!targetFile) return null;
    const rawData =
      (targetView && typeof targetView.data === "string" && targetView.data) ||
      (targetView && targetView.editor && typeof targetView.editor.getValue === "function" && targetView.editor.getValue()) ||
      "";
    const stripped = rawData
      .replace(/^---\n[\s\S]*?\n---\n?/, " ")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[#>*`[\]()!_-]/g, " ")
      .trim();
    const wordCount = stripped ? stripped.split(/\s+/).filter(Boolean).length : null;
    const folder = targetFile.parent && targetFile.parent.path && targetFile.parent.path !== "/" ? targetFile.parent.path : "Vault Root";
    return {
      leaf,
      view: targetView,
      editor: (targetView && targetView.editor) || null,
      file: targetFile,
      title: targetFile.basename || targetFile.name,
      path: targetFile.path,
      folder,
      wordCount
    };
  }

  getRecentHighlights(limit = 4) {
    const rows = [];
    for (const [pdfPath, list] of Object.entries(this.store.annotations || {})) {
      for (const a of list || []) {
        rows.push({
          ...a,
          pdfPath,
          pdfTitle: basenameOf(pdfPath)
        });
      }
    }
    rows.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    return rows.slice(0, limit);
  }

  async insertQuoteIntoActiveNote(item) {
    if (!item || !item.pdfPath) return false;
    const base = item.pdfTitle || basenameOf(item.pdfPath);
    const quoteBody = item.selectedText ? `> ${normalizeSpace(item.selectedText)}` : "> (Highlighted passage)";
    const noteLine = item.note ? `\n> **${observationMeta(item.observationType).label}:** ${normalizeSpace(item.note)}` : "";
    const citeLine = `\n>\n> — [[${item.pdfPath}#page=${item.page}|${base}, p. ${item.page}]]`;
    const snippet = `${quoteBody}${noteLine}${citeLine}\n`;

    await this.copyText(snippet);
    const mdCtx = this.activeMarkdownContext();
    if (mdCtx && mdCtx.editor && typeof mdCtx.editor.replaceSelection === "function") {
      mdCtx.editor.replaceSelection(snippet);
      new Notice(`Inserted quote into ${mdCtx.title}`);
      return true;
    }
    new Notice("Copied quote to clipboard");
    return false;
  }

  registerCommands() {
    const withPdf = (fn) => (checking) => {
      const m = this.activeMount();
      if (!m) return false;
      if (!checking) fn(m);
      return true;
    };
    this.addCommand({
      id: "reset-workspace-layout",
      name: "Reset workspace layout to default",
      callback: () => void this.resetWorkspaceLayout()
    });
    this.addCommand({
      id: "toggle-drawer",
      name: "Open studio in right sidebar",
      callback: () => void this.openSidebarTab("tools")
    });
    this.addCommand({
      id: "open-library-sidebar",
      name: "Open library in right sidebar",
      callback: () => void this.openLibrarySidebar()
    });
    this.addCommand({
      id: "open-library-dashboard",
      name: "Open library dashboard",
      callback: () => void this.app.workspace.openLinkText("Library Dashboard.md", "", "tab")
    });
    this.addCommand({
      id: "highlight-selection",
      name: "Highlight selected PDF text",
      checkCallback: withPdf((m) => this.applyAction(m, "highlight"))
    });
    this.addCommand({
      id: "underline-selection",
      name: "Underline selected PDF text",
      checkCallback: withPdf((m) => this.applyAction(m, "underline"))
    });
    this.addCommand({
      id: "add-note-selection",
      name: "Add observation or note to selected PDF text",
      checkCallback: withPdf((m) => this.openSelectionPopoverForCurrent(m, { expanded: true, focusNote: true }))
    });
    this.addCommand({
      id: "cycle-paper-mode",
      name: "Cycle PDF paper mode",
      callback: () => {
        const order = ["default", "sepia", "dark"];
        const next = order[(order.indexOf(this.settings.paperMode) + 1) % order.length];
        this.setPaper(next);
        new Notice(`PDF paper mode: ${next}`);
      }
    });
    this.addCommand({
      id: "export-annotations-markdown",
      name: "Export PDF annotations to Markdown",
      checkCallback: withPdf((m) => this.exportMarkdown(m))
    });
    this.addCommand({
      id: "open-companion-note",
      name: "Open companion Markdown note",
      checkCallback: withPdf((m) => this.openCompanionNote(this.pathOf(m)))
    });
    this.addCommand({
      id: "search-all-highlights",
      name: "Search highlights, observations, and tags",
      callback: () => new HighlightSearchModal(this.app, this).open()
    });
    this.addCommand({
      id: "scan-vault-pdfs",
      name: "Index vault PDFs",
      callback: async () => {
        const n = await scanVaultPdfs(this);
        new Notice(n > 0 ? `Indexed ${n} new PDF(s) into Kasturi Library` : "All vault PDFs are already indexed");
      }
    });
    this.addCommand({
      id: "export-synthesis-matrix",
      name: "Export literature synthesis matrix",
      callback: () => void exportSynthesisMatrix(this)
    });
    this.addCommand({
      id: "export-study-flashcards",
      name: "Export study flashcards",
      callback: () => void exportStudyFlashcards(this)
    });
    this.addCommand({
      id: "export-annotated-bibliography",
      name: "Export annotated bibliography",
      callback: () => void exportAnnotatedBibliography(this)
    });
    this.addCommand({
      id: "open-shareable-studio",
      name: "Open shareable card studio",
      callback: () => void this.openShareableModal()
    });
    this.addCommand({
      id: "undo-annotation",
      name: "Undo PDF annotation",
      checkCallback: withPdf(() => this.undo())
    });
    this.addCommand({
      id: "redo-annotation",
      name: "Redo PDF annotation",
      checkCallback: withPdf(() => this.redo())
    });
  }

  async openPdfAtPage(path, pageNumber) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file) {
      new Notice(`File not found: ${path}`);
      return null;
    }
    const targetPage = Number(pageNumber) > 1 ? Math.round(Number(pageNumber)) : 1;
    if (targetPage > 1) {
      this.pendingPageJumps.set(path, targetPage);
      const entry = this.ensureLibraryEntry(path);
      if (entry) entry.currentPage = targetPage;
    }

    const ws = this.app.workspace;
    const existingPdfLeaf = (ws.getLeavesOfType("pdf") || []).find(
      (l) => l && l.view && l.view.file && l.view.file.path === path
    );
    if (existingPdfLeaf) {
      if (typeof ws.setActiveLeaf === "function") {
        ws.setActiveLeaf(existingPdfLeaf, { focus: true });
      } else if (typeof ws.revealLeaf === "function") {
        await ws.revealLeaf(existingPdfLeaf);
      }
      this.ensureMounts();
      const existingMount = this.mounts.get(existingPdfLeaf);
      if (existingMount && existingMount.viewer && targetPage > 1 && (existingMount.viewer.pagesCount || 0) >= targetPage) {
        this.pendingPageJumps.delete(path);
        existingMount.viewer.currentPageNumber = targetPage;
      }
      return true;
    }

    let mainLeaf = this.activeContentLeaf();
    if (!mainLeaf || this.isSidebarLeaf(mainLeaf)) {
      mainLeaf = typeof ws.getLeaf === "function" ? ws.getLeaf("tab") || ws.getLeaf(false) : null;
    }
    if (mainLeaf && typeof mainLeaf.openFile === "function") {
      await mainLeaf.openFile(
        file,
        targetPage > 1 ? { active: true, eState: { subpath: `#page=${targetPage}` } } : { active: true }
      );
    } else if (typeof ws.openLinkText === "function") {
      await ws.openLinkText(targetPage > 1 ? `${path}#page=${targetPage}` : path, "", false);
    }

    this.ensureMounts();
    for (const m of this.mounts.values()) {
      if (this.pathOf(m) === path && targetPage > 1 && m.viewer && (m.viewer.pagesCount || 0) >= targetPage) {
        this.pendingPageJumps.delete(path);
        m.viewer.currentPageNumber = targetPage;
      }
    }
    return true;
  }

  async openPdfAtAnnotation(path, annotation) {
    await this.openPdfAtPage(path, annotation.page);
    window.setTimeout(() => {
      this.ensureMounts();
      for (const m of this.mounts.values()) {
        if (this.pathOf(m) === path) {
          this.jumpTo(m, annotation.id);
        }
      }
    }, 120);
  }

  /* ---------------- mounting ---------------- */

  pathOf(m) {
    return (m.leaf.view && m.leaf.view.file && m.leaf.view.file.path) || null;
  }

  ensureMounts() {
    const leaves = this.app.workspace.getLeavesOfType("pdf") || [];
    const alive = new Set(leaves);
    for (const [leaf, m] of this.mounts) {
      if (!alive.has(leaf)) {
        this.teardown(m);
        this.mounts.delete(leaf);
      }
    }
    let unmountedCount = 0;
    for (const leaf of leaves) {
      const child = leaf.view && leaf.view.viewer && leaf.view.viewer.child;
      const app = child && child.pdfViewer;
      const viewer = app && app.pdfViewer;
      const eventBus = app && app.eventBus;
      const container = child && child.containerEl && child.containerEl.querySelector(":scope > .pdf-container");
      if (!viewer || !eventBus || !container) {
        unmountedCount++;
        continue;
      }
      const existing = this.mounts.get(leaf);
      if (existing && existing.container === container && existing.eventBus === eventBus) {
        this.buildToolbarStrip(existing);
        continue;
      }
      if (existing) this.teardown(existing);
      this.mounts.set(leaf, this.mount(leaf, child, app, viewer, eventBus, container));
    }
    if (unmountedCount > 0) {
      this.scheduleMountRetry();
    } else if (this._mountRetryTimer) {
      window.clearTimeout(this._mountRetryTimer);
      this._mountRetryTimer = null;
      this._mountRetryStep = 0;
    }
  }

  scheduleMountRetry() {
    if (this._mountRetryTimer) return;
    const delays = [70, 180, 420, 900, 1800, 3200];
    if (this._mountRetryStep >= delays.length) {
      this._mountRetryStep = 0;
      return;
    }
    const wait = delays[this._mountRetryStep++];
    this._mountRetryTimer = window.setTimeout(() => {
      this._mountRetryTimer = null;
      this.ensureMounts();
    }, wait);
  }

  buildToolbarStrip(m) {
    const createStrip = () => {
      m.ui.tbColorDot = h("button", {
        cls: "pdf-studio-tb-dot",
        label: "Active highlight ink",
        title: `Active Ink: ${colorName(this.settings.color)} (click for Studio)`,
        style: { "--pdf-studio-color": this.settings.color },
        onClick: () => void this.openSidebarTab("tools")
      });
      m.ui.tbPaperBtn = h(
        "button",
        {
          cls: "pdf-studio-tb-btn",
          label: "Cycle paper mode",
          title: "Cycle Paper Mode (Default / Sepia / Dark)",
          onClick: () => {
            const order = ["default", "sepia", "dark"];
            this.setPaper(order[(order.indexOf(this.settings.paperMode) + 1) % order.length]);
          }
        },
        [h("span", { text: this.settings.paperMode === "default" ? "Paper" : this.settings.paperMode })]
      );
      m.ui.tbLibraryBtn = h(
        "button",
        {
          cls: "pdf-studio-tb-btn",
          label: "Open Kasturi Library sidebar",
          title: "Open Permanent Library Sidebar",
          onClick: () => void this.openLibrarySidebar()
        },
        [createIconEl("book", 13), h("span", { text: "Library" })]
      );
      m.ui.tbStudioBtn = h(
        "button",
        {
          cls: "pdf-studio-tb-btn is-accent",
          label: "Open Kasturi Workbench sidebar",
          title: "Open Kasturi Workbench in Right Sidebar",
          onClick: () => void this.openSidebarTab("tools")
        },
        [createIconEl("layers", 13), h("span", { text: "Workbench" })]
      );

      return h("div", { cls: "pdf-studio-tb-strip" }, [m.ui.tbColorDot, m.ui.tbPaperBtn, m.ui.tbLibraryBtn, m.ui.tbStudioBtn]);
    };

    const MutationObserverCtor = m.container.ownerDocument?.defaultView?.MutationObserver || window.MutationObserver;
    mountToolbarStripWhenAvailable(m.container, m.ui, createStrip, MutationObserverCtor);
  }

  mount(leaf, child, app, viewer, eventBus, container) {
    container
      .querySelectorAll(
        ".pdf-studio-pull, .pdf-studio-drawer, .pdf-studio-note-editor, .pdf-studio-popover, .pdf-studio-tb-strip, .pdf-drawer-pull, .pdf-drawer-panel"
      )
      .forEach((n) => n.remove());

    const m = {
      leaf,
      child,
      app,
      viewer,
      eventBus,
      container,
      viewerContainer: container.querySelector(".pdf-viewer-container") || (app.dom && app.dom.viewerContainerEl),
      pdfViewerEl: container.querySelector(".pdfViewer") || (app.dom && app.dom.viewerEl),
      ui: {},
      cleanups: [],
      selectionCache: null,
      editingId: null,
      pendingJump: null,
      resumedForPath: null,
      downX: 0,
      downY: 0,
      renderedPages: new Set(),
      layeredPages: new Set(),
      renderVersion: 1
    };

    const initialPath = this.pathOf(m);
    if (initialPath) ensureLibraryEntry(this, initialPath, viewer.pagesCount || 0);

    this.buildToolbarStrip(m);

    const onBus = (name, fn) => {
      eventBus.on(name, fn);
      m.cleanups.push(() => eventBus.off(name, fn));
    };
    const onDom = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      m.cleanups.push(() => target.removeEventListener(type, fn, opts));
    };

    onBus("pagerendered", (e) => {
      const div = e.source && e.source.div;
      this.renderPage(m, e.pageNumber, div);
      if (m.pendingJump && m.pendingJump.page === e.pageNumber && m.pendingJump.until > Date.now()) {
        const pj = m.pendingJump;
        m.pendingJump = null;
        this.triggerPulse(m, pj.id, pj.page);
        const pageEl = div || this.pageDiv(m, pj.page);
        const mark = pageEl && pageEl.querySelector(`.pdf-studio-mark[data-id="${pj.id}"]`);
        if (mark && mark.scrollIntoView) mark.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
    onBus("textlayerrendered", (e) => this.renderPage(m, e.pageNumber, e.source && e.source.div));
    onBus("scalechanging", () => {
      m.renderedPages.clear();
      this.syncVisibleLayers(m);
      if (typeof window !== "undefined" && window.requestAnimationFrame) {
        window.requestAnimationFrame(() => this.syncVisibleLayers(m));
      }
    });
    onBus("pagechanging", (e) => handlePageChanging(this, m, e && e.pageNumber));
    onBus("pagesinit", () => {
      m.pendingJump = null;
      m.renderedPages.clear();
      m.layeredPages.clear();
      this.clearOverlays(m);
      this.closeNoteEditor(m);
      closeSelectionPopover(m);
      handlePagesInit(this, m);
      this.renderAll(m);
      this.refreshSidebars();
    });

    const selScope = m.viewerContainer || m.pdfViewerEl || m.container;
    if (selScope) {
      onDom(selScope, "pointerup", (e) => this.onViewerSelectionUp(m, e), true);
      onDom(selScope, "mouseup", (e) => this.onViewerSelectionUp(m, e), true);
      onDom(selScope, "keyup", (event) => this.cacheLiveSelectionForMount(m, event));
    }

    if (m.viewerContainer) {
      onDom(m.viewerContainer, "mousedown", (e) => {
        m.downX = e.clientX;
        m.downY = e.clientY;
        const snap = this.readSelection(m);
        if (snap) m.selectionCache = snap;
      });
      onDom(m.viewerContainer, "contextmenu", () => {
        if (m.ui.popover) closeSelectionPopover(m);
      });
      onDom(m.viewerContainer, "click", (e) => this.onViewerClick(m, e));
    }

    this.hookDocument(container.ownerDocument);
    this.applyPaperClass(m);
    this.applyModeClass(m);
    this.renderAll(m);
    this.refreshSidebars();
    return m;
  }

  teardown(m) {
    for (const fn of m.cleanups) {
      try {
        fn();
      } catch (_e) {
        /* ignore */
      }
    }
    m.cleanups = [];
    m.pendingJump = null;
    if (m.ui.toolbarObserver) {
      m.ui.toolbarObserver.disconnect();
      m.ui.toolbarObserver = null;
    }
    this.clearOverlays(m);
    this.closeNoteEditor(m);
    closeSelectionPopover(m);
    if (m.ui.tbStrip) m.ui.tbStrip.remove();
    m.container.classList.remove(
      "pdf-studio-paper-sepia",
      "pdf-studio-paper-dark",
      "pdf-studio-mode-select",
      "pdf-studio-mode-highlight",
      "pdf-studio-mode-underline",
      "pdf-studio-mode-note",
      "pdf-studio-mode-eraser"
    );
  }

  /* ---------------- overlay rendering ---------------- */

  pageDiv(m, pageNumber) {
    return m.pdfViewerEl ? m.pdfViewerEl.querySelector(`.page[data-page-number="${pageNumber}"]`) : null;
  }

  renderAll(m) {
    m.renderedPages.clear();
    m.renderVersion = (m.renderVersion || 1) + 1;
    const items = this.peek(this.pathOf(m));
    if (!items.length && !m.hasLayers) return;
    const pages = new Set(items.map((a) => a.page));
    if (m.hasLayers && m.pdfViewerEl) {
      m.pdfViewerEl.querySelectorAll(".pdf-studio-layer").forEach((layer) => {
        const p = layer.parentElement && Number(layer.parentElement.dataset.pageNumber);
        if (p) pages.add(p);
      });
    }
    for (const p of pages) this.renderPage(m, p);
  }

  clearOverlays(m) {
    m.renderedPages.clear();
    m.layeredPages.clear();
    if (!m.hasLayers) return;
    m.hasLayers = false;
    if (m.pdfViewerEl) m.pdfViewerEl.querySelectorAll(".pdf-studio-layer").forEach((n) => n.remove());
  }

  getPageReferenceBox(pageEl) {
    if (!pageEl) return null;
    const pageRect = pageEl.getBoundingClientRect();
    const innerW = pageEl.clientWidth || pageRect.width;
    const innerH = pageEl.clientHeight || pageRect.height;
    const pageOriginX = pageRect.left + (pageEl.clientLeft || 0);
    const pageOriginY = pageRect.top + (pageEl.clientTop || 0);
    const refEl =
      pageEl.querySelector(":scope > .textLayer") ||
      pageEl.querySelector(":scope > .canvasWrapper") ||
      pageEl;
    const refRect = refEl.getBoundingClientRect();
    const hasRefBox = refRect && refRect.width > 0 && refRect.height > 0;
    return {
      ox: hasRefBox ? refRect.left : pageOriginX,
      oy: hasRefBox ? refRect.top : pageOriginY,
      w: hasRefBox ? refRect.width : innerW,
      h: hasRefBox ? refRect.height : innerH,
      pageOriginX,
      pageOriginY,
      innerW,
      innerH
    };
  }

  syncLayerBounds(layer, pageEl) {
    if (!layer || !pageEl) return;
    const box = this.getPageReferenceBox(pageEl);
    if (!box || box.innerW <= 0 || box.innerH <= 0 || box.w <= 0 || box.h <= 0) return;
    const leftPct = ((box.ox - box.pageOriginX) / box.innerW) * 100;
    const topPct = ((box.oy - box.pageOriginY) / box.innerH) * 100;
    const widthPct = (box.w / box.innerW) * 100;
    const heightPct = (box.h / box.innerH) * 100;
    layer.style.left = `${leftPct.toFixed(4)}%`;
    layer.style.top = `${topPct.toFixed(4)}%`;
    layer.style.width = `${widthPct.toFixed(4)}%`;
    layer.style.height = `${heightPct.toFixed(4)}%`;
  }

  syncVisibleLayers(m) {
    if (!m || !m.pdfViewerEl || !m.hasLayers) return;
    m.pdfViewerEl.querySelectorAll(".pdf-studio-layer").forEach((layer) => {
      if (layer.parentElement) this.syncLayerBounds(layer, layer.parentElement);
    });
  }

  getAnnotatedPageSet(path, items) {
    if (this._pageSetPath === path && this._pageSetItems === items && this._pageSetLen === items.length && this._pageSet) {
      return this._pageSet;
    }
    const set = new Set();
    for (let i = 0; i < items.length; i++) set.add(items[i].page);
    this._pageSetPath = path;
    this._pageSetItems = items;
    this._pageSetLen = items.length;
    this._pageSet = set;
    return set;
  }

  renderPage(m, pageNumber, div) {
    const path = this.pathOf(m);
    const allDocItems = this.peek(path);
    if (!allDocItems.length && !m.hasLayers) return;
    const pageSet = this.getAnnotatedPageSet(path, allDocItems);
    if (!pageSet.has(pageNumber) && !m.layeredPages.has(pageNumber)) return;

    const pageEl = div || this.pageDiv(m, pageNumber);
    if (!pageEl) return;
    const items = pageSet.has(pageNumber) ? allDocItems.filter((a) => a.page === pageNumber) : [];
    let layer = pageEl.querySelector(":scope > .pdf-studio-layer");
    if (!items.length) {
      if (layer) layer.remove();
      m.layeredPages.delete(pageNumber);
      m.renderedPages.delete(pageNumber);
      return;
    }

    const pulsing = this.pulse && this.pulse.until > Date.now() ? this.pulse.id : null;
    const ver = String(m.renderVersion || 1);
    if (!pulsing && m.renderedPages.has(pageNumber) && layer && layer.dataset.ver === ver) {
      if (layer !== pageEl.lastElementChild) pageEl.appendChild(layer);
      this.syncLayerBounds(layer, pageEl);
      return;
    }

    m.hasLayers = true;
    if (!layer) layer = h("div", { cls: "pdf-studio-layer" });
    if (layer !== pageEl.lastElementChild) pageEl.appendChild(layer);

    const doc = m.container.ownerDocument;
    const frag = doc.createDocumentFragment();
    for (const a of items) {
      const type = a.type === "underline" ? "underline" : "highlight";
      const opacity = type === "underline" ? Math.min(1, (a.opacity || 0.4) + 0.45) : a.opacity || 0.4;
      const markBg = hexToRgba(a.color, opacity);
      const markBgDark = hexToRgba(a.color, Math.min(0.65, opacity * 0.9));
      for (const r of a.rects) {
        const mark = h("div", {
          cls: `pdf-studio-mark is-${type}${a.note ? " has-note" : ""}${pulsing === a.id ? " is-pulsing" : ""}`,
          data: { id: a.id },
          style: {
            left: `${(r.left * 100).toFixed(4)}%`,
            top: `${(r.top * 100).toFixed(4)}%`,
            width: `${(r.width * 100).toFixed(4)}%`,
            height: `${(r.height * 100).toFixed(4)}%`,
            "--pdf-studio-color": a.color,
            "--pdf-studio-opacity": String(opacity),
            "--pdf-studio-mark-bg": markBg,
            "--pdf-studio-mark-bg-dark": markBgDark
          }
        });
        frag.appendChild(mark);
      }
      if (a.note && a.rects.length) {
        const last = a.rects.reduce(
          (best, r) => (r.top > best.top + 0.002 || (Math.abs(r.top - best.top) <= 0.002 && r.left > best.left) ? r : best),
          a.rects[0]
        );
        const obsLabel = observationMeta(a.observationType).label;
        const pin = h("button", {
          cls: `pdf-studio-pin${pulsing === a.id ? " is-pulsing" : ""}`,
          icon: ["note", 12],
          label: `${obsLabel}: ${normalizeSpace(a.note).slice(0, 80)}`,
          data: { id: a.id },
          style: {
            left: `${(Math.min(0.97, last.left + last.width) * 100).toFixed(4)}%`,
            top: `${(last.top * 100).toFixed(4)}%`,
            "--pdf-studio-color": a.color
          }
        });
        frag.appendChild(pin);
      }
    }
    layer.dataset.ver = ver;
    layer.replaceChildren(frag);
    this.syncLayerBounds(layer, pageEl);
    m.renderedPages.add(pageNumber);
    m.layeredPages.add(pageNumber);
  }

  refreshPages(path, pages) {
    this._pageSetPath = null;
    const unique = Array.from(new Set(pages));
    for (const m of this.mounts.values()) {
      if (this.pathOf(m) !== path) continue;
      m.renderVersion = (m.renderVersion || 1) + 1;
      for (const p of unique) {
        m.renderedPages.delete(p);
        this.renderPage(m, p);
      }
    }
  }

  /* ---------------- selection capture ---------------- */

  readSelection(m) {
    const sel = m.container.ownerDocument.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    return this.snapshotRange(m, sel.getRangeAt(0));
  }

  snapshotRange(m, range) {
    const fullText = normalizeSpace(range.toString());
    if (!fullText || !m.pdfViewerEl) return null;
    const doc = m.container.ownerDocument;
    let root = range.commonAncestorContainer;
    if (root.nodeType !== 1) root = root.parentNode;
    if (!root || !m.pdfViewerEl.contains(root)) return null;

    const rangeRect = range.getBoundingClientRect ? range.getBoundingClientRect() : null;
    const pages = new Map();
    const sub = doc.createRange();
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!range.intersectsNode(node)) continue;
      const span = node.parentElement;
      if (!span || !span.closest(".textLayer")) continue;
      const pageEl = span.closest(".page");
      const pageNumber = pageEl ? Number(pageEl.dataset.pageNumber) : 0;
      if (!pageNumber) continue;
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;
      if (end <= start) continue;
      sub.setStart(node, start);
      sub.setEnd(node, end);
      let entry = pages.get(pageNumber);
      if (!entry) {
        const box = this.getPageReferenceBox(pageEl);
        entry = {
          page: pageNumber,
          ox: box.ox,
          oy: box.oy,
          w: box.w,
          h: box.h,
          boxes: [],
          text: []
        };
        pages.set(pageNumber, entry);
      }
      entry.text.push(node.data.slice(start, end));
      for (const r of sub.getClientRects()) {
        if (r.width >= 0.5 && r.height >= 0.5) entry.boxes.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
      }
    }
    if (sub.detach) sub.detach();

    const out = [];
    for (const e of pages.values()) {
      if (!e.boxes.length || e.w <= 0 || e.h <= 0) continue;
      const rects = mergeLineBoxes(e.boxes).map((b) => ({
        left: round5((b.l - e.ox) / e.w),
        top: round5((b.t - e.oy) / e.h),
        width: round5((b.r - b.l) / e.w),
        height: round5((b.b - b.t) / e.h)
      }));
      out.push({ page: e.page, rects, text: pages.size === 1 ? fullText : normalizeSpace(e.text.join(" ")) });
    }
    if (!out.length) return null;
    out.sort((a, b) => a.page - b.page);

    let anchorRect = null;
    const allBoxes = Array.from(pages.values()).flatMap((p) => p.boxes);
    if (allBoxes.length) {
      anchorRect = {
        left: Math.min(...allBoxes.map((b) => b.l)),
        top: Math.min(...allBoxes.map((b) => b.t)),
        right: Math.max(...allBoxes.map((b) => b.r)),
        bottom: Math.max(...allBoxes.map((b) => b.b))
      };
    } else if (rangeRect && rangeRect.width > 0) {
      anchorRect = {
        left: rangeRect.left,
        top: rangeRect.top,
        right: rangeRect.right,
        bottom: rangeRect.bottom
      };
    }

    const anchorRange = typeof range.cloneRange === "function" ? range.cloneRange() : null;
    return { text: fullText, pages: out, anchorRect, anchorRange, at: Date.now() };
  }

  cacheLiveSelectionForMount(m, event) {
    if (!m || !m.container) return;
    const selection = m.container.ownerDocument.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    if (!shouldCacheLiveSelection(event, m.pdfViewerEl, selection)) return;
    const snap = this.snapshotRange(m, selection.getRangeAt(0));
    if (snap) m.selectionCache = snap;
  }

  cacheLiveSelections(event) {
    for (const m of this.mounts.values()) this.cacheLiveSelectionForMount(m, event);
  }

  freshCache(m) {
    const c = m.selectionCache;
    return c && Date.now() - c.at < CACHE_TTL_MS ? c : null;
  }

  clearSelection(m) {
    const sel = m.container.ownerDocument.getSelection();
    if (sel) sel.removeAllRanges();
  }

  onViewerSelectionUp(m, e) {
    if (!m || (e && e.button === 2)) return;
    const target = e && e.target;
    if (
      target &&
      target.closest &&
      target.closest(".pdf-studio-popover, .pdf-studio-note-editor, .kasturi-sidebar-root, .pdf-toolbar, button, input, textarea, select")
    ) {
      return;
    }
    const doc = m.container && m.container.ownerDocument;
    const sel = doc && doc.getSelection ? doc.getSelection() : null;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const now = Date.now();
    if (e && target === m._lastUpTarget && now - (m._lastUpAt || 0) < 50 && e.type !== m._lastUpType) return;
    m._lastUpAt = now;
    m._lastUpTarget = target;
    m._lastUpType = e ? e.type : "";
    window.setTimeout(() => {
      const snap = this.readSelection(m);
      if (!snap) return;
      m.selectionCache = snap;
      if (ANNOTATING_MODES.includes(this.toolMode)) {
        this.applySnapshot(m, snap, this.toolMode);
      } else if (this.toolMode === "select" && this.settings.enableSelectionPopover) {
        openSelectionPopover(this, m, snap);
      }
    }, 0);
  }

  onViewerClick(m, e) {
    if (e.target.closest && e.target.closest(".pdf-studio-popover")) return;
    const pin = e.target.closest && e.target.closest(".pdf-studio-pin");
    if (pin) {
      e.preventDefault();
      e.stopPropagation();
      closeSelectionPopover(m);
      this.openNoteEditor(m, pin.dataset.id);
      return;
    }
    const mark = e.target.closest && e.target.closest(".pdf-studio-mark");
    if (mark && this.toolMode === "eraser") {
      e.preventDefault();
      e.stopPropagation();
      this.removeAnnotations(m, [mark.dataset.id]);
      return;
    }
    const moved = Math.hypot(e.clientX - m.downX, e.clientY - m.downY);
    const sel = m.container.ownerDocument.getSelection();
    const collapsed = !sel || sel.isCollapsed;
    if (moved < 4 && collapsed && m.ui.popover) closeSelectionPopover(m);
  }

  openSelectionPopoverForCurrent(m, opts = {}) {
    const snap = this.readSelection(m) || this.freshCache(m);
    if (!snap) {
      new Notice("Select text in the PDF first");
      return null;
    }
    return openSelectionPopover(this, m, snap, opts);
  }

  closeNoteEditor(m) {
    closeNoteEditor(m);
    if (m && m.editingId) m.editingId = null;
  }

  openNoteEditor(m, id) {
    openNoteEditor(this, m, id);
  }

  /* ---------------- annotation operations ---------------- */

  applyAction(m, type, opts = {}) {
    const snap = this.readSelection(m) || this.freshCache(m);
    if (!snap) {
      new Notice("Select text in the PDF first");
      return null;
    }
    return this.applySnapshot(m, snap, type, opts);
  }

  applySnapshot(m, snap, type, opts = {}) {
    const path = this.pathOf(m);
    if (!path) return null;
    const now = Date.now();
    const color = opts.color || this.settings.color;
    const note = opts.note ? String(opts.note).trim() : "";
    const tags = Array.isArray(opts.tags) ? opts.tags.slice() : [];
    const observationType = normalizeObservationType(opts.observationType || "note");
    const items = snap.pages.map((p, idx) => ({
      id: uid(),
      page: p.page,
      type: type === "underline" ? "underline" : "highlight",
      color,
      opacity: this.settings.opacity,
      rects: p.rects,
      selectedText: p.text,
      note: idx === snap.pages.length - 1 ? note : "",
      tags: idx === snap.pages.length - 1 ? tags.slice() : [],
      observationType: idx === snap.pages.length - 1 ? observationType : "note",
      createdAt: now,
      updatedAt: now
    }));
    this.list(path).push(...items);
    ensureLibraryEntry(this, path, (m.viewer && m.viewer.pagesCount) || 0);
    if (this.store.library[path].status === "unread") {
      this.store.library[path].status = "reading";
    }
    this.store.library[path].lastReadAt = now;
    this.pushUndo({ kind: "add", path, items: clone(items) });
    this.touchRecent(color);
    this.clearSelection(m);
    m.selectionCache = null;
    this.scheduleSave();
    scheduleNoteSync(this, path);
    this.refreshPages(path, items.map((i) => i.page));
    this.refreshDrawer(m);
    if (type === "note" || opts.openNote) this.openNoteEditor(m, items[items.length - 1].id);
    return items;
  }

  removeAnnotations(m, ids) {
    const path = this.pathOf(m);
    if (!path) return 0;
    const idSet = new Set(ids);
    const removed = this.peek(path).filter((a) => idSet.has(a.id));
    if (!removed.length) return 0;
    this.store.annotations[path] = this.peek(path).filter((a) => !idSet.has(a.id));
    this.pushUndo({ kind: "remove", path, items: clone(removed) });
    if (m.editingId && idSet.has(m.editingId)) this.closeNoteEditor(m);
    this.scheduleSave();
    scheduleNoteSync(this, path);
    this.refreshPages(path, removed.map((a) => a.page));
    this.refreshDrawer(m);
    return removed.length;
  }

  clearCurrentPage(m) {
    const page = m.viewer.currentPageNumber;
    const ids = this.peek(this.pathOf(m))
      .filter((a) => a.page === page)
      .map((a) => a.id);
    if (!ids.length) {
      new Notice(`No annotations on page ${page}`);
      return 0;
    }
    const n = this.removeAnnotations(m, ids);
    new Notice(`Cleared ${n} annotation(s) on page ${page}`);
    return n;
  }

  saveNote(m, id, text, tags, observationType) {
    const path = this.pathOf(m);
    const a = this.find(path, id);
    if (!a) return;
    const nextNote = String(text || "").trim();
    const nextTags = tags !== undefined ? parseTags(tags) : a.tags || [];
    const nextObs = observationType !== undefined ? normalizeObservationType(observationType) : normalizeObservationType(a.observationType);
    const tagsChanged = JSON.stringify(nextTags) !== JSON.stringify(a.tags || []);
    const obsChanged = nextObs !== normalizeObservationType(a.observationType);
    if (nextNote !== a.note || tagsChanged || obsChanged) {
      this.pushUndo({
        kind: "update",
        path,
        id,
        before: { note: a.note, tags: clone(a.tags || []), observationType: normalizeObservationType(a.observationType) },
        after: { note: nextNote, tags: clone(nextTags), observationType: nextObs }
      });
      a.note = nextNote;
      a.tags = nextTags;
      a.observationType = nextObs;
      a.updatedAt = Date.now();
      this.scheduleSave();
      scheduleNoteSync(this, path);
      this.refreshPages(path, [a.page]);
      this.refreshDrawer(m);
    }
    this.closeNoteEditor(m);
  }

  pushUndo(op) {
    this.undoStack.push(op);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
  }

  applyOp(op, inverse) {
    const pages = [];
    const addItems = (items) => {
      const list = this.list(op.path);
      for (const it of items) {
        if (!list.some((a) => a.id === it.id)) list.push(clone(it));
        pages.push(it.page);
      }
    };
    const removeItems = (items) => {
      const ids = new Set(items.map((i) => i.id));
      for (const i of items) pages.push(i.page);
      this.store.annotations[op.path] = this.peek(op.path).filter((a) => !ids.has(a.id));
    };
    if (op.kind === "add") {
      if (inverse) removeItems(op.items);
      else addItems(op.items);
    } else if (op.kind === "remove") {
      if (inverse) addItems(op.items);
      else removeItems(op.items);
    } else if (op.kind === "update") {
      const a = this.find(op.path, op.id);
      if (a) {
        const snap = inverse ? op.before : op.after;
        if (typeof snap === "object") {
          a.note = snap.note || "";
          a.tags = clone(snap.tags || []);
          a.observationType = normalizeObservationType(snap.observationType);
        } else {
          a.note = snap;
        }
        a.updatedAt = Date.now();
        pages.push(a.page);
      }
    }
    this.scheduleSave();
    scheduleNoteSync(this, op.path);
    this.refreshPages(op.path, pages);
    this.refreshAll();
  }

  undo() {
    const op = this.undoStack.pop();
    if (!op) return;
    this.redoStack.push(op);
    this.applyOp(op, true);
  }

  redo() {
    const op = this.redoStack.pop();
    if (!op) return;
    this.undoStack.push(op);
    this.applyOp(op, false);
  }

  onKeyDown(e) {
    const mod = e.ctrlKey || e.metaKey;
    const tag = e.target && e.target.tagName;
    if (tag === "TEXTAREA" || tag === "INPUT" || (e.target && e.target.isContentEditable)) return;
    const m = this.activeMount();
    if (!m) return;
    const active = m.container.ownerDocument.activeElement;
    const inLeaf = m.container.contains(e.target) || (active && m.container.contains(active));
    if (!inLeaf) return;
    if (e.key === "Escape") {
      if (m.ui.popover) {
        closeSelectionPopover(m);
        e.preventDefault();
        return;
      }
      if (m.ui.noteEditor) {
        this.closeNoteEditor(m);
        e.preventDefault();
        return;
      }
      if (this.toolMode !== "select") {
        this.setMode("select");
        e.preventDefault();
      }
      return;
    }
    if (!mod) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) {
      e.preventDefault();
      this.undo();
    } else if (k === "y" || (k === "z" && e.shiftKey)) {
      e.preventDefault();
      this.redo();
    }
  }

  /* ---------------- settings & theme helpers ---------------- */

  touchRecent(color) {
    const list = (this.settings.recentColors || []).filter((c) => c.toLowerCase() !== color.toLowerCase());
    list.unshift(color);
    this.settings.recentColors = list.slice(0, 6);
  }

  setMode(mode) {
    this.toolMode = mode;
    for (const m of this.mounts.values()) this.applyModeClass(m);
    this.refreshSidebars();
  }

  applyModeClass(m) {
    for (const mode of ["select", ...ANNOTATING_MODES, "eraser"]) {
      m.container.classList.toggle(`pdf-studio-mode-${mode}`, this.toolMode === mode);
    }
  }

  setColor(hex) {
    this.settings.color = hex;
    this.touchRecent(hex);
    this.scheduleSave();
    this.refreshAll();
  }

  setOpacity(value) {
    this.settings.opacity = Math.min(0.75, Math.max(0.2, Math.round(value * 100) / 100));
    this.scheduleSave();
    this.refreshAll();
  }

  setPaper(mode) {
    this.settings.paperMode = mode;
    for (const m of this.mounts.values()) {
      this.applyPaperClass(m);
      if (m.ui.tbPaperBtn) {
        m.ui.tbPaperBtn.replaceChildren(h("span", { text: mode === "default" ? "Paper" : mode }));
      }
    }
    this.scheduleSave();
    this.refreshAll();
  }

  applyPaperClass(m) {
    m.container.classList.toggle("pdf-studio-paper-sepia", this.settings.paperMode === "sepia");
    m.container.classList.toggle("pdf-studio-paper-dark", this.settings.paperMode === "dark");
  }

  async copyText(text) {
    this.lastCopied = text;
    try {
      await navigator.clipboard.writeText(text);
    } catch (_e) {
      /* clipboard unavailable */
    }
  }

  copySelection(m, style) {
    const snap = this.readSelection(m) || this.freshCache(m);
    const path = this.pathOf(m);
    if (!snap || !path) {
      new Notice("Select text in the PDF first");
      return null;
    }
    const page = snap.pages[0].page;
    const link = `[[${path}#page=${page}|p. ${page}]]`;
    const text = style === "callout" ? `> [!quote] ${link}\n> ${snap.text}` : `> ${snap.text}\n>\n> — ${link}`;
    this.copyText(text);
    new Notice(style === "callout" ? "Copied as callout" : "Copied as quote");
    return text;
  }

  sortedAnnotations(path) {
    return this.peek(path)
      .slice()
      .sort((a, b) => a.page - b.page || (a.rects[0] ? a.rects[0].top : 0) - (b.rects[0] ? b.rects[0].top : 0));
  }

  async exportMarkdown(m) {
    const file = m.leaf.view && m.leaf.view.file;
    if (!file) return null;
    const { markdown, count } = buildMarkdown(this, file);
    if (!count) {
      new Notice("No annotations to export yet");
      return null;
    }
    const target = await syncCompanionNote(this, file.path);
    await this.copyText(markdown);
    new Notice(`Synced ${count} annotation(s) to ${target}`);
    return target;
  }

  onModeClick(m, mode) {
    if (ANNOTATING_MODES.includes(mode)) {
      const snap = this.readSelection(m) || this.freshCache(m);
      if (snap) {
        if (mode === "note") {
          openSelectionPopover(this, m, snap, { expanded: true, focusNote: true });
          return;
        }
        this.applySnapshot(m, snap, mode);
        this.setMode(mode);
        return;
      }
    }
    this.setMode(mode);
  }

  onSwatchClick(m, hex) {
    this.setColor(hex);
    if (this.toolMode === "select") {
      const snap = this.readSelection(m) || this.freshCache(m);
      if (snap) this.applySnapshot(m, snap, "highlight");
    }
  }

  refreshDrawer(m) {
    if (m && m.ui && m.ui.tbColorDot) m.ui.tbColorDot.style.setProperty("--pdf-studio-color", this.settings.color);
    this.refreshSidebars();
  }

  refreshAll() {
    for (const m of this.mounts.values()) {
      if (m.ui.tbColorDot) m.ui.tbColorDot.style.setProperty("--pdf-studio-color", this.settings.color);
    }
    this.refreshSidebars();
  }

  refreshDrawerLibrary() {
    this.refreshSidebars();
  }

  /* ---------------- navigation ---------------- */

  triggerPulse(m, id, pageNumber) {
    if (this.pulseTimer) window.clearTimeout(this.pulseTimer);
    this.pulse = { id, until: Date.now() + 2000 };
    this.renderPage(m, pageNumber);
    this.pulseTimer = window.setTimeout(() => {
      this.pulseTimer = null;
      if (this.pulse && this.pulse.id === id) this.pulse = null;
      this.renderPage(m, pageNumber);
    }, 2100);
  }

  jumpTo(m, id) {
    const a = this.find(this.pathOf(m), id);
    if (!a) return;
    m.pendingJump = { id, page: a.page, until: Date.now() + 6000 };
    if (m.viewer && m.viewer.scrollPageIntoView) {
      m.viewer.scrollPageIntoView({ pageNumber: a.page });
    } else if (m.viewer) {
      m.viewer.currentPageNumber = a.page;
    }
    this.triggerPulse(m, id, a.page);
    const pageEl = this.pageDiv(m, a.page);
    const mark = pageEl && pageEl.querySelector(`.pdf-studio-mark[data-id="${id}"]`);
    if (mark) {
      m.pendingJump = null;
      if (mark.scrollIntoView) mark.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }
}

class PdfStudioSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Annotations")
      .setDesc("Right sidebar dock, two-tier selection popover, research observations, and local-first sidecar storage.")
      .setHeading();

    new Setting(containerEl)
      .setName("Default highlight color")
      .setDesc("Color selected for new highlights, underlines, and note anchors.")
      .addDropdown((dd) => {
        for (const p of PALETTE) dd.addOption(p.hex, `${p.name} (${p.hex})`);
        dd.setValue(this.plugin.settings.color).onChange((val) => this.plugin.setColor(val));
      });

    new Setting(containerEl)
      .setName("Default opacity")
      .setDesc("Highlight overlay opacity (20%–75%).")
      .addSlider((sl) =>
        sl
          .setLimits(20, 75, 1)
          .setValue(Math.round(this.plugin.settings.opacity * 100))
          .setDynamicTooltip()
          .onChange((val) => this.plugin.setOpacity(val / 100))
      );

    new Setting(containerEl)
      .setName("Default PDF paper mode")
      .setDesc("Apply CSS filtering strictly to the PDF page canvas without altering annotations.")
      .addDropdown((dd) =>
        dd
          .addOption("default", "Default")
          .addOption("sepia", "Warm sepia")
          .addOption("dark", "Dark inverted")
          .setValue(this.plugin.settings.paperMode)
          .onChange((val) => this.plugin.setPaper(val))
      );

    new Setting(containerEl)
      .setName("Floating selection capsule")
      .setDesc("Show the ultra-compact two-tier floating capsule when selecting PDF text in Select mode.")
      .addToggle((tg) =>
        tg.setValue(Boolean(this.plugin.settings.enableSelectionPopover)).onChange((val) => {
          this.plugin.settings.enableSelectionPopover = val;
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Quick-tag chips")
      .setDesc("Comma-separated 1-click tag chips shown in the expanded observation popover.")
      .addText((tx) =>
        tx.setValue((this.plugin.settings.quickTagChips || DEFAULT_QUICK_TAGS).join(", ")).onChange((val) => {
          const parsed = parseTags(val);
          this.plugin.settings.quickTagChips = parsed.length ? parsed : DEFAULT_QUICK_TAGS.slice();
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Auto-register right sidebar view")
      .setDesc("Keep the studio view docked inside Obsidian's right sidebar alongside Backlinks, Outlinks, and Properties.")
      .addToggle((tg) =>
        tg.setValue(Boolean(this.plugin.settings.autoOpenDrawer)).onChange((val) => {
          this.plugin.settings.autoOpenDrawer = val;
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Library and exports")
      .setHeading();

    new Setting(containerEl)
      .setName("Auto-resume at last read page")
      .setDesc("Restore saved reading page automatically when reopening a PDF offline.")
      .addToggle((tg) =>
        tg.setValue(Boolean(this.plugin.settings.autoResumeReading)).onChange((val) => {
          this.plugin.settings.autoResumeReading = val;
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Live companion Markdown note sync")
      .setDesc("Sync highlights, observations, and progress into fenced blocks inside vault Markdown notes without reloading PDFs.")
      .addToggle((tg) =>
        tg.setValue(Boolean(this.plugin.settings.syncCompanionNotes)).onChange((val) => {
          this.plugin.settings.syncCompanionNotes = val;
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Companion notes folder")
      .setDesc("Vault folder where synced book/paper Markdown notes are stored.")
      .addText((tx) =>
        tx.setValue(this.plugin.settings.libraryNotesFolder || "Library/Notes").onChange((val) => {
          this.plugin.settings.libraryNotesFolder = normalizeSpace(val).replace(/^\/+|\/+$/g, "") || "Library/Notes";
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Research deliverables folder")
      .setDesc("Vault folder for exported synthesis matrices, study flashcards, and annotated bibliographies.")
      .addText((tx) =>
        tx.setValue(this.plugin.settings.deliverablesFolder || "Library/Deliverables").onChange((val) => {
          this.plugin.settings.deliverablesFolder = normalizeSpace(val).replace(/^\/+|\/+$/g, "") || "Library/Deliverables";
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Shareables export folder")
      .setDesc("Vault folder for exported PNG share cards and GitHub profile README SVG cards.")
      .addText((tx) =>
        tx.setValue(this.plugin.settings.shareablesFolder || "Attachments/Shareables").onChange((val) => {
          this.plugin.settings.shareablesFolder = normalizeSpace(val).replace(/^\/+|\/+$/g, "") || "Attachments/Shareables";
          this.plugin.scheduleSave();
        })
      );

    const orphanCount = Object.keys(this.plugin.store.annotations).filter(
      (p) => !this.app.vault.getAbstractFileByPath(p)
    ).length;

    new Setting(containerEl)
      .setName("Sidecar annotation maintenance")
      .setDesc(
        orphanCount > 0
          ? `Found ${orphanCount} orphaned PDF entry(s) whose files no longer exist in the vault.`
          : "All stored sidecar annotation paths match files currently in your vault."
      )
      .addButton((btn) =>
        btn.setButtonText(`Prune orphans (${orphanCount})`).onClick(() => {
          const n = this.plugin.pruneOrphans();
          new Notice(n > 0 ? `Removed ${n} orphaned PDF annotation entry(s)` : "No orphaned entries found");
          this.display();
        })
      );

    new Setting(containerEl)
      .setName("Reset defaults")
      .setDesc("Restore default settings without deleting saved annotations or library progress.")
      .addButton((btn) =>
        btn
          .setWarning()
          .setButtonText("Reset settings")
          .onClick(() => {
            Object.assign(this.plugin.settings, clone(DEFAULT_SETTINGS));
            this.plugin.setPaper(this.plugin.settings.paperMode);
            this.plugin.refreshAll();
            new Notice("Reset settings to defaults");
            this.display();
          })
      );
  }
}

module.exports = PdfStudioPlugin;
