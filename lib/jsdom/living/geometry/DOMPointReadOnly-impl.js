"use strict";
const DOMPointReadOnly = require("../../../generated/idl/DOMPointReadOnly.js");
const DOMMatrixImpl = require("./DOMMatrix-impl.js").implementation;

class DOMPointReadOnlyImpl {
  constructor(globalObject, [x = 0, y = 0, z = 0, w = 1]) {
    this._globalObject = globalObject;
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  static fromPoint(globalObject, { x, y, z, w }) {
    return DOMPointReadOnly.createImpl(globalObject, [x, y, z, w]);
  }

  matrixTransform(matrix) {
    return DOMMatrixImpl.fromMatrix(this._globalObject, matrix).transformPoint(this);
  }
}

exports.implementation = DOMPointReadOnlyImpl;
