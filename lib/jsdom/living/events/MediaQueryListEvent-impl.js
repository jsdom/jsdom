"use strict";

const EventImpl = require("./Event-impl.js").implementation;

const MediaQueryListEventInit = require("../../../generated/idl/MediaQueryListEventInit.js");

class MediaQueryListEventImpl extends EventImpl {}
MediaQueryListEventImpl.defaultInit = MediaQueryListEventInit.convert(undefined, undefined);

module.exports = {
  implementation: MediaQueryListEventImpl,
};
