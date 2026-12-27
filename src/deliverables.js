"use strict";
/*
 * Kasturi Research & PDF Studio — Search Modal & Research Deliverable Exporters (MIT License)
 */
import { FuzzySuggestModal, Notice } from "obsidian";
import {
  basenameOf,
  colorName,
  normalizeObservationType,
  normalizeSpace,
  observationMeta,
  todayIso
} from "./constants.js";
import { ensureLibraryEntry, ensureParentFolder } from "./library-sync.js";

export class HighlightSearchModal extends FuzzySuggestModal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this.setPlaceholder("Search highlights, @claim/@evidence, notes, #tags, or titles...");
  }

  getItems() {
    const out = [];
    for (const [path, list] of Object.entries(this.plugin.store.annotations || {})) {
      const entry = (this.plugin.store.library && this.plugin.store.library[path]) || {};
      const title = entry.title || basenameOf(path);
      for (const a of list || []) {
        out.push({ path, title, annotation: a });
      }
    }
    return out.sort((a, b) => (b.annotation.updatedAt || 0) - (a.annotation.updatedAt || 0));
  }

  getItemText(item) {
    const a = item.annotation;
    const obs = `@${normalizeObservationType(a.observationType)}`;
    const tagStr = (a.tags || []).map((t) => `#${t}`).join(" ");
    return `${item.title} p.${a.page} ${obs} ${a.selectedText || ""} ${a.note || ""} ${tagStr}`;
  }

  renderSuggestion(match, el) {
    const { item } = match;
    const a = item.annotation;
    const obs = observationMeta(a.observationType);
    const wrap = el.createDiv({ cls: "pdf-studio-search-item" });
    const head = wrap.createDiv({ cls: "pdf-studio-search-head" });
    head.createSpan({ cls: "pdf-studio-search-title", text: `${item.title} · p. ${a.page}` });
    head.createSpan({ cls: "pdf-studio-search-obs", text: obs.label });
    if (a.tags && a.tags.length) {
      head.createSpan({ cls: "pdf-studio-search-tags", text: a.tags.map((t) => `#${t}`).join(" ") });
    }
    if (a.selectedText) {
      wrap.createDiv({ cls: "pdf-studio-search-quote", text: normalizeSpace(a.selectedText).slice(0, 140) });
    }
    if (a.note) {
      wrap.createDiv({ cls: "pdf-studio-search-note", text: normalizeSpace(a.note).slice(0, 120) });
    }
  }

  onChooseItem(item) {
    void this.plugin.openPdfAtAnnotation(item.path, item.annotation);
  }
}

export function buildMarkdown(plugin, file) {
  const items = plugin.sortedAnnotations(file.path);
  const lines = [`# ${file.basename} — Annotations`, "", `Source: [[${file.path}]]`, ""];
  let page = null;
  for (const a of items) {
    if (a.page !== page) {
      page = a.page;
      lines.push(`## Page ${a.page}`, "");
    }
    const kind = a.type === "underline" ? "Underline" : "Highlight";
    const obs = observationMeta(a.observationType).label;
    const tagText = (a.tags || []).length ? ` · ${a.tags.map((t) => `#${t}`).join(" ")}` : "";
    lines.push(`> [!quote] ${obs} (${kind}) · ${colorName(a.color)} · [[${file.path}#page=${a.page}|p. ${a.page}]]${tagText}`);
    if (a.selectedText) lines.push(`> ${a.selectedText}`);
    if (a.note) {
      lines.push(">");
      lines.push(`> **${obs}:** ${a.note.replace(/\n/g, "\n> ")}`);
    }
    lines.push("");
  }
  return { markdown: lines.join("\n"), count: items.length };
}

