"use strict";
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { Bench } = require("tinybench");
const { JSDOM } = require("../..");

let html = `<!doctype html><html><head><meta charset="UTF-8"><title></title></head><body>\n\n`;
for (let i = 0; i < 1000; ++i) {
  html += `<a href='${i}.html'>${i}</a>\n`;
}
html += `\n</body></html>\n`;

const section =
  "<section><article><h2>Heading</h2><p>Text <strong>inside</strong>.</p></article></section>";
const paragraph = `<p>${"Some ordinary document text. ".repeat(20)}</p>`;
const nestedBlocks = `<!doctype html>${section.repeat(5000)}`;
const textHeavy = `<!doctype html>${paragraph.repeat(1000)}`;

module.exports = () => {
  const bench = new Bench();

  bench.add("new JSDOM() defaults", () => {
    // eslint-disable-next-line no-new
    new JSDOM();
  });

  bench.add("new JSDOM() with many elements", () => {
    // eslint-disable-next-line no-new
    new JSDOM(html);
  });

  for (const [name, markup] of [
    ["nested blocks", nestedBlocks],
    ["text-heavy markup", textHeavy],
  ]) {
    bench.add(`new JSDOM() with ${name}`, async () => {
      const dom = new JSDOM(markup);
      dom.window.close();
      // Let document-associated tasks release each large document between samples.
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    });
  }

  bench.add("new JSDOM() with nested XML blocks", async () => {
    const dom = new JSDOM(`<html>${nestedBlocks.slice("<!doctype html>".length)}</html>`, {
      contentType: "application/xml",
    });
    dom.window.close();
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  });

  bench.add("new JSDOM() and close", () => {
    const dom = new JSDOM();
    dom.window.close();
  });

  bench.add("new JSDOM() and close with runScripts: outside-only", () => {
    const dom = new JSDOM("", { runScripts: "outside-only" });
    dom.window.close();
  });

  bench.add("new JSDOM() and first computed style in a fresh process", () => {
    const result = spawnSync(
      process.execPath,
      [
        "-e",
        `
      const { JSDOM } = require('./lib/api.js');
      const { window } = new JSDOM('<style>.probe { color: blue; }</style><div class=probe></div>');
      window.getComputedStyle(window.document.querySelector('.probe')).color;
      window.close();
    `,
      ],
      { cwd: path.resolve(__dirname, "../.."), encoding: "utf8" },
    );
    if (result.status !== 0) {
      throw new Error(result.stderr);
    }
  });

  return bench;
};
