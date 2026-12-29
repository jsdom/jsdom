"use strict";
const HTMLElementImpl = require("./HTMLElement-impl.js").implementation;
const { notImplementedMethod } = require("../../browser/not-implemented.js");
const webidl2js = require("../../../generated/idl/webidl2js-api.js");
const DOMException = require("../../../generated/idl/DOMException.js");
const DOMMatrix = require("../../../generated/idl/DOMMatrix.js");
const { Canvas } = require("../../utils.js");
const HTMLImageElementImpl = require("./HTMLImageElement-impl.js").implementation;

class HTMLCanvasElementImpl extends HTMLElementImpl {
  _htmlElementAttributeChangeSteps(localName) {
    if (this._canvas && (localName === "width" || localName === "height")) {
      this._canvas[localName] = webidl2js.wrapperForImpl(this)[localName];
    }
  }

  _getCanvas() {
    if (Canvas && !this._canvas) {
      const wrapper = webidl2js.wrapperForImpl(this);
      this._canvas = Canvas.createCanvas(wrapper.width, wrapper.height);
    }
    return this._canvas;
  }

  getContext(contextId) {
    const canvas = this._getCanvas();
    if (canvas) {
      if (contextId !== "2d") {
        return null;
      }
      if (!this._context) {
        this._context = canvas.getContext(contextId) || null;
        if (this._context) {
          // Define an own property so this also overrides an inherited read-only `canvas` getter.
          Object.defineProperty(this._context, "canvas", {
            value: webidl2js.wrapperForImpl(this),
            writable: false,
            enumerable: true,
          });
          wrapCanvasMethod(this._context, "createPattern", this._globalObject);
          wrapCanvasMethod(this._context, "drawImage", this._globalObject);
          const nativeGetTransform = this._context.getTransform;
          this._context.getTransform = function getTransform() {
            const { a, b, c, d, e, f } = nativeGetTransform.call(this);
            const globalObject = webidl2js.implForWrapper(this.canvas)._globalObject;
            return DOMMatrix.create(globalObject, [[a, b, c, d, e, f]]);
          };
        }
      }
      return this._context;
    }

    notImplementedMethod(
      this._ownerDocument._defaultView,
      "HTMLCanvasElement",
      "getContext",
      "without installing the @napi-rs/canvas npm package",
    );
    return null;
  }

  toDataURL(type, quality) {
    const canvas = this._getCanvas();
    if (canvas) {
      const wrapper = webidl2js.wrapperForImpl(this);
      if (wrapper.width === 0 || wrapper.height === 0) {
        return "data:,";
      }
      return canvas.toDataURL(normalizeType(type), normalizeQuality(quality));
    }

    notImplementedMethod(
      this._ownerDocument._defaultView,
      "HTMLCanvasElement",
      "toDataURL",
      "without installing the @napi-rs/canvas npm package",
    );
    return null;
  }

  toBlob(callback, type, qualityArgument) {
    const window = this._ownerDocument._defaultView;
    const canvas = this._getCanvas();
    if (canvas) {
      const wrapper = webidl2js.wrapperForImpl(this);
      if (wrapper.width === 0 || wrapper.height === 0) {
        window.setTimeout(() => callback(null), 0);
        return;
      }

      type = normalizeType(type);
      const quality = normalizeQuality(qualityArgument);
      let result;
      try {
        // encode() snapshots the bitmap now, before asynchronous serialization.
        const nativeQuality = quality === undefined ? undefined : Math.round(quality * 100);
        result = canvas.encode(type.slice("image/".length), nativeQuality);
      } catch {
        window.setTimeout(() => callback(null), 0);
        return;
      }
      result
        .then(
          (buffer) => new window.Blob([buffer], { type }),
          () => null,
        )
        .then((blob) => window.setTimeout(() => callback(blob), 0));
    } else {
      notImplementedMethod(
        this._ownerDocument._defaultView,
        "HTMLCanvasElement",
        "toBlob",
        "without installing the @napi-rs/canvas npm package",
      );
    }
  }
}

// We need to wrap the methods that receive an image or canvas object
// (luckily, always as the first argument), so that these objects can be
// unwrapped and the expected types passed. Leave argument validation and image
// usability checks to the backend so that they run in the correct order.
function wrapCanvasMethod(ctx, name, globalObject) {
  const prev = ctx[name];
  function wrappedMethod(...args) {
    const impl = webidl2js.implForWrapper(args[0]);
    if (impl instanceof HTMLCanvasElementImpl) {
      args[0] = impl._getCanvas();
    } else if (impl instanceof HTMLImageElementImpl) {
      if (!impl._image) {
        impl._image = new Canvas.Image();
      }
      args[0] = impl._image;
    }
    try {
      return prev.apply(ctx, args);
    } catch (e) {
      if (e instanceof globalThis.DOMException) {
        throw DOMException.create(globalObject, [e.message, e.name]);
      }
      throw e;
    }
  }
  ctx[name] = Object.defineProperty(wrappedMethod, "name", { value: name });
}

function normalizeType(type) {
  type = type === undefined ? "image/png" : type.toLowerCase();
  return ["image/png", "image/jpeg", "image/webp"].includes(type) ? type : "image/png";
}

function normalizeQuality(quality) {
  return typeof quality === "number" && quality >= 0 && quality <= 1 ? quality : undefined;
}

module.exports = {
  implementation: HTMLCanvasElementImpl,
};
