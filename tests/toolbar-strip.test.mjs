import test from "node:test";
import assert from "node:assert/strict";

const toolbarModule = await import("../src/toolbar-strip.mjs").catch(() => ({}));
const { mountToolbarStripWhenAvailable } = toolbarModule;

function fakeNode() {
  return {
    children: [],
    parentNode: null,
    appendChild(node) {
      if (node.parentNode) {
        node.parentNode.children = node.parentNode.children.filter((child) => child !== node);
      }
      this.children.push(node);
      node.parentNode = this;
      return node;
    }
  };
}

class FakeMutationObserver {
  static instances = [];

  constructor(callback) {
    this.callback = callback;
    this.connected = false;
    FakeMutationObserver.instances.push(this);
  }

  observe(target, options) {
    this.target = target;
    this.options = options;
    this.connected = true;
  }

  disconnect() {
    this.connected = false;
  }
}

test("mounts the PDF toolbar strip when its host is added after plugin mount", () => {
  assert.equal(typeof mountToolbarStripWhenAvailable, "function");

  let toolbarHost = null;
  const container = {
    querySelector(selector) {
      return toolbarHost && [".pdf-toolbar-right", ".pdf-toolbar"].includes(selector)
        ? toolbarHost
        : null;
    }
  };
  const ui = {};
  let created = 0;

  assert.equal(
    mountToolbarStripWhenAvailable(container, ui, () => {
      created += 1;
      return fakeNode();
    }, FakeMutationObserver),
    false
  );
  assert.equal(created, 0);
  assert.equal(ui.toolbarObserver.connected, true);
  assert.deepEqual(ui.toolbarObserver.options, { childList: true, subtree: false });

  toolbarHost = fakeNode();
  ui.toolbarObserver.callback([]);

  assert.equal(created, 1);
  assert.equal(toolbarHost.children.length, 1);
  assert.equal(toolbarHost.children[0], ui.tbStrip);
  assert.equal(ui.toolbarObserver, null);
  assert.equal(FakeMutationObserver.instances[0].connected, false);

  assert.equal(
    mountToolbarStripWhenAvailable(container, ui, () => {
      created += 1;
      return fakeNode();
    }, FakeMutationObserver),
    true
  );
  assert.equal(created, 1);
  assert.equal(toolbarHost.children.length, 1);
});

test("reattaches the existing strip if PDF.js replaces its toolbar host", () => {
  assert.equal(typeof mountToolbarStripWhenAvailable, "function");

  const firstHost = fakeNode();
  let toolbarHost = firstHost;
  const container = {
    querySelector(selector) {
      return toolbarHost && [".pdf-toolbar-right", ".pdf-toolbar"].includes(selector)
        ? toolbarHost
        : null;
    }
  };
  const ui = {};
  let created = 0;
  const createStrip = () => {
    created += 1;
    return fakeNode();
  };

  assert.equal(mountToolbarStripWhenAvailable(container, ui, createStrip, FakeMutationObserver), true);
  const strip = ui.tbStrip;
  assert.equal(firstHost.children.length, 1);

  toolbarHost = fakeNode();
  assert.equal(mountToolbarStripWhenAvailable(container, ui, createStrip, FakeMutationObserver), true);
  assert.equal(firstHost.children.length, 0);
  assert.equal(toolbarHost.children.length, 1);
  assert.equal(toolbarHost.children[0], strip);
  assert.equal(created, 1);
});
