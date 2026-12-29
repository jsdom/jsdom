"use strict";

const DOMException = require("../../../generated/idl/DOMException.js");

const ANY_TYPE = 0;
const NUMBER_TYPE = 1;
const STRING_TYPE = 2;
const BOOLEAN_TYPE = 3;
const UNORDERED_NODE_ITERATOR_TYPE = 4;
const ORDERED_NODE_ITERATOR_TYPE = 5;
const UNORDERED_NODE_SNAPSHOT_TYPE = 6;
const ORDERED_NODE_SNAPSHOT_TYPE = 7;
const ANY_UNORDERED_NODE_TYPE = 8;
const FIRST_ORDERED_NODE_TYPE = 9;

const naturalTypes = {
  number: NUMBER_TYPE,
  string: STRING_TYPE,
  boolean: BOOLEAN_TYPE,
  object: UNORDERED_NODE_ITERATOR_TYPE,
};

exports.implementation = class XPathResultImpl {
  #globalObject;
  #value;
  #index;
  #document;
  #version;

  constructor(globalObject, args, { type, value, document }) {
    this.#globalObject = globalObject;
    if (type > FIRST_ORDERED_NODE_TYPE) {
      throw DOMException.create(globalObject, [
        "Unsupported XPath result type.",
        "NotSupportedError",
      ]);
    }
    if (type === ANY_TYPE) {
      type = naturalTypes[typeof value];
    }
    if (type >= UNORDERED_NODE_ITERATOR_TYPE && !Array.isArray(value)) {
      throw new globalObject.TypeError("The XPath expression did not evaluate to a node set.");
    }

    this.resultType = type;
    if (type === ANY_UNORDERED_NODE_TYPE || type === FIRST_ORDERED_NODE_TYPE) {
      this.#value = value[0] ?? null;
    } else {
      this.#value = value;
    }
    if (type === UNORDERED_NODE_ITERATOR_TYPE || type === ORDERED_NODE_ITERATOR_TYPE) {
      this.#index = 0;
      this.#document = document;
      this.#version = document._xpathVersion;
    }
  }

  #checkType(first, second) {
    if (this.resultType !== first && this.resultType !== second) {
      throw new this.#globalObject.TypeError(
        "The requested operation is incompatible with the XPath result type.",
      );
    }
  }

  get numberValue() {
    this.#checkType(NUMBER_TYPE);
    return this.#value;
  }

  get stringValue() {
    this.#checkType(STRING_TYPE);
    return this.#value;
  }

  get booleanValue() {
    this.#checkType(BOOLEAN_TYPE);
    return this.#value;
  }

  get singleNodeValue() {
    this.#checkType(ANY_UNORDERED_NODE_TYPE, FIRST_ORDERED_NODE_TYPE);
    return this.#value;
  }

  get invalidIteratorState() {
    return this.#document !== undefined && this.#version !== this.#document._xpathVersion;
  }

  get snapshotLength() {
    this.#checkType(UNORDERED_NODE_SNAPSHOT_TYPE, ORDERED_NODE_SNAPSHOT_TYPE);
    return this.#value.length;
  }

  iterateNext() {
    this.#checkType(UNORDERED_NODE_ITERATOR_TYPE, ORDERED_NODE_ITERATOR_TYPE);
    if (this.invalidIteratorState) {
      throw DOMException.create(this.#globalObject, [
        "The document has been mutated.",
        "InvalidStateError",
      ]);
    }
    return this.#value[this.#index++] ?? null;
  }

  snapshotItem(index) {
    this.#checkType(UNORDERED_NODE_SNAPSHOT_TYPE, ORDERED_NODE_SNAPSHOT_TYPE);
    return this.#value[index] ?? null;
  }
};
