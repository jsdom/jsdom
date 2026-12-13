"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { specify } = require("mocha-sugar-free");
const jsYAML = require("js-yaml");
const semver = require("semver");
const { Canvas } = require("../../lib/jsdom/utils.js");

const hasCanvas = Boolean(Canvas);

const validInnerReasons = new Set(["fail", "fail-with-canvas", "fail-without-canvas"]);

const validReasons = new Set([
  ...validInnerReasons,
  "fail-slow",
  "timeout",
  "flaky",
  "needs-canvas",
  "pass-slow",
]);

const nodeVersionReasonPattern = /^(fail|skip)-node:(.+)$/;

function parseNodeVersionReason(reason) {
  const match = nodeVersionReasonPattern.exec(reason);
  if (!match) {
    return undefined;
  }
  const [, type, range] = match;
  if (!semver.validRange(range)) {
    return undefined;
  }
  return { type, range };
}

exports.checkToUpstreamExpectations = (toUpstreamExpectationsFilename, possibleTestFilePaths) => {
  const toRunString = fs.readFileSync(toUpstreamExpectationsFilename, { encoding: "utf-8" });
  let expectations = jsYAML.load(toRunString, null, {
    filename: toUpstreamExpectationsFilename,
    schema: jsYAML.DEFAULT_SAFE_SCHEMA,
  });

  if (expectations === undefined) {
    expectations = {};
  }

  return exports.prepareExpectations(expectations, possibleTestFilePaths);
};

exports.checkToRunFile = (toRunFilename, possibleTestFilePaths) => {
  const toRunString = fs.readFileSync(toRunFilename, { encoding: "utf-8" });
  const toRunDocs = jsYAML.loadAll(toRunString, null, {
    filename: toRunFilename,
    schema: jsYAML.DEFAULT_SAFE_SCHEMA,
  });
  const testGroups = [];

  let lastDir = "";
  for (const doc of toRunDocs) {
    if (doc.DIR.startsWith("/")) {
      throw new Error(`DIR entries must not start with a slash: saw "${doc.DIR}"`);
    }
    if (doc.DIR.endsWith("/")) {
      throw new Error(`DIR entries must not end with a slash: saw "${doc.DIR}"`);
    }

    if (!fs.existsSync(path.resolve(__dirname, "tests", doc.DIR))) {
      throw new Error(`The directory "${doc.DIR}" does not exist`);
    }

    if (doc.DIR < lastDir) {
      const toRunBasename = path.basename(toRunFilename);
      throw new Error(
        `Bad lexicographical directory sorting in ${toRunBasename}: ${doc.DIR} should come before ${lastDir}`,
      );
    }
    lastDir = doc.DIR;

    const prefix = doc.DIR + "/";
    const testFilePaths = possibleTestFilePaths.filter((testFilePath) =>
      testFilePath.startsWith(prefix),
    );
    const expectations = structuredClone(doc);
    delete expectations.DIR;

    const expectationDataByTestFilePath = exports.prepareExpectations(expectations, testFilePaths, {
      prefix,
    });
    testGroups.push({
      dir: doc.DIR,
      expectationDataByTestFilePath,
      testFilePaths,
    });
  }

  return testGroups;
};

