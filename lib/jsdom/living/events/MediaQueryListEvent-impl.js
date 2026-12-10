"use strict";

const EventImpl = require("./Event-impl").implementation;

const MediaQueryListEventInit = require("../../../generated/idl/MediaQueryListEventInit");

class MediaQueryListEventImpl extends EventImpl {}
MediaQueryListEventImpl.defaultInit = MediaQueryListEventInit.convert(undefined, undefined);

module.exports = {
  implementation: MediaQueryListEventImpl,
};
