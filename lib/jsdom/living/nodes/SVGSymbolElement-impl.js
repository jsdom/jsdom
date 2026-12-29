"use strict";

const SVGGraphicsElementImpl = require("./SVGGraphicsElement-impl.js").implementation;

class SVGSymbolElementImpl extends SVGGraphicsElementImpl {}

module.exports = {
  implementation: SVGSymbolElementImpl,
};
