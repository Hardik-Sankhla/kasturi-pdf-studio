"use strict";
/*
 * Kasturi Research & PDF Studio — Unified Plugin Entrypoint (MIT License)
 * Made with ❤️ & 🌸 by Hardik Sankhla (https://github.com/Hardik-Sankhla)
 *
 * Clean-room modular architecture: zero-reload PDF overlays, floating selection popover,
 * structured research observations, offline reading tracker, two-way fenced Markdown sync,
 * 1-click research deliverable exporters, and Social / GitHub Profile shareable studio.
 */
import { Plugin, PluginSettingTab, Setting, Notice } from "obsidian";
import {
  ANNOTATING_MODES,
  CACHE_TTL_MS,
  DEFAULT_QUICK_TAGS,
  DEFAULT_SETTINGS,
  LIBRARY_STATUSES,
  MAX_HISTORY,
  OBSERVATION_TYPES,
  PALETTE,
  SAVE_DEBOUNCE_MS,
  clone,
  colorName,
  createIconEl,
  h,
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
  buildFencedAnnotations,
  defaultLibraryEntry,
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

class PdfStudioPlugin extends Plugin {
  async onload() {
    this.store = migrateStore((await this.loadData()) || {});
    this.settings = this.store.settings;
    this.toolMode = "select";
    this.undoStack = [];
    this.redoStack = [];
    this.mounts = new Map();
    this.hookedDocs = new WeakSet();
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

    const ensure = () => this.ensureMounts();
    const ws = this.app.workspace;
    this.registerEvent(ws.on("layout-change", ensure));
    this.registerEvent(ws.on("active-leaf-change", ensure));
    this.registerEvent(ws.on("file-open", ensure));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => this.onRename(file, oldPath)));
    this.registerEvent(this.app.vault.on("delete", (file) => this.onDelete(file)));
    this.registerEvent(this.app.metadataCache.on("changed", (file) => handleMetadataChanged(this, file)));
    this.hookDocument(activeDocument);
    this.registerCommands();
    this.addSettingTab(new PdfStudioSettingTab(this.app, this));

    // Bounded safety net for late-mounted .pdf-container elements.
    this.registerInterval(window.setInterval(ensure, 1000));
    // Idle-aware reading time ticker (30s granularity).
    this.registerInterval(window.setInterval(() => tickReadingTime(this), 30000));
    ws.onLayoutReady(ensure);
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
    this.registerDomEvent(doc, "pointerup", (e) => this.onDocumentSelectionUp(e), true);
    this.registerDomEvent(doc, "mouseup", (e) => this.onDocumentSelectionUp(e), true);
    this.registerDomEvent(doc, "keyup", () => this.cacheLiveSelections());
  }

  onunload() {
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

  /* ---------------- persistence & library delegation ---------------- */

  scheduleSave() {
    if (this.saveTimer) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.saveData(this.store);
    }, SAVE_DEBOUNCE_MS);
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
    if (target) await this.app.workspace.openLinkText(target, "", "split");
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

  openShareableModal(opts = {}) {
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
        if (this.pathOf(m) === file.path) {
          this.renderAll(m);
          this.renderNotes(m);
          this.refreshDrawerLibrary(m);
        }
      }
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
    if (changed) this.scheduleSave();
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

  activeMount() {
    this.ensureMounts();
    const leaf = this.app.workspace.activeLeaf;
    if (leaf && this.mounts.has(leaf)) return this.mounts.get(leaf);
    const pdfLeaf = this.app.workspace.getLeavesOfType("pdf")[0];
    return (pdfLeaf && this.mounts.get(pdfLeaf)) || null;
  }

  registerCommands() {
    const withPdf = (fn) => (checking) => {
      const m = this.activeMount();
      if (!m) return false;
      if (!checking) fn(m);
      return true;
    };
    this.addCommand({
      id: "toggle-drawer",
      name: "Toggle Research & PDF Studio drawer",
      checkCallback: withPdf((m) => this.toggleDrawer(m))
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
      checkCallback: withPdf((m) => this.openSelectionPopoverForCurrent(m, { focusNote: true }))
    });
    this.addCommand({
      id: "cycle-paper-mode",
      name: "Cycle PDF paper mode (Default / Sepia / Dark)",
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
      name: "Kasturi Library: Open companion Markdown note",
      checkCallback: withPdf((m) => this.openCompanionNote(this.pathOf(m)))
    });
    this.addCommand({
      id: "search-all-highlights",
      name: "Kasturi Library: Search all highlights, observations & tags",
      callback: () => new HighlightSearchModal(this.app, this).open()
    });
    this.addCommand({
      id: "scan-vault-pdfs",
      name: "Kasturi Library: Index all vault PDFs",
      callback: async () => {
        const n = await scanVaultPdfs(this);
        new Notice(n > 0 ? `Indexed ${n} new PDF(s) into Kasturi Library` : "All vault PDFs are already indexed");
      }
    });
    this.addCommand({
      id: "export-synthesis-matrix",
      name: "Kasturi Research: Export Literature Synthesis Matrix (.md)",
      callback: () => void exportSynthesisMatrix(this)
    });
    this.addCommand({
      id: "export-study-flashcards",
      name: "Kasturi Research: Export Study Flashcards Pack (.md)",
      callback: () => void exportStudyFlashcards(this)
    });
    this.addCommand({
      id: "export-annotated-bibliography",
      name: "Kasturi Research: Export Annotated Bibliography Dossier (.md)",
      callback: () => void exportAnnotatedBibliography(this)
    });
    this.addCommand({
      id: "open-shareable-studio",
      name: "Kasturi: Open Shareable Card & GitHub README Studio",
      callback: () => this.openShareableModal()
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
    await this.app.workspace.openLinkText(pageNumber > 1 ? `${path}#page=${pageNumber}` : path, "", false);
    this.ensureMounts();
    for (const m of this.mounts.values()) {
      if (this.pathOf(m) === path && pageNumber > 1 && m.viewer) {
        m.viewer.currentPageNumber = pageNumber;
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
    const leaves = this.app.workspace.getLeavesOfType("pdf");
    const alive = new Set(leaves);
    for (const [leaf, m] of this.mounts) {
      if (!alive.has(leaf)) {
        this.teardown(m);
        this.mounts.delete(leaf);
      }
    }
    for (const leaf of leaves) {
      const child = leaf.view && leaf.view.viewer && leaf.view.viewer.child;
      const app = child && child.pdfViewer;
      const viewer = app && app.pdfViewer;
      const eventBus = app && app.eventBus;
      const container = child && child.containerEl && child.containerEl.querySelector(":scope > .pdf-container");
      if (!viewer || !eventBus || !container) continue;
      const existing = this.mounts.get(leaf);
      if (
        existing &&
        existing.container === container &&
        existing.eventBus === eventBus &&
        existing.ui.drawer.isConnected &&
        container.contains(existing.ui.drawer)
      ) {
        continue;
      }
      if (existing) this.teardown(existing);
      this.mounts.set(leaf, this.mount(leaf, child, app, viewer, eventBus, container));
    }
  }

  mount(leaf, child, app, viewer, eventBus, container) {
    container
      .querySelectorAll(
        ".pdf-studio-pull, .pdf-studio-drawer, .pdf-studio-note-editor, .pdf-studio-popover, .pdf-drawer-pull, .pdf-drawer-panel"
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
      drawerOpen: Boolean(this.settings.autoOpenDrawer),
      tab: "tools",
      notesFilter: { query: "", color: "", tag: "", obs: "" },
      selectionCache: null,
      editingId: null,
      pendingJump: null,
      resumedForPath: null,
      downX: 0,
      downY: 0
    };

    const initialPath = this.pathOf(m);
    if (initialPath) ensureLibraryEntry(this, initialPath, viewer.pagesCount || 0);

    this.buildDrawer(m);
    if (m.drawerOpen) this.toggleDrawer(m, true);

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
    onBus("pagechanging", (e) => handlePageChanging(this, m, e && e.pageNumber));
    onBus("pagesinit", () => {
      m.pendingJump = null;
      this.clearOverlays(m);
      this.closeNoteEditor(m);
      closeSelectionPopover(m);
      handlePagesInit(this, m);
      this.renderAll(m);
      this.renderNotes(m);
      this.refreshDrawerLibrary(m);
    });

    if (m.viewerContainer) {
      onDom(m.viewerContainer, "mousedown", (e) => {
        m.downX = e.clientX;
        m.downY = e.clientY;
        const snap = this.readSelection(m);
        if (snap) m.selectionCache = snap;
      });
      onDom(m.viewerContainer, "scroll", () => {
        if (m.ui.popover) closeSelectionPopover(m);
      });
      onDom(m.viewerContainer, "click", (e) => this.onViewerClick(m, e));
    }

    this.hookDocument(container.ownerDocument);
    this.applyPaperClass(m);
    this.applyModeClass(m);
    this.refreshDrawer(m);
    this.renderAll(m);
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
    this.clearOverlays(m);
    this.closeNoteEditor(m);
    closeSelectionPopover(m);
    if (m.ui.pull) m.ui.pull.remove();
    if (m.ui.drawer) m.ui.drawer.remove();
    m.container.classList.remove(
      "pdf-studio-open",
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
    const pages = new Set(this.peek(this.pathOf(m)).map((a) => a.page));
    if (m.pdfViewerEl) {
      m.pdfViewerEl.querySelectorAll(".pdf-studio-layer").forEach((layer) => {
        const p = layer.parentElement && Number(layer.parentElement.dataset.pageNumber);
        if (p) pages.add(p);
      });
    }
    for (const p of pages) this.renderPage(m, p);
  }

  clearOverlays(m) {
    if (m.pdfViewerEl) m.pdfViewerEl.querySelectorAll(".pdf-studio-layer").forEach((n) => n.remove());
  }

  renderPage(m, pageNumber, div) {
    const pageEl = div || this.pageDiv(m, pageNumber);
    if (!pageEl) return;
    const items = this.peek(this.pathOf(m)).filter((a) => a.page === pageNumber);
    let layer = pageEl.querySelector(":scope > .pdf-studio-layer");
    if (!items.length) {
      if (layer) layer.remove();
      return;
    }
    if (!layer) layer = h("div", { cls: "pdf-studio-layer" });
    if (layer !== pageEl.lastElementChild) pageEl.appendChild(layer);
    layer.replaceChildren();

    const pulsing = this.pulse && this.pulse.until > Date.now() ? this.pulse.id : null;
    for (const a of items) {
      const type = a.type === "underline" ? "underline" : "highlight";
      const opacity = type === "underline" ? Math.min(1, (a.opacity || 0.4) + 0.45) : a.opacity || 0.4;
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
            "--pdf-studio-opacity": String(opacity)
          }
        });
        layer.appendChild(mark);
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
        layer.appendChild(pin);
      }
    }
  }

  refreshPages(path, pages) {
    const unique = Array.from(new Set(pages));
    for (const m of this.mounts.values()) {
      if (this.pathOf(m) !== path) continue;
      for (const p of unique) this.renderPage(m, p);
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
        const pr = pageEl.getBoundingClientRect();
        entry = {
          page: pageNumber,
          ox: pr.left + pageEl.clientLeft,
          oy: pr.top + pageEl.clientTop,
          w: pageEl.clientWidth,
          h: pageEl.clientHeight,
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

    return { text: fullText, pages: out, anchorRect, at: Date.now() };
  }

  cacheLiveSelections() {
    for (const m of this.mounts.values()) {
      const snap = this.readSelection(m);
      if (snap) m.selectionCache = snap;
    }
  }

  freshCache(m) {
    const c = m.selectionCache;
    return c && Date.now() - c.at < CACHE_TTL_MS ? c : null;
  }

  clearSelection(m) {
    const sel = m.container.ownerDocument.getSelection();
    if (sel) sel.removeAllRanges();
  }

  onDocumentSelectionUp(e) {
    const now = Date.now();
    if (e && e.target === this._lastUpTarget && now - this._lastUpAt < 50 && e.type !== this._lastUpType) return;
    this._lastUpAt = now;
    this._lastUpTarget = e ? e.target : null;
    this._lastUpType = e ? e.type : "";
    const target = e && e.target;
    if (target && target.closest && target.closest(".pdf-studio-popover, .pdf-studio-note-editor, .pdf-studio-drawer")) {
      return;
    }
    window.setTimeout(() => {
      for (const m of this.mounts.values()) {
        const snap = this.readSelection(m);
        if (!snap) continue;
        m.selectionCache = snap;
        if (ANNOTATING_MODES.includes(this.toolMode) && m.viewerContainer && m.viewerContainer.contains(target)) {
          this.applySnapshot(m, snap, this.toolMode);
        } else if (
          this.toolMode === "select" &&
          this.settings.enableSelectionPopover &&
          m.viewerContainer &&
          m.viewerContainer.contains(target)
        ) {
          openSelectionPopover(this, m, snap);
        }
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
    if (m.drawerOpen && this.toolMode === "select" && moved < 4 && collapsed && !m.editingId) {
      this.toggleDrawer(m, false);
    }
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
    if (m && m.editingId) {
      m.editingId = null;
      if (m.ui && m.ui.notesList) this.renderNotes(m);
    }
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
    this.refreshAll();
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
    this.refreshAll();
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
      this.refreshAll();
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
    for (const m of this.mounts.values()) {
      this.applyModeClass(m);
      this.refreshDrawer(m);
    }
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
    for (const m of this.mounts.values()) this.applyPaperClass(m);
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
    this.renderNotes(m);
  }

  /* ---------------- drawer UI ---------------- */

  toggleDrawer(m, open, tab) {
    m.drawerOpen = open == null ? !m.drawerOpen : open;
    m.container.classList.toggle("pdf-studio-open", m.drawerOpen);
    m.ui.pull.replaceChildren(createIconEl(m.drawerOpen ? "chevronRight" : "chevronLeft", 14));
    m.ui.pull.setAttribute("aria-label", m.drawerOpen ? "Close Research & PDF Studio" : "Open Research & PDF Studio");
    if (tab) this.setTab(m, tab);
  }

  setTab(m, tab) {
    m.tab = tab;
    for (const [name, btn] of Object.entries(m.ui.tabs)) btn.classList.toggle("is-active", name === tab);
    for (const [name, pane] of Object.entries(m.ui.panes)) pane.classList.toggle("is-active", name === tab);
  }

  section(label, content) {
    return h("div", { cls: "pdf-studio-section" }, [h("div", { cls: "pdf-studio-label", text: label }), content]);
  }

  buildDrawer(m) {
    const ui = m.ui;
    ui.pull = h("button", {
      cls: "pdf-studio-pull",
      icon: ["chevronLeft", 14],
      label: "Open Research & PDF Studio",
      onClick: () => this.toggleDrawer(m)
    });
    ui.pull.addEventListener("mousedown", (e) => e.preventDefault());

    ui.shareBtn = h("button", {
      cls: "pdf-studio-icon-btn",
      icon: ["share"],
      label: "Open Shareable Card Studio",
      title: "Shareable Card & GitHub README Studio",
      onClick: () => this.openShareableModal({ mode: "reading" })
    });
    ui.undoBtn = h("button", { cls: "pdf-studio-icon-btn", icon: ["undo"], label: "Undo (Ctrl+Z)", onClick: () => this.undo() });
    ui.redoBtn = h("button", { cls: "pdf-studio-icon-btn", icon: ["redo"], label: "Redo (Ctrl+Y)", onClick: () => this.redo() });
    const header = h("div", { cls: "pdf-studio-header" }, [
      h("div", { cls: "pdf-studio-title" }, [createIconEl("highlighter", 15), h("span", { text: "Kasturi Research Studio" })]),
      h("div", { cls: "pdf-studio-row" }, [ui.shareBtn, ui.undoBtn, ui.redoBtn])
    ]);

    ui.libStatus = h("select", { cls: "pdf-studio-lib-select" });
    for (const st of LIBRARY_STATUSES) {
      const opt = activeDocument.createElement("option");
      opt.value = st;
      opt.textContent = st.charAt(0).toUpperCase() + st.slice(1);
      ui.libStatus.appendChild(opt);
    }
    ui.libStatus.addEventListener("change", () => this.setLibraryStatus(this.pathOf(m), ui.libStatus.value));
    ui.libPageLabel = h("span", { cls: "pdf-studio-value", text: "Page 1" });
    ui.libProgressFill = h("div", { cls: "pdf-studio-lib-fill" });
    ui.libTimeLabel = h("span", { cls: "pdf-studio-label", text: "0m read" });
    const libOpenNoteBtn = h("button", {
      cls: "pdf-studio-btn is-small",
      icon: ["book", 12],
      text: "Note",
      title: "Open Companion Markdown Note",
      onClick: () => void this.openCompanionNote(this.pathOf(m))
    });
    const libCard = h("div", { cls: "pdf-studio-lib-card" }, [
      h("div", { cls: "pdf-studio-lib-row" }, [ui.libStatus, ui.libPageLabel]),
      h("div", { cls: "pdf-studio-lib-track" }, [ui.libProgressFill]),
      h("div", { cls: "pdf-studio-lib-row" }, [ui.libTimeLabel, libOpenNoteBtn])
    ]);

    ui.recent = h("div", { cls: "pdf-studio-recent" });
    const quick = h("div", { cls: "pdf-studio-quick" }, [h("span", { cls: "pdf-studio-label", text: "Recent" }), ui.recent]);

    ui.tabs = {
      tools: h("button", { cls: "pdf-studio-tab", text: "Tools", data: { tab: "tools" }, onClick: () => this.setTab(m, "tools") }),
      notes: h("button", { cls: "pdf-studio-tab", text: "Notes (0)", data: { tab: "notes" }, onClick: () => this.setTab(m, "notes") })
    };
    const tabs = h("div", { cls: "pdf-studio-tabs" }, [ui.tabs.tools, ui.tabs.notes]);

    ui.modeBtns = {};
    const modes = [
      ["select", "cursor", "Select text (shows floating popover)"],
      ["highlight", "highlighter", "Highlighter — drag across text"],
      ["underline", "underline", "Underline — drag across text"],
      ["note", "note", "Note — drag across text to attach an observation"],
      ["eraser", "eraser", "Eraser — click an annotation to delete it"]
    ];
    const modeBar = h("div", { cls: "pdf-studio-modes" });
    for (const [mode, ic, label] of modes) {
      const btn = h("button", { cls: "pdf-studio-mode", icon: [ic, 17], label, data: { mode }, onClick: () => this.onModeClick(m, mode) });
      ui.modeBtns[mode] = btn;
      modeBar.appendChild(btn);
    }

    ui.swatches = [];
    const palette = h("div", { cls: "pdf-studio-palette" });
    for (const c of PALETTE) {
      const sw = h("button", {
        cls: "pdf-studio-swatch",
        label: c.name,
        data: { color: c.hex },
        style: { "--pdf-studio-color": c.hex },
        onClick: () => this.onSwatchClick(m, c.hex)
      });
      ui.swatches.push(sw);
      palette.appendChild(sw);
    }

    ui.opacityValue = h("span", { cls: "pdf-studio-value" });
    ui.opacity = h("input", { cls: "pdf-studio-slider" });
    ui.opacity.type = "range";
    ui.opacity.min = "20";
    ui.opacity.max = "75";
    ui.opacity.step = "1";
    ui.opacity.addEventListener("input", () => this.setOpacity(Number(ui.opacity.value) / 100));
    const opacityRow = h("div", { cls: "pdf-studio-section" }, [
      h("div", { cls: "pdf-studio-label pdf-studio-label-row" }, [h("span", { text: "Opacity" }), ui.opacityValue]),
      ui.opacity
    ]);

    const actionBtn = (ic, text, onClick, extra = "") =>
      h("button", { cls: `pdf-studio-btn ${extra}`, onClick }, [createIconEl(ic, 15), h("span", { text })]);
    const actions = h("div", { cls: "pdf-studio-actions" }, [
      actionBtn("highlighter", "Highlight selection", () => this.applyAction(m, "highlight"), "is-primary is-wide pdf-studio-act-highlight"),
      actionBtn("underline", "Underline", () => this.applyAction(m, "underline"), "pdf-studio-act-underline"),
      actionBtn("note", "Add observation", () => this.openSelectionPopoverForCurrent(m, { focusNote: true }), "pdf-studio-act-note"),
      actionBtn("quote", "Copy quote", () => this.copySelection(m, "quote"), "pdf-studio-act-quote"),
      actionBtn("callout", "Copy callout", () => this.copySelection(m, "callout"), "pdf-studio-act-callout"),
      actionBtn("trash", "Clear this page", () => this.clearCurrentPage(m), "is-danger is-wide pdf-studio-act-clear")
    ]);

    const zoomRow = h("div", { cls: "pdf-studio-segment" });
    for (const [label, value] of [["80%", 0.8], ["100%", 1], ["125%", 1.25], ["Fit", "page-width"]]) {
      zoomRow.appendChild(
        h("button", {
          cls: "pdf-studio-seg-btn",
          text: label,
          data: { zoom: String(value) },
          onClick: () => {
            if (typeof value === "number") m.viewer.currentScale = value;
            else m.viewer.currentScaleValue = value;
          }
        })
      );
    }

    ui.paperBtns = {};
    const paperRow = h("div", { cls: "pdf-studio-segment" });
    for (const [mode, label] of [["default", "Default"], ["sepia", "Sepia"], ["dark", "Dark"]]) {
      const btn = h("button", { cls: "pdf-studio-seg-btn", text: label, data: { paper: mode }, onClick: () => this.setPaper(mode) });
      ui.paperBtns[mode] = btn;
      paperRow.appendChild(btn);
    }

    const toolsPane = h("div", { cls: "pdf-studio-pane", data: { pane: "tools" } }, [
      this.section("Mode", modeBar),
      this.section("Color", palette),
      opacityRow,
      this.section("Actions", actions),
      this.section("Zoom", zoomRow),
      this.section("Paper", paperRow)
    ]);

    // Notes pane with search, filter bar & 1-click deliverables
    ui.notesSearch = h("input", { cls: "pdf-studio-notes-search" });
    ui.notesSearch.type = "text";
    ui.notesSearch.placeholder = "Filter quotes, notes, @claim, #tags...";
    ui.notesSearch.addEventListener("input", () => {
      m.notesFilter.query = ui.notesSearch.value.trim().toLowerCase();
      this.renderNotes(m);
    });
    ui.notesSearch.addEventListener("keydown", (e) => e.stopPropagation());

    const deliverablesBar = h("div", { cls: "pdf-studio-deliverables-bar" }, [
      actionBtn("matrix", "Matrix", () => void exportSynthesisMatrix(this), "is-small"),
      actionBtn("cards", "Flashcards", () => void exportStudyFlashcards(this), "is-small"),
      actionBtn("book", "Bib", () => void exportAnnotatedBibliography(this), "is-small"),
      actionBtn("share", "Share", () => this.openShareableModal({ mode: "reading" }), "is-small is-primary")
    ]);

    ui.notesFilterBar = h("div", { cls: "pdf-studio-filter-row" });
    ui.notesList = h("div", { cls: "pdf-studio-notes" });
    const notesPane = h("div", { cls: "pdf-studio-pane", data: { pane: "notes" } }, [
      h("div", { cls: "pdf-studio-row" }, [
        actionBtn("exportFile", "Sync Note", () => void this.exportMarkdown(m), "is-wide pdf-studio-act-export"),
        actionBtn("search", "All Vault", () => new HighlightSearchModal(this.app, this).open(), "pdf-studio-act-search")
      ]),
      deliverablesBar,
      ui.notesSearch,
      ui.notesFilterBar,
      ui.notesList
    ]);
    ui.panes = { tools: toolsPane, notes: notesPane };

    ui.drawer = h("div", { cls: "pdf-studio-drawer" }, [header, libCard, quick, tabs, toolsPane, notesPane]);
    ui.drawer.addEventListener("mousedown", (e) => {
      if (!(e.target.closest && e.target.closest("input, textarea, select"))) e.preventDefault();
      e.stopPropagation();
    });

    m.container.appendChild(ui.pull);
    m.container.appendChild(ui.drawer);
    this.setTab(m, "tools");
  }

  onModeClick(m, mode) {
    if (ANNOTATING_MODES.includes(mode)) {
      const snap = this.readSelection(m);
      if (snap) {
        if (mode === "note") {
          openSelectionPopover(this, m, snap, { focusNote: true });
          return;
        }
        this.applySnapshot(m, snap, mode);
        this.setMode(mode);
        return;
      }
      if (this.toolMode !== mode) {
        const cached = this.freshCache(m);
        if (cached) {
          if (mode === "note") {
            openSelectionPopover(this, m, cached, { focusNote: true });
            return;
          }
          this.applySnapshot(m, cached, mode);
          this.setMode(mode);
          return;
        }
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

  refreshAll() {
    for (const m of this.mounts.values()) this.refreshDrawer(m);
  }

  refreshDrawerLibrary(m) {
    const ui = m.ui;
    if (!ui.libStatus) return;
    const path = this.pathOf(m);
    if (!path) return;
    const entry = ensureLibraryEntry(this, path, (m.viewer && m.viewer.pagesCount) || 0);
    if (ui.libStatus.value !== entry.status) ui.libStatus.value = entry.status;
    const cur = entry.currentPage || 1;
    const total = entry.totalPages || 0;
    const pct = entry.status === "completed" ? 100 : total > 0 ? Math.min(100, Math.round((cur / total) * 100)) : 0;
    ui.libPageLabel.textContent = total > 0 ? `Page ${cur} / ${total} (${pct}%)` : `Page ${cur}`;
    ui.libProgressFill.style.width = `${pct}%`;
    ui.libTimeLabel.textContent = `${Math.round(entry.readingTimeMinutes || 0)}m read`;
  }

  refreshDrawer(m) {
    const ui = m.ui;
    if (!ui.drawer) return;
    this.refreshDrawerLibrary(m);
    for (const [mode, btn] of Object.entries(ui.modeBtns)) btn.classList.toggle("is-active", mode === this.toolMode);
    for (const sw of ui.swatches) sw.classList.toggle("is-active", sw.dataset.color === this.settings.color);
    for (const [mode, btn] of Object.entries(ui.paperBtns)) btn.classList.toggle("is-active", mode === this.settings.paperMode);
    const pct = Math.round(this.settings.opacity * 100);
    ui.opacity.value = String(pct);
    ui.opacityValue.textContent = `${pct}%`;
    ui.undoBtn.disabled = this.undoStack.length === 0;
    ui.redoBtn.disabled = this.redoStack.length === 0;

    ui.recent.replaceChildren();
    for (const hex of this.settings.recentColors || []) {
      ui.recent.appendChild(
        h("button", {
          cls: `pdf-studio-swatch is-small${hex === this.settings.color ? " is-active" : ""}`,
          label: colorName(hex),
          data: { color: hex },
          style: { "--pdf-studio-color": hex },
          onClick: () => this.onSwatchClick(m, hex)
        })
      );
    }
    this.renderNotes(m);
  }

  renderNotes(m) {
    const ui = m.ui;
    if (!ui.notesList) return;
    const path = this.pathOf(m);
    const allItems = this.sortedAnnotations(path);
    const allAnnotated = allItems.filter(
      (a) => a.note || (a.tags && a.tags.length > 0) || normalizeObservationType(a.observationType) !== "note"
    );
    ui.tabs.notes.textContent = `Notes (${allAnnotated.length})`;

    if (ui.notesFilterBar) {
      ui.notesFilterBar.replaceChildren();
      const colors = Array.from(new Set(allItems.map((a) => a.color).filter(Boolean)));
      for (const hex of colors.slice(0, 6)) {
        ui.notesFilterBar.appendChild(
          h("button", {
            cls: `pdf-studio-filter-dot${m.notesFilter.color === hex ? " is-active" : ""}`,
            label: `Filter ${colorName(hex)}`,
            style: { "--pdf-studio-color": hex },
            onClick: () => {
              m.notesFilter.color = m.notesFilter.color === hex ? "" : hex;
              this.renderNotes(m);
            }
          })
        );
      }
      const obsPresent = Array.from(new Set(allItems.map((a) => normalizeObservationType(a.observationType)).filter((o) => o !== "note")));
      for (const obsId of obsPresent) {
        const meta = observationMeta(obsId);
        ui.notesFilterBar.appendChild(
          h("button", {
            cls: `pdf-studio-obs-pill is-clickable${m.notesFilter.obs === obsId ? " is-active" : ""}`,
            text: meta.label,
            style: { "--pdf-studio-obs-color": meta.color },
            onClick: () => {
              m.notesFilter.obs = m.notesFilter.obs === obsId ? "" : obsId;
              this.renderNotes(m);
            }
          })
        );
      }
      const tags = Array.from(new Set(allItems.flatMap((a) => a.tags || [])));
      for (const tg of tags.slice(0, 8)) {
        ui.notesFilterBar.appendChild(
          h("button", {
            cls: `pdf-studio-tag-pill is-clickable${m.notesFilter.tag === tg ? " is-active" : ""}`,
            text: `#${tg}`,
            onClick: () => {
              m.notesFilter.tag = m.notesFilter.tag === tg ? "" : tg;
              this.renderNotes(m);
            }
          })
        );
      }
    }

    const q = m.notesFilter.query;
    const items = allItems.filter((a) => {
      const obsId = normalizeObservationType(a.observationType);
      if (!q && !m.notesFilter.color && !m.notesFilter.tag && !m.notesFilter.obs && !a.note && !(a.tags && a.tags.length) && obsId === "note") {
        return false;
      }
      if (m.notesFilter.color && a.color !== m.notesFilter.color) return false;
      if (m.notesFilter.tag && !(a.tags || []).includes(m.notesFilter.tag)) return false;
      if (m.notesFilter.obs && obsId !== m.notesFilter.obs) return false;
      if (q) {
        const hay = `@${obsId} ${a.selectedText} ${a.note} ${(a.tags || []).map((t) => `#${t}`).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    ui.notesList.replaceChildren();
    if (!items.length) {
      ui.notesList.appendChild(
        h("div", {
          cls: "pdf-studio-empty",
          text: allAnnotated.length
            ? "No observations match the active filter."
            : "No observations, notes, or tagged highlights yet. Select text in the PDF to open the popover."
        })
      );
      return;
    }
    for (const a of items) {
      const obs = observationMeta(a.observationType);
      const tagsWrap =
        a.tags && a.tags.length
          ? h(
              "div",
              { cls: "pdf-studio-card-tags" },
              a.tags.map((t) => h("span", { cls: "pdf-studio-tag-pill", text: `#${t}` }))
            )
          : null;
      const card = h(
        "div",
        {
          cls: `pdf-studio-note-card${m.editingId === a.id ? " is-active" : ""}`,
          data: { id: a.id },
          style: { "--pdf-studio-color": a.color }
        },
        [
          h("div", { cls: "pdf-studio-note-card-head" }, [
            h("span", { cls: "pdf-studio-note-page", text: `Page ${a.page}` }),
            obs.id !== "note"
              ? h("span", { cls: "pdf-studio-card-obs", text: obs.label, style: { "--pdf-studio-obs-color": obs.color } })
              : null,
            h("span", { cls: "pdf-studio-spacer" }),
            h("button", { cls: "pdf-studio-icon-btn is-small", icon: ["pencil", 13], label: "Edit observation", onClick: () => this.openNoteEditor(m, a.id) }),
            h("button", { cls: "pdf-studio-icon-btn is-small", icon: ["trash", 13], label: "Delete observation", onClick: () => this.removeAnnotations(m, [a.id]) })
          ]),
          tagsWrap,
          a.selectedText ? h("div", { cls: "pdf-studio-note-quote", text: a.selectedText }) : null,
          a.note ? h("div", { cls: "pdf-studio-note-body", text: a.note }) : null
        ]
      );
      card.addEventListener("click", () => this.jumpTo(m, a.id));
      ui.notesList.appendChild(card);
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
      .setName("Annotations & Research Studio")
      .setDesc("Zero-reload PDF highlights, research observations (Claim/Evidence/Method/Question/Limitation), and local-first sidecar data.")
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
      .setName("Floating selection popover")
      .setDesc("Show the context-aware Rosewater popover when selecting PDF text in Select mode.")
      .addToggle((tg) =>
        tg.setValue(Boolean(this.plugin.settings.enableSelectionPopover)).onChange((val) => {
          this.plugin.settings.enableSelectionPopover = val;
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Quick-tag chips")
      .setDesc("Comma-separated 1-click tag chips shown in the selection popover and note editor.")
      .addText((tx) =>
        tx.setValue((this.plugin.settings.quickTagChips || DEFAULT_QUICK_TAGS).join(", ")).onChange((val) => {
          const parsed = parseTags(val);
          this.plugin.settings.quickTagChips = parsed.length ? parsed : DEFAULT_QUICK_TAGS.slice();
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Auto-open drawer on PDF load")
      .setDesc("Automatically slide open the PDF drawer whenever opening a PDF.")
      .addToggle((tg) =>
        tg.setValue(Boolean(this.plugin.settings.autoOpenDrawer)).onChange((val) => {
          this.plugin.settings.autoOpenDrawer = val;
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Offline Library, Deliverables & Shareables")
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
      .setDesc("Vault folder for exported Synthesis Matrices, Flashcards Packs, and Annotated Bibliographies.")
      .addText((tx) =>
        tx.setValue(this.plugin.settings.deliverablesFolder || "Library/Deliverables").onChange((val) => {
          this.plugin.settings.deliverablesFolder = normalizeSpace(val).replace(/^\/+|\/+$/g, "") || "Library/Deliverables";
          this.plugin.scheduleSave();
        })
      );

    new Setting(containerEl)
      .setName("Shareables export folder")
      .setDesc("Vault folder for exported PNG flex cards and GitHub Profile README SVG cards.")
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
