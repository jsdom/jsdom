"use strict";

const { isShadowRoot } = require("../helpers/shadow-dom.js");

// These operations take and return implementation objects, including for attributes.
module.exports = {
  nodeType: (node) => node.nodeType,
  nodeValue: (node) => node.nodeValue,
  localName: (node) => node.localName,
  namespaceURI: (node) => node.namespaceURI,
  prefix: (node) => node.prefix,
  target: (node) => node.target,

  parentNode: (node) => node.parentNode,
  firstChild: (node) => node.firstChild,
  nextSibling: (node) => node.nextSibling,
  previousSibling: (node) => node.previousSibling,
  descendants: (node) => node._descendants(),
  *reverseInclusiveDescendants(root) {
    for (let node = root._lastInclusiveDescendant(); node; node = node._previousInTree(root)) {
      yield node;
    }
  },
  getRootNode: (node) => node.getRootNode(),
  compareTreePosition: (a, b) => a._compareTreePosition(b),

  attributes: (element) => element._attributeList,
  ownerElement: (attr) => attr.ownerElement,
  isHTMLDocument: (node) => node._ownerDocument._parsingMode === "html",
  getElementById(node, id) {
    const root = (node.ownerElement ?? node).getRootNode();
    const scope = isShadowRoot(root) ? root : node._ownerDocument;
    return scope.getElementById(id);
  },
};
