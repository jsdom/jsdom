"use strict";
const assert = require("node:assert/strict");
const { describe, it } = require("mocha-sugar-free");
const { JSDOM } = require("../..");

describe("CSS environment", () => {
  it("should give the top-level and child windows the full virtual screen", () => {
    const { window } = new JSDOM('<!doctype html><iframe width="200" height="100"></iframe>');
    for (const { screen } of [window, window.frames[0]]) {
      assert.equal(screen.width, 1024);
      assert.equal(screen.height, 768);
      assert.equal(screen.availWidth, screen.width);
      assert.equal(screen.availHeight, screen.height);
    }
    window.close();
  });

  it("should fall back independently for iframe dimensions that require layout", () => {
    const { window } = new JSDOM('<iframe width="50%" height="80"></iframe>');
    const frame = window.document.querySelector("iframe");
    const child = frame.contentWindow;

    assert.equal(child.innerWidth, 300);
    assert.equal(child.innerHeight, 80);
    frame.style.cssText = "width: 40px; height: 50%";
    assert.equal(child.innerWidth, 40);
    assert.equal(child.innerHeight, 150);
    window.close();
  });

  it("should empty cached computed styles after closing a window", () => {
    const { window } = new JSDOM("<!doctype html><div style='color: red'></div>");
    const target = window.document.querySelector("div");
    const retained = window.getComputedStyle(target);
    assert.equal(retained.color, "rgb(255, 0, 0)");
    assert(retained.length > 0);

    window.close();

    assert.equal(retained.color, "");
    assert.equal(retained.length, 0);
    const fresh = window.getComputedStyle(target);
    assert.equal(fresh.color, "");
    assert.equal(fresh.length, 0);
  });
});
