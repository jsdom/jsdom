"use strict";

const EventImpl = require("./Event-impl.js").implementation;

const ErrorEventInit = require("../../../generated/idl/ErrorEventInit.js");

class ErrorEventImpl extends EventImpl {}
ErrorEventImpl.defaultInit = ErrorEventInit.convert(undefined, undefined);

module.exports = {
  implementation: ErrorEventImpl,
};
