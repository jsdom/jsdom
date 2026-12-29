"use strict";
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { describe, it, beforeEach, afterEach } = require("mocha-sugar-free");
const { setTimeout: delay, setImmediate } = require("node:timers/promises");
const semver = require("semver");
const { Agent, interceptors, cacheStores } = require("undici");
const canvas = require("../../lib/jsdom/utils.js").Canvas;

const { JSDOM, VirtualConsole, requestInterceptor } = require("../..");

const {
  createServer,
  serverURL,
  pngBytes,
  resourceServer,
  imageServer,
  htmlServer,
  threeRequestServer,
  webSocketServer,
} = require("./helpers/servers.js");
const {
  rejectOnLoadError,
  stopWindowOnRequestStart,
  setUpLoadingAsserts,
  assertLoaded,
  assertError,
  resourceLoadingErrorRecordingVC,
} = require("./helpers/resources.js");

describe("API: resources interceptors option", () => {
  it("should expose the original headers of a decompressed response to interceptors", async () => {
    const body = gzipSync("<p>compressed response</p>");
    const url = await resourceServer(
      {
        "Content-Type": "text/html",
        "Content-Encoding": "gzip",
        "Content-Length": body.byteLength,
      },
      body,
    );
    let responseHeaders, rawHeaders;

    const dom = await JSDOM.fromURL(url, {
      resources: {
        interceptors: [
          (dispatch) => (options, handler) =>
            dispatch(options, {
              ...handler,
              onResponseStart(controller, statusCode, headers, statusText) {
                responseHeaders = headers;
                rawHeaders = controller.rawHeaders.map((value) => value.toString());
                return handler.onResponseStart(controller, statusCode, headers, statusText);
              },
            }),
        ],
      },
    });

    assert.equal(dom.window.document.querySelector("p").textContent, "compressed response");
    assert.equal(responseHeaders["content-encoding"], "gzip");
    assert.equal(responseHeaders["content-length"], String(body.byteLength));
    assert.equal(rawHeaders[rawHeaders.indexOf("Content-Encoding") + 1], "gzip");
    assert.equal(rawHeaders[rawHeaders.indexOf("Content-Length") + 1], String(body.byteLength));
  });

  it("should finish loading a cached response", async () => {
    const agent = new Agent();
    const cache = interceptors.cache({ store: new cacheStores.MemoryCacheStore() });
    const url = await resourceServer(
      {
        "Content-Type": "text/html",
        "Cache-Control": "public, max-age=3600",
      },
      "<p>cached response</p>",
    );

    try {
      for (let i = 0; i < 2; i++) {
        const dom = await JSDOM.fromURL(url, {
          resources: { dispatcher: agent, interceptors: [cache] },
        });
        assert.equal(dom.window.document.querySelector("p").textContent, "cached response");
      }
    } finally {
      await agent.destroy();
    }
  });

  it("should follow a cached redirect without canceling the target request", async () => {
    const agent = new Agent();
    const cache = interceptors.cache({ store: new cacheStores.MemoryCacheStore() });
    let redirectRequests = 0;
    let targetRequests = 0;
    const target = await createServer((req, res) => {
      targetRequests++;
      res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
      res.end("<p>redirect target</p>");
    });
    const redirect = await createServer((req, res) => {
      redirectRequests++;
      res.writeHead(302, { Location: serverURL(target), "Cache-Control": "public, max-age=3600" });
      res.end();
    });

    try {
      for (let i = 0; i < 2; i++) {
        const dom = await JSDOM.fromURL(serverURL(redirect), {
          resources: { dispatcher: agent, interceptors: [cache] },
        });
        assert.equal(dom.window.document.querySelector("p").textContent, "redirect target");
      }
      assert.equal(redirectRequests, 1, "The second redirect response must come from the cache");
      assert.equal(targetRequests, 2, "Both loads must reach the redirect target");
    } finally {
      await agent.destroy();
      await Promise.all([redirect.destroy(), target.destroy()]);
    }
  });

  it("should preserve the first abort reason after a cached redirect", async () => {
    const agent = new Agent();
    const dispatcher = agent.compose(interceptors.cache());
    const target = await createServer((req, res) => {
      res.end("redirect target");
    });
    let redirectRequests = 0;
    const redirect = await createServer((req, res) => {
      redirectRequests++;
      res.writeHead(302, { Location: serverURL(target), "Cache-Control": "public, max-age=3600" });
      res.end();
    });
    const redirectOrigin = serverURL(redirect);
    const targetOrigin = serverURL(target);
    const firstReason = new Error("first abort");
    const redirectCompleted = Promise.withResolvers();

    try {
      // Populate the redirect cache without fetching the target.
      await (
        await dispatcher.request({ origin: redirectOrigin, path: "/", method: "GET" })
      ).body.dump();

      await assert.rejects(
        JSDOM.fromURL(redirectOrigin, {
          resources: {
            dispatcher,
            interceptors: [
              (dispatch) => (options, handler) => {
                if (options.origin === targetOrigin) {
                  // Abort the completed cached response before the target supplies its controller.
                  redirectCompleted.promise
                    .then((controller) => {
                      controller.abort(firstReason);
                      controller.abort(new Error("second abort"));
                      dispatch(options, handler);
                    })
                    .catch((error) => handler.onResponseError(null, error));
                  return true;
                }
                return dispatch(options, {
                  ...handler,
                  onResponseEnd(controller, trailers) {
                    handler.onResponseEnd(controller, trailers);
                    redirectCompleted.resolve(controller);
                  },
                });
              },
            ],
          },
        }),
        (err) => err === firstReason,
      );
      assert.equal(redirectRequests, 1, "The redirect response must come from the cache");
    } finally {
      await agent.destroy();
      await Promise.all([redirect.destroy(), target.destroy()]);
    }
  });

  describe("passing through requests", () => {
    it("should be called for JSDOM.fromURL()'s initial request", async () => {
      const url = await htmlServer("Hello");
      let capturedElement;

      const dom = await JSDOM.fromURL(url, {
        resources: {
          interceptors: [
            requestInterceptor((request, { element }) => {
              capturedElement = element;
              return undefined; // Pass through
            }),
          ],
        },
      });
      assert.equal(capturedElement, null, "Element must be null for fromURL requests");
      assert.equal(dom.window.document.body.textContent, "Hello");
    });

    it("should be called for script requests", async () => {
      const sourceString = `window.x = 5;`;
      const url = await resourceServer(
        { "Content-Type": "text/javascript", "Content-Length": sourceString.length },
        sourceString,
      );
      let capturedElement;

      const virtualConsole = resourceLoadingErrorRecordingVC();
      const dom = new JSDOM(``, {
        runScripts: "dangerously",
        virtualConsole,
        resources: {
          interceptors: [
            requestInterceptor((request, { element }) => {
              capturedElement = element;
              return undefined;
            }),
          ],
        },
      });

      const element = dom.window.document.createElement("script");
      setUpLoadingAsserts(element);
      element.src = url;
      dom.window.document.body.appendChild(element);

      await assertLoaded(element, virtualConsole);
      assert.equal(capturedElement, element, "Element context must be the correct element");
      assert.equal(dom.window.x, 5);
    });

    it("should be called for stylesheet requests", async () => {
      const sourceString = `body { color: blue; }`;
      const url = await resourceServer(
        { "Content-Type": "text/css", "Content-Length": sourceString.length },
        sourceString,
      );
      let capturedElement;

      const virtualConsole = resourceLoadingErrorRecordingVC();
      const dom = new JSDOM(``, {
        resources: {
          interceptors: [
            requestInterceptor((request, { element }) => {
              capturedElement = element;
              return undefined;
            }),
          ],
        },
        virtualConsole,
      });

      const element = dom.window.document.createElement("link");
      setUpLoadingAsserts(element);
      element.rel = "stylesheet";
      element.href = url;
      dom.window.document.body.appendChild(element);

      await assertLoaded(element, virtualConsole);
      assert.equal(capturedElement, element, "Element context must be the correct element");
      assert.equal(dom.window.getComputedStyle(dom.window.document.body).color, "rgb(0, 0, 255)");
    });

    if (canvas) {
      it("should be called for image requests [canvas is installed]", async () => {
        const url = await imageServer();
        let capturedElement;

        const virtualConsole = resourceLoadingErrorRecordingVC();
        const dom = new JSDOM(``, {
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                capturedElement = element;
                return undefined;
              }),
            ],
          },
          virtualConsole,
        });

        const element = dom.window.document.createElement("img");
        setUpLoadingAsserts(element);
        element.src = url;
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(capturedElement, element, "Element context must be the correct element");
      });
    }

    it("should be called for iframe requests", async () => {
      const url = await htmlServer("Hello");
      let capturedElement;

      const virtualConsole = resourceLoadingErrorRecordingVC();
      const dom = new JSDOM(``, {
        resources: {
          interceptors: [
            requestInterceptor((request, { element }) => {
              capturedElement = element;
              return undefined;
            }),
          ],
        },
        virtualConsole,
      });

      const element = dom.window.document.createElement("iframe");
      setUpLoadingAsserts(element);
      element.src = url;
      dom.window.document.body.appendChild(element);

      await assertLoaded(element, virtualConsole);
      assert.equal(capturedElement, element, "Element context must be the correct element");
      assert.equal(dom.window.frames[0].document.body.textContent, "Hello");
    });

    it("should be called for frame requests", async () => {
      const url = await htmlServer("Hello");
      let capturedElement;

      const virtualConsole = resourceLoadingErrorRecordingVC();
      const dom = new JSDOM(`<frameset></frameset>`, {
        resources: {
          interceptors: [
            requestInterceptor((request, { element }) => {
              capturedElement = element;
              return undefined;
            }),
          ],
        },
        virtualConsole,
      });

      const element = dom.window.document.createElement("frame");
      setUpLoadingAsserts(element);
      element.src = url;
      dom.window.document.body.appendChild(element);

      await assertLoaded(element, virtualConsole);
      assert.equal(capturedElement, element, "Element context must be the correct element");
      assert.equal(dom.window.frames[0].document.body.textContent, "Hello");
    });

    it("should be called for WebSocket connection requests", async () => {
      const [wsServer, wsURL] = await webSocketServer();
      let capturedElement, capturedURL;

      const dom = new JSDOM(``, {
        url: "http://example.com/",
        resources: {
          interceptors: [
            requestInterceptor((request, { element }) => {
              capturedElement = element;
              capturedURL = request.url;
              return undefined;
            }),
          ],
        },
      });

      const ws = new dom.window.WebSocket(wsURL);
      const openPromise = new Promise((resolve, reject) => {
        ws.onopen = resolve;
        ws.onerror = reject;
      });

      await openPromise;
      ws.close();
      wsServer.destroy();

      assert.equal(capturedElement, null, "Element must be null for WebSocket requests");
      // WebSocket URLs are converted to http:// for the upgrade request
      const expectedHttpURL = wsURL.replace("ws://", "http://");
      assert.equal(capturedURL, expectedHttpURL, "WebSocket URL must be captured (as http://)");
    });

    it("should allow logging multiple request types without modifying them", async () => {
      const requestedURLs = [];
      const [mainServer, mainHost] = await threeRequestServer();
      const done = Promise.withResolvers();

      const options = {
        beforeParse(window) {
          window.done = done.resolve;
          window.requestFailed = rejectOnLoadError(done.reject);
          window.document.addEventListener("error", window.requestFailed, true);
        },
        runScripts: "dangerously",
        resources: {
          interceptors: [
            requestInterceptor((request) => {
              requestedURLs.push(request.url);
              return undefined; // Pass through
            }),
          ],
        },
      };
      try {
        await Promise.all([JSDOM.fromURL(mainHost + "/html", options), done.promise]);
      } finally {
        await mainServer.destroy();
      }

      assert.equal(requestedURLs.length, 3);
      assert.ok(
        requestedURLs.some((url) => url.endsWith("/html")),
        "Should have requested /html",
      );
      assert.ok(
        requestedURLs.some((url) => url.endsWith("/js")),
        "Should have requested /js",
      );
      assert.ok(
        requestedURLs.some((url) => url.endsWith("/xhr")),
        "Should have requested /xhr",
      );
    });
  });

  describe("synthetic responses", () => {
    function toStream(data) {
      const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
      return new ReadableStream({
        async start(controller) {
          // Split into small chunks to test streaming
          const chunkSize = Math.ceil(bytes.length / 3);
          for (let i = 0; i < bytes.length; i += chunkSize) {
            await delay(1);
            controller.enqueue(bytes.slice(i, i + chunkSize));
          }
          controller.close();
        },
      });
    }

    describe("string bodies", () => {
      it("should work for JSDOM.fromURL()'s initial request", async () => {
        let capturedElement;

        const dom = await JSDOM.fromURL("http://example.com/test", {
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                capturedElement = element;
                return new Response("<html><body>Mocked content</body></html>", {
                  headers: { "Content-Type": "text/html" },
                });
              }),
            ],
          },
        });
        assert.equal(capturedElement, null, "Element must be null for fromURL requests");
        assert.equal(dom.window.document.body.textContent, "Mocked content");
      });

      it("should work for script requests", async () => {
        let capturedElement = null;

        const dom = new JSDOM(`<script src="/test.js"></script>`, {
          url: "http://example.com/",
          runScripts: "dangerously",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/test.js")) {
                  capturedElement = element;
                  return new Response("window.mocked = true; window.scriptDone();", {
                    headers: { "Content-Type": "application/javascript" },
                  });
                }
                return undefined;
              }),
            ],
          },
        });

        await new Promise((resolve, reject) => {
          dom.window.document.querySelector("script").onerror = rejectOnLoadError(reject);
          dom.window.scriptDone = resolve;
        });
        assert.equal(dom.window.mocked, true, "The mocked script must have run");
        assert.equal(
          capturedElement,
          dom.window.document.querySelector("script"),
          "Element context must be the correct element",
        );
      });

      it("should work for stylesheet requests", async () => {
        let capturedElement = null;
        const virtualConsole = resourceLoadingErrorRecordingVC();
        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/test.css")) {
                  capturedElement = element;
                  return new Response("body { color: blue; }", {
                    headers: { "Content-Type": "text/css" },
                  });
                }
                return undefined;
              }),
            ],
          },
          virtualConsole,
        });

        const element = dom.window.document.createElement("link");
        setUpLoadingAsserts(element);
        element.rel = "stylesheet";
        element.href = "/test.css";
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(dom.window.getComputedStyle(dom.window.document.body).color, "rgb(0, 0, 255)");
        assert.equal(capturedElement, element, "Element context must be the correct element");
      });

      if (canvas) {
        it("should work for image requests [canvas is installed]", async () => {
          let capturedElement = null;
          const virtualConsole = resourceLoadingErrorRecordingVC();
          const dom = new JSDOM(``, {
            url: "http://example.com/",
            resources: {
              interceptors: [
                requestInterceptor((request, { element }) => {
                  if (request.url.endsWith("/test.png")) {
                    capturedElement = element;
                    return new Response(pngBytes, {
                      headers: { "Content-Type": "image/png" },
                    });
                  }
                  return undefined;
                }),
              ],
            },
            virtualConsole,
          });

          const element = dom.window.document.createElement("img");
          setUpLoadingAsserts(element);
          element.src = "/test.png";
          dom.window.document.body.appendChild(element);

          await assertLoaded(element, virtualConsole);
          assert.equal(capturedElement, element, "Element context must be the correct element");
        });
      }

      it("should work for iframe requests", async () => {
        let capturedElement = null;
        const virtualConsole = resourceLoadingErrorRecordingVC();
        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/frame.html")) {
                  capturedElement = element;
                  return new Response("<html><body>Mocked iframe</body></html>", {
                    headers: { "Content-Type": "text/html" },
                  });
                }
                return undefined;
              }),
            ],
          },
          virtualConsole,
        });

        const element = dom.window.document.createElement("iframe");
        setUpLoadingAsserts(element);
        element.src = "/frame.html";
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(dom.window.frames[0].document.body.textContent, "Mocked iframe");
        assert.equal(capturedElement, element, "Element context must be the correct element");
      });

      it("should work for frame requests", async () => {
        let capturedElement = null;
        const virtualConsole = resourceLoadingErrorRecordingVC();
        const dom = new JSDOM(`<frameset></frameset>`, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/frame.html")) {
                  capturedElement = element;
                  return new Response("<html><body>Mocked frame</body></html>", {
                    headers: { "Content-Type": "text/html" },
                  });
                }
                return undefined;
              }),
            ],
          },
          virtualConsole,
        });

        const element = dom.window.document.createElement("frame");
        setUpLoadingAsserts(element);
        element.src = "/frame.html";
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(dom.window.frames[0].document.body.textContent, "Mocked frame");
        assert.equal(capturedElement, element, "Element context must be the correct element");
      });

      it("should work for XHR requests", async () => {
        let capturedElement;

        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/api/data")) {
                  capturedElement = element;
                  return new Response('{"mocked": true}', {
                    headers: { "Content-Type": "application/json" },
                  });
                }
                return undefined;
              }),
            ],
          },
        });

        const xhr = new dom.window.XMLHttpRequest();
        const loadPromise = new Promise((resolve, reject) => {
          xhr.onerror = rejectOnLoadError(reject);
          xhr.onload = resolve;
        });
        xhr.open("GET", "/api/data");
        xhr.send();

        await loadPromise;
        assert.equal(capturedElement, null, "Element must be null for XHR requests");
        assert.equal(xhr.responseText, '{"mocked": true}');
      });

      it("should cause WebSocket connection to fail", async () => {
        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor(() => {
                return new Response("Not a WebSocket upgrade", {
                  status: 200,
                  headers: { "Content-Type": "text/plain" },
                });
              }),
            ],
          },
        });

        const ws = new dom.window.WebSocket("ws://example.com/socket");
        const errorPromise = new Promise((resolve) => {
          ws.onerror = resolve;
        });

        await errorPromise;
        assert.equal(ws.readyState, dom.window.WebSocket.CLOSED);
      });
    });

    describe("ReadableStream bodies", () => {
      it("should work for JSDOM.fromURL()'s initial request", async () => {
        let capturedElement;

        const dom = await JSDOM.fromURL("http://example.com/test", {
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                capturedElement = element;
                return new Response(toStream("<html><body>Mocked content</body></html>"), {
                  headers: { "Content-Type": "text/html" },
                });
              }),
            ],
          },
        });
        assert.equal(capturedElement, null, "Element must be null for fromURL requests");
        assert.equal(dom.window.document.body.textContent, "Mocked content");
      });

      it("should work for script requests", async () => {
        let capturedElement = null;

        const dom = new JSDOM(`<script src="/test.js"></script>`, {
          url: "http://example.com/",
          runScripts: "dangerously",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/test.js")) {
                  capturedElement = element;
                  return new Response(toStream("window.mocked = true; window.scriptDone();"), {
                    headers: { "Content-Type": "application/javascript" },
                  });
                }
                return undefined;
              }),
            ],
          },
        });

        await new Promise((resolve, reject) => {
          dom.window.document.querySelector("script").onerror = rejectOnLoadError(reject);
          dom.window.scriptDone = resolve;
        });
        assert.equal(dom.window.mocked, true, "The mocked script must have run");
        assert.equal(
          capturedElement,
          dom.window.document.querySelector("script"),
          "Element context must be the correct element",
        );
      });

      it("should work for stylesheet requests", async () => {
        let capturedElement = null;
        const virtualConsole = resourceLoadingErrorRecordingVC();
        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/test.css")) {
                  capturedElement = element;
                  return new Response(toStream("body { color: blue; }"), {
                    headers: { "Content-Type": "text/css" },
                  });
                }
                return undefined;
              }),
            ],
          },
          virtualConsole,
        });

        const element = dom.window.document.createElement("link");
        setUpLoadingAsserts(element);
        element.rel = "stylesheet";
        element.href = "/test.css";
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(dom.window.getComputedStyle(dom.window.document.body).color, "rgb(0, 0, 255)");
        assert.equal(capturedElement, element, "Element context must be the correct element");
      });

      if (canvas) {
        it("should work for image requests [canvas is installed]", async () => {
          let capturedElement = null;
          const virtualConsole = resourceLoadingErrorRecordingVC();
          const dom = new JSDOM(``, {
            url: "http://example.com/",
            resources: {
              interceptors: [
                requestInterceptor((request, { element }) => {
                  if (request.url.endsWith("/test.png")) {
                    capturedElement = element;
                    return new Response(toStream(pngBytes), {
                      headers: { "Content-Type": "image/png" },
                    });
                  }
                  return undefined;
                }),
              ],
            },
            virtualConsole,
          });

          const element = dom.window.document.createElement("img");
          setUpLoadingAsserts(element);
          element.src = "/test.png";
          dom.window.document.body.appendChild(element);

          await assertLoaded(element, virtualConsole);
          assert.equal(capturedElement, element, "Element context must be the correct element");
        });
      }

      it("should work for iframe requests", async () => {
        let capturedElement = null;
        const virtualConsole = resourceLoadingErrorRecordingVC();
        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/frame.html")) {
                  capturedElement = element;
                  return new Response(toStream("<html><body>Mocked iframe</body></html>"), {
                    headers: { "Content-Type": "text/html" },
                  });
                }
                return undefined;
              }),
            ],
          },
          virtualConsole,
        });

        const element = dom.window.document.createElement("iframe");
        setUpLoadingAsserts(element);
        element.src = "/frame.html";
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(dom.window.frames[0].document.body.textContent, "Mocked iframe");
        assert.equal(capturedElement, element, "Element context must be the correct element");
      });

      it("should work for frame requests", async () => {
        let capturedElement = null;
        const virtualConsole = resourceLoadingErrorRecordingVC();
        const dom = new JSDOM(`<frameset></frameset>`, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/frame.html")) {
                  capturedElement = element;
                  return new Response(toStream("<html><body>Mocked frame</body></html>"), {
                    headers: { "Content-Type": "text/html" },
                  });
                }
                return undefined;
              }),
            ],
          },
          virtualConsole,
        });

        const element = dom.window.document.createElement("frame");
        setUpLoadingAsserts(element);
        element.src = "/frame.html";
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(dom.window.frames[0].document.body.textContent, "Mocked frame");
        assert.equal(capturedElement, element, "Element context must be the correct element");
      });

      it("should work for XHR requests", async () => {
        let capturedElement;

        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor((request, { element }) => {
                if (request.url.endsWith("/api/data")) {
                  capturedElement = element;
                  return new Response(toStream('{"mocked": true}'), {
                    headers: { "Content-Type": "application/json" },
                  });
                }
                return undefined;
              }),
            ],
          },
        });

        const xhr = new dom.window.XMLHttpRequest();
        const loadPromise = new Promise((resolve, reject) => {
          xhr.onerror = rejectOnLoadError(reject);
          xhr.onload = resolve;
        });
        xhr.open("GET", "/api/data");
        xhr.send();

        await loadPromise;
        assert.equal(capturedElement, null, "Element must be null for XHR requests");
        assert.equal(xhr.responseText, '{"mocked": true}');
      });
    });

    describe("null bodies", () => {
      it("should work for JSDOM.fromURL()'s initial request", async () => {
        const dom = await JSDOM.fromURL("http://example.com/test", {
          resources: {
            interceptors: [
              requestInterceptor(() => {
                return new Response(null, {
                  headers: { "Content-Type": "text/html" },
                });
              }),
            ],
          },
        });
        assert.equal(dom.window.document.body.textContent, "");
      });

      it("should work for script requests", async () => {
        const virtualConsole = resourceLoadingErrorRecordingVC();

        const dom = new JSDOM(``, {
          url: "http://example.com/",
          runScripts: "dangerously",
          virtualConsole,
          resources: {
            interceptors: [
              requestInterceptor((request) => {
                if (request.url.endsWith("/test.js")) {
                  return new Response(null, {
                    headers: { "Content-Type": "application/javascript" },
                  });
                }
                return undefined;
              }),
            ],
          },
        });

        dom.window.x = "unchanged";
        const element = dom.window.document.createElement("script");
        setUpLoadingAsserts(element);
        element.src = "/test.js";
        dom.window.document.body.appendChild(element);

        await assertLoaded(element, virtualConsole);
        assert.equal(dom.window.x, "unchanged", "Empty script should not change anything");
      });
    });

    describe("multiple Set-Cookie headers", () => {
      it("should preserve all Set-Cookie headers for JSDOM.fromURL()", async () => {
        const headers = new Headers([
          ["Content-Type", "text/html"],
          ["Set-Cookie", "a=1"],
          ["Set-Cookie", "b=2"],
          ["Set-Cookie", "c=3"],
        ]);

        const dom = await JSDOM.fromURL("http://example.com/test", {
          resources: {
            interceptors: [
              requestInterceptor(() => {
                return new Response("<html><body>Hello</body></html>", { headers });
              }),
            ],
          },
        });

        assert.equal(dom.window.document.cookie, "a=1; b=2; c=3");
      });
    });
  });

  describe("async interceptors", () => {
    it("should support async interceptors that return a Response", async () => {
      const dom = await JSDOM.fromURL("http://example.com/test", {
        resources: {
          interceptors: [
            requestInterceptor(async () => {
              await delay(1);
              return new Response("<html><body>Async mocked</body></html>", {
                headers: { "Content-Type": "text/html" },
              });
            }),
          ],
        },
      });
      assert.equal(dom.window.document.body.textContent, "Async mocked");
    });

    it("should support async interceptors that pass through", async () => {
      const url = await htmlServer("Hello from server");
      let called = false;

      const dom = await JSDOM.fromURL(url, {
        resources: {
          interceptors: [
            requestInterceptor(async () => {
              await delay(1);
              called = true;
              return undefined; // Pass through
            }),
          ],
        },
      });
      assert.equal(called, true);
      assert.equal(dom.window.document.body.textContent, "Hello from server");
    });

    it("should maintain script execution order regardless of interceptor timing", async () => {
      // Script1 uses async delay, script2 returns immediately
      // Script1 should execute before script2 even though script2's response is ready first
      const script1 = Promise.withResolvers();
      const allDone = Promise.withResolvers();

      const dom = new JSDOM(
        `<script src="/script1.js"></script><script src="/script2.js"></script>`,
        {
          url: "http://example.com/",
          runScripts: "dangerously",
          resources: {
            interceptors: [
              requestInterceptor(async (request) => {
                if (request.url.endsWith("/script1.js")) {
                  // Wait for signal before returning - simulates async file read
                  await script1.promise;
                  return new Response("window.order = (window.order || '') + '1';", {
                    headers: { "Content-Type": "application/javascript" },
                  });
                }
                if (request.url.endsWith("/script2.js")) {
                  // Sync response - ready immediately
                  return new Response(
                    "window.order = (window.order || '') + '2'; window.allDone();",
                    {
                      headers: { "Content-Type": "application/javascript" },
                    },
                  );
                }
                return undefined;
              }),
            ],
          },
        },
      );

      dom.window.document.addEventListener("error", rejectOnLoadError(allDone.reject), true);
      dom.window.allDone = allDone.resolve;

      // Release script1's interceptor after a microtask, so script2's response is "ready" first
      queueMicrotask(script1.resolve);

      await allDone.promise;
      assert.equal(dom.window.order, "12", "Scripts must run in document order (1 before 2)");
    });
  });

  describe("composition", () => {
    describe("with requestInterceptor helper", () => {
      it("should call both interceptors in order when both pass through", async () => {
        const url = await htmlServer("Hello from server");
        const callOrder = [];

        const dom = await JSDOM.fromURL(url, {
          resources: {
            interceptors: [
              requestInterceptor(() => {
                callOrder.push("first");
                return undefined;
              }),
              requestInterceptor(() => {
                callOrder.push("second");
                return undefined;
              }),
            ],
          },
        });

        assert.deepEqual(callOrder, ["first", "second"], "Interceptors must run in order");
        assert.equal(dom.window.document.body.textContent, "Hello from server");
      });

      it("should use second interceptor's response when first passes through", async () => {
        const url = await htmlServer("Hello from server");
        const callOrder = [];

        const dom = await JSDOM.fromURL(url, {
          resources: {
            interceptors: [
              requestInterceptor(() => {
                callOrder.push("first");
                return undefined;
              }),
              requestInterceptor(() => {
                callOrder.push("second");
                return new Response("<html><body>From second</body></html>", {
                  headers: { "Content-Type": "text/html" },
                });
              }),
            ],
          },
        });

        assert.deepEqual(callOrder, ["first", "second"], "Both interceptors must run");
        assert.equal(dom.window.document.body.textContent, "From second");
      });

      it("should use first interceptor's response and skip second when first returns synthetic", async () => {
        const callOrder = [];

        const dom = await JSDOM.fromURL("http://example.com/test", {
          resources: {
            interceptors: [
              requestInterceptor(() => {
                callOrder.push("first");
                return new Response("<html><body>From first</body></html>", {
                  headers: { "Content-Type": "text/html" },
                });
              }),
              requestInterceptor(() => {
                callOrder.push("second");
                return undefined;
              }),
            ],
          },
        });

        assert.deepEqual(callOrder, ["first"], "Only first interceptor must run");
        assert.equal(dom.window.document.body.textContent, "From first");
      });

      it("should use first interceptor's response and skip second when both return synthetic", async () => {
        const callOrder = [];

        const dom = await JSDOM.fromURL("http://example.com/test", {
          resources: {
            interceptors: [
              requestInterceptor(() => {
                callOrder.push("first");
                return new Response("<html><body>From first</body></html>", {
                  headers: { "Content-Type": "text/html" },
                });
              }),
              requestInterceptor(() => {
                callOrder.push("second");
                return new Response("<html><body>From second</body></html>", {
                  headers: { "Content-Type": "text/html" },
                });
              }),
            ],
          },
        });

        assert.deepEqual(callOrder, ["first"], "Only first interceptor must run");
        assert.equal(dom.window.document.body.textContent, "From first");
      });

      it("should call both interceptors for WebSocket requests", async () => {
        const [wsServer, wsURL] = await webSocketServer();
        const callOrder = [];

        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [
              requestInterceptor(() => {
                callOrder.push("first");
                return undefined;
              }),
              requestInterceptor(() => {
                callOrder.push("second");
                return undefined;
              }),
            ],
          },
        });

        const ws = new dom.window.WebSocket(wsURL);
        const openPromise = new Promise((resolve, reject) => {
          ws.onopen = resolve;
          ws.onerror = reject;
        });

        await openPromise;
        ws.close();
        wsServer.destroy();

        assert.deepEqual(
          callOrder,
          ["first", "second"],
          "Both interceptors must run for WebSocket",
        );
      });
    });

    describe("with raw undici interceptors", () => {
      it("should call both interceptors in order", async () => {
        const url = await htmlServer("Hello from server");
        const callOrder = [];

        function firstInterceptor(dispatch) {
          return function firstDispatch(opts, handler) {
            callOrder.push("first");
            return dispatch(opts, handler);
          };
        }

        function secondInterceptor(dispatch) {
          return function secondDispatch(opts, handler) {
            callOrder.push("second");
            return dispatch(opts, handler);
          };
        }

        const dom = await JSDOM.fromURL(url, {
          resources: {
            interceptors: [firstInterceptor, secondInterceptor],
          },
        });

        assert.deepEqual(callOrder, ["first", "second"], "Interceptors must run in order");
        assert.equal(dom.window.document.body.textContent, "Hello from server");
      });

      it("should allow interceptors to modify opts.opaque", async () => {
        const url = await htmlServer("Hello from server");
        let secondSawCustomData = false;

        function firstInterceptor(dispatch) {
          return function firstDispatch(opts, handler) {
            opts.opaque = { ...opts.opaque, customData: "from first interceptor" };
            return dispatch(opts, handler);
          };
        }

        function secondInterceptor(dispatch) {
          return function secondDispatch(opts, handler) {
            secondSawCustomData = opts.opaque?.customData === "from first interceptor";
            return dispatch(opts, handler);
          };
        }

        const dom = await JSDOM.fromURL(url, {
          resources: {
            interceptors: [firstInterceptor, secondInterceptor],
          },
        });

        assert.equal(secondSawCustomData, true, "Second interceptor must see data added by first");
        assert.equal(dom.window.document.body.textContent, "Hello from server");
      });

      it("should work when mixed with requestInterceptor helpers", async () => {
        const url = await htmlServer("Hello from server");
        const callOrder = [];

        function rawInterceptor(dispatch) {
          return function rawDispatch(opts, handler) {
            callOrder.push("raw");
            return dispatch(opts, handler);
          };
        }

        const dom = await JSDOM.fromURL(url, {
          resources: {
            interceptors: [
              rawInterceptor,
              requestInterceptor(() => {
                callOrder.push("helper");
                return undefined;
              }),
            ],
          },
        });

        assert.deepEqual(callOrder, ["raw", "helper"], "Both interceptor types must work together");
        assert.equal(dom.window.document.body.textContent, "Hello from server");
      });

      it("should call both interceptors for WebSocket requests", async () => {
        const [wsServer, wsURL] = await webSocketServer();
        const callOrder = [];

        function firstInterceptor(dispatch) {
          return function firstDispatch(opts, handler) {
            callOrder.push("first");
            return dispatch(opts, handler);
          };
        }

        function secondInterceptor(dispatch) {
          return function secondDispatch(opts, handler) {
            callOrder.push("second");
            return dispatch(opts, handler);
          };
        }

        const dom = new JSDOM(``, {
          url: "http://example.com/",
          resources: {
            interceptors: [firstInterceptor, secondInterceptor],
          },
        });

        const ws = new dom.window.WebSocket(wsURL);
        const openPromise = new Promise((resolve, reject) => {
          ws.onopen = resolve;
          ws.onerror = reject;
        });

        await openPromise;
        ws.close();
        wsServer.destroy();

        assert.deepEqual(
          callOrder,
          ["first", "second"],
          "Both interceptors must run for WebSocket",
        );
      });
    });
  });

  describe("canceling requests", () => {
    for (const attribute of ["href", "rel"]) {
      it(`should cancel an intercepted stylesheet request when ${attribute} is removed`, async () => {
        const response = Promise.withResolvers();
        let signal;
        const { window } = new JSDOM('<link rel="stylesheet" href="/pending.css">', {
          url: "https://example.test/",
          resources: {
            interceptors: [
              requestInterceptor((request) => {
                signal = request.signal;
                return response.promise;
              }),
            ],
          },
        });
        try {
          window.document.querySelector("link").removeAttribute(attribute);
          assert.equal(signal.aborted, true);
        } finally {
          response.resolve(new Response(""));
          window.close();
        }
      });
    }

    it(
      "should release closed windows while an interceptor remains pending",
      { timeout: 5000 },
      () => {
        const fixturePath = path.resolve(__dirname, "fixtures/pending-interceptor-with-gc.mjs");
        const { status, stderr, stdout } = spawnSync(
          process.execPath,
          ["--expose-gc", fixturePath],
          {
            encoding: "utf-8",
          },
        );

        assert.equal(status, 0, stderr);
        assert.equal(stdout.trim(), "collected");
      },
    );

    for (const method of ["stop", "close"]) {
      it(`should finish window.${method}() when a custom stack formatter throws`, () => {
        const signals = [];
        const { window } = new JSDOM(
          `
          <script async src="https://example.test/first.js"></script>
          <script src="https://example.test/second.js"></script>
        `,
          {
            runScripts: "dangerously",
            resources: {
              interceptors: [
                requestInterceptor((request) => {
                  signals.push(request.signal);
                  return new Promise(() => {});
                }),
              ],
            },
          },
        );
        const originalFormatter = Error.prepareStackTrace;
        try {
          Error.prepareStackTrace = () => {
            throw new Error("Stack formatting failed");
          };
          window[method]();
          assert.equal(signals.length, 2);
          assert(signals.every((signal) => signal.aborted));
        } finally {
          Error.prepareStackTrace = originalFormatter;
        }
      });
    }

    it("should allow an abort listener to reenter window.close()", async () => {
      let aborts = 0;
      const { window } = new JSDOM("<p>Retained content</p>", {
        url: "https://example.test/",
        runScripts: "dangerously",
        resources: {
          interceptors: [
            requestInterceptor((request) => {
              request.signal.addEventListener("abort", () => {
                ++aborts;
                window.close();
              });
              return new Promise(() => {});
            }),
          ],
        },
      });
      const script = window.document.createElement("script");
      script.src = "/pending.js";
      window.document.head.append(script);
      const { document } = window;
      const markup = document.documentElement.outerHTML;
      assert.doesNotThrow(() => window.close());
      await setImmediate();
      assert.equal(aborts, 1);
      assert.equal(window.document, document);
      assert.equal(document.documentElement.outerHTML, markup);
    });

    it("should report cancellation when stopped while an interceptor remains pending", async () => {
      const canceled = Promise.withResolvers();
      let signal;
      const { window } = new JSDOM('<script src="/pending.js"></script>', {
        url: "http://example.com/",
        runScripts: "dangerously",
        resources: {
          interceptors: [
            (dispatch) => (options, handler) =>
              dispatch(options, {
                ...handler,
                onResponseError(controller, error) {
                  handler.onResponseError(controller, error);
                  canceled.resolve(error);
                },
              }),
            requestInterceptor((request) => {
              signal = request.signal;
              return new Promise(() => {});
            }),
          ],
        },
      });

      window.stop();
      assert.equal(await canceled.promise, signal.reason);
    });

    it("should report cancellation once when a fetch-backed interceptor rejects", async (context) => {
      // Node's bundled Undici can lose abort propagation after GC: https://github.com/nodejs/undici/pull/6070
      if (semver.lt(process.versions.undici, "8.12.4")) {
        context.skip();
      }

      const started = Promise.withResolvers();
      const server = await createServer(() => started.resolve());
      const errors = [];
      let fetched, signal;
      const dom = new JSDOM(`<script src="${serverURL(server)}/pending.js"></script>`, {
        runScripts: "dangerously",
        resources: {
          interceptors: [
            recordResponseErrors(errors),
            requestInterceptor((request) => {
              signal = request.signal;
              fetched = fetch(request);
              return fetched;
            }),
          ],
        },
      });

      try {
        dom.virtualConsole.once("jsdomError", started.reject);
        await started.promise;
        dom.window.stop();
        await assert.rejects(fetched, { name: "AbortError" });
        // Let the interceptor's rejection handler run before checking for duplicate notifications.
        await setImmediate();
        assert.equal(errors.length, 1);
        assert.equal(errors[0], signal.reason);
      } finally {
        await server.destroy();
      }
    });

    it("should cancel a response returned after stopping without reading its body", async () => {
      const response = Promise.withResolvers();
      const bodyAction = Promise.withResolvers();
      let signal;
      const { window } = new JSDOM('<script src="/pending.js"></script>', {
        url: "http://example.com/",
        runScripts: "dangerously",
        resources: {
          interceptors: [
            requestInterceptor((request) => {
              signal = request.signal;
              return response.promise;
            }),
          ],
        },
      });

      window.stop();
      response.resolve(
        new Response(
          new ReadableStream(
            {
              pull(controller) {
                controller.close();
                bodyAction.resolve({ action: "read" });
              },
              cancel(reason) {
                bodyAction.resolve({ action: "cancel", reason });
              },
            },
            { highWaterMark: 0 },
          ),
        ),
      );
      const { action, reason } = await bodyAction.promise;
      assert.equal(action, "cancel");
      assert.equal(reason, signal.reason);
    });

    it("should not report a second error when canceling a late response rejects", async () => {
      const response = Promise.withResolvers();
      const canceled = Promise.withResolvers();
      const errors = [];
      let signal;
      const { window } = new JSDOM('<script src="/pending.js"></script>', {
        url: "http://example.com/",
        runScripts: "dangerously",
        resources: {
          interceptors: [
            recordResponseErrors(errors),
            requestInterceptor((request) => {
              signal = request.signal;
              return response.promise;
            }),
          ],
        },
      });

      window.stop();
      response.resolve(
        new Response(
          new ReadableStream(
            {
              cancel() {
                canceled.resolve();
                throw new Error("Response cleanup failed");
              },
            },
            { highWaterMark: 0 },
          ),
        ),
      );
      await canceled.promise;
      // Let the cleanup rejection reach the interceptor's rejection handler.
      await setImmediate();
      assert.equal(errors.length, 1);
      assert.equal(errors[0], signal.reason);
    });

    it("should cancel a pass-through request stopped before the transport supplies its controller", async () => {
      const agent = new Agent();
      const errors = [];
      let requested = false;
      const server = await createServer((req, res) => {
        requested = true;
        res.writeHead(200, { "Content-Type": "text/javascript" });
        res.end("window.interceptedScriptRan = true;");
      });
      const origin = serverURL(server);
      const { interceptor, stopped } = stopWindowOnRequestStart(origin);
      const dom = new JSDOM(`<script src="${origin}"></script>`, {
        runScripts: "dangerously",
        resources: {
          dispatcher: agent,
          interceptors: [
            recordResponseErrors(errors),
            requestInterceptor(() => undefined),
            interceptor,
          ],
        },
      });

      try {
        dom.virtualConsole.once("jsdomError", stopped.reject);
        await stopped.promise;
        await agent.close();
        assert.equal(requested, false);
        assert.equal(dom.window.interceptedScriptRan, undefined);
        assert.equal(errors.length, 1);
        assert.equal(errors[0].name, "AbortError");
      } finally {
        await agent.destroy();
        await server.destroy();
      }
    });

    it("should skip the callback when an earlier interceptor stops the request", () => {
      let called = false;
      const { window } = new JSDOM("", {
        url: "http://example.com/",
        runScripts: "dangerously",
        resources: {
          interceptors: [
            (dispatch) => (options, handler) => {
              window.stop();
              return dispatch(options, handler);
            },
            requestInterceptor(() => {
              called = true;
              return new Response("");
            }),
          ],
        },
      });

      const script = window.document.createElement("script");
      script.src = "/stopped.js";
      window.document.body.append(script);
      assert.equal(called, false);
    });

    it("should abort the request signal synchronously when window.close() is called", async () => {
      let interceptorCalledResolve, interceptorCalledReject, capturedWindow;
      const interceptorCalledPromise = new Promise((resolve, reject) => {
        interceptorCalledResolve = resolve;
        interceptorCalledReject = reject;
      });

      const dom = new JSDOM(``, {
        url: "http://example.com/",
        runScripts: "dangerously",
        resources: {
          interceptors: [
            requestInterceptor((request) => {
              try {
                const { signal } = request;

                // Signal should not be aborted before window.close()
                assert.equal(
                  signal.aborted,
                  false,
                  "Signal must not be aborted before window.close()",
                );

                // Call window.close() synchronously within the interceptor
                capturedWindow.close();

                // The signal should be aborted synchronously
                assert.equal(
                  signal.aborted,
                  true,
                  "Signal must be aborted synchronously after window.close()",
                );
                assert(
                  signal.reason instanceof globalThis.DOMException,
                  "Signal reason must be a DOMException",
                );
                assert.equal(
                  signal.reason.name,
                  "AbortError",
                  "Signal reason must be an AbortError",
                );

                interceptorCalledResolve();
              } catch (e) {
                interceptorCalledReject(e);
              }

              // Return a synthetic response to complete the request
              return new Response("", { headers: { "Content-Type": "application/javascript" } });
            }),
          ],
        },
      });

      capturedWindow = dom.window;

      const element = dom.window.document.createElement("script");
      element.src = "/test.js";
      dom.window.document.body.appendChild(element);

      await interceptorCalledPromise;
    });
  });

  describe("error handling", () => {
    for (const failure of ["the callback rejects", "the dispatcher is destroyed"]) {
      it(`should not report another error when canceled after ${failure}`, async () => {
        const agent = new Agent();
        const callbackError = new Error("Interceptor failed");
        const errors = [];
        let requestController;
        if (failure === "the dispatcher is destroyed") {
          await agent.destroy();
        }

        try {
          await assert.rejects(
            JSDOM.fromURL("http://example.com/", {
              resources: {
                dispatcher: agent,
                interceptors: [
                  (dispatch) => (options, handler) =>
                    dispatch(options, {
                      ...handler,
                      onRequestStart(controller, context) {
                        requestController = controller;
                        handler.onRequestStart(controller, context);
                      },
                      onResponseError(controller, error) {
                        errors.push(error);
                        handler.onResponseError(controller, error);
                      },
                    }),
                  requestInterceptor(() => {
                    if (failure === "the callback rejects") {
                      return Promise.reject(callbackError);
                    }
                    return undefined;
                  }),
                ],
              },
            }),
            (error) => {
              assert.equal(error, errors[0]);
              if (failure === "the callback rejects") {
                assert.equal(error, callbackError);
              } else {
                assert.equal(error.code, "UND_ERR_DESTROYED");
              }
              return true;
            },
          );

          requestController.abort(new Error("Canceled after failure"));
          await setImmediate();
          assert.equal(errors.length, 1);
        } finally {
          await agent.destroy();
        }
      });
    }

    describe("invalid return values", () => {
      it("should cause a jsdomError if interceptor returns null for a script", async () => {
        const virtualConsole = new VirtualConsole();
        const jsdomErrorPromise = new Promise((resolve) => {
          virtualConsole.on("jsdomError", resolve);
        });

        // eslint-disable-next-line no-new
        new JSDOM(`<script src="/test.js"></script>`, {
          url: "http://example.com/",
          runScripts: "dangerously",
          virtualConsole,
          resources: {
            interceptors: [requestInterceptor(() => null)],
          },
        });

        const jsdomError = await jsdomErrorPromise;

        assert(jsdomError.cause instanceof TypeError, "The cause should be a TypeError");
        assert(
          jsdomError.cause.message.includes("must return undefined or a Response"),
          `Error message should mention valid return types, got: ${jsdomError.cause.message}`,
        );
      });

      it("should cause a jsdomError if interceptor returns a random object for a script", async () => {
        const virtualConsole = new VirtualConsole();
        const jsdomErrorPromise = new Promise((resolve) => {
          virtualConsole.on("jsdomError", resolve);
        });

        // eslint-disable-next-line no-new
        new JSDOM(`<script src="/test.js"></script>`, {
          url: "http://example.com/",
          runScripts: "dangerously",
          virtualConsole,
          resources: {
            interceptors: [requestInterceptor(() => ({ status: 200, body: "fake" }))],
          },
        });

        const jsdomError = await jsdomErrorPromise;

        assert(jsdomError.cause instanceof TypeError, "The cause should be a TypeError");
        assert(
          jsdomError.cause.message.includes("must return undefined or a Response"),
          `Error message should mention valid return types, got: ${jsdomError.cause.message}`,
        );
      });

      it("should reject fromURL() if interceptor returns null", async () => {
        await assert.rejects(
          () =>
            JSDOM.fromURL("http://example.com/", {
              resources: {
                interceptors: [requestInterceptor(() => null)],
              },
            }),
          (err) => {
            assert(err instanceof TypeError, "Should reject with TypeError");
            assert(
              err.message.includes("must return undefined or a Response"),
              `Error message should mention valid return types, got: ${err.message}`,
            );
            return true;
          },
        );
      });

      it("should reject fromURL() if interceptor returns a random object", async () => {
        await assert.rejects(
          () =>
            JSDOM.fromURL("http://example.com/", {
              resources: {
                interceptors: [requestInterceptor(() => ({ status: 200, body: "fake" }))],
              },
            }),
          (err) => {
            assert(err instanceof TypeError, "Should reject with TypeError");
            assert(
              err.message.includes("must return undefined or a Response"),
              `Error message should mention valid return types, got: ${err.message}`,
            );
            return true;
          },
        );
      });
    });

    describe("interceptor throws", () => {
      it("should reject fromURL() when interceptor throws synchronously", async () => {
        const expectedError = new Error("Interceptor sync error");

        await assert.rejects(
          () =>
            JSDOM.fromURL("http://example.com/", {
              resources: {
                interceptors: [
                  requestInterceptor(() => {
                    throw expectedError;
                  }),
                ],
              },
            }),
          expectedError,
        );
      });

      for (const tagName of ["script", "img"]) {
        if (tagName === "img" && !canvas) {
          continue;
        }
        it(`should fire ${tagName}.onerror when interceptor throws synchronously`, async () => {
          const expectedError = new Error(`Interceptor sync error for ${tagName}`);
          const virtualConsole = resourceLoadingErrorRecordingVC();

          const dom = new JSDOM(``, {
            url: "http://example.com/",
            runScripts: "dangerously",
            virtualConsole,
            resources: {
              interceptors: [
                requestInterceptor(() => {
                  throw expectedError;
                }),
              ],
            },
          });

          const element = dom.window.document.createElement(tagName);
          setUpLoadingAsserts(element);
          element.src = "/test.js";
          dom.window.document.body.appendChild(element);

          await assertError(element, virtualConsole);
          assert.equal(virtualConsole.resourceLoadingErrors[0].cause, expectedError);
        });
      }
    });

    describe("streaming errors", () => {
      describe("pending body cleanup", () => {
        let cleanup;
        beforeEach(() => {
          cleanup = Promise.withResolvers();
        });
        afterEach(async () => {
          cleanup.resolve();
          await setImmediate();
        });

        for (const sizeSource of ["Content-Length", "streamed body"]) {
          it(`should report an oversized ${sizeSource} response before body cleanup finishes`, async () => {
            const bytes = new TextEncoder().encode("<p>Oversized response</p>");
            let cancelReason;
            const body = new ReadableStream({
              start(controller) {
                controller.enqueue(bytes);
              },
              cancel(reason) {
                cancelReason = reason;
                return cleanup.promise;
              },
            });
            const headers =
              sizeSource === "Content-Length" ? { "Content-Length": String(bytes.length) } : {};

            await assert.rejects(
              JSDOM.fromURL("http://example.com/", {
                resources: {
                  interceptors: [
                    interceptors.dump({ maxSize: 1 }),
                    requestInterceptor(() => new Response(body, { headers })),
                  ],
                },
              }),
              (error) => {
                assert.equal(error.code, "UND_ERR_ABORTED");
                assert.equal(
                  error.message,
                  `Response size (${bytes.length}) larger than maxSize (1)`,
                );
                assert.equal(cancelReason, error);
                return true;
              },
            );
          });
        }
      });

      for (const hook of ["onResponseStart", "onResponseData"]) {
        it(`should cancel the synthetic response body when ${hook} throws`, async () => {
          const expectedError = new Error("Response handler failed");
          const notifications = [];
          let bodyController, cancelReason;
          const body = new ReadableStream({
            start(controller) {
              bodyController = controller;
              controller.enqueue(new TextEncoder().encode("<p>Incomplete response"));
            },
            cancel(reason) {
              cancelReason = reason;
            },
          });

          try {
            await assert.rejects(
              JSDOM.fromURL("http://example.com/", {
                resources: {
                  interceptors: [
                    (dispatch) => (options, handler) =>
                      dispatch(options, {
                        ...handler,
                        [hook]() {
                          throw expectedError;
                        },
                        onResponseError(controller, error) {
                          notifications.push("error");
                          handler.onResponseError(controller, error);
                        },
                        onResponseEnd(controller, trailers) {
                          notifications.push("end");
                          handler.onResponseEnd(controller, trailers);
                        },
                      }),
                    requestInterceptor(() => new Response(body)),
                  ],
                },
              }),
              expectedError,
            );

            assert.equal(
              cancelReason,
              expectedError,
              "The body must be canceled with the handler's error",
            );
            await setImmediate();
            assert.deepEqual(notifications, ["error"]);
          } finally {
            bodyController.error(new Error("Test cleanup"));
          }
        });
      }

      it("should reject fromURL() when ReadableStream errors mid-stream", async () => {
        const streamError = new Error("Stream failed mid-way");

        await assert.rejects(
          () =>
            JSDOM.fromURL("http://example.com/test", {
              resources: {
                interceptors: [
                  requestInterceptor(() => {
                    const stream = new ReadableStream({
                      async start(controller) {
                        controller.enqueue(new TextEncoder().encode("<html><body>"));
                        await delay(1);
                        controller.error(streamError);
                      },
                    });
                    return new Response(stream, {
                      headers: { "Content-Type": "text/html" },
                    });
                  }),
                ],
              },
            }),
          streamError,
        );
      });

      it("should fire script.onerror when ReadableStream errors mid-stream", async () => {
        const streamError = new Error("Stream failed mid-way for script");
        const virtualConsole = resourceLoadingErrorRecordingVC();

        const dom = new JSDOM(``, {
          url: "http://example.com/",
          runScripts: "dangerously",
          virtualConsole,
          resources: {
            interceptors: [
              requestInterceptor((request) => {
                if (request.url.endsWith("/test.js")) {
                  const stream = new ReadableStream({
                    async start(controller) {
                      controller.enqueue(new TextEncoder().encode("window.x = "));
                      await delay(1);
                      controller.error(streamError);
                    },
                  });
                  return new Response(stream, {
                    headers: { "Content-Type": "application/javascript" },
                  });
                }
                return undefined;
              }),
            ],
          },
        });

        const element = dom.window.document.createElement("script");
        setUpLoadingAsserts(element);
        element.src = "/test.js";
        dom.window.document.body.appendChild(element);

        await assertError(element, virtualConsole);
        assert.equal(virtualConsole.resourceLoadingErrors[0].cause, streamError);
      });
    });
  });

  describe("abort handling", () => {
    it("should not dispatch the real request if aborted while async interceptor is pending", async () => {
      let requestDispatched = false;
      let resolveInterceptor;
      const interceptorPromise = new Promise((resolve) => {
        resolveInterceptor = resolve;
      });

      const dom = new JSDOM("", {
        url: "http://example.com/",
        resources: {
          interceptors: [
            requestInterceptor(async () => {
              await interceptorPromise;
              return undefined; // Pass through
            }),
            // Second interceptor to detect if dispatch happened
            requestInterceptor(() => {
              requestDispatched = true;
              return undefined;
            }),
          ],
        },
      });

      const xhr = new dom.window.XMLHttpRequest();
      xhr.open("GET", "/test");
      xhr.send();

      // Abort while the first interceptor is pending
      xhr.abort();

      // Now let the first interceptor complete
      resolveInterceptor();

      // Flush the promise chain - the .then() after fn() needs to run
      await setImmediate();

      // The second interceptor should not have been called
      assert.equal(requestDispatched, false, "Request should not have been dispatched after abort");
    });
  });
});

function recordResponseErrors(errors) {
  return (dispatch) => (options, handler) =>
    dispatch(options, {
      ...handler,
      onResponseError(controller, error) {
        errors.push(error);
        handler.onResponseError(controller, error);
      },
    });
}
