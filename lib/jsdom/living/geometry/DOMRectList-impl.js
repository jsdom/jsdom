"use strict";
const webidl2js = require("../../../generated/idl/webidl2js-api.js");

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

  get [webidl2js.supportedPropertyIndices]() {
    return this._rects.keys();
  }
}

exports.implementation = DOMRectListImpl;
