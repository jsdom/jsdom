"use strict";
const DOMException = require("../../../generated/idl/DOMException.js");
const HTMLElementImpl = require("./HTMLElement-impl.js").implementation;
const { notImplementedMethod } = require("../../browser/not-implemented.js");
const { fireAnEvent } = require("../helpers/events.js");

function getTimeRangeDummy() {
  return {
    length: 0,
    start() {
      return 0;
    },
    end() {
      return 0;
    },
  };
}

class HTMLMediaElementImpl extends HTMLElementImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    this._muted = false;
    this._volume = 1.0;
    this.readyState = 0;
    this.networkState = 0;
    this.currentTime = 0;
    this.currentSrc = "";
    this.buffered = getTimeRangeDummy();
    this.seeking = false;
    this.duration = NaN;
    this.paused = true;
    this.played = getTimeRangeDummy();
    this.seekable = getTimeRangeDummy();
    this.ended = false;
    this.audioTracks = [];
    this.videoTracks = [];
    this.textTracks = [];
  }

  get defaultPlaybackRate() {
    if (this._defaultPlaybackRate === undefined) {
      return 1.0;
    }
    return this._defaultPlaybackRate;
  }

  set defaultPlaybackRate(v) {
    if (v === 0.0) {
      throw DOMException.create(this._globalObject, [
        "The operation is not supported.",
        "NotSupportedError",
      ]);
    }
    if (this._defaultPlaybackRate !== v) {
      this._defaultPlaybackRate = v;
      this._dispatchRateChange();
    }
  }

  get playbackRate() {
    if (this._playbackRate === undefined) {
      return 1.0;
    }
    return this._playbackRate;
  }

  set playbackRate(v) {
    if (v !== this._playbackRate) {
      this._playbackRate = v;
      this._dispatchRateChange();
    }
  }

  get muted() {
    return this._muted;
  }

  set muted(v) {
    if (v !== this._muted) {
      this._muted = v;
      this._invalidateSelectorState();
      this._dispatchVolumeChange();
    }
  }

  get volume() {
    return this._volume;
  }

  set volume(v) {
    if (v < 0 || v > 1) {
      throw DOMException.create(this._globalObject, [
        "The index is not in the allowed range.",
        "IndexSizeError",
      ]);
    }
    if (this._volume !== v) {
      this._volume = v;
      this._dispatchVolumeChange();
    }
  }

  // Not (yet) implemented according to spec
  // Should return sane default values
  load() {
    notImplementedMethod(this._ownerDocument._defaultView, "HTMLMediaElement", "load");
  }
  canPlayType() {
    return "";
  }
  play() {
    notImplementedMethod(this._ownerDocument._defaultView, "HTMLMediaElement", "play");
  }
  pause() {
    notImplementedMethod(this._ownerDocument._defaultView, "HTMLMediaElement", "pause");
  }
  addTextTrack() {
    notImplementedMethod(this._ownerDocument._defaultView, "HTMLMediaElement", "addTextTrack");
  }

  // The HTML Standard queues these events as media element tasks, so they must not fire synchronously.
  _dispatchRateChange() {
    this._globalObject._document._queueATask(() => {
      fireAnEvent("ratechange", this);
    });
  }

  _dispatchVolumeChange() {
    this._globalObject._document._queueATask(() => {
      fireAnEvent("volumechange", this);
    });
  }
}

module.exports = {
  implementation: HTMLMediaElementImpl,
};
