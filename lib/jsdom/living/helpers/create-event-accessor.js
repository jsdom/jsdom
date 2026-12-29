"use strict";

// Event handler attributes (e.g. onclick, onload) have three layers:
//
// 1. **Generated wrapper (type conversion)**: For webidl2js-generated classes, the IDL wrapper handles converting the
//    JS value to the appropriate callback type (EventHandlerNonNull, OnErrorEventHandlerNonNull, or
//    OnBeforeUnloadEventHandlerNonNull). Window is not webidl2js-generated, so Window.js manually defines these
//    property descriptors with the same conversion logic.
//
// 2. **Impl property (createEventAccessor)**: `createEventAccessor` defines `on<event>` property descriptors on impl
//    prototypes. These delegate to `_getEventHandlerFor`/`_setEventHandlerFor` on the impl, which in turn use
//    `_getEventHandlerTarget` to determine where the handler is actually stored. For body/frameset elements, the
//    "determine the target of an event handler" spec algorithm routes certain events to the Window.
//
// 3. **Handler storage and invocation**: Each active handler stores its value and its registered listener together.
//    Clearing the handler removes the listener. Replacing the value keeps the listener in place. The listener runs
//    the "event handler processing algorithm", including the expanded arguments for `onerror` on Window and the
//    special return value handling for `onbeforeunload`.
//
// Content attribute handlers (e.g. `<div onclick="...">`) flow through `_synchronizeEventHandlers`, which stores the raw
// body string. On first access, `getCurrentEventHandlerValue` compiles the string into a function, wrapping it in the
// appropriate scope chain (document, form owner, element) per the spec.

const webidl2js = require("../../../generated/idl/webidl2js-api.js");
const ErrorEvent = require("../../../generated/idl/ErrorEvent.js");
const BeforeUnloadEvent = require("../../../generated/idl/BeforeUnloadEvent.js");
const EventHandlerNonNull = require("../../../generated/idl/EventHandlerNonNull.js");
const OnBeforeUnloadEventHandlerNonNull = require("../../../generated/idl/OnBeforeUnloadEventHandlerNonNull.js");
const OnErrorEventHandlerNonNull = require("../../../generated/idl/OnErrorEventHandlerNonNull.js");
const reportException = require("./runtime-script-errors.js");

// https://html.spec.whatwg.org/multipage/webappapis.html#erase-all-event-listeners-and-handlers
exports.eraseAllEventListenersAndHandlers = (target) => {
  // Preserve lazy allocation, including nodes such as `Text` that have no event handler map.
  if (target._eventHandlers) {
    target._eventHandlers = Object.create(null);
  }
  // For `Window`, handlers live on the wrapper but listeners live on the implementation; nodes are already impls.
  webidl2js.tryImplForWrapper(target)._removeAllEventListeners();
};

function appendHandler(target, eventName) {
  function listener(event) {
    // https://html.spec.whatwg.org/#the-event-handler-processing-algorithm
    const callback = exports.getCurrentEventHandlerValue(target, eventName);
    if (callback === null) {
      return;
    }

    const specialError =
      ErrorEvent.isImpl(event) &&
      event.type === "error" &&
      event.currentTarget.constructor.name === "Window";

    let returnValue = null;
    // https://heycam.github.io/webidl/#es-invoking-callback-functions
    if (typeof callback === "function") {
      if (specialError) {
        returnValue = callback.call(
          event.currentTarget,
          event.message,
          event.filename,
          event.lineno,
          event.colno,
          event.error,
        );
      } else {
        returnValue = callback.call(event.currentTarget, event);
      }
    }

    if (event.type === "beforeunload" && BeforeUnloadEvent.isImpl(event)) {
      if (returnValue !== null) {
        event._canceledFlag = true;
        if (event.returnValue === "") {
          event.returnValue = returnValue;
        }
      }
    } else if (specialError) {
      if (returnValue === true) {
        event._canceledFlag = true;
      }
    } else if (returnValue === false) {
      event._canceledFlag = true;
    }
  }

  // Internal listeners need the same stable identity as Web IDL callback wrappers.
  listener.objectReference = listener;
  webidl2js.tryImplForWrapper(target).addEventListener(eventName, listener);
  return listener;
}

