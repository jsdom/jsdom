"use strict";

const webidl2js = require("../../../generated/idl/webidl2js-api.js");
const DOMException = require("../../../generated/idl/DOMException.js");
const { serializeURL } = require("whatwg-url");
const HTMLElementImpl = require("./HTMLElement-impl.js").implementation;
const { fireAnEvent } = require("../helpers/events.js");
const {
  formOwner,
  isListed,
  isSubmittable,
  isSubmitButton,
} = require("../helpers/form-controls.js");
const HTMLFormControlsCollection = require("../../../generated/idl/HTMLFormControlsCollection.js");
const { notImplementedMethod } = require("../../browser/not-implemented.js");
const SubmitEvent = require("../../../generated/idl/SubmitEvent.js");

const encTypes = new Set([
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "text/plain",
]);

const methods = new Set(["get", "post", "dialog"]);

const constraintValidationPositiveResult = Symbol("positive");
const constraintValidationNegativeResult = Symbol("negative");

class HTMLFormElementImpl extends HTMLElementImpl {
  _firingSubmissionEvents = false;

  _getSubmittableElementNodes() {
    return this._getFormControlSearchRoot()._inclusiveDescendantsToArray((node) => {
      if (!isSubmittable(node)) {
        return false;
      }

      return formOwner(node) === this;
    });
  }

  _getElementNodes() {
    return this._getFormControlSearchRoot()._inclusiveDescendantsToArray((node) => {
      if (!isListed(node) || (node._localName === "input" && node.type === "image")) {
        return false;
      }

      return formOwner(node) === this;
    });
  }

  _getFormControlSearchRoot() {
    // formOwner() only associates controls outside this form's subtree through a non-empty ID.
    const id = this.getAttributeNS(null, "id");
    return id === null || id === "" ? this : this.getRootNode();
  }

  // https://html.spec.whatwg.org/multipage/forms.html#dom-form-elements
  get elements() {
    return HTMLFormControlsCollection.createImpl(this._globalObject, [], {
      element: this.getRootNode(),
      query: () => this._getElementNodes(),
    });
  }

  [webidl2js.indexedGet](index) {
    return this._getElementNodes()[index] || null;
  }

  get [webidl2js.supportedPropertyIndices]() {
    return Object.keys(this._getElementNodes());
  }

  get length() {
    return this.elements.length;
  }

  _doRequestSubmit(submitter) {
    if (!this.isConnected) {
      return;
    }

    this.requestSubmit(submitter);
  }

  submit() {
    notImplementedMethod(this._ownerDocument._defaultView, "HTMLFormElement", "submit");
  }

  requestSubmit(submitter = null) {
    if (submitter !== null) {
      if (!isSubmitButton(submitter)) {
        throw new TypeError("The specified element is not a submit button");
      }
      if (submitter.form !== this) {
        throw DOMException.create(this._globalObject, [
          "The specified element is not owned by this form element",
          "NotFoundError",
        ]);
      }
    }

    // https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#form-submission-algorithm
    const document = this._ownerDocument;
    if (!this.isConnected || document._defaultView === null || document._isDestroyed) {
      return;
    }
    if (this._firingSubmissionEvents) {
      return;
    }

    this._firingSubmissionEvents = true;
    try {
      for (const field of this._getSubmittableElementNodes()) {
        field._userValidity = true;
      }
      this._invalidateSelectorState();

      // Validate the form unless it has the novalidate attribute.
      if (!this.hasAttributeNS(null, "novalidate") && !this.reportValidity()) {
        return;
      }

      if (
        !fireAnEvent("submit", this, SubmitEvent, { bubbles: true, cancelable: true, submitter })
      ) {
        return;
      }
    } finally {
      this._firingSubmissionEvents = false;
    }

    notImplementedMethod(this._ownerDocument._defaultView, "HTMLFormElement", "requestSubmit");
  }

  _doReset() {
    if (!this.isConnected) {
      return;
    }

    this.reset();
  }

  reset() {
    if (!fireAnEvent("reset", this, undefined, { bubbles: true, cancelable: true })) {
      return;
    }

    // `form.elements` excludes image inputs. Collect the controls first because resetting an
    // `output` can remove descendants and disrupt a live tree walk.
    const controls = this._getFormControlSearchRoot()._inclusiveDescendantsToArray(
      (node) => typeof node._formReset === "function" && formOwner(node) === this,
    );
    for (const control of controls) {
      control._userValidity = false;
      control._formReset();
    }
    this._invalidateSelectorState();
  }

  get method() {
    let method = this.getAttributeNS(null, "method");
    if (method) {
      method = method.toLowerCase();
    }

    if (methods.has(method)) {
      return method;
    }
    return "get";
  }

  set method(V) {
    this.setAttributeNS(null, "method", V);
  }

  get enctype() {
    let type = this.getAttributeNS(null, "enctype");
    if (type) {
      type = type.toLowerCase();
    }

    if (encTypes.has(type)) {
      return type;
    }
    return "application/x-www-form-urlencoded";
  }

  set enctype(V) {
    this.setAttributeNS(null, "enctype", V);
  }

  get action() {
    const attributeValue = this.getAttributeNS(null, "action");
    if (attributeValue === null || attributeValue === "") {
      return this._ownerDocument.URL;
    }
    const urlRecord = this._ownerDocument.encodingParseAURL(attributeValue);
    if (urlRecord === null) {
      return attributeValue;
    }
    return serializeURL(urlRecord);
  }

  set action(V) {
    this.setAttributeNS(null, "action", V);
  }

  // If the checkValidity() method is invoked, the user agent must statically validate the
  // constraints of the form element, and return true if the constraint validation returned
  // a positive result, and false if it returned a negative result.
  checkValidity() {
    return this._staticallyValidateConstraints().result === constraintValidationPositiveResult;
  }

  // https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#interactively-validate-the-constraints
  reportValidity() {
    return this.checkValidity();
  }

  // https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#statically-validate-the-constraints
  _staticallyValidateConstraints() {
    const controls = [];
    for (const el of this.elements) {
      if (el.form === this && isSubmittable(el)) {
        controls.push(el);
      }
    }

    const invalidControls = [];

    for (const control of controls) {
      if (control._isCandidateForConstraintValidation() && !control._satisfiesConstraints()) {
        invalidControls.push(control);
      }
    }

    if (invalidControls.length === 0) {
      return { result: constraintValidationPositiveResult };
    }

    const unhandledInvalidControls = [];
    for (const invalidControl of invalidControls) {
      const notCancelled = fireAnEvent("invalid", invalidControl, undefined, { cancelable: true });
      if (notCancelled) {
        unhandledInvalidControls.push(invalidControl);
      }
    }

    return { result: constraintValidationNegativeResult, unhandledInvalidControls };
  }
}

module.exports = {
  implementation: HTMLFormElementImpl,
};
