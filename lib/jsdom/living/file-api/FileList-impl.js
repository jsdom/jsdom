"use strict";

const webidl2js = require("../../../generated/idl/webidl2js-api.js");

exports.implementation = class FileListImpl extends Array {
  constructor() {
    super(0);
  }
  item(index) {
    return this[index] || null;
  }
  get [webidl2js.supportedPropertyIndices]() {
    return this.keys();
  }
};