function setEventHandler(target, event, value) {
  const handler = target._eventHandlers?.[event];
  if (value === null) {
    if (handler) {
      webidl2js.tryImplForWrapper(target).removeEventListener(event, handler.listener);
      delete target._eventHandlers[event];
    }
  } else if (handler) {
    handler.value = value;
  } else {
    target._eventHandlers ??= Object.create(null);
    target._eventHandlers[event] = { value, listener: appendHandler(target, event) };
  }
}
exports.setEventHandler = setEventHandler;

// "Simple" in this case means "no content attributes involved"
exports.setupForSimpleEventAccessors = (prototype, events) => {
  prototype._getEventHandlerFor = function _getEventHandlerFor(event) {
    return this._eventHandlers ? this._eventHandlers[event] : undefined;
  };

  prototype._setEventHandlerFor = function _setEventHandlerFor(event, handler) {
    setEventHandler(this, event, handler);
  };

  for (const event of events) {
    exports.createEventAccessor(prototype, event);
  }
};

// https://html.spec.whatwg.org/multipage/webappapis.html#getting-the-current-value-of-the-event-handler
exports.getCurrentEventHandlerValue = (target, event) => {
  const handler = target._getEventHandlerFor(event);
  if (!handler || handler.value === null) {
    return null;
  }

  const { value } = handler;
  if (value.body !== undefined) {
    let element, document, fn;
    if (target.constructor.name === "Window") {
      element = null;
      document = target._document;
    } else {
      element = target;
      document = element.ownerDocument;
    }
    const { body } = value;

    const formOwner = element !== null && element.form ? element.form : null;
    const window = target.constructor.name === "Window" ? target : document.defaultView;

    try {
      // eslint-disable-next-line no-new-func
      Function(body); // properly error out on syntax errors
      // Note: this won't execute body; that would require `Function(body)()`.
    } catch (e) {
      if (window) {
        reportException(window, e);
      }
      // A compilation error clears the value but preserves the listener's registration order.
      handler.value = null;
      return null;
    }

    // Note: the with (window) { } is not necessary in Node, but is necessary in a browserified environment.

    const createFunction = document.defaultView.Function;
    if (event === "error" && element === null) {
      const sourceURL = document ? `\n//# sourceURL=${document.URL}` : "";

      fn = createFunction(`\
with (arguments[0]) { return function onerror(event, source, lineno, colno, error) {
${body}
}; }${sourceURL}`)(window);

      fn = OnErrorEventHandlerNonNull.convert(window, fn);
    } else {
      const calls = [];
      if (element !== null) {
        calls.push(webidl2js.wrapperForImpl(document));
      }

      if (formOwner !== null) {
        calls.push(webidl2js.wrapperForImpl(formOwner));
      }

      if (element !== null) {
        calls.push(webidl2js.wrapperForImpl(element));
      }

      let wrapperBody = `\
with (arguments[0]) { return function on${event}(event) {
${body}
}; }`;

      // eslint-disable-next-line no-unused-vars
      for (const call of calls) {
        wrapperBody = `\
with (arguments[0]) { return function () {
${wrapperBody}
}; }`;
      }

      if (document) {
        wrapperBody += `\n//# sourceURL=${document.URL}`;
      }

      fn = createFunction(wrapperBody)(window);
      for (const call of calls) {
        fn = fn(call);
      }

      if (event === "beforeunload") {
        fn = OnBeforeUnloadEventHandlerNonNull.convert(window, fn);
      } else {
        fn = EventHandlerNonNull.convert(window, fn);
      }
    }

    handler.value = fn;
  }

  return handler.value;
};

// https://html.spec.whatwg.org/multipage/webappapis.html#event-handler-idl-attributes
// TODO: Consider replacing this with `[ReflectEvent]`
exports.createEventAccessor = (obj, event) => {
  Object.defineProperty(obj, `on${event}`, {
    configurable: true,
    enumerable: true,
    get() {
      return exports.getCurrentEventHandlerValue(this, event);
    },
    set(val) {
      this._setEventHandlerFor(event, val);
    },
  });
};
