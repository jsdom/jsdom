"use strict";

const EventTargetImpl = require("../events/EventTarget-impl.js").implementation;

// https://w3c.github.io/hr-time/#dfn-coarsen-time
// jsdom has no cross-origin isolation, so the resolution is always 100 microseconds (0.1 ms). Moments are milliseconds
// since the Unix epoch, and are coarsened to a whole number of 100 microsecond units. Subtracting those integers and
// then dividing gives exact decimals instead of floats like 6.4000000000000004. The spec also allows jitter on top of
// coarsening; jsdom omits it on purpose to stay deterministic.
function coarsenTime(unsafeMoment) {
  return Math.floor(unsafeMoment * 10);
}

class PerformanceImpl extends EventTargetImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    this._coarsenedTimeOrigin = coarsenTime(privateData.timeOrigin);
    this.timeOrigin = this._coarsenedTimeOrigin / 10;
  }

  now() {
    return this._relativeHighResolutionTime(performance.timeOrigin + performance.now());
  }

  // https://w3c.github.io/hr-time/#dfn-relative-high-resolution-time
  _relativeHighResolutionTime(unsafeMoment) {
    // At current epoch values a moment's double granularity is ~0.244 microseconds, far below the 100 microsecond unit.
    return (coarsenTime(unsafeMoment) - this._coarsenedTimeOrigin) / 10;
  }
}

exports.implementation = PerformanceImpl;
