"use strict";
/*
 * Kasturi Research & PDF Studio — Offline Library Progress & Fenced Markdown Sync (MIT License)
 */
import { Notice } from "obsidian";
import {
  DEFAULT_QUICK_TAGS,
  DEFAULT_SETTINGS,
  FENCE_END,
  FENCE_START,
  LIBRARY_STATUSES,
  OBSERVATION_TYPES,
  SYNC_DEBOUNCE_MS,
  basenameOf,
  clone,
  colorName,
  normalizeObservationType,
  normalizeSpace,
  observationMeta,
  sanitizeFilename,
  todayIso,
  uid
} from "./constants.js";

export function defaultLibraryEntry(path, folder) {
  const title = basenameOf(path);
  const cleanFolder =
    normalizeSpace(folder || DEFAULT_SETTINGS.libraryNotesFolder).replace(/^\/+|\/+$/g, "") || "Library/Notes";
  return {
    title,
    author: "",
    year: "",
    status: "unread",
    currentPage: 1,
    totalPages: 0,
    rating: 0,
    coverColor: "#f5e0dc",
    readingTimeMinutes: 0,
    lastReadAt: 0,
    addedAt: Date.now(),
    notePath: `${cleanFolder}/${sanitizeFilename(title)} - Notes.md`
  };
}

export function migrateStore(raw) {
  const settings = Object.assign({}, DEFAULT_SETTINGS, raw && raw.settings ? raw.settings : {});
  settings.autoOpenDrawer = Boolean(settings.autoOpenDrawer);
  settings.enableSelectionPopover = settings.enableSelectionPopover !== false;
  settings.autoResumeReading = settings.autoResumeReading !== false;
  settings.syncCompanionNotes = settings.syncCompanionNotes !== false;
  settings.libraryNotesFolder =
    normalizeSpace(settings.libraryNotesFolder || DEFAULT_SETTINGS.libraryNotesFolder).replace(/^\/+|\/+$/g, "") ||
    "Library/Notes";
  settings.deliverablesFolder =
    normalizeSpace(settings.deliverablesFolder || DEFAULT_SETTINGS.deliverablesFolder).replace(/^\/+|\/+$/g, "") ||
    "Library/Deliverables";
  settings.shareablesFolder =
    normalizeSpace(settings.shareablesFolder || DEFAULT_SETTINGS.shareablesFolder).replace(/^\/+|\/+$/g, "") ||
    "Attachments/Shareables";

  if (!Array.isArray(settings.quickTagChips) || !settings.quickTagChips.length) {
    settings.quickTagChips = DEFAULT_QUICK_TAGS.slice();
  }
  if (raw && typeof raw.opacity === "number") settings.opacity = raw.opacity;
  if (raw && raw.paperMode) settings.paperMode = raw.paperMode === "white" ? "default" : raw.paperMode;
  if (!["default", "sepia", "dark"].includes(settings.paperMode)) settings.paperMode = "default";

  const annotations = raw && raw.version >= 2 && raw.annotations ? clone(raw.annotations) : {};
  if (raw && raw.highlights) {
    for (const [path, list] of Object.entries(raw.highlights)) {
      const migrated = (list || []).map((x) => ({
        id: x.id || uid(),
        page: x.page,
        type: x.style === "underline" ? "underline" : "highlight",
        color: x.color || "#ffd000",
        opacity: typeof x.opacity === "number" ? x.opacity : 0.4,
        rects: (x.rects || []).map((r) => ({
          left: r.left != null ? r.left : r.x,
          top: r.top != null ? r.top : r.y,
          width: r.width != null ? r.width : r.w,
          height: r.height != null ? r.height : r.h
        })),
        selectedText: x.selectedText || "",
        note: x.note || "",
        tags: Array.isArray(x.tags) ? x.tags : [],
        observationType: normalizeObservationType(x.observationType),
        createdAt: x.createdAt || Date.now(),
        updatedAt: Date.now()
      }));
      annotations[path] = (annotations[path] || []).concat(migrated);
    }
  }
  for (const list of Object.values(annotations)) {
    for (const a of list || []) {
      if (!Array.isArray(a.tags)) a.tags = [];
      if (a.note == null) a.note = "";
      a.observationType = normalizeObservationType(a.observationType);
    }
  }

  const library = raw && raw.library && typeof raw.library === "object" ? clone(raw.library) : {};
  for (const p of Object.keys(annotations)) {
    if (!library[p]) library[p] = defaultLibraryEntry(p, settings.libraryNotesFolder);
  }
  for (const [p, entry] of Object.entries(library)) {
    library[p] = Object.assign(defaultLibraryEntry(p, settings.libraryNotesFolder), entry);
    if (!LIBRARY_STATUSES.includes(library[p].status)) library[p].status = "reading";
  }

  return { version: 3, settings, annotations, library };
}

