"use strict";

const { ELEMENT_NODE, ATTRIBUTE_NODE, PROCESSING_INSTRUCTION_NODE } = require("../../node-type.js");
const { XML_NS } = require("../../helpers/namespaces.js");
const { asciiLowercase } = require("../../helpers/strings.js");
const { documentOrder, parent, stringValue } = require("./tree.js");
const { asNodeSet, asString, asNumber, asBoolean } = require("./values.js");

// With `v`, both `id()` and `normalize-space()` take about twice as long on 256 ASCII
// characters without whitespace in Node.js 26.
// eslint-disable-next-line require-unicode-regexp
const xmlWhitespaceRunRe = /[ \t\r\n]+/g;

function id({ tree, node }, [value]) {
  const elements = [];
  const strings = Array.isArray(value)
    ? value.map((item) => stringValue(tree, item))
    : [asString(tree, value)];
  for (const string of strings) {
    for (const token of string.split(xmlWhitespaceRunRe)) {
      if (token !== "") {
        const element = tree.getElementById(node, token);
        if (element !== null) {
          elements.push(element);
        }
      }
    }
  }
  return documentOrder(tree, elements);
}

function nodeName({ tree, node }, [nodes], kind) {
  if (nodes !== undefined) {
    node = asNodeSet(nodes)[0];
    if (node === undefined) {
      return "";
    }
  }

  const type = tree.nodeType(node);
  if (type === PROCESSING_INSTRUCTION_NODE) {
    return kind === "namespace-uri" ? "" : tree.target(node);
  }
  if (type !== ELEMENT_NODE && type !== ATTRIBUTE_NODE) {
    return "";
  }
  if (kind === "namespace-uri") {
    return tree.namespaceURI(node) ?? "";
  }
  const prefix = tree.prefix(node);
  const localName = tree.localName(node);
  return kind === "name" && prefix !== null ? `${prefix}:${localName}` : localName;
}

function lang({ tree, node }, [language]) {
  const requested = asciiLowercase(asString(tree, language));
  for (let current = node; current; current = parent(tree, current)) {
    if (tree.nodeType(current) === ELEMENT_NODE) {
      for (const attr of tree.attributes(current)) {
        if (tree.namespaceURI(attr) === XML_NS && tree.localName(attr) === "lang") {
          const actual = asciiLowercase(tree.nodeValue(attr));
          return actual === requested || actual.startsWith(`${requested}-`);
        }
      }
    }
  }
  return false;
}

function substring({ tree }, [value, start, length]) {
  const string = asString(tree, value);
  const first = Math.round(asNumber(tree, start));
  const end = length === undefined ? Infinity : first + Math.round(asNumber(tree, length));
  if (Number.isNaN(first) || Number.isNaN(end)) {
    return "";
  }
  return string.slice(Math.max(0, first - 1), Math.max(0, end - 1));
}

function translate({ tree }, [value, from, to]) {
  const string = asString(tree, value);
  const source = asString(tree, from);
  const replacement = asString(tree, to);
  let result = "";
  for (let i = 0; i < string.length; ++i) {
    const index = source.indexOf(string[i]);
    result += index === -1 ? string[i] : replacement.charAt(index);
  }
  return result;
}

function stringArgument({ tree, node }, [value]) {
  return value === undefined ? stringValue(tree, node) : asString(tree, value);
}

// https://www.w3.org/TR/xpath-10/#corelib
// Pin down the arity at compile time, even for calls in predicates that never run.
function define(min, max, evaluate) {
  return { min, max, evaluate };
}

exports.functions = {
  last: define(0, 0, (context) => context.size),
  position: define(0, 0, (context) => context.position),
  count: define(1, 1, (context, [value]) => asNodeSet(value).length),
  id: define(1, 1, id),
  "local-name": define(0, 1, (context, args) => nodeName(context, args, "local-name")),
  "namespace-uri": define(0, 1, (context, args) => nodeName(context, args, "namespace-uri")),
  name: define(0, 1, (context, args) => nodeName(context, args, "name")),

  string: define(0, 1, stringArgument),
  concat: define(2, Infinity, ({ tree }, args) =>
    args.map((value) => asString(tree, value)).join(""),
  ),
  "starts-with": define(2, 2, ({ tree }, [value, prefix]) =>
    asString(tree, value).startsWith(asString(tree, prefix)),
  ),
  contains: define(2, 2, ({ tree }, [value, search]) =>
    asString(tree, value).includes(asString(tree, search)),
  ),
  "substring-before": define(2, 2, ({ tree }, [value, search]) => {
    const string = asString(tree, value);
    const index = string.indexOf(asString(tree, search));
    return index === -1 ? "" : string.slice(0, index);
  }),
  "substring-after": define(2, 2, ({ tree }, [value, search]) => {
    const string = asString(tree, value);
    const separator = asString(tree, search);
    const index = string.indexOf(separator);
    return index === -1 ? "" : string.slice(index + separator.length);
  }),
  substring: define(2, 3, substring),
  "string-length": define(0, 1, (context, args) => stringArgument(context, args).length),
  "normalize-space": define(0, 1, (context, args) =>
    stringArgument(context, args).replace(xmlWhitespaceRunRe, " ").replace(/^ | $/gv, ""),
  ),
  translate: define(3, 3, translate),

  boolean: define(1, 1, (context, [value]) => asBoolean(value)),
  not: define(1, 1, (context, [value]) => !asBoolean(value)),
  true: define(0, 0, () => true),
  false: define(0, 0, () => false),
  lang: define(1, 1, lang),

  number: define(0, 1, ({ tree, node }, [value]) =>
    asNumber(tree, value === undefined ? stringValue(tree, node) : value),
  ),
  sum: define(1, 1, ({ tree }, [nodes]) =>
    asNodeSet(nodes).reduce((total, node) => total + asNumber(tree, stringValue(tree, node)), 0),
  ),
  floor: define(1, 1, ({ tree }, [value]) => Math.floor(asNumber(tree, value))),
  ceiling: define(1, 1, ({ tree }, [value]) => Math.ceil(asNumber(tree, value))),
  round: define(1, 1, ({ tree }, [value]) => Math.round(asNumber(tree, value))),
};
