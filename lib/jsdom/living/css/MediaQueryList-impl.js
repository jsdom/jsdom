"use strict";

const EventTargetImpl = require("../events/EventTarget-impl.js").implementation;
const MediaQueryListEvent = require("../../../generated/idl/MediaQueryListEvent.js");
const { setupForSimpleEventAccessors } = require("../helpers/create-event-accessor.js");
const { fireAnEvent } = require("../helpers/events.js");
const serialize = require("./serialize.js");
const parser = require("./parse/parser.js");
const media = require("./match/media.js");

// https://drafts.csswg.org/cssom-view-1/#the-mediaquerylist-interface
class MediaQueryListImpl extends EventTargetImpl {
  #lastReportedMatches;

  constructor(globalObject, args, { query: text }) {
    super(globalObject, args);

    this._list = parser.parseGrammar(text, "<media-query-list>", globalObject);
    const observesColorScheme = this._list.some((query) =>
      hasFeature(query, "prefers-color-scheme"),
    );
    // In a child viewport even a fixed media feature can be compared to a viewport-relative length.
    if (
      observesColorScheme ||
      (globalObject._frameElement !== null && this._list.some((query) => hasFeature(query)))
    ) {
      this.#lastReportedMatches = this.matches;
      globalObject._document._registerMediaQueryList(this, observesColorScheme);
    }
  }

  _reportChanges() {
    const { matches } = this;
    if (matches !== this.#lastReportedMatches) {
      this.#lastReportedMatches = matches;
      fireAnEvent("change", this, MediaQueryListEvent, { media: this.media, matches });
    }
  }

  addEventListener(type, callback, options) {
    const doc = this._globalObject._document;
    const activeTargets =
      type === "change" && !doc._isDestroyed
        ? (doc._activeMediaQueryListListeners ??= new Map())
        : undefined;
    super.addEventListener(type, callback, options, activeTargets);
  }

  // https://drafts.csswg.org/cssom-view-1/#dom-mediaquerylist-media
  get media() {
    return serialize.serializeComponentValues(this._list);
  }

  // https://drafts.csswg.org/cssom-view-1/#dom-mediaquerylist-matches
  get matches() {
    return media(this._list, this._globalObject);
  }

  // https://drafts.csswg.org/cssom-view-1/#dom-mediaquerylist-addlistener
  addListener(callback) {
    this.addEventListener("change", callback);
  }

  // https://drafts.csswg.org/cssom-view-1/#dom-mediaquerylist-removelistener
  removeListener(callback) {
    this.removeEventListener("change", callback);
  }
}

function hasFeature(query, name) {
  switch (query.kind) {
    case "media-feature": {
      return name === undefined || query.name === name;
    }
    case "media-group":
    case "media-not": {
      return hasFeature(query.value, name);
    }
    case "media-condition": {
      return query.values.some((value) => hasFeature(value, name));
    }
    case "media-query": {
      return query.condition !== null && hasFeature(query.condition, name);
    }
    default: {
      return false;
    }
  }
}

setupForSimpleEventAccessors(MediaQueryListImpl.prototype, ["change"]);

module.exports = {
  implementation: MediaQueryListImpl,
};
