"use strict";

const HTMLElementImpl = require("./HTMLElement-impl.js").implementation;
const { HTML_NS } = require("../helpers/namespaces.js");

class HTMLOptGroupElementImpl extends HTMLElementImpl {
  _htmlElementAttributeChangeSteps(localName, oldValue, value) {
    if (localName === "disabled" && (oldValue === null || value === null)) {
      const select = this.parentNode;
      if (select !== null && select._localName === "select" && select._namespaceURI === HTML_NS) {
        select._askedForAReset();
      }
    }
  }
}

module.exports = {
  implementation: HTMLOptGroupElementImpl,
};
