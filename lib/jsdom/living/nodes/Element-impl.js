"use strict";
const { HTML_NS } = require("../helpers/namespaces.js");
const { mixin } = require("../../utils.js");
const NodeImpl = require("./Node-impl.js").implementation;
const ParentNodeImpl = require("./ParentNode-impl.js").implementation;
const ChildNodeImpl = require("./ChildNode-impl.js").implementation;
const attributes = require("../attributes.js");
const windowProperties = require("../window-properties.js");
const NODE_TYPE = require("../node-type.js");
const { parseFragment } = require("../../browser/parser/index.js");
const InnerHTMLImpl = require("../domparsing/InnerHTML-impl.js").implementation;
const { fragmentSerialization } = require("../domparsing/serialization.js");
const DOMException = require("../../../generated/idl/DOMException.js");
const DOMRectList = require("../../../generated/idl/DOMRectList.js");
const DOMTokenList = require("../../../generated/idl/DOMTokenList.js");
const NamedNodeMap = require("../../../generated/idl/NamedNodeMap.js");
const validateNames = require("../helpers/validate-names.js");
const { asciiLowercase, asciiUppercase } = require("../helpers/strings.js");
const SlotableMixinImpl = require("./Slotable-impl.js").implementation;
const NonDocumentTypeChildNode = require("./NonDocumentTypeChildNode-impl.js").implementation;
const ShadowRoot = require("../../../generated/idl/ShadowRoot.js");
const Text = require("../../../generated/idl/Text.js");
const { isValidHostElementName } = require("../helpers/shadow-dom.js");
const { isValidCustomElementName, lookupCEDefinition } = require("../helpers/custom-elements.js");
const selectorHelpers = require("../css/helpers/selectors.js");

// The pointerId of the mouse, as in Blink and WebKit. https://w3c.github.io/pointerevents/#dom-pointerevent-pointerid
const MOUSE_POINTER_ID = 1;

class ElementImpl extends NodeImpl {
  #cachedTagName = null;

  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    this._initSlotableMixin();

    this._namespaceURI = privateData.namespace;
    this._prefix = privateData.prefix;
    this._localName = privateData.localName;
    this._ceState = privateData.ceState;
    this._ceDefinition = privateData.ceDefinition;
    this._isValue = privateData.isValue;

    this._shadowRoot = null;
    this._ceReactionQueue = null;

    this.nodeType = NODE_TYPE.ELEMENT_NODE;
    this.scrollTop = 0;
    this.scrollLeft = 0;

