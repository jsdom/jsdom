"use strict";

const NODE_TYPE = require("../node-type");

const { HTML_NS } = require("./namespaces");
const { signalSlotList, queueMutationObserverMicrotask } = require("./mutation-observers");

// Valid host element for ShadowRoot.
// Defined in: https://dom.spec.whatwg.org/#dom-element-attachshadow
const VALID_HOST_ELEMENT_NAME = new Set([
  "article",
  "aside",
  "blockquote",
  "body",
  "div",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "main",
  "nav",
  "p",
  "section",
  "span",
]);

function isValidHostElementName(name) {
  return VALID_HOST_ELEMENT_NAME.has(name);
}

// Use an approximation by checking the presence of nodeType instead of instead of using the isImpl from
// "../generated/Node" to avoid introduction of circular dependencies.
function isNode(nodeImpl) {
  return Boolean(nodeImpl && "nodeType" in nodeImpl);
}

// Use an approximation by checking the value of nodeType and presence of nodeType host instead of instead
// of using the isImpl from "../generated/ShadowRoot" to avoid introduction of circular dependencies.
function isShadowRoot(nodeImpl) {
  return Boolean(
    nodeImpl && nodeImpl.nodeType === NODE_TYPE.DOCUMENT_FRAGMENT_NODE && "host" in nodeImpl,
  );
}

// https://dom.spec.whatwg.org/#concept-slotable
function isSlotable(nodeImpl) {
  return (
    nodeImpl &&
    (nodeImpl.nodeType === NODE_TYPE.ELEMENT_NODE || nodeImpl.nodeType === NODE_TYPE.TEXT_NODE)
  );
}

function isSlot(nodeImpl) {
  return nodeImpl && nodeImpl.localName === "slot" && nodeImpl._namespaceURI === HTML_NS;
}

// https://dom.spec.whatwg.org/#concept-shadow-including-inclusive-ancestor
function isShadowInclusiveAncestor(ancestor, node) {
  if (node._cachedRoot === ancestor) {
    return true;
  }

  while (isNode(node)) {
    if (node === ancestor) {
      return true;
    }

    if (isShadowRoot(node)) {
      node = node.host;
    } else {
      node = node.parentNode;
    }
  }

  return false;
}

// https://dom.spec.whatwg.org/#retarget
function retarget(a, b) {
  while (true) {
    if (!isNode(a)) {
      return a;
    }

    const aRoot = a.getRootNode();
    if (!isShadowRoot(aRoot) || (isNode(b) && isShadowInclusiveAncestor(aRoot, b))) {
      return a;
    }

    a = aRoot.host;
  }
}

// https://dom.spec.whatwg.org/#get-the-parent
function getEventTargetParent(eventTarget, event) {
  // _getTheParent will be missing for Window, since it doesn't have an impl class and we don't want to pollute the
  // user-visible global scope with a _getTheParent value. TODO: remove this entire function and use _getTheParent
  // directly, once Window gets split into impl/wrapper.
  return eventTarget._getTheParent ? eventTarget._getTheParent(event) : null;
}

// https://dom.spec.whatwg.org/#concept-shadow-including-root
function shadowIncludingRoot(node) {
  const root = node.getRootNode();
  return isShadowRoot(root) ? shadowIncludingRoot(root.host) : root;
}

// https://dom.spec.whatwg.org/#assign-a-slot
function assignSlot(slotable) {
  const slot = findSlot(slotable);

  if (slot) {
    assignSlotable(slot);
  }
}

// https://dom.spec.whatwg.org/#assign-slotables
function assignSlotable(slot, slotables = findSlotable(slot)) {
  let shouldFireSlotChange = false;

  if (slotables.length !== slot._assignedNodes.length) {
    shouldFireSlotChange = true;
  } else {
    for (let i = 0; i < slotables.length; i++) {
      if (slotables[i] !== slot._assignedNodes[i]) {
        shouldFireSlotChange = true;
        break;
      }
    }
  }

  if (shouldFireSlotChange) {
    signalSlotChange(slot);
  }

  for (const slotable of slot._assignedNodes) {
    if (slotable._assignedSlot === slot) {
      slotable._assignedSlot = null;
    }
  }

  slot._assignedNodes = slotables;

  for (const slotable of slotables) {
    slotable._assignedSlot = slot;
  }
}

