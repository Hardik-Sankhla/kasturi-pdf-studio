"use strict";
/*
 * Kasturi Research & PDF Studio — Social Shareables, PNG Flex Cards & GitHub Profile README SVG Engine (MIT License)
 */
import { Modal, Notice } from "obsidian";
import { OBSERVATION_TYPES, todayIso } from "./constants.js";
import { ensureParentFolder, getLibrarySummary } from "./library-sync.js";

export const SHARE_THEMES = {
  kasturiDark: {
    id: "kasturiDark",
    label: "Kasturi Night",
    bg1: "#161417",
    bg2: "#221b22",
    cardBg: "rgba(255,255,255,0.045)",
    border: "rgba(245,224,220,0.28)",
    text: "#ede7e4",
    muted: "#a69b9f",
    accent: "#f5e0dc",
    secondary: "#e8b878",
    pillBg: "rgba(245,224,220,0.14)",
    badgeBg: "rgba(232,184,120,0.16)"
  },
  alabasterLight: {
    id: "alabasterLight",
    label: "Alabaster Paper",
    bg1: "#f2efe9",
    bg2: "#e8e2d7",
    cardBg: "rgba(255,255,255,0.72)",
    border: "rgba(180,80,106,0.28)",
    text: "#3d3a36",
    muted: "#6c6f85",
    accent: "#b4506a",
    secondary: "#df8e1d",
    pillBg: "rgba(180,80,106,0.12)",
    badgeBg: "rgba(223,142,29,0.16)"
  },
  midnightOled: {
    id: "midnightOled",
    label: "Midnight OLED",
    bg1: "#09080b",
    bg2: "#141118",
    cardBg: "rgba(255,255,255,0.04)",
    border: "rgba(232,184,120,0.32)",
    text: "#f4efec",
    muted: "#9a8f94",
    accent: "#e8b878",
    secondary: "#f5e0dc",
    pillBg: "rgba(232,184,120,0.14)",
    badgeBg: "rgba(245,224,220,0.14)"
  },
  kyotoMint: {
    id: "kyotoMint",
    label: "Kyoto Sage",
    bg1: "#111817",
    bg2: "#182321",
    cardBg: "rgba(255,255,255,0.045)",
    border: "rgba(130,196,184,0.32)",
    text: "#eaf4f1",
    muted: "#9ab3ad",
    accent: "#82c4b8",
    secondary: "#f5e0dc",
    pillBg: "rgba(130,196,184,0.15)",
    badgeBg: "rgba(245,224,220,0.15)"
  }
};

export const SHARE_RATIOS = {
  post: { id: "post", label: "Post 16:9", width: 1200, height: 675 },
  square: { id: "square", label: "Square 1:1", width: 1080, height: 1080 },
  story: { id: "story", label: "Story 9:16", width: 1080, height: 1920 }
};

