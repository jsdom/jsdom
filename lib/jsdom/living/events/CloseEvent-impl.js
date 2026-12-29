"use strict";

const EventImpl = require("./Event-impl.js").implementation;

const CloseEventInit = require("../../../generated/idl/CloseEventInit.js");

class CloseEventImpl extends EventImpl {}
CloseEventImpl.defaultInit = CloseEventInit.convert(undefined, undefined);

exports.implementation = CloseEventImpl;