// https://dom.spec.whatwg.org/#assign-slotables-for-a-tree
function assignSlotableForTree(root) {
  let slotablesByName;
  for (const slot of root._inclusiveDescendants()) {
    if (!isSlot(slot)) {
      continue;
    }
    if (!isShadowRoot(root)) {
      assignSlotable(slot, []);
      continue;
    }

    // Batch "find slotables" for named assignment. Once we encounter a slot, group the host's
    // children in order. Non-slotables group under `undefined`, which never matches a slot name.
    // Only the first slot in tree order with a given name gets that group.
    slotablesByName ??= Map.groupBy(root.host._children(), (child) => child._slotableName);
    const name = slot._name;
    assignSlotable(slot, slotablesByName.get(name) ?? []);
    slotablesByName.delete(name);
  }
}

// https://dom.spec.whatwg.org/#find-slotables
function findSlotable(slot) {
  const result = [];

  const root = slot.getRootNode();
  if (!isShadowRoot(root)) {
    return result;
  }

  const name = slot._name;
  for (const slotable of root.host._children()) {
    if (slotable._slotableName !== name) {
      continue;
    }

    // All children with this name have the same first matching slot.
    if (result.length === 0 && findSlot(slotable) !== slot) {
      return result;
    }
    result.push(slotable);
  }

  return result;
}

// https://dom.spec.whatwg.org/#find-flattened-slotables
function findFlattenedSlotables(slot) {
  const result = [];

  const root = slot.getRootNode();
  if (!isShadowRoot(root)) {
    return result;
  }

  const slotables = findSlotable(slot);

  if (slotables.length === 0) {
    for (const child of slot._children()) {
      if (isSlotable(child)) {
        slotables.push(child);
      }
    }
  }

  for (const node of slotables) {
    if (isSlot(node) && isShadowRoot(node.getRootNode())) {
      const temporaryResult = findFlattenedSlotables(node);
      result.push(...temporaryResult);
    } else {
      result.push(node);
    }
  }

  return result;
}

// https://dom.spec.whatwg.org/#find-a-slot
function findSlot(slotable, openFlag) {
  const { parentNode: parent } = slotable;

  if (!parent) {
    return null;
  }

  const shadow = parent._shadowRoot;

  if (!shadow || (openFlag && shadow.mode !== "open")) {
    return null;
  }

  for (const child of shadow._inclusiveDescendants()) {
    if (isSlot(child) && child._name === slotable._slotableName) {
      return child;
    }
  }

  return null;
}

// https://dom.spec.whatwg.org/#signal-a-slot-change
function signalSlotChange(slot) {
  if (!signalSlotList.some((entry) => entry === slot)) {
    signalSlotList.push(slot);
  }

  queueMutationObserverMicrotask();
}

// https://drafts.csswg.org/css-shadow/#flat-tree
// Returns inclusive element ancestors, nearest first, or null if the element
// is absent from its document's flat tree.
function flatTreeInclusiveAncestors(element) {
  const root = element._ownerDocument.documentElement;
  const ancestors = [];

  for (let current = element; current !== null; current = flatTreeParentElement(current)) {
    ancestors.push(current);
    if (current === root) {
      return ancestors;
    }
  }

  return null;
}

function flatTreeParentElement(element) {
  const parent = element.parentNode;

  if (isShadowRoot(parent)) {
    return parent.host;
  }

  if (parent === null || parent.nodeType !== NODE_TYPE.ELEMENT_NODE) {
    return null;
  }

  if (parent._shadowRoot) {
    // Unassigned light children are excluded. `findSlot()` includes closed
    // roots, unlike the public `assignedSlot` getter.
    return findSlot(element);
  }

  if (isSlot(parent) && isShadowRoot(parent.getRootNode()) && parent._assignedNodes.length > 0) {
    // Assigned nodes replace the slot's fallback children.
    return null;
  }

  return parent;
}

module.exports = {
  isValidHostElementName,

  isNode,
  isSlotable,
  isSlot,
  isShadowRoot,

  isShadowInclusiveAncestor,
  retarget,
  getEventTargetParent,
  shadowIncludingRoot,

  assignSlot,
  assignSlotable,
  assignSlotableForTree,

  findSlot,
  findFlattenedSlotables,

  signalSlotChange,

  flatTreeInclusiveAncestors,
  flatTreeParentElement,
};
