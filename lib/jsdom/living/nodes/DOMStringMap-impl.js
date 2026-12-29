"use strict";

const webidl2js = require("../../../generated/idl/webidl2js-api.js");
const { setAttributeValue, removeAttributeByName } = require("../attributes.js");
const validateAttributeLocalName = require("../helpers/validate-names.js").attributeLocalName;
const DOMException = require("../../../generated/idl/DOMException.js");

const dataAttrRe = /^data-([^A-Z]*)$/v;

function attrCamelCase(name) {
  return name.replace(/-([a-z])/gv, (match, alpha) => alpha.toUpperCase());
}

function attrSnakeCase(name) {
  return name.replace(/[A-Z]/gv, (match) => `-${match.toLowerCase()}`);
}

exports.implementation = class DOMStringMapImpl {
  constructor(globalObject, args, privateData) {
    this._globalObject = globalObject;
    this._element = privateData.element;
  }
  get [webidl2js.supportedPropertyNames]() {
    const result = new Set();
    const { attributes } = this._element;
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes.item(i);
      const matches = dataAttrRe.exec(attr.localName);
      if (matches) {
        result.add(attrCamelCase(matches[1]));
      }
    }
    return result;
  }
  [webidl2js.namedGet](name) {
    const { attributes } = this._element;
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes.item(i);
      const matches = dataAttrRe.exec(attr.localName);
      if (matches && attrCamelCase(matches[1]) === name) {
        return attr.value;
      }
    }
    return undefined;
  }
  // https://html.spec.whatwg.org/multipage/dom.html#dom-domstringmap-setitem
  [webidl2js.namedSetNew](name, value) {
    if (/-[a-z]/v.test(name)) {
      throw DOMException.create(this._globalObject, [
        `'${name}' is not a valid property name`,
        "SyntaxError",
      ]);
    }
    name = `data-${attrSnakeCase(name)}`;
    validateAttributeLocalName(this._globalObject, name);
    setAttributeValue(this._element, name, value);
  }
  [webidl2js.namedSetExisting](name, value) {
    this[webidl2js.namedSetNew](name, value);
  }
  [webidl2js.namedDelete](name) {
    name = `data-${attrSnakeCase(name)}`;
    removeAttributeByName(this._element, name);
  }
};