exports.runTestWithExpectations = (
  testFilePath,
  expectationDataByTestFilePath,
  { runSingleWPT, prefix = "" } = {},
) => {
  const expectationData = expectationDataByTestFilePath.get(testFilePath);
  const testFile = testFilePath.slice(prefix.length);
  let reason, data;

  if (expectationData) {
    // The array case is when the failure affects the whole test file
    // (ex.: testharness timeout or error, uncaught exception, etc.)
    reason = expectationData[0];
    if (!Array.isArray(expectationData)) {
      // The non-array case is when some subtests in the test file pass,
      // but others fail, and testharness status is OK.
      data = expectationData;
    }
  } else if (
    prefix.startsWith("html/canvas/") ||
    prefix === "html/semantics/embedded-content/the-canvas-element/"
  ) {
    reason = "needs-canvas";
  }

  switch (resolveReason(reason)) {
    case "skip": {
      specify.skip(`[${reason}] ${testFile}`);
      break;
    }

    case "expect-fail": {
      const failReason = reason !== "fail" ? `: ${reason}` : "";
      runSingleWPT(testFilePath, `[expected fail${failReason}] ${testFile}`, true);
      break;
    }

    default: {
      let failCount = 0;
      let expectFail = false;
      if (data) {
        const subtestExpectations = {};
        for (const [subtestName, subtestReason] of Object.entries(data)) {
          subtestExpectations[subtestName] = resolveReason(subtestReason[0]);
          if (subtestExpectations[subtestName] === "expect-fail") {
            ++failCount;
          }
        }
        if (failCount > 0) {
          expectFail = subtestExpectations;
        }
      }

      let outputPrefix = "";
      if (failCount > 0) {
        outputPrefix = `[expected ${failCount} failure${failCount > 1 ? "s" : ""}] `;
      }

      runSingleWPT(testFilePath, `${outputPrefix}${testFile}`, expectFail);
    }
  }
};

exports.prepareExpectations = (expectations, possibleTestFilePaths, { prefix = "" } = {}) => {
  const expectationDataByTestFilePath = new Map();
  let lastPattern = "";

  for (const [pattern, data] of Object.entries(expectations)) {
    if (pattern.startsWith("/")) {
      throw new Error(`Expectation patterns must not start with a slash: saw "${pattern}"`);
    }

    if (pattern < lastPattern) {
      throw new Error(
        "Bad lexicographical expectation pattern sorting in WPT expectations: " +
          pattern +
          " should come before " +
          lastPattern,
      );
    }
    lastPattern = pattern;

    if (Array.isArray(data)) {
      const reason = data[0];
      if (!validReasons.has(reason) && !parseNodeVersionReason(reason)) {
        throw new Error(`Bad reason "${reason}" for expectation "${pattern}"`);
      }
    } else {
      for (const [subtest, [innerReason]] of Object.entries(data)) {
        if (!validInnerReasons.has(innerReason)) {
          const parsed = parseNodeVersionReason(innerReason);
          if (parsed) {
            if (parsed.type === "skip") {
              throw new Error(
                `Reason "${innerReason}" is only supported for files, not subtests (expectation "${
                  pattern
                }", subtest "${subtest}")`,
              );
            }
          } else if (!validReasons.has(innerReason)) {
            throw new Error(
              `Bad reason "${innerReason}" for expectation "${pattern}" and subtest "${subtest}"`,
            );
          } else {
            throw new Error(
              `Reason "${innerReason}" is only supported for files, not subtests (expectation "${
                pattern
              }", subtest "${subtest}")`,
            );
          }
        }
      }
    }

    let matched = false;
    for (const testFilePath of possibleTestFilePaths) {
      if (path.matchesGlob(testFilePath, prefix + pattern)) {
        matched = true;
        if (!expectationDataByTestFilePath.has(testFilePath)) {
          expectationDataByTestFilePath.set(testFilePath, data);
        }
      }
    }

    if (!matched) {
      throw new Error(`Expectation pattern "${pattern}" does not match any test files`);
    }
  }

  return expectationDataByTestFilePath;
};

function resolveReason(reason) {
  if (["fail-slow", "pass-slow", "timeout", "flaky"].includes(reason)) {
    return "skip";
  }

  if (["fail-with-canvas", "needs-canvas"].includes(reason) && !hasCanvas) {
    return "skip";
  }

  const parsed = parseNodeVersionReason(reason);
  if (parsed) {
    if (semver.satisfies(process.versions.node, parsed.range)) {
      return parsed.type === "skip" ? "skip" : "expect-fail";
    }
    return "run";
  }

  if (
    reason === "fail" ||
    (reason === "fail-with-canvas" && hasCanvas) ||
    (reason === "fail-without-canvas" && !hasCanvas)
  ) {
    return "expect-fail";
  }

  return "run";
}
