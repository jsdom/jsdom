"use strict";
const { toRadians } = require("../css/utils/math.js");

// All matrices are stored in column-major order.
const elementNames = [
  "m11",
  "m12",
  "m13",
  "m14",
  "m21",
  "m22",
  "m23",
  "m24",
  "m31",
  "m32",
  "m33",
  "m34",
  "m41",
  "m42",
  "m43",
  "m44",
];
const aliases = { m11: "a", m12: "b", m21: "c", m22: "d", m41: "e", m42: "f" };
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function from2D(a, b, c, d, e, f) {
  return [a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, e, f, 0, 1];
}

// https://drafts.csswg.org/geometry/#matrix-validate-and-fixup-2d
function validateAndFixup2D(globalObject, dict) {
  for (const [name, alias] of Object.entries(aliases)) {
    const value = dict[name];
    const aliasValue = dict[alias];
    if (value === undefined) {
      dict[name] = aliasValue ?? (name === "m11" || name === "m22" ? 1 : 0);
    } else if (aliasValue !== undefined && value !== aliasValue && !Object.is(value, aliasValue)) {
      throw new globalObject.TypeError(`Conflicting values for ${name} and ${alias}.`);
    }
  }
}

// https://drafts.csswg.org/geometry/#matrix-validate-and-fixup
function validateAndFixup(globalObject, dict) {
  validateAndFixup2D(globalObject, dict);

  const is2D = elementNames.every(
    (name, i) => aliases[name] !== undefined || dict[name] === identity[i],
  );
  if (dict.is2D && !is2D) {
    throw new globalObject.TypeError("A 2D matrix cannot contain 3D components.");
  }
  if (dict.is2D === undefined) {
    dict.is2D = is2D;
  }
}

function multiply(left, right, is2D) {
  if (is2D) {
    return from2D(
      left[0] * right[0] + left[4] * right[1],
      left[1] * right[0] + left[5] * right[1],
      left[0] * right[4] + left[4] * right[5],
      left[1] * right[4] + left[5] * right[5],
      left[0] * right[12] + left[4] * right[13] + left[12],
      left[1] * right[12] + left[5] * right[13] + left[13],
    );
  }
  const result = new Array(16);
  for (let col = 0; col < 16; col += 4) {
    for (let row = 0; row < 4; ++row) {
      result[col + row] =
        left[row] * right[col] +
        left[4 + row] * right[col + 1] +
        left[8 + row] * right[col + 2] +
        left[12 + row] * right[col + 3];
    }
  }
  return result;
}

function translation(tx, ty, tz) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1];
}

function scaling(sx, sy, sz) {
  return [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1];
}

// https://drafts.csswg.org/css-transforms-2/#Rotate3dDefined
function rotation(x, y, z, angle) {
  const largest = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
  if (largest === 0 || angle === 0) {
    return identity.slice();
  }
  // The norm can overflow or lose precision even when every coordinate is finite.
  x /= largest;
  y /= largest;
  z /= largest;
  const length = Math.hypot(x, y, z);
  x /= length;
  y /= length;
  z /= length;
  const radians = toRadians(angle % 360);
  const sin = Math.sin(radians);
  const t = 2 * Math.sin(radians / 2) ** 2;
  return [
    1 - t * (y * y + z * z),
    t * x * y + sin * z,
    t * x * z - sin * y,
    0,
    t * x * y - sin * z,
    1 - t * (x * x + z * z),
    t * y * z + sin * x,
    0,
    t * x * z + sin * y,
    t * y * z - sin * x,
    1 - t * (x * x + y * y),
    0,
    0,
    0,
    0,
    1,
  ];
}

function skew(ax, ay) {
  return from2D(1, Math.tan(toRadians(ay % 180)), Math.tan(toRadians(ax % 180)), 1, 0, 0);
}

// Round an exact quotient to the nearest double, including subnormal results.
function divideIntegers(numerator, denominator) {
  if (numerator === 0n) {
    return 0;
  }
  const numeratorIsNegative = numerator < 0n;
  const denominatorIsNegative = denominator < 0n;
  const sign = numeratorIsNegative === denominatorIsNegative ? 1 : -1;
  const n = numeratorIsNegative ? -numerator : numerator;
  const d = denominatorIsNegative ? -denominator : denominator;

  let exponent = n.toString(2).length - d.toString(2).length;
  const leadingBits = n << BigInt(-exponent);
  if (leadingBits < d) {
    --exponent;
  }
  // A double has 53 significant bits. Its smallest representable unit is 2^-1074.
  const unitExponent = Math.max(-1074, exponent - 52);
  const dividend = n << BigInt(Math.max(0, -unitExponent));
  const divisor = d << BigInt(Math.max(0, unitExponent));
  let significand = dividend / divisor;
  const twiceRemainder = 2n * (dividend % divisor);
  if (twiceRemainder > divisor || (twiceRemainder === divisor && significand % 2n !== 0n)) {
    ++significand;
  }
  return sign * Number(significand) * 2 ** unitExponent;
}

function inverse(matrix) {
  if (!matrix.every(Number.isFinite)) {
    return null;
  }

  // Every finite double is an integer times a power of two. Express all elements in a common
  // unit so the determinant and cofactors are exact even when products overflow or cancel.
  const exponents = matrix.map((value) =>
    Number.isInteger(value) ? 0 : Math.max(-1074, Math.floor(Math.log2(Math.abs(value))) - 53),
  );
  const unitExponent = Math.min(...exponents);
  const integers = matrix.map(
    (value, i) => BigInt(value / 2 ** exponents[i]) << BigInt(exponents[i] - unitExponent),
  );

  // The adjugate is the transpose of the matrix of cofactors.
  const adjugate = integers.map((_, index) => {
    const row = Math.floor(index / 4);
    const column = index % 4;
    const [a, b, c, d, e, f, g, h, i] = integers.filter(
      (element, j) => j % 4 !== row && Math.floor(j / 4) !== column,
    );
    const minor = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    return (row + column) % 2 === 0 ? minor : -minor;
  });
  const determinant =
    integers[0] * adjugate[0] +
    integers[1] * adjugate[4] +
    integers[2] * adjugate[8] +
    integers[3] * adjugate[12];
  if (determinant === 0n) {
    return null;
  }
  return adjugate.map((cofactor) => divideIntegers(cofactor << BigInt(-unitExponent), determinant));
}

module.exports = {
  elementNames,
  aliases,
  identity,
  from2D,
  validateAndFixup,
  multiply,
  translation,
  scaling,
  rotation,
  skew,
  inverse,
};
