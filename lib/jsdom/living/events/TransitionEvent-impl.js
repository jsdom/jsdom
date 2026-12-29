"use strict";
const EventImpl = require("./Event-impl.js").implementation;
const TransitionEventInit = require("../../../generated/idl/TransitionEventInit.js");

class TransitionEventImpl extends EventImpl {}
TransitionEventImpl.defaultInit = TransitionEventInit.convert(undefined, undefined);

module.exports = {
  implementation: TransitionEventImpl,
};
