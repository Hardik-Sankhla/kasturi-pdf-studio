"use strict";
/*
 * Kasturi Workbench — Constants, Palette, Icons & DOM Helpers (MIT License)
 */

export const VIEW_TYPE_KASTURI_SIDEBAR = "kasturi-studio-sidebar";
export const VIEW_TYPE_KASTURI_LIBRARY = "kasturi-library-sidebar";

export const DEFAULT_QUICK_TAGS = ["definition", "question", "thesis", "results", "compute", "insight"];

export const OBSERVATION_TYPES = [
  { id: "note", label: "Note", short: "Note", color: "#a69b9f" },
  { id: "claim", label: "Claim", short: "Claim", color: "#f5e0dc" },
  { id: "evidence", label: "Evidence", short: "Evid", color: "#8ce99a" },
  { id: "method", label: "Method", short: "Method", color: "#74c0fc" },
  { id: "question", label: "Question", short: "Q", color: "#ffe066" },
  { id: "limitation", label: "Limitation", short: "Limit", color: "#ff8787" }
];

export function normalizeObservationType(raw) {
  const s = String(raw || "").trim().toLowerCase();
  const match = OBSERVATION_TYPES.find((o) => o.id === s || o.label.toLowerCase() === s || o.short.toLowerCase() === s);
  return match ? match.id : "note";
}

export function observationMeta(id) {
  const norm = normalizeObservationType(id);
  return OBSERVATION_TYPES.find((o) => o.id === norm) || OBSERVATION_TYPES[0];
}

export const DEFAULT_SETTINGS = {
  color: "#f5e0dc",
  opacity: 0.45,
  paperMode: "default",
  autoOpenDrawer: true,
  recentColors: ["#f5e0dc", "#ffe066", "#8ce99a"],
  enableSelectionPopover: true,
  autoResumeReading: true,
  syncCompanionNotes: true,
  libraryNotesFolder: "Library/Notes",
  deliverablesFolder: "Library/Deliverables",
  shareablesFolder: "Attachments/Shareables",
  quickTagChips: DEFAULT_QUICK_TAGS.slice()
};

export const PALETTE = [
  { name: "Kasturi Rosewater", hex: "#f5e0dc" },
  { name: "Warm Canary", hex: "#ffe066" },
  { name: "Mint Sage", hex: "#8ce99a" },
  { name: "Sky Mist", hex: "#74c0fc" },
  { name: "Soft Lavender", hex: "#b197fc" },
  { name: "Sunset Peach", hex: "#ffa94d" },
  { name: "Coral Blush", hex: "#ff8787" },
  { name: "Emerald", hex: "#0bb57d" },
  { name: "Electric Blue", hex: "#2f7cf6" },
  { name: "Royal Purple", hex: "#8e44ec" },
  { name: "Buttercream", hex: "#fef08a" },
  { name: "Soft Peach", hex: "#fed7aa" },
  { name: "Rose Quartz", hex: "#fbcfe8" },
  { name: "Mint Frost", hex: "#bbf7d0" },
  { name: "Sage Leaf", hex: "#a7f3d0" },
  { name: "Seafoam", hex: "#99f6e4" },
  { name: "Ice Sky", hex: "#bae6fd" },
  { name: "Periwinkle", hex: "#c7d2fe" },
  { name: "Lilac Mist", hex: "#f5d0fe" },
  { name: "Classic Gold", hex: "#ffd000" }
];

export const POPOVER_SWATCHES = PALETTE.slice(0, 5);
export const INK_BAR_SWATCHES = PALETTE.slice(0, 6);
export const LIBRARY_STATUSES = ["unread", "reading", "completed", "reference"];
export const ANNOTATING_MODES = ["highlight", "underline", "note"];
export const SAVE_DEBOUNCE_MS = 300;
export const SYNC_DEBOUNCE_MS = 600;
export const MAX_HISTORY = 200;
export const CACHE_TTL_MS = 60000;
export const FENCE_START = "<!-- kasturi-annotations:start -->";
export const FENCE_END = "<!-- kasturi-annotations:end -->";
export const SVG_NS = "http://www.w3.org/2000/svg";

