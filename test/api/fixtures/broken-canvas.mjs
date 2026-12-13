import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Let module resolution succeed, then fail when Node tries to load the native binding.
let attempted = false;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@napi-rs/canvas") {
      attempted = true;
      return { url: new URL("./missing-canvas.node", import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { JSDOM, VirtualConsole } = await import("../../../lib/api.js");
assert(attempted);
const { document } = new JSDOM("<canvas></canvas>", { virtualConsole: new VirtualConsole() }).window;
assert.equal(document.querySelector("canvas").getContext("2d"), null);
