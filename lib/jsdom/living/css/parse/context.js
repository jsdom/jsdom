"use strict";

exports.createContext = createContext;
exports.createChildContext = createChildContext;
exports.createDeclarationContext = createDeclarationContext;
exports.createVirtualContext = createVirtualContext;
const nodeUtils = require("./tree.js");
const contextUtils = require("./declarations.js");
const ruleDefinitions = require("../rules/definitions.js");

const type = Symbol("context");

function createContext(value) {
  if (value?.type === type) {
    return value;
  }
  if (nodeUtils.isNode(value)) {
    return {
      ...value.context,
      ...value,
      type,
    };
  }
  return {
    definition: ruleDefinitions,
    namespaces: new Map(),
    randomEvaluation: undefined,
    state: { extended: new Map() },
    trees: [],
    type,
  };
}

function createChildContext(context, definition) {
  return {
    ...context,
    context,
    definition,
    state: { extended: new Map() },
  };
}

function createDeclarationContext(context, definition) {
  if (typeof definition === "string") {
    definition = contextUtils.getDeclarationDefinition(context, definition);
    if (!definition) {
      return null;
    }
  }
  return createChildContext(context, definition);
}

function createVirtualContext(name, context = createContext()) {
  const definition = ruleDefinitions.value.rules.find((rule) => rule.name === name);
  return createChildContext(context, definition);
}
