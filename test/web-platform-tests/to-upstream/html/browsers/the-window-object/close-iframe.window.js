// META: title=Calling close() on an iframe
"use strict";

async_test((t) => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  t.add_cleanup(() => frame.remove());

  const child = frame.contentWindow;
  child.addEventListener(
    "message",
    t.step_func_done((e) => assert_equals(e.data, "ping")),
  );
  child.postMessage("ping", "*");
  child.close();
  window.close.call(child);
}, "Calling close() on an iframe leaves it able to receive a queued message");
