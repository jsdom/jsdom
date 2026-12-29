"use strict";

const { createEventAccessor } = require("../helpers/create-event-accessor.js");
const { windowEventHandlersEvents } = require("../../../generated/event-sets.js");

class WindowEventHandlersImpl {}

for (const event of windowEventHandlersEvents) {
  createEventAccessor(WindowEventHandlersImpl.prototype, event);
}

module.exports = {
  implementation: WindowEventHandlersImpl,
};