export function ensureLibraryEntry(plugin, path, totalPages = 0) {
  if (!path) return null;
  if (!plugin.store.library[path]) {
    plugin.store.library[path] = defaultLibraryEntry(path, plugin.settings.libraryNotesFolder);
  }
  const entry = plugin.store.library[path];
  if (totalPages > 0 && entry.totalPages !== totalPages) {
    entry.totalPages = totalPages;
  }
  return entry;
}

export function setLibraryStatus(plugin, path, status) {
  if (!path || !LIBRARY_STATUSES.includes(status)) return;
  const entry = ensureLibraryEntry(plugin, path);
  entry.status = status;
  entry.lastReadAt = Date.now();
  plugin.scheduleSave();
  scheduleNoteSync(plugin, path);
  plugin.refreshAll();
}

export function tickReadingTime(plugin) {
  if (Date.now() - plugin.lastActiveInteraction > 60000) return;
  const m = plugin.activeMount();
  if (!m) return;
  const path = plugin.pathOf(m);
  if (!path) return;
  const entry = ensureLibraryEntry(plugin, path, (m.viewer && m.viewer.pagesCount) || 0);
  entry.readingTimeMinutes = Math.round(((entry.readingTimeMinutes || 0) + 0.5) * 10) / 10;
  entry.lastReadAt = Date.now();
  plugin.scheduleSave(2000);
  if (typeof plugin.updateActivePdfProgress === "function") {
    plugin.updateActivePdfProgress(path);
  }
}

export function handlePagesInit(plugin, m) {
  const path = plugin.pathOf(m);
  if (!path) return;
  const total = (m.viewer && m.viewer.pagesCount) || 0;
  const entry = ensureLibraryEntry(plugin, path, total);
  entry.lastReadAt = Date.now();

  const pendingJump = plugin.pendingPageJumps && plugin.pendingPageJumps.get(path);
  if (pendingJump && pendingJump > 1) {
    plugin.pendingPageJumps.delete(path);
    m.resumedForPath = path;
    const target = total > 0 ? Math.min(pendingJump, total) : pendingJump;
    if (!total || target <= total) {
      m.viewer.currentPageNumber = target;
    }
    plugin.scheduleSave(1500);
    return;
  }

  const state = m.leaf.getViewState ? m.leaf.getViewState().state : null;
  const explicitPage = state && typeof state.page === "number" && state.page > 1 ? state.page : 0;
  if (
    plugin.settings.autoResumeReading &&
    !explicitPage &&
    m.resumedForPath !== path &&
    entry.currentPage > 1 &&
    (!total || entry.currentPage <= total) &&
    m.viewer.currentPageNumber === 1
  ) {
    m.resumedForPath = path;
    const target = total ? Math.min(entry.currentPage, total) : entry.currentPage;
    m.viewer.currentPageNumber = target;
    new Notice(`Resumed on page ${target}${total ? ` of ${total}` : ""}`);
  } else {
    m.resumedForPath = path;
  }
  plugin.scheduleSave(1500);
}

export function handlePageChanging(plugin, m, pageNumber) {
  const path = plugin.pathOf(m);
  const page = Number(pageNumber || (m.viewer && m.viewer.currentPageNumber) || 0);
  if (!path || !page) return;
  const total = (m.viewer && m.viewer.pagesCount) || 0;
  const entry = ensureLibraryEntry(plugin, path, total);
  entry.currentPage = page;
  entry.lastReadAt = Date.now();
  if (entry.status === "unread" && page > 1) entry.status = "reading";
  plugin.scheduleSave(2000);
  if (typeof plugin.updateActivePdfProgress === "function") {
    plugin.updateActivePdfProgress(path);
  }
}

