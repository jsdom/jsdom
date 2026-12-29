"use strict";

const { CookieJar } = require("tough-cookie");

const NodeImpl = require("./Node-impl.js").implementation;
const webidl2js = require("../../../generated/idl/webidl2js-api.js");
const NODE_TYPE = require("../node-type.js");
const { mixin } = require("../../utils.js");
const {
  firstChildWithLocalName,
  firstChildWithLocalNames,
  firstDescendantWithLocalName,
} = require("../helpers/traversal.js");
const whatwgURL = require("whatwg-url");
const eventAccessors = require("../helpers/create-event-accessor.js");
const { asciiLowercase, stripAndCollapseASCIIWhitespace } = require("../helpers/strings.js");
const { childTextContent } = require("../helpers/text.js");
const { selectTargetElement } = require("../helpers/target-element.js");
const { HTML_NS, SVG_NS } = require("../helpers/namespaces.js");
const DOMException = require("../../../generated/idl/DOMException.js");
const { HTMLDocumentParser, XMLDocumentParser } = require("../../browser/parser/index.js");
const { matchesAboutBlank } = require("../window/navigation.js");
const History = require("../../../generated/idl/History.js");
const Location = require("../../../generated/idl/Location.js");
const HTMLCollection = require("../../../generated/idl/HTMLCollection.js");
const NodeList = require("../../../generated/idl/NodeList.js");
const {
  attributeLocalName: validateAttributeLocalName,
  elementLocalName: validateElementLocalName,
  validateAndExtract,
  xmlName: validateXMLName,
} = require("../helpers/validate-names.js");
const { fireAnEvent } = require("../helpers/events.js");
const { hasFocusSteps } = require("../helpers/focusing.js");
const { fireAPageTransitionEvent } = require("../helpers/page-transition-event.js");
const { enqueueCECallbackReaction } = require("../helpers/custom-elements.js");
const { createElement, internalCreateElementNSSteps } = require("../helpers/create-element.js");
const { getViewport } = require("../css/resolve.js");
const { getPageColorScheme } = require("../css/utils/color-scheme.js");
const { getDocumentStyleState } = require("../css/utils/style.js");
const IterableWeakList = require("../helpers/iterable-weak-list.js");
const IterableWeakSet = require("../helpers/iterable-weak-set.js");
const WeakValueMap = require("../helpers/weak-value-map.js");

const DocumentOrShadowRootImpl = require("./DocumentOrShadowRoot-impl.js").implementation;
const GlobalEventHandlersImpl = require("./GlobalEventHandlers-impl.js").implementation;
const NonElementParentNodeImpl = require("./NonElementParentNode-impl.js").implementation;
const ParentNodeImpl = require("./ParentNode-impl.js").implementation;
const XPathEvaluatorBaseImpl = require("../xpath/XPathEvaluatorBase-impl.js").implementation;

const { clone } = require("../node.js");
const generatedAttr = require("../../../generated/idl/Attr.js");
const Comment = require("../../../generated/idl/Comment.js");
const ProcessingInstruction = require("../../../generated/idl/ProcessingInstruction.js");
const CDATASection = require("../../../generated/idl/CDATASection.js");
const Text = require("../../../generated/idl/Text.js");
const DocumentFragment = require("../../../generated/idl/DocumentFragment.js");
const DOMImplementation = require("../../../generated/idl/DOMImplementation.js");
const TreeWalker = require("../../../generated/idl/TreeWalker.js");
const NodeIterator = require("../../../generated/idl/NodeIterator.js");
const ShadowRoot = require("../../../generated/idl/ShadowRoot.js");
const Range = require("../../../generated/idl/Range.js");

const BeforeUnloadEvent = require("../../../generated/idl/BeforeUnloadEvent.js");
const CompositionEvent = require("../../../generated/idl/CompositionEvent.js");
const CustomEvent = require("../../../generated/idl/CustomEvent.js");
const DeviceMotionEvent = require("../../../generated/idl/DeviceMotionEvent.js");
const DeviceOrientationEvent = require("../../../generated/idl/DeviceOrientationEvent.js");
const Event = require("../../../generated/idl/Event.js");
const FocusEvent = require("../../../generated/idl/FocusEvent.js");
const HashChangeEvent = require("../../../generated/idl/HashChangeEvent.js");
const KeyboardEvent = require("../../../generated/idl/KeyboardEvent.js");
const MessageEvent = require("../../../generated/idl/MessageEvent.js");
const MouseEvent = require("../../../generated/idl/MouseEvent.js");
const StorageEvent = require("../../../generated/idl/StorageEvent.js");
const TouchEvent = require("../../../generated/idl/TouchEvent.js");
const UIEvent = require("../../../generated/idl/UIEvent.js");

const ByIdCache = require("../helpers/by-id-cache.js");
const {
  NAMED_PROPERTY_LOCAL_NAMES,
  isNamedPropertyElement,
} = require("../helpers/document-named-properties.js");

function abortController(controller) {
  controller.abort();

  // Node's default abort reason can retain a window through its unformatted stack.
  // Work around https://github.com/nodejs/node/issues/66192 while preserving the original reason.
  try {
    controller.signal.reason.stack; // eslint-disable-line no-unused-expressions
  } catch {
    // A custom stack formatter must not interfere with cancellation.
  }
}

function sameViewportSize(a, b) {
  return a.width === b.width && a.height === b.height;
}

function hasNonemptyAttribute(element, name) {
  const value = element.getAttributeNS(null, name);
  return value !== null && value !== "";
}

function canContributeIdToNamedProperties(element, hasName) {
  return element._localName === "object" || (element._localName === "img" && hasName);
}

