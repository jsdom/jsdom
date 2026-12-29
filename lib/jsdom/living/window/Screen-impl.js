"use strict";
const { getScreenSize, colorDepth } = require("./environment.js");

// https://drafts.csswg.org/cssom-view-1/#the-screen-interface
class ScreenImpl {
  #window;

  constructor(globalObject) {
    this.#window = globalObject;
  }

  get width() {
    return getScreenSize(this.#window).width;
  }

  get height() {
    return getScreenSize(this.#window).height;
  }

  get availWidth() {
    return this.width;
  }

  get availHeight() {
    return this.height;
  }
}

ScreenImpl.prototype.colorDepth = colorDepth;
ScreenImpl.prototype.pixelDepth = colorDepth;

exports.implementation = ScreenImpl;
