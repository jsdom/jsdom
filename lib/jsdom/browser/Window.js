"use strict";
const vm = require("node:vm");
const webIDLConversions = require("webidl-conversions");
const whatwgURL = require("whatwg-url");
const { notImplementedMethod } = require("./not-implemented.js");
const { installInterfaces } = require("../living/interfaces.js");
const { define } = require("../utils.js");
const Element = require("../../generated/idl/Element.js");
const EventTarget = require("../../generated/idl/EventTarget.js");
const EventHandlerNonNull = require("../../generated/idl/EventHandlerNonNull.js");
const IDLFunction = require("../../generated/idl/Function.js");
const OnBeforeUnloadEventHandlerNonNull = require("../../generated/idl/OnBeforeUnloadEventHandlerNonNull.js");
const OnErrorEventHandlerNonNull = require("../../generated/idl/OnErrorEventHandlerNonNull.js");
const windowProperties = require("../living/window-properties.js");
const DOMException = require("../../generated/idl/DOMException.js");
const webidl2js = require("../../generated/idl/webidl2js-api.js");
const WebSocketImpl = require("../living/websockets/WebSocket-impl.js").implementation;
const BarProp = require("../../generated/idl/BarProp.js");
const documents = require("../living/documents.js");
const External = require("../../generated/idl/External.js");
const Navigator = require("../../generated/idl/Navigator.js");
const Performance = require("../../generated/idl/Performance.js");
const Screen = require("../../generated/idl/Screen.js");
const MediaQueryList = require("../../generated/idl/MediaQueryList.js");
const { getViewport } = require("../living/css/resolve.js");
const windowEnvironment = require("../living/window/environment.js");
const Crypto = require("../../generated/idl/Crypto.js");
const Storage = require("../../generated/idl/Storage.js");
const Selection = require("../../generated/idl/Selection.js");
const reportException = require("../living/helpers/runtime-script-errors.js");
const isWindow = require("../living/helpers/is-window.js");
const { getCurrentEventHandlerValue } = require("../living/helpers/create-event-accessor.js");
const { fireAnEvent } = require("../living/helpers/events.js");
const { focusFixup } = require("../living/helpers/focusing.js");
const SessionHistory = require("../living/window/SessionHistory.js");
const { getComputedStyleDeclaration } = require("../living/css/helpers/computed-style.js");
const CustomElementRegistry = require("../../generated/idl/CustomElementRegistry.js");
const MessageEvent = require("../../generated/idl/MessageEvent.js");
const jsGlobals = require("../../generated/js-globals.json");

const { installGlobalEventHandlerHelpers } = require("../living/nodes/GlobalEventHandlers-impl.js");
const {
  globalEventHandlersEvents,
  windowEventHandlersEvents,
} = require("../../generated/event-sets.js");

const jsGlobalEntriesToInstall = Object.entries(jsGlobals).filter(([name]) => name in global);
const destroy = Symbol("destroy window");

exports.destroyWindow = (window) => window[destroy]();