export function computeLiveShareStats(plugin, app, opts = {}) {
  const libItems = plugin ? getLibrarySummary(plugin) : [];
  const readingItems = libItems.filter((i) => i.status === "reading");
  const completedBooks = libItems.filter((i) => i.status === "completed").length;
  const totalHighlights = libItems.reduce((s, i) => s + (i.annotationsCount || 0), 0);
  const totalMinutes = libItems.reduce((s, i) => s + (i.readingTimeMinutes || 0), 0);
  const studyHours = Math.round((totalMinutes / 60) * 10) / 10;

  const obsCounts = {};
  for (const t of OBSERVATION_TYPES) obsCounts[t.id] = 0;
  for (const item of libItems) {
    const bd = item.observationsBreakdown || {};
    for (const [k, v] of Object.entries(bd)) {
      obsCounts[k] = (obsCounts[k] || 0) + (v || 0);
    }
  }
  const researchObs = (obsCounts.claim || 0) + (obsCounts.evidence || 0) + (obsCounts.method || 0) + (obsCounts.question || 0) + (obsCounts.limitation || 0);

  const tagCounts = new Map();
  for (const item of libItems) {
    for (const t of item.tags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  }
  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([t]) => `#${t}`);

  const featuredBook =
    readingItems.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0))[0] ||
    libItems.sort((a, b) => (b.annotationsCount || 0) - (a.annotationsCount || 0))[0] ||
    null;

  // Workspace stats via Obsidian vault/metadataCache when available
  const mdFiles = (app && app.vault && app.vault.getMarkdownFiles ? app.vault.getMarkdownFiles() : []) || [];
  let tasksDone = Number(opts.tasksDone || 0);
  let tasksTotal = Number(opts.tasksTotal || 0);
  if (app && app.metadataCache && !tasksTotal) {
    for (const f of mdFiles.slice(0, 300)) {
      const listItems = app.metadataCache.getFileCache(f)?.listItems || [];
      for (const li of listItems) {
        if (li.task != null) {
          tasksTotal++;
          if (li.task !== " ") tasksDone++;
        }
      }
    }
  }

  const milestones = [];
  if (totalHighlights >= 1) milestones.push("First Highlight");
  if (totalHighlights >= 25) milestones.push("Deep Annotator (25+)");
  if (researchObs >= 5) milestones.push("Research Synthesizer");
  if (studyHours >= 1) milestones.push(`${studyHours}h Offline Focus`);
  if (completedBooks >= 1) milestones.push(`${completedBooks} Completed`);
  if (tasksDone >= 10) milestones.push(`${tasksDone}+ Tasks Shipped`);
  if (mdFiles.length >= 25) milestones.push(`${mdFiles.length} Notes Architect`);
  if (!milestones.length) milestones.push("Kasturi Reader Ready");

  return {
    totalWorks: libItems.length,
    activeReading: readingItems.length,
    completedBooks,
    totalHighlights,
    researchObs,
    obsCounts,
    studyHours,
    totalMinutes: Math.round(totalMinutes),
    topTags,
    featuredBook,
    notesCount: mdFiles.length,
    tasksDone,
    tasksTotal,
    milestones: milestones.slice(0, 5),
    date: todayIso()
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawKasturiBlossom(ctx, cx, cy, scale, rot, fill) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.fillStyle = fill;
  for (let i = 0; i < 5; i++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.bezierCurveTo(-9, -15, -15, -28, -8, -36);
    ctx.bezierCurveTo(-3, -39, -1, -33, 0, -30);
    ctx.bezierCurveTo(1, -33, 3, -39, 8, -36);
    ctx.bezierCurveTo(15, -28, 9, -15, 0, -4);
    ctx.fill();
  }
  ctx.restore();
}

