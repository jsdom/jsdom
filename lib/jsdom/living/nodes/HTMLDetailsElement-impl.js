"use strict";

const { fireAnEvent } = require("../helpers/events.js");
const { HTML_NS } = require("../helpers/namespaces.js");
const ToggleEvent = require("../../../generated/idl/ToggleEvent.js");

const HTMLElementImpl = require("./HTMLElement-impl.js").implementation;

class HTMLDetailsElementImpl extends HTMLElementImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    this._detailsToggleTaskTracker = null;
  }

  // https://html.spec.whatwg.org/multipage/interactive-elements.html#queue-a-details-toggle-event-task
  _queueADetailsToggleEventTask(oldState, newState) {
    if (this._detailsToggleTaskTracker !== null) {
      oldState = this._detailsToggleTaskTracker.oldState;
      this._detailsToggleTaskTracker.controller.abort();
      this._detailsToggleTaskTracker = null;
    }

    const controller = new AbortController();
    this._globalObject._document._queueATask(
      () => {
        // Clear before dispatch to match browsers; the spec currently clears afterward.
        // https://github.com/whatwg/html/pull/13310
        this._detailsToggleTaskTracker = null;
        fireAnEvent("toggle", this, ToggleEvent, { oldState, newState });
      },
      { signal: controller.signal },
    );

    this._detailsToggleTaskTracker = { controller, oldState };
  }

  // https://html.spec.whatwg.org/multipage/interactive-elements.html#details-name-group
  // Yields the elements in this element's details name group other than this element, in tree order. Callers have
  // already checked that this element's name attribute is present and not the empty string.
  *#otherDetailsNameGroupMembers() {
    const name = this.getAttributeNS(null, "name");
    for (const node of this.getRootNode()._inclusiveDescendants()) {
      if (
        node !== this &&
        node._namespaceURI === HTML_NS &&
        node._localName === "details" &&
        node.getAttributeNS(null, "name") === name
      ) {
        yield node;
      }
    }
  }

  // https://html.spec.whatwg.org/multipage/interactive-elements.html#ensure-details-exclusivity-by-closing-other-elements-if-needed
  #ensureDetailsExclusivityByClosingOtherElementsIfNeeded() {
    if (!this.getAttributeNS(null, "name")) {
      return;
    }

    for (const otherElement of this.#otherDetailsNameGroupMembers()) {
      if (otherElement.hasAttributeNS(null, "open")) {
        otherElement.removeAttributeNS(null, "open");
        break;
      }
    }
  }

  // https://html.spec.whatwg.org/multipage/interactive-elements.html#ensure-details-exclusivity-by-closing-the-given-element-if-needed
  #ensureDetailsExclusivityByClosingTheGivenElementIfNeeded() {
    if (!this.hasAttributeNS(null, "open")) {
      return;
    }

    if (!this.getAttributeNS(null, "name")) {
      return;
    }

    for (const otherElement of this.#otherDetailsNameGroupMembers()) {
      if (otherElement.hasAttributeNS(null, "open")) {
        this.removeAttributeNS(null, "open");
        break;
      }
    }
  }

  // https://html.spec.whatwg.org/multipage/interactive-elements.html#the-details-element
  _htmlElementInsertionSteps() {
    this.#ensureDetailsExclusivityByClosingTheGivenElementIfNeeded();
  }

  _htmlElementAttributeChangeSteps(localName, oldValue, value) {
    // https://html.spec.whatwg.org/multipage/interactive-elements.html#the-details-element
    if (localName === "name") {
      this.#ensureDetailsExclusivityByClosingTheGivenElementIfNeeded();
    } else if (localName === "open") {
      if (oldValue === null && value !== null) {
        this._queueADetailsToggleEventTask("closed", "open");
        this.#ensureDetailsExclusivityByClosingOtherElementsIfNeeded();
      } else if (oldValue !== null && value === null) {
        this._queueADetailsToggleEventTask("open", "closed");
      }
    }
  }
}

module.exports = {
  implementation: HTMLDetailsElementImpl,
};