exports.createWindow = (options) => {
  const makeVMContext =
    options.settings.runScripts === "outside-only" || options.settings.runScripts === "dangerously";

  // With `DONT_CONTEXTIFY`, the context is the global object and already has its own JS globals.
  const window = makeVMContext ? vm.createContext(vm.constants.DONT_CONTEXTIFY) : {};
  if (makeVMContext) {
    // Work around https://issues.chromium.org/issues/572400584 by reading both lazy properties
    // inside the VM. Affected versions of V8 initialize them in the realm of the first caller.
    // Fixed in https://github.com/v8/v8/commit/c37f5f4c3c198aff6c962f6f28e18050a71bc5fe
    vm.runInContext("void globalThis.Temporal; void Date.prototype.toTemporalInstant", window);
  } else {
    // Without contextifying the window, none of the globals will exist. So, let's at least alias them from the Node.js
    // context. See https://github.com/jsdom/jsdom/issues/2727 for more background and discussion.
    for (const [globalName, globalPropDesc] of jsGlobalEntriesToInstall) {
      const propDesc = { ...globalPropDesc, value: global[globalName] };
      Object.defineProperty(window, globalName, propDesc);
    }
  }

  // Create instances of all the web platform interfaces and install them on the window.
  installInterfaces(window, ["Window"]);

  // Now we have an EventTarget constructor so we can work on the prototype chain.

  // eslint-disable-next-line func-name-matching, func-style
  const WindowConstructor = function Window() {
    throw new TypeError("Illegal constructor");
  };
  Object.setPrototypeOf(WindowConstructor, window.EventTarget);

  Object.defineProperty(window, "Window", {
    configurable: true,
    writable: true,
    value: WindowConstructor,
  });

  const windowPropertiesObject = windowProperties.create(window.EventTarget.prototype, window);

  const windowPrototype = Object.create(windowPropertiesObject);
  Object.defineProperties(windowPrototype, {
    constructor: {
      value: WindowConstructor,
      writable: true,
      configurable: true,
    },
    [Symbol.toStringTag]: {
      value: "Window",
      configurable: true,
    },
  });

  WindowConstructor.prototype = windowPrototype;
  Object.setPrototypeOf(window, windowPrototype);
  if (makeVMContext) {
    Object.setPrototypeOf(window.EventTarget.prototype, window.Object.prototype);
  }

  // Now that the prototype chain is fully set up, call the superclass setup.
  EventTarget.setup(window, window);

  installOwnProperties(window, options);
  installEventHandlers(window);

  return window;
};

function installEventHandlers(window) {
  installGlobalEventHandlerHelpers(window);
  window._initGlobalEvents();

  // `Window` includes `GlobalEventHandlers` before `WindowEventHandlers`.
  installEventHandlerAccessors(window, globalEventHandlersEvents);
  installEventHandlerAccessors(window, windowEventHandlersEvents);
}

function installEventHandlerAccessors(window, events) {
  for (const event of events) {
    let Converter = EventHandlerNonNull;
    if (event === "error") {
      Converter = OnErrorEventHandlerNonNull;
    } else if (event === "beforeunload") {
      Converter = OnBeforeUnloadEventHandlerNonNull;
    }
    Object.defineProperty(window, `on${event}`, {
      configurable: true,
      enumerable: true,
      get() {
        return webidl2js.tryWrapperForImpl(getCurrentEventHandlerValue(window, event));
      },
      set(V) {
        if ((typeof V === "object" && V !== null) || typeof V === "function") {
          V = Converter.convert(window, V, {
            context: `Failed to set the 'on${event}' property on 'Window': The provided value`,
          });
        } else {
          V = null;
        }
        window._setEventHandlerFor(event, V);
      },
    });
  }
}

