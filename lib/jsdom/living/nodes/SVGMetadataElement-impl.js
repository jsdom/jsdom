"use strict";

const SVGElementImpl = require("./SVGElement-impl.js").implementation;

class SVGMetadataElementImpl extends SVGElementImpl {}

module.exports = {
  implementation: SVGMetadataElementImpl,
};
