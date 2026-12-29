"use strict";
const serialize = require("w3c-xmlserializer");
const DOMException = require("../../../generated/idl/DOMException.js");
const webidl2js = require("../../../generated/idl/webidl2js-api.js");

exports.implementation = class XMLSerializerImpl {
  constructor(globalObject) {
    this._globalObject = globalObject;
  }

  serializeToString(root) {
    try {
      return serialize(webidl2js.wrapperForImpl(root), { requireWellFormed: false });
    } catch (e) {
      throw DOMException.create(this._globalObject, [e.message, "InvalidStateError"]);
    }
  }
};
