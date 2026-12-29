"use strict";

// https://fetch.spec.whatwg.org/#header-name
function isHeaderName(name) {
  // Checking a 25-character header name takes about 45% longer with `v` on Node.js 26.
  // eslint-disable-next-line require-unicode-regexp
  return /^[!#$%&'*+\-.^`|~\w]+$/.test(name);
}

// https://fetch.spec.whatwg.org/#header-value
function isHeaderValue(value) {
  return (
    value[0] !== "\t" &&
    value[0] !== " " &&
    value[value.length - 1] !== "\t" &&
    value[value.length - 1] !== " " &&
    !/[\0\r\n]/v.test(value)
  );
}

// https://fetch.spec.whatwg.org/#concept-header-value-normalize
function normalizeHeaderValue(potentialValue) {
  // With `v`, setting a 256-byte ASCII header takes about three times as long on Node.js 26.
  // eslint-disable-next-line require-unicode-regexp
  return potentialValue.replace(/^[\n\r\t ]+|[\n\r\t ]+$/g, "");
}

module.exports = {
  isHeaderName,
  isHeaderValue,
  normalizeHeaderValue,
};
