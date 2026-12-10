"use strict";
const CSSStyleProperties = require("../../../generated/idl/CSSStyleProperties.js");

class ElementCSSInlineStyle {
  _styleAttributeChanged(value) {
    if (this._style) {
      this._style._change("style", value, null);
    } else {
      this._styleAttributeBaseURL =
        value === null ? undefined : this._ownerDocument.baseURLSerialized();
    }
  }

  get style() {
    this._style ??= CSSStyleProperties.createImpl(this._globalObject, [], {
      ownerNode: this,
    });
    return this._style;
  }
}

module.exports = {
  implementation: ElementCSSInlineStyle,
};
