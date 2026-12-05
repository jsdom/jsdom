"use strict";
const assert = require("node:assert/strict");
const { describe, it } = require("mocha-sugar-free");
const { JSDOM } = require("../..");

describe("CSS declaration priority", () => {
  it("drops a declaration when !important is followed by more tokens (GH-4482)", () => {
    const { window } = new JSDOM(`
      <p id="attribute" style="color: red !important !important"></p>
      <style>#sheet { color: red !important !important }</style>
      <p id="sheet"></p>
    `);

    assert.equal(window.document.getElementById("attribute").style.cssText, "");
    assert.equal(window.document.styleSheets[0].cssRules[0].cssText, "#sheet { }");
    assert.equal(
      window.getComputedStyle(window.document.getElementById("sheet")).color,
      "rgb(0, 0, 0)",
    );
    assert.equal(window.CSS.supports("color: red !important !important"), false);
  });

  it("keeps a declaration when !important is the last thing in it", () => {
    const { window } = new JSDOM(`
      <p id="attribute" style="color: red !important"></p>
      <style>#sheet { color: red !important }</style>
      <p id="sheet"></p>
    `);

    assert.equal(
      window.document.getElementById("attribute").style.cssText,
      "color: red !important;",
    );
    assert.equal(
      window.document.styleSheets[0].cssRules[0].cssText,
      "#sheet { color: red !important; }",
    );
    assert.equal(
      window.getComputedStyle(window.document.getElementById("sheet")).color,
      "rgb(255, 0, 0)",
    );
  });

  it("keeps !important when a semicolon and another declaration follow", () => {
    const { window } = new JSDOM(`<p style="color: red !important; margin: 0"></p>`);
    const { style } = window.document.querySelector("p");

    assert.equal(style.getPropertyPriority("color"), "important");
    assert.equal(style.cssText, "color: red !important; margin: 0px;");
  });
});
