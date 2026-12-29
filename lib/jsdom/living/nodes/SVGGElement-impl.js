"use strict";

const SVGGraphicsElementImpl = require("./SVGGraphicsElement-impl.js").implementation;

class SVGGElementImpl extends SVGGraphicsElementImpl {}

module.exports = {
  implementation: SVGGElementImpl,
};
