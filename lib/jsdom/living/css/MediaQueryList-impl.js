"use strict";

const EventTargetImpl = require("../events/EventTarget-impl").implementation;
const { setupForSimpleEventAccessors } = require("../helpers/create-event-accessor");
const serialize = require("./serialize.js");
const parser = require("./parse/parser.js");
const media = require("./match/media.js");

// https://drafts.csswg.org/cssom-view-1/#the-mediaquerylist-interface
//
// `matches` is evaluated on every access. jsdom does not run the "evaluate media queries and report changes" step of
// the rendering loop, so no `change` event is fired.
class MediaQueryListImpl extends EventTargetImpl {
  constructor(globalObject, args, { query }) {
    super(globalObject, args);

    this._list = parser.parseGrammar(query, "<media-query-list>", globalObject);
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

setupForSimpleEventAccessors(MediaQueryListImpl.prototype, ["change"]);

module.exports = {
  implementation: MediaQueryListImpl,
};
