"use strict";
const interfaceWrappers = require("./interface-wrappers.js");

exports.createImpl = (globalObject, options, { alwaysUseDocumentClass = false } = {}) => {
  if (options.parsingMode === "xml" && !alwaysUseDocumentClass) {
    return interfaceWrappers.XMLDocument.createImpl(globalObject, [], { options });
  }
  return interfaceWrappers.Document.createImpl(globalObject, [], { options });
};
