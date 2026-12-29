"use strict";
const DOMPointReadOnlyImpl = require("./DOMPointReadOnly-impl.js").implementation;
const DOMPoint = require("../../../generated/idl/DOMPoint.js");

class DOMPointImpl extends DOMPointReadOnlyImpl {
  static fromPoint(globalObject, { x, y, z, w }) {
    return DOMPoint.createImpl(globalObject, [x, y, z, w]);
  }
}

exports.implementation = DOMPointImpl;