function installOwnProperties(window, { settings, documentOptions, commonForOrigin }) {
  const windowInitialized = performance.now();

  // ### PRIVATE DATA PROPERTIES

  // These jsdom settings are shared by every window created for this `JSDOM` instance.
  window._settings = settings;

  window._document = documents.createImpl(
    window,
    {
      ...documentOptions,
      cookieJar: settings.cookieJar,
      parseOptions: {
        ...documentOptions.parseOptions,
        scriptingEnabled: settings.runScripts === "dangerously",
      },
      readyState: "loading",
      defaultView: window,
    },
    { alwaysUseDocumentClass: true },
  );

  const documentOrigin = window._document._origin;
  window._origin = documentOrigin;

  // https://html.spec.whatwg.org/#session-history
  window._sessionHistory = new SessionHistory(
    {
      document: window._document,
      url: window._document._URL,
      stateObject: null,
    },
    window,
  );

  // Set up the window as if it's a top level window.
  // If it's not, then references will be corrected by frame/iframe code.
  window._parent = window._top = window;
  window._frameElement = null;

  // This implements window.frames.length, since window.frames returns a
  // self reference to the window object.  This value is incremented in the
  // HTMLFrameElement implementation.
  window._length = 0;

  // https://dom.spec.whatwg.org/#window-current-event
  window._currentEvent = undefined;

  // Some properties (such as localStorage and sessionStorage) share data
  // between windows in the same origin. This object is intended
  // to contain such data.
  if (commonForOrigin && commonForOrigin[documentOrigin]) {
    window._commonForOrigin = commonForOrigin;
  } else {
    window._commonForOrigin = {
      [documentOrigin]: {
        localStorageArea: new Map(),
        sessionStorageArea: new Map(),
        windowsInSameOrigin: [window],
      },
    };
  }

  window._currentOriginData = window._commonForOrigin[documentOrigin];

  // ### WEB STORAGE

  window._localStorage = Storage.create(window, [], {
    associatedWindow: window,
    storageArea: window._currentOriginData.localStorageArea,
    type: "localStorage",
    url: window._document.documentURI,
    storageQuota: window._settings.storageQuota,
  });
  window._sessionStorage = Storage.create(window, [], {
    associatedWindow: window,
    storageArea: window._currentOriginData.sessionStorageArea,
    type: "sessionStorage",
    url: window._document.documentURI,
    storageQuota: window._settings.storageQuota,
  });

  // ### SELECTION

  // https://w3c.github.io/selection-api/#dfn-selection
  window._selection = Selection.createImpl(window);

  // https://w3c.github.io/selection-api/#dom-window
  window.getSelection = function getSelection() {
    return window._selection;
  };

  // ### GETTERS

  const locationbar = BarProp.create(window);
  const menubar = BarProp.create(window);
  const personalbar = BarProp.create(window);
  const scrollbars = BarProp.create(window);
  const statusbar = BarProp.create(window);
  const toolbar = BarProp.create(window);
  const external = External.create(window);
  const navigator = Navigator.create(window);
  const performanceImpl = Performance.createImpl(window, [], {
    timeOrigin: performance.timeOrigin + windowInitialized,
  });
  const screen = Screen.create(window);
  const crypto = Crypto.create(window);
  window._customElementRegistry = CustomElementRegistry.create(window);

  let status = "";

  define(window, {
    name: "",
    get status() {
      return status;
    },
    set status(value) {
      status = webIDLConversions.DOMString(value);
    },
    get devicePixelRatio() {
      return windowEnvironment.devicePixelRatio;
    },
    get innerWidth() {
      return getViewport(window).width;
    },
    get innerHeight() {
      return getViewport(window).height;
    },
    get outerWidth() {
      return windowEnvironment.getScreenSize(window).width;
    },
    get outerHeight() {
      return windowEnvironment.getScreenSize(window).height;
    },
    get pageXOffset() {
      return 0;
    },
    get pageYOffset() {
      return 0;
    },
    get screenX() {
      return 0;
    },
    get screenLeft() {
      return 0;
    },
    get screenY() {
      return 0;
    },
    get screenTop() {
      return 0;
    },
    get scrollX() {
      return 0;
    },
    get scrollY() {
      return 0;
    },
    get length() {
      return window._length;
    },
    get window() {
      return window;
    },
    get frameElement() {
      return webidl2js.wrapperForImpl(window._frameElement);
    },
    get frames() {
      return window;
    },
    get self() {
      return window;
    },
    get parent() {
      return window._parent;
    },
    get top() {
      return window._top;
    },
    get document() {
      return webidl2js.wrapperForImpl(window._document);
    },
    get external() {
      return external;
    },
    get location() {
      return webidl2js.wrapperForImpl(window._document._location);
    },
    // [PutForwards=href]:
    set location(value) {
      Reflect.set(window.location, "href", value);
    },
    get history() {
      return webidl2js.wrapperForImpl(window._document._history);
    },
    get navigator() {
      return navigator;
    },
    get locationbar() {
      return locationbar;
    },
    get menubar() {
      return menubar;
    },
    get personalbar() {
      return personalbar;
    },
    get scrollbars() {
      return scrollbars;
    },
    get statusbar() {
      return statusbar;
    },
    get toolbar() {
      return toolbar;
    },
    get performance() {
      return webidl2js.wrapperForImpl(performanceImpl);
    },
    get screen() {
      return screen;
    },
    get crypto() {
      return crypto;
    },
    get origin() {
      return window._origin;
    },
    get localStorage() {
      if (window._document._origin === "null") {
        throw DOMException.create(window, [
          "localStorage is not available for opaque origins",
          "SecurityError",
        ]);
      }

      return window._localStorage;
    },
    get sessionStorage() {
      if (window._document._origin === "null") {
        throw DOMException.create(window, [
          "sessionStorage is not available for opaque origins",
          "SecurityError",
        ]);
      }

      return window._sessionStorage;
    },
    get customElements() {
      return window._customElementRegistry;
    },
    get event() {
      return window._currentEvent ? webidl2js.wrapperForImpl(window._currentEvent) : undefined;
    },
  });

  Object.defineProperties(window, {
    // [Replaceable]:
    self: makeReplaceablePropertyDescriptor("self", window),
    locationbar: makeReplaceablePropertyDescriptor("locationbar", window),
    menubar: makeReplaceablePropertyDescriptor("menubar", window),
    personalbar: makeReplaceablePropertyDescriptor("personalbar", window),
    scrollbars: makeReplaceablePropertyDescriptor("scrollbars", window),
    statusbar: makeReplaceablePropertyDescriptor("statusbar", window),
    toolbar: makeReplaceablePropertyDescriptor("toolbar", window),
    frames: makeReplaceablePropertyDescriptor("frames", window),
    parent: makeReplaceablePropertyDescriptor("parent", window),
    external: makeReplaceablePropertyDescriptor("external", window),
    length: makeReplaceablePropertyDescriptor("length", window),
    screen: makeReplaceablePropertyDescriptor("screen", window),
    origin: makeReplaceablePropertyDescriptor("origin", window),
    event: makeReplaceablePropertyDescriptor("event", window),
    innerWidth: makeReplaceablePropertyDescriptor("innerWidth", window),
    innerHeight: makeReplaceablePropertyDescriptor("innerHeight", window),
    scrollX: makeReplaceablePropertyDescriptor("scrollX", window),
    pageXOffset: makeReplaceablePropertyDescriptor("pageXOffset", window),
    scrollY: makeReplaceablePropertyDescriptor("scrollY", window),
    pageYOffset: makeReplaceablePropertyDescriptor("pageYOffset", window),
    screenX: makeReplaceablePropertyDescriptor("screenX", window),
    screenLeft: makeReplaceablePropertyDescriptor("screenLeft", window),
    screenY: makeReplaceablePropertyDescriptor("screenY", window),
    screenTop: makeReplaceablePropertyDescriptor("screenTop", window),
    outerWidth: makeReplaceablePropertyDescriptor("outerWidth", window),
    outerHeight: makeReplaceablePropertyDescriptor("outerHeight", window),
    devicePixelRatio: makeReplaceablePropertyDescriptor("devicePixelRatio", window),

    // [LegacyUnforgeable]:
    window: { configurable: false },
    document: { configurable: false },
    location: { configurable: false },
    top: { configurable: false },
  });

  // ### METHODS

  // https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#timers

  // In the spec the list of active timers is a set of IDs. We make it a map of IDs to Node.js timer objects, so that
  // we can call Node.js-side clearTimeout() when clearing, and thus allow process shutdown faster.
  const listOfActiveTimers = new Map();
  let latestTimerId = 0;

  window.setTimeout = function setTimeout(handler, timeout = 0, ...args) {
    if (typeof handler !== "function") {
      handler = webIDLConversions.DOMString(handler);
    }
    timeout = webIDLConversions.long(timeout);

    return timerInitializationSteps(handler, timeout, args, { repeat: false });
  };
  window.setInterval = function setInterval(handler, timeout = 0, ...args) {
    if (typeof handler !== "function") {
      handler = webIDLConversions.DOMString(handler);
    }
    timeout = webIDLConversions.long(timeout);

    return timerInitializationSteps(handler, timeout, args, { repeat: true });
  };

  window.clearTimeout = function clearTimeout(handle = 0) {
    handle = webIDLConversions.long(handle);

    const nodejsTimer = listOfActiveTimers.get(handle);
    if (nodejsTimer) {
      globalThis.clearTimeout(nodejsTimer);
      listOfActiveTimers.delete(handle);
    }
  };
  window.clearInterval = function clearInterval(handle = 0) {
    handle = webIDLConversions.long(handle);

    const nodejsTimer = listOfActiveTimers.get(handle);
    if (nodejsTimer) {
      // We use setTimeout() in timerInitializationSteps even for window.setInterval().
      globalThis.clearTimeout(nodejsTimer);
      listOfActiveTimers.delete(handle);
    }
  };

  function timerInitializationSteps(handler, timeout, args, { repeat, previousHandle }) {
    // Reject destroyed documents; this does not implement timer suspension while a document is not fully active.
    if (window._document._isDestroyed) {
      return 0;
    }

    // TODO: implement timer nesting level behavior.

    const handle = previousHandle !== undefined ? previousHandle : ++latestTimerId;

    function task() {
      if (!listOfActiveTimers.has(handle)) {
        return;
      }

      try {
        if (typeof handler === "function") {
          handler.apply(window, args);
        } else if (window._settings.runScripts === "dangerously") {
          vm.runInContext(handler, window, {
            filename: window.location.href,
            displayErrors: false,
          });
        }
      } catch (e) {
        reportException(window, e, window.location.href);
      }

      if (listOfActiveTimers.has(handle)) {
        if (repeat) {
          timerInitializationSteps(handler, timeout, args, {
            repeat: true,
            previousHandle: handle,
          });
        } else {
          listOfActiveTimers.delete(handle);
        }
      }
    }

    if (timeout < 0) {
      timeout = 0;
    }

    const nodejsTimer = setTimeout(task, timeout);
    listOfActiveTimers.set(handle, nodejsTimer);

    return handle;
  }

  // https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#microtask-queuing

  window.queueMicrotask = function queueMicrotask(callback) {
    callback = IDLFunction.convert(window, callback);

    globalThis.queueMicrotask(() => {
      try {
        callback();
      } catch (e) {
        reportException(window, e, window.location.href);
      }
    });
  };

  // https://html.spec.whatwg.org/multipage/webappapis.html#dom-reporterror

  window.reportError = function reportError(e) {
    const globalObject = this === undefined || this === null ? window : this;
    if (!isWindow(globalObject)) {
      throw new window.TypeError(
        "'reportError' called on an object that is not a valid instance of Window.",
      );
    }
    if (arguments.length === 0) {
      throw new window.TypeError(
        "'reportError' on 'Window': 1 argument required, but only 0 present.",
      );
    }

    const caller = {};
    Error.captureStackTrace(caller, reportError);
    reportException(globalObject, e, undefined, caller.stack);
  };

  // https://html.spec.whatwg.org/multipage/imagebitmap-and-animations.html#animation-frames

  let animationFrameCallbackId = 0;
  const mapOfAnimationFrameCallbacks = new Map();
  let focusFixupPending = false;

  window._requestFocusFixup = () => {
    if (window._document._isDestroyed) {
      return;
    }
    focusFixupPending = true;
    window._renderingScheduler.requestFrame(window._document);
  };

  if (window._settings.pretendToBeVisual) {
    window.requestAnimationFrame = function requestAnimationFrame(callback) {
      callback = IDLFunction.convert(window, callback);
      if (window._document._isDestroyed) {
        return 0;
      }

      const handle = ++animationFrameCallbackId;
      mapOfAnimationFrameCallbacks.set(handle, callback);

      window._renderingScheduler.requestFrame(window._document);

      return handle;
    };

    window.cancelAnimationFrame = function cancelAnimationFrame(handle) {
      handle = webIDLConversions["unsigned long"](handle);

      mapOfAnimationFrameCallbacks.delete(handle);
      if (mapOfAnimationFrameCallbacks.size === 0 && !focusFixupPending) {
        window._renderingScheduler.cancelFrame(window._document);
      }
    };
  }

  window._finishRenderingUpdate = (now) => {
    // https://html.spec.whatwg.org/multipage/webappapis.html#update-the-rendering passes the relative high
    // resolution time of the frame timestamp, coarsened the same way as performance.now().
    const timestamp = performanceImpl._relativeHighResolutionTime(performance.timeOrigin + now);
    // Converting to an array is important to get a sync snapshot and thus match spec semantics.
    const callbackHandles = [...mapOfAnimationFrameCallbacks.keys()];
    for (const handle of callbackHandles) {
      // This has() can be false if a callback calls cancelAnimationFrame().
      if (mapOfAnimationFrameCallbacks.has(handle)) {
        const callback = mapOfAnimationFrameCallbacks.get(handle);
        mapOfAnimationFrameCallbacks.delete(handle);
        try {
          callback(timestamp);
        } catch (e) {
          reportException(window, e, window.location.href);
        }
      }
    }
    if (focusFixupPending) {
      focusFixupPending = false;
      focusFixup(window._document);
    }
  };

  function stopAllTimers() {
    for (const nodejsTimer of listOfActiveTimers.values()) {
      globalThis.clearTimeout(nodejsTimer);
    }
    listOfActiveTimers.clear();

    mapOfAnimationFrameCallbacks.clear();
    focusFixupPending = false;
  }

  function Option(text, value, defaultSelected, selected) {
    if (text === undefined) {
      text = "";
    }
    text = webIDLConversions.DOMString(text);

    if (value !== undefined) {
      value = webIDLConversions.DOMString(value);
    }

    defaultSelected = webIDLConversions.boolean(defaultSelected);
    selected = webIDLConversions.boolean(selected);

    const option = window._document.createElement("option");

    if (text !== "") {
      option.text = text;
    }
    if (value !== undefined) {
      option.setAttributeNS(null, "value", value);
    }
    if (defaultSelected) {
      option.setAttributeNS(null, "selected", "");
    }
    option._selectedness = selected;

    return webidl2js.wrapperForImpl(option);
  }
  Object.defineProperty(Option, "prototype", {
    value: window.HTMLOptionElement.prototype,
    configurable: false,
    enumerable: false,
    writable: false,
  });
  Object.defineProperty(window, "Option", {
    value: Option,
    configurable: true,
    enumerable: false,
    writable: true,
  });

  function Image(...args) {
    const img = window._document.createElement("img");

    if (args.length > 0) {
      img.setAttributeNS(null, "width", String(args[0]));
    }
    if (args.length > 1) {
      img.setAttributeNS(null, "height", String(args[1]));
    }

    return webidl2js.wrapperForImpl(img);
  }
  Object.defineProperty(Image, "prototype", {
    value: window.HTMLImageElement.prototype,
    configurable: false,
    enumerable: false,
    writable: false,
  });
  Object.defineProperty(window, "Image", {
    value: Image,
    configurable: true,
    enumerable: false,
    writable: true,
  });

  function Audio(src) {
    const audio = window._document.createElement("audio");
    audio.setAttributeNS(null, "preload", "auto");

    if (src !== undefined) {
      audio.setAttributeNS(null, "src", String(src));
    }

    return webidl2js.wrapperForImpl(audio);
  }
  Object.defineProperty(Audio, "prototype", {
    value: window.HTMLAudioElement.prototype,
    configurable: false,
    enumerable: false,
    writable: false,
  });
  Object.defineProperty(window, "Audio", {
    value: Audio,
    configurable: true,
    enumerable: false,
    writable: true,
  });

  window.postMessage = function postMessage(message, targetOrigin) {
    if (arguments.length < 2) {
      throw new TypeError("'postMessage' requires 2 arguments: 'message' and 'targetOrigin'");
    }

    targetOrigin = webIDLConversions.DOMString(targetOrigin);

    if (targetOrigin === "/") {
      // TODO: targetOrigin === "/" requires getting incumbent settings object.
      // Maybe could be done with Error stack traces??
      return;
    } else if (targetOrigin !== "*") {
      const parsedURL = whatwgURL.parseURL(targetOrigin);
      if (parsedURL === null) {
        throw DOMException.create(window, [
          `Failed to execute 'postMessage' on 'Window': Invalid target origin '${targetOrigin}' in a call to 'postMessage'.`,
          "SyntaxError",
        ]);
      }
      targetOrigin = whatwgURL.serializeURLOrigin(parsedURL);

      if (targetOrigin !== window._document._origin) {
        // Not implemented.
        return;
      }
    }

    // TODO: event.source - requires reference to incumbent window
    // TODO: event.origin - requires reference to incumbent window
    // TODO: event.ports
    // TODO: event.data - requires structured cloning
    window._document._queueATask(() => {
      fireAnEvent("message", window, MessageEvent, { data: message });
    });
  };

  window.atob = function atob(str) {
    try {
      return globalThis.atob(str);
    } catch {
      // Convert Node.js DOMException to one from our global.
      throw DOMException.create(window, [
        "The string to be decoded contains invalid characters.",
        "InvalidCharacterError",
      ]);
    }
  };

  window.btoa = function btoa(str) {
    try {
      return globalThis.btoa(str);
    } catch {
      // Convert Node.js DOMException to one from our global.
      throw DOMException.create(window, [
        "The string to be encoded contains invalid characters.",
        "InvalidCharacterError",
      ]);
    }
  };

  window.stop = function stop() {
    const doc = window._document;
    for (const child of doc._childDocuments) {
      child._defaultView.stop();
    }
    doc._abort();
  };

  // https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-window-close
  window.close = function close() {
    const target = this === undefined || this === null ? window : this;
    if (!isWindow(target)) {
      throw new window.TypeError(
        "'close' called on an object that is not a valid instance of Window.",
      );
    }
    if (target._document._parentDocument === null) {
      target[destroy]();
    }
  };

  window[destroy] = () => {
    const doc = window._document;
    if (doc._isDestroyed) {
      return;
    }
    // Mark destruction before aborting descendants: interceptor abort listeners can reenter `window.close()`.
    doc._isDestroyed = true;
    doc._clearStyleSheetCache();

    if (doc._parentDocument !== null) {
      doc._parentDocument._removeChildDocument(doc);
      window._frameElement._contentDocument = null;
      window._frameElement = null;
      window._parent = null;
      window._top = null;
    }

    // Include child navigables in shadow trees, which are absent from our indexed Window properties.
    for (const child of doc._childDocuments) {
      child._defaultView[destroy]();
    }
    window._renderingScheduler.cancelFrame(doc);

    const { windowsInSameOrigin } = window._currentOriginData;
    const idx = windowsInSameOrigin.indexOf(window);
    if (idx !== -1) {
      windowsInSameOrigin.splice(idx, 1);
    }

    // Clear out all listeners. Any in-flight or upcoming events should not get delivered.
    webidl2js.implForWrapper(window)._removeAllEventListeners();

    doc._removeAllEventListeners();
    doc._activeMediaQueryListListeners?.clear();
    doc._abort();

    stopAllTimers();
    WebSocketImpl.cleanUpWindow(window);
  };

  window.getComputedStyle = function getComputedStyle(elt, pseudoElt = undefined) {
    const elementImpl = Element.convert(window, elt);

    if (pseudoElt !== undefined && pseudoElt !== null) {
      pseudoElt = webIDLConversions.DOMString(pseudoElt);
    }

    return webidl2js.wrapperForImpl(getComputedStyleDeclaration(elementImpl, pseudoElt));
  };

  window.getSelection = function getSelection() {
    return webidl2js.wrapperForImpl(window._document.getSelection());
  };

  // https://drafts.csswg.org/cssom-view-1/#dom-window-matchmedia
  window.matchMedia = function matchMedia(query) {
    const globalObject = this === undefined || this === null ? window : this;
    if (!isWindow(globalObject)) {
      throw new window.TypeError(
        "'matchMedia' called on an object that is not a valid instance of Window.",
      );
    }
    if (arguments.length === 0) {
      throw new window.TypeError(
        "'matchMedia' on 'Window': 1 argument required, but only 0 present.",
      );
    }
    query = webIDLConversions.DOMString(query, {
      context: "Failed to execute 'matchMedia' on 'Window': parameter 1",
      globals: window,
    });

    return MediaQueryList.create(globalObject, [], { query });
  };

  // The captureEvents() and releaseEvents() methods must do nothing
  window.captureEvents = function captureEvents() {};

  window.releaseEvents = function releaseEvents() {};

  // ### PUBLIC DATA PROPERTIES (TODO: should be getters)

  function wrapConsoleMethod(method) {
    return (...args) => {
      window._settings.virtualConsole.emit(method, ...args);
    };
  }

  window.console = {
    assert: wrapConsoleMethod("assert"),
    clear: wrapConsoleMethod("clear"),
    count: wrapConsoleMethod("count"),
    countReset: wrapConsoleMethod("countReset"),
    debug: wrapConsoleMethod("debug"),
    dir: wrapConsoleMethod("dir"),
    dirxml: wrapConsoleMethod("dirxml"),
    error: wrapConsoleMethod("error"),
    group: wrapConsoleMethod("group"),
    groupCollapsed: wrapConsoleMethod("groupCollapsed"),
    groupEnd: wrapConsoleMethod("groupEnd"),
    info: wrapConsoleMethod("info"),
    log: wrapConsoleMethod("log"),
    table: wrapConsoleMethod("table"),
    time: wrapConsoleMethod("time"),
    timeLog: wrapConsoleMethod("timeLog"),
    timeEnd: wrapConsoleMethod("timeEnd"),
    trace: wrapConsoleMethod("trace"),
    warn: wrapConsoleMethod("warn"),
  };

  function notImplementedMethodWrapper(name) {
    function method() {
      notImplementedMethod(window, "Window", name);
    }
    return Object.defineProperty(method, "name", { value: name });
  }

  define(window, {
    alert: notImplementedMethodWrapper("alert"),
    blur: notImplementedMethodWrapper("blur"),
    confirm: notImplementedMethodWrapper("confirm"),
    focus: notImplementedMethodWrapper("focus"),
    moveBy: notImplementedMethodWrapper("moveBy"),
    moveTo: notImplementedMethodWrapper("moveTo"),
    open: notImplementedMethodWrapper("open"),
    print: notImplementedMethodWrapper("print"),
    prompt: notImplementedMethodWrapper("prompt"),
    resizeBy: notImplementedMethodWrapper("resizeBy"),
    resizeTo: notImplementedMethodWrapper("resizeTo"),
    scroll: notImplementedMethodWrapper("scroll"),
    scrollBy: notImplementedMethodWrapper("scrollBy"),
    scrollTo: notImplementedMethodWrapper("scrollTo"),
  });
}

function makeReplaceablePropertyDescriptor(property, window) {
  const desc = {
    set(value) {
      Object.defineProperty(window, property, {
        configurable: true,
        enumerable: true,
        writable: true,
        value,
      });
    },
  };

  Object.defineProperty(desc.set, "name", { value: `set ${property}` });
  return desc;
}
