import test from "node:test";
import assert from "node:assert/strict";
import { shouldCacheLiveSelection } from "../src/selection-cache.mjs";

function selection(anchorNode, { isCollapsed = false, rangeCount = 1 } = {}) {
  return { anchorNode, isCollapsed, rangeCount };
}

function viewerContaining(...nodes) {
  const inside = new Set(nodes);
  return { contains: (node) => inside.has(node) };
}

test("ignores ordinary typing even when a PDF selection remains active", () => {
  const anchor = {};
  const target = {};
  assert.equal(
    shouldCacheLiveSelection({ key: "a", target, shiftKey: false }, viewerContaining(anchor), selection(anchor)),
    false
  );
});

test("accepts keyboard selection movement when keyup targets the document body", () => {
  const anchor = {};
  const viewer = viewerContaining(anchor);
  const body = { contains: (node) => node === viewer };
  assert.equal(
    shouldCacheLiveSelection({ key: "ArrowRight", target: body, shiftKey: true }, viewer, selection(anchor)),
    true
  );
});

test("accepts Shift release when the selection anchor remains in the PDF", () => {
  const anchor = {};
  const viewer = viewerContaining(anchor);
  const body = { contains: (node) => node === viewer };
  assert.equal(
    shouldCacheLiveSelection({ key: "Shift", target: body }, viewer, selection(anchor)),
    true
  );
});

test("does not cache keyboard selection changes from an editable note input", () => {
  const anchor = {};
  const viewer = viewerContaining(anchor);
  const input = { closest: () => input };
  assert.equal(
    shouldCacheLiveSelection({ key: "ArrowDown", target: input, shiftKey: true }, viewer, selection(anchor)),
    false
  );
});

test("ignores selection keys when there is no active text selection", () => {
  const anchor = {};
  const viewer = viewerContaining(anchor);
  const body = { contains: (node) => node === viewer };
  assert.equal(
    shouldCacheLiveSelection({ key: "ArrowDown", target: body, shiftKey: true }, viewer, selection(anchor, { isCollapsed: true })),
    false
  );
});

test("does not cache a selection anchored outside the PDF viewer", () => {
  const anchor = {};
  const other = {};
  const viewer = viewerContaining(other);
  const body = { contains: (node) => node === viewer };
  assert.equal(
    shouldCacheLiveSelection({ key: "a", target: body, ctrlKey: true }, viewer, selection(anchor)),
    false
  );
});

test("supports Ctrl/Cmd+A for a live selection inside the PDF", () => {
  const anchor = {};
  const viewer = viewerContaining(anchor);
  const body = { contains: (node) => node === viewer };
  assert.equal(
    shouldCacheLiveSelection({ key: "a", target: body, ctrlKey: true }, viewer, selection(anchor)),
    true
  );
  assert.equal(
    shouldCacheLiveSelection({ key: "a", target: body, metaKey: true }, viewer, selection(anchor)),
    true
  );
});

test("ignores shifted non-selection keys even with an active PDF selection", () => {
  const anchor = {};
  const viewer = viewerContaining(anchor);
  const body = { contains: (node) => node === viewer };
  assert.equal(
    shouldCacheLiveSelection({ key: "F", target: body, shiftKey: true }, viewer, selection(anchor)),
    false
  );
});