function collectScopedSources(plugin, opts = {}) {
  const filterPaths = Array.isArray(opts.paths) && opts.paths.length ? new Set(opts.paths) : null;
  const filterTag = opts.tag ? String(opts.tag).replace(/^#+/, "").toLowerCase() : "";
  const sources = [];
  const allPaths = new Set([
    ...Object.keys(plugin.store.annotations || {}),
    ...Object.keys(plugin.store.library || {})
  ]);

  for (const path of allPaths) {
    if (filterPaths && !filterPaths.has(path)) continue;
    let items = plugin.sortedAnnotations(path);
    if (filterTag) {
      items = items.filter((a) => (a.tags || []).includes(filterTag));
    }
    if (!items.length) continue;
    const entry = ensureLibraryEntry(plugin, path);
    sources.push({ path, entry, items });
  }
  sources.sort((a, b) => (b.entry.lastReadAt || 0) - (a.entry.lastReadAt || 0));
  return sources;
}

function mdCell(text) {
  return normalizeSpace(String(text || "")).replace(/\|/g, "\\|").slice(0, 260) || "—";
}

function formatSnippetWithPage(path, a) {
  const body = a.note ? `${a.note}` : a.selectedText;
  return `${normalizeSpace(body).slice(0, 140)} ([[${path}#page=${a.page}|p.${a.page}]])`;
}

async function writeDeliverableFile(plugin, filename, markdown) {
  const folder = (plugin.settings.deliverablesFolder || "Library/Deliverables").replace(/^\/+|\/+$/g, "");
  const target = `${folder}/${filename}`;
  await ensureParentFolder(plugin.app, target);
  const existing = plugin.app.vault.getAbstractFileByPath(target);
  if (existing) {
    await plugin.app.vault.modify(existing, markdown);
  } else {
    await plugin.app.vault.create(target, markdown);
  }
  return target;
}

export function buildSynthesisMatrixMarkdown(plugin, opts = {}) {
  const sources = collectScopedSources(plugin, opts);
  const lines = [
    "---",
    `title: "Literature Synthesis Matrix"`,
    `date: ${todayIso()}`,
    "tags: [library, deliverable, synthesis-matrix]",
    `sources-count: ${sources.length}`,
    "---",
    "",
    "# Literature Synthesis Matrix",
    "",
    opts.tag ? `> Filtered by tag: #${String(opts.tag).replace(/^#+/, "")}` : "> Generated offline from Kasturi Research & PDF Studio annotations.",
    "",
    "| Source | Core Claim | Methodology | Key Results / Evidence | Limitations | Open Questions |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |"
  ];

  if (!sources.length) {
    lines.push("| _No annotated sources yet_ | — | — | — | — | — |");
  } else {
    for (const { path, entry, items } of sources) {
      const claims = items.filter((a) => normalizeObservationType(a.observationType) === "claim" || (a.tags || []).includes("thesis"));
      const methods = items.filter((a) => normalizeObservationType(a.observationType) === "method");
      const evidence = items.filter((a) =>
        normalizeObservationType(a.observationType) === "evidence" ||
        (a.tags || []).includes("results") ||
        (a.tags || []).includes("compute")
      );
      const limits = items.filter((a) => normalizeObservationType(a.observationType) === "limitation");
      const questions = items.filter((a) => normalizeObservationType(a.observationType) === "question" || (a.tags || []).includes("question"));

      const fmtList = (arr) => arr.slice(0, 3).map((a) => formatSnippetWithPage(path, a)).join("; ");
      const srcLink = entry.notePath ? `[[${entry.notePath}|${entry.title || basenameOf(path)}]]` : `[[${path}|${entry.title || basenameOf(path)}]]`;
      const meta = [entry.author, entry.year].filter(Boolean).join(", ");
      const srcCell = meta ? `${srcLink} (${meta})` : srcLink;

      lines.push(
        `| ${mdCell(srcCell)} | ${mdCell(fmtList(claims))} | ${mdCell(fmtList(methods))} | ${mdCell(fmtList(evidence))} | ${mdCell(fmtList(limits))} | ${mdCell(fmtList(questions))} |`
      );
    }
  }
  lines.push("");
  return { markdown: lines.join("\n"), count: sources.length };
}

export async function exportSynthesisMatrix(plugin, opts = {}) {
  const { markdown, count } = buildSynthesisMatrixMarkdown(plugin, opts);
  const path = await writeDeliverableFile(plugin, "Literature Synthesis Matrix.md", markdown);
  if (opts.open !== false && plugin.app.workspace.openLinkText) {
    await plugin.app.workspace.openLinkText(path, "", "split");
  }
  new Notice(`Exported Literature Synthesis Matrix (${count} source(s)) → ${path}`);
  return { path, count, markdown };
}

export function buildStudyFlashcardsMarkdown(plugin, opts = {}) {
  const sources = collectScopedSources(plugin, opts);
  const cards = [];

  for (const { path, entry, items } of sources) {
    const title = entry.title || basenameOf(path);
    for (const a of items) {
      const obs = normalizeObservationType(a.observationType);
      const tags = a.tags || [];
      const isStudy =
        obs === "question" ||
        obs === "claim" ||
        tags.includes("definition") ||
        tags.includes("question") ||
        tags.includes("thesis") ||
        Boolean(a.note);
      if (!isStudy) continue;

      const label = observationMeta(obs).label;
      const promptTitle = a.note
        ? normalizeSpace(a.note).slice(0, 120)
        : `[${label}] ${normalizeSpace(a.selectedText).slice(0, 96)}...`;
      const answerParts = [];
      if (a.selectedText) answerParts.push(`> ${normalizeSpace(a.selectedText)}`);
      if (a.note) answerParts.push(`**Synthesis (${label}):** ${normalizeSpace(a.note)}`);
      const tagStr = tags.length ? tags.map((t) => `#${t}`).join(" ") : "";
      answerParts.push(`Source: [[${path}#page=${a.page}|${title} · p. ${a.page}]]${tagStr ? ` · ${tagStr}` : ""}`);
      cards.push({ summary: promptTitle, body: answerParts.join("<br/><br/>") });
    }
  }

  const lines = [
    "---",
    `title: "Study Flashcards & Revision Deck"`,
    `date: ${todayIso()}`,
    "tags: [library, deliverable, flashcards, study]",
    `cards-count: ${cards.length}`,
    "---",
    "",
    "# Study Flashcards & Revision Deck",
    "",
    `> Built from \`#definition\`, \`#question\`, \`#thesis\`, and research observations across your PDF library.`,
    ""
  ];

  if (!cards.length) {
    lines.push("_No `#definition`, `#question`, `#thesis`, or annotated highlights found yet._", "");
  } else {
    cards.forEach((c, idx) => {
      lines.push("<details>");
      lines.push(`  <summary>Card ${idx + 1} — ${c.summary.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</summary>`);
      lines.push(`  <p>${c.body}</p>`);
      lines.push("</details>");
      lines.push("");
    });
  }
  return { markdown: lines.join("\n"), count: cards.length };
}

export async function exportStudyFlashcards(plugin, opts = {}) {
  const { markdown, count } = buildStudyFlashcardsMarkdown(plugin, opts);
  const path = await writeDeliverableFile(plugin, "Study Flashcards Pack.md", markdown);
  if (opts.open !== false && plugin.app.workspace.openLinkText) {
    await plugin.app.workspace.openLinkText(path, "", "split");
  }
  new Notice(`Exported Study Flashcards (${count} card(s)) → ${path}`);
  return { path, count, markdown };
}

export function buildAnnotatedBibliographyMarkdown(plugin, opts = {}) {
  const sources = collectScopedSources(plugin, opts);
  const lines = [
    "---",
    `title: "Annotated Bibliography & Quote Dossier"`,
    `date: ${todayIso()}`,
    "tags: [library, deliverable, bibliography]",
    `sources-count: ${sources.length}`,
    "---",
    "",
    "# Annotated Bibliography & Quote Dossier",
    ""
  ];

  if (!sources.length) {
    lines.push("_No annotated PDFs found in Kasturi Research & PDF Studio._", "");
    return { markdown: lines.join("\n"), count: 0 };
  }

  let totalQuotes = 0;
  for (const { path, entry, items } of sources) {
    const title = entry.title || basenameOf(path);
    const citationMeta = [entry.author || "Unknown Author", entry.year || "n.d."].filter(Boolean).join(" · ");
    lines.push(`## ${title}`);
    lines.push(`- **Citation:** ${citationMeta} · **PDF:** [[${path}]]${entry.notePath ? ` · **Companion Note:** [[${entry.notePath}]]` : ""}`);
    lines.push(`- **Status:** \`${entry.status || "reading"}\` · **Progress:** p. ${entry.currentPage || 1}/${entry.totalPages || "?"} · **Observations:** ${items.length}`);
    lines.push("");

    for (const a of items) {
      totalQuotes++;
      const obs = observationMeta(a.observationType).label;
      const tags = (a.tags || []).length ? ` · ${a.tags.map((t) => `#${t}`).join(" ")}` : "";
      lines.push(`> [!quote] [${obs}] · [[${path}#page=${a.page}|p. ${a.page}]]${tags}`);
      if (a.selectedText) lines.push(`> ${a.selectedText}`);
      if (a.note) {
        lines.push(">");
        lines.push(`> **Note:** ${a.note.replace(/\n/g, "\n> ")}`);
      }
      lines.push("");
    }
  }
  return { markdown: lines.join("\n"), count: totalQuotes };
}

export async function exportAnnotatedBibliography(plugin, opts = {}) {
  const { markdown, count } = buildAnnotatedBibliographyMarkdown(plugin, opts);
  const path = await writeDeliverableFile(plugin, "Annotated Bibliography Dossier.md", markdown);
  if (opts.open !== false && plugin.app.workspace.openLinkText) {
    await plugin.app.workspace.openLinkText(path, "", "split");
  }
  new Notice(`Exported Annotated Bibliography (${count} citation(s)) → ${path}`);
  return { path, count, markdown };
}
