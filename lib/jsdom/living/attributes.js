"use strict";
const DOMException = require("../../generated/idl/DOMException.js");

const { HTML_NS } = require("./helpers/namespaces.js");
const { asciiLowercase } = require("./helpers/strings.js");
const { queueAttributeMutationRecord } = require("./helpers/mutation-observers.js");
const { enqueueCECallbackReaction } = require("./helpers/custom-elements.js");

// The following three are for https://dom.spec.whatwg.org/#concept-element-attribute-has. We don't just have a
// predicate tester since removing that kind of flexibility gives us the potential for better future optimizations.

/* eslint-disable no-restricted-properties */

exports.hasAttribute = function hasAttribute(element, A) {
  return element._attributeList.includes(A);
};

exports.hasAttributeByName = function hasAttributeByName(element, name) {
  return element._attributesByNameMap.has(name);
};

exports.hasAttributeByNameNS = function hasAttributeByNameNS(element, namespace, localName) {
  return element._attributeList.some((attribute) => {
    return attribute._localName === localName && attribute._namespace === namespace;
  });
};

// https://dom.spec.whatwg.org/#handle-attribute-changes
function handleAttributeChanges(element, attribute, oldValue, value) {
  const { _localName, _namespace } = attribute;
  queueAttributeMutationRecord(element, _localName, _namespace, oldValue);

  if (element._ceState === "custom") {
    enqueueCECallbackReaction(element, "attributeChangedCallback", [
      _localName,
      oldValue,
      value,
      _namespace,
    ]);
  }

  element._attributeChangeSteps(_localName, oldValue, value, _namespace);
  htmlAttributeChangeSteps(element, _localName, oldValue, value, _namespace);
}

// https://html.spec.whatwg.org/multipage/infrastructure.html#html-attribute-change-steps
function htmlAttributeChangeSteps(element, localName, oldValue, value, namespace) {
  if (namespace !== null) {
    return;
  }

  element._htmlElementAttributeChangeSteps?.(localName, oldValue, value);

  if (localName.startsWith("on") && localName in element) {
    element._synchronizeEventHandlers(localName, value);
  }
}

// https://dom.spec.whatwg.org/#concept-element-attributes-change
exports.changeAttribute = (element, attribute, value) => {
  const oldValue = attribute._value;
  attribute._value = value;
  handleAttributeChanges(element, attribute, oldValue, value);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-append
exports.appendAttribute = function appendAttribute(element, attribute) {
  const attributeList = element._attributeList;

  attributeList.push(attribute);
  attribute._element = element;
  attribute._ownerDocument = element._ownerDocument;

  // Sync name cache
  const name = attribute._qualifiedName;
  const cache = element._attributesByNameMap;
  // This is a hot path, and measurements show that branching to avoid `push()` in the common case is worthwhile:
  // https://github.com/jsdom/jsdom/pull/4266
  const entry = cache.get(name);
  if (entry === undefined) {
    cache.set(name, [attribute]);
  } else {
    entry.push(attribute);
  }

  handleAttributeChanges(element, attribute, null, attribute._value);
};

exports.removeAttribute = function removeAttribute(element, attribute) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-remove

  const attributeList = element._attributeList;

  for (let i = 0; i < attributeList.length; ++i) {
    if (attributeList[i] === attribute) {
      attributeList.splice(i, 1);
      attribute._element = null;

      // Sync name cache
      const name = attribute._qualifiedName;
      const cache = element._attributesByNameMap;
      const entry = cache.get(name);
      entry.splice(entry.indexOf(attribute), 1);
      if (entry.length === 0) {
        cache.delete(name);
      }

      handleAttributeChanges(element, attribute, attribute._value, null);

      return;
    }
  }
};

exports.replaceAttribute = function replaceAttribute(element, oldAttr, newAttr) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-replace

  const attributeList = element._attributeList;

  for (let i = 0; i < attributeList.length; ++i) {
    if (attributeList[i] === oldAttr) {
      attributeList.splice(i, 1, newAttr);
      oldAttr._element = null;
      newAttr._element = element;
      newAttr._ownerDocument = element._ownerDocument;

      // Sync name cache
      const oldName = oldAttr._qualifiedName;
      const name = newAttr._qualifiedName;
      const cache = element._attributesByNameMap;
      const entry = cache.get(oldName);
      if (oldName === name) {
        entry.splice(entry.indexOf(oldAttr), 1, newAttr);
      } else {
        entry.splice(entry.indexOf(oldAttr), 1);
        if (entry.length === 0) {
          cache.delete(oldName);
        }
        // The replacement keeps its position in the attribute list, including among same-name attributes.
        cache.set(
          name,
          attributeList.filter((attr) => attr._qualifiedName === name),
        );
      }

      handleAttributeChanges(element, oldAttr, oldAttr._value, newAttr._value);

      return;
    }
  }
};