    this._attributeList = [];
    // Used for caching.
    this._attributesByNameMap = new Map();
    this._attributes = null;
  }

  // Overrides call `super` first so document-dependent caches are cleared before further adoption work.
  _adoptingSteps() {
    // `tagName` depends on whether the node document is HTML, even before the element is inserted again.
    this.#cachedTagName = null;
  }

  // https://dom.spec.whatwg.org/#concept-element-attributes-change-ext
  // The attribute data has already changed. Overrides call `super` first so caches and bookkeeping reflect that
  // change before element-specific side effects, which can reenter through e.g. resource request interceptors.
  _attributeChangeSteps(localName, oldValue, value, namespace) {
    this._ownerDocument._xpathVersion++;
    this._invalidateCaches();

    windowProperties.elementAttributeModified(this, localName, value, oldValue, namespace);

    if (namespace !== null) {
      return;
    }

    if (localName === "id" && this._isInDocumentTree) {
      const cache = this._ownerDocument._byIdCache;
      if (oldValue) {
        cache.delete(oldValue, this);
      }
      if (value) {
        cache.add(value, this);
      }
    }

    // update classList
    if (localName === "class" && this._classList !== undefined) {
      this._classList.attrModified();
    }
    if (localName === "part" && this._part !== undefined) {
      this._part.attrModified();
    }

    this._attrModifiedSlotableMixin(localName, value, oldValue);
    if (localName === "style" && value !== oldValue) {
      this._styleAttributeChanged?.(value);
    }
  }

  get namespaceURI() {
    return this._namespaceURI;
  }
  get prefix() {
    return this._prefix;
  }
  get localName() {
    return this._localName;
  }
  get _qualifiedName() {
    return this._prefix !== null ? this._prefix + ":" + this._localName : this._localName;
  }
  get tagName() {
    // This getter can be a hotpath in getComputedStyle.
    // All these are invariants during the instance lifetime so we can safely cache the computed tagName.
    // We could create it during construction but since we already identified this as potentially slow we do it lazily.
    if (this.#cachedTagName === null) {
      if (this._namespaceURI === HTML_NS && this._ownerDocument._parsingMode === "html") {
        this.#cachedTagName = asciiUppercase(this._qualifiedName);
      } else {
        this.#cachedTagName = this._qualifiedName;
      }
    }
    return this.#cachedTagName;
  }

  get attributes() {
    if (!this._attributes) {
      this._attributes = NamedNodeMap.createImpl(this._globalObject, [], {
        element: this,
      });
    }

    return this._attributes;
  }

  // https://w3c.github.io/DOM-Parsing/#dom-element-outerhtml
  get outerHTML() {
    return fragmentSerialization(this, {
      outer: true,
      requireWellFormed: true,
      globalObject: this._globalObject,
    });
  }
  set outerHTML(markup) {
    let parent = this.parentNode;
    const document = this._ownerDocument;

    if (!parent) {
      return;
    }

    if (parent.nodeType === NODE_TYPE.DOCUMENT_NODE) {
      throw DOMException.create(this._globalObject, [
        "Modifications are not allowed for this document",
        "NoModificationAllowedError",
      ]);
    }

    if (parent.nodeType === NODE_TYPE.DOCUMENT_FRAGMENT_NODE) {
      parent = document.createElementNS(HTML_NS, "body");
    }

    const fragment = parseFragment(markup, parent);

    const contextObjectParent = this.parentNode;
    contextObjectParent._replace(fragment, this);
  }

  get classList() {
    if (this._classList === undefined) {
      this._classList = DOMTokenList.createImpl(this._globalObject, [], {
        element: this,
        attributeLocalName: "class",
      });
    }
    return this._classList;
  }

  get part() {
    if (this._part === undefined) {
      this._part = DOMTokenList.createImpl(this._globalObject, [], {
        element: this,
        attributeLocalName: "part",
      });
    }
    return this._part;
  }

  hasAttributes() {
    return attributes.hasAttributes(this);
  }

  getAttributeNames() {
    return attributes.attributeNames(this);
  }

  getAttribute(name) {
    const attr = attributes.getAttributeByName(this, name);
    if (!attr) {
      return null;
    }
    return attr._value;
  }

  getAttributeNS(namespace, localName) {
    const attr = attributes.getAttributeByNameNS(this, namespace, localName);
    if (!attr) {
      return null;
    }
    return attr._value;
  }

  setAttribute(name, value) {
    validateNames.attributeLocalName(this._globalObject, name);

    if (this._namespaceURI === HTML_NS && this._ownerDocument._parsingMode === "html") {
      name = asciiLowercase(name);
    }

    const attribute = attributes.getAttributeByName(this, name);

    if (attribute === null) {
      const newAttr = this._ownerDocument._createAttribute({
        localName: name,
        value,
      });
      attributes.appendAttribute(this, newAttr);
      return;
    }

    attributes.changeAttribute(this, attribute, value);
  }

  setAttributeNS(namespace, name, value) {
    const extracted = validateNames.validateAndExtract(
      this._globalObject,
      namespace,
      name,
      "attribute",
    );

    // Because of widespread use of this method internally, e.g. to manually implement attribute/content reflection, we
    // centralize the conversion to a string here, so that all call sites don't have to do it.
    value = `${value}`;

    attributes.setAttributeValue(
      this,
      extracted.localName,
      value,
      extracted.prefix,
      extracted.namespace,
    );
  }

  removeAttribute(name) {
    attributes.removeAttributeByName(this, name);
  }

  removeAttributeNS(namespace, localName) {
    attributes.removeAttributeByNameNS(this, namespace, localName);
  }

  toggleAttribute(qualifiedName, force) {
    validateNames.attributeLocalName(this._globalObject, qualifiedName);

    if (this._namespaceURI === HTML_NS && this._ownerDocument._parsingMode === "html") {
      qualifiedName = asciiLowercase(qualifiedName);
    }

    const attribute = attributes.getAttributeByName(this, qualifiedName);

    if (attribute === null) {
      if (force === undefined || force === true) {
        const newAttr = this._ownerDocument._createAttribute({
          localName: qualifiedName,
          value: "",
        });
        attributes.appendAttribute(this, newAttr);
        return true;
      }
      return false;
    }

    if (force === undefined || force === false) {
      attributes.removeAttributeByName(this, qualifiedName);
      return false;
    }

    return true;
  }

  hasAttribute(name) {
    if (this._namespaceURI === HTML_NS && this._ownerDocument._parsingMode === "html") {
      name = asciiLowercase(name);
    }

    return attributes.hasAttributeByName(this, name);
  }

  hasAttributeNS(namespace, localName) {
    if (namespace === "") {
      namespace = null;
    }

    return attributes.hasAttributeByNameNS(this, namespace, localName);
  }

  getAttributeNode(name) {
    return attributes.getAttributeByName(this, name);
  }

  getAttributeNodeNS(namespace, localName) {
    return attributes.getAttributeByNameNS(this, namespace, localName);
  }

  setAttributeNode(attr) {
    // eslint-disable-next-line no-restricted-properties
    return attributes.setAttribute(this, attr);
  }

  setAttributeNodeNS(attr) {
    // eslint-disable-next-line no-restricted-properties
    return attributes.setAttribute(this, attr);
  }

  removeAttributeNode(attr) {
    // eslint-disable-next-line no-restricted-properties
    if (!attributes.hasAttribute(this, attr)) {
      throw DOMException.create(this._globalObject, [
        "Tried to remove an attribute that was not present",
        "NotFoundError",
      ]);
    }

    // eslint-disable-next-line no-restricted-properties
    attributes.removeAttribute(this, attr);

    return attr;
  }

  getBoundingClientRect() {
    return {
      x: 0,
      y: 0,
      bottom: 0,
      height: 0,
      left: 0,
      right: 0,
      top: 0,
      width: 0,
    };
  }

  getClientRects() {
    return DOMRectList.createImpl(this._globalObject);
  }

  get scrollWidth() {
    return 0;
  }

  get scrollHeight() {
    return 0;
  }

  get clientTop() {
    return 0;
  }

  get clientLeft() {
    return 0;
  }

  get clientWidth() {
    return 0;
  }

  get clientHeight() {
    return 0;
  }

  // jsdom models one connected mouse with its buttons always up. `dispatchEvent()` does not change device state.
  // If jsdom gains mouse button input, these methods must share pending and current capture targets with the
  // input code that chooses where to deliver pointer events.

  // https://w3c.github.io/pointerevents/#dom-element-setpointercapture
  setPointerCapture(pointerId) {
    this._checkActivePointer(pointerId);
    if (!this.isConnected) {
      throw DOMException.create(this._globalObject, [
        "Cannot set pointer capture on an element that is not connected.",
        "InvalidStateError",
      ]);
    }
  }

  // https://w3c.github.io/pointerevents/#dom-element-releasepointercapture
  releasePointerCapture(pointerId) {
    this._checkActivePointer(pointerId);
  }

  // https://w3c.github.io/pointerevents/#dom-element-haspointercapture
  hasPointerCapture() {
    return false;
  }

  _checkActivePointer(pointerId) {
    if (pointerId !== MOUSE_POINTER_ID) {
      throw DOMException.create(this._globalObject, [
        `No active pointer with the given id (${pointerId}) is found.`,
        "NotFoundError",
      ]);
    }
  }

  // https://dom.spec.whatwg.org/#dom-element-attachshadow
  attachShadow(init) {
    const { _ownerDocument, _namespaceURI, _localName, _isValue } = this;

    if (this.namespaceURI !== HTML_NS) {
      throw DOMException.create(this._globalObject, [
        "This element does not support attachShadow. This element is not part of the HTML namespace.",
        "NotSupportedError",
      ]);
    }

    if (!isValidHostElementName(_localName) && !isValidCustomElementName(_localName)) {
      const message =
        "This element does not support attachShadow. This element is not a custom element nor a standard element supporting a shadow root.";
      throw DOMException.create(this._globalObject, [message, "NotSupportedError"]);
    }

    if (isValidCustomElementName(_localName) || _isValue) {
      const definition = lookupCEDefinition(_ownerDocument, _namespaceURI, _localName, _isValue);

      if (definition && definition.disableShadow) {
        throw DOMException.create(this._globalObject, [
          "Shadow root cannot be create on a custom element with disabled shadow",
          "NotSupportedError",
        ]);
      }
    }

    if (this._shadowRoot !== null) {
      throw DOMException.create(this._globalObject, [
        "Shadow root cannot be created on a host which already hosts a shadow tree.",
        "NotSupportedError",
      ]);
    }

    const shadow = ShadowRoot.createImpl(this._globalObject, [], {
      ownerDocument: this.ownerDocument,
      mode: init.mode,
      host: this,
    });

    if (this._ceState === "precustomized" || this._ceState === "custom") {
      shadow._availableToElementInternals = true;
    }

    this._shadowRoot = shadow;
    this._invalidateSelectorState();

    return shadow;
  }

  // https://dom.spec.whatwg.org/#dom-element-shadowroot
  get shadowRoot() {
    const shadow = this._shadowRoot;

    if (shadow === null || shadow.mode === "closed") {
      return null;
    }

    return shadow;
  }

  // https://dom.spec.whatwg.org/#insert-adjacent
  _insertAdjacent(element, where, node) {
    where = asciiLowercase(where);

    if (where === "beforebegin") {
      if (element.parentNode === null) {
        return null;
      }
      return element.parentNode._preInsert(node, element);
    }
    if (where === "afterbegin") {
      return element._preInsert(node, element.firstChild);
    }
    if (where === "beforeend") {
      return element._preInsert(node, null);
    }
    if (where === "afterend") {
      if (element.parentNode === null) {
        return null;
      }
      return element.parentNode._preInsert(node, element.nextSibling);
    }

    throw DOMException.create(this._globalObject, [
      'Must provide one of "beforebegin", "afterbegin", "beforeend", or "afterend".',
      "SyntaxError",
    ]);
  }

  insertAdjacentElement(where, element) {
    return this._insertAdjacent(this, where, element);
  }

  insertAdjacentText(where, data) {
    const text = Text.createImpl(this._globalObject, [], {
      data,
      ownerDocument: this._ownerDocument,
    });

    this._insertAdjacent(this, where, text);
  }

  // https://w3c.github.io/DOM-Parsing/#dom-element-insertadjacenthtml
  insertAdjacentHTML(position, text) {
    position = asciiLowercase(position);

    let context;
    switch (position) {
      case "beforebegin":
      case "afterend": {
        context = this.parentNode;
        if (context === null || context.nodeType === NODE_TYPE.DOCUMENT_NODE) {
          throw DOMException.create(this._globalObject, [
            "Cannot insert HTML adjacent to parent-less nodes or children of document nodes.",
            "NoModificationAllowedError",
          ]);
        }
        break;
      }
      case "afterbegin":
      case "beforeend": {
        context = this;
        break;
      }
      default: {
        throw DOMException.create(this._globalObject, [
          'Must provide one of "beforebegin", "afterbegin", "beforeend", or "afterend".',
          "SyntaxError",
        ]);
      }
    }

    if (
      context.nodeType !== NODE_TYPE.ELEMENT_NODE ||
      (context._ownerDocument._parsingMode === "html" &&
        context._localName === "html" &&
        context._namespaceURI === HTML_NS)
    ) {
      context = context._ownerDocument.createElement("body");
    }

    const fragment = parseFragment(text, context);

    switch (position) {
      case "beforebegin": {
        this.parentNode._insert(fragment, this);
        break;
      }
      case "afterbegin": {
        this._insert(fragment, this.firstChild);
        break;
      }
      case "beforeend": {
        this._append(fragment);
        break;
      }
      case "afterend": {
        this.parentNode._insert(fragment, this.nextSibling);
        break;
      }
    }
  }

  closest(selectors) {
    return selectorHelpers.closest(this, selectors);
  }

  matches(selectors) {
    return selectorHelpers.matches(this, selectors);
  }

  webkitMatchesSelector(selectors) {
    return this.matches(selectors);
  }

  // https://html.spec.whatwg.org/#reflecting-content-attributes-in-idl-attributes
  _reflectGetTheElement() {
    return this;
  }

  _reflectGetTheContentAttribute(reflectedContentAttributeName) {
    return this.getAttributeNS(null, reflectedContentAttributeName);
  }

  _reflectSetTheContentAttribute(reflectedContentAttributeName, value) {
    this.setAttributeNS(null, reflectedContentAttributeName, value);
  }

  _reflectDeleteTheContentAttribute(reflectedContentAttributeName) {
    this.removeAttributeNS(null, reflectedContentAttributeName);
  }
}

mixin(ElementImpl.prototype, NonDocumentTypeChildNode.prototype);
mixin(ElementImpl.prototype, ParentNodeImpl.prototype);
mixin(ElementImpl.prototype, ChildNodeImpl.prototype);
mixin(ElementImpl.prototype, SlotableMixinImpl.prototype);
mixin(ElementImpl.prototype, InnerHTMLImpl.prototype);

module.exports = {
  implementation: ElementImpl,
};