export function buildFencedAnnotations(plugin, path) {
  const items = plugin.sortedAnnotations(path);
  const lines = [FENCE_START, ""];
  if (!items.length) {
    lines.push("_No highlights or observations yet._", "");
  } else {
    let page = null;
    for (const a of items) {
      if (a.page !== page) {
        page = a.page;
        lines.push(`## Page ${a.page}`, "");
      }
      const kind = a.type === "underline" ? "Underline" : "Highlight";
      const obsLabel = observationMeta(a.observationType).label;
      const tagText = (a.tags || []).length ? ` · ${a.tags.map((t) => `#${t}`).join(" ")}` : "";
      lines.push(
        `> [!quote] ${obsLabel} (${kind}) · ${colorName(a.color)} · [[${path}#page=${a.page}|p. ${a.page}]]${tagText}`
      );
      if (a.selectedText) lines.push(`> ${a.selectedText}`);
      if (a.note) {
        lines.push(">");
        lines.push(`> **${obsLabel}:** ${a.note.replace(/\n/g, "\n> ")}`);
      }
      lines.push("");
    }
  }
  lines.push(FENCE_END);
  return { block: lines.join("\n"), count: items.length };
}

export async function ensureParentFolder(app, filePath) {
  const parts = String(filePath).split("/").slice(0, -1);
  let cur = "";
  for (const part of parts) {
    if (!part) continue;
    cur = cur ? `${cur}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(cur)) {
      try {
        await app.vault.createFolder(cur);
      } catch (_e) {
        /* folder created concurrently */
      }
    }
  }
}

export function upsertFrontmatterAndFence(existingContent, path, entry, items, fencedBlock) {
  const total = entry.totalPages || 0;
  const cur = entry.currentPage || 1;
  const pct = entry.status === "completed" ? 100 : total > 0 ? Math.min(100, Math.round((cur / total) * 100)) : 0;
  const allTags = Array.from(new Set(["library"].concat(items.flatMap((a) => a.tags || []))));
  const obsCounts = countObservations(items);
  const props = {
    "library-target": `"[[${path}]]"`,
    title: JSON.stringify(entry.title || basenameOf(path)),
    author: JSON.stringify(entry.author || ""),
    year: entry.year ? String(entry.year) : '""',
    status: entry.status || "reading",
    "current-page": String(cur),
    "total-pages": String(total),
    progress: `${pct}%`,
    rating: String(entry.rating || 0),
    "highlights-count": String(items.length),
    "claims-count": String(obsCounts.claim),
    "reading-minutes": String(Math.round(entry.readingTimeMinutes || 0)),
    "last-read": todayIso(),
    cssclasses: "[kasturi-book-note]",
    tags: `[${allTags.join(", ")}]`
  };

  let body = String(existingContent || "");
  const fmMatch = body.match(/^---\n([\s\S]*?)\n---\n?/);
  const fmLines = [];
  const seenKeys = new Set();
  if (fmMatch) {
    for (const line of fmMatch[1].split("\n")) {
      const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (kv && Object.prototype.hasOwnProperty.call(props, kv[1])) {
        fmLines.push(`${kv[1]}: ${props[kv[1]]}`);
        seenKeys.add(kv[1]);
      } else if (line.trim()) {
        fmLines.push(line);
      }
    }
    body = body.slice(fmMatch[0].length);
  }
  for (const [k, v] of Object.entries(props)) {
    if (!seenKeys.has(k)) fmLines.push(`${k}: ${v}`);
  }

  if (!body.trim()) {
    body = `\n# ${entry.title || basenameOf(path)}\n\nSource: [[${path}]]\n\n## Core Synthesis\n\n\n## Highlights & Research Observations\n\n${fencedBlock}\n`;
  } else {
    const sIdx = body.indexOf(FENCE_START);
    const eIdx = body.indexOf(FENCE_END);
    if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
      body = body.slice(0, sIdx) + fencedBlock + body.slice(eIdx + FENCE_END.length);
    } else {
      body = body.trimEnd() + `\n\n## Highlights & Research Observations\n\n${fencedBlock}\n`;
    }
  }

  return `---\n${fmLines.join("\n")}\n---\n${body.startsWith("\n") ? "" : "\n"}${body}`;
}

export function scheduleNoteSync(plugin, path) {
  if (!plugin.settings.syncCompanionNotes || !path) return;
  if (plugin.syncTimers.has(path)) window.clearTimeout(plugin.syncTimers.get(path));
  plugin.syncTimers.set(
    path,
    window.setTimeout(() => {
      plugin.syncTimers.delete(path);
      void syncCompanionNote(plugin, path);
    }, SYNC_DEBOUNCE_MS)
  );
}

