# How the compiler is put together

A guide for working on Sloppy itself: where things are, what state each part owns, and how to
check a change. The compiler is written in Sloppy (`compiler/`, ~24k lines); `stage0/` is a
C compiler for a subset of Sloppy that builds it the first time.

## Building

```sh
tools/bootstrap.sh       # stage0 (C) -> sloppy1 -> sloppy2 -> sloppy3; sloppy2 == sloppy3; bin/sloppy
bin/sloppy build compiler/main.jo -o bin/sloppy.new && mv bin/sloppy.new bin/sloppy   # after a change
```

The compiler and its library are one version: `lib/VERSION` holds the library's, and the compiler
refuses a library whose version is not its own `SLOPPY_VERSION` (a compiler of another version
reading it builds programs that come out quietly wrong). In a checkout, after a pull that changed
the version, run `tools/bootstrap.sh` once; between versions `bin/sloppy` must still be at least
as new as `lib/` (a library using something newer than an old `bin/sloppy` provides, such as
`PROGRAM_BUILD_ID`, is fixed the same way). Released builds always ship the two together.
`tools/bumpversion.py` changes both versions (docs/RELEASING.md).

Rebuild `bin/sloppy` after changing the compiler (the tests use it), and run the bootstrap
before committing: the compiler's own code must stay within what `stage0` understands (for
example, a closure may not change a variable it captured, and some newer library functions
are missing there). The library (`lib/`) is read at every compile, so library changes need no
rebuild.

## The pipeline

