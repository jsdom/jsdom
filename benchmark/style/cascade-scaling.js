"use strict";
const { Bench } = require("tinybench");
const { JSDOM } = require("../..");

module.exports = () => {
  const bench = new Bench();

  for (const count of [16, 128, 1024]) {
    let window, element, version;
    const options = {
      beforeAll() {
        ({ window } = new JSDOM());
        const { document } = window;
        const style = document.createElement("style");
        style.textContent = Array.from({ length: count }, (_, i) => {
          return `.rule-${i} { color: blue; display: block; margin-top: 2px; }`;
        }).join("\n");
        document.head.append(style);
        element = document.createElement("div");
        element.className = `rule-${count - 1}`;
        document.body.append(element);
        version = 0;
      },
      afterAll() {
        window.close();
      },
    };

    bench.add(
      `attribute mutation and computed properties (${count} rules)`,
      () => {
        element.setAttribute("data-version", String(version++));
        const computed = window.getComputedStyle(element);
        return [computed.color, computed.display, computed.marginTop];
      },
      options,
    );

    bench.add(
      `cached computed properties (${count} rules)`,
      () => {
        const computed = window.getComputedStyle(element);
        return [computed.color, computed.display, computed.marginTop];
      },
      options,
    );
  }

  for (const [kind, createRule] of [
    ["@media", (i) => `@media (min-width: 0px) { .rule-${i} { color: blue; } }`],
    ["attribute", (i) => `[data-rule-${i}] { color: blue; }`],
    ["child combinator", (i) => `.rule-${i} > * { color: blue; }`],
    ["::before", (i) => `.rule-${i}::before { color: blue; }`],
  ]) {
    let window, element, version;
    bench.add(
      `attribute mutation and computed color with unmatched ${kind} rules (512 rules)`,
      () => {
        element.setAttribute("data-version", String(version++));
        return window.getComputedStyle(element).color;
      },
      {
        beforeAll() {
          ({ window } = new JSDOM());
          const { document } = window;
          const style = document.createElement("style");
          style.textContent = Array.from({ length: 512 }, (_, i) => createRule(i)).join("\n");
          document.head.append(style);
          element = document.createElement("div");
          document.body.append(element);
          version = 0;
        },
        afterAll() {
          window.close();
        },
      },
    );
  }

  {
    let window, element, version;
    bench.add(
      "attribute mutation and computed color with one-rule style sheets (512 sheets)",
      () => {
        element.setAttribute("data-version", String(version++));
        return window.getComputedStyle(element).color;
      },
      {
        beforeAll() {
          ({ window } = new JSDOM());
          const { document } = window;
          for (let i = 0; i < 512; i++) {
            const style = document.createElement("style");
            style.textContent = `.rule-${i} { color: blue; }`;
            document.head.append(style);
          }
          element = document.createElement("div");
          element.className = "rule-511";
          document.body.append(element);
          version = 0;
        },
        afterAll() {
          window.close();
        },
      },
    );
  }

  {
    let window, element, version;
    bench.add(
      "attribute mutation and computed ::before content (128 rules)",
      () => {
        element.setAttribute("data-version", String(version++));
        return window.getComputedStyle(element, "::before").content;
      },
      {
        beforeAll() {
          ({ window } = new JSDOM());
          const { document } = window;
          const style = document.createElement("style");
          style.textContent = Array.from({ length: 128 }, (_, i) => {
            return `.rule-${i}::before { content: "${i}"; }`;
          }).join("\n");
          document.head.append(style);
          element = document.createElement("div");
          element.className = "rule-127";
          document.body.append(element);
          version = 0;
        },
        afterAll() {
          window.close();
        },
      },
    );
  }

  {
    let window, elements, version;
    bench.add(
      "attribute mutation and computed z-index of 64 elements with nested selectors (128 rules)",
      () => {
        window.document.body.setAttribute("data-version", String(version++));
        return elements.map((element) => window.getComputedStyle(element).zIndex);
      },
      {
        beforeAll() {
          ({ window } = new JSDOM("<!doctype html><body class=group-127>"));
          const { document } = window;
          const style = document.createElement("style");
          style.textContent = Array.from({ length: 128 }, (_, i) => {
            return `.group-${i} { .item { z-index: ${i}; } }`;
          }).join("\n");
          document.head.append(style);
          document.body.innerHTML = '<div class="item"></div>'.repeat(64);
          elements = [...document.body.children];
          version = 0;
        },
        afterAll() {
          window.close();
        },
      },
    );
  }

  for (const classes of ["shared", "distinct"]) {
    let window, elements, version;
    function itemClass(i) {
      return classes === "shared" ? "item" : `item-${i}`;
    }
    bench.add(
      `computed display after attribute mutation (128 @scope rules, 64 elements, ${classes} classes)`,
      () => {
        window.document.body.setAttribute("data-version", String(version++));
        return elements.map((element) => window.getComputedStyle(element).display);
      },
      {
        beforeAll() {
          ({ window } = new JSDOM());
          const { document } = window;
          const style = document.createElement("style");
          style.textContent = Array.from({ length: 128 }, (_, i) => {
            return `@scope ([data-scope="${i}"]) to ([data-limit]) { .${itemClass(i)} { display: grid; } }`;
          }).join("\n");
          document.head.append(style);
          elements = [];
          for (let i = 0; i < 64; i++) {
            const scope = document.createElement("section");
            scope.dataset.scope = String(i);
            const item = document.createElement("div");
            item.className = itemClass(i);
            scope.append(item);
            document.body.append(scope);
            elements.push(item);
          }
          version = 0;
        },
        afterAll() {
          window.close();
        },
      },
    );
  }

  for (const depth of [10, 100, 500]) {
    let window, ancestor, leaf, version;
    bench.add(
      `inherited color after ancestor mutation (${depth} levels)`,
      () => {
        ancestor.style.color = version++ % 2 ? "red" : "blue";
        return window.getComputedStyle(leaf).color;
      },
      {
        beforeAll() {
          ({ window } = new JSDOM());
          const { document } = window;
          ancestor = document.createElement("div");
          document.body.append(ancestor);
          leaf = ancestor;
          for (let i = 1; i < depth; i++) {
            const child = document.createElement("div");
            leaf.append(child);
            leaf = child;
          }
          version = 0;
        },
        afterAll() {
          window.close();
        },
      },
    );
  }

  for (const matching of [false, true]) {
    let window, style, target, revision;
    bench.add(
      `fresh stylesheet with ${matching ? "matching" : "unmatched"} ancestor selectors (128 rules)`,
      () => {
        revision++;
        style.textContent = Array.from({ length: 128 }, (_, index) => {
          return (
            `.ancestor-${index} .target { box-shadow: ${revision * 128 + index}px 2px 3px 4px red, ` +
            "inset 1px 2px blue; }"
          );
        }).join("\n");
        return window.getComputedStyle(target).boxShadow;
      },
      {
        beforeAll() {
          ({ window } = new JSDOM());
          const { document } = window;
          style = document.createElement("style");
          document.head.append(style);
          target = document.createElement("div");
          target.className = "target";
          document.body.append(target);
          document.body.className = matching ? "ancestor-127" : "never-matches";
          revision = 0;
        },
        afterAll() {
          window.close();
        },
      },
    );
  }

  return bench;
};
