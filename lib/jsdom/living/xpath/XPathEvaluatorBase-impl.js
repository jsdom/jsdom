"use strict";

const XPathExpression = require("../../../generated/idl/XPathExpression.js");
const { compileExpression, evaluateExpression } = require("./helpers.js");

exports.implementation = class XPathEvaluatorBaseImpl {
  createExpression(expression, resolver) {
    const compiled = compileExpression(this._globalObject, expression, resolver);
    return XPathExpression.createImpl(this._globalObject, [], { compiled });
  }

  createNSResolver(nodeResolver) {
    return nodeResolver;
  }

  evaluate(expression, contextNode, resolver, type) {
    const compiled = compileExpression(this._globalObject, expression, resolver);
    return evaluateExpression(this._globalObject, compiled, contextNode, type);
  }
};
