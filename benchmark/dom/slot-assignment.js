"use strict";
const documentBench = require("../document-bench.js");

module.exports = () => {
  const { document, bench } = documentBench();

  for (const count of [1, 10, 100]) {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    const names = Array.from({ length: count }, (_, i) => `item-${i}`);
    host.innerHTML = names.map((name) => `<span slot="${name}"></span>`).join("");
    shadow.innerHTML = names.map((name) => `<slot name="${name}"></slot>`).join("");

    const label = count === 1 ? "1 named slot" : `${count} named slots`;
    const first = shadow.firstChild;
    bench.add(`Rename a slot and restore it: ${label}`, () => {
      first.name = "unused";
      first.name = names[0];
    });

    const child = host.firstChild;
    bench.add(`Remove and reinsert a light child: ${label}`, () => {
      child.remove();
      host.prepend(child);
    });
  }

  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = "<slot></slot>" + "<span></span>".repeat(2000);
  const slot = shadow.firstChild;
  const text = host.appendChild(document.createTextNode("text"));

  bench.add("assignedNodes({ flatten: true }): default slot before 2000 elements", () => {
    slot.assignedNodes({ flatten: true });
  });
  bench.add("Remove and reinsert a light child: default slot before 2000 elements", () => {
    text.remove();
    host.appendChild(text);
  });

  return bench;
};
