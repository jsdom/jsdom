"use strict";

const XPathEvaluatorBaseImpl = require("./XPathEvaluatorBase-impl").implementation;

exports.implementation = class XPathEvaluatorImpl extends XPathEvaluatorBaseImpl {
  constructor(globalObject) {
    super();
    this._globalObject = globalObject;
  }
};