exports.getAttributeByName = function getAttributeByName(element, name) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-get-by-name

  if (element._namespaceURI === HTML_NS && element._ownerDocument._parsingMode === "html") {
    name = asciiLowercase(name);
  }

  const cache = element._attributesByNameMap;
  const entry = cache.get(name);
  if (!entry) {
    return null;
  }

  return entry[0];
};

exports.getAttributeByNameNS = function getAttributeByNameNS(element, namespace, localName) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-get-by-namespace

  if (namespace === "") {
    namespace = null;
  }

  const attributeList = element._attributeList;
  for (let i = 0; i < attributeList.length; ++i) {
    const attr = attributeList[i];
    if (attr._namespace === namespace && attr._localName === localName) {
      return attr;
    }
  }

  return null;
};

// Both of the following functions implement https://dom.spec.whatwg.org/#concept-element-attributes-get-value.
// Separated them into two to keep symmetry with other functions.
exports.getAttributeValue = function getAttributeValue(element, localName) {
  const attr = exports.getAttributeByNameNS(element, null, localName);

  if (!attr) {
    return "";
  }

  return attr._value;
};

exports.getAttributeValueNS = function getAttributeValueNS(element, namespace, localName) {
  const attr = exports.getAttributeByNameNS(element, namespace, localName);

  if (!attr) {
    return "";
  }

  return attr._value;
};

exports.setAttribute = function setAttribute(element, attr) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-set

  if (attr._element !== null && attr._element !== element) {
    throw DOMException.create(element._globalObject, [
      "The attribute is in use.",
      "InUseAttributeError",
    ]);
  }

  const oldAttr = exports.getAttributeByNameNS(element, attr._namespace, attr._localName);
  if (oldAttr === attr) {
    return attr;
  }

  if (oldAttr !== null) {
    exports.replaceAttribute(element, oldAttr, attr);
  } else {
    exports.appendAttribute(element, attr);
  }

  return oldAttr;
};

exports.setAttributeValue = function setAttributeValue(
  element,
  localName,
  value,
  prefix,
  namespace,
) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-set-value

  if (prefix === undefined) {
    prefix = null;
  }
  if (namespace === undefined) {
    namespace = null;
  }

  const attribute = exports.getAttributeByNameNS(element, namespace, localName);
  if (attribute === null) {
    const newAttribute = element._ownerDocument._createAttribute({
      namespace,
      namespacePrefix: prefix,
      localName,
      value,
    });
    exports.appendAttribute(element, newAttribute);

    return;
  }

  exports.changeAttribute(element, attribute, value);
};

// https://dom.spec.whatwg.org/#set-an-existing-attribute-value
exports.setAnExistingAttributeValue = (attribute, value) => {
  const element = attribute._element;
  if (element === null) {
    attribute._value = value;
  } else {
    exports.changeAttribute(element, attribute, value);
  }
};

exports.removeAttributeByName = function removeAttributeByName(element, name) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-remove-by-name

  const attr = exports.getAttributeByName(element, name);

  if (attr !== null) {
    exports.removeAttribute(element, attr);
  }

  return attr;
};

exports.removeAttributeByNameNS = function removeAttributeByNameNS(element, namespace, localName) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-remove-by-namespace

  const attr = exports.getAttributeByNameNS(element, namespace, localName);

  if (attr !== null) {
    exports.removeAttribute(element, attr);
  }

  return attr;
};

exports.attributeNames = function attributeNames(element) {
  // Needed by https://dom.spec.whatwg.org/#dom-element-getattributenames

  return element._attributeList.map((a) => a._qualifiedName);
};

exports.hasAttributes = function hasAttributes(element) {
  // Needed by https://dom.spec.whatwg.org/#dom-element-hasattributes

  return element._attributeList.length > 0;
};
