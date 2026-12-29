"use strict";
const UIEventImpl = require("./UIEvent-impl.js").implementation;

const FocusEventInit = require("../../../generated/idl/FocusEventInit.js");

class FocusEventImpl extends UIEventImpl {}
FocusEventImpl.defaultInit = FocusEventInit.convert(undefined, undefined);

exports.implementation = FocusEventImpl;
