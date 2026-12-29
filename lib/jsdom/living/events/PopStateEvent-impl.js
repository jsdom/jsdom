"use strict";
const EventImpl = require("./Event-impl.js").implementation;

const PopStateEventInit = require("../../../generated/idl/PopStateEventInit.js");

class PopStateEventImpl extends EventImpl {}
PopStateEventImpl.defaultInit = PopStateEventInit.convert(undefined, undefined);

exports.implementation = PopStateEventImpl;
