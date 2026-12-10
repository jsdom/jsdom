"use strict";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { JSDOM } from "../../../lib/api.js";

const { window } = new JSDOM();
const { promise, resolve } = Promise.withResolvers();

function watch(subscribe) {
  const list = window.matchMedia("(prefers-color-scheme: dark)");
  subscribe(list);
  return new WeakRef(list);
}

const listener = () => {};
const once = watch(list => {
  list.addListener(listener);
  list.addEventListener("change", () => resolve(), { once: true });
  list.removeListener(listener);
});
const removed = watch(list => {
  list.addListener(listener);
  list.removeListener(listener);
});
const cleared = watch(list => {
  list.onchange = listener;
  list.onchange = null;
});
const aborted = watch(list => {
  const controller = new window.AbortController();
  list.addEventListener("change", listener, { signal: controller.signal });
  controller.abort();
});

async function collect() {
  for (let i = 0; i < 10; ++i) {
    await setImmediate();
    global.gc();
  }
}

await collect();
assert(once.deref());
for (const ref of [removed, cleared, aborted]) {
  assert.equal(ref.deref(), undefined);
}

const meta = window.document.createElement("meta");
meta.name = "color-scheme";
meta.content = "dark";
window.document.head.append(meta);
await promise;
await collect();
assert.equal(once.deref(), undefined);
const closed = watch(list => list.addListener(listener));
window.close();
await collect();
assert.equal(closed.deref(), undefined);
console.log("collected");