export function renderShareCardCanvas(canvas, stats, options = {}) {
  const theme = SHARE_THEMES[options.themeId] || SHARE_THEMES.kasturiDark;
  const ratio = SHARE_RATIOS[options.ratioId] || SHARE_RATIOS.post;
  const mode = options.mode || "reading"; // "reading" | "workspace" | "dual"
  const handle = String(options.handle || "@kasturi.reader").trim();

  canvas.width = ratio.width;
  canvas.height = ratio.height;
  const ctx = canvas.getContext("2d");
  const W = ratio.width;
  const H = ratio.height;

  // Gradient Background
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(1, theme.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient Kasturi glow + blossoms
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.14, 10, W * 0.85, H * 0.14, W * 0.45);
  glow.addColorStop(0, theme.pillBg);
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  drawKasturiBlossom(ctx, W - 95, 92, 1.35, 0.25, theme.pillBg);
  drawKasturiBlossom(ctx, 110, H - 90, 1.05, -0.4, theme.badgeBg);

  const pad = Math.round(W * 0.055);
  const innerW = W - pad * 2;
  const isTall = ratio.id !== "post";

  // Top Pill Badge + Date
  ctx.font = "700 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  const modeBadge =
    mode === "workspace"
      ? "KASTURI WORKSPACE OS · BUILD WRAPPED"
      : mode === "dual"
        ? "KASTURI OS · READING × BUILD WRAPPED"
        : "KASTURI LIBRARY · READING WRAPPED";
  drawRoundedRect(ctx, pad, pad, Math.min(innerW * 0.72, modeBadge.length * 14.5 + 34), 42, 21);
  ctx.fillStyle = theme.pillBg;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.fillText(modeBadge, pad + 18, pad + 28);

  ctx.textAlign = "right";
  ctx.fillStyle = theme.muted;
  ctx.font = "600 22px ui-monospace, monospace";
  ctx.fillText(stats.date || todayIso(), W - pad, pad + 28);
  ctx.textAlign = "left";

  // Hero Headline
  const heroY = pad + 106;
  ctx.fillStyle = theme.text;
  ctx.font = `800 ${isTall ? 56 : 48}px Inter, -apple-system, sans-serif`;
  const headline =
    mode === "workspace"
      ? "Shipping Deep Work Offline"
      : mode === "dual"
        ? "Read Deep. Build Fast."
        : "Offline Reading & Research Log";
  ctx.fillText(headline, pad, heroY);

  ctx.fillStyle = theme.muted;
  ctx.font = "500 25px Inter, -apple-system, sans-serif";
  ctx.fillText(`${handle} · Obsidian + Kasturi Theme`, pad, heroY + 40);

  // 4-Card KPI Grid
  const kpiTop = heroY + 76;
  const kpiCols = isTall ? 2 : 4;
  const gap = 18;
  const cardW = (innerW - gap * (kpiCols - 1)) / kpiCols;
  const cardH = isTall ? 156 : 148;

  const kpis =
    mode === "workspace"
      ? [
          { label: "TASKS SHIPPED", val: String(stats.tasksDone || 0), sub: `of ${stats.tasksTotal || 0} tracked` },
          { label: "NOTES INDEXED", val: String(stats.notesCount || 0), sub: "Markdown vault" },
          { label: "DEEP READING", val: `${stats.studyHours}h`, sub: `${stats.activeReading} active works` },
          { label: "OBSERVATIONS", val: String(stats.totalHighlights), sub: `${stats.researchObs} structured` }
        ]
      : mode === "dual"
        ? [
            { label: "HIGHLIGHTS", val: String(stats.totalHighlights), sub: `${stats.researchObs} claims/evidence` },
            { label: "OFFLINE STUDY", val: `${stats.studyHours}h`, sub: `${stats.completedBooks} completed` },
            { label: "TASKS SHIPPED", val: String(stats.tasksDone || 0), sub: "Workspace flow" },
            { label: "NOTES GRAPH", val: String(stats.notesCount || 0), sub: "Local-first vault" }
          ]
        : [
            { label: "LIBRARY WORKS", val: String(stats.totalWorks), sub: `${stats.activeReading} currently reading` },
            { label: "HIGHLIGHTS", val: String(stats.totalHighlights), sub: `${stats.researchObs} claims/methods` },
            { label: "STUDY TIME", val: `${stats.studyHours}h`, sub: `${stats.totalMinutes} mins offline` },
            { label: "COMPLETED", val: String(stats.completedBooks), sub: (stats.topTags[0] || "#research") }
          ];

  kpis.forEach((k, i) => {
    const col = i % kpiCols;
    const row = Math.floor(i / kpiCols);
    const x = pad + col * (cardW + gap);
    const y = kpiTop + row * (cardH + gap);

    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fillStyle = theme.cardBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = theme.muted;
    ctx.font = "700 16px ui-monospace, monospace";
    ctx.fillText(k.label, x + 22, y + 36);

    ctx.fillStyle = i === 0 ? theme.accent : theme.text;
    ctx.font = "800 44px ui-monospace, monospace";
    ctx.fillText(k.val, x + 22, y + 92);

    ctx.fillStyle = theme.secondary;
    ctx.font = "600 17px Inter, sans-serif";
    ctx.fillText(k.sub, x + 22, y + 126);
  });

  // Featured Book / Progress Card
  const kpiRows = Math.ceil(kpis.length / kpiCols);
  const featureTop = kpiTop + kpiRows * (cardH + gap) + 12;
  const featureH = 148;
  drawRoundedRect(ctx, pad, featureTop, innerW, featureH, 18);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Vertical book spine bar
  drawRoundedRect(ctx, pad + 20, featureTop + 22, 8, featureH - 44, 4);
  ctx.fillStyle = theme.accent;
  ctx.fill();

  const fb = stats.featuredBook;
  const featureTitle = fb
    ? fb.title
    : mode === "workspace"
      ? "Kasturi Workspace OS · Zero-Telemetry Local Productivity"
      : "No active PDF yet — Open any PDF to track progress";
  const featureSub = fb
    ? `${fb.author || "Offline Library"} · Page ${fb.currentPage}/${fb.totalPages || "?"} · ${fb.annotationsCount} highlights`
    : `${stats.notesCount} vault notes · ${stats.tasksDone} completed tasks`;
  const featurePct = fb ? fb.percentComplete || 0 : stats.tasksTotal ? Math.round((stats.tasksDone / stats.tasksTotal) * 100) : 100;

  ctx.fillStyle = theme.muted;
  ctx.font = "700 15px ui-monospace, monospace";
  ctx.fillText("CURRENT SPOTLIGHT", pad + 44, featureTop + 34);

  ctx.fillStyle = theme.text;
  ctx.font = "700 28px Inter, sans-serif";
  ctx.fillText(featureTitle.slice(0, isTall ? 38 : 58), pad + 44, featureTop + 72);

  ctx.fillStyle = theme.muted;
  ctx.font = "500 19px Inter, sans-serif";
  ctx.fillText(featureSub.slice(0, 74), pad + 44, featureTop + 102);

  // Progress bar
  const barX = pad + 44;
  const barY = featureTop + 118;
  const barW = innerW - 140;
  drawRoundedRect(ctx, barX, barY, barW, 10, 5);
  ctx.fillStyle = "rgba(128,128,128,0.25)";
  ctx.fill();
  const fillW = Math.max(12, Math.round((barW * Math.min(100, Math.max(0, featurePct))) / 100));
  const barGrad = ctx.createLinearGradient(barX, barY, barX + fillW, barY);
  barGrad.addColorStop(0, theme.accent);
  barGrad.addColorStop(1, theme.secondary);
  drawRoundedRect(ctx, barX, barY, fillW, 10, 5);
  ctx.fillStyle = barGrad;
  ctx.fill();

  ctx.fillStyle = theme.accent;
  ctx.font = "700 19px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(`${featurePct}%`, W - pad - 22, barY + 10);
  ctx.textAlign = "left";

  // Milestones Strip (especially great for Story / Square or footer)
  let msX = pad;
  const msY = featureTop + featureH + 28;
  if (msY + 60 < H - 40) {
    ctx.font = "700 17px ui-monospace, monospace";
    for (const ms of stats.milestones) {
      const tw = ms.length * 10.5 + 28;
      if (msX + tw > W - pad) break;
      drawRoundedRect(ctx, msX, msY, tw, 36, 18);
      ctx.fillStyle = theme.badgeBg;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = theme.secondary;
      ctx.fillText(`★ ${ms}`, msX + 14, msY + 23);
      msX += tw + 10;
    }
  }

  // Footer Brand
  ctx.fillStyle = theme.muted;
  ctx.font = "600 18px ui-monospace, monospace";
  ctx.fillText("github.com/Hardik-Sankhla/obsidian-kasturi", pad, H - pad + 10);
  ctx.textAlign = "right";
  ctx.fillStyle = theme.accent;
  ctx.fillText("Kasturi OS", W - pad, H - pad + 10);
  ctx.textAlign = "left";
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildGithubStatsSvg(stats, opts = {}) {
  const theme = SHARE_THEMES[opts.themeId] || SHARE_THEMES.kasturiDark;
  const mode = opts.mode || "dual";
  const handle = escapeXml(opts.handle || "@kasturi.reader");
  const fb = stats.featuredBook;
  const spotlight = escapeXml((fb ? `${fb.title} (${fb.percentComplete || 0}%)` : "Local-First Research & Build OS").slice(0, 52));
  const msText = escapeXml(stats.milestones.slice(0, 3).join(" · "));

  const colA = mode === "workspace" ? `${stats.tasksDone || 0}` : `${stats.totalHighlights}`;
  const lblA = mode === "workspace" ? "TASKS SHIPPED" : "HIGHLIGHTS";
  const colB = mode === "workspace" ? `${stats.notesCount}` : `${stats.studyHours}h`;
  const lblB = mode === "workspace" ? "VAULT NOTES" : "STUDY TIME";
  const colC = `${stats.researchObs}`;
  const lblC = "OBSERVATIONS";
  const colD = mode === "reading" ? `${stats.completedBooks}` : `${stats.totalWorks}`;
  const lblD = mode === "reading" ? "COMPLETED" : "LIBRARY WORKS";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="230" viewBox="0 0 680 230" role="img" aria-label="Kasturi Workspace &amp; Reading Stats">
  <defs>
    <linearGradient id="kbg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.bg1}" />
      <stop offset="100%" stop-color="${theme.bg2}" />
    </linearGradient>
    <linearGradient id="kbar" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${theme.accent}" />
      <stop offset="100%" stop-color="${theme.secondary}" />
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="678" height="228" rx="14" fill="url(#kbg)" stroke="${theme.accent}" stroke-opacity="0.35" stroke-width="1.5"/>
  <text x="26" y="38" fill="${theme.accent}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="13" font-weight="700" letter-spacing="1.2">KASTURI WORKSPACE &amp; READING OS</text>
  <text x="654" y="38" text-anchor="end" fill="${theme.muted}" font-family="ui-monospace,monospace" font-size="12">${handle} · ${escapeXml(stats.date)}</text>
  <rect x="26" y="54" width="148" height="72" rx="10" fill="${theme.accent}" fill-opacity="0.06" stroke="${theme.accent}" stroke-opacity="0.22"/>
  <rect x="186" y="54" width="148" height="72" rx="10" fill="${theme.accent}" fill-opacity="0.06" stroke="${theme.accent}" stroke-opacity="0.22"/>
  <rect x="346" y="54" width="148" height="72" rx="10" fill="${theme.accent}" fill-opacity="0.06" stroke="${theme.accent}" stroke-opacity="0.22"/>
  <rect x="506" y="54" width="148" height="72" rx="10" fill="${theme.accent}" fill-opacity="0.06" stroke="${theme.accent}" stroke-opacity="0.22"/>
  <text x="40" y="76" fill="${theme.muted}" font-family="ui-monospace,monospace" font-size="10.5" font-weight="700">${lblA}</text>
  <text x="40" y="110" fill="${theme.accent}" font-family="ui-monospace,monospace" font-size="26" font-weight="800">${colA}</text>
  <text x="200" y="76" fill="${theme.muted}" font-family="ui-monospace,monospace" font-size="10.5" font-weight="700">${lblB}</text>
  <text x="200" y="110" fill="${theme.text}" font-family="ui-monospace,monospace" font-size="26" font-weight="800">${colB}</text>
  <text x="360" y="76" fill="${theme.muted}" font-family="ui-monospace,monospace" font-size="10.5" font-weight="700">${lblC}</text>
  <text x="360" y="110" fill="${theme.secondary}" font-family="ui-monospace,monospace" font-size="26" font-weight="800">${colC}</text>
  <text x="520" y="76" fill="${theme.muted}" font-family="ui-monospace,monospace" font-size="10.5" font-weight="700">${lblD}</text>
  <text x="520" y="110" fill="${theme.text}" font-family="ui-monospace,monospace" font-size="26" font-weight="800">${colD}</text>
  <rect x="26" y="140" width="628" height="44" rx="10" fill="${theme.accent}" fill-opacity="0.05" stroke="${theme.accent}" stroke-opacity="0.18"/>
  <rect x="36" y="149" width="4" height="26" rx="2" fill="url(#kbar)"/>
  <text x="50" y="166" fill="${theme.text}" font-family="Inter,-apple-system,sans-serif" font-size="13" font-weight="600">${spotlight}</text>
  <text x="26" y="208" fill="${theme.secondary}" font-family="ui-monospace,monospace" font-size="11.5" font-weight="600">Milestones: ${msText}</text>
  <text x="654" y="208" text-anchor="end" fill="${theme.muted}" font-family="ui-monospace,monospace" font-size="11">Obsidian · Kasturi 🌸</text>
</svg>`;
}

export function buildGithubReadmeSnippet(stats, opts = {}) {
  const svgFile = opts.svgPath || "./assets/kasturi-stats.svg";
  const badges = [
    `![Kasturi OS](https://img.shields.io/badge/Kasturi_OS-Obsidian-f5e0dc?style=for-the-badge&logo=obsidian&logoColor=161417&labelColor=161417)`,
    `![Highlights](https://img.shields.io/badge/Highlights-${stats.totalHighlights}-e8b878?style=for-the-badge&labelColor=161417)`,
    `![Deep Study](https://img.shields.io/badge/Offline_Study-${stats.studyHours}h-82c4b8?style=for-the-badge&labelColor=161417)`
  ].join(" ");
  return [
    "### Reading & Workspace OS Stats (Powered by [Kasturi](https://github.com/Hardik-Sankhla/obsidian-kasturi))",
    "",
    badges,
    "",
    `<p align="left">`,
    `  <picture>`,
    `    <source media="(prefers-color-scheme: dark)" srcset="${svgFile}" />`,
    `    <img alt="Kasturi Reading & Workspace Stats" src="${svgFile.replace(".svg", "-light.svg")}" width="680" />`,
    `  </picture>`,
    `</p>`,
    "",
    `| Metric | Value |`,
    `| :--- | :--- |`,
    `| Library Works | ${stats.totalWorks} (${stats.activeReading} active, ${stats.completedBooks} completed) |`,
    `| Highlights & Observations | ${stats.totalHighlights} (${stats.researchObs} claims/evidence/methods) |`,
    `| Offline Study Time | ${stats.studyHours}h (${stats.totalMinutes}m) |`,
    `| Tasks Shipped / Notes | ${stats.tasksDone || 0} done · ${stats.notesCount} notes |`,
    `| Unlocked Milestones | ${stats.milestones.join(", ")} |`,
    ""
  ].join("\n");
}

export function buildSocialCaption(stats) {
  const fb = stats.featuredBook ? `Currently reading "${stats.featuredBook.title}" (${stats.featuredBook.percentComplete || 0}%). ` : "";
  return `${fb}${stats.totalHighlights} highlights & ${stats.researchObs} structured research observations logged across ${stats.studyHours}h of offline focus in Obsidian + Kasturi 🌸 #obsidian #kasturi #pkm #readingwrapped`;
}

export class ShareableStudioModal extends Modal {
  constructor(app, plugin, opts = {}) {
    super(app);
    this.plugin = plugin;
    this.themeId = opts.themeId || "kasturiDark";
    this.ratioId = opts.ratioId || "post";
    this.mode = opts.mode || "reading";
    this.handle = opts.handle || "@kasturi.reader";
    this.tab = "card";
    this.stats = computeLiveShareStats(plugin, app, opts);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("pdf-studio-share-modal");
    if (this.modalEl && this.modalEl.classList) this.modalEl.classList.add("kasturi-wide-modal");

    const head = contentEl.createDiv({ cls: "pdf-studio-share-head" });
    head.createEl("h2", { text: "Kasturi Shareable & GitHub Profile Studio" });
    head.createDiv({ cls: "pdf-studio-share-sub", text: "Export high-res PNG share cards or SVG + Markdown widgets for your GitHub profile README.md." });

    const controls = contentEl.createDiv({ cls: "pdf-studio-share-controls" });
    const modeSel = controls.createEl("select", { cls: "pdf-studio-share-select" });
    for (const [k, v] of [["reading", "Reading Wrapped"], ["workspace", "Workspace & Engineering"], ["dual", "Dual Reading × Build"]]) {
      const o = modeSel.createEl("option", { value: k, text: v });
      if (k === this.mode) o.selected = true;
    }

    const themeSel = controls.createEl("select", { cls: "pdf-studio-share-select" });
    for (const t of Object.values(SHARE_THEMES)) {
      const o = themeSel.createEl("option", { value: t.id, text: t.label });
      if (t.id === this.themeId) o.selected = true;
    }

    const ratioSel = controls.createEl("select", { cls: "pdf-studio-share-select" });
    for (const r of Object.values(SHARE_RATIOS)) {
      const o = ratioSel.createEl("option", { value: r.id, text: r.label });
      if (r.id === this.ratioId) o.selected = true;
    }

    const handleIn = controls.createEl("input", { cls: "pdf-studio-share-input", type: "text", value: this.handle });
    handleIn.placeholder = "@handle";

    const tabs = contentEl.createDiv({ cls: "pdf-studio-share-tabs" });
    const cardTabBtn = tabs.createEl("button", { cls: "pdf-studio-btn is-primary", text: "Social PNG Card" });
    const ghTabBtn = tabs.createEl("button", { cls: "pdf-studio-btn", text: "GitHub profile README.md" });

    const cardPane = contentEl.createDiv({ cls: "pdf-studio-share-pane" });
    const canvas = cardPane.createEl("canvas", { cls: "pdf-studio-share-canvas" });

    const cardActions = cardPane.createDiv({ cls: "pdf-studio-share-actions" });
    const dlBtn = cardActions.createEl("button", { cls: "pdf-studio-btn is-primary", text: "Save PNG to Vault & Download" });
    const copyImgBtn = cardActions.createEl("button", { cls: "pdf-studio-btn", text: "Copy PNG Image" });
    const copyCapBtn = cardActions.createEl("button", { cls: "pdf-studio-btn", text: "Copy Social Caption" });

    const ghPane = contentEl.createDiv({ cls: "pdf-studio-share-pane" });
    ghPane.style.display = "none";
    const ghPreview = ghPane.createDiv({ cls: "pdf-studio-share-svg-box" });
    const ghCode = ghPane.createEl("textarea", { cls: "pdf-studio-share-code" });
    ghCode.rows = 8;
    const ghActions = ghPane.createDiv({ cls: "pdf-studio-share-actions" });
    const saveSvgBtn = ghActions.createEl("button", { cls: "pdf-studio-btn is-primary", text: "Save Dark + Light SVGs to Vault" });
    const copyGhBtn = ghActions.createEl("button", { cls: "pdf-studio-btn", text: "Copy GitHub README Snippet" });
    const copySvgBtn = ghActions.createEl("button", { cls: "pdf-studio-btn", text: "Copy Raw SVG" });

    const redraw = () => {
      renderShareCardCanvas(canvas, this.stats, {
        themeId: this.themeId,
        ratioId: this.ratioId,
        mode: this.mode,
        handle: this.handle
      });
      const svgText = buildGithubStatsSvg(this.stats, { themeId: this.themeId, mode: this.mode, handle: this.handle });
      const img = activeDocument.createElement("img");
      img.alt = "GitHub Profile Stats SVG Preview";
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      ghPreview.replaceChildren(img);
      ghCode.value = buildGithubReadmeSnippet(this.stats, { svgPath: "./assets/kasturi-stats.svg" });
    };

    const setActiveTab = (t) => {
      this.tab = t;
      cardPane.style.display = t === "card" ? "flex" : "none";
      ghPane.style.display = t === "github" ? "flex" : "none";
      cardTabBtn.classList.toggle("is-primary", t === "card");
      ghTabBtn.classList.toggle("is-primary", t === "github");
    };

    cardTabBtn.addEventListener("click", () => setActiveTab("card"));
    ghTabBtn.addEventListener("click", () => setActiveTab("github"));
    modeSel.addEventListener("change", () => { this.mode = modeSel.value; redraw(); });
    themeSel.addEventListener("change", () => { this.themeId = themeSel.value; redraw(); });
    ratioSel.addEventListener("change", () => { this.ratioId = ratioSel.value; redraw(); });
    handleIn.addEventListener("input", () => { this.handle = handleIn.value; redraw(); });

    dlBtn.addEventListener("click", () => {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const folder = (this.plugin && this.plugin.settings.shareablesFolder) || "Attachments/Shareables";
        const filePath = `${folder}/kasturi-${this.mode}-${this.stats.date}.png`;
        if (this.app.vault.createBinary) {
          await ensureParentFolder(this.app, filePath);
          const buf = await blob.arrayBuffer();
          const ex = this.app.vault.getAbstractFileByPath(filePath);
          if (ex && this.app.vault.modifyBinary) await this.app.vault.modifyBinary(ex, buf);
          else await this.app.vault.createBinary(filePath, buf);
        }
        const url = URL.createObjectURL(blob);
        const a = activeDocument.createElement("a");
        a.href = url;
        a.download = `kasturi-${this.mode}-${this.stats.date}.png`;
        a.click();
        URL.revokeObjectURL(url);
        new Notice(`Saved PNG to ${filePath}`);
      }, "image/png");
    });

    copyImgBtn.addEventListener("click", () => {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          if (typeof ClipboardItem !== "undefined" && navigator.clipboard && navigator.clipboard.write) {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            new Notice("Copied PNG image to clipboard");
            return;
          }
        } catch (_e) {}
        new Notice("Image clipboard unavailable here — use Save PNG instead");
      }, "image/png");
    });

    copyCapBtn.addEventListener("click", async () => {
      const caption = buildSocialCaption(this.stats);
      try { await navigator.clipboard.writeText(caption); } catch (_e) {}
      new Notice("Copied social caption");
    });

    saveSvgBtn.addEventListener("click", async () => {
      const folder = (this.plugin && this.plugin.settings.shareablesFolder) || "Attachments/Shareables";
      const darkSvg = buildGithubStatsSvg(this.stats, { themeId: "kasturiDark", mode: this.mode, handle: this.handle });
      const lightSvg = buildGithubStatsSvg(this.stats, { themeId: "alabasterLight", mode: this.mode, handle: this.handle });
      await ensureParentFolder(this.app, `${folder}/kasturi-stats.svg`);
      for (const [name, content] of [["kasturi-stats.svg", darkSvg], ["kasturi-stats-light.svg", lightSvg]]) {
        const p = `${folder}/${name}`;
        const ex = this.app.vault.getAbstractFileByPath(p);
        if (ex) await this.app.vault.modify(ex, content);
        else await this.app.vault.create(p, content);
      }
      new Notice(`Saved Dark & Light GitHub SVGs to ${folder}/`);
    });

    copyGhBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(ghCode.value); } catch (_e) {}
      new Notice("Copied GitHub profile README.md snippet");
    });

    copySvgBtn.addEventListener("click", async () => {
      const svgText = buildGithubStatsSvg(this.stats, { themeId: this.themeId, mode: this.mode, handle: this.handle });
      try { await navigator.clipboard.writeText(svgText); } catch (_e) {}
      new Notice("Copied raw SVG markup");
    });

    redraw();
  }

  onClose() {
    this.contentEl.empty();
  }
}

export function openShareableStudio(app, plugin, opts = {}) {
  new ShareableStudioModal(app, plugin, opts).open();
}
