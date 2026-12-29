"use strict";
const EventImpl = require("./Event-impl.js").implementation;
const DeviceOrientationEventInit = require("../../../generated/idl/DeviceOrientationEventInit.js");

class DeviceOrientationEventImpl extends EventImpl {}
DeviceOrientationEventImpl.defaultInit = DeviceOrientationEventInit.convert(undefined, undefined);

module.exports = {
  implementation: DeviceOrientationEventImpl,
};
