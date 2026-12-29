"use strict";

const EventImpl = require("./Event-impl.js").implementation;

const EventInit = require("../../../generated/idl/EventInit.js");

class BeforeUnloadEventImpl extends EventImpl {}
BeforeUnloadEventImpl.defaultInit = EventInit.convert(undefined, undefined);

module.exports = {
  implementation: BeforeUnloadEventImpl,
};
