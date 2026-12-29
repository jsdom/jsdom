"use strict";

const Event = require("../../../generated/idl/Event.js");
const { tryImplForWrapper } = require("../../../generated/idl/webidl2js-api.js");

function createAnEvent(e, globalObject, eventInterface = Event, attributes = {}) {
  return eventInterface.createImpl(globalObject, [e, attributes], {
    isTrusted: attributes.isTrusted !== false,
  });
}

function fireAnEvent(e, target, eventInterface, attributes, legacyTargetOverrideFlag) {
  // Callers can pass a `Window` wrapper. Its `EventTarget` implementation holds `_globalObject`.
  const targetImpl = tryImplForWrapper(target);
  const event = createAnEvent(e, targetImpl._globalObject, eventInterface, attributes);
  return targetImpl._dispatch(event, legacyTargetOverrideFlag);
}

module.exports = {
  createAnEvent,
  fireAnEvent,
};
