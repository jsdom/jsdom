"use strict";

const webidl2js = require("../../../generated/idl/webidl2js-api.js");

exports.implementation = class MimeTypeArray {
  get length() {
    return 0;
  }

  item() {
    return null;
  }

  namedItem() {
    return null;
  }

  get [webidl2js.supportedPropertyIndices]() {
    return [];
  }
};
