"use strict";

const { SVG_NS } = require("../helpers/namespaces.js");
const { mixin } = require("../../utils.js");
const ElementImpl = require("./Element-impl.js").implementation;
const ElementCSSInlineStyleImpl = require("../css/ElementCSSInlineStyle-impl.js").implementation;
const GlobalEventHandlersImpl = require("./GlobalEventHandlers-impl.js").implementation;
const HTMLOrSVGElementImpl = require("./HTMLOrSVGElement-impl.js").implementation;

class SVGElementImpl extends ElementImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);
    this._initHTMLOrSVGElement();
    this._initGlobalEvents();
  }

  get ownerSVGElement() {
    let e = this.parentNode;
    while (e && e.namespaceURI === SVG_NS) {
      if (e.localName === "svg") {
        return e;
      }
      e = e.parentNode;
    }

    return null;
  }

  get viewportElement() {
    // Get the nearest ancestor that establishes the viewport.
    // https://svgwg.org/svg2-draft/coords.html#EstablishingANewSVGViewport
    // A `symbol` only establishes a viewport in a `use` instance tree, which jsdom does not implement.
    let e = this.parentNode;
    while (e && e.namespaceURI === SVG_NS) {
      if (e.localName === "svg") {
        return e;
      }
      e = e.parentNode;
    }
    return null;
  }
}

SVGElementImpl.attributeRegistry = new Map();

mixin(SVGElementImpl.prototype, ElementCSSInlineStyleImpl.prototype);
mixin(SVGElementImpl.prototype, GlobalEventHandlersImpl.prototype);
mixin(SVGElementImpl.prototype, HTMLOrSVGElementImpl.prototype);

exports.implementation = SVGElementImpl;
