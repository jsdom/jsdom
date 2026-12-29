"use strict";

const { evaluateExpression } = require("./helpers.js");

exports.implementation = class XPathExpressionImpl {
  #globalObject;
  #compiled;

  constructor(globalObject, args, { compiled }) {
    this.#globalObject = globalObject;
    this.#compiled = compiled;
  }

  evaluate(contextNode, type) {
    return evaluateExpression(this.#globalObject, this.#compiled, contextNode, type);
  }
};
