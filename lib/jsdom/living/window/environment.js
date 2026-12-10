"use strict";

// Native APIs and CSS use the same screen. The top-level viewport fills it.
const screenSize = { width: 1024, height: 768 };
const emptySize = { width: 0, height: 0 };

module.exports = {
  devicePixelRatio: 1,
  colorDepth: 24,
  emptySize,
  getScreenSize(window) {
    return window?._document._isDestroyed ? emptySize : screenSize;
  },
};
