"use strict";

const EventTargetImpl = require("../events/EventTarget-impl.js").implementation;

class PerformanceImpl extends EventTargetImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    this.timeOrigin = privateData.timeOrigin;
    this._nowAtTimeOrigin = privateData.nowAtTimeOrigin;
  }

  now() {
    return performance.now() - this._nowAtTimeOrigin;
  }
}

exports.implementation = PerformanceImpl;
