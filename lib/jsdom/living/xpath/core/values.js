"use strict";

const { stringValue } = require("./tree.js");

class XPathError extends Error {
  constructor(message, name = "SyntaxError") {
    super(message);
    this.name = name;
  }
}

function asNodeSet(value) {
  if (!Array.isArray(value)) {
    throw new XPathError("Expected a node set");
  }
  return value;
}

// https://www.w3.org/TR/xpath-10/#function-string
function asString(tree, value) {
  if (Array.isArray(value)) {
    return value.length === 0 ? "" : stringValue(tree, value[0]);
  }
  const string = String(value);
  if (typeof value !== "number" || !string.includes("e")) {
    return string;
  }
  // XPath always uses decimal notation, including for very large and very small numbers.
  const [mantissa, exponent] = Math.abs(value).toString().split("e");
  const digits = mantissa.replace(".", "");
  const point = 1 + Number(exponent);
  const sign = value < 0 ? "-" : "";
  if (point <= 0) {
    return `${sign}0.${"0".repeat(-point)}${digits}`;
  }
  return sign + digits.padEnd(point, "0");
}

// https://www.w3.org/TR/xpath-10/#function-number
function asNumber(tree, value) {
  if (Array.isArray(value)) {
    value = asString(tree, value);
  }
  if (
    typeof value === "string" &&
    !/^[ \t\r\n]*-?(?:\d+(?:\.\d*)?|\.\d+)[ \t\r\n]*$/v.test(value)
  ) {
    return NaN;
  }
  return Number(value);
}

function asBoolean(value) {
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

// https://www.w3.org/TR/xpath-10/#booleans
// Node-set comparisons are existential, including `!=`. Comparing against a
// boolean converts the entire set to a boolean before doing the comparison.
function compare(tree, operator, left, right) {
  const equality = operator === "=" || operator === "!=";
  if (typeof left === "boolean" || typeof right === "boolean") {
    if (equality || Array.isArray(left) || Array.isArray(right)) {
      left = asBoolean(left);
      right = asBoolean(right);
    }
  }

  if (Array.isArray(left)) {
    return left.some((node) => compare(tree, operator, stringValue(tree, node), right));
  }
  if (Array.isArray(right)) {
    return right.some((node) => compare(tree, operator, left, stringValue(tree, node)));
  }
  if (!equality || typeof left === "number" || typeof right === "number") {
    left = asNumber(tree, left);
    right = asNumber(tree, right);
  }

  switch (operator) {
    case "=": {
      return left === right;
    }
    case "!=": {
      return left !== right;
    }
    case "<": {
      return left < right;
    }
    case ">": {
      return left > right;
    }
    case "<=": {
      return left <= right;
    }
    case ">=": {
      return left >= right;
    }
    default: {
      throw new Error(`Unknown comparison operator "${operator}"`);
    }
  }
}

module.exports = { XPathError, asNodeSet, asString, asNumber, asBoolean, compare };
