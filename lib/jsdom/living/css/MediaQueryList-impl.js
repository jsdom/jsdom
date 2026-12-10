"use strict";

const EventTargetImpl = require("../events/EventTarget-impl").implementation;
const MediaQueryListEvent = require("../../../generated/idl/MediaQueryListEvent");
const { setupForSimpleEventAccessors } = require("../helpers/create-event-accessor");
const { fireAnEvent } = require("../helpers/events");
const serialize = require("./serialize.js");
const parser = require("./parse/parser.js");
const media = require("./match/media.js");

// https://drafts.csswg.org/cssom-view-1/#the-mediaquerylist-interface
class MediaQueryListImpl extends EventTargetImpl {
  #lastReportedMatches;

  constructor(globalObject, args, { query }) {
    super(globalObject, args);

    this._list = parser.parseGrammar(query, "<media-query-list>", globalObject);
    if (this._list.some(canChange)) {
      this.#lastReportedMatches = this.matches;
      globalObject._document._registerMediaQueryList(this);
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

// The preferred color scheme is currently the only mutable media feature in jsdom.
function canChange(query) {
  switch (query.kind) {
    case "media-feature":
      return query.name === "prefers-color-scheme";
    case "media-group":
    case "media-not":
      return canChange(query.value);
    case "media-condition":
      return query.values.some(canChange);
    case "media-query":
      return query.condition !== null && canChange(query.condition);
    default:
      return false;
  }
}

setupForSimpleEventAccessors(MediaQueryListImpl.prototype, ["change"]);

module.exports = {
  implementation: MediaQueryListImpl,
};