| step | files | what it does |
|---|---|---|
| lex | `lex.jo` | source text to tokens, with INDENT/DEDENT for blocks |
| parse | `parse.jo`, `ast.jo` | tokens to AST nodes |
| check | `check.jo`, `expr.jo`, `types.jo` | modules and scopes, type inference, overloads, generic instances; rewrites nodes in place |
| lower | `lower.jo`, `ir.jo` | typed AST to IR: reference counting, copy-on-write, closures, formatting |
| optimize | `opt.jo`; release only: `inline.jo`, `loops.jo` | folding, copy propagation, dead code; inlining, loop versioning and vectorizing |
| code | `x64.jo`, `arm64.jo`, `wasm.jo`, `spirv.jo`, `glsl.jo` | register allocation and x86-64 encoding; arm64 (linear-scan register allocation, the same analysis); WebAssembly; shaders and compute functions as SPIR-V, shaders as GLSL |
| write | `elf.jo`, `pe.jo`, `macho.jo`, `dwarf.jo`, `pdb.jo` | Linux, Windows and macOS executables, debug information (`-g`: variables and frames, from x64.jo's `dbg_function`; printers in `lib/debug`, tested by `tools/dbgtest.py`) |
| drive | `main.jo`, `new.jo`, `fmt.jo`, `pkg.jo` | the command line, targets and the build block, the order of the above; `sloppy new` (its templates: `lib/new/*.jo`); `sloppy fmt`; packages (`tools/pkgtest.py`) |
| editors | `ide.jo`, `lsp.jo` | what a check learned, as lines; the language server |
| live | `repl.jo`, `watch.jo` | the interactive prompt; hot reloading |

Functions are compiled one at a time from the roots (`main`, top-level code, exports): lowering a
call queues its callee (`lf_of_inst`), so only what is used is compiled, the standard library
included.

WebAssembly keeps what a function holds in memory (its frame slots: structs, fixed-size arrays,
anything whose address is taken) on a shadow stack of 8 MiB below the heap, with the program's
globals below it. Each function with a frame checks the room left (globals `$sp - $sp_lim`) before
it takes it, and calls the import `__wasm_stack_overflow` (`lib/web/runtime.js`: a panic that says
so) when there is too little; a task's stack moves `$sp_lim` with it. In release builds' frames
over 1 KB, slots share memory when their contents are never needed at the same time (`wasm_frame`,
from what `wasm_live`'s walk learns): a slot's range runs over every use of its address and of
values worked out from it, over the whole outermost loop around them, and over the whole function
when such a value may be kept (stored, returned, given to JavaScript or to a function whose
summary, `w_keeps_of`, says it may keep that parameter). `sloppy build --target wasm
--stack-report[=N]` lists the largest frames.

## State

The compiler is a batch program: most state is global and lives for one compile.

- **Nodes** (`ast.jo`): one array, referred to by index; node 0 means none. The fields `a`, `b`,
  `c`, `aux`, `sval`, `ival` mean different things for different kinds: the parser function
  that makes a kind (`mk(.kind, ...)` in `parse.jo`) shows what goes where. The checker rewrites nodes in place (a conversion
  moves the old content to a fresh node and wraps it).
- **Types** (`types.jo`): one array; concrete types are interned, so equal types have equal
  ids. Structs, enums and unions are `StructInfo`s with their fields.
- **Positions**: `mkpos(file, offset)`; `files[]` holds the sources. Errors go through
  `fatal(pos, msg)`, which prints `file:line:col: error: msg` and exits with status 1 (or, in the
  language server, records the error). `ice(msg)` is for states that cannot happen.
- **Function instances** (`fns`, `check.jo`): one per function and set of type arguments; the
  lowering queue (`lfuncs`) refers to them.
- **Target settings** (`target_wasm`, `target_windows`, `ptr_size`): set once by `setup_target`
  (`main.jo`) for building, checking and the language server alike.

The language server and `sloppy watch` check in a fresh process each time (fork on Linux; on
Windows the language server starts `sloppy lsp --child`), so global state never has to be
reset. The prompt compiles each input in its own process, after taking a copy of its memory
(`lib/std/snapshot.jo`): an error (`fatal`, through `stop`) jumps back to the prompt, which puts
the copy back.

## Tests

| command | what |
|---|---|
| `python3 tools/runtests.py --compiler sloppy [--release] [--target wasm\|windows] [pattern]` | programs in `tests/t` against their `.out`; then `tests/backtrace`, `tests/unit` (`sloppy test`), `tests/fmt` (and that the compiler and library are laid out by `sloppy fmt`), `tests/errors`, `tests/repl` |
| `python3 tools/runtests.py` | the same programs through the C bootstrap compiler |
| `python3 tools/lsptest.py` | the language server, driven as an editor does |
| `python3 tools/rendertest.py --no-gpu` | games rendered by the software renderer against reference frames |
| `python3 tools/macrender.py --host user@mac [--renderer gl\|glsoft\|metal] [name...]` | the same games and render scenes cross-built for macOS, run on a real Mac over ssh (OpenGL, Apple's software OpenGL, Metal), their frames fetched and compared as rendertest.py compares GPU frames. The Mac needs nothing installed. The one it has run on is the user's own MacBook (Apple M5 Pro): use it only with their OK for that task |
| `python3 tools/deflatecheck.py` | `deflate`'s output read back by Python's zlib (native and wasm), on inputs of each kind; a stepped `Deflater` gives the same bytes |
| `python3 tools/inflatecheck.py` | `inflate` on Python zlib's streams (native and wasm): levels 0-9, each strategy, matches 32768 back, zlib's wrapper; cut short (none) and with bytes changed (none where zlib finds damage, its bytes where it reads them); a stepped `Inflater` agrees |
| `python3 tools/watchtest.py` | hot reloading |
| `python3 tools/fuzz.py 100` | random valid programs, built four ways, must agree |
| `python3 tools/gpufuzz.py 100 [--shaders]` | random compute functions on the CPU, the GPU and lavapipe (or fragment shaders: software, OpenGL, Vulkan) must agree; `--reduce` shrinks a failure |
| `python3 tools/fuzz_errors.py 2000` | real programs broken at random: the compiler must give an error, never crash |
| `python3 tools/speedcheck.py [--base REV] [--release]` | compile speed against an earlier commit (default the one before): the instructions compiling bench/big.jo, the compiler and the games takes; fails above 1% (CI runs it on every push) |
| `python3 tools/parcheck.py --workers 4 [--reference-compiler path]` | serial/parallel byte identity for native, Linux arm64 and macOS, default/release with and without `-g`; optionally also compare serial bytes with an earlier compiler |
| `python3 tools/parbench.py [--base-compiler path] [--release] --json results.json` | compile work with one and four workers, including child instructions, actual worker counts, and raw phase diagnostics; builds one program at a time and honors the normal fork threshold |

Adding a test:
- a program: `tests/t/name.jo` and its expected output `tests/t/name.out` (output after a
  panic ends with `[exit 101] panic: ...`). Add `# requires: sloppy` near the top if the C
  bootstrap compiler cannot build it.
- an error: `tests/errors/name.jo` whose first line is `# error: <part of the message>`; the
  compiler must exit with status 1 and that message (a crash fails the test).
- a backtrace: `tests/backtrace/name.jo` with all of stderr in `.out`.

Windows programs are tested under Wine locally (`--target windows`, see the runner) and on
Windows itself in CI. Linux arm64 programs (`--target linux-arm64`) run under qemu: the runner
uses `qemu-aarch64-static` (static programs only), or an arm64 container with a whole system
(C libraries, Mesa) through `SLOPPY_ARM64_RUN="podman exec <container>"`; CI runs the tests on
an arm64 machine, and the compiler compiling itself there must give the same bytes.
`tools/fuzz.py --arm64` also builds each random program for arm64 (debug and release) and runs
it under qemu (each night in CI).

## Looking inside

- `sloppy build file.jo --ir`: the IR of each function as it is emitted.
- `sloppy build file.jo --time`: time per phase.
- `SLOPPY_PAR_TIME=1`: release optimization and worker fork/emit/pack/read/join diagnostics.
- `tools/parbench.py`: record those diagnostics and whole-build user instruction counts with
  one and four workers. `--env NAME=VALUE` applies an experimental setting to the new compiler
  only. `--json` also preserves `PHASE` instruction readings when using an instrumented compiler.
  Phase milliseconds depend on scheduling; use instruction counts on a shared machine.
  `tools/speedcheck.py` deliberately forces one worker and checks serial cost instead.
- Function metadata in `x64.jo`: analysis fixes the virtual-register array sizes before
  allocation and emission. Hot passes retain unique buffer addresses until the next function;
  none of their callees resize those arrays. The prologue deliberately copies the location
  table while shuffling incoming arguments: its writes still go through the array's
  copy-on-write path, and the cached pointer is refreshed before the shuffle and after restore.
- Optimizer operands in `opt.jo`: `o_buf_store` owns a reusable buffer, `o_buf` points into it,
  and `o_buf_n` is the number of valid entries. Calls grow the owner when necessary; ordinary
  instructions write at most three entries. Finish consuming the entries before collecting
  operands again, and refresh the pointer whenever the owner grows.
- Lazy-body scanning in `lex.jo` skips eight ordinary bytes at once, bounded by the current
  source window. The first matching newline, comment marker or quote is handled by the
  existing byte scanner; word subtraction can mark later bytes too, so only the first match
  is used. Comments use bounded newline search, and indentation skips complete groups of
  four spaces before handling tabs, CR and remaining spaces. Fixed token properties are
  indexed by token kind. String/interpolation handling and body boundaries are unchanged.
- Overload selection in `expr.jo` scores candidates without formatting rejection messages.
  If every candidate fails, it repeats the candidate walk with the original diagnostics.
  Untyped arguments are checked once, before either walk. The editor keeps one eager walk
  so declaration/reference records are produced once. Intrinsic recognition indexes the
  interned name IDs registered in the universe; it does not replace symbol resolution.
- Type finalization in `check.jo` takes an unshared node buffer at each `zonk_tree` root.
  Recursive calls reuse it, leaving concrete type IDs unchanged. Zonking an open type can
  resolve fields and grow the AST, so the pointer must be refreshed immediately afterward.
- `SLOPPY_STOP=lex|parse sloppy check file.jo`: stop early.
- `SLOPPY_RASTAT=1` / `SLOPPY_RADUMP=<function>`: register allocation statistics / decisions.
- `sloppy lsp --dump file.jo`: the lines a check writes for the language server.
- A compiler crash prints a backtrace with Sloppy line numbers, like any Sloppy program.
