"use strict";
const DOMMatrixReadOnlyImpl = require("./DOMMatrixReadOnly-impl.js").implementation;
const DOMMatrix = require("../../../generated/idl/DOMMatrix.js");
const { multiply, translation, scaling, rotation, skew, inverse } = require("./matrix.js");
const { toDegrees } = require("../css/utils/math.js");

class DOMMatrixImpl extends DOMMatrixReadOnlyImpl {
  static _interface = DOMMatrix;

  _postMultiply(other, is2D) {
    this.is2D &&= is2D;
    this._matrix = multiply(this._matrix, other, this.is2D);
    return this;
  }

  multiplySelf(other) {
    const matrix = DOMMatrixImpl.fromMatrix(this._globalObject, other);
    return this._postMultiply(matrix._matrix, matrix.is2D);
  }

  preMultiplySelf(other) {
    const matrix = DOMMatrixImpl.fromMatrix(this._globalObject, other);
    this.is2D &&= matrix.is2D;
    this._matrix = multiply(matrix._matrix, this._matrix, this.is2D);
    return this;
  }

  translateSelf(tx, ty, tz) {
    return this._postMultiply(translation(tx, ty, tz), tz === 0);
  }

  scaleSelf(scaleX, scaleY = scaleX, scaleZ = 1, originX = 0, originY = 0, originZ = 0) {
    this.translateSelf(originX, originY, originZ);
    this._postMultiply(scaling(scaleX, scaleY, scaleZ), scaleZ === 1);
    return this.translateSelf(-originX, -originY, -originZ);
  }

  scale3dSelf(scale, originX, originY, originZ) {
    return this.scaleSelf(scale, scale, scale, originX, originY, originZ);
  }

  rotateSelf(rotX, rotY, rotZ) {
    if (rotY === undefined && rotZ === undefined) {
      rotZ = rotX;
      rotX = 0;
    }
    rotY ??= 0;
    rotZ ??= 0;
    this._postMultiply(rotation(0, 0, 1, rotZ), true);
    this._postMultiply(rotation(0, 1, 0, rotY), rotY === 0);
    return this._postMultiply(rotation(1, 0, 0, rotX), rotX === 0);
  }

  rotateFromVectorSelf(x, y) {
    return this.rotateSelf(x === 0 && y === 0 ? 0 : toDegrees(Math.atan2(y, x)));
  }

  rotateAxisAngleSelf(x, y, z, angle) {
    return this._postMultiply(rotation(x, y, z, angle), x === 0 && y === 0);
  }

  skewXSelf(sx) {
    return this._postMultiply(skew(sx, 0), true);
  }

  skewYSelf(sy) {
    return this._postMultiply(skew(0, sy), true);
  }

  invertSelf() {
    const inverted = inverse(this._matrix);
    if (inverted === null) {
      this._matrix.fill(NaN);
      this.is2D = false;
    } else {
      this._matrix = inverted;
    }
    return this;
  }

  setMatrixValue(transformList) {
    this._setMatrixValue(transformList);
    return this;
  }
}

exports.implementation = DOMMatrixImpl;
