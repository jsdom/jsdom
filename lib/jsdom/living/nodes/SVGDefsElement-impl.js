"use strict";

const SVGGraphicsElementImpl = require("./SVGGraphicsElement-impl.js").implementation;

class SVGDefsElementImpl extends SVGGraphicsElementImpl {}

module.exports = {
  implementation: SVGDefsElementImpl,
};