export const ICON_SHAPES = {
  cursor: [["path", { d: "M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z" }]],
  highlighter: [
    ["path", { d: "m9 11-6 6v3h9l3-3" }],
    ["path", { d: "m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" }]
  ],
  underline: [
    ["path", { d: "M6 4v6a6 6 0 0 0 12 0V4" }],
    ["line", { x1: "4", x2: "20", y1: "20", y2: "20" }]
  ],
  note: [
    ["path", { d: "M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z" }],
    ["path", { d: "M15 3v4a2 2 0 0 0 2 2h4" }]
  ],
  eraser: [
    ["path", { d: "m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" }],
    ["path", { d: "M22 21H7" }],
    ["path", { d: "m5 11 9 9" }]
  ],
  undo: [
    ["path", { d: "M9 14 4 9l5-5" }],
    ["path", { d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" }]
  ],
  redo: [
    ["path", { d: "m15 14 5-5-5-5" }],
    ["path", { d: "M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" }]
  ],
  quote: [
    ["path", { d: "M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" }],
    ["path", { d: "M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" }]
  ],
  callout: [
    ["path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }],
    ["path", { d: "M8 12a2 2 0 0 0 2-2V8H8" }],
    ["path", { d: "M14 12a2 2 0 0 0 2-2V8h-2" }]
  ],
  trash: [
    ["path", { d: "M3 6h18" }],
    ["path", { d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" }],
    ["path", { d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" }]
  ],
  exportFile: [
    ["path", { d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" }],
    ["path", { d: "M14 2v4a2 2 0 0 0 2 2h4" }],
    ["path", { d: "M12 18v-6" }],
    ["path", { d: "m9 15 3 3 3-3" }]
  ],
  pencil: [
    ["path", { d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" }],
    ["path", { d: "m15 5 4 4" }]
  ],
  close: [
    ["path", { d: "M18 6 6 18" }],
    ["path", { d: "m6 6 12 12" }]
  ],
  book: [
    ["path", { d: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" }]
  ],
  layoutDashboard: [
    ["rect", { width: "7", height: "9", x: "3", y: "3", rx: "1" }],
    ["rect", { width: "7", height: "5", x: "14", y: "3", rx: "1" }],
    ["rect", { width: "7", height: "9", x: "14", y: "12", rx: "1" }],
    ["rect", { width: "7", height: "5", x: "3", y: "16", rx: "1" }]
  ],
  home: [
    ["path", { d: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" }],
    ["path", { d: "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" }]
  ],
  link: [
    ["path", { d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" }],
    ["path", { d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" }]
  ],
  search: [
    ["circle", { cx: "11", cy: "11", r: "8" }],
    ["path", { d: "m21 21-4.3-4.3" }]
  ],
  sparkles: [
    ["path", { d: "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" }]
  ],
  share: [
    ["circle", { cx: "18", cy: "5", r: "3" }],
    ["circle", { cx: "6", cy: "12", r: "3" }],
    ["circle", { cx: "18", cy: "19", r: "3" }],
    ["line", { x1: "8.59", x2: "15.42", y1: "13.51", y2: "17.49" }],
    ["line", { x1: "15.41", x2: "8.59", y1: "6.51", y2: "10.49" }]
  ],
  sidebar: [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
    ["path", { d: "M15 3v18" }]
  ],
  expand: [
    ["path", { d: "M15 3h6v6" }],
    ["path", { d: "M9 21H3v-6" }],
    ["path", { d: "m21 3-7 7" }],
    ["path", { d: "m3 21 7-7" }]
  ],
  matrix: [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
    ["path", { d: "M3 9h18" }],
    ["path", { d: "M9 21V9" }]
  ],
  cards: [
    ["rect", { width: "16", height: "12", x: "4", y: "6", rx: "2" }],
    ["path", { d: "M8 6V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2" }]
  ],
  chevronLeft: [["path", { d: "m15 18-6-6 6-6" }]],
  chevronRight: [["path", { d: "m9 18 6-6-6-6" }]],
  plus: [
    ["path", { d: "M5 12h14" }],
    ["path", { d: "M12 5v14" }]
  ],
  copy: [
    ["rect", { width: "14", height: "14", x: "8", y: "8", rx: "2", ry: "2" }],
    ["path", { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" }]
  ],
  refresh: [
    ["path", { d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" }],
    ["path", { d: "M21 3v5h-5" }]
  ],
  menu: [
    ["line", { x1: "4", x2: "20", y1: "6", y2: "6" }],
    ["line", { x1: "4", x2: "20", y1: "12", y2: "12" }],
    ["line", { x1: "4", x2: "20", y1: "18", y2: "18" }]
  ],
  sliders: [
    ["line", { x1: "4", x2: "14", y1: "6", y2: "6" }],
    ["line", { x1: "18", x2: "20", y1: "6", y2: "6" }],
    ["line", { x1: "4", x2: "8", y1: "12", y2: "12" }],
    ["line", { x1: "12", x2: "20", y1: "12", y2: "12" }],
    ["line", { x1: "4", x2: "16", y1: "18", y2: "18" }],
    ["circle", { cx: "16", cy: "6", r: "2" }],
    ["circle", { cx: "10", cy: "12", r: "2" }],
    ["circle", { cx: "18", cy: "18", r: "2" }]
  ],
  layers: [
    ["path", { d: "m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" }],
    ["path", { d: "m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" }],
    ["path", { d: "m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" }]
  ]
};

export function createIconEl(name, size = 16) {
  const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const [shape, attrs] of ICON_SHAPES[name] || []) {
    const node = doc.createElementNS(SVG_NS, shape);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.appendChild(node);
  }
  return svg;
}

export function uid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

export function round5(v) {
  return Math.round(Math.min(1, Math.max(0, v)) * 100000) / 100000;
}

export function colorName(hex) {
  const c = PALETTE.find((p) => p.hex.toLowerCase() === String(hex).toLowerCase());
  return c ? c.name : String(hex);
}

export function hexToRgba(hex, alpha = 0.45) {
  const raw = String(hex || "#f5e0dc").trim().replace(/^#/, "");
  const norm = raw.length === 3 ? raw.split("").map((ch) => ch + ch).join("") : raw;
  const parsed = /^[0-9a-fA-F]{6}$/.test(norm) ? parseInt(norm, 16) : 0xf5e0dc;
  const r = (parsed >> 16) & 255;
  const g = (parsed >> 8) & 255;
  const b = parsed & 255;
  const a = Math.round(Math.min(1, Math.max(0, Number(alpha) || 0)) * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function normalizeSpace(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
}

export function parseTags(raw) {
  const out = [];
  const seen = new Set();
  for (const part of String(raw || "").split(/[,\s]+/)) {
    const clean = part.trim().replace(/^#+/, "").replace(/[^\w/-]/g, "").toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function formatTagsCsv(tags) {
  return (tags || []).map((t) => `#${t}`).join(", ");
}

export function basenameOf(path) {
  const name = String(path || "").split("/").pop() || "Document";
  return name.replace(/\.pdf$/i, "");
}

export function sanitizeFilename(name) {
  return String(name || "Document").replace(/[\\/:*?"<>|]/g, "-").trim() || "Document";
}

export function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function h(tag, opts = {}, children = []) {
  const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
  const el = doc.createElement(tag);
  if (tag === "button") el.type = "button";
  if (opts.cls) el.className = opts.cls;
  if (opts.icon) el.appendChild(createIconEl(opts.icon[0], opts.icon[1]));
  if (opts.text != null) el.appendChild(doc.createTextNode(String(opts.text)));
  if (opts.label) el.setAttribute("aria-label", opts.label);
  if (opts.title) el.title = opts.title;
  if (opts.data) for (const [k, v] of Object.entries(opts.data)) el.dataset[k] = v;
  if (opts.style) for (const [k, v] of Object.entries(opts.style)) el.style.setProperty(k, v);
  if (opts.onClick) {
    el.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      opts.onClick(ev);
    });
  }
  for (const c of children) if (c) el.appendChild(c);
  return el;
}

export function mergeLineBoxes(boxes) {
  const sorted = boxes.slice().sort((a, b) => (a.t + a.b) / 2 - (b.t + b.b) / 2 || a.l - b.l);
  const lines = [];
  for (const bx of sorted) {
    const height = bx.b - bx.t;
    const cy = (bx.t + bx.b) / 2;
    let line = null;
    for (const L of lines) {
      if (Math.abs(L.cy - cy) < Math.max(2, Math.min(L.h, height) * 0.5)) {
        line = L;
        break;
      }
    }
    if (!line) {
      line = { cy, h: height, items: [] };
      lines.push(line);
    }
    line.items.push(bx);
  }
  const out = [];
  for (const L of lines) {
    L.items.sort((a, b) => a.l - b.l);
    let cur = null;
    for (const bx of L.items) {
      if (cur && bx.l <= cur.r + Math.max(3, (cur.b - cur.t) * 0.8)) {
        cur.l = Math.min(cur.l, bx.l);
        cur.r = Math.max(cur.r, bx.r);
        cur.t = Math.min(cur.t, bx.t);
        cur.b = Math.max(cur.b, bx.b);
      } else {
        if (cur) out.push(cur);
        cur = { l: bx.l, t: bx.t, r: bx.r, b: bx.b };
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}
