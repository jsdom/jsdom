"use strict";

const SVGElementImpl = require("./SVGElement-impl.js").implementation;

class SVGDescElementImpl extends SVGElementImpl {}

module.exports = {
  implementation: SVGDescElementImpl,
};
