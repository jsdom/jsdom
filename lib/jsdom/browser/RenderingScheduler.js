"use strict";

// Each top-level window and its descendant frames share one rendering opportunity.
// https://html.spec.whatwg.org/multipage/webappapis.html#update-the-rendering
module.exports = class RenderingScheduler {
  #root;
  #pendingFrames = new Set();
  #styleUpdatePending = false;
  #timer = null;

  constructor(root) {
    this.#root = root;
  }

  requestFrame(doc) {
    this.#pendingFrames.add(doc);
    this.#schedule();
  }

  requestStyleUpdate() {
    this.#styleUpdatePending = true;
    this.#schedule();
  }

  cancelFrame(doc) {
    this.#pendingFrames.delete(doc);
    if (this.#root._isDestroyed) {
      this.#styleUpdatePending = false;
    }
    this.#stopIfIdle();
  }

  #schedule() {
    if (this.#timer === null) {
      this.#timer = setTimeout(() => this.#updateRendering(), 1000 / 60);
    }
  }

  #updateRendering() {
    this.#timer = null;
    const documents = this.#root._getInclusiveDescendantDocuments();
    const now = performance.now();
    if (this.#styleUpdatePending) {
      this.#styleUpdatePending = false;
      for (const doc of documents) {
        doc._runResizeSteps();
      }
      for (const doc of documents) {
        doc._evaluateMediaQueriesAndReportChanges();
      }
    }
    for (const doc of documents) {
      if (this.#pendingFrames.size === 0) {
        break;
      }
      if (this.#pendingFrames.delete(doc)) {
        doc._defaultView._finishRenderingUpdate(now);
      }
    }
    // A frame requested by a change handler may already have run in this update.
    this.#stopIfIdle();
  }

  #stopIfIdle() {
    if (!this.#styleUpdatePending && this.#pendingFrames.size === 0 && this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }
};
