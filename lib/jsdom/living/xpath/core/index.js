"use strict";

// Keep the XPath 1.0 engine independent of jsdom's implementation objects so we
// can extract it into a standalone package later. All DOM access goes through
// the tree adapter. The bindings own the resolver callback and result objects.
const { compile } = require("./parser.js");
const { axisNodes, documentOrder, matches, root } = require("./tree.js");
const { XPathError, asBoolean, asNodeSet, asNumber, asString, compare } = require("./values.js");

function binary(expression, context) {
  const { tree } = context;
  const { operator } = expression;
  const left = evaluateExpression(expression.left, context);
  if (operator === "and") {
    return asBoolean(left) && asBoolean(evaluateExpression(expression.right, context));
  }
  if (operator === "or") {
    return asBoolean(left) || asBoolean(evaluateExpression(expression.right, context));
  }

  const right = evaluateExpression(expression.right, context);
  switch (operator) {
    case "|": {
      return documentOrder(tree, asNodeSet(left).concat(asNodeSet(right)));
    }
    case "+": {
      return asNumber(tree, left) + asNumber(tree, right);
    }
    case "-": {
      return asNumber(tree, left) - asNumber(tree, right);
    }
    case "*": {
      return asNumber(tree, left) * asNumber(tree, right);
    }
    case "div": {
      return asNumber(tree, left) / asNumber(tree, right);
    }
    case "mod": {
      return asNumber(tree, left) % asNumber(tree, right);
    }
    default: {
      return compare(tree, operator, left, right);
    }
  }
}

// https://www.w3.org/TR/xpath-10/#predicates
function filter(tree, nodes, predicates) {
  for (const predicate of predicates) {
    nodes = nodes.filter((node, index, input) => {
      const position = index + 1;
      const value = evaluateExpression(predicate, { tree, node, position, size: input.length });
      return typeof value === "number" ? value === position : asBoolean(value);
    });
  }
  return nodes;
}

function stepFrom(tree, node, { axis, test, predicates }) {
  const matchesTest = [];
  for (const candidate of axisNodes(tree, node, axis)) {
    if (matches(tree, candidate, axis, test)) {
      matchesTest.push(candidate);
    }
  }
  return filter(tree, matchesTest, predicates);
}

const reverseAxes = new Set(["ancestor", "ancestor-or-self", "preceding", "preceding-sibling"]);

function path(expression, context) {
  const { tree } = context;
  let nodes = asNodeSet(evaluateExpression(expression.base, context));
  for (const step of expression.steps) {
    if (nodes.length === 0) {
      break;
    }
    if (nodes.length === 1) {
      nodes = stepFrom(tree, nodes[0], step);
      if (reverseAxes.has(step.axis)) {
        nodes.reverse();
      }
    } else {
      // Predicates on a step run per context node, before merging the results.
      // Flatten lazily so overlapping subtrees don't require a copy of every duplicate.
      const results = nodes.values().flatMap((node) => stepFrom(tree, node, step));
      nodes = documentOrder(tree, results);
    }
  }
  return nodes;
}

function evaluateExpression(expression, context) {
  switch (expression.kind) {
    case "context": {
      return [context.node];
    }
    case "root": {
      const node = root(context.tree, context.node);
      return node === null ? [] : [node];
    }
    case "path": {
      return path(expression, context);
    }
    case "filter": {
      const nodes = asNodeSet(evaluateExpression(expression.base, context));
      return filter(context.tree, nodes, expression.predicates);
    }
    case "call": {
      const args = expression.args.map((arg) => evaluateExpression(arg, context));
      return expression.fn.evaluate(context, args);
    }
    case "negate": {
      return -asNumber(context.tree, evaluateExpression(expression.operand, context));
    }
    case "binary": {
      return binary(expression, context);
    }
    default: {
      return expression; // A number or string literal.
    }
  }
}

function evaluate(expression, node, tree, resultType) {
  const value = evaluateExpression(expression, { tree, node, position: 1, size: 1 });
  switch (resultType) {
    case "number": {
      return asNumber(tree, value);
    }
    case "string": {
      return asString(tree, value);
    }
    case "boolean": {
      return asBoolean(value);
    }
    default: {
      return value;
    }
  }
}

module.exports = { compile, evaluate, XPathError };
