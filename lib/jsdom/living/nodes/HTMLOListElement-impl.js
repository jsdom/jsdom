"use strict";

const HTMLElementImpl = require("./HTMLElement-impl.js").implementation;

class HTMLOListElementImpl extends HTMLElementImpl {}

module.exports = {
  implementation: HTMLOListElementImpl,
};
