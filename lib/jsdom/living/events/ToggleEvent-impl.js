"use strict";

const EventImpl = require("./Event-impl.js").implementation;
const { retarget } = require("../helpers/shadow-dom.js");
const webidl2js = require("../../../generated/idl/webidl2js-api.js");

const ToggleEventInit = require("../../../generated/idl/ToggleEventInit.js");

// https://html.spec.whatwg.org/multipage/interaction.html#the-toggleevent-interface
class ToggleEventImpl extends EventImpl {
  get source() {
    return retarget(this._source, webidl2js.tryImplForWrapper(this.currentTarget));
  }

  set source(value) {
    this._source = value;
  }
}
ToggleEventImpl.defaultInit = ToggleEventInit.convert(undefined, undefined);

module.exports = {
  implementation: ToggleEventImpl,
};
