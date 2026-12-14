// start the program once all runtime modules are registered. Its module is in the page as base64
// text (a script element that is not run), or with `sloppy build --wasm-file` in a file beside
// the page, compiled while it downloads. Either is compiled off the main thread as the page loads,
// and nothing keeps the text or the bytes after: for a big game they are tens of megabytes.
if (typeof window === "undefined") { if (typeof sloppyWasm !== "undefined") sloppy.run(sloppyWasm); }   // (tools/runwasm.js)
else (() => {
  const el = document.getElementById("sloppy-wasm");
  if (!el) return;
  // (an error: in #log and as a `sloppy:error` event, runtime.js's report)
  const fail = (e, retry) => sloppy.report(sloppy.errorText(e), retry);
  window.addEventListener("error", (ev) => fail(ev.error || ev.message));
  // (while a download is tried again: a `sloppy:loading` event, its detail {state: "waiting" (for
  // the page to be visible and online) or "retrying", tries, loaded, total}, and "loading…" says so)
  const status = (s) => {
    if (!window.dispatchEvent(new CustomEvent("sloppy:loading", { detail: s, cancelable: true }))) return;
    const l = document.getElementById("sloppy-loading");
    if (l) l.textContent = "loading… " + (s.state === "waiting" ? "(waiting for the connection)" : "(trying again" + (s.total ? ", " + Math.floor(100 * s.loaded / s.total) + "%" : "") + ")");
  };
  const src = el.getAttribute("data-src");
  const load = () => {
    const code = src ? sloppyFetchModule(src, status) : sloppyCompileText(el);
    code.catch(() => {});                               // (reported once the page has loaded)
    return code;
  };
  const begin = (code) => code.then((m) => sloppy.run(m), (e) => fail(e, e && e.retry ? () => begin(load()) : null)).catch((e) => fail(e));
  const code = load();
  el.remove();
  window.addEventListener("load", () => begin(code));
})();
