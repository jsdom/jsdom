"use strict";
const util = require("node:util");
const webidl2js = require("../../../generated/idl/webidl2js-api.js");
const ErrorEvent = require("../../../generated/idl/ErrorEvent.js");
const { createAnEvent } = require("../helpers/events.js");

const errorReportingMode = Symbol("error reporting mode");

// https://html.spec.whatwg.org/multipage/webappapis.html#report-the-error
// Omits script parameter and any check for muted errors.
// Takes target as an EventTarget impl.
// Takes error object, message, and location as params, unlike the spec.
// Returns whether the event was handled or not.
function reportAnError(line, col, target, errorObject, message, location) {
  if (target[errorReportingMode]) {
    return false;
  }

  if (typeof message !== "string") {
    message = `uncaught exception: ${inspect(errorObject)}`;
  }

  target[errorReportingMode] = true;

  const event = createAnEvent("error", target._globalObject, ErrorEvent, {
    cancelable: true,
    message,
    filename: location,
    lineno: line,
    colno: col,
    error: errorObject,
  });

  try {
    target._dispatch(event);
  } finally {
    target[errorReportingMode] = false;
    return event.defaultPrevented;
  }
}

// This gives good results on real `Error` objects with stacks; poor ones otherwise.
// `reportError()` supplies `callerStack` for the location. Read `name`, `message`, and `stack` only
// on native errors in that case, to avoid invoking getters on other values.
function reportException(window, error, filenameHint, callerStack) {
  // TODO: use `Error.isError()` when Node.js v22 is no longer supported.
  const readProperties = callerStack === undefined || util.types.isNativeError(error);
  const name = readProperties ? get(error, "name") : undefined;
  let message = readProperties ? get(error, "message") : undefined;
  const ownStack = readProperties ? get(error, "stack") : undefined;
  const stack = callerStack ?? ownStack;

  // Fall back to the error name when `reportError()` receives an error with an empty message.
  if (callerStack !== undefined && message === "" && typeof name === "string") {
    message = name;
  }

  const lines = typeof stack === "string" && stack.split("\n");

  // Find the first line that matches; important for multi-line messages
  let pieces;
  if (lines) {
    for (let i = 1; i < lines.length && !pieces; ++i) {
      pieces = lines[i].match(/at (?:(.+)\s+)?\(?(?:(.+?):(\d+):(\d+)|([^\)]+))\)?/v);
    }
  }

  const fileName = (pieces && pieces[2]) || filenameHint || window._document.URL;
  const lineNumber = (pieces && Number.parseInt(pieces[3], 10)) || 0;
  const columnNumber = (pieces && Number.parseInt(pieces[4], 10)) || 0;

  const windowImpl = webidl2js.implForWrapper(window);

  const handled = reportAnError(lineNumber, columnNumber, windowImpl, error, message, fileName);

  if (!handled) {
    const displayAsError =
      typeof name === "string" && name && typeof message === "string" && ownStack;
    const errorString = displayAsError ? `[${name}: ${message}]` : inspect(error);
    const jsdomError = new Error(`Uncaught ${errorString}`, { cause: error });
    jsdomError.type = "unhandled-exception";

    window._settings.virtualConsole.emit("jsdomError", jsdomError);
  }
}

// Property getters on the reported value can throw, but reporting must still happen.
function get(value, key) {
  try {
    return value?.[key];
  } catch {
    return undefined;
  }
}

function inspect(value) {
  try {
    return util.inspect(value, { customInspect: false });
  } catch {
    return `[${typeof value}]`;
  }
}

module.exports = reportException;
