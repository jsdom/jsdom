"use strict";
const { mixin } = require("../../utils.js");
const PluginArray = require("../../../generated/idl/PluginArray.js");
const MimeTypeArray = require("../../../generated/idl/MimeTypeArray.js");
const NavigatorIDImpl = require("./NavigatorID-impl.js").implementation;
const NavigatorLanguageImpl = require("./NavigatorLanguage-impl.js").implementation;
const NavigatorOnLineImpl = require("./NavigatorOnLine-impl.js").implementation;
const NavigatorCookiesImpl = require("./NavigatorCookies-impl.js").implementation;
const NavigatorPluginsImpl = require("./NavigatorPlugins-impl.js").implementation;
const NavigatorConcurrentHardwareImpl =
  require("./NavigatorConcurrentHardware-impl.js").implementation;

class NavigatorImpl {
  constructor(globalObject) {
    this._globalObject = globalObject;
    this.userAgent = globalObject._settings.userAgent;
    this.languages = Object.freeze(["en-US", "en"]);
    this.plugins = PluginArray.create(this._globalObject);
    this.mimeTypes = MimeTypeArray.create(this._globalObject);
  }
}

mixin(NavigatorImpl.prototype, NavigatorIDImpl.prototype);
mixin(NavigatorImpl.prototype, NavigatorLanguageImpl.prototype);
mixin(NavigatorImpl.prototype, NavigatorOnLineImpl.prototype);
mixin(NavigatorImpl.prototype, NavigatorCookiesImpl.prototype);
mixin(NavigatorImpl.prototype, NavigatorPluginsImpl.prototype);
mixin(NavigatorImpl.prototype, NavigatorConcurrentHardwareImpl.prototype);

exports.implementation = NavigatorImpl;
