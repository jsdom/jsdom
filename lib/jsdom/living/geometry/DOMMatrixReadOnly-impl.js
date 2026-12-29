"use strict";
const DOMMatrixReadOnly = require("../../../generated/idl/DOMMatrixReadOnly.js");
const DOMException = require("../../../generated/idl/DOMException.js");
// Requiring the `DOMMatrix` wrapper here would evaluate `DOMMatrixImpl` before its superclass is defined below.
// The `DOMPoint` wrapper also loads `DOMMatrixImpl` for `matrixTransform()`, so look up both wrappers at call time.
const interfaceWrappers = require("../interface-wrappers.js");
const {
  elementNames,
  aliases,
  identity,
  validateAndFixup,
  from2D,
  scaling,
} = require("./matrix.js");
const { parseTransformList } = require("./parse-transform-list.js");

class DOMMatrixReadOnlyImpl {
  static _interface = DOMMatrixReadOnly;

  constructor(globalObject, [init]) {
    this._globalObject = globalObject;
    if (typeof init === "string") {
      this._setMatrixValue(init);
    } else if (init === undefined) {
      this._matrix = identity.slice();
      this.is2D = true;
    } else if (init.length === 6) {
      this._matrix = from2D(...init);
      this.is2D = true;
    } else if (init.length === 16) {
      this._matrix = init.slice();
      this.is2D = false;
    } else {
      throw new globalObject.TypeError("Expected a sequence of 6 or 16 numbers.");
    }
  }

  static fromMatrix(globalObject, other) {
    validateAndFixup(globalObject, other);
    const names = other.is2D ? Object.keys(aliases) : elementNames;
    return this._interface.createImpl(globalObject, [names.map((name) => other[name])]);
  }

  static fromFloat32Array(globalObject, array) {
    return this._fromTypedArray(globalObject, array);
  }

  static fromFloat64Array(globalObject, array) {
    return this._fromTypedArray(globalObject, array);
  }

  static _fromTypedArray(globalObject, array) {
    const length = Reflect.get(Object.getPrototypeOf(Float64Array.prototype), "length", array);
    if (length !== 6 && length !== 16) {
      throw new globalObject.TypeError("Expected a typed array of 6 or 16 numbers.");
    }
    return this._interface.createImpl(globalObject, [Array.from({ length }, (_, i) => array[i])]);
  }

  _setMatrixValue(transformList) {
    const result = parseTransformList(transformList);
    if (result === null) {
      throw DOMException.create(this._globalObject, ["Invalid CSS transform list.", "SyntaxError"]);
    }
    this._matrix = result.matrix;
    this.is2D = result.is2D;
  }

  get isIdentity() {
    return this._matrix.every((value, i) => value === identity[i]);
  }

  _clone() {
    const result = interfaceWrappers.DOMMatrix.createImpl(this._globalObject, [this._matrix]);
    result.is2D = this.is2D;
    return result;
  }

  translate(tx, ty, tz) {
    return this._clone().translateSelf(tx, ty, tz);
  }

  scale(...args) {
    return this._clone().scaleSelf(...args);
  }

  scaleNonUniform(scaleX, scaleY) {
    return this._clone().scaleSelf(scaleX, scaleY);
  }

  scale3d(...args) {
    return this._clone().scale3dSelf(...args);
  }

  rotate(rotX, rotY, rotZ) {
    return this._clone().rotateSelf(rotX, rotY, rotZ);
  }

  rotateFromVector(x, y) {
    return this._clone().rotateFromVectorSelf(x, y);
  }

  rotateAxisAngle(x, y, z, angle) {
    return this._clone().rotateAxisAngleSelf(x, y, z, angle);
  }

  skewX(sx) {
    return this._clone().skewXSelf(sx);
  }

  skewY(sy) {
    return this._clone().skewYSelf(sy);
  }

  multiply(other) {
    return this._clone().multiplySelf(other);
  }

  flipX() {
    return this._clone()._postMultiply(scaling(-1, 1, 1), true);
  }

  flipY() {
    return this._clone()._postMultiply(scaling(1, -1, 1), true);
  }

  inverse() {
    return this._clone().invertSelf();
  }

  transformPoint({ x, y, z, w }) {
    const m = this._matrix;
    const coordinates = [0, 1, 2, 3].map(
      (row) => m[row] * x + m[row + 4] * y + m[row + 8] * z + m[row + 12] * w,
    );
    return interfaceWrappers.DOMPoint.createImpl(this._globalObject, coordinates);
  }

  toFloat32Array() {
    return new this._globalObject.Float32Array(this._matrix.slice());
  }

  toFloat64Array() {
    return new this._globalObject.Float64Array(this._matrix.slice());
  }

  toString() {
    if (!this._matrix.every(Number.isFinite)) {
      throw DOMException.create(this._globalObject, [
        "Cannot serialize a non-finite matrix.",
        "InvalidStateError",
      ]);
    }
    if (this.is2D) {
      return `matrix(${[this.a, this.b, this.c, this.d, this.e, this.f].join(", ")})`;
    }
    return `matrix3d(${this._matrix.join(", ")})`;
  }
}

// Web IDL exposes the setters only on the mutable interface.
for (const [index, name] of elementNames.entries()) {
  const alias = aliases[name];
  const descriptor = {
    get() {
      return this._matrix[index];
    },
    set(value) {
      this._matrix[index] = value;
      if (!alias && value !== identity[index]) {
        this.is2D = false;
      }
    },
  };
  Object.defineProperty(DOMMatrixReadOnlyImpl.prototype, name, descriptor);
  if (alias) {
    Object.defineProperty(DOMMatrixReadOnlyImpl.prototype, alias, descriptor);
  }
}

exports.implementation = DOMMatrixReadOnlyImpl;
