"use strict";
/* eslint-disable no-console */
const path = require("node:path");
const { describe, before, after } = require("mocha-sugar-free");
const { regenerateManifest, getPossibleTestFilePaths } = require("./wpt-manifest-utils.js");
const wptServer = require("./wpt-server.js");
const { getURLPrefix, killSubprocess, spawnSyncFiltered } = require("./utils.js");
const { checkToUpstreamExpectations, runTestWithExpectations } = require("./expectations-utils.js");
const createWPTRunner = require("./run-single-wpt.js");

const wptPath = path.resolve(__dirname, "tests");
const testsPath = path.resolve(__dirname, "to-upstream");
const relativeTestsPath = path.relative(wptPath, testsPath);
const expectationsFilename = "to-upstream-expectations.yaml";

// We can afford to re-generate the manifest each time; we have few enough files that it's cheap.
const manifest = regenerateManifest(testsPath, path.resolve(__dirname, "tuwpt-manifest.json"));

// Similarly we run the lint each time.
const lintResult = spawnSyncFiltered(
  "python",
  ["./wpt.py", "lint", "--repo-root", relativeTestsPath, "--all"],
  { cwd: wptPath },
);
if (lintResult.status !== 0) {
  console.error("Linting failed");
  process.exit(1);
}
const possibleTestFilePaths = getPossibleTestFilePaths(manifest);

const expectationDataByTestFilePath = checkToUpstreamExpectations(
  path.resolve(__dirname, expectationsFilename),
  possibleTestFilePaths,
);

let wptServerURLs, serverProcess;
const runSingleWPT = createWPTRunner(
  (testPath) => getURLPrefix(wptServerURLs, testPath),
  expectationsFilename,
);
before({ timeout: 30_000 }, async () => {
  const { urls, subprocess } = await wptServer.start({ toUpstream: true });
  wptServerURLs = urls;
  serverProcess = subprocess;
});

after({ timeout: 5000 }, () => killSubprocess(serverProcess));

describe("Local tests in web-platform-test format (to-upstream)", () => {
  for (const testFilePath of possibleTestFilePaths) {
    runTestWithExpectations(testFilePath, expectationDataByTestFilePath, { runSingleWPT });
  }
});
