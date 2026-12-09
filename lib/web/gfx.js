// Resource summaries for handwritten GLSL; generated shaders also carry compiler counts.
function sloppyGlslSummary(src) {
  const structs = new Map([...src.matchAll(/struct\s+(\w+)\s*\{([^}]+)\};/g)].map((m) => [m[1], m[2]]));
  const fields = (s) => [...s.matchAll(/(?:lowp\s+|mediump\s+|highp\s+)?(\w+)(?:\[(\d+)\])?\s+\w+(?:\[(\d+)\])?\s*;/g)];
  const cost = (ty, n) => {
    if (structs.has(ty)) return fields(structs.get(ty)).reduce((a, m) => {
      const c = cost(m[1], n * Number(m[2] || m[3] || 1)); return [a[0] + c[0], a[1] + c[1]];
    }, [0, 0]);
    return [n * (/^mat/.test(ty) ? Number(ty[3]) : 1), /sampler/.test(ty) ? n : 0];
  };
  const vertex = /\bgl_Position\s*=/.test(src);
  let rows = 0, samplers = 0, varyings = 0, attributes = 0;
  for (const m of src.matchAll(/^\s*uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)(?:\[(\d+)\])?\s+\w+(?:\[(\d+)\])?;/gm)) {
    const c = cost(m[1], Number(m[2] || m[3] || 1)); rows += c[0]; samplers += c[1];
  }
  const direction = vertex ? "out" : "in";
  for (const m of src.matchAll(new RegExp("^\\s*(?:(?:flat|centroid)\\s+)?" + direction + "\\s+(\\w+)\\s+\\w+;", "gm"))) varyings += cost(m[1], 1)[0];
  for (const m of src.matchAll(/layout\(location=(\d+)\) in (\w+) \w+;/g)) attributes = Math.max(attributes, Number(m[1]) + cost(m[2], 1)[0]);
  return `handwritten ${vertex ? "vertex" : "fragment"}: uniforms=${rows} samplers=${samplers} varyings=${varyings} attributes=${attributes}`;
}

