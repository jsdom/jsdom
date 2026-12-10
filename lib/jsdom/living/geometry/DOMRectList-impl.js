"use strict";
const idlUtils = require("../../../generated/idl/utils");

class DOMRectListImpl {
  constructor(globalObject, args, { rects = [] }) {
    this._rects = rects;
  }

  get length() {
    return this._rects.length;
  }

  item(index) {
    return this._rects[index] ?? null;
  }

  get [idlUtils.supportedPropertyIndices]() {
    return this._rects.keys();
  }
}

exports.implementation = DOMRectListImpl;
