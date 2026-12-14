// Sloppy web runtime: instantiates the embedded wasm module and provides its imports.
"use strict";
// base64 text to bytes without an intermediate array of characters: Uint8Array.from(atob(s), f)
// builds one first, which for a 20 MB module leaves about 490 MB of garbage to collect later
const sloppyFromBase64 = (b64) => {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(b64);
  if (typeof atob !== "function") return new Uint8Array(Buffer.from(b64, "base64"));
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
// the page's module, compiled off the main thread (boot.js): from its base64 text in el, emptied
// at once (WebAssembly.compile copies the bytes, so neither the text nor they are kept), ...
const sloppyCompileText = (el) => {
  const b64 = el.textContent;
  el.textContent = "";
  return WebAssembly.compile(sloppyFromBase64(b64));
};
// ... or (sloppy build --wasm-file) from a file beside the page, compiled while it downloads
// (where the server does not say application/wasm, once it has come). A phone's connection drops
// now and then (a tower handoff, a tunnel): a download that fails is tried again once the page is
// visible and online, after a wait that grows to 8 s, and from the third try on goes on from the
// byte it stopped at (a Range request, which a browser makes without compression, so its offsets
// are the file's own; a server that answers 200 instead starts again from the start). It gives up
// after 6 tries in a row that bring no new bytes (or 30 in all), or at once on an error a retry
// cannot mend: a 4xx status (but 408 and 429) or a file that is not a module.
// status({state, tries, loaded, total}) hears of it: "waiting" (hidden or offline), "retrying".
// (The error it gives up with has .retry: a function that tries again from the bytes kept.)
const sloppyFetchModule = (src, status = () => {}) => {
  const page = typeof window !== "undefined";
  const name = src.split("?")[0];
  const bad = (r) => Object.assign(new Error("could not load " + name + ": " + r.status + " " + r.statusText), { status: r.status });
  const lasting = (e) => e instanceof WebAssembly.CompileError || (e && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429);
  const whole = () => fetch(src).then((r) => {
    if (!r.ok) throw bad(r);
    const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    return typeof WebAssembly.compileStreaming === "function" && type === "application/wasm"
      ? WebAssembly.compileStreaming(r) : r.arrayBuffer().then((b) => WebAssembly.compile(b));
  });
  if (page && location.protocol === "file:")
    return whole().catch(() => { throw new Error("this page loads its program from " + name + " beside it, which a browser does not let a page opened from disk do: put both on a web server (or, to try it, python3 -m http.server in their folder, then http://localhost:8000/), or build it without --wasm-file to have one page that works from disk"); });
  // the file from byte n on, into buf (total long); a 206 must start at n and say the same total
  let buf = null, n = 0, total = 0, resumable = true;
  const rest = async () => {
    const r = await fetch(src, { headers: { Range: "bytes=" + n + "-" } });
    if (!r.ok) throw bad(r);
    const enc = r.headers.get("content-encoding");
    const m = /^bytes (\d+)-\d+\/(\d+)$/.exec(r.headers.get("content-range") || "");
    if (r.status !== 206 || !m || (enc && enc !== "identity")) {
      resumable = false;                                  // (no ranges here: whole files from now on)
      buf = null; n = 0;
      if (r.status !== 206) return WebAssembly.compile(await r.arrayBuffer());
      throw new Error("the server answered a range request with a compressed or unmarked part");
    }
    if (Number(m[1]) !== n || (total && Number(m[2]) !== total)) { buf = null; n = 0; total = 0; throw new Error("the server sent another part of " + name + " than asked for (" + m[0] + ")"); }
    if (!buf) { total = Number(m[2]); buf = new Uint8Array(total); }
    const rd = r.body.getReader();
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      if (n + value.length > total) { buf = null; n = 0; total = 0; throw new Error(name + " is longer than the server said"); }
      buf.set(value, n);
      n += value.length;
    }
    if (n < total) throw new Error(name + " stopped at byte " + n + " of " + total);
    const b = buf;
    buf = null;
    return WebAssembly.compile(b);
  };
  const ready = () => new Promise((go) => {
    const check = () => {
      if (document.visibilityState === "hidden" || navigator.onLine === false) { status({ state: "waiting", tries, loaded: n, total }); return; }
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      go();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    check();
  });
  let tries = 0, stalls = 0;
  const attempt = () => {
    const was = n;
    tries++;
    return (tries <= 2 || !resumable ? whole() : rest()).catch((e) => {
      if (!page || lasting(e)) throw e;
      stalls = n > was ? 0 : stalls + 1;
      if (stalls >= 6 || tries >= 30)
        throw Object.assign(new Error("could not download " + name + ": the connection kept failing (" + String(e && e.message ? e.name + ": " + e.message : e) + ")"),
          { retry: () => { tries = n > 0 ? 2 : 0; stalls = 0; return attempt(); } });   // (bytes kept: going on from them)
      status({ state: "retrying", tries, loaded: n, total });
      return new Promise((go) => setTimeout(go, 1000 * 2 ** Math.min(Math.max(stalls - 1, 0), 3))).then(ready).then(attempt);
    });
  };
  return attempt();
};
const sloppy = (() => {
  const isNode = typeof window === "undefined";
  let mem = null, exports = null;
  const logEl = isNode ? null : document.getElementById("log");
  const dec = new TextDecoder(), enc = new TextEncoder();
  let pending = ["", ""];
  // a view of wasm memory, made again only when the memory grows (not one per call: garbage)
  let vbuf = null, vu8 = null;
  let fbuf = null, vf64 = null;
  const u8 = () => { const b = mem.buffer; if (b !== vbuf) { vbuf = b; vu8 = new Uint8Array(b); } return vu8; };
  const f64 = () => { const b = mem.buffer; if (b !== fbuf) { fbuf = b; vf64 = new Float64Array(b); } return vf64; };
  const str = (p, n) => dec.decode(u8().subarray(Number(p), Number(p) + Number(n)));
  function out(fd, text) {
    pending[fd - 1] += text;
    let i;
    while ((i = pending[fd - 1].indexOf("\n")) >= 0) {
      const line = pending[fd - 1].slice(0, i);
      pending[fd - 1] = pending[fd - 1].slice(i + 1);
      if (isNode) (fd === 2 ? process.stderr : process.stdout).write(line + "\n");
      else {
        (fd === 2 ? console.error : console.log)(line);
        if (logEl) { const d = document.createElement("div"); d.textContent = line; if (fd === 2) d.style.color = "#f77"; logEl.appendChild(d); }
      }
    }
  }
  class Exit extends Error { constructor(code) { super("exit " + code); this.code = code; } }
  // an error, written to #log and sent as a `sloppy:error` event on window, its detail the text: a
  // page whose own overlay hides #log calls preventDefault() on it to show it itself. When the
  // module could not be downloaded the event's retry() loads it again (#log has a button for it)
  function report(text, retry = null) {
    const ev = new CustomEvent("sloppy:error", { detail: text, cancelable: true });
    ev.retry = retry;
    if (!window.dispatchEvent(ev) || !logEl) return;
    logEl.style.display = "block";
    logEl.append("error: " + text + "\n");
    if (!retry) return;
    const b = document.createElement("button");
    b.textContent = "try again";
    b.onclick = () => { b.remove(); retry(); };
    logEl.append(b, "\n");
  }
  // an error to show: its message and where it was (Firefox's and Safari's stacks leave the
  // message out; Chrome's start with it)
  const errorText = (e) => {
    if (!e || !e.stack) return String(e);
    const m = String(e);
    return e.stack.includes(m) ? e.stack : m + "\n" + e.stack;
  };
  // a panic's call trace, as a native program prints it: the wasm frames of the browser's (or
  // node's) stack, found in the module's "sloppy_lines" section (compiler/wasm.jo: where the
  // program's own calls are). Browsers that give no offsets (Safari) show only the message.
  let wmod = null, callAt = null;
  function readLines() {
    const m = new Map();
    const secs = wmod ? WebAssembly.Module.customSections(wmod, "sloppy_lines") : [];
    if (!secs.length) return m;
    const b = new Uint8Array(secs[0]);
    let i = 0;
    const num = () => { let x = 0, sh = 0, c; do { c = b[i++]; x += (c & 127) * 2 ** sh; sh += 7; } while (c & 128); return x; };
    const strs = () => { const n = num(), a = []; for (let k = 0; k < n; k++) { const l = num(); a.push(dec.decode(b.subarray(i, i + l))); i += l; } return a; };
    const fileNames = strs(), fnNames = strs();
    let at = 0;
    for (let n = num(); n > 0; n--) { at += num(); const f = num(), line = num(), fn = num(); m.set(at, [fileNames[f], line, fnNames[fn]]); }
    return m;
  }
  const fnShown = (s) => s.startsWith("init_") ? "the top level of " + s.slice(5) : s === "lambda" ? "a function literal"
    : s === "op_index" ? "[] (indexing)" : s === "op_set" ? "[]= (indexing)" : s.startsWith("op_") ? "an operator (" + s.slice(3) + ")" : s;
  // (st: the stack of an error caught, else the panic's own)
  function panicTrace(st0) {
    let st = st0 || "";
    const lim = Error.stackTraceLimit;
    if (!st0) { try { Error.stackTraceLimit = 64; st = new Error().stack || ""; } catch (e) {} }
    Error.stackTraceLimit = lim;
    if (!callAt) callAt = readLines();
    // (the same call over and over, one line)
    let shown = 0, lastFn = "", last = "", times = 0;
    const put = () => {
      if (!last) return;
      out(2, (shown === 0 ? "    in " : "    called from ") + last + (times > 1 ? " (" + times + " times)" : "") + "\n");
      shown++;
      last = "";
    };
    for (const m of st.matchAll(/wasm-function\[\d+\]:0x([0-9a-f]+)/g)) {
      const e = callAt.get(parseInt(m[1], 16));
      if (!e) continue;
      const line = fnShown(e[2]) + " (" + e[0] + ":" + e[1] + ")";
      if (line === last) { times++; continue; }
      put();
      if (shown === 24) { out(2, "    ... and more\n"); lastFn = ""; break; }
      last = line;
      times = 1;
      lastFn = e[2];
    }
    put();
    // (the page calls update and draw each frame)
    if (lastFn === "update" || lastFn === "draw") out(2, "    called by the game loop, each frame\n");
  }
  // the browser's own stack running out (its RangeError; Firefox's InternalError, "too much
  // recursion"), told as a native program's stack overflow is: then it is a panic's exit
  const overflowExit = (e) => {
    if (!(e instanceof Error) || !/call stack|too much recursion/i.test(e.message)) return e;
    out(2, "panic: stack overflow (a web page's stack holds some 10,000 calls: a function that calls itself without end? Recursion this deep wants a loop instead, with an array as its stack if it needs one)\n");
    panicTrace(e.stack || "");
    return new Exit(101);
  };
  // ---- tasks (lib/std/task.jo): each on a stack of the browser's, paused and resumed by JSPI ----
  // A task that waits gives way through a suspending import: its shadow stack's pointer is kept,
  // and the next task starts (through the promising __task_entry) or goes on (its promise
  // resolved) in a microtask. Between them, and while all wait, the pointer is below the frames
  // main has paused (or at the stack's top), where the page's frames and events run.
  const jspi = typeof WebAssembly.Suspending === "function" && typeof WebAssembly.promising === "function";
  // (the stack's end, __sp_lim, goes with its pointer: a frame below it is a stack overflow)
  const tk = { sps: new Map(), lims: new Map(), res: new Map(), base: 0, entry: null, timer: null, dead: false, on: false };
  const tkSp = () => exports.__sp;
  const tkIdle = () => tk.sps.has(0) ? tk.sps.get(0) : tk.base;
  const tkToIdle = () => { tkSp().value = tkIdle(); exports.__sp_lim.value = stk.lim; };
  // (the task's promise: it goes on once resolved)
  function tkPause(me) {
    me = Number(me);
    tk.sps.set(me, tkSp().value);
    tk.lims.set(me, exports.__sp_lim.value);
    const p = new Promise((r) => tk.res.set(me, r));
    tkToIdle();
    return p;
  }
  function tkGo(to, fresh, top, lo) {
    if (tk.dead) return;
    to = Number(to);
    if (fresh) {
      tkSp().value = Number(top);
      exports.__sp_lim.value = Number(lo);
      // (once it has ended and returned: the stack pointer back where the page's frames and
      // events run, below the frames main has paused)
      tk.entry(BigInt(to)).then(() => { if (!tk.dead) tkToIdle(); }).catch(taskFatal);
    } else {
      const r = tk.res.get(to);
      tk.res.delete(to);
      if (r) r();
    }
  }
  function tkArm(ms) {
    if (tk.timer !== null) clearTimeout(tk.timer);
    tk.timer = null;
    if (ms < 0 || tk.dead) return;
    tk.timer = setTimeout(() => {
      tk.timer = null;
      if (tk.dead) return;
      try { exports.__task_tick(); } catch (e) { taskFatal(e); }
    }, ms);
  }
  // (the network has something, a fetch's answer or a WebSocket's message: the tasks waiting for it
  // look again, at a tick soon)
  function tkNet() { if (tk.on && !tk.dead) tkArm(0); }
  const noJspi = () => { throw new Error("this browser cannot pause WebAssembly code (JSPI), which the program's tasks need: Chrome and Edge 137 or later have it, Firefox and Safari in their newest versions"); };
  // A task that has ended is not paused: the import returns at once, and the task returns from
  // __task_entry, which lets go of its stack (paused for good, it would be kept)
  const tkImports = jspi ? {
    __wasm_task_switch: new WebAssembly.Suspending((from, to, fresh, top, ended, lo) => {
      queueMicrotask(() => tkGo(to, fresh, top, lo));
      if (ended) return 0;
      return tkPause(from);
    }),
    __wasm_task_idle: new WebAssembly.Suspending((me, ms, ended) => {
      tkArm(Number(ms));
      if (ended) return 0;
      return tkPause(me);
    }),
  } : { __wasm_task_switch: noJspi, __wasm_task_idle: noJspi };
  Object.assign(tkImports, {
    __wasm_task_resumed: (me) => {
      me = Number(me);
      if (tk.sps.has(me)) {
        tkSp().value = tk.sps.get(me);
        exports.__sp_lim.value = tk.lims.get(me);
        tk.sps.delete(me);
        tk.lims.delete(me);
      }
    },
    __wasm_task_kick: (to, fresh, top, lo) => { queueMicrotask(() => tkGo(to, fresh, top, lo)); },
    __wasm_task_timer: (ms) => tkArm(Number(ms)),
  });
  // (a panic or exit() in a task, or in a frame or main that a task paused: the program ends)
  function taskFatal(e0) {
    if (tk.dead) return;
    tk.dead = true;
    if (tk.timer !== null) clearTimeout(tk.timer);
    const e = overflowExit(e0);
    flush();
    if (e instanceof Exit) {
      if (isNode) process.exitCode = e.code;
      else if (e.code !== 0 && logEl) logEl.style.display = "block";
      return;
    }
    if (isNode) { console.error(e.stack || e); process.exitCode = 101; }
    else {
      report(errorText(e));
    }
  }
  // (the main stack's end and size; a task's stack, lib/std/task.jo's __WASM_TASK_STACK)
  const stk = { lim: 0, size: 0, task: 64 * 1024 };
  const sockets = [];
  const rtcs = [];
  const fetches = [];
  let rtcMissing = -1;
  const env = {
    __wasm_write: (fd, p, n) => out(Number(fd), str(p, n)),
    __wasm_exit: (code) => { if (Number(code) === 101) panicTrace(); throw new Exit(Number(code)); },
    // (a function's frame is bigger than what is left of the stack: compiler/wasm.jo checks
    // before it takes any, so nothing past the stack's end, the program's globals, is written)
    __wasm_stack_overflow: (need) => {
      const lim = exports.__sp_lim.value, task = lim !== stk.lim;
      const room = exports.__sp.value - lim;
      const kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1).replace(/\.0$/, "") + " MiB" : Math.round(n / 1024) + " KiB";
      const by = (n) => Number(n).toLocaleString("en-US") + " bytes";
      out(2, "panic: stack overflow: a call needs " + by(need) + " of the stack, and " + by(room) + " of " +
        (task ? "the task's " + kb(stk.task) : "its " + kb(stk.size)) + " are left (a function that calls itself without end? " +
        "Or big values in local variables: a struct or a fixed-size array takes its whole size on the stack, an array (T[]) keeps its elements on the heap)\n");
      panicTrace();
      throw new Exit(101);
    },
    __wasm_now_at: (p) => { f64()[p >> 3] = performance.now(); },
    // (a timer that cannot run while the program does: how long since it last could)
    __wasm_busy: () => isNode ? 0 : performance.now() - lastBreak,
    __wasm_clock: () => Date.now(),
    __wasm_tz: (ms) => -new Date(ms).getTimezoneOffset() * 60,
    __wasm_grow: (n) => BigInt(mem.grow(Number(n))),
    // environment variables: the page's URL parameters (?SLOPPY_STATS=1, or ?stats)
    __wasm_env: (np, nn, op, cap) => {
      const name = str(np, nn);
      let v = null;
      if (isNode) v = process.env[name] ?? null;
      else {
        const q = new URLSearchParams(location.search);
        let key = name;
        v = q.get(name);
        if (v === null && name.startsWith("SLOPPY_")) { key = name.slice(7).toLowerCase(); v = q.get(key); }
        // (a parameter written in other letters: ?join= for env("JOIN"))
        if (v === null) for (const [k, x] of q) if (k.toLowerCase() === name.toLowerCase()) { key = k; v = x; break; }
        // (?stats alone is on; ?STUN= with its = is the empty text)
        if (v === "" && !location.search.includes(key + "=")) v = "1";
      }
      if (v === null) return -1n;
      return give(enc.encode(v), op, cap);
    },
    // files: the page's own (sloppy.files: path -> Uint8Array), or under node the real ones
    // standard input: node's own; in a page, a box asking for a line (the answer is shown in the
    // output too, after what the program printed); cancelling it ends the input
    __wasm_read_stdin: (p, n) => {
      if (stdin.length === 0) {
        if (isNode) {
          if (!nodeFs) return -1n;
          const b = new Uint8Array(65536);
          let r = 0;
          try { r = nodeFs.readSync(0, b, 0, b.length, null); } catch (e) { return -1n; }
          if (r <= 0) return 0n;
          stdin = b.subarray(0, r);
        } else {
          if (typeof window.prompt !== "function") return -1n;
          const asked = pending[0];
          let t = null;
          try { t = window.prompt(asked.length > 0 ? asked : "Input:", ""); } catch (e) { t = null; }
          if (t === null) return 0n;
          out(1, t + "\n");
          stdin = enc.encode(t + "\n");
        }
      }
      const k = Math.min(stdin.length, Number(n));
      u8().set(stdin.subarray(0, k), Number(p));
      stdin = stdin.subarray(k);
      return BigInt(k);
    },
    __wasm_read_file: (pp, pn, op, cap) => {
      const d = readFile(str(pp, pn));
      return d === null ? -1n : give(d, op, cap);
    },
    __wasm_write_file: (pp, pn, dp, dn) => {
      const path = str(pp, pn), d = u8().slice(Number(dp), Number(dp) + Number(dn));
      if (nodeFs) { try { nodeFs.writeFileSync(path, d); return 1n; } catch (e) { return 0n; } }
      files[path] = d;
      return 1n;
    },
    __wasm_mkdir: (pp, pn) => {
      const path = str(pp, pn).replace(/\/+$/, "");
      if (nodeFs) { try { nodeFs.mkdirSync(path); return 1n; } catch (e) { return 0n; } }
      dirs.add(path);
      return 1n;
    },
    // (lib/crypto.jo's random_bytes)
    __wasm_random: (p, n) => {
      const b = u8().subarray(Number(p), Number(p) + Number(n));
      for (let i = 0; i < b.length; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(i + 65536, b.length)));
    },
    __wasm_page_url: (op, cap) => (typeof location === "undefined" ? 0n : give(enc.encode(location.origin + location.pathname), op, cap)),
    __wasm_download: (pp, pn, np, nn) => {
      const path = str(pp, pn), d = readFile(path);
      if (d === null) return 0n;
      if (nodeFs || typeof document === "undefined") return 1n;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([d]));
      a.download = Number(nn) > 0 ? str(np, nn) : path.split("/").pop();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      return 1n;
    },
    __wasm_list_dir: (pp, pn, op, cap) => {
      const path = str(pp, pn).replace(/\/+$/, "");
      let names = null;
      if (nodeFs) { try { names = nodeFs.readdirSync(path); } catch (e) { names = null; } }
      else {
        const seen = new Set();
        for (const f of Object.keys(files)) if (f.startsWith(path + "/")) seen.add(f.slice(path.length + 1).split("/")[0]);
        names = seen.size > 0 || dirs.has(path) ? [...seen] : null;
      }
      return names === null ? -1n : give(enc.encode(names.join("\n")), op, cap);
    },
    // data kept between runs (lib/std/save.jo): the browser's storage for the page, or under
    // node files in $SLOPPY_SAVE_DIR (else the system's temporary directory)
    __wasm_save_set: (kp, kn, dp, dn) => {
      const key = str(kp, kn);
      // (a length below 0: delete what is kept under key)
      if (Number(dn) < 0) {
        try {
          if (nodeFs) { if (nodeFs.existsSync(saveFile(key))) nodeFs.unlinkSync(saveFile(key)); else return 0n; }
          else { if (localStorage.getItem("sloppy:" + key) === null) return 0n; localStorage.removeItem("sloppy:" + key); }
          return 1n;
        } catch (e) { return 0n; }
      }
      const d = u8().slice(Number(dp), Number(dp) + Number(dn));
      try {
        if (nodeFs) {
          const p = saveFile(key);
          nodeFs.mkdirSync(p.slice(0, p.lastIndexOf("/")), { recursive: true });
          nodeFs.writeFileSync(p, d);
        } else {
          let s = "";
          for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode.apply(null, d.subarray(i, i + 8192));
          localStorage.setItem("sloppy:" + key, btoa(s));
        }
        return 1n;
      } catch (e) { return 0n; }
    },
    // WebSockets (lib/net.jo): poll gives -1 (nothing now), -2 (opened), -3 (closed), or a
    // message's length (written at out when it fits in cap)
    __wasm_ws_open: (p, n) => {
      try {
        const url = str(p, n);
        // (an https page may not open ws:// to another machine: -4, to say why)
        if (typeof location !== "undefined" && location.protocol === "https:" && url.startsWith("ws://")) {
          const h = url.slice(5).split(/[:/]/)[0];
          if (h !== "localhost" && h !== "127.0.0.1" && h !== "[::1]") return -4n;
        }
        const ws = new WebSocket(url);
        ws.binaryType = "arraybuffer";
        const s = { ws, q: [] };
        ws.onopen = () => { s.q.push("open"); tkNet(); };
        ws.onmessage = (e) => { s.q.push(typeof e.data === "string" ? enc.encode(e.data) : new Uint8Array(e.data)); tkNet(); };
        ws.onerror = () => { s.q.push("close"); tkNet(); };
        ws.onclose = (e) => { s.code = e.code; s.reason = e.reason; s.q.push("close"); tkNet(); };
        sockets.push(s);
        return BigInt(sockets.length - 1);
      } catch (e) { return -1n; }
    },
    __wasm_ws_send: (id, p, n) => {
      const s = sockets[Number(id)];
      if (s && s.ws.readyState === 1) s.ws.send(u8().subarray(Number(p), Number(p) + Number(n)));
    },
    __wasm_ws_send_text: (id, p, n) => {
      const s = sockets[Number(id)];
      if (s && s.ws.readyState === 1) s.ws.send(dec.decode(u8().subarray(Number(p), Number(p) + Number(n))));
    },
    __wasm_ws_poll: (id, op, cap) => {
      const s = sockets[Number(id)];
      if (!s || s.q.length === 0) return -1n;
      const x = s.q[0];
      if (x === "open") { s.q.shift(); return -2n; }
      if (x === "close") return -3n;
      if (x.length > Number(cap)) return BigInt(x.length);
      s.q.shift();
      u8().set(x, Number(op));
      return BigInt(x.length);
    },
    __wasm_ws_close: (id, code, p, n) => {
      const s = sockets[Number(id)];
      if (!s) return;
      // (a browser takes 1000 and 3000-4999 only: another code closes with none)
      try { s.ws.close(Number(code), str(p, n)); } catch (e) { s.ws.close(); }
    },
    // the close's code and reason, once poll has given -3: the reason written at out (up to cap
    // bytes), and code * 65536 + its length given (0 while the close event has not come)
    __wasm_ws_why: (id, out, cap) => {
      const s = sockets[Number(id)];
      if (!s || !s.code) return 0n;
      const b = enc.encode(s.reason || "").subarray(0, Number(cap));
      u8().set(b, Number(out));
      return BigInt(s.code * 65536 + b.length);
    },
    // net.fetch_start: the browser's fetch; poll gives "status\r\nheaders\r\n\r\nbody" once it has
    // come (-1 before; its size, when that is more than cap: called again with room), or "0\r\nwhy"
    __wasm_fetch_start: (up, un, mp, mn, hp, hn, bp, bn, waitMs, follow) => {
      const f = { done: null, abort: new AbortController(), timer: null, active: true, got: -1, total: -1 };
      const finish = (data) => {
        if (!f.active) return;
        f.active = false;
        clearTimeout(f.timer);
        f.done = data;
        tkNet();
      };
      const fail = (why) => finish(enc.encode("0\r\n" + why));
      try {
        const method = str(mp, mn), headers = new Headers(JSON.parse(str(hp, hn)));
        if (Number(bn) > 0 && (method === "GET" || method === "HEAD")) throw new Error("a browser forbids a body on GET or HEAD; use another method");
        const body = method === "GET" || method === "HEAD" ? undefined : u8().slice(Number(bp), Number(bp) + Number(bn));
        if (body && (body.length || ["POST", "PUT", "PATCH"].includes(method)) && !headers.has("content-type")) {
          const text = str(bp, bn).trimStart();
          headers.set("content-type", text.startsWith("{") || text.startsWith("[") ? "application/json" : "text/plain; charset=utf-8");
        }
        const url = str(up, un);
        // The browser enforces CORS, forbidden headers and its own cookie policy.
        f.timer = setTimeout(() => { fail("no answer in " + Number(waitMs) / 1000 + " seconds (browser fetch timed out)"); f.abort.abort(); }, Math.max(0, Math.min(Number(waitMs), 2147483647)));
        fetch(url, { method, headers, body, redirect: Number(follow) ? "follow" : "manual", signal: f.abort.signal }).then(async (r) => {
          if (!f.active) return;
          if (r.type === "opaqueredirect") { fail("the browser hides redirect replies with follow = false (status, Location and cookies are not exposed); use follow = true or fetch from a native program"); return; }
          const length = r.headers.get("content-length");
          f.total = length === null ? -1 : Number(length);
          if (!Number.isSafeInteger(f.total) || f.total < 0) f.total = -1;
          const chunks = [];
          f.got = 0;
          if (r.body && r.body.getReader) {
            const reader = r.body.getReader();
            try {
              while (f.active) {
                const { done, value } = await reader.read();
                if (done) break;
                if (!f.active) return;
                chunks.push(value);
                f.got += value.length;
                tkNet();
              }
            } finally { reader.releaseLock(); }
          } else {
            const b = new Uint8Array(await r.arrayBuffer());
            chunks.push(b);
            f.got = b.length;
          }
          if (!f.active) return;
          const fields = [...r.headers].map(([k, v]) => k + ": " + v).join("\r\n");
          const head = enc.encode(r.status + " " + r.statusText + "\r\n" + (fields ? fields + "\r\n" : "") + "\r\n");
          const data = new Uint8Array(head.length + f.got);
          data.set(head);
          let at = head.length;
          for (const b of chunks) { data.set(b, at); at += b.length; }
          finish(data);
        }).catch((e) => fail("the browser could not fetch it (" + e.message + "; check the server and whether it allows this page's site: CORS)"));
      } catch (e) { fail("the browser would not fetch it (" + e.message + ")"); }
      let id = fetches.indexOf(null);
      if (id < 0) id = fetches.length;
      fetches[id] = f;
      return BigInt(id);
    },
    __wasm_fetch_progress: (id, total) => {
      const f = fetches[Number(id)];
      return BigInt(f ? (Number(total) ? f.total : f.got) : -1);
    },
    __wasm_fetch_poll: (id, op, cap) => {
      const f = fetches[Number(id)];
      if (!f || !f.done) return -1n;
      if (f.done.length > Number(cap)) return BigInt(f.done.length);
      u8().set(f.done, Number(op));
      const n = f.done.length;
      fetches[Number(id)] = null;
      return BigInt(n);
    },
    __wasm_fetch_cancel: (id) => {
      const f = fetches[Number(id)];
      if (f) { f.active = false; clearTimeout(f.timer); f.abort.abort(); }
      fetches[Number(id)] = null;
    },
    // WebRTC data channels between pages (lib/netplay.jo): unordered and never resent, like UDP.
    // The offer, answer and candidates travel through the game's relay: signal_out gives the
    // next one to send (-1: none), signal_in takes one from the other side. poll is as for WebSockets.
    __wasm_rtc_new: (init, sp, sn) => {
      try {
        const stun = str(sp, sn).split(" ").filter((u) => u);
        const pc = new RTCPeerConnection({ iceServers: stun.map((u) => ({ urls: u })) });
        const r = { pc, dc: null, q: [], sig: [], early: [], ready: false };
          const setup = (dc) => {
          r.dc = dc;
          dc.binaryType = "arraybuffer";
          dc.onopen = () => { r.q.push("open"); tkNet(); };
          dc.onmessage = (e) => { r.q.push(typeof e.data === "string" ? enc.encode(e.data) : new Uint8Array(e.data)); tkNet(); };
          dc.onclose = () => { r.q.push("close"); tkNet(); };
        };
        pc.onicecandidate = (e) => { if (e.candidate) r.sig.push(JSON.stringify({ c: e.candidate })); };
        if (Number(init)) {
          setup(pc.createDataChannel("sloppy", { ordered: false, maxRetransmits: 0 }));
          pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => r.sig.push(JSON.stringify({ d: pc.localDescription })));
        } else pc.ondatachannel = (e) => setup(e.channel);
        rtcs.push(r);
        return BigInt(rtcs.length - 1);
      } catch (e) { return -1n; }
    },
    __wasm_rtc_signal_in: (id, p, n) => {
      const r = rtcs[Number(id)];
      if (!r) return;
      let m;
      try { m = JSON.parse(str(p, n)); } catch (e) { return; }
      const pc = r.pc;
      if (m.d) {
        pc.setRemoteDescription(m.d).then(() => {
          r.ready = true;
          for (const c of r.early) pc.addIceCandidate(c).catch(() => {});
          r.early = [];
          if (m.d.type === "offer")
            return pc.createAnswer().then((a) => pc.setLocalDescription(a)).then(() => r.sig.push(JSON.stringify({ d: pc.localDescription })));
        }).catch(() => r.q.push("close"));
      } else if (m.c) {
        if (r.ready) pc.addIceCandidate(m.c).catch(() => {});
        else r.early.push(m.c);
      }
    },
    __wasm_rtc_signal_out: (id, op, cap) => {
      const r = rtcs[Number(id)];
      if (!r || r.sig.length === 0) return -1n;
      const b = enc.encode(r.sig[0]);
      if (b.length <= Number(cap)) r.sig.shift();
      return give(b, op, cap);
    },
    __wasm_rtc_send: (id, p, n) => {
      const r = rtcs[Number(id)];
      if (r && r.dc && r.dc.readyState === "open") { try { r.dc.send(u8().subarray(Number(p), Number(p) + Number(n))); } catch (e) {} }
    },
    __wasm_rtc_poll: (id, op, cap) => {
      const r = rtcs[Number(id)];
      if (!r || r.q.length === 0) return -1n;
      const x = r.q[0];
      if (x === "open") { r.q.shift(); return -2n; }
      if (x === "close") return -3n;
      if (x.length > Number(cap)) return BigInt(x.length);
      r.q.shift();
      u8().set(x, Number(op));
      return BigInt(x.length);
    },
    __wasm_rtc_close: (id) => { const r = rtcs[Number(id)]; if (r) { try { if (r.pc) r.pc.close(); } catch (e) {} rtcs[Number(id)] = null; } },
    // invite codes (lib/net.jo's invite and join_invite): a whole description once ICE has
    // gathered (no trickling: the code carries every candidate), and the data channel as above
    __wasm_rtc_invite: (reliable, sp, sn) => rtcNew(str(sp, sn), Number(reliable) ? {} : { ordered: false, maxRetransmits: 0 }, null),
    __wasm_rtc_join: (sp, sn, op, on) => rtcNew(str(sp, sn), null, str(op, on)),
    __wasm_rtc_local: (id, op, cap) => {
      const r = rtcs[Number(id)];
      if (!r || !r.local) return -1n;
      return give(enc.encode(r.local), op, cap);
    },
    __wasm_rtc_answer: (id, p, n) => {
      const r = rtcs[Number(id)];
      if (r && r.pc) r.pc.setRemoteDescription({ type: "answer", sdp: str(p, n) }).catch(() => r.q.push("close"));
    },
    // whether this browser has WebRTC: 0 it has, 1 not (Firefox: media.peerconnection.enabled is
    // off), 2 not (another browser; or one that has it, turned off)
    __wasm_rtc_missing: () => {
      if (rtcMissing < 0) {
        let ok = typeof RTCPeerConnection === "function";
        if (ok) { try { new RTCPeerConnection().close(); } catch (e) { ok = false; } }
        rtcMissing = ok ? 0 : typeof navigator !== "undefined" && /Firefox\//.test(navigator.userAgent) ? 1 : 2;
      }
      return BigInt(rtcMissing);
    },
    __wasm_rtcp_send: (id, p, n) => env.__wasm_rtc_send(id, p, n),
    __wasm_rtcp_poll: (id, op, cap) => env.__wasm_rtc_poll(id, op, cap),
    __wasm_rtcp_close: (id) => env.__wasm_rtc_close(id),
    // (the bytes the data channel holds, not sent yet: net.backlog)
    __wasm_rtcp_buffered: (id) => { const r = rtcs[Number(id)]; return BigInt(r && r.dc ? r.dc.bufferedAmount : 0); },
    // (net.route: 1 straight between the two, 2 through a TURN server, 0 not known yet; from the
    // connection's statistics, asked again every 2 seconds, the answer coming a moment later)
    __wasm_rtcp_route: (id) => {
      const r = rtcs[Number(id)];
      if (!r || !r.pc || typeof r.pc.getStats !== "function") return 0n;
      const now = performance.now();
      if (!r.routeAt || now - r.routeAt > 2000) {
        r.routeAt = now;
        r.pc.getStats().then((st) => {
          let pair = null;
          st.forEach((s) => { if (s.type === "transport" && s.selectedCandidatePairId) pair = st.get(s.selectedCandidatePairId) || pair; });
          if (!pair) st.forEach((s) => { if (!pair && s.type === "candidate-pair" && s.state === "succeeded" && (s.selected || s.nominated)) pair = s; });
          if (!pair) return;
          const l = st.get(pair.localCandidateId), m = st.get(pair.remoteCandidateId);
          r.route = (l && l.candidateType === "relay") || (m && m.candidateType === "relay") ? 2 : 1;
        }).catch(() => {});
      }
      return BigInt(r.route || 0);
    },
    __wasm_save_get: (kp, kn, op, cap) => {
      const key = str(kp, kn);
      let d = null;
      try {
        if (nodeFs) d = new Uint8Array(nodeFs.readFileSync(saveFile(key)));
        else {
          const s = localStorage.getItem("sloppy:" + key);
          if (s !== null) d = sloppyFromBase64(s);
        }
      } catch (e) { d = null; }
      return d === null ? -1n : give(d, op, cap);
    },
    __wasm_args: (op, cap) => give(enc.encode(args.join("\0")), op, cap),
  };
  // a peer connection for an invite code: offering (channel options given) or answering an offer;
  // r.local is its whole description once its candidates are gathered (or after 3 seconds)
  // (?SLOPPY_RTC_RELAY_ONLY=1, for trying the TURN path: only relayed candidates)
  const rtcRelayOnly = typeof location !== "undefined" && new URLSearchParams(location.search).get("SLOPPY_RTC_RELAY_ONLY") === "1";
  function rtcNew(stun, channel, offer) {
    try {
      // (one server a line; a TURN server's user and password after it, between tabs)
      const servers = stun.split("\n").filter((u) => u).map((u) => { const f = u.split("\t"); return f.length === 3 ? { urls: f[0], username: f[1], credential: f[2] } : { urls: f[0] }; });
      const cfg = { iceServers: servers, iceTransportPolicy: rtcRelayOnly ? "relay" : "all" };
      const r = { pc: null, dc: null, q: [], sig: [], early: [], ready: true, local: "", open: false, cert: null, ufrag: "", pwd: "", since: Date.now(), failedAt: 0 };
      const setup = (dc) => {
        r.dc = dc;
        dc.binaryType = "arraybuffer";
        dc.onopen = () => { r.open = true; r.q.push("open"); tkNet(); };
        dc.onmessage = (e) => { r.q.push(typeof e.data === "string" ? enc.encode(e.data) : new Uint8Array(e.data)); tkNet(); };
        dc.onclose = () => { if (r.open) { r.q.push("close"); tkNet(); } };
      };
      // A failure before the channel opened is waited out: the other player may still be
      // pasting the reply in. A joining page whose checks no one answered: Chrome's says failed
      // but goes on trying (its ICE only disconnected), and connects once the inviter answers;
      // Firefox's ICE gives up for good after some seconds, so it starts again, with the same
      // certificate, ICE name and password (what its reply code says), and the inviter, once it
      // has the reply, finds it by its checks. An inviter failed for 20 s is done. After 10
      // minutes, or a failure once open, it is over.
      const restart = () => {
        const old = r.pc;
        r.pc = null;
        try { old.close(); } catch (e) {}
        make().catch(() => r.q.push("close"));
      };
      const watch = (pc) => {
        const state = () => {
          if (r.pc !== pc) return;
          const failed = pc.connectionState === "failed" || pc.iceConnectionState === "failed";
          if (!failed) { r.failedAt = 0; return; }
          if (r.open || Date.now() - r.since > 600000) { r.q.push("close"); return; }
          if (!channel) {
            if (pc.iceConnectionState === "failed") restart();
            return;
          }
          if (!r.failedAt) {
            r.failedAt = Date.now();
            setTimeout(() => { if (r.pc === pc && r.failedAt && !r.open) r.q.push("close"); }, 20000);
          }
        };
        pc.onconnectionstatechange = state;
        pc.oniceconnectionstatechange = state;
      };
      const make = async () => {
        if (!r.cert) r.cert = await RTCPeerConnection.generateCertificate({ name: "ECDSA", namedCurve: "P-256" });
        const pc = new RTCPeerConnection({ ...cfg, certificates: [r.cert] });
        r.pc = pc;
        watch(pc);
        if (channel) {
          setup(pc.createDataChannel("sloppy", channel));
          await pc.setLocalDescription(await pc.createOffer());
        } else {
          pc.ondatachannel = (e) => setup(e.channel);
          await pc.setRemoteDescription({ type: "offer", sdp: offer });
          let a = await pc.createAnswer();
          // (started again: the ICE name and password of the first, which the reply code holds)
          if (r.ufrag) a = { type: "answer", sdp: a.sdp.replace(/a=ice-ufrag:.*/g, "a=ice-ufrag:" + r.ufrag).replace(/a=ice-pwd:.*/g, "a=ice-pwd:" + r.pwd) };
          await pc.setLocalDescription(a);
          if (!r.ufrag) {
            const sdp = pc.localDescription.sdp;
            r.ufrag = (/a=ice-ufrag:(\S+)/.exec(sdp) || [])[1] || "";
            r.pwd = (/a=ice-pwd:(\S+)/.exec(sdp) || [])[1] || "";
          }
        }
        return pc;
      };
      const gathered = (pc) => new Promise((done) => {
        if (pc.iceGatheringState === "complete") return done();
        pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") done(); });
        setTimeout(done, 3000);
      });
      make().then((pc) => gathered(pc).then(() => { r.local = pc.localDescription.sdp; })).catch(() => r.q.push("close"));
      rtcs.push(r);
      return BigInt(rtcs.length - 1);
    } catch (e) { return -1n; }
  }
  // (copy bytes to a buffer in wasm memory; the size there is the length needed)
  function give(b, op, cap) {
    u8().set(b.length <= Number(cap) ? b : b.subarray(0, Number(cap)), Number(op));
    return BigInt(b.length);
  }
  const files = {};
  const dirs = new Set();          // (a page's directories made with no file in them yet)
  let stdin = new Uint8Array(0);
  let lastBreak = typeof performance !== "undefined" ? performance.now() : 0;
  if (!isNode) setInterval(() => { lastBreak = performance.now(); }, 200);
  const nodeFs = isNode && typeof sloppyFs !== "undefined" ? sloppyFs : null;
  let args = isNode && typeof sloppyArgs !== "undefined" ? sloppyArgs : ["page"];
  function saveFile(key) {
    const dir = (typeof process !== "undefined" && process.env.SLOPPY_SAVE_DIR) || "/tmp/sloppy-save";
    return dir + "/" + key;
  }
  function readFile(path) {
    if (nodeFs) { try { return new Uint8Array(nodeFs.readFileSync(path)); } catch (e) { return null; } }
    return files[path] ?? null;
  }
  const extra = [];   // modules (graphics, audio, input) register their imports here
  // (promises a page's own JavaScript gives sloppy.beforeRun: the program starts once all are
  // done, and the module has come)
  const waits = [];
  // the program: its module's bytes, the module compiled (WebAssembly.Module), or a promise of
  // either (boot.js gives the page's module, compiling while the page loads)
  function run(code) {
    if (code && typeof code.then === "function") return code.then(run);
    Object.assign(env, tkImports);
    for (const f of extra) Object.assign(env, f.imports(() => mem, () => exports));
    const imports = { env: new Proxy(env, {
      get: (t, k) => k in t ? t[k] : (() => { throw new Error("missing import: " + String(k)); }) }) };
    if (code instanceof WebAssembly.Module) {
      wmod = code;
      if (isNode) return start(new WebAssembly.Instance(wmod, imports));
      return WebAssembly.instantiate(wmod, imports).then(start);
    }
    // (a page compiles a big module off the main thread: Chrome refuses to do it on it above 8 MB,
    // as a big program with its files embedded is)
    if (!isNode && code.length > 4000000) {
      return WebAssembly.instantiate(code, imports).then((r) => { wmod = r.module; return start(r.instance); });
    }
    wmod = new WebAssembly.Module(code);
    return start(new WebAssembly.Instance(wmod, imports));
  }
  function start(inst) {
    // (the page's "loading…", shown while it came)
    if (!isNode) { const l = document.getElementById("sloppy-loading"); if (l) l.remove(); }
    exports = inst.exports;
    mem = exports.memory;
    stk.lim = exports.__sp_lim.value;
    stk.size = exports.__sp.value - stk.lim;
    // (a program with tasks: main runs where a task can pause it, as each frame does)
    if (exports.__task_entry && jspi) {
      tk.on = true;
      tk.base = exports.__sp.value;
      tk.entry = WebAssembly.promising(exports.__task_entry);
      return WebAssembly.promising(exports.__start)().then(() => {
        if (tk.dead) return;
        try { for (const f of extra) if (f.start) f.start(exports); } catch (e) { taskFatal(e); return; }
        flush();
      }, taskFatal);
    }
    try {
      exports.__start();
      for (const f of extra) if (f.start) f.start(exports);
    } catch (e0) {
      const e = overflowExit(e0);
      if (e instanceof Exit) { flush(); if (isNode) process.exitCode = e.code; return; }
      flush();
      if (isNode) { console.error(e.stack || e); process.exitCode = 101; } else throw e;
    }
    flush();
  }
  function flush() { for (let fd = 1; fd <= 2; fd++) if (pending[fd - 1]) { out(fd, "\n"); } }
  // (for the program's own JavaScript, `js = "glue.js"` in its build block: sloppy.env.f = (p, n) =>
  // ... gives its `extern f = (p: *u8, n: int)`; sloppy.text(p, n) is the text there, ints come
  // as BigInt)
  return { run, extra, env, Exit, errorText, report, waits, beforeRun: (p) => { waits.push(p); }, overflowExit, files, tasks: tk, taskFatal, setArgs: (a) => { args = a; },
           text: (p, n) => str(p, n), bytes: (p, n) => u8().subarray(Number(p), Number(p) + Number(n)), memory: () => mem };
})();
