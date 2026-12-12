"use strict";

const documentBench = require("../document-bench");

module.exports = () => {
  const { document, bench } = documentBench();

  for (const count of [10, 50, 100]) {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    const slots = [];
    for (let i = 0; i < count; ++i) {
      const child = document.createElement("span");
      child.slot = `slot-${i}`;
      host.appendChild(child);
      const slot = document.createElement("slot");
      slot.name = `slot-${i}`;
      slots.push(slot);
    }

    bench.add(
      `appendChild: ${count} named slots to a shadow root with ${count} slotted children`,
      () => {
        for (const slot of slots) {
          shadow.appendChild(slot);
        }
      },
      {
        beforeEach() {
          shadow.replaceChildren();
        },
      },
    );
  }

  return bench;
};