export async function syncCompanionNote(plugin, path) {
  if (!path) return null;
  const entry = ensureLibraryEntry(plugin, path);
  const items = plugin.sortedAnnotations(path);
  const { block } = buildFencedAnnotations(plugin, path);
  const target = entry.notePath || defaultLibraryEntry(path, plugin.settings.libraryNotesFolder).notePath;
  entry.notePath = target;

  await ensureParentFolder(plugin.app, target);
  plugin.syncingNotePaths.add(target);
  try {
    const existing = plugin.app.vault.getAbstractFileByPath(target);
    if (existing) {
      await plugin.app.vault.process(existing, (data) => upsertFrontmatterAndFence(data, path, entry, items, block));
    } else {
      const content = upsertFrontmatterAndFence("", path, entry, items, block);
      await plugin.app.vault.create(target, content);
    }
    return target;
  } finally {
    window.setTimeout(() => plugin.syncingNotePaths.delete(target), 200);
  }
}

export function handleMetadataChanged(plugin, file) {
  if (!file || file.extension !== "md" || plugin.syncingNotePaths.has(file.path)) return;
  const cache = plugin.app.metadataCache.getFileCache(file);
  const fm = cache && cache.frontmatter;
  if (!fm) return;
  const targetRaw = fm["library-target"] || fm["annotation-target"];
  if (!targetRaw) return;
  const linkMatch = String(targetRaw).match(/\[\[([^\]|#]+)/);
  const linkTarget = linkMatch ? linkMatch[1] : String(targetRaw).trim();
  const resolved =
    plugin.app.metadataCache.getFirstLinkpathDest(linkTarget, file.path) || plugin.app.vault.getAbstractFileByPath(linkTarget);
  if (!resolved || resolved.extension !== "pdf") return;

  const entry = ensureLibraryEntry(plugin, resolved.path);
  let dirty = false;
  if (entry.notePath !== file.path) {
    entry.notePath = file.path;
    dirty = true;
  }
  if (fm.status && LIBRARY_STATUSES.includes(String(fm.status)) && entry.status !== String(fm.status)) {
    entry.status = String(fm.status);
    dirty = true;
  }
  const authorVal = typeof fm.author === "string" ? fm.author : Array.isArray(fm.authors) ? fm.authors.join(", ") : null;
  if (authorVal !== null && authorVal !== entry.author) {
    entry.author = authorVal;
    dirty = true;
  }
  if (fm.year != null && String(fm.year) !== String(entry.year || "")) {
    entry.year = String(fm.year);
    dirty = true;
  }
  if (typeof fm.title === "string" && fm.title.trim() && fm.title.trim() !== entry.title) {
    entry.title = fm.title.trim();
    dirty = true;
  }
  if (typeof fm.rating === "number" && fm.rating !== entry.rating) {
    entry.rating = fm.rating;
    dirty = true;
  }
  if (dirty) {
    plugin.scheduleSave();
    plugin.refreshAll();
  }
}

export async function scanVaultPdfs(plugin) {
  const pdfs = plugin.app.vault.getFiles().filter((f) => String(f.extension || "").toLowerCase() === "pdf");
  let added = 0;
  for (const f of pdfs) {
    if (!plugin.store.library[f.path]) {
      ensureLibraryEntry(plugin, f.path);
      added++;
    }
    if (plugin.settings.syncCompanionNotes) {
      await syncCompanionNote(plugin, f.path);
    }
  }
  if (added > 0) plugin.scheduleSave();
  return added;
}

export function countObservations(items) {
  const counts = {};
  for (const t of OBSERVATION_TYPES) counts[t.id] = 0;
  for (const a of items || []) {
    const k = normalizeObservationType(a.observationType);
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

export function getLibrarySummary(plugin) {
  const items = [];
  for (const [path, entry] of Object.entries(plugin.store.library || {})) {
    const anns = plugin.peek(path);
    const total = entry.totalPages || 0;
    const cur = entry.currentPage || 1;
    const pct = total > 0 ? Math.min(100, Math.round((cur / total) * 100)) : 0;
    items.push({
      ...entry,
      path,
      percentComplete: entry.status === "completed" ? 100 : pct,
      annotationsCount: anns.length,
      notesCount: anns.filter((a) => a.note).length,
      observationsBreakdown: countObservations(anns),
      tags: Array.from(new Set(anns.flatMap((a) => a.tags || [])))
    });
  }
  return items;
}
