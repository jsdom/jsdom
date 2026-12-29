"use strict";
const { parseGrammar } = require("../css/parse/parser.js");
const { simplifyCalculation } = require("../css/simplify.js");
const { canonicalize } = require("../css/values/dimension.js");
const { isComma, isFailure, isList, isNumeric, isOmitted } = require("../css/values/value.js");
const { clamp } = require("../css/utils/math.js");
const { identity, from2D, multiply, translation, scaling, rotation, skew } = require("./matrix.js");

// https://drafts.csswg.org/css-transforms-2/#three-d-transform-functions
const functions3D = new Set([
  "matrix3d",
  "translate3d",
  "translateZ",
  "scale3d",
  "scaleZ",
  "rotate3d",
  "rotateX",
  "rotateY",
  "rotateZ",
  "perspective",
]);

function resolveArgument(arg, functionName) {
  if (arg.value === "none") {
    // perspective(none)
    return Infinity;
  }
  const isScale = functionName.startsWith("scale");
  let numeric = arg;
  if (arg.types.includes("<calc-function>")) {
    // Scale percentages have a fixed basis (100% = 1), so they can resolve without an element.
    numeric = isScale ? simplifyCalculation(arg.value) : arg.value;
  }
  if (!isNumeric(numeric, { literal: true })) {
    return null;
  }
  const { unit, value } = canonicalize(numeric);
  // CSS calculations cannot expose NaN, infinities, or negative zero. Transform arguments use
  // doubles, and the one restricted argument (the perspective distance) is clamped below.
  const resolved = clamp(-Number.MAX_VALUE, value || 0, Number.MAX_VALUE);
  if (unit === "%" && isScale) {
    return resolved / 100;
  }
  if (unit === undefined || unit === "deg" || unit === "px") {
    return resolved;
  }
  return null;
}

function transformFunction(name, args) {
  const [x, y, z, angle] = args;
  switch (name) {
    case "matrix": {
      return from2D(...args);
    }
    case "matrix3d": {
      return args;
    }
    case "translate":
    case "translate3d": {
      return translation(x, y ?? 0, z ?? 0);
    }
    case "translateX": {
      return translation(x, 0, 0);
    }
    case "translateY": {
      return translation(0, x, 0);
    }
    case "translateZ": {
      return translation(0, 0, x);
    }
    case "scale":
    case "scale3d": {
      return scaling(x, y ?? x, z ?? 1);
    }
    case "scaleX": {
      return scaling(x, 1, 1);
    }
    case "scaleY": {
      return scaling(1, x, 1);
    }
    case "scaleZ": {
      return scaling(1, 1, x);
    }
    case "rotate":
    case "rotateZ": {
      return rotation(0, 0, 1, x);
    }
    case "rotateX": {
      return rotation(1, 0, 0, x);
    }
    case "rotateY": {
      return rotation(0, 1, 0, x);
    }
    case "rotate3d": {
      return rotation(x, y, z, angle);
    }
    case "skew":
    case "skewX": {
      return skew(x, y ?? 0);
    }
    case "skewY": {
      return skew(0, x);
    }
    case "perspective": {
      const matrix = identity.slice();
      matrix[11] = -1 / Math.max(1, x);
      return matrix;
    }
    default: {
      throw new Error(`Unknown transform function: ${name}`);
    }
  }
}

// https://drafts.csswg.org/geometry/#dommatrix-parse
exports.parseTransformList = (transformList) => {
  const parsed = parseGrammar(
    transformList === "" ? "matrix(1, 0, 0, 1, 0, 0)" : transformList,
    "<'transform'>",
  );
  if (isFailure(parsed)) {
    return null;
  }
  if (parsed.value === "none") {
    return { matrix: identity.slice(), is2D: true };
  }

  let matrix;
  let is2D = true;
  for (const { name, value } of parsed) {
    const components = isList(value) ? value : [value];
    const args = components
      .filter((arg) => !isComma(arg) && !isOmitted(arg))
      .map((arg) => resolveArgument(arg, name));
    if (args.includes(null)) {
      return null;
    }
    is2D &&= !functions3D.has(name);
    const transform = transformFunction(name, args);
    matrix = matrix === undefined ? transform : multiply(matrix, transform, is2D);
  }
  return { matrix, is2D };
};
