"use strict";

const {
  ELEMENT_NODE,
  ATTRIBUTE_NODE,
  TEXT_NODE,
  CDATA_SECTION_NODE,
  PROCESSING_INSTRUCTION_NODE,
  COMMENT_NODE,
  DOCUMENT_NODE,
  DOCUMENT_TYPE_NODE,
  DOCUMENT_FRAGMENT_NODE,
} = require("../../node-type.js");
const {
  DOCUMENT_POSITION_DISCONNECTED,
  DOCUMENT_POSITION_FOLLOWING,
} = require("../../node-document-position.js");
const { HTML_NS, XMLNS_NS } = require("../../helpers/namespaces.js");
const { asciiLowercase } = require("../../helpers/strings.js");

function parent(tree, node) {
  return tree.nodeType(node) === ATTRIBUTE_NODE ? tree.ownerElement(node) : tree.parentNode(node);
}

// An attribute's owner determines its tree, but an orphaned attribute has no XPath root.
function root(tree, node) {
  if (tree.nodeType(node) === ATTRIBUTE_NODE) {
    node = tree.ownerElement(node);
  }
  return node === null ? null : tree.getRootNode(node);
}

function* preceding(tree, node) {
  if (tree.nodeType(node) === ATTRIBUTE_NODE) {
    node = tree.ownerElement(node);
  }
  for (; node !== null; node = tree.parentNode(node)) {
    for (
      let sibling = tree.previousSibling(node);
      sibling;
      sibling = tree.previousSibling(sibling)
    ) {
      yield* tree.reverseInclusiveDescendants(sibling);
    }
  }
}

function* following(tree, node) {
  if (tree.nodeType(node) === ATTRIBUTE_NODE) {
    node = tree.ownerElement(node);
    if (node === null) {
      return;
    }
    yield* tree.descendants(node);
  }
  for (; node !== null; node = tree.parentNode(node)) {
    for (let sibling = tree.nextSibling(node); sibling; sibling = tree.nextSibling(sibling)) {
      yield sibling;
      yield* tree.descendants(sibling);
    }
  }
}

// https://www.w3.org/TR/xpath-10/#axes
// Emit nodes in axis order, so e.g. `preceding-sibling::*[1]` selects the nearest sibling.
function* axisNodes(tree, node, axis) {
  switch (axis) {
    case "self": {
      yield node;
      break;
    }

    case "child": {
      for (let child = tree.firstChild(node); child; child = tree.nextSibling(child)) {
        yield child;
      }
      break;
    }

    case "parent": {
      const owner = parent(tree, node);
      if (owner !== null) {
        yield owner;
      }
      break;
    }

    case "attribute": {
      if (tree.nodeType(node) === ELEMENT_NODE) {
        for (const attr of tree.attributes(node)) {
          if (tree.namespaceURI(attr) !== XMLNS_NS) {
            yield attr;
          }
        }
      }
      break;
    }

    case "namespace": {
      // Browsers expose no namespace nodes.
      break;
    }

    case "ancestor":
    case "ancestor-or-self": {
      if (axis === "ancestor-or-self") {
        yield node;
      }
      for (let ancestor = parent(tree, node); ancestor; ancestor = parent(tree, ancestor)) {
        yield ancestor;
      }
      break;
    }

    case "descendant":
    case "descendant-or-self": {
      if (axis === "descendant-or-self") {
        yield node;
      }
      yield* tree.descendants(node);
      break;
    }

    case "following-sibling":
    case "preceding-sibling": {
      const next = axis === "following-sibling" ? tree.nextSibling : tree.previousSibling;
      for (let sibling = next(node); sibling; sibling = next(sibling)) {
        yield sibling;
      }
      break;
    }

    case "following": {
      yield* following(tree, node);
      break;
    }

    case "preceding": {
      yield* preceding(tree, node);
      break;
    }
  }
}

// https://www.w3.org/TR/xpath-10/#node-tests
// https://html.spec.whatwg.org/multipage/infrastructure.html#interactions-with-xpath-and-xslt
function matches(tree, node, axis, test) {
  const type = tree.nodeType(node);
  switch (test.kind) {
    case "node": {
      return true;
    }
    case "text": {
      return type === TEXT_NODE || type === CDATA_SECTION_NODE;
    }
    case "comment": {
      return type === COMMENT_NODE;
    }
    case "processing-instruction": {
      return (
        type === PROCESSING_INSTRUCTION_NODE &&
        (test.target === null || tree.target(node) === test.target)
      );
    }
  }

  const attribute = axis === "attribute";
  if (type !== (attribute ? ATTRIBUTE_NODE : ELEMENT_NODE)) {
    return false;
  }
  if (test.localName === "*") {
    // Like Blink and WebKit, treat `p:*` as `*` when the resolver returns the empty string.
    return (
      test.namespace === undefined ||
      test.namespace === "" ||
      tree.namespaceURI(node) === test.namespace
    );
  }

  const html = tree.isHTMLDocument(node);
  const namespace = test.namespace ?? (html && !attribute ? HTML_NS : null);
  if (tree.namespaceURI(node) !== namespace) {
    return false;
  }
  const name = tree.localName(node);
  if (
    html &&
    attribute &&
    namespace === null &&
    tree.namespaceURI(tree.ownerElement(node)) === HTML_NS
  ) {
    // `setAttributeNS()` can create an attribute whose local name contains uppercase letters.
    return name === asciiLowercase(test.localName);
  }
  return (
    name === test.localName ||
    (html &&
      !attribute &&
      namespace === HTML_NS &&
      asciiLowercase(name) === asciiLowercase(test.localName))
  );
}

// https://www.w3.org/TR/xpath-10/#data-model
function stringValue(tree, node) {
  switch (tree.nodeType(node)) {
    case DOCUMENT_TYPE_NODE: {
      return "";
    }
    case DOCUMENT_NODE:
    case DOCUMENT_FRAGMENT_NODE:
    case ELEMENT_NODE: {
      let result = "";
      for (const child of tree.descendants(node)) {
        const type = tree.nodeType(child);
        if (type === TEXT_NODE || type === CDATA_SECTION_NODE) {
          result += tree.nodeValue(child);
        }
      }
      return result;
    }
    default: {
      return tree.nodeValue(node);
    }
  }
}

// https://www.w3.org/TR/xpath-10/#dt-document-order
// Sort attributes immediately after their owner, in attribute list order.
function documentOrder(tree, nodes) {
  const sorted = Array.from(new Set(nodes));

  return sorted.sort((a, b) => {
    if (a === b) {
      return 0;
    }
    const left = tree.nodeType(a) === ATTRIBUTE_NODE ? (tree.ownerElement(a) ?? a) : a;
    const right = tree.nodeType(b) === ATTRIBUTE_NODE ? (tree.ownerElement(b) ?? b) : b;
    if (left === right) {
      if (a === left) {
        return -1;
      }
      if (b === right) {
        return 1;
      }
      for (const attr of tree.attributes(left)) {
        if (attr === a || attr === b) {
          return attr === a ? -1 : 1;
        }
      }
    }
    const position = tree.compareTreePosition(left, right);
    if (position & DOCUMENT_POSITION_DISCONNECTED) {
      // Only `id()` can leave the context tree, by finding nodes in the
      // owner document of a detached node. Like Blink, put the document first.
      return tree.nodeType(tree.getRootNode(left)) === DOCUMENT_NODE ? -1 : 1;
    }
    return position & DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}

module.exports = { parent, root, axisNodes, matches, stringValue, documentOrder };