// WebGL2, canvas, input and frame loop for Sloppy programs running in the browser.
// the share of the canvas's pixels drawn (see start), and the canvas's fitting to the page again
sloppy.res = { scale: 1, fit: null };
sloppy.extra.push({
  imports(getMem, getExports) {
    // views of wasm memory, made again only when the memory grows (no garbage per GL call)
    let vbuf = null, vu8 = null, vf32 = null, vi32 = null;
    const views = () => { const b = getMem().buffer; if (b !== vbuf) { vbuf = b; vu8 = new Uint8Array(b); vf32 = new Float32Array(b); vi32 = new Int32Array(b); } };
    const u8 = () => { views(); return vu8; };
    const f32 = () => { views(); return vf32; };
    const i32 = () => { views(); return vi32; };
    // a view of wasm memory for pixel data of type ty, and p's offset in it
    const pix = (ty) => ty === 0x1406 ? f32() : ty === 0x1404 ? i32() : u8();
    const pixOff = (ty, p) => ty === 0x1406 || ty === 0x1404 ? Number(p) >> 2 : Number(p);
    const bytes = (p, n) => u8().subarray(Number(p), Number(p) + Number(n));
    const dec = new TextDecoder();
    const text = (p, n) => dec.decode(bytes(p, n));
    // (a finger is the main pointer: a phone or a tablet; the query made once, its answer live)
    let coarseQuery = null;
    const coarse = () => {
      if (!coarseQuery && typeof matchMedia !== "undefined") coarseQuery = matchMedia("(pointer: coarse)");
      return !!(coarseQuery && coarseQuery.matches);
    };
    let gl = null, canvas = null, lockWanted = false, safe = [0, 0, 0, 0], cursorName = "", cursorHidden = false;
    // (the largest texture size, kept from a live context: a lost context reads null)
    let maxTex = 0, lossWatched = false;
    // The browser can take the WebGL context away (the GPU reset, or the phone short of memory):
    // everything drawn and uploaded is gone and nothing draws after. Say so plainly, once, instead
    // of the errors that follow from reading a lost context.
    const watchLoss = (c) => {
      if (lossWatched || !c) return;
      lossWatched = true;
      c.addEventListener("webglcontextlost", () => {
        const text = "the browser lost the WebGL context (the GPU was reset, or the page ran short of GPU memory): reload the page";
        const logEl = document.getElementById("log");
        if (logEl) { logEl.style.display = "block"; logEl.textContent += "error: " + text + "\n"; }
        console.error(text);
        window.dispatchEvent(new CustomEvent("sloppy:error", { detail: text }));
      });
    };
    const objs = [null];            // integer handle -> WebGL object
    const add = (o) => { objs.push(o); return objs.length - 1; };
    const get = (h) => objs[h] || null;
    // (what is bound now, so binding it again calls nothing: per draw, these calls were a few
    // percent of a game's frame on a phone. A deleted object is forgotten: its name unbinds.)
    let curProg = -1, curVao = -1, curUnit = 0x84C0;
    // Reversed depth (lib/game/gl.jo's __depth_mode) with EXT_clip_control: clip z from 0 to w,
    // depth cleared to 0, LESS made GREATER and LEQUAL GEQUAL; depth textures and renderbuffers
    // made after it was first turned on are float (DEPTH_COMPONENT32F)
    let clipExt, depthRev = false, depthFloat = false, depthFn = 0x201;
    const depthFlip = (f) => !depthRev ? f : f === 0x201 ? 0x204 : f === 0x204 ? 0x201 : f === 0x203 ? 0x206 : f === 0x206 ? 0x203 : f;
    const tex2d = [];               // texture unit -> the TEXTURE_2D handle bound there
    const locs = [null];
    // (programs started and not yet finished: their shader objects and sources)
    const started = new Map();
    let parallelExt;
    const parallel = () => {
      if (parallelExt === undefined) parallelExt = !!gl.getExtension("KHR_parallel_shader_compile");
      return parallelExt;
    };
    const progStart = (h, vs, fs) => {
      const mk = (kind, src) => {
        const s = gl.createShader(kind);
        gl.shaderSource(s, src); gl.compileShader(s);
        return s;
      };
      const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs), p = get(h);
      gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
      started.set(h, { v, f, vs, fs });
    };
    const progFinish = (h, where) => {
      const { v, f, vs, fs } = started.get(h), p = get(h);
      started.delete(h);
      // Compile both stages before reporting: drivers sometimes leave the program log empty.
      const compiled = gl.getShaderParameter(v, gl.COMPILE_STATUS) && gl.getShaderParameter(f, gl.COMPILE_STATUS);
      if (!compiled || !gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = (s) => s && s.trim() ? s : "(empty driver log)";
        const limits = ["MAX_VERTEX_UNIFORM_VECTORS", "MAX_FRAGMENT_UNIFORM_VECTORS", "MAX_VARYING_VECTORS",
          "MAX_VERTEX_TEXTURE_IMAGE_UNITS", "MAX_TEXTURE_IMAGE_UNITS", "MAX_COMBINED_TEXTURE_IMAGE_UNITS", "MAX_VERTEX_ATTRIBS"]
          .map((n) => `${n}=${gl.getParameter(gl[n])}`).join(" ");
        const summary = (src) => {
          const metadata = src.split("\n").filter((l) => l.startsWith("// sloppy ")).join("\n");
          return /sloppy resources:/.test(metadata) ? metadata : metadata + "\n" + sloppyGlslSummary(src);
        };
        const report = `${compiled ? "link" : "shader compile"} error\n${where ? `--- sloppy source ---\n${where.trim()}\n` : ""}${limits}` +
          `\n--- vertex ---\n${summary(vs)}\n${log(gl.getShaderInfoLog(v))}` +
          `\n--- fragment ---\n${summary(fs)}\n${log(gl.getShaderInfoLog(f))}` +
          `\n--- program ---\n${log(gl.getProgramInfoLog(p))}\n--- vertex source ---\n${vs}\n--- fragment source ---\n${fs}`;
        gl.deleteShader(v); gl.deleteShader(f); gl.deleteProgram(p);
        throw new Error(report);
      }
      gl.deleteShader(v); gl.deleteShader(f);
    };
    const keymap = {};
    "abcdefghijklmnopqrstuvwxyz".split("").forEach((c, i) => keymap["Key" + c.toUpperCase()] = 1 + i);
    for (let i = 0; i < 10; i++) keymap["Digit" + i] = 27 + i;
    const named = ["Space", "Enter", "Escape", "Tab", "Backspace", "Delete", "Insert", "Home", "End", "PageUp", "PageDown",
      "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Shift", "Control", "Alt", "Meta"];
    named.forEach((n, i) => keymap[n] = 37 + i);
    keymap["ShiftLeft"] = keymap["ShiftRight"] = keymap["Shift"];
    keymap["ControlLeft"] = keymap["ControlRight"] = keymap["Control"];
    keymap["AltLeft"] = keymap["AltRight"] = keymap["Alt"];
    keymap["MetaLeft"] = keymap["MetaRight"] = keymap["Meta"];
    keymap["NumpadEnter"] = keymap["Enter"];
    for (let i = 1; i <= 12; i++) keymap["F" + i] = 55 + i;
    ["Minus", "Equal", "Comma", "Period", "Slash", "Semicolon", "Quote", "BracketLeft", "BracketRight", "Backslash", "Backquote"]
      .forEach((n, i) => keymap[n] = 68 + i);
    // (the number pad, with NumLock on or off: Key.kp0...)
    for (let i = 0; i < 10; i++) keymap["Numpad" + i] = 79 + i;
    ["NumpadDecimal", "NumpadAdd", "NumpadSubtract", "NumpadMultiply", "NumpadDivide"].forEach((n, i) => keymap[n] = 89 + i);
    // the clipboard: a page may read it only as it is pasted
    let clipText = "";
    // (what was pasted: the game hears it in its next frame; pasted into the phone keyboard's
    // input it goes there instead, not as typing)
    let pasted = () => {};
    if (typeof document !== "undefined") document.addEventListener("paste", (e) => {
      clipText = e.clipboardData ? e.clipboardData.getData("text") : "";
      if ((kb && e.target === kb) || (ime && e.target === ime)) e.preventDefault();
      pasted();
    });
    // a phone's keyboard: brought up by an input element that is not seen, while a text field
    // typed in with a finger has the focus (browsers show it only inside a touch: wanted at
    // another time, at the end of the next). What is typed goes to the game as characters and
    // backspaces; the input holds two characters that are not seen, so a backspace with nothing
    // typed still reaches it
    let kb = null, kbWanted = false, kbBase = "", kbBottom = 0;
    const KB_FILL = "\u200b\u200b";
    const kbNow = () => {
      if (!kb) return;
      if (kbWanted && document.activeElement !== kb) { kb.value = kbBase = KB_FILL; kb.focus({ preventScroll: true }); }
      else if (!kbWanted && document.activeElement === kb) { kb.blur(); if (canvas) canvas.focus(); }
    };
    // (the keyboard up over the field typed in: the canvas moved up just enough to show the
    // field above it, its size kept, so the game is not laid out again for a shorter screen)
    const kbPan = () => {
      if (!canvas) return;
      const vv = window.visualViewport;
      let y = 0;
      if (vv && kb && kbWanted && document.activeElement === kb && canvas.clientHeight > 0) {
        const bottom = kbBottom * canvas.clientHeight / canvas.height + 12, seen = vv.offsetTop + vv.height;
        if (bottom > seen) y = Math.min(bottom - seen, Math.max(canvas.clientHeight - seen, 0));
      }
      const t = y > 0 ? "translateY(" + (-Math.round(y)) + "px)" : "";
      if (canvas.style.transform !== t) canvas.style.transform = t;
    };
    // (the clipboard read, written again or shared, at the end of a touch, click or key: browsers
    // allow these only then)
    let pasteWanted = false, copyWanted = false, shareWanted = null;
    const pasteNow = () => {
      if (pasteWanted && navigator.clipboard && navigator.clipboard.readText)
        navigator.clipboard.readText().then((t) => { clipText = t; pasted(); }).catch(() => {});
      if (copyWanted && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(clipText).catch(() => {});
      if (shareWanted !== null && navigator.share) {
        const t = shareWanted.trim();
        // (a link alone goes as one, for the apps that take only links)
        navigator.share(/^https?:\/\/\S+$/.test(t) ? { url: t } : { text: t }).catch(() => {});
      }
      pasteWanted = copyWanted = false;
      shareWanted = null;
    };
    // typing on a computer: a textarea that is not seen has the focus (see canvas_open)
    let ime = null;
    // a user's files (lib/game/files.jo): dropped on the canvas, or chosen in the browser's file
    // picker, each read into the page's files (sloppy.files) under its name; then the program
    // hears of them ("drop", or "open ID", and the names, a line each)
    const fileEvents = [];
    const fileHeard = (what, names) => { fileEvents.push(what + "\n" + names.join("\n")); if (sloppy.wake) sloppy.wake(); };
    const takeFiles = async (list) => {
      const names = [];
      for (const f of list) { sloppy.files[f.name] = new Uint8Array(await f.arrayBuffer()); names.push(f.name); }
      return names;
    };
    // (the picker opens only inside a click, a key or the end of a touch: asked for at another
    // time, at the next one)
    let pickWanted = null;
    const pickNow = () => { const p = pickWanted; pickWanted = null; if (p) p(); };
    const enc = new TextEncoder();
    let fsWanted = false;
    // (in fullscreen, where the browser supports it (Chromium), the keyboard is locked to the page, so
    // that a game's keys are not taken as the browser's shortcuts; a safety net, games should not
    // depend on it)
    if (typeof document !== "undefined") document.addEventListener("fullscreenchange", () => {
      const kb = navigator.keyboard;
      if (!kb) return;
      if (document.fullscreenElement) { if (kb.lock) kb.lock().catch(() => {}); }
      else if (kb.unlock) kb.unlock();
    });
    const fsNow = () => {
      if (!fsWanted || !canvas || document.fullscreenElement) { fsWanted = false; return; }
      fsWanted = false;
      const r = canvas.requestFullscreen(); if (r) r.catch(() => {});
    };
    return {
      __web_set_title(tp, tn) { document.title = text(tp, tn); },
      // (browsers allow it only inside a click, key or the end of a touch: asked for at another
      // time, as by a game reading mouse_pressed while a finger is still down, it is made at the
      // next one)
      __web_fullscreen(on) {
        fsWanted = false;
        if (on) {
          if (!canvas || !canvas.requestFullscreen) return;
          if (navigator.userActivation && !navigator.userActivation.isActive) { fsWanted = true; return; }
          const r = canvas.requestFullscreen(); if (r) r.catch(() => { fsWanted = true; });
        }
        else if (document.fullscreenElement) { const r = document.exitFullscreen(); if (r) r.catch(() => {}); }
      },
      // (graphics_info: the GPU as the browser names it, the canvas's pixels and the browser)
      __web_gpu_info(out, cap) {
        let gpu = "";
        try {
          const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
          gpu = gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "";
        } catch (e) {}
        const px = canvas ? canvas.width + "x" + canvas.height + " pixels (" + sloppy.res.scale + " of " + (window.devicePixelRatio || 1) + " a CSS pixel)" : "";
        const b = enc.encode(gpu + ", " + px + ", " + navigator.userAgent);
        u8().set(b.subarray(0, cap), Number(out));
        return b.length;
      },
      __web_can_fullscreen: () => (typeof document !== "undefined" && document.fullscreenEnabled && canvas && canvas.requestFullscreen) ? 1 : 0,
      __web_is_fullscreen: () => (typeof document !== "undefined" && document.fullscreenElement) ? 1 : 0,
      // (browsers grant the lock only during a click: wanted now, it is taken at the next one)
      __web_pointer_lock(on) {
        lockWanted = !!on;
        if (!canvas || !canvas.requestPointerLock) return 0;
        if (on) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
        else if (document.pointerLockElement === canvas) document.exitPointerLock();
        return 1;
      },
      // (frames while the page is hidden too: see run_hidden)
      __web_run_hidden(on) { sloppy.runHidden = !!on; },
      __web_show_cursor(on) { cursorHidden = !on; if (canvas) canvas.style.cursor = on ? cursorName : "none"; },
      // (set_cursor's shapes, as Cursor numbers them: the browser's cursors)
      __web_set_cursor(k) {
        cursorName = ["", "text", "pointer", "crosshair", "move", "ew-resize", "ns-resize", "nwse-resize", "nesw-resize", "not-allowed", "wait"][k] || "";
        if (canvas && !cursorHidden) canvas.style.cursor = cursorName;
      },
      __web_pointer_locked: () => (typeof document !== "undefined" && canvas && document.pointerLockElement === canvas) ? 1 : 0,
      __web_clipboard_get(out, cap) {
        const b = enc.encode(clipText);
        u8().set(b.subarray(0, cap), Number(out));
        return b.length;
      },
      __web_keyboard(on, bottom) { kbWanted = !!on; kbBottom = bottom; if (!on) kbNow(); kbPan(); },
      // (read at the end of the touch or click that asked: Safari allows it only then)
      __web_paste() { pasteWanted = true; },
      __web_can_share: () => (typeof navigator !== "undefined" && navigator.share) ? 1 : 0,
      __web_finger: () => coarse() ? 1 : 0,
      __web_share(p, n) { shareWanted = text(p, n); },
      // the browser's file picker for open_file_dialog: accept is ".txt,.md" ("": any file); its
      // answer is the names of the files chosen, none when it is cancelled
      __web_file_open(id, ap, an, multiple) {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = text(ap, an);
        input.multiple = !!multiple;
        input.style.display = "none";
        document.body.appendChild(input);
        let done = false;
        const finish = (names) => { if (done) return; done = true; input.remove(); fileHeard("open " + id, names); };
        input.addEventListener("change", () => takeFiles(input.files).then(finish, () => finish([])));
        input.addEventListener("cancel", () => finish([]));
        const open = () => { try { input.click(); } catch (e) { finish([]); } };
        if (navigator.userActivation && !navigator.userActivation.isActive) pickWanted = open;
        else open();
      },
      __web_file_poll(out, cap) {
        if (!fileEvents.length) return -1;
        const b = enc.encode(fileEvents[0]);
        if (b.length <= cap) { u8().set(b, Number(out)); fileEvents.shift(); }
        return b.length;
      },
      // (where a text field typed in is, in the canvas's pixels: an input method shows what it
      // composes, and its choices, beside the textarea, moved there)
      __web_typing_at(y) {
        if (ime && canvas && canvas.height > 0) ime.style.top = Math.max(0, Math.round(y * canvas.clientHeight / canvas.height) - 20) + "px";
      },
      // (the page around the canvas, seen as a phone turns: the color the game clears the screen with)
      __web_page_color(r, g, b) {
        const c = (x) => Math.round(Math.min(Math.max(x, 0), 1) * 255);
        document.documentElement.style.background = document.body.style.background = "rgb(" + c(r) + "," + c(g) + "," + c(b) + ")";
      },
      // (refused, as phones' browsers do outside a touch: tried again at the end of the next one)
      __web_clipboard_set(p, n) {
        clipText = text(p, n);
        copyWanted = false;
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(clipText).catch(() => { copyWanted = true; });
      },
      __web_canvas_open(tp, tn, w, h) {
        document.title = text(tp, tn);
        canvas = document.getElementById("sloppy-canvas");
        // the canvas fills the page (the program sees the new size each frame, as when a window
        // is resized), drawn at the screen's pixel density up to about 2.6 million pixels. Its
        // size is the page's layout (CSS), never pixels the page might not have room for: a
        // phone turned over keeps the page unzoomed, and a phone's keyboard covers part of it
        // (kbPan) rather than shrinking it
        canvas.style.position = "fixed"; canvas.style.left = canvas.style.top = "0";
        canvas.style.width = canvas.style.height = "100%";
        // (the insets of a phone's notch, rounded corners and home bar, for safe_rect: CSS has them)
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
          "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
        document.body.appendChild(probe);
        const fit = () => {
          const cw = Math.max(canvas.clientWidth, 1), ch = Math.max(canvas.clientHeight, 1);
          const top = Math.min(window.devicePixelRatio || 1, Math.sqrt(2.6e6 / Math.max(cw * ch, 1)));
          // (fewer while frames are missed: sloppy.res, in start; never below a pixel a CSS pixel)
          const d = Math.max(Math.min(top, 1), top * sloppy.res.scale);
          const w = Math.max(1, Math.round(cw * d)), h = Math.max(1, Math.round(ch * d));
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          const cs = getComputedStyle(probe);
          safe = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((x) => Math.round(parseFloat(x) || 0));
          kbPan();
        };
        fit(); window.addEventListener("resize", fit);
        sloppy.res.fit = fit;
        // (the keyboard put away by the player, its input still focused: let go of it, so that the
        // next touch on the field brings it back, and the game's field lets go too)
        const vv = window.visualViewport;
        let kbTall = 0, kbShown = false;
        if (vv) {
          vv.addEventListener("resize", () => {
            fit();
            if (!kb || document.activeElement !== kb) return;
            if (vv.height < kbTall * 0.85) kbShown = true;
            else if (kbShown && vv.height > kbTall * 0.95) { kbShown = false; kb.blur(); canvas.focus(); }
          });
          vv.addEventListener("scroll", kbPan);
        }
        document.body.style.overflow = "hidden";
        document.getElementById("log").style.display = "none";
        gl = canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: false });
        if (!gl) throw new Error("WebGL2 is not available in this browser");
        watchLoss(canvas);
        const ex = getExports();
        const key = (e, down) => {
          // (keys that compose text in an input method are its: the text arrives once composed)
          if (e.isComposing || e.keyCode === 229) return;
          const k = keymap[e.code] || keymap[e.key];
          // (ctrl+V/C/X stay with the browser, so pasting and copying work; a character typed into
          // the phone keyboard's input, or the computer's textarea, arrives as its text, a dead key
          // (´ then e) as the character it makes)
          const clip = (e.ctrlKey || e.metaKey) && (e.code === "KeyV" || e.code === "KeyC" || e.code === "KeyX");
          const toKb = ((kb && e.target === kb) || (ime && e.target === ime)) && ([...e.key].length === 1 || e.key === "Dead");
          if (k) { ex.__key(k, down ? (e.repeat ? 2 : 1) : 0, e.timeStamp); if (!clip && !toKb) e.preventDefault(); if (down) held.add(k); else held.delete(k); }
          if (down && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !toKb && ex.__char) ex.__char(e.key.charCodeAt(0));
        };
        pasted = () => { if (ex.__pasted) ex.__pasted(); if (sloppy.wake) sloppy.wake(); };
        kb = document.createElement("input");
        kb.type = "text";
        kb.setAttribute("autocomplete", "off"); kb.setAttribute("autocorrect", "off");
        kb.setAttribute("autocapitalize", "off"); kb.setAttribute("spellcheck", "false");
        kb.setAttribute("enterkeyhint", "done"); kb.setAttribute("aria-hidden", "true");
        // (16px: smaller, and iOS zooms the page to it)
        kb.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;";
        document.body.appendChild(kb);
        const kbSync = () => {
          const v = kb.value;
          let i = 0;
          while (i < kbBase.length && i < v.length && kbBase[i] === v[i]) i++;
          for (let n = kbBase.length - i; n > 0; n--) { ex.__key(keymap["Backspace"], 1); ex.__key(keymap["Backspace"], 0); }
          for (const ch of v.slice(i)) if (ex.__char) ex.__char(ch.codePointAt(0));
          kb.value = kbBase = KB_FILL;
        };
        kb.addEventListener("input", (e) => { if (!e.isComposing) kbSync(); });
        kb.addEventListener("compositionend", kbSync);
        kb.addEventListener("focus", () => { kbTall = vv ? vv.height : 0; kbShown = false; });
        // (put away while the game still wanted it, by the keyboard's own key or the phone's back
        // button: the game's text field lets go of it)
        kb.addEventListener("blur", () => {
          if (kbWanted) { kbWanted = false; if (ex.__keyboard_closed) ex.__keyboard_closed(); }
          kbPan();
        });
        // (keys held when the page loses the focus, as by a click outside an itch.io frame: let
        // go, as the game will not hear them come up)
        const held = new Set();
        const release = () => { for (const k of held) ex.__key(k, 0); held.clear(); };
        window.addEventListener("keydown", (e) => key(e, true));
        window.addEventListener("keyup", (e) => { key(e, false); fsNow(); pasteNow(); pickNow(); });
        const focus = (on) => { if (ex.__focus) ex.__focus(on ? 1 : 0); };
        window.addEventListener("blur", () => { release(); focus(false); });
        window.addEventListener("focus", () => focus(true));
        // (the page closed or left: the game's quit())
        window.addEventListener("pagehide", () => { if (ex.__quit) ex.__quit(); });
        // (a hidden page gets no frames: its sound stops too, until it is shown again)
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) { release(); focus(false); sloppy.pauseAudio && sloppy.pauseAudio(true); }
          else { focus(document.hasFocus()); sloppy.pauseAudio && sloppy.pauseAudio(false); }
        });
        // typing on a computer: a textarea that is not seen has the focus, not the canvas, so that
        // text not typed as one key reaches the program as typed text too: what an input method
        // composes (Japanese, Chinese, Korean), an emoji from the system's panel. Keys still arrive
        // as keys. (A phone's keyboard has its own input, kb: on a touch screen the canvas has the
        // focus.)
        ime = document.createElement("textarea");
        ime.setAttribute("autocomplete", "off"); ime.setAttribute("autocorrect", "off");
        ime.setAttribute("autocapitalize", "off"); ime.setAttribute("spellcheck", "false");
        ime.setAttribute("aria-hidden", "true");
        ime.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;border:0;padding:0;resize:none;overflow:hidden;font-size:16px;";
        document.body.appendChild(ime);
        const imeTake = () => {
          const v = ime.value;
          ime.value = "";
          for (const ch of v) if (ch.codePointAt(0) >= 32 && ex.__char) ex.__char(ch.codePointAt(0));
          if (v && sloppy.wake) sloppy.wake();
        };
        ime.addEventListener("input", (e) => { if (!e.isComposing) imeTake(); });
        ime.addEventListener("compositionend", imeTake);
        const typingFocus = () => { if (coarse()) canvas.focus(); else ime.focus({ preventScroll: true }); };
        // (a click on the canvas focuses it, after mousedown: the textarea takes the focus back)
        canvas.addEventListener("focus", () => { if (!coarse()) ime.focus({ preventScroll: true }); });
        const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
        // files dropped on the canvas (dropped_files(): their names); the pointer follows the drag
        canvas.addEventListener("dragover", (e) => {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
          const p = pos(e); ex.__mouse(0, p[0], p[1], 0);
        });
        canvas.addEventListener("drop", (e) => {
          e.preventDefault();
          const fs = e.dataTransfer ? e.dataTransfer.files : null;
          if (fs && fs.length) takeFiles(fs).then((names) => fileHeard("drop", names));
        });
        // (a file dropped beside the canvas is not opened by the browser in its place)
        window.addEventListener("dragover", (e) => e.preventDefault());
        window.addEventListener("drop", (e) => e.preventDefault());
        canvas.addEventListener("mousemove", (e) => {
          // locked: only how far it moved (in canvas pixels)
          if (document.pointerLockElement === canvas) { const r = canvas.getBoundingClientRect(); ex.__mouse(4, e.movementX * canvas.width / r.width, e.movementY * canvas.height / r.height, 0); return; }
          const p = pos(e); ex.__mouse(0, p[0], p[1], 0);
          if (ex.__touch) ex.__touch(-1, 3, 0, 0);
        });
        const btn = (b) => b === 0 ? 0 : b === 1 ? 1 : 2;
        // (a press let go on a button, a switch, a text field: the game's frame runs at once, inside
        // the touch's or click's end, where browsers allow what the tap does (the keyboard,
        // fullscreen, the clipboard, sharing), not at the next animation frame, after it)
        const tapFrame = () => { if (ex.__tap_pending && ex.__tap_pending() && sloppy.frameNow) sloppy.frameNow(); };
        canvas.addEventListener("mousedown", (e) => {
          typingFocus();
          if (lockWanted && document.pointerLockElement !== canvas && canvas.requestPointerLock) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) {} }
          const p = pos(e); if (document.pointerLockElement !== canvas) ex.__mouse(0, p[0], p[1], 0);
          ex.__mouse(1, 0, 0, btn(e.button), e.timeStamp); sloppy.resumeAudio && sloppy.resumeAudio();
          if (ex.__touch) ex.__touch(-1, 3, 0, 0);
        });
        window.addEventListener("mouseup", (e) => { ex.__mouse(2, 0, 0, btn(e.button), e.timeStamp); if (e.button === 0) tapFrame(); fsNow(); pasteNow(); pickNow(); });
        // (in notches, as a wheel's click: lines, which Firefox gives, 3 a notch; pages 1; pixels,
        // which Chrome and Safari give, 100 a notch, a trackpad a few at a time, so it glides)
        canvas.addEventListener("wheel", (e) => {
          const d = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaMode === 2 ? e.deltaY : e.deltaY / 100;
          ex.__mouse(3, 0, -Math.max(-3, Math.min(3, d)), 0); e.preventDefault();
        }, { passive: false });
        canvas.addEventListener("contextmenu", (e) => e.preventDefault());
        // touch: the first finger is the mouse with its left button held, pressed where it lands
        // and moved as it slides, so games that take the mouse work on phones (the page does
        // not scroll or zoom under it, and no mouse events are made up from the touches); every
        // finger is in touches()
        canvas.style.touchAction = "none";
        let finger = null;
        const touch = (e, kind) => {
          for (const t of e.changedTouches) {
            const p = pos(t);
            if (ex.__touch) ex.__touch(t.identifier, kind, p[0], p[1]);
            if (kind === 1 && finger === null) {
              finger = t.identifier;
              if (document.activeElement !== kb) canvas.focus();
              ex.__mouse(0, p[0], p[1], 0); ex.__mouse(1, 0, 0, 0, e.timeStamp);
            } else if (t.identifier === finger) {
              ex.__mouse(0, p[0], p[1], 0);
              if (kind === 2) { ex.__mouse(2, 0, 0, 0, e.timeStamp); finger = null; sloppy.resumeAudio && sloppy.resumeAudio(); }
            }
          }
          e.preventDefault();
        };
        canvas.addEventListener("touchstart", (e) => touch(e, 1), { passive: false });
        canvas.addEventListener("touchmove", (e) => touch(e, 0), { passive: false });
        canvas.addEventListener("touchend", (e) => { const was = finger; touch(e, 2); if (was !== null && finger === null) tapFrame(); fsNow(); kbNow(); pasteNow(); pickNow(); }, { passive: false });
        canvas.addEventListener("touchcancel", (e) => touch(e, 2), { passive: false });
        // (each key until the sound runs: Safari starts it only inside a key or click handler)
        window.addEventListener("keydown", () => sloppy.resumeAudio && sloppy.resumeAudio());
        typingFocus();
      },
      // GPU arrays: a WebGL 2 context on the page's canvas (the same one a window uses later);
      // 1 if it can render to float textures
      __web_gpu_init() {
        if (typeof document === "undefined") return 0;
        if (!gl) {
          canvas = document.getElementById("sloppy-canvas");
          gl = canvas && canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: false });
          if (gl) watchLoss(canvas);
        }
        return gl && gl.getExtension("EXT_color_buffer_float") ? 1 : 0;
      },
      // (the canvas's pixels, its size in CSS pixels, and the safe area's insets: top, right,
      // bottom, left)
      __web_canvas_size(out) {
        const a = i32(), o = Number(out) >> 2;
        a[o] = canvas ? canvas.width : 0; a[o + 1] = canvas ? canvas.height : 0;
        a[o + 2] = canvas ? canvas.clientWidth : 0; a[o + 3] = canvas ? canvas.clientHeight : 0;
        for (let i = 0; i < 4; i++) a[o + 4 + i] = safe[i];
      },
      glClearColor: (r, g, b, a) => gl.clearColor(r, g, b, a),
      glClear: (m) => gl.clear(m),
      glViewport: (x, y, w, h) => gl.viewport(x, y, w, h),
      glScissor: (x, y, w, h) => gl.scissor(x, y, w, h),
      glEnable: (c) => gl.enable(c),
      glDisable: (c) => gl.disable(c),
      glBlendFunc: (s, d) => gl.blendFunc(s, d),
      glBlendFuncSeparate: (s, d, sa, da) => gl.blendFuncSeparate(s, d, sa, da),
      glDepthFunc: (f) => { depthFn = f; gl.depthFunc(depthFlip(f)); },
      // (the bound framebuffer's first k of its n colors written, the others NONE)
      __web_draw_buffers: (k, n) => { const b = []; for (let i = 0; i < n; i++) b.push(i < k ? 0x8CE0 + i : 0); gl.drawBuffers(b); },
      __web_depth_reversed(on) {
        if (clipExt === undefined) clipExt = gl && gl.getExtension("EXT_clip_control");
        if (!clipExt) return 0;
        depthRev = !!on;
        if (depthRev) depthFloat = true;
        clipExt.clipControlEXT(clipExt.LOWER_LEFT_EXT, depthRev ? clipExt.ZERO_TO_ONE_EXT : clipExt.NEGATIVE_ONE_TO_ONE_EXT);
        gl.clearDepth(depthRev ? 0 : 1);
        gl.depthFunc(depthFlip(depthFn));
        return 1;
      },
      glDepthMask: (f) => gl.depthMask(!!f),
      glCullFace: (m) => gl.cullFace(m),
      glFrontFace: (m) => gl.frontFace(m),
      glColorMask: (r, g, b, a) => gl.colorMask(!!r, !!g, !!b, !!a),
      glCreateBuffer: () => add(gl.createBuffer()),
      glDeleteBuffer: (b) => gl.deleteBuffer(get(b)),
      glBindBuffer: (t, b) => gl.bindBuffer(t, get(b)),
      // (offsets and sizes come as 32-bit ints, read unsigned: a 64-bit one would be a BigInt each call)
      // (a length of 0 with a view and an offset means "to the end of the view" to WebGL2: here
      // the whole rest of memory, hundreds of MB uploaded for an empty array; so 0 is said as a
      // size, and an empty sub-upload or uniform array is not made at all)
      __glBufferData: (t, size, p, usage) => { const n = size >>> 0; if (p === 0 || n === 0) gl.bufferData(t, n, usage); else gl.bufferData(t, u8(), usage, p >>> 0, n); },
      __glBufferSubData: (t, off, size, p) => { const n = size >>> 0; if (n > 0) gl.bufferSubData(t, off >>> 0, u8(), p >>> 0, n); },
      glCreateVertexArray: () => add(gl.createVertexArray()),
      glDeleteVertexArray: (v) => { if (v === curVao) curVao = -1; gl.deleteVertexArray(get(v)); },
      glBindVertexArray: (v) => { if (v !== curVao) { curVao = v; gl.bindVertexArray(get(v)); } },
      glEnableVertexAttribArray: (i) => gl.enableVertexAttribArray(i),
      glDisableVertexAttribArray: (i) => gl.disableVertexAttribArray(i),
      __glVertexAttribPointer: (i, size, ty, norm, stride, off) => gl.vertexAttribPointer(i, size, ty, !!norm, stride, off >>> 0),
      glVertexAttribDivisor: (i, d) => gl.vertexAttribDivisor(i, d),
      glDrawArrays: (m, f, c) => gl.drawArrays(m, f, c),
      __glDrawElements: (m, c, t, off) => gl.drawElements(m, c, t, off >>> 0),
      glDrawArraysInstanced: (m, f, c, n) => gl.drawArraysInstanced(m, f, c, n),
      __glDrawElementsInstanced: (m, c, t, off, n) => gl.drawElementsInstanced(m, c, t, off >>> 0, n),
      // A program in steps (lib/game/gpu.jo links programs at their first draw): made, its
      // stages compiled and linked (started), then finished: its status asked, which waits for
      // the link, and errors reported. With KHR_parallel_shader_compile the browser links on
      // threads of its own, and COMPLETION_STATUS_KHR says when finishing would not wait.
      glCreateProgramFrom(vp, vn, fp, fn) {
        const p = add(gl.createProgram());
        progStart(p, text(vp, vn), text(fp, fn));
        progFinish(p);
        return p;
      },
      glProgramNew: () => add(gl.createProgram()),
      glProgramStart: (p, vp, vn, fp, fn) => progStart(p, text(vp, vn), text(fp, fn)),
      glProgramDone: (p) => !parallel() || !started.has(p) || gl.getProgramParameter(get(p), 0x91B1) ? 1 : 0,   // COMPLETION_STATUS_KHR
      glProgramFinish: (p, wp, wn) => progFinish(p, text(wp, wn)),
      glParallelCompile: () => parallel() ? 1 : 0,
      glUseProgram: (p) => { if (p !== curProg) { curProg = p; gl.useProgram(get(p)); } },
      glDeleteProgram: (p) => { if (p === curProg) curProg = -1; gl.deleteProgram(get(p)); },
      glGetUniformLocationStr(p, np, nn) {
        const l = gl.getUniformLocation(get(p), text(np, nn));
        if (!l) return -1;
        locs.push(l); return locs.length - 1;
      },
      glUniform1i: (l, v) => l >= 0 && gl.uniform1i(locs[l], v),
      glUniform4i: (l, x, y, z, w) => l >= 0 && gl.uniform4i(locs[l], x, y, z, w),
      glUniformMatrix4fv: (l, n, tr, p) => l >= 0 && n > 0 && gl.uniformMatrix4fv(locs[l], !!tr, f32(), Number(p) >> 2, 16 * n),
      glUniform4fv: (l, n, p) => l >= 0 && n > 0 && gl.uniform4fv(locs[l], f32(), Number(p) >> 2, 4 * n),
      glUniform1fv: (l, n, p) => l >= 0 && n > 0 && gl.uniform1fv(locs[l], f32(), Number(p) >> 2, n),
      glUniform2fv: (l, n, p) => l >= 0 && n > 0 && gl.uniform2fv(locs[l], f32(), Number(p) >> 2, 2 * n),
      glUniform3fv: (l, n, p) => l >= 0 && n > 0 && gl.uniform3fv(locs[l], f32(), Number(p) >> 2, 3 * n),
      glUniform1iv: (l, n, p) => l >= 0 && n > 0 && gl.uniform1iv(locs[l], i32(), Number(p) >> 2, n),
      glUniform2iv: (l, n, p) => l >= 0 && n > 0 && gl.uniform2iv(locs[l], i32(), Number(p) >> 2, 2 * n),
      glCreateTexture: () => add(gl.createTexture()),
      glDeleteTexture: (t) => { for (let i = 0; i < tex2d.length; i++) if (tex2d[i] === t) tex2d[i] = -1; gl.deleteTexture(get(t)); },
      glBindTexture: (t, x) => {
        if (t === 0x0DE1) { const i = curUnit - 0x84C0; if (tex2d[i] === x) return; tex2d[i] = x; }
        gl.bindTexture(t, get(x));
      },
      glActiveTexture: (u) => { if (u !== curUnit) { curUnit = u; gl.activeTexture(u); } },
      // (float data needs a Float32Array view)
      glTexImage2D: (t, lvl, internal, w, h, b, fmt, ty, p, size) => depthFloat && internal === 0x81A6 ? gl.texImage2D(t, lvl, 0x8CAC, w, h, b, fmt, 0x1406, null)
        : Number(p) === 0 ? gl.texImage2D(t, lvl, internal, w, h, b, fmt, ty, null)
        : gl.texImage2D(t, lvl, internal, w, h, b, fmt, ty, pix(ty), pixOff(ty, p)),
      glTexSubImage2D: (t, lvl, x, y, w, h, fmt, ty, p, size) => gl.texSubImage2D(t, lvl, x, y, w, h, fmt, ty, pix(ty), pixOff(ty, p)),
      glTexParameteri: (t, n, v) => gl.texParameteri(t, n, v),
      glGenerateMipmap: (t) => gl.generateMipmap(t),
      glPixelStorei: (n, v) => gl.pixelStorei(n, v),
      glCreateFramebuffer: () => add(gl.createFramebuffer()),
      glDeleteFramebuffer: (f) => gl.deleteFramebuffer(get(f)),
      __glBindFramebuffer: (t, f) => gl.bindFramebuffer(t, get(f)),
      glBlitFramebuffer: (sx0, sy0, sx1, sy1, dx0, dy0, dx1, dy1, m, f) => gl.blitFramebuffer(sx0, sy0, sx1, sy1, dx0, dy0, dx1, dy1, m, f),
      glFramebufferTexture2D: (t, a, tt, tex, lvl) => gl.framebufferTexture2D(t, a, tt, get(tex), lvl),
      glCreateRenderbuffer: () => add(gl.createRenderbuffer()),
      glDeleteRenderbuffer: (r) => gl.deleteRenderbuffer(get(r)),
      glBindRenderbuffer: (t, r) => gl.bindRenderbuffer(t, get(r)),
      glRenderbufferStorage: (t, f, w, h) => gl.renderbufferStorage(t, depthFloat && f === 0x81A6 ? 0x8CAC : f, w, h),
      glFramebufferRenderbuffer: (t, a, rt, r) => gl.framebufferRenderbuffer(t, a, rt, get(r)),
      glCheckFramebufferStatus: (t) => gl.checkFramebufferStatus(t),
      glReadPixels: (x, y, w, h, fmt, ty, p, size) => gl.readPixels(x, y, w, h, fmt, ty, pix(ty), pixOff(ty, p)),
      glGetMaxTextureSize: () => { if (gl && !gl.isContextLost()) maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || maxTex; return maxTex || 4096; },
    };
  },
  start(ex) {
    // (no frames outside a browser: a program run by node)
    if (!ex.__frame || typeof requestAnimationFrame === "undefined") return;
    // (a page embedded without permission to read gamepads, as in a sandboxed frame, gets none)
    // Browsers show a page no gamepad until one is used, and then say so (gamepadconnected):
    // until then the pads are not read each frame (getGamepads makes a new array each time),
    // only once a second, for one used before this page was listening
    let padsAllowed = true, padSeen = false, padLook = 0;
    window.addEventListener("gamepadconnected", () => { padSeen = true; });
    const noPads = [];
    const getPads = (t) => {
      if (!padsAllowed || !navigator.getGamepads) return noPads;
      if (!padSeen && t - padLook < 1000) return noPads;
      padLook = t;
      let pads;
      try { pads = navigator.getGamepads(); } catch (e) { padsAllowed = false; return noPads; }
      if (!padSeen) for (const g of pads) if (g) padSeen = true;
      return pads;
    };
    // standard mapping -> a b x y lb rb back start home ls rs up down left right
    const order = [0, 1, 2, 3, 4, 5, 8, 9, 16, 10, 11, 12, 13, 14, 15];
    const padIds = [];              // (the name each pad was given: Gamepad.id, sent when it changes)
    const frame = (t) => {
      if (ex.__pad_begin && navigator.getGamepads) {
        // each gamepad as the browser numbers it (pads 0 to 7)
        const pads = getPads(t);
        ex.__pad_begin();
        for (let k = 0; k < 8; k++) {
          const g = pads[k];
          if (!g || !g.connected) { padIds[k] = null; ex.__pad_present(k, 0, 0, 0, 0); continue; }
          ex.__pad_present(k, 1, g.axes.length, g.buttons.length, g.mapping === "standard" ? 1 : 0);
          if (padIds[k] !== g.id && ex.__pad_name) {
            padIds[k] = g.id;
            ex.__pad_name(k, -1);
            for (const ch of g.id) ex.__pad_name(k, ch.codePointAt(0));
          }
          for (let i = 0; i < 4 && i < g.axes.length; i++) ex.__pad_axis(k, i, g.axes[i]);
          ex.__pad_axis(k, 4, g.buttons[6] ? g.buttons[6].value : 0); ex.__pad_axis(k, 5, g.buttons[7] ? g.buttons[7].value : 0);
          for (let i = 0; i < order.length; i++) ex.__pad_button(k, i, g.buttons[order[i]] && g.buttons[order[i]].pressed ? 1 : 0);
          for (let i = 0; i < 16 && i < g.axes.length; i++) ex.__pad_raw_axis(k, i, g.axes[i]);
          for (let i = 0; i < 32 && i < g.buttons.length; i++) ex.__pad_raw_button(k, i, g.buttons[i].pressed ? 1 : 0);
        }
      }
      const w0 = performance.now();
      const going = run(t);
      pace(t, performance.now() - w0);
      if (!going) return;
      // (redraw_on_input: no frames until input comes, or the time the program asked for; not
      // with tasks, whose frame may still be paused here)
      const wait = ex.__frame_wait && !tasked ? ex.__frame_wait() : -1;
      if (wait < 0) { next(); return; }
      asleep = true;
      if (wait < 1e8) nap = setTimeout(wake, wait);
    };
    // the next frame: at the next animation frame, or (a hidden page has none) by a timer, for a
    // program that asked to run hidden (run_hidden: a game online keeps playing its part; the
    // browser may call the timer only once a second). A frame asked for before the page was hidden
    // or shown again is let go (chain counts them), the other kind asked for instead
    // (one callback for every animation frame, not a new one each: the one asked for is the one
    // let go, by cancelling it)
    let chain = 0, anim = 0;
    const onAnim = (t) => { anim = 0; frame(t); };
    const next = () => {
      const my = chain;
      if (document.hidden && sloppy.runHidden) setTimeout(() => { if (my === chain) frame(performance.now()); }, 16);
      else anim = requestAnimationFrame(onAnim);
    };
    sloppy.hiddenChanged = () => { if (!asleep && !stopped) { chain++; if (anim) { cancelAnimationFrame(anim); anim = 0; } next(); } };
    document.addEventListener("visibilitychange", () => sloppy.hiddenChanged());
    let asleep = false, nap = null;
    const wake = () => {
      if (!asleep) return;
      asleep = false;
      if (nap !== null) clearTimeout(nap);
      nap = null;
      next();
    };
    sloppy.wake = wake;
    for (const e of ["keydown", "keyup", "mousedown", "mouseup", "mousemove", "wheel", "touchstart", "touchmove", "touchend", "touchcancel",
                     "resize", "focus", "blur", "paste", "input", "compositionend", "drop", "pointerlockchange", "fullscreenchange"])
      window.addEventListener(e, wake, { capture: true, passive: true });
    document.addEventListener("visibilitychange", wake);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", wake);
    // A phone that heats up slows its GPU, and frames are missed: each second in which more than
    // a quarter of them come late (half again the shortest gap between frames, the screen's
    // refresh, and fewer than 50 a second), and the program's own work is not what takes the
    // time, the canvas is drawn with fewer pixels; after 10 good seconds with more again (and if
    // that misses frames, again only after twice as long)
    const res = sloppy.res, steps = [1, 0.85, 0.72, 0.61, 0.52, 0.44];
    // (the last frame's time, the gaps' sum and the shortest gap: in a typed array, as a fraction
    // kept in a closure's variable is an object made at each change)
    const pv = new Float64Array([0, 0, 1e9]);
    let step = 0, good = 0, wait = 10, raisedAt = -1e9, seen = 0;
    const gaps = new Float64Array(1024), works = new Float64Array(1024);
    const pace = (t, work) => {
      // (a gap over 250 ms: the page hidden, or the program waiting, not a frame missed)
      if (pv[0]) {
        const g = t - pv[0];
        if (g < 250) {
          if (seen === gaps.length) { seen = 0; pv[1] = 0; }
          gaps[seen] = g; works[seen] = work; seen++; pv[1] += g; pv[2] = Math.max(Math.min(pv[2], g), 4);
        }
      }
      pv[0] = t;
      if (pv[1] < 1000 || seen < 20 || !res.fit) return;
      const period = pv[2];
      let lateN = 0;
      const lateGap = Math.max(period * 1.5, 20);
      for (let i = 0; i < seen; i++) if (gaps[i] > lateGap) lateN++;
      const late = lateN / seen;
      const busy = works.subarray(0, seen).sort()[seen >> 1] > period * 0.7;
      seen = 0; pv[1] = 0;
      let to = step;
      if (late > 0.25 && !busy && step < steps.length - 1) {
        to = step + 1; good = 0;
        if (t - raisedAt < 3000) wait = Math.min(wait * 2, 120);
      }
      else if (late < 0.05 && step > 0 && ++good >= wait) { to = step - 1; good = 0; raisedAt = t; }
      else if (late >= 0.05) good = 0;
      if (to !== step) { step = to; res.scale = steps[step]; res.fit(); }
    };
    let stopped = false;
    const failed = (e0) => {
      const e = sloppy.overflowExit(e0);
      stopped = true;
      sloppy.tasks.dead = true;
      // (a panic: its message, written to the log, shown over the game instead of a frozen frame)
      const l = document.getElementById("log");
      const show = () => { Object.assign(l.style, { display: "block", position: "fixed", left: "0", top: "0", right: "0", margin: "0", padding: "12px", maxHeight: "60vh", background: "rgba(24, 0, 0, 0.88)", color: "#fcc", zIndex: "10" }); };
      if (e instanceof sloppy.Exit) { if (e.code !== 0) show(); return false; }
      show(); l.textContent += "error: " + sloppy.errorText(e) + "\n"; throw e;
    };
    // (a program with tasks: a frame runs where a task can pause it, and the next waits for it)
    const tasked = sloppy.tasks.on ? WebAssembly.promising(ex.__frame) : null;
    let busy = false;
    // (made once, not two functions each frame)
    const ran = () => { busy = false; }, broke = (e) => { busy = false; try { failed(e); } catch (x) { console.error(x); } };
    const run = (t) => {
      if (stopped || sloppy.tasks.dead) return false;
      if (tasked) {
        if (busy) return true;
        busy = true;
        tasked(t).then(ran, broke);
        return true;
      }
      try { ex.__frame(t); return true; } catch (e0) { return failed(e0); }
    };
    // (a frame now, between animation frames: a tap's, see tapFrame)
    sloppy.frameNow = () => { if (!stopped) run(performance.now()); };
    next();
  },
});
