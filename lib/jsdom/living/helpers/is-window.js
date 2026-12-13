"use strict";
const webidl2js = require("../../../generated/idl/webidl2js-api.js");

// Window is implemented outside webidl2js, and callers can supply either its wrapper or its EventTarget implementation.
module.exports = (value) => {
  const impl = webidl2js.tryImplForWrapper(value);
  const wrapper = webidl2js.wrapperForImpl(impl);
  return wrapper !== null && wrapper === impl._globalObject;
};
