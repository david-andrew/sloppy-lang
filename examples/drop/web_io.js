// Streaming browser file I/O for File Drop (examples/drop/drop.jo):
// - Intercepts drag-and-drop and opens a multi-file picker without loading files into RAM.
// - Reads arbitrary multi-GB files via double-buffered 512 KB File.slice() blocks per reader.
// - Receives arbitrary multi-GB files directly to disk via OPFS (Origin Private File System),
//   falling back to chunked Blobs where OPFS createWritable is unavailable (e.g. file://).
// - Downloads finished files straight from their disk-backed File handle (zero RAM copy).
(() => {
  "use strict";
  const BLOCK = 1048576; // 1 MB read-ahead block per active upload stream
  const OPFS_COALESCE_MIN = 262144; // Coalesce contiguous OPFS writes to >= 256 KB (avoids per-16KB IPC overhead)
  const OPFS_COALESCE_MAX = 2 * 1024 * 1024; // Cap single OPFS write call at 2 MB
  const BLOB_BUCKET = 4 * 1024 * 1024; // 4 MB coalesced Blob parts in fallback mode
  const enc = new TextEncoder();
  const handles = new Map(); // id -> { kind, name, size, file, mode, ... }
  const readers = new Map(); // readerId -> { handleId, curOff, curBuf, nextOff, nextBuf, loadingOff, err }
  const addedQueue = []; // { id, name, size }
  const dlQueue = []; // { file, name }
  let dlTimer = null;
  let nextId = 1;
  let dragDepth = 0;
  let pickPending = null;
  let opfsState = 0; // 0 unknown, 1 available, -1 unavailable
  let opfsDirPromise = null;
  const sessionId = Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);

  const memU8 = () => new Uint8Array(sloppy.memory().buffer);
  const memI64 = () => new BigInt64Array(sloppy.memory().buffer);
  const wake = () => { if (sloppy.wake) sloppy.wake(); };

  function writeUtf8(str, ptr, cap) {
    const b = enc.encode(str);
    const n = Math.min(b.length, Number(cap));
    if (n > 0) memU8().set(b.subarray(0, n), Number(ptr));
    return n;
  }

  function registerFile(file) {
    const id = nextId++;
    const name = file.name || "file";
    const size = typeof file.size === "number" ? file.size : 0;
    handles.set(id, { kind: "file", name, size, file, opfsName: null });
    addedQueue.push({ id, name, size });
    wake();
    return id;
  }

  // ---- OPFS session directory (with stale-session cleanup > 24h) ----
  async function getOpfsDir() {
    if (opfsState === -1) return null;
    if (!opfsDirPromise) {
      opfsDirPromise = (async () => {
        try {
          if (!navigator.storage || typeof navigator.storage.getDirectory !== "function") {
            opfsState = -1;
            return null;
          }
          const root = await navigator.storage.getDirectory();
          const base = await root.getDirectoryHandle("sloppy-drop", { create: true });
          // Probe createWritable support (some browsers like older Safari lack it on main thread)
          const probeName = "_probe_" + sessionId;
          const probe = await base.getFileHandle(probeName, { create: true });
          const canWrite = typeof probe.createWritable === "function";
          try { await base.removeEntry(probeName); } catch (_) {}
          if (!canWrite) {
            opfsState = -1;
            return null;
          }
          // Sweep abandoned session folders older than 24 hours (never touch active tabs)
          const cutoff = Date.now() - 24 * 3600 * 1000;
          try {
            if (typeof base.entries === "function") {
              for await (const [entryName, entry] of base.entries()) {
                if (entry.kind === "directory" && entryName !== sessionId) {
                  const ts = parseInt(entryName.split("_")[0], 36);
                  if (Number.isFinite(ts) && ts > 0 && ts < cutoff) {
                    try { await base.removeEntry(entryName, { recursive: true }); } catch (_) {}
                  }
                }
              }
            }
          } catch (_) {}
          const dir = await base.getDirectoryHandle(sessionId, { create: true });
          opfsState = 1;
          return dir;
        } catch (_) {
          opfsState = -1;
          return null;
        }
      })();
    }
    return opfsDirPromise;
  }

  async function cleanupSessionOpfs() {
    if (opfsState !== 1) return;
    try {
      const root = await navigator.storage.getDirectory();
      const base = await root.getDirectoryHandle("sloppy-drop");
      await base.removeEntry(sessionId, { recursive: true });
    } catch (_) {}
  }

  // ---- Capture-phase drag & drop (bypasses gfx.js arrayBuffer() so multi-GB drops use 0 RAM) ----
  if (typeof window !== "undefined") {
    const hasFiles = (e) => {
      if (!e.dataTransfer) return false;
      if (e.dataTransfer.types) {
        for (const t of e.dataTransfer.types) if (t === "Files") return true;
      }
      return e.dataTransfer.files && e.dataTransfer.files.length > 0;
    };
    window.addEventListener("dragenter", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      dragDepth++;
      wake();
    }, true);
    window.addEventListener("dragover", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      if (dragDepth <= 0) dragDepth = 1;
    }, true);
    window.addEventListener("dragleave", (e) => {
      if (dragDepth > 0) {
        dragDepth--;
        if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
          dragDepth = 0;
        }
        wake();
      }
    }, true);
    window.addEventListener("drop", (e) => {
      dragDepth = 0;
      const fs = e.dataTransfer ? e.dataTransfer.files : null;
      if (fs && fs.length > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        for (let i = 0; i < fs.length; i++) registerFile(fs[i]);
      } else {
        wake();
      }
    }, true);

    const runPendingPick = () => {
      const fn = pickPending;
      pickPending = null;
      if (fn) fn();
    };
    window.addEventListener("mouseup", runPendingPick, true);
    window.addEventListener("touchend", runPendingPick, true);
    window.addEventListener("keyup", runPendingPick, true);
    window.addEventListener("pagehide", () => { cleanupSessionOpfs(); });
    // Warm up OPFS availability detection early
    getOpfsDir();
  }

  // ---- Staggered download queue (prevents browsers from dropping simultaneous downloads) ----
  function pumpDownloads() {
    if (dlQueue.length === 0) {
      dlTimer = null;
      return;
    }
    const item = dlQueue.shift();
    try {
      const url = URL.createObjectURL(item.file);
      const a = document.createElement("a");
      a.href = url;
      a.download = item.name || "file";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (_) {}
    if (dlQueue.length > 0) {
      dlTimer = setTimeout(pumpDownloads, 300);
    } else {
      dlTimer = null;
    }
  }

  // ---- Reader prefetch (double-buffered 512 KB blocks per active upload stream) ----
  function startLoadBlock(r, h, off) {
    if (r.loadingOff === off || off >= h.size) return;
    r.loadingOff = off;
    const end = Math.min(off + BLOCK, h.size);
    h.file.slice(off, end).arrayBuffer().then((ab) => {
      if (readers.get(r.id) !== r) return;
      const buf = new Uint8Array(ab);
      if (r.loadingOff === off) r.loadingOff = -1;
      if (r.curBuf === null || off < r.curOff || off >= r.curOff + r.curBuf.length) {
        if (r.curBuf !== null && off === r.curOff + r.curBuf.length) {
          r.nextOff = off;
          r.nextBuf = buf;
        } else {
          r.curOff = off;
          r.curBuf = buf;
        }
      } else {
        r.nextOff = off;
        r.nextBuf = buf;
      }
      wake();
    }).catch(() => {
      if (readers.get(r.id) !== r) return;
      r.loadingOff = -1;
      r.err = true;
      wake();
    });
  }

  // ---- Receiver async writer (OPFS createWritable or coalesced Blob fallback) ----
  async function flushRecv(h) {
    if (h.flushing) return;
    h.flushing = true;
    try {
      if (h.mode === "init") {
        const dir = await getOpfsDir();
        if (h.closed && !h.finishing) { h.flushing = false; return; }
        if (dir) {
          const fname = "f_" + h.id;
          const fh = await dir.getFileHandle(fname, { create: true });
          h.opfsDir = dir;
          h.opfsName = fname;
          h.opfsHandle = fh;
          h.writable = await fh.createWritable();
          h.mode = "opfs";
        } else {
          h.mode = "blob";
          h.blobParts = [];
          h.pendingParts = [];
          h.pendingBytes = 0;
        }
      }
      while (h.queue.length > 0 && !h.error) {
        if (h.closed && !h.finishing) break;
        if (h.mode === "opfs") {
          // Wait briefly to coalesce tiny 16 KB chunks into >= 256 KB writes unless finishing
          if (!h.finishing && h.queuedBytes < OPFS_COALESCE_MIN) {
            if (!h.flushTimer) {
              h.flushTimer = setTimeout(() => {
                h.flushTimer = null;
                h.forceFlush = true;
                flushRecv(h);
              }, 35);
            }
            if (!h.forceFlush) break;
          }
          h.forceFlush = false;
          if (h.flushTimer) { clearTimeout(h.flushTimer); h.flushTimer = null; }
          // Merge contiguous queued chunks into a single write (50x+ faster OPFS throughput!)
          const first = h.queue.shift();
          h.queuedBytes -= first.data.length;
          const batch = [first];
          let startOff = first.offset;
          let totalLen = first.data.length;
          while (h.queue.length > 0 && h.queue[0].offset === startOff + totalLen && totalLen + h.queue[0].data.length <= OPFS_COALESCE_MAX) {
            const nxt = h.queue.shift();
            h.queuedBytes -= nxt.data.length;
            batch.push(nxt);
            totalLen += nxt.data.length;
          }
          let payload;
          if (batch.length === 1) {
            payload = batch[0].data;
          } else {
            payload = new Uint8Array(totalLen);
            let pos = 0;
            for (const item of batch) { payload.set(item.data, pos); pos += item.data.length; }
          }
          await h.writable.write({ type: "write", position: startOff, data: payload });
          const end = startOff + totalLen;
          if (end > h.flushed) h.flushed = end;
        } else {
          const item = h.queue.shift();
          h.queuedBytes -= item.data.length;
          if (item.offset === h.flushed) {
            h.pendingParts.push(item.data);
            h.pendingBytes += item.data.length;
            if (h.pendingBytes >= BLOB_BUCKET) {
              h.blobParts.push(new Blob(h.pendingParts));
              h.pendingParts = [];
              h.pendingBytes = 0;
            }
            h.flushed = item.offset + item.data.length;
          }
        }
      }
      if (h.finishing && !h.ready && !h.error && h.queue.length === 0) {
        if (h.mode === "opfs") {
          await h.writable.close();
          h.writable = null;
          h.file = await h.opfsHandle.getFile();
        } else {
          if (h.pendingParts.length > 0) {
            h.blobParts.push(new Blob(h.pendingParts));
            h.pendingParts = [];
            h.pendingBytes = 0;
          }
          h.file = new File(h.blobParts, h.name);
          h.blobParts = null;
        }
        h.kind = "file";
        h.ready = true;
      }
    } catch (e) {
      h.error = (e && e.name === "QuotaExceededError")
        ? "Disk full or browser storage quota exceeded"
        : ("Storage write failed: " + (e && e.message ? e.message : String(e)));
      if (h.writable) {
        try { await h.writable.abort(); } catch (_) {}
        h.writable = null;
      }
    }
    h.flushing = false;
    wake();
    const shouldContinue = !h.error && (!h.closed || h.finishing) && (
      (h.finishing && !h.ready) ||
      (h.queue.length > 0 && (h.mode !== "opfs" || h.queuedBytes >= OPFS_COALESCE_MIN || h.forceFlush))
    );
    if (shouldContinue) flushRecv(h);
  }

  // ---- Sloppy externs ----
  sloppy.env.io_dragging = () => BigInt(dragDepth > 0 ? 1 : 0);

  sloppy.env.io_storage_mode = () => BigInt(opfsState === 1 ? 1 : 0);

  sloppy.env.io_pick_files = () => {
    if (typeof document === "undefined") return;
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.style.display = "none";
    document.body.appendChild(input);
    let done = false;
    const finish = () => { if (done) return; done = true; input.remove(); };
    input.addEventListener("change", () => {
      if (input.files) {
        for (let i = 0; i < input.files.length; i++) registerFile(input.files[i]);
      }
      finish();
    });
    input.addEventListener("cancel", finish);
    const open = () => { try { input.click(); } catch (_) { finish(); } };
    if (navigator.userActivation && !navigator.userActivation.isActive) pickPending = open;
    else open();
  };

  sloppy.env.io_poll_added = (namePtr, nameCap, metaPtr) => {
    if (addedQueue.length === 0) return -1n;
    const item = addedQueue.shift();
    const meta = memI64();
    const idx = Number(metaPtr) >> 3;
    meta[idx] = BigInt(item.id);
    meta[idx + 1] = BigInt(item.size);
    return BigInt(writeUtf8(item.name, namePtr, nameCap));
  };

  sloppy.env.io_read_chunk = (readerIdBig, handleIdBig, offsetBig, maxLenBig, dstPtr) => {
    const readerId = Number(readerIdBig);
    const handleId = Number(handleIdBig);
    const offset = Number(offsetBig);
    const maxLen = Number(maxLenBig);
    const h = handles.get(handleId);
    if (!h || !h.file) return -2n;
    if (offset >= h.size) return 0n;
    const want = Math.min(maxLen, h.size - offset);
    let r = readers.get(readerId);
    if (!r || r.handleId !== handleId) {
      r = { id: readerId, handleId, curOff: -1, curBuf: null, nextOff: -1, nextBuf: null, loadingOff: -1, err: false };
      readers.set(readerId, r);
    }
    if (r.err) return -2n;
    // Promote prefetched nextBuf if offset moved into it
    if (r.nextBuf !== null && offset >= r.nextOff && offset + want <= r.nextOff + r.nextBuf.length) {
      r.curOff = r.nextOff;
      r.curBuf = r.nextBuf;
      r.nextOff = -1;
      r.nextBuf = null;
    }
    if (r.curBuf !== null && offset >= r.curOff && offset + want <= r.curOff + r.curBuf.length) {
      const start = offset - r.curOff;
      memU8().set(r.curBuf.subarray(start, start + want), Number(dstPtr));
      // Prefetch next 512 KB block once we are halfway through the current one
      const nextBlockOff = r.curOff + r.curBuf.length;
      if (r.nextBuf === null && nextBlockOff < h.size && start + want >= r.curBuf.length / 2) {
        startLoadBlock(r, h, nextBlockOff);
      }
      return BigInt(want);
    }
    startLoadBlock(r, h, offset);
    return -1n;
  };

  sloppy.env.io_read_close = (readerIdBig) => {
    readers.delete(Number(readerIdBig));
  };

  sloppy.env.io_recv_open = (namePtr, nameLen, sizeBig) => {
    const id = nextId++;
    const name = sloppy.text(namePtr, nameLen);
    const size = Number(sizeBig);
    const h = {
      id, kind: "recv", name, size, file: null,
      mode: "init", queue: [], queuedBytes: 0, flushed: 0,
      flushing: false, finishing: false, ready: false, closed: false, error: null,
      flushTimer: null, forceFlush: false,
      opfsDir: null, opfsName: null, opfsHandle: null, writable: null,
      blobParts: null, pendingParts: null, pendingBytes: 0,
    };
    handles.set(id, h);
    flushRecv(h);
    return BigInt(id);
  };

  sloppy.env.io_recv_write = (handleIdBig, offsetBig, ptr, lenBig) => {
    const h = handles.get(Number(handleIdBig));
    if (!h || h.error || h.closed) return 0n;
    const len = Number(lenBig);
    if (len > 0) {
      const copy = memU8().slice(Number(ptr), Number(ptr) + len);
      h.queue.push({ offset: Number(offsetBig), data: copy });
      h.queuedBytes += len;
      flushRecv(h);
    }
    return 1n;
  };

  sloppy.env.io_recv_flushed = (handleIdBig) => {
    const h = handles.get(Number(handleIdBig));
    if (!h || h.error) return -1n;
    return BigInt(h.flushed);
  };

  sloppy.env.io_recv_finish = (handleIdBig) => {
    const h = handles.get(Number(handleIdBig));
    if (!h) return;
    h.finishing = true;
    flushRecv(h);
  };

  sloppy.env.io_recv_ready = (handleIdBig) => {
    const h = handles.get(Number(handleIdBig));
    if (!h || h.error) return -1n;
    return BigInt(h.ready ? 1 : 0);
  };

  sloppy.env.io_recv_error = (handleIdBig, outPtr, cap) => {
    const h = handles.get(Number(handleIdBig));
    if (!h || !h.error) return 0n;
    return BigInt(writeUtf8(h.error, outPtr, cap));
  };

  sloppy.env.io_download = (handleIdBig, namePtr, nameLen) => {
    const h = handles.get(Number(handleIdBig));
    if (!h || !h.file) return 0n;
    const name = Number(nameLen) > 0 ? sloppy.text(namePtr, nameLen) : h.name;
    dlQueue.push({ file: h.file, name });
    if (!dlTimer) pumpDownloads();
    return 1n;
  };

  sloppy.env.io_free = (handleIdBig) => {
    const id = Number(handleIdBig);
    const h = handles.get(id);
    if (!h) return;
    h.closed = true;
    h.finishing = false;
    h.queue = [];
    h.queuedBytes = 0;
    if (h.flushTimer) { clearTimeout(h.flushTimer); h.flushTimer = null; }
    h.blobParts = null;
    h.pendingParts = null;
    handles.delete(id);
    for (const [rid, r] of readers) {
      if (r.handleId === id) readers.delete(rid);
    }
    if (h.writable) {
      h.writable.abort().catch(() => {});
      h.writable = null;
    }
    if (h.opfsDir && h.opfsName) {
      h.opfsDir.removeEntry(h.opfsName).catch(() => {});
    }
  };
})();
