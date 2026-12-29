"use strict";

const webidl2js = require("../../../generated/idl/webidl2js-api.js");
const HTMLElement = require("../../../generated/idl/HTMLElement.js");
const HTMLElementImpl = require("./HTMLElement-impl.js").implementation;

const { assignSlotableForTree, findFlattenedSlotables } = require("../helpers/shadow-dom.js");

class HTMLSlotElementImpl extends HTMLElementImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);
    this._assignedNodes = [];
  }

  // https://dom.spec.whatwg.org/#slot-name
  get _name() {
    return this.getAttributeNS(null, "name") || "";
  }

  _attributeChangeSteps(localName, oldValue, value, namespace) {
    super._attributeChangeSteps(localName, oldValue, value, namespace);

    // https://dom.spec.whatwg.org/#slot-name
    if (namespace === null && localName === "name") {
      if (value === oldValue) {
        return;
      }

      if (value === null && oldValue === "") {
        return;
      }

      if (value === "" && oldValue === null) {
        return;
      }

      assignSlotableForTree(this.getRootNode());
    }
  }

  // https://html.spec.whatwg.org/#dom-slot-assignednodes
  assignedNodes(options) {
    if (!options || !options.flatten) {
      return this._assignedNodes.map(webidl2js.wrapperForImpl);
    }

    return findFlattenedSlotables(this).map(webidl2js.wrapperForImpl);
  }

  // https://html.spec.whatwg.org/#dom-slot-assignedelements
  assignedElements(options) {
    return this.assignedNodes(options).filter(HTMLElement.is);
  }
}

module.exports = {
  implementation: HTMLSlotElementImpl,
};