function attributeAffectsNamedProperties(element, name, value, oldValue) {
  if (element._namespaceURI !== HTML_NS || !element._isInDocumentTree || value === oldValue) {
    return false;
  }

  const hasChangedValue =
    (value !== null && value !== "") || (oldValue !== null && oldValue !== "");
  if (!hasChangedValue) {
    return false;
  }

  if (name === "name") {
    return NAMED_PROPERTY_LOCAL_NAMES.has(element._localName);
  }

  if (name !== "id") {
    return false;
  }

  const hasName = hasNonemptyAttribute(element, "name");
  return canContributeIdToNamedProperties(element, hasName);
}

function pad(number) {
  if (number < 10) {
    return "0" + number;
  }
  return number;
}

function toLastModifiedString(date) {
  return (
    pad(date.getMonth() + 1) +
    "/" +
    pad(date.getDate()) +
    "/" +
    date.getFullYear() +
    " " +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes()) +
    ":" +
    pad(date.getSeconds())
  );
}

const eventInterfaceTable = {
  beforeunloadevent: BeforeUnloadEvent,
  compositionevent: CompositionEvent,
  customevent: CustomEvent,
  devicemotionevent: DeviceMotionEvent,
  deviceorientationevent: DeviceOrientationEvent,
  event: Event,
  events: Event,
  focusevent: FocusEvent,
  hashchangeevent: HashChangeEvent,
  htmlevents: Event,
  keyboardevent: KeyboardEvent,
  messageevent: MessageEvent,
  mouseevent: MouseEvent,
  mouseevents: MouseEvent,
  storageevent: StorageEvent,
  svgevents: Event,
  touchevent: TouchEvent,
  uievent: UIEvent,
  uievents: UIEvent,
};

class DocumentImpl extends NodeImpl {
  #fetchController = new AbortController();
  #loadEventDelayers = new Set();
  #scriptBlockingStyleSheets = new Map();
  #parsingSession = null;
  #activeParserWasAborted = false;
  #aboutBaseURL;
  #baseURLOverride;
  #currentDocumentReadiness;
  #iframeLoadInProgress = false;
  #muteIframeLoad = false;
  #lastFocusedElement = null;
  #childDocuments = new Set();
  #inclusiveDescendantDocuments = null;
  #mediaQueryLists;
  #observesColorScheme = false;
  #reportedMediaEnvironment = null;
  #lastViewport;
  #namedPropertyCollections;
  #namedPropertyElementsCache = null;

  constructor(
    globalObject,
    args,
    {
      options: {
        parsingMode = "xml",
        encoding = "UTF-8",
        contentType = parsingMode === "xml" ? "application/xml" : "text/html",
        defaultView = null,
        cookieJar = new CookieJar(null, { looseMode: true }),
        parseOptions,
        scriptingDisabled = false,
        url: urlOption = "about:blank",
        aboutBaseURL = null,
        baseURLOverride = null,
        parentOrigin,
        referrer = "",
        lastModified = new Date(),
        readyState = "complete",
      } = {},
      ...privateData
    },
  ) {
    super(globalObject, args, privateData);

    this._initGlobalEvents();

    this._ownerDocument = this;
    // XPath iterators track tree, attribute and character data mutations throughout
    // this document, including detached nodes. Cache invalidations alone don't count.
    this._xpathVersion = 0;
    this.nodeType = NODE_TYPE.DOCUMENT_NODE;
    this._parsingMode = parsingMode;

    this._implementation = DOMImplementation.createImpl(this._globalObject, [], {
      ownerDocument: this,
    });

    this._defaultView = defaultView;
    this._byIdCache = new ByIdCache(this);
    this._isInDocumentTree = true;
    this._isConnected = true;
    this._currentScript = null;
    this._targetElement = null;
    this._pageShowingFlag = false;
    this._cookieJar = cookieJar;
    this._parseOptions = { ...parseOptions };
    this._scriptingDisabled = scriptingDisabled;

    if (this._scriptingDisabled) {
      this._parseOptions.scriptingEnabled = false;
    }

    this.contentType = contentType;
    this._encoding = encoding;

    const parsed = whatwgURL.parseURL(urlOption);
    if (parsed === null) {
      throw new TypeError(`Could not parse "${urlOption}" as a URL`);
    }

    this._URL = parsed;
    this.#aboutBaseURL = aboutBaseURL;
    this.#baseURLOverride = baseURLOverride;
    this._origin =
      parentOrigin && matchesAboutBlank(parsed)
        ? parentOrigin
        : whatwgURL.serializeURLOrigin(this._URL);

    this._location = Location.createImpl(this._globalObject, [], { relevantDocument: this });
    this._history = History.createImpl(this._globalObject, [], {
      window: this._defaultView,
      document: this,
      actAsIfLocationReloadCalled: () => this._location.reload(),
    });

    this._workingNodeIterators = new IterableWeakSet();

    this._referrer = referrer;
    this._lastModified = toLastModifiedString(lastModified);
    // Set when destruction begins, before reentrant cleanup. This is not `window.closed` or the inverse of
    // "fully active": an inactive document need not be destroyed.
    // https://html.spec.whatwg.org/multipage/document-lifecycle.html#destroy-a-document
    this._isDestroyed = false;
    this._parentDocument = null;
    this._scriptsToExecuteAfterParsing = [];
    this._scriptsToExecuteInOrder = [];
    this._ignoreDestructiveWritesCounter = 0;
    this.#currentDocumentReadiness = readyState;

    // Each Document in a browsing context can also have a latest entry. This is the entry for that Document
    // to which the browsing context's session history was most recently traversed. When a Document is created,
    // it initially has no latest entry.
    this._latestEntry = null;

    // https://html.spec.whatwg.org/multipage/dynamic-markup-insertion.html#throw-on-dynamic-markup-insertion-counter
    this._throwOnDynamicMarkupInsertionCounter = 0;

    this._styleCache = null;
    this._styleSheetCache = null;
    // Track stylesheet scopes without keeping detached shadow trees alive.
    this._styleSheetScopes = new IterableWeakSet([this]);

    // Cache of document base URL
    this._baseURLCache = null;
    this._baseURLSerializedCache = null;
  }

