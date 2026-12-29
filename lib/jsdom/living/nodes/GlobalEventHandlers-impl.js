"use strict";

const { setEventHandler, createEventAccessor } = require("../helpers/create-event-accessor.js");
const {
  globalEventHandlersEvents,
  windowEventHandlersEvents,
} = require("../../../generated/event-sets.js");
const { mixin } = require("../../utils.js");

// These events are specified on GlobalEventHandlers but, per the HTML spec, are reflected on the Window from the body
// element. They are not derivable from the IDL alone.
const windowReflectingBodyElementEvents = new Set([
  "blur",
  "error",
  "focus",
  "load",
  "resize",
  "scroll",
]);

class GlobalEventHandlerHelpers {
  _initGlobalEvents() {
    this._eventHandlers = null;
  }

  _getEventHandlerTarget(event) {
    // https://html.spec.whatwg.org/multipage/webappapis.html#determining-the-target-of-an-event-handler

    // Step 1
    if (this._localName !== "body" && this._localName !== "frameset") {
      return this;
    }

    // Step 2
    if (!windowEventHandlersEvents.has(event) && !windowReflectingBodyElementEvents.has(event)) {
      return this;
    }

    // Step 3 + 4
    const window = this._ownerDocument._defaultView;
    return window || null;
  }

  _getEventHandlerFor(event) {
    const target = this._getEventHandlerTarget(event);
    if (!target) {
      return null;
    }

    if (target._eventHandlers === null) {
      return null;
    }

    return target._eventHandlers[event];
  }

  _setEventHandlerFor(event, handler) {
    const target = this._getEventHandlerTarget(event);
    if (target) {
      setEventHandler(target, event, handler);
    }
  }
}

function installGlobalEventHandlerHelpers(target) {
  mixin(target, GlobalEventHandlerHelpers.prototype);
}

class GlobalEventHandlersImpl {
  // https://html.spec.whatwg.org/multipage/webappapis.html#synchronize-event-handlers
  _synchronizeEventHandlers(name, value) {
    // Only translate attribute changes into properties when runScripts: "dangerously" is set.
    // Documents without a browsing context (i.e. without a _defaultView) never run scripts.
    const window = this._ownerDocument._defaultView;
    if (!window || window._settings.runScripts !== "dangerously") {
      return;
    }

    const handler = value === null ? null : { body: value };
    this._setEventHandlerFor(name.substring(2), handler);
  }
}

installGlobalEventHandlerHelpers(GlobalEventHandlersImpl.prototype);

for (const event of globalEventHandlersEvents) {
  createEventAccessor(GlobalEventHandlersImpl.prototype, event);
}

module.exports = {
  implementation: GlobalEventHandlersImpl,
  installGlobalEventHandlerHelpers,
};
