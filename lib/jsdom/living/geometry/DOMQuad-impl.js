"use strict";
const DOMQuad = require("../../../generated/idl/DOMQuad.js");
const DOMRect = require("../../../generated/idl/DOMRect.js");
const DOMPointImpl = require("./DOMPoint-impl.js").implementation;

class DOMQuadImpl {
  constructor(globalObject, [p1 = {}, p2 = {}, p3 = {}, p4 = {}]) {
    this._globalObject = globalObject;
    this.p1 = DOMPointImpl.fromPoint(globalObject, p1);
    this.p2 = DOMPointImpl.fromPoint(globalObject, p2);
    this.p3 = DOMPointImpl.fromPoint(globalObject, p3);
    this.p4 = DOMPointImpl.fromPoint(globalObject, p4);
  }

  static fromRect(globalObject, { x, y, width, height }) {
    return DOMQuad.createImpl(globalObject, [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ]);
  }

  static fromQuad(globalObject, { p1, p2, p3, p4 }) {
    return DOMQuad.createImpl(globalObject, [p1, p2, p3, p4]);
  }

  getBounds() {
    const { p1, p2, p3, p4 } = this;
    const left = Math.min(p1.x, p2.x, p3.x, p4.x);
    const top = Math.min(p1.y, p2.y, p3.y, p4.y);
    const right = Math.max(p1.x, p2.x, p3.x, p4.x);
    const bottom = Math.max(p1.y, p2.y, p3.y, p4.y);
    return DOMRect.createImpl(this._globalObject, [left, top, right - left, bottom - top]);
  }
}

exports.implementation = DOMQuadImpl;