  _updateTargetElement() {
    this._targetElement = selectTargetElement(this);
    this._invalidateSelectorState();
  }

  get _childDocuments() {
    return this.#childDocuments.values();
  }

  _addChildDocument(child) {
    this.#childDocuments.add(child);
    child._parentDocument = this;
    this.#invalidateInclusiveDescendantDocuments();
  }

  _removeChildDocument(child) {
    this.#childDocuments.delete(child);
    child._parentDocument = null;
    this.#invalidateInclusiveDescendantDocuments();
  }

  #invalidateInclusiveDescendantDocuments() {
    for (let doc = this; doc !== null; doc = doc._parentDocument) {
      doc.#inclusiveDescendantDocuments = null;
    }
  }

  // https://html.spec.whatwg.org/multipage/document-sequences.html#related-navigable-collections
  _getInclusiveDescendantDocuments() {
    return (this.#inclusiveDescendantDocuments ??= Object.freeze([
      ...this.#walkInclusiveDescendantDocuments(),
    ]));
  }

  *#walkInclusiveDescendantDocuments() {
    yield this;
    if (this.#childDocuments.size > 0) {
      for (const node of this._shadowIncludingDescendants()) {
        if (this.#childDocuments.has(node._contentDocument)) {
          yield* node._contentDocument.#walkInclusiveDescendantDocuments();
        }
      }
    }
  }

  // https://drafts.csswg.org/cssom-view/#document-run-the-resize-steps
  _runResizeSteps() {
    if (this._parentDocument === null || this._isDestroyed) {
      return;
    }
    const viewport = getViewport(this._defaultView);
    const previous = this.#lastViewport;
    this.#lastViewport = viewport;
    if (previous && !sameViewportSize(previous, viewport)) {
      fireAnEvent("resize", this._defaultView);
    }
  }

  _registerMediaQueryList(list, observesColorScheme) {
    (this.#mediaQueryLists ??= new IterableWeakList()).append(list);
    // A list created between rendering opportunities can have a different initial matches state.
    this.#reportedMediaEnvironment = null;
    if (observesColorScheme) {
      this.#observesColorScheme = true;
      getDocumentStyleState(this, true);
    }
  }

  // https://drafts.csswg.org/cssom-view/#evaluate-media-queries-and-report-changes
  _evaluateMediaQueriesAndReportChanges() {
    if (!this.#mediaQueryLists || this._isDestroyed) {
      return;
    }
    if (this.#mediaQueryLists.isEmpty) {
      this.#mediaQueryLists = undefined;
      this.#observesColorScheme = false;
      return;
    }
    const style = getDocumentStyleState(this, this.#observesColorScheme);
    const scheme = this.#observesColorScheme
      ? getPageColorScheme(this._defaultView).preferred
      : null;
    const viewport = getViewport(this._defaultView);
    const previous = this.#reportedMediaEnvironment;
    if (previous && previous.scheme === scheme && sameViewportSize(previous.viewport, viewport)) {
      return;
    }
    for (const list of [...this.#mediaQueryLists]) {
      list._reportChanges();
      if (this._isDestroyed) {
        return;
      }
    }
    // A handler can change the environment between two lists in the same pass.
    this.#reportedMediaEnvironment =
      getDocumentStyleState(this) === style ? { scheme, viewport } : null;
  }

  _clearStyleCache() {
    if (
      this._styleCache !== null &&
      !this._isDestroyed &&
      (this._styleCache.observedByMediaQueries || this.#childDocuments.size > 0)
    ) {
      this._defaultView._renderingScheduler.requestStyleUpdate();
    }
    this._styleCache = null;
    // Focusability can change through selectors and CSSOM writes as well as DOM attributes.
    if (this.#lastFocusedElement !== null && this.#lastFocusedElement !== this) {
      this._defaultView._requestFocusFixup();
    }
  }

  _clearStyleSheetCache() {
    this._styleSheetCache = null;
    this._clearStyleCache();
  }

  get _lastFocusedElement() {
    return this.#lastFocusedElement;
  }

  set _lastFocusedElement(element) {
    if (this.#lastFocusedElement !== element) {
      this.#lastFocusedElement = element;
      this._invalidateSelectorState();
    }
  }

  _clearBaseURLCache() {
    this._baseURLCache = null;
    this._baseURLSerializedCache = null;
  }

  // https://html.spec.whatwg.org/multipage/urls-and-fetching.html#document-base-url
  baseURL() {
    if (this._baseURLCache) {
      return this._baseURLCache;
    }

    const firstBase = this._descendants().find(
      (node) =>
        node._localName === "base" &&
        node._namespaceURI === HTML_NS &&
        node.hasAttributeNS(null, "href"),
    );

    this._baseURLCache =
      firstBase === undefined
        ? (this.#baseURLOverride ?? this._fallbackBaseURL())
        : this._frozenBaseURL(firstBase, this._fallbackBaseURL());
    return this._baseURLCache;
  }

  baseURLSerialized() {
    if (this._baseURLSerializedCache) {
      return this._baseURLSerializedCache;
    }

    const result = whatwgURL.serializeURL(this.baseURL());
    this._baseURLSerializedCache = result;
    return result;
  }

  // https://html.spec.whatwg.org/#encoding-parsing-a-url
  encodingParseAURL(url) {
    return whatwgURL.parseURL(url, { baseURL: this.baseURL(), encoding: this._encoding });
  }

  // https://html.spec.whatwg.org/#frozen-base-url
  _frozenBaseURL(baseElement, fallbackBaseURL) {
    // The spec is eager (setting the frozen base URL when things change); we are lazy (getting it when we need to).
    //
    // There is a slight difference, which is when history.pushState() is involved. The frozen base URL does not get
    // updated in response to history.pushState() per spec, but since we're lazy, it will get updated.
    //
    // The test in to-port-to-wpts/history.js checks for the current jsdom behavior (which is incorrect).
    // We could make it pass by not invalidating the base URL cache, actually. But that would just make the fallback
    // base URL case use the stale base URL.
    //
    // TODO: implement, with tests for all code paths, the spec's behavior.

    const baseHrefAttribute = baseElement.getAttributeNS(null, "href");
    const urlRecord = whatwgURL.parseURL(baseHrefAttribute, { baseURL: fallbackBaseURL });

    // data: and javascript: URLs are never usable as a base URL, so the fallback base URL is used
    // instead. Note this does not fall through to any later base element: the document base URL is
    // the first base element with an href, whether or not that element's URL turns out to be usable.
    //
    // We don't implement the "Is base allowed for Document?" CSP check.
    if (urlRecord === null || urlRecord.scheme === "data" || urlRecord.scheme === "javascript") {
      return fallbackBaseURL;
    }

    return urlRecord;
  }

  // https://html.spec.whatwg.org/#fallback-base-url
  _fallbackBaseURL() {
    if (this.#aboutBaseURL !== null && matchesAboutBlank(this._URL)) {
      return this.#aboutBaseURL;
    }

    return this._URL;
  }

  _getTheParent(event) {
    if (event.type === "load" || !this._defaultView) {
      return null;
    }

    return webidl2js.implForWrapper(this._defaultView);
  }

  get compatMode() {
    return this._parsingMode === "xml" || this.doctype ? "CSS1Compat" : "BackCompat";
  }
  get charset() {
    return this._encoding;
  }
  get characterSet() {
    return this._encoding;
  }
  get inputEncoding() {
    return this._encoding;
  }
  get doctype() {
    for (const childNode of this._children()) {
      if (childNode.nodeType === NODE_TYPE.DOCUMENT_TYPE_NODE) {
        return childNode;
      }
    }
    return null;
  }
  get URL() {
    return whatwgURL.serializeURL(this._URL);
  }
  get documentURI() {
    return whatwgURL.serializeURL(this._URL);
  }
  get location() {
    return this._defaultView ? this._location : null;
  }

  // https://dom.spec.whatwg.org/#dom-document-documentelement
  get documentElement() {
    return this.firstElementChild;
  }

  get implementation() {
    return this._implementation;
  }
  set implementation(implementation) {
    this._implementation = implementation;
  }

  get defaultView() {
    return this._defaultView;
  }

  get currentScript() {
    return this._currentScript;
  }

  get readyState() {
    return this.#currentDocumentReadiness;
  }

  set readyState(state) {
    if (state === this.#currentDocumentReadiness) {
      return;
    }
    this.#currentDocumentReadiness = state;
    fireAnEvent("readystatechange", this);
  }

  hasFocus() {
    return hasFocusSteps(this);
  }

  _clearNamedPropertyCache() {
    this.#namedPropertyElementsCache = null;
  }

  write(...args) {
    let text = "";
    for (let i = 0; i < args.length; ++i) {
      text += args[i];
    }

    if (this._parsingMode === "xml") {
      throw DOMException.create(this._globalObject, [
        "Cannot use document.write on XML documents",
        "InvalidStateError",
      ]);
    }

    if (this._throwOnDynamicMarkupInsertionCounter > 0) {
      throw DOMException.create(this._globalObject, [
        "Cannot use document.write while a custom element upgrades",
        "InvalidStateError",
      ]);
    }

    if (this.#activeParserWasAborted) {
      return;
    }
    if (!this.#parsingSession?.parser.hasInsertionPoint) {
      if (this._ignoreDestructiveWritesCounter > 0) {
        return;
      }
      this.open();
    }
    this.#parsingSession.parser.write(text);
  }

  writeln(...args) {
    this.write(...args, "\n");
  }

  // This is implemented separately for Document (which has a _byIdCache) and DocumentFragment (which does not).
  getElementById(id) {
    return this._byIdCache.get(id);
  }

  get referrer() {
    return this._referrer || "";
  }
  get lastModified() {
    return this._lastModified;
  }
  get images() {
    return this.getElementsByTagName("IMG");
  }
  get embeds() {
    return this.getElementsByTagName("EMBED");
  }
  get plugins() {
    return this.embeds;
  }
  get links() {
    return HTMLCollection.createImpl(this._globalObject, [], {
      element: this,
      query: () =>
        this._descendantsToArray((node) => {
          return (
            (node._localName === "a" || node._localName === "area") &&
            node.hasAttributeNS(null, "href") &&
            node._namespaceURI === HTML_NS
          );
        }),
    });
  }
  get forms() {
    return this.getElementsByTagName("FORM");
  }
  get scripts() {
    return this.getElementsByTagName("SCRIPT");
  }
  get anchors() {
    return HTMLCollection.createImpl(this._globalObject, [], {
      element: this,
      query: () =>
        this._descendantsToArray((node) => {
          return (
            node._localName === "a" &&
            node.hasAttributeNS(null, "name") &&
            node._namespaceURI === HTML_NS
          );
        }),
    });
  }

  // The applets attribute must return an
  // HTMLCollection rooted at the Document node,
  // whose filter matches nothing.
  // (It exists for historical reasons.)
  get applets() {
    return HTMLCollection.createImpl(this._globalObject, [], {
      element: this,
      query: () => [],
    });
  }

  // https://html.spec.whatwg.org/multipage/dynamic-markup-insertion.html#document-open-steps
  open() {
    if (this._parsingMode === "xml" || this._throwOnDynamicMarkupInsertionCounter > 0) {
      throw DOMException.create(this._globalObject, [
        "Cannot open the input stream",
        "InvalidStateError",
      ]);
    }
    if (
      this.#activeParserWasAborted ||
      (this.#parsingSession !== null && this.#parsingSession.parser.scriptNestingLevel > 0)
    ) {
      return this;
    }

    for (const node of this._shadowIncludingInclusiveDescendants()) {
      eventAccessors.eraseAllEventListenersAndHandlers(node);
    }
    if (this._globalObject._document === this) {
      eventAccessors.eraseAllEventListenersAndHandlers(this._globalObject);
    }

    if (this.#iframeLoadInProgress) {
      this.#muteIframeLoad = true;
    }
    this._startParsingSession({ scriptCreated: true });
    let child = this.firstChild;
    while (child) {
      this.removeChild(child);
      child = this.firstChild;
    }
    this._invalidateCaches();
    this.readyState = "loading";
    return this;
  }

  // https://html.spec.whatwg.org/multipage/dynamic-markup-insertion.html#dom-document-close
  close() {
    if (this._parsingMode === "xml" || this._throwOnDynamicMarkupInsertionCounter > 0) {
      throw DOMException.create(this._globalObject, [
        "Cannot close the input stream",
        "InvalidStateError",
      ]);
    }
    if (this.#parsingSession !== null && this.#parsingSession.scriptCreated) {
      this.#parsingSession.parser.end();
    }
  }

  // Active documents own a parsing session through EOF and end-of-parsing processing.
  _startParsingSession({ scriptCreated = false, onError } = {}) {
    if (this.#parsingSession !== null) {
      this.#parsingSession.abort();
    }
    this.#activeParserWasAborted = false;
    this._scriptsToExecuteAfterParsing = [];
    const controller = new AbortController();
    const stopDelayingParentLoad =
      this._parentDocument === null ? () => {} : this._parentDocument._delayLoadEvent();
    let finished = false;
    const parsingSession = {
      scriptCreated,
      parse: (markup) => {
        if (controller.signal.aborted) {
          return;
        }
        parsingSession.parser.end(markup);
      },
      finish: () => {
        if (!finished) {
          // Guard against `readystatechange` listeners reentering `close()`.
          finished = true;
          this.#finishParsing(controller.signal).finally(() => {
            if (this.#parsingSession === parsingSession) {
              this.#parsingSession = null;
            }
            stopDelayingParentLoad();
          });
        }
      },
      abort: () => {
        if (controller.signal.aborted) {
          return;
        }
        abortController(controller);
        this.#parsingSession = null;
        // https://html.spec.whatwg.org/multipage/parsing.html#abort-a-parser
        this.readyState = "interactive";
        this.readyState = "complete";
        stopDelayingParentLoad();
      },
    };
    const options = {
      signal: controller.signal,
      onEnd: parsingSession.finish,
      onError: (error) => {
        if (onError !== undefined) {
          onError(error);
        } else if (this._parsingMode === "html") {
          parsingSession.abort();
          throw error;
        } else {
          const jsdomError = new Error("Could not parse XML", { cause: error });
          jsdomError.type = "xml-parsing";
          this._globalObject._settings.virtualConsole.emit("jsdomError", jsdomError);
        }
      },
      scriptCreated,
    };
    parsingSession.parser =
      this._parsingMode === "html"
        ? new HTMLDocumentParser(this, options)
        : new XMLDocumentParser(this, options);
    this.#parsingSession = parsingSession;
    return parsingSession;
  }

  // https://html.spec.whatwg.org/multipage/iframe-embed-object.html#iframe-load-event-steps
  _runIframeLoadEventSteps() {
    if (this._isDestroyed || this.#muteIframeLoad) {
      return;
    }
    this.#iframeLoadInProgress = true;
    fireAnEvent("load", this._defaultView._frameElement);
    this.#iframeLoadInProgress = false;
  }

  // https://html.spec.whatwg.org/multipage/parsing.html#the-end
  async #finishParsing(signal) {
    if (signal.aborted || this._isDestroyed) {
      return;
    }
    if (this._defaultView !== null && !this.#parsingSession.scriptCreated) {
      this._updateTargetElement();
    }
    this.readyState = "interactive";
    const scripts = this._scriptsToExecuteAfterParsing;
    while (!signal.aborted && scripts.length > 0) {
      const { ready, execute } = scripts[0];
      await ready;
      await this.#waitForStyleSheets(signal);
      if (signal.aborted) {
        return;
      }
      await execute();
      scripts.shift();
    }
    await this._queueATask(
      () => {
        fireAnEvent("DOMContentLoaded", this, undefined, { bubbles: true });
      },
      { signal },
    );
    // Script execution keeps its load delay until its execution steps, including element events, complete.
    while (!signal.aborted && this.#loadEventDelayers.size > 0) {
      await Promise.all(this.#loadEventDelayers);
    }
    await this._queueATask(
      () => {
        // The operation is complete before invoking author code, which can open a new input stream.
        this.#parsingSession = null;
        this.readyState = "complete";
        if (this._defaultView === null || this._isDestroyed) {
          return;
        }
        fireAnEvent("load", this._defaultView, undefined, {}, true);
        if (this._isDestroyed) {
          return;
        }
        if (!this._pageShowingFlag) {
          this._pageShowingFlag = true;
          fireAPageTransitionEvent("pageshow", this._defaultView, false);
        }
      },
      { signal },
    );
    // https://html.spec.whatwg.org/multipage/document-lifecycle.html#completely-finish-loading
    if (this._parentDocument !== null) {
      await this._parentDocument._queueATask(() => this._runIframeLoadEventSteps(), { signal });
    }
  }

  // Callers must release the delay after processing the resource and dispatching its element-specific events.
  // https://html.spec.whatwg.org/multipage/parsing.html#the-end
  _delayLoadEvent() {
    const { promise, resolve } = Promise.withResolvers();
    this.#loadEventDelayers.add(promise);
    return () => {
      this.#loadEventDelayers.delete(promise);
      resolve();
    };
  }

  // https://html.spec.whatwg.org/multipage/semantics.html#has-a-style-sheet-that-is-blocking-scripts
  get _hasStyleSheetBlockingScripts() {
    return (
      this.#scriptBlockingStyleSheets.size > 0 ||
      (this._parentDocument !== null && this._parentDocument.#scriptBlockingStyleSheets.size > 0)
    );
  }

  // Callers must release the registration when the contributing style sheet finishes processing.
  // https://html.spec.whatwg.org/multipage/semantics.html#script-blocking-style-sheet-set
  _addScriptBlockingStyleSheet(element) {
    const { promise, resolve } = Promise.withResolvers();
    this.#scriptBlockingStyleSheets.set(element, promise);
    return () => {
      // Finishing an earlier fetch must not remove a replacement sheet for the same element.
      if (this.#scriptBlockingStyleSheets.get(element) === promise) {
        this.#scriptBlockingStyleSheets.delete(element);
      }
      resolve();
    };
  }

  async #waitForStyleSheets(signal) {
    if (signal.aborted || !this._hasStyleSheetBlockingScripts) {
      return;
    }
    const aborted = Promise.withResolvers();
    signal.addEventListener("abort", aborted.resolve, { once: true });
    try {
      while (!signal.aborted && this._hasStyleSheetBlockingScripts) {
        const sheets = [...this.#scriptBlockingStyleSheets.values()];
        if (this._parentDocument !== null) {
          sheets.push(...this._parentDocument.#scriptBlockingStyleSheets.values());
        }
        await Promise.race([Promise.all(sheets), aborted.promise]);
      }
    } finally {
      signal.removeEventListener("abort", aborted.resolve);
    }
  }

  // https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-incdata
  _runParsingBlockingScript({ ready, execute }, signal) {
    if (signal.aborted) {
      return undefined;
    }
    if (ready === null && !this._hasStyleSheetBlockingScripts) {
      return execute();
    }
    return Promise.resolve(ready)
      .then(() => this.#waitForStyleSheets(signal))
      .then(() => {
        if (!signal.aborted) {
          return execute();
        }
        return undefined;
      });
  }

  get _fetchSignal() {
    return this.#fetchController.signal;
  }

  // Queue document-associated work, discarding it on destruction. Callers can also pass an operation's signal;
  // stopping fetches must not discard unrelated tasks. The promise settles even when the task is discarded, so
  // callers can release resources in `finally`. This does not model task sources or waiting for a document to
  // become fully active.
  // https://html.spec.whatwg.org/multipage/webappapis.html#queue-a-task
  _queueATask(steps, { signal } = {}) {
    return new Promise((resolve, reject) => {
      setImmediate(() => {
        if (this._isDestroyed || signal?.aborted) {
          resolve();
          return;
        }
        try {
          resolve(steps());
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  // https://html.spec.whatwg.org/multipage/document-lifecycle.html#abort-a-document
  // Keep the aborted signal attached to already-queued resource work; subsequent requests use a fresh signal.
  _abort() {
    const controller = this.#fetchController;
    const parsingSession = this.#parsingSession;
    if (
      parsingSession !== null &&
      this.readyState === "loading" &&
      !parsingSession.parser.stopped
    ) {
      this.#activeParserWasAborted = true;
    }
    if (!this._isDestroyed) {
      this.#fetchController = new AbortController();
    }
    abortController(controller);
    parsingSession?.abort();
  }

  /**
   * Named property name to the elements contributing it, in tree order. Tree insertions, removals and attribute changes
   * discard this cache only when they can change the map.
   *
   * https://html.spec.whatwg.org/multipage/dom.html#dom-document-nameditem-filter
   */
  get #namedPropertyElements() {
    if (this.#namedPropertyElementsCache === null) {
      const map = new Map();

      function add(name, element) {
        const elements = map.get(name);
        if (elements === undefined) {
          map.set(name, [element]);
        } else if (elements[elements.length - 1] !== element) {
          // Guards against an element whose id and name are equal contributing twice.
          elements.push(element);
        }
      }

      for (const element of this._descendantsToArray(isNamedPropertyElement)) {
        const name = element.getAttributeNS(null, "name");
        const hasName = name !== null && name !== "";
        const id = element.getAttributeNS(null, "id");

        // An object element contributes its id; an img element only alongside a non-empty name.
        // The id is added first: the standard orders values from id attributes before values from
        // name attributes when the same element contributes both.
        if (id !== null && id !== "" && canContributeIdToNamedProperties(element, hasName)) {
          add(id, element);
        }

        if (hasName) {
          add(name, element);
        }
      }

      this.#namedPropertyElementsCache = map;
    }

    return this.#namedPropertyElementsCache;
  }

  _namedPropertyElementAttributeModified(element, name, value, oldValue) {
    if (
      this.#namedPropertyElementsCache !== null &&
      attributeAffectsNamedProperties(element, name, value, oldValue)
    ) {
      this.#namedPropertyElementsCache = null;
    }
  }

  get [webidl2js.supportedPropertyNames]() {
    return this.#namedPropertyElements.keys();
  }

  [webidl2js.supportsPropertyName](name) {
    return this.#namedPropertyElements.has(name);
  }

  // https://html.spec.whatwg.org/multipage/dom.html#dom-document-nameditem
  [webidl2js.namedGet](name) {
    const elements = this.#namedPropertyElements.get(name);

    if (elements === undefined) {
      return undefined;
    }

    if (elements.length === 1) {
      const [element] = elements;

      // A lone iframe answers with its content window rather than the element.
      if (element._localName === "iframe") {
        const { contentWindow } = element;
        if (contentWindow !== null) {
          return contentWindow;
        }
      }

      return element;
    }

    // Collections are per name and outlive the cache above, since the standard hands out the same
    // collection each time. The query reads the current map, so the collection stays live.
    this.#namedPropertyCollections ??= new WeakValueMap();
    let collection = this.#namedPropertyCollections.get(name);
    if (collection === undefined) {
      collection = HTMLCollection.createImpl(this._globalObject, [], {
        element: this,
        query: () => this.#namedPropertyElements.get(name) ?? [],
      });
      this.#namedPropertyCollections.set(name, collection);
    }

    return collection;
  }

  getElementsByName(elementName) {
    return NodeList.createImpl(this._globalObject, [], {
      element: this,
      query: () =>
        this._descendantsToArray((node) => {
          return node.getAttributeNS && node.getAttributeNS(null, "name") === elementName;
        }),
    });
  }

  get title() {
    const { documentElement } = this;
    let value = "";

    if (documentElement && documentElement._localName === "svg") {
      const svgTitleElement = firstChildWithLocalName(documentElement, "title", SVG_NS);

      if (svgTitleElement) {
        value = childTextContent(svgTitleElement);
      }
    } else {
      const titleElement = firstDescendantWithLocalName(this, "title");

      if (titleElement) {
        value = childTextContent(titleElement);
      }
    }

    value = stripAndCollapseASCIIWhitespace(value);

    return value;
  }

  set title(value) {
    const { documentElement } = this;
    let element;

    if (documentElement && documentElement._localName === "svg") {
      element = firstChildWithLocalName(documentElement, "title", SVG_NS);

      if (!element) {
        element = this.createElementNS(SVG_NS, "title");

        this._insert(element, documentElement.firstChild);
      }

      element.textContent = value;
    } else if (documentElement && documentElement._namespaceURI === HTML_NS) {
      const titleElement = firstDescendantWithLocalName(this, "title");
      const headElement = this.head;

      if (titleElement === null && headElement === null) {
        return;
      }

      if (titleElement !== null) {
        element = titleElement;
      } else {
        element = this.createElement("title");
        headElement._append(element);
      }

      element.textContent = value;
    }
  }

  get dir() {
    return this.documentElement ? this.documentElement.dir : "";
  }
  set dir(value) {
    if (this.documentElement) {
      this.documentElement.dir = value;
    }
  }

  get head() {
    return this.documentElement ? firstChildWithLocalName(this.documentElement, "head") : null;
  }

  get body() {
    const { documentElement } = this;
    if (
      !documentElement ||
      documentElement._localName !== "html" ||
      documentElement._namespaceURI !== HTML_NS
    ) {
      return null;
    }

    return firstChildWithLocalNames(this.documentElement, new Set(["body", "frameset"]));
  }

  set body(value) {
    if (
      value === null ||
      value._namespaceURI !== HTML_NS ||
      (value._localName !== "body" && value._localName !== "frameset")
    ) {
      throw DOMException.create(this._globalObject, [
        "Cannot set the body to null or a non-body/frameset element",
        "HierarchyRequestError",
      ]);
    }

    const bodyElement = this.body;
    if (value === bodyElement) {
      return;
    }

    if (bodyElement !== null) {
      bodyElement.parentNode._replace(value, bodyElement);
      return;
    }

    const { documentElement } = this;
    if (documentElement === null) {
      throw DOMException.create(this._globalObject, [
        "Cannot set the body when there is no document element",
        "HierarchyRequestError",
      ]);
    }

    documentElement._append(value);
  }

  createEvent(type) {
    const typeLower = type.toLowerCase();
    const eventWrapper = eventInterfaceTable[typeLower] || null;

    if (!eventWrapper) {
      throw DOMException.create(this._globalObject, [
        'The provided event type ("' + type + '") is invalid',
        "NotSupportedError",
      ]);
    }

    const impl = eventWrapper.createImpl(this._globalObject, [""]);
    impl._initializedFlag = false;
    return impl;
  }

  createRange() {
    return Range.createImpl(this._globalObject, [], {
      start: { node: this, offset: 0 },
      end: { node: this, offset: 0 },
    });
  }

  createProcessingInstruction(target, data) {
    validateXMLName(this._globalObject, target);

    if (data.includes("?>")) {
      throw DOMException.create(this._globalObject, [
        'Processing instruction data cannot contain the string "?>"',
        "InvalidCharacterError",
      ]);
    }

    return this._createProcessingInstruction(target, data);
  }

  // Cloning existing processing instructions bypasses `createProcessingInstruction()`'s validation.
  _createProcessingInstruction(target, data) {
    return ProcessingInstruction.createImpl(this._globalObject, [], {
      ownerDocument: this,
      target,
      data,
    });
  }

  // https://dom.spec.whatwg.org/#dom-document-createcdatasection
  createCDATASection(data) {
    if (this._parsingMode === "html") {
      throw DOMException.create(this._globalObject, [
        "Cannot create CDATA sections in HTML documents",
        "NotSupportedError",
      ]);
    }

    if (data.includes("]]>")) {
      throw DOMException.create(this._globalObject, [
        'CDATA section data cannot contain the string "]]>"',
        "InvalidCharacterError",
      ]);
    }

    return this._createCDATASection(data);
  }

  // Cloning existing CDATA sections bypasses `createCDATASection()`'s document and data restrictions.
  _createCDATASection(data) {
    return CDATASection.createImpl(this._globalObject, [], {
      ownerDocument: this,
      data,
    });
  }

  createTextNode(data) {
    return Text.createImpl(this._globalObject, [], {
      ownerDocument: this,
      data,
    });
  }

  createComment(data) {
    return Comment.createImpl(this._globalObject, [], {
      ownerDocument: this,
      data,
    });
  }

  // https://dom.spec.whatwg.org/#dom-document-createelement
  createElement(localName, options) {
    validateElementLocalName(this._globalObject, localName);

    if (this._parsingMode === "html") {
      localName = asciiLowercase(localName);
    }

    let isValue = null;
    if (options && options.is !== undefined) {
      isValue = options.is;
    }

    const namespace =
      this._parsingMode === "html" || this.contentType === "application/xhtml+xml" ? HTML_NS : null;

    return createElement(this, localName, namespace, null, isValue, true);
  }

  // https://dom.spec.whatwg.org/#dom-document-createelementns
  createElementNS(namespace, qualifiedName, options) {
    return internalCreateElementNSSteps(this, namespace, qualifiedName, options);
  }

  createDocumentFragment() {
    return DocumentFragment.createImpl(this._globalObject, [], { ownerDocument: this });
  }

  // https://dom.spec.whatwg.org/#dom-document-createattribute
  createAttribute(localName) {
    validateAttributeLocalName(this._globalObject, localName);

    if (this._parsingMode === "html") {
      localName = asciiLowercase(localName);
    }

    return this._createAttribute({ localName });
  }

  // https://dom.spec.whatwg.org/#dom-document-createattributens
  createAttributeNS(namespace, name) {
    if (namespace === undefined) {
      namespace = null;
    }
    namespace = namespace !== null ? String(namespace) : namespace;

    const extracted = validateAndExtract(this._globalObject, namespace, name, "attribute");
    return this._createAttribute({
      namespace: extracted.namespace,
      namespacePrefix: extracted.prefix,
      localName: extracted.localName,
    });
  }

  // Using this helper function rather than directly calling generatedAttr.createImpl may be preferred in some files,
  // to avoid introducing a potentially cyclic dependency on generated/Attr.js.
  _createAttribute({ localName, value, namespace, namespacePrefix }) {
    return generatedAttr.createImpl(this._globalObject, [], {
      localName,
      value,
      namespace,
      namespacePrefix,
      ownerDocument: this,
    });
  }

  createTreeWalker(root, whatToShow, filter) {
    return TreeWalker.createImpl(this._globalObject, [], { root, whatToShow, filter });
  }

  createNodeIterator(root, whatToShow, filter) {
    const nodeIterator = NodeIterator.createImpl(this._globalObject, [], {
      root,
      whatToShow,
      filter,
    });
    root._ownerDocument._workingNodeIterators.add(nodeIterator);
    return nodeIterator;
  }

  importNode(node, deep) {
    if (node.nodeType === NODE_TYPE.DOCUMENT_NODE) {
      throw DOMException.create(this._globalObject, [
        "Cannot import a document node",
        "NotSupportedError",
      ]);
    } else if (ShadowRoot.isImpl(node)) {
      throw DOMException.create(this._globalObject, [
        "Cannot adopt a shadow root",
        "NotSupportedError",
      ]);
    }

    return clone(node, this, deep);
  }

  // https://dom.spec.whatwg.org/#dom-document-adoptnode
  adoptNode(node) {
    if (node.nodeType === NODE_TYPE.DOCUMENT_NODE) {
      throw DOMException.create(this._globalObject, [
        "Cannot adopt a document node",
        "NotSupportedError",
      ]);
    } else if (ShadowRoot.isImpl(node)) {
      throw DOMException.create(this._globalObject, [
        "Cannot adopt a shadow root",
        "HierarchyRequestError",
      ]);
    }

    this._adoptNode(node);

    return node;
  }

  // https://dom.spec.whatwg.org/#concept-node-adopt
  _adoptNode(node) {
    const newDocument = this;
    const oldDocument = node._ownerDocument;

    const parent = node.parentNode;
    if (parent) {
      parent._remove(node);
    }

    if (oldDocument !== newDocument) {
      for (const inclusiveDescendant of node._shadowIncludingInclusiveDescendants()) {
        inclusiveDescendant._ownerDocument = newDocument;

        if (inclusiveDescendant.nodeType === NODE_TYPE.ELEMENT_NODE) {
          for (const attribute of inclusiveDescendant._attributeList) {
            attribute._ownerDocument = newDocument;
          }
        }

        // Collections built before the move captured the old document's HTML-ness, and the spec
        // keeps those working. A fresh call has to see the new document, so clear the memoized ones.
        // It is this subtree that changed document; the old parent's collections are unaffected by the move.
        inclusiveDescendant._clearMemoizedQueries();

        if (inclusiveDescendant._ceState === "custom") {
          enqueueCECallbackReaction(inclusiveDescendant, "adoptedCallback", [
            webidl2js.wrapperForImpl(oldDocument),
            webidl2js.wrapperForImpl(newDocument),
          ]);
        }

        if (inclusiveDescendant._adoptingSteps) {
          inclusiveDescendant._adoptingSteps(oldDocument);
        }
      }

      // An iterator follows its root's node document, even when the root is inside an adopted subtree.
      for (const iterator of oldDocument._workingNodeIterators) {
        if (iterator.root._ownerDocument === newDocument) {
          oldDocument._workingNodeIterators.delete(iterator);
          newDocument._workingNodeIterators.add(iterator);
        }
      }
    }
  }

  get cookie() {
    return this._cookieJar.getCookieStringSync(this.URL, { http: false });
  }
  set cookie(cookieStr) {
    cookieStr = String(cookieStr);
    this._cookieJar.setCookieSync(cookieStr, this.URL, {
      http: false,
      ignoreError: true,
    });
  }

  // The clear(), captureEvents(), and releaseEvents() methods must do nothing
  clear() {}

  captureEvents() {}

  releaseEvents() {}

  get hidden() {
    if (this._defaultView && this._defaultView._settings.pretendToBeVisual) {
      return false;
    }

    return true;
  }

  get visibilityState() {
    if (this._defaultView && this._defaultView._settings.pretendToBeVisual) {
      return "visible";
    }

    return "prerender";
  }

  // https://w3c.github.io/selection-api/#extensions-to-document-interface
  getSelection() {
    return this._defaultView ? this._defaultView._selection : null;
  }

  // https://html.spec.whatwg.org/multipage/dom.html#the-document-object:concept-node-clone-ext
  _cloningSteps(copy) {
    copy.#aboutBaseURL = this.#aboutBaseURL;
  }
}

eventAccessors.createEventAccessor(DocumentImpl.prototype, "readystatechange");
mixin(DocumentImpl.prototype, DocumentOrShadowRootImpl.prototype);
mixin(DocumentImpl.prototype, GlobalEventHandlersImpl.prototype);
mixin(DocumentImpl.prototype, NonElementParentNodeImpl.prototype);
mixin(DocumentImpl.prototype, ParentNodeImpl.prototype);
mixin(DocumentImpl.prototype, XPathEvaluatorBaseImpl.prototype);

module.exports = {
  implementation: DocumentImpl,
};
