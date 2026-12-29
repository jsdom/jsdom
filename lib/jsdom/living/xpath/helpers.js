"use strict";

const DOMException = require("../../../generated/idl/DOMException.js");
const XPathResult = require("../../../generated/idl/XPathResult.js");
const { DOCUMENT_FRAGMENT_NODE, DOCUMENT_TYPE_NODE } = require("../node-type.js");
const reportException = require("../helpers/runtime-script-errors.js");
const { compile, evaluate, XPathError } = require("./core/index.js");
const treeAdapter = require("./tree-adapter.js");

function translateErrors(globalObject, operation) {
  try {
    return operation();
  } catch (error) {
    if (error instanceof XPathError) {
      throw DOMException.create(globalObject, [error.message, error.name]);
    }
    throw error;
  }
}

exports.compileExpression = (globalObject, expression, resolver) => {
  function resolvePrefix(prefix) {
    if (resolver === null) {
      return null;
    }
    try {
      return resolver(prefix);
    } catch (error) {
      // Report exceptions from the callback separately from the resulting `NamespaceError`.
      reportException(globalObject, error);
      return null;
    }
  }
  return translateErrors(globalObject, () => compile(expression, resolvePrefix));
};

// Only the scalar result types request a conversion. All node-based result types
// share the same node set and differ in how the result exposes its members.
const conversions = ["any", "number", "string", "boolean"];

exports.evaluateExpression = (globalObject, compiled, contextNode, type) => {
  if (
    contextNode.nodeType === DOCUMENT_TYPE_NODE ||
    contextNode.nodeType === DOCUMENT_FRAGMENT_NODE
  ) {
    throw DOMException.create(globalObject, [
      "Unsupported XPath context node.",
      "NotSupportedError",
    ]);
  }
  const value = translateErrors(globalObject, () =>
    evaluate(compiled, contextNode, treeAdapter, conversions[type]),
  );
  return XPathResult.createImpl(globalObject, [], {
    type,
    value,
    document: contextNode._ownerDocument,
  });
};
