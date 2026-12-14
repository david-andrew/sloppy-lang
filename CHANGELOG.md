# Changelog

## Unreleased

## 0.47.1

- Web: `retry()` on a `sloppy:error` for a download given up (and #log's "try again") goes on from the bytes kept instead of starting again from nothing.
- Web: `sloppy.beforeRun(promise)` in a build's `js` file holds the program's start until the promise is done (a file the game needs first, fetched beside the module).

## 0.47.0

- Web: a `--wasm-file` page rides out a dropped connection. A download that failed was tried once more at once, from the start, so a phone whose connection dropped twice (a tower handoff, a tunnel; Aegean Skies' 41 MB module on 5G) got only "error: AbortError: The operation was aborted." Now a failed download is tried again once the page is visible and online, after a wait growing from 1 to 8 seconds; from the third try on it goes on from the byte it stopped at (a Range request); it gives up after 6 tries in a row that bring no new bytes (30 in all), and at once on a 4xx status (but 408 and 429) or a file that is not a module. "loading…" says when it is waiting or trying again, and `sloppy:loading` events tell a page's own overlay.
- Web: a page can show errors itself: `preventDefault()` on the `sloppy:error` event keeps `#log` hidden, and when the module could not be downloaded the event's `retry()` loads it again (`#log` has a "try again" button for it). The errors are added to `#log` instead of replacing its text, so the program's output written there before stays.

## 0.46.0

- Web: an empty upload (`set_instances` or `update_mesh` with an empty array, an empty uniform array) no longer uploads the rest of memory. WebGL2 reads a length of 0 with a memory view and an offset as "to the end of the view", so an empty array whose memory was reserved sent tens to hundreds of MB to the GPU: 100-600 ms stalls on a phone. A size of 0 is now said as a size, and empty sub-uploads and uniform arrays are not made.

- Web builds: a stack overflow stops the program with "panic: stack overflow" (how much the call needed, how much of the stack was left) instead of writing over the program's globals. A web page keeps its structs and fixed-size arrays on a stack of its own in memory, below the heap, with the globals below it; nothing checked its end, so frames past it silently overwrote globals, the library's among them (Aegean Skies' situations crashed at start, `memory access out of bounds` or a panic inside a panic, and normal play came within 12 KB of it). Each function that takes stack now checks the room left first (a compare and a branch); a task's stack (64 KB, in the heap) is checked the same way.
- Web builds: struct temporaries that are never needed at the same time share their function's frame, as values share locals: a slot is in use from the first to the last use of its address and of anything worked out from it, over the whole of any loop around those, and for the whole function when its address may be kept (stored, returned, given to JavaScript, or to a function that may keep it, which is worked out from that function's code). In `--release` builds, frames over 1 KB are laid out so (debug builds, the default while working, keep each temporary apart and compile as fast as before). Aegean Skies' release build: `init_aegean` 517,376 bytes to 99,488, `update_frame` 254,960 to 33,200, `load_scenario` 166,224 to 35,568, `build_scenario` 113,424 to 32,416, `build_hand` 151,520 to 73,936.
- Web builds: the stack is 8 MiB, as a native program's main thread has (it was 1 MiB).
- `sloppy build --target wasm --stack-report` lists the 20 largest stack frames (`--stack-report=N`: N), with their sizes and where their functions are declared.

## 0.45.2

- The compiler could crash while lexing ("memory access at 0x...800000 in lex, called from parse_string_token"): for each bracket or operator it read the two bytes after it unchecked, and a string interpolation's expression is lexed as a string of its own, so `"{f(x)}"` read a byte past that string's terminating 0. That crashed only when the string's block ended the allocator's 8 MB chunk, which depends on all that was compiled before (Aegean Skies hit it on one branch, on GitHub's runners). The lexer now reads no byte past the source's end, in strings and character codes too. Compile time +0.15% at most.

## 0.45.1

- Software renderer: triangles are clipped to a guard band (|x| and |y| at most 8 w) as well as the near plane, as GPUs do. A corner with w near 0 (a point nearly beside the eye, or one at infinity, `vec4(dir, 0)`, nearly at right angles to the view) went to the rasterizer millions of pixels out, past what f32 edge functions and perspective interpolation hold: Aegean Skies' dusk sky band drew as hard wedges of saturated red and cyan over the sun. A render scene (`sky_band`: a band at infinity all round the eye) and unit test cases check it.

## 0.45.0

- Web builds: the build block's `head = "head.html"` puts that file's tags in the page's `<head>` after the title (a description, Open Graph and Twitter link previews, icons, a manifest, a theme color); a head with its own icon link or viewport meta has it in place of the page's. `page_files = "web"` writes every file under that directory beside the page, in the same sub-directories (or into the zip), for the head to name. With `--wasm-file` too; a page file named as the page or its module is an error. `tools/webpagecheck.py` checks all three outputs and the mistakes.

## 0.44.0

- A mesh (`mesh`, `cube_mesh` and the other shapes, a loaded model's) and an `instance_buffer` are deleted once the program holds no copy of them: their buffers and vertex arrays, on every renderer. Before, each one made stayed until the program ended; Aegean Skies counted about 6,400 buffers made and none deleted in three minutes on a phone. As GPU buffers are, each has a token its copies share; when only the library's list holds it, it is gone. The list is looked at as a frame starts, once it has twice as many as after the last look, so a program making and dropping one a frame holds at most about twice what it keeps. Keep a mesh in a variable (or in anything kept) for as long as it is drawn; `update_mesh` and `set_instances` still reuse one in place.

## 0.43.2

- `deflate` (and so `save_png`, screenshots and saves) could write a stream other decoders reject ("invalid distance too far back"): in the first 32 KB, the end of a hash chain was taken for a match at the byte before the input, which is 0, so data with long zero runs (dark frames after PNG filtering, about 4% of them) sometimes got a distance one past the start. Sloppy's own `inflate` refused those streams too. `tools/deflatecheck.py` now also checks 48 dark PNG-like frames with Python's zlib.

## 0.43.1

- GLSL: a logical shift right is masked after it (`(uint(x) >> c) & (0xFFFFFFFFu >> c)`), also in GPU buffer reads: Adreno 650 under ANGLE shifts a uint made from a negative int arithmetically, so integer hashes (noise) of negative cells came out wrong on the phone in both stages. Division, remainder, comparison and conversion of such uints were checked right there.
- GLSL: an integer literal above 2147483647 is written `int(NNNu)`, not a decimal int literal too large for int.

- GLSL: `sample()` outside the fragment stage is `textureLod(t, uv, 0.0)`, the full-size image said outright as the SPIR-V does (an implicit level in a vertex shader is left to the driver; on an Adreno phone a vertex shader's texture values came out wrong near the camera). Fragment shaders are unchanged.

- Web: when the browser takes the WebGL context away (a GPU reset, a phone short of memory), the page says so once (in #log and as a `sloppy:error` event) instead of the errors that follow from a lost context; the largest texture size is kept from the live context (a lost one read 0, so a one-row GPU buffer panicked as "too large for OpenGL here").

## 0.43.0

- `inflate` is more than ten times faster. It decodes with tables of each code's first 11 bits
  (10 for distances), whose entries hold extra bits too where they fit; longer codes go a bit
  at a time. It reads the input 8 bytes at a time from the bit it is at, copies matches 8 bytes
  at a time, and writes into room made ahead, doubled when it runs out. Aegean Skies' music (a
  241 KB raw deflate stream, 553 KB out) took 114M instructions, 206 per byte out, and now
  takes 9.2M, 16.6 per byte (release, x86-64, counted by valgrind). In wasm under node it went
  from 30 ms to 3.1 ms. PNG loading gains the same way: breakwater.png (1280×720) spent 260M
  instructions inflating and now spends 26M, and the whole `load_png` went from 639M to 405M
  (the rest is undoing PNG's filters).
- `inflater(src, start)` inflates a few milliseconds at a time, as `deflater` deflates: `step(s,
  seconds)` (true when done), `progress` and `result` (none for a damaged stream). It runs the
  same code as `inflate`.
- `inflate` rejects damage that zlib rejects and it let through: a stored block whose length's
  complement is wrong, codes that leave bit strings unused (zlib allows only none at all, or a
  single 1-bit code), and more than 286 literal/length or 30 distance codes.
- The `Inflate` and `Huff` structs are gone; they were inflate's workings.
- `tools/inflatecheck.py` (in CI) runs `inflate` and a stepped `Inflater` on Python zlib's
  streams, native and wasm: every level and strategy, matches 32768 back, zlib's wrapper. It
  also tries them cut short and with bytes changed, against what zlib makes of them.

## 0.42.1

- A draw (`draw`, `draw_instanced`, `draw_indirect`) with a `Shader` that was never made panics,
  saying so. That is an empty `Shader`: a variable of that type not yet given `make_shader`'s
  result. Every renderer used to draw nothing, so what showed was whatever lay under it.
  Aegean Skies' island came out white and flat at sea level with Surf and the wind study both
  on. Its ground's shader was made only on another path, so the ground was never drawn, on the
  software renderer, OpenGL and Vulkan alike.

## 0.42.0

First runs on a real Mac (Apple M5 Pro): every game and render scene now draws its reference
frame with Apple's OpenGL, Apple's software OpenGL and Metal.

- macOS (arm64): a C function's fixed arguments past the eight registers go on the stack at their
  own size, each aligned to it, as Apple's ABI has them; they took 8-byte slots, as on Linux. A C
  call with more than eight integer (or float) arguments read the later ones wrongly:
  `glBlitFramebuffer`'s filter came through as 0, so `copy_depth` did nothing on OpenGL (macOS
  CI's failure), nor did presenting a fixed-size capture. Variadic arguments keep their 8-byte
  slots.
- Metal: integer (flat) shader outputs come from a triangle's last vertex, as on OpenGL and
  Vulkan: a program with flat outputs draws through indices that put each primitive's last vertex
  first (Metal has no provoking-vertex setting); indirect draws of such programs still take the
  first vertex.
- Metal: blits, compute functions and draws run in the order they were recorded (a fence between
  each pair of encoders). Shaders reach buffers by address, so Metal's own tracking let a draw read
  a compute function's writes (an indirect draw's instance count) before they were done, and a
  compute function's atomics run before an `upload` into the same buffer had landed.
- Metal: `ivec2(v)` of a float vector computes `v` once (it was computed per component, so a call
  in it ran twice); an entry function's `mut` uniforms parameter is a private copy, as on GLSL
  (the generated MSL did not compile).
- tests/render/reversed_scene.jo: the ground in 10 m squares. Apple's software OpenGL, which macOS
  CI draws with, loses most of a single 400 m triangle reaching far off the screen (with or
  without reversed depth, shadows or post effects); there `reversed_depth()` rightly returns false.
- macOS: a screenshot run (`SLOPPY_SCREENSHOT`), or any run with `SLOPPY_HEADLESS=1`, opens no
  window: Metal draws into its own screen texture, OpenGL into a framebuffer of a context with
  no view, the software renderer into memory; no Dock icon, no events (`SLOPPY_HEADLESS=0` keeps
  the window).
- OpenGL: a shader's `Texture` with nothing in it samples a white texel, as on Vulkan, Metal and
  the software renderer (it was GL's incomplete texture 0: black, and on macOS a driver warning,
  "unit 0 GLD_TEXTURE_INDEX_2D is unloadable", from every 3D program).
- `tools/macrender.py --host user@mac [--renderer gl|glsoft|metal] [name...]`: the render test on
  a real Mac over ssh (cross-built here, run there, frames fetched and compared with
  rendertest.py's GPU limit). docs/GRAPHICS.md's table says what is true: Metal is opt-in with
  `SLOPPY_METAL=1`; OpenGL 4.1 is macOS's default and never has reversed depth.

- GLSL: a shader reads its input where it is, never through a struct holding a copy of it. On
  Adreno 650 (Chrome, ANGLE) such copies read wrong: Aegean Skies' terrain noise came out as a
  radial fan, its woods vanished, and with log depth a gull drew in front of a nearer lamp post.
  - A fragment function's fields come from their varyings (`v_world`), and its position is
    gl_FragCoord.
  - A vertex function's vertex comes from its attributes (`a_pos`), and its instance from
    theirs (`i_model`).
  - The same holds in helpers given the input, at any depth (they are specialized, as for
    uniforms), and through a variable given the input and never changed.
  - A struct is made only where a value is needed whole (returned, changed, a `mut` argument).
  - A value the shader makes of the fragment input's type with the input's own position
    (`O(i.pos, ...)`) reads its position as gl_FragCoord. One with another position carries a
    flag instead. gl_FragCoord is never copied into a struct that is read.
  - Almost every shader's GLSL changes once, so browsers link them again after a deploy. A stage
    that reads none of its input is unchanged, and so are SPIR-V and Metal.
- GLSL: a vertex function writes its outputs where they go (gl_Position, its varyings), not into a
  struct that main then copies from. Near the camera on Adreno 650, values Aegean Skies' terrain
  vertex shader computed (an orchard share, a texture-fetched field share) came out wrong.
  - The function is void. A returned constructor writes each field, and a variable the output
    is built in (`r = O(...)`, `r.f = x`, then `r`) is the outputs themselves, read back from
    them too.
  - A helper whose result is returned, or given to that variable and then changed
    (`o = lit_vs(v, u)`, `o.pos = ...`), writes them through a void version of its own, at any
    depth.
  - Only passing that value on whole (to another function, or copied) keeps the old struct and
    copy. None of Aegean's 170 vertex shaders does.

## 0.41.0

Several colors from one draw.

- A fragment function may return a struct of 1 to 4 `vec4` fields: field i is written to color
  i of the render target. `render_target(w, h, colors = n)` makes a target of 1 to 4 colors,
  `rt.colors[i]` (`rt.texture` is `rt.colors[0]`); `draw_target(..., color = i)` shows one.
  GLSL `layout(location = i)` outputs and `glDrawBuffers`, SPIR-V output locations with Vulkan
  pipelines kept by the number of colors, Metal `[[color(i)]]`, and one image per color in the
  software renderer; `blend` and `color_write` apply to each.
- A shader of fewer colors than the target (2D drawing and the library's 3D too) leaves the
  others unchanged; one of more colors than the target panics, saying so. Sampling any color of
  the target drawn into panics, as for one. `clear()` clears every color.
- Compile errors: a field that is not a `vec4`, more than 4 fields, or the same struct as the
  vertex function's output.
- Shaders returning a `vec4` are translated byte for byte as before.
- Vulkan: `independentBlend` is turned on where the device has it.

Fixes:

- GLSL: a fragment function's position field (`i.pos`, also read in a helper given `i`) is read
  as `gl_FragCoord` itself, not through a struct holding a copy of it. Adreno 650 under ANGLE got
  `w` wrong from the copy, so logarithmic depth from `i.pos.w` hid what was near. Only fragment
  shaders that read the position change; a stage that makes a value of the input's type or
  writes its position keeps the copy.
- The compiler refuses a standard library of another version than its own, saying what to do
  (rebuild with `tools/bootstrap.sh`, or point `SLOPPY_LIB` at the matching library): a 0.38.4
  compiler reading 0.40.0's library built programs that came out quietly wrong. `lib/VERSION`
  holds the library's version; `tools/bumpversion.py X.Y.Z` sets it and `SLOPPY_VERSION` together
  (docs/RELEASING.md), and `tools/versioncheck.py` (in CI and the release) checks they agree.
  `sloppy --version` and `sloppy upgrade` still work with a mismatched library.

## 0.40.0

Shader-written depth and reversed depth, for views of hundreds of kilometres without patching
generated shaders.

- `set_depth(d)` in a fragment function writes the fragment's depth (GLSL `gl_FragDepth`,
  SPIR-V `FragDepth` with `DepthReplacing`, Metal `[[depth(any)]]`; the software renderer tests
  and stores the value written). Only shaders that call it have a depth output, so the others
  keep early depth tests. A path that does not call it keeps the interpolated depth. In a vertex
  function it is a compile error. Logarithmic depth is `set_depth(log2(1.0 + 1.0 / i.pos.w) * k)`
  (`i.pos.w` is 1/w on every renderer).
- `reversed_depth()`: float depth cleared to 0, 1 at the near plane, `GL_LESS`/`GL_LEQUAL` made
  GREATER/GEQUAL underneath (so the library's and the game's depth tests keep meaning nearer),
  and clip z passed to the depth unit as it is, without the `(z + w) / 2` that lost everything at
  a million metres. `camera3d` becomes an infinite reversed perspective
  (`perspective_reversed(fov, aspect, near)`); shadow maps keep the usual depth; `far_depth()`
  gives the far plane's clip z for a sky or backdrop of your own. Vulkan, Metal and the software
  renderer have it; OpenGL where `glClipControl` exists (GL 4.5, `ARB_clip_control`,
  `EXT_clip_control`), WebGL where the browser has `EXT_clip_control`; elsewhere it returns
  false and changes nothing.
- Vulkan and Metal vertex stages choose between the two z conventions with a word of the push
  constants (a compare and a select per vertex; no extra pipelines), so their SPIR-V and Metal
  text changed once for every shader. The GLSL of shaders that do not call `set_depth` is
  unchanged, except the library's sky, whose far-plane depth is now a uniform.
- docs/GRAPHICS.md: a Depth section, and why there is no `noinline` for shader functions (one
  call site in a loop over a small array keeps one copy in the driver's program).

## 0.39.0

Draw state in the API, and depth targets a later pass can sample (docs/GRAPHICS.md, "Draw state"
and "Depth targets that can be sampled"), on all five renderers.

- `depth_test(t)` (`enum DepthTest: off, nearer, nearer_or_equal, farther, farther_or_equal,
  equal, always`), `depth_write(on)`, `cull(c)` (`enum Cull: none, back, front`) and
  `color_write(on)` for `draw` and `draw_instanced`, in the style of `blend()`; `Blend` has
  `.screen` (1, 1 − source color) and `.none` (no blending). Each frame starts from the defaults
  (no depth test, depth writes on, no culling, colors written, alpha blending: what a draw saw
  before). Inside `draw_custom`'s `render`, the 3D pass's state is selected, and setters there
  last until it returns; the 3D pass, shadows, the sky, post effects and `render_image` set what
  they need and give the game's selection back. 2D shapes stay flat (no depth test, no culling).
  `clear()` clears everything whatever the masks; `clear_depth()` clears only the depth.
- `render_target(w, h, smooth, depth_texture = true)`: its depth is a 32-bit float texture,
  `rt.depth_texture`, sampled as any other (`.x`, 0 near .. 1 far). `RenderTarget` has the new
  field with a default, so one put together by hand still builds.
- A draw (or a 2D sprite) sampling the color or depth of the target it draws into panics, saying
  so, on every renderer (WebGL refuses it; elsewhere it was undefined).
- `copy_depth(from, to)`: one target's depth into another of the same size (a blit on OpenGL and
  WebGL, an image copy on Vulkan and Metal, a copy in the software renderer), also from
  `scene_depth()`.
- `post_effects(..., scene_depth = true)` keeps the 3D scene's depth in a texture, `scene_depth()`,
  for a pass of the game's own drawn into another target.
- The software renderer has the other depth functions (greater, equal, always...), the other blend
  factors (source color, destination alpha...), and writes no depth with the depth test off, as
  OpenGL.
- `tools/webtest.py` draws the new render scenes with WebGL in headless Chromium and compares them
  with their references (`tools/web_render.mjs`).

## 0.38.4

A shader's GLSL is the same text from build to build while its own code is, so browsers' program
caches (keyed by the source text) still hold it after a deploy.

- Generated names come from the shader's own code, not from the program's global numbering:
  functions are numbered per stage in the order the shader reaches them (`f_volume_vs_0`),
  locals and temporaries per function (`l_k_3`), structs and the other generated types per
  program (`S_VolumeOut_2`, shared by both stages). Before, any change anywhere in a program
  renumbered every shader's names (`f_volume_vs_3317` became `f_volume_vs_3324`), and the header
  named the file and line, so after each deploy a browser compiled and linked every program cold
  again: Aegean Skies' title took about 18 s on a phone instead of 11.
- The GLSL header names the shader's functions without their place (`// sloppy shader:
  volume_vs`); where they are in the source is in `ShaderSource.where` instead, and a failed
  compile or link reports it (`--- sloppy source ---`, natively and on the web).
- Metal sources are named the same way (SPIR-V never had names or line information).
- `tools/shaderstable.py` (in CI) builds a program and variants of it (unrelated code and a
  shader added before, code moved, a change inside one shader) and checks that the unchanged
  shaders' GLSL, SPIR-V and Metal stay byte-identical and the changed one does not.
  `SLOPPY_GLSL_DUMP=dir` writes each program's GLSL stages there.

## 0.38.3

Headless GPU runs with `SLOPPY_FRAMES` alone (no display, no screenshot).

- With no display (`DISPLAY` and `WAYLAND_DISPLAY` unset), a run with `SLOPPY_FRAMES=n` and no
  screenshot draws headless on the GPU through Vulkan, as a `SLOPPY_SCREENSHOT` run does; it
  stopped with "cannot open a window" (only the software renderer ran with no display then).

## 0.38.2

OpenGL and WebGL warm up only the shaders a game will draw (`make_shader(src, warm = false)`,
`warm_up_later`), and a shader made again from the same source is linked once.

- `make_shader(src, warm = false)`: a shader the warm-ups leave alone, linked at its first draw or
  by `warm_up(sh)`; `warm_up_later(sh)` queues it (with parallel compiling, its link starts).
  `warm_up_shaders` linked every program made: 77 for Aegean Skies, about 35 of them drawn in a
  title and a minute of play, on a phone where one cold link took 2.8 s and the browser's program
  cache seemed too small for all of them.
- The library's 3D shaders are queued for a warm-up only while their feature is on: the lit
  shader once 3D is drawn, the shadow ones while shadows are on, the gradient sky's while it
  shows, the instanced ones when `draw_mesh_instanced` is used, skinned and PBR ones once loaded;
  one the game replaced is not linked. With shadows off and no instanced draw, a warm-up links 2
  library programs instead of 5. A warm-up makes the library's 3D shaders first if the game draws
  3D, so `warm_up()` on a loading screen covers the first 3D frame.
- Making a shader again from the same source gives the program made before (as Vulkan already
  did), linked once: Aegean Skies rebuilt its ship view for a new game and linked its two ship
  programs again during play (7 to 41 ms each on the phone, warm). These were not per-layout
  variants: an OpenGL program does not depend on the meshes or instance buffers drawn with it.

## 0.38.1

`set_wheel_scale` for a slower mouse wheel, and the wheel in web pages counted in notches.

- `set_wheel_scale(s)` (and `wheel_scale()`): how much a notch of the mouse wheel counts in
  `mouse_wheel`, and so in everything that scrolls by it (hud_scroll lists, text boxes, ui_ and
  layout lists, a game's own zoom): a setting for players who find the wheel too fast.
- In a web page the wheel counts in notches whatever the browser reports: lines (Firefox, 3 a
  notch), pixels (Chrome and Safari, 100 a notch) or pages. Each wheel event counted a whole
  notch, so a trackpad's stream of small ones scrolled many times too fast; now they glide.

## 0.38.0

Values in a binary form: `to_bytes` / `from_bytes` (any value to_text writes, with from_text's
tolerance of changed structs; Aegean Skies' saved world is 10.1 MB instead of 22.9 MB, and reads
back in a sixth of the time) and stepped `byte_writer` / `byte_reader`. The plain memory-image
functions that had these names are now `plain_bytes` / `plain_from_bytes`.

- `to_bytes(value)` and `from_bytes[T](bytes)`: any value to_text writes, in a binary form, and
  back with from_text's tolerance. Fields go by name through a schema at the start of the bytes:
  a field added keeps its default, one removed is skipped, and one whose kind changed is a
  `TextError` naming it (`pets[3].age: saved as int, but Pet.age is str now`). Enum variants go
  by name too. The same value gives the same bytes. Aegean Skies' 22.9 MB saved world is
  10.1 MB as bytes (1.61 MB deflated, against the text's 2.07 MB). Natively to_bytes takes
  65 ms against to_text's 435 ms, and from_bytes 115 ms against from_text's 620 ms. In wasm
  (node) the figures are 64 ms against 612 ms, and 129 ms against 911 ms.
- `byte_writer(value)` and `byte_reader[T](bytes)` do the same a few milliseconds at a time, as
  `deflater` does: `w.step(0.003)` until it is true, `w.progress()`, then `w.result()`, which
  is the same as to_bytes's (or from_bytes's). They stop between struct fields, array elements
  and map entries. The format is in [docs/design/binary-values.md](docs/design/binary-values.md).
- The plain memory-image functions that had these names are now `plain_bytes(x)` (a plain
  struct, an array of plain values, an n-dimensional array) and `plain_from_bytes[T](b)`.
  Breaking: code that called `to_bytes(cpu)` for a memory image now gets the binary form
  (nothing in the repository or Aegean Skies did).

## 0.37.7

OpenGL and WebGL: a mesh drawn from another instance buffer re-points only its instance
attributes, and an unset GpuBuffer draws.

- A mesh's vertex array no longer depends on which instance buffer a draw uses: another buffer
  (or another place in one) re-points only the instance attributes, where 0.37.4 set the whole
  array up again (on a phone, a game's title made 376 enables, pointers and divisors a frame). Ten
  instance buffers drawn from one mesh: 10 pointer calls a frame instead of 20 of each.
- A GpuBuffer left unset in a shader's uniforms gets a texture unit of its own with a texel of
  zeros (its length is 0): on unit 0 beside a Texture, WebGL refused the draw ("two textures of
  different types use the same sampler location").

## 0.37.6

OpenGL and WebGL link each shader at its first draw, `warm_up_shaders` links the rest when a game
chooses, and drivers that compile in parallel get every program at once.

- OpenGL and WebGL link a shader at its first draw instead of when it is made: `make_shader` and
  the library's own shaders (lit, shadow, sky, PBR, post effects, particles) return at once.
  Linking took a phone (Adreno 650, Chrome) about 60 ms a program, 3.2 s of the 9 s before Aegean
  Skies' title screen, and half of those programs were not needed there. The 3D starter links 4
  programs before its first frame instead of 6 (its instanced lit and shadow programs wait until
  something is drawn instanced). Errors are reported at the first draw or warm-up. Vulkan, Metal
  and the software renderer are unchanged.
- `shaders_pending() -> int` and `warm_up_shaders(max_count = -1, max_ms = -1.0) -> int`: link
  the waiting shaders a few at a time (oldest first) during frames that hide it, or all at once
  before gameplay; `warm_up()` links them all too, `warm_up(sh)` one (docs/GRAPHICS.md, "Linking
  shaders on OpenGL and WebGL").
- With `KHR_parallel_shader_compile` (WebGL) or `GL_KHR_parallel_shader_compile` /
  `GL_ARB_parallel_shader_compile` (native OpenGL), every program starts compiling and linking
  when it is made, on the driver's threads; a limited `warm_up_shaders` finishes only those the
  driver reports done (`COMPLETION_STATUS_KHR`) and never waits for one.

## 0.37.5

`deflate` 3.3-3.7x faster with output no larger, `deflater` to spread one over frames, and faster
base64.

- `deflate` is 3.3-3.7x faster, in a web page as natively, and its output no larger on text: a
  23 MB saved world took 1.9 s to deflate in a laptop's browser and takes 0.51 s (2.07 MB, was
  2.08 MB). It finds matches as zlib's level 5 does (the bytes compared 8 at a time, a hash of
  4 bytes, a chain of 24 positions or 6 after a match of 8, no search after a match of 16, none
  past 128), and writes 32 bits at a time. Its output is a raw deflate stream, as before:
  `tools/deflatecheck.py` has Python's zlib read it back, on inputs of each kind.
- `deflater(bytes)` deflates a little at a time, for a big save in the frames while the game
  goes on: `d.step(0.003)` works about 3 ms (4 KB of the input, or a block written, between
  looks at the clock) and says when it is done, `d.progress()` is how far it is (0 to 1), and
  `d.result()` gives the bytes, the same as `deflate`'s.
- `base64_encode` is about twice as fast and `base64_decode` 1.5-4x (no array grown a byte at a
  time; a table of the characters' values).

## 0.37.4

OpenGL and WebGL draws set no vertex attributes again for a mesh drawn by several shaders or in
batches.

- OpenGL/WebGL: a mesh keeps up to four vertex arrays, each set up for one shader and buffers, and
  a draw whose instances (or vertices) start elsewhere re-points only those attributes. 0.36.2's
  cache missed whenever a mesh was drawn by two shaders in turn (the shadow pass's and the lit
  one, each frame) or a batch at a time from one instance buffer: a phone counted 10.6 attribute
  calls per draw. The 3D starter now makes none per frame (it made 48 of each).
## 0.37.3

Programs no longer ask Linux for transparent huge pages.

- A program's big memory regions (2 MB and more, fresh or grown) are no longer advised as
  transparent huge pages on Linux. Where the kernel defragments for them on demand (defrag
  "madvise", Fedora's default), the first touch of a new 2 MB could stall in direct compaction:
  200-400 ms frames on an 8 GB laptop (Aegean Skies arriving in a town). The compiler, a batch job
  about 15% faster with them, still asks.

## 0.37.2

hud_nav for boxes a game draws itself (`hud_nav_box`, `hud_nav_focused`), a chosen starting focus
(`hud_nav_focus`) and other devices' controls (`hud_nav_input`); hud_nav reads only standard
gamepads. A rejoining rollback player no longer causes a false desync report.

- Rollback netplay: a returning player whose game was sent at a tick the games are compared at
  (each 30th) no longer makes every machine report a desync there. Until it hashed a later tick
  of its own, its packets gave 0 as that tick's hash, and the host compared it with its own when
  the returning player went back to playing before reaching the next compared tick (another
  player late with its inputs while it caught up). Seen on a macOS runner as "the games differ
  from tick 450 on" on all three machines of nettest's restarted-player game, whose games were
  the same.
- `hud_nav_box(r, ring = true)`: a box the game draws itself (a page, a card, a counter) that
  hud_nav's focus reaches as it does a `hud_button`. Called after the game draws it, it is true in
  the frame it is clicked or tapped, or chosen with the focus on it (Enter, space, A), and counts
  in `hud_hovered()`; hud_nav draws its ring around it, or with `ring = false` leaves the look to
  the game, which asks `hud_nav_focused(r)`: whether the focus is on the box at `r` and showing.
  No more invisible `hud_button` overlays with their clicks filtered.
- `hud_nav_focus(r)` moves hud_nav's focus once: to the box at `r`, else the first box inside `r`
  (a page's first line rather than the tab row above it), else the nearest. It lands among the
  boxes drawn in the frame it is called in, from the next frame on, with no focus for the rest of
  that frame; called as a screen opens (its name changes), the screen starts there.
- `hud_nav_input(dx, dy, choose)` gives hud_nav another device's controls each frame (a flight
  stick's hat and button, read with `joystick_axis` and `joystick_button`): held, the way repeats
  as the d-pad does, `choose` chooses as it goes down (held, once), and either shows the focus.
- hud_nav reads only standard gamepads (`gamepad_standard`) now. What `gamepad_axis` and
  `gamepad_down` make of a flight stick, wheel or pedals (Linux reads their stick and throttle as
  sticks and triggers, a hat as the d-pad, the trigger as A; pedals at rest can hold a stick to
  one side) no longer moves the focus or chooses; such devices go through `hud_nav_input`.

## 0.37.1

Texture reads in generated shaders are highp (Adreno read them at half precision), `gamepad_name`
in a web page is the browser's `Gamepad.id`, and wasm programs run by node make directories.

- Generated GLSL declares `precision highp sampler2D;`. GLSL ES gives a sampler2D lowp by default
  and texture() returns its sampler's precision, so on Adreno (lowp and mediump are half floats)
  every texture read was at fp16: a 24-bit depth encoding saturated at 65504. The library's 2D
  sprite shader says `mediump` (8-bit colors), and tools/webglbudget.py fails any stage with a
  sampler2D left at lowp.
- In a web page, `gamepad_name(pad)` is the browser's `Gamepad.id` (it was ""), so a game's
  controls page can name the device.
- A wasm program run by node makes directories: `mkdir` / `make_dirs` did nothing there and said
  they had (a file written into one then failed), and `is_dir` was always false; in a page,
  `is_dir` is true for a directory made or holding a file.

## 0.37.0

Input: `hud_nav(on)` lets the arrow keys, d-pad and stick work the `hud_` boxes (focus ring in
`hud_style.focus`, Enter or A to choose, sliders stepped, lists scrolled to the focus), with
`hud_nav_active()`; `gamepad_standard(pad)` tells a standard gamepad from a flight stick, wheel or
pedals; `SLOPPY_INPUT` scripts raw joystick axes, buttons and names. Web pages skip WebGL binds of
what is already bound.

- Web pages skip WebGL calls that bind what is already bound: the program, the vertex array, the
  texture unit and each unit's texture (on a phone in Chrome these were about 1.5% of a game's CPU
  after 0.36.2's draw changes).
- `SLOPPY_INPUT` scripts a raw joystick (a flight stick, HOTAS, pedals): `5:pad1_axis3=-0.4`
  sets a device's own axis, `5:pad1_button7+` / `-` presses and releases its own button, and
  `1:pad1_name=T.16000M` names it (`gamepad_name`). `joystick_axes` / `joystick_buttons` count
  up to the highest index used. A scripted standard pad's raw axes and buttons now mirror its
  sticks, triggers and buttons as Linux's xpad numbers them (lx ly lt rx ry rt dpad-x dpad-y;
  a b x y lb rb back start home ls rs), so code reading `joystick_axis` sees what real hardware
  gives (it saw 0 before); a raw item overrides the mirror for its axis or button. Programs
  that read no raw controls compile none of this.
- `gamepad_standard(pad)`: whether a pad is a standard-layout gamepad rather than a flight
  stick, wheel or pedals, to choose a control profile without guessing from `gamepad_name`.
  Web: the Gamepad API's `"standard"` mapping; Windows: XInput, known HID layouts and HID
  Gamepad-usage devices; Linux: the kernel's gamepad class (`BTN_SOUTH`..., where joysticks have
  `BTN_TRIGGER`...); macOS: every pad (GameController's extended gamepads). Scripted pads are
  standard unless the script gives them raw items or a name; `pad1_standard=0` / `=1` says so
  explicitly.
- `hud_nav(true)` works the `hud_` boxes with the keys and a gamepad: called each frame before
  them, the arrows, the d-pad and the left stick move a focus to the nearest box that way (as
  Android's focus finder picks: boxes in line first, the distance to the side weighted less;
  held, the d-pad and the stick repeat as `gamepad_repeat` does), Enter, space or A chooses (a
  `hud_button` returns true, a `hud_checkbox` flips, a `hud_text_field` or `hud_text_area` takes
  the keyboard), left and right step a focused `hud_slider` (a twentieth of the range with a step
  of 0), and a row of a `hud_scroll` list scrolls into view as the focus reaches it. The focus
  shows as a ring of `hud_style.focus` while keys or a gamepad are in use, `hud_nav_active()`;
  moving the mouse hides it and takes the focus to the box it moves onto, as a `ui_` menu does.
  It starts on the first box, stays on its box as boxes come and go or a menu slides, leaves
  boxes under a later `hud_panel` (a dialog) and comes back to its box as the dialog goes.
  `hud_nav(true, "settings")` gives each screen its own focus; `hud_nav(false)` later in a frame
  leaves the boxes after it out. With a layout root, the keys go to whichever was drawn last.
  It is in lib/std/hudnav.jo, read only by a program that names it; the boxes of one that does
  not only compare a frame number (Aegean Skies' request).
## 0.36.2

OpenGL and WebGL draws set much less GL state (a seventh of a phone game's frame went to it), and
Metal shaders can keep a GPU buffer in a variable.

- OpenGL and WebGL draws set much less GL state. A mesh's vertex array object remembers the
  shader, buffers and offsets it was last set up for, so drawing it again with the same ones only
  binds it (each draw re-specified every attribute: enable, pointer and divisor, and after an
  instanced draw reset the instance attributes); and a shader's uniforms whose bytes are those
  last uploaded to its program are not uploaded again (most draws share the frame's and camera's).
  On a phone (Adreno 650, Chrome) these calls were about a seventh of a CPU-bound game's frame.
  Textures and GPU buffers are still bound on every draw.
- Metal shaders (macOS) can keep a `GpuBuffer` in a variable too (`b = u.colors`), as GLSL and
  SPIR-V do since 0.36.1.

## 0.36.1

Shaders using GPU buffers or textures in structs compile on Adreno phones (Chrome on Android), and
web errors are also sent as a `sloppy:error` event.

- Generated GLSL never puts a sampler in a struct. A `GpuBuffer` was a `struct { isampler2D t_;
  int n_; }` uniform passed by value to its readers, and on Adreno 650 (Chrome's ANGLE, Android)
  a shader then compiled or not depending on the names ANGLE hashes its identifiers to ("no
  matching overloaded function found" on an ordinary call, or an undeclared uniform). A buffer is
  now two uniforms, `X_t` (its texture) and `X_n` (its length), and its readers, and any shader
  function taking one, take both. A struct holding a `Texture` or a `GpuBuffer` is passed to a
  helper function as one parameter per field (a struct built in the call too), and a variable
  can name one (`m = u.material`); changing or copying such a struct, which GLSL ES never
  allowed, is a compile error that says so. `tools/webglbudget.py` fails on any generated struct
  holding a sampler; tests/web/uniform_budget draws with buffers and such a struct in both stages.
- A web page's errors are also sent as a `sloppy:error` event on `window`, its `detail` the
  text: a page whose own overlay covers the `#log` element can show them.

## 0.36.0

Rendering: one fog for simple lighting and PBR materials, mipmaps for textures drawn in 3D on
every backend, PBR in the software renderer costing much less, and `render_image` /
`screenshot` drawing queued 3D. Multiplayer: a relay game that reads its own events no longer
hangs at tick 0, `sloppy new mygame room` (2-4 players by a room link, rejoining on reload),
`s.heard(p)`, admissions that expire, and `SLOPPY_NO_DRAW=1` for fast headless game tests. Web
pages make less garbage each frame. A top-level assignment that makes a new variable named like
an imported global now warns. `hud_scroll_to` / `hud_scroll_reveal` and `ui.text_field(label =)`.

- `hud_scroll_to(id, offset)` and `hud_scroll_reveal(id, top, bottom)` move a `hud_scroll` list by its
  id (stopping its gliding), the second just enough to bring a span of its content into view: a
  list worked with keys keeps its focused row showing without reaching into the library's state.
- Warn when a bare top-level assignment makes a new variable with the same name as a
  library or directly imported module's global, leaving that global unchanged. The warning
  explains how to change the intended state or explicitly declare a separate variable.
  Audio mixer tests now set the library's state from a function with `global __audio_state`,
  keeping their manually mixed samples independent of the machine's sound device.
- Wind (`draw_mesh_instanced(..., wind = w)`) and the sky read the clock once per 3D pass, so the
  shadow pass sways the leaves exactly as the lit pass does (on the software renderer the shadow
  pass can take milliseconds, and the shadows trailed the swaying leaves by that much). The
  render_image tests held the clock with a top-level `__fixed_step = true`, which makes the
  program's own variable and leaves the library's clock running: two captures of a wind scene
  then differed by a pixel or so (more on slow machines, as CI's arm64 runner). They hold it
  from a function with `global __fixed_step` now; tests/t/soft_wind_repeat draws a wind scene
  five times with four threads and checks the bytes are the same.
- `sloppy new mygame room`: a small two-to-four-player coin race joined by a room link,
  with rollback, a host-controlled lobby, saved guest tokens and rejoining after reload.
  Builds natively and for the web; `WEB_PAGE` supplies native hosts' web links and
  `SLOPPY_SERVER` selects a matchmaking server.
- `ui.text_field(..., label = "Name")`: an optional label at the left, with the editable value
  at the right, laid out like sliders, switches and choices. Existing positional calls keep
  their meaning; hints, selection, undo, touch and keyboard editing use the value's space.
- `s.admit(peer, timeout = 10.0)` closes rollback connections that send no valid rejoin
  request before the deadline. `s.admit_expired` lists those peers in the latest `s.play`;
  accepted returning players continue under the normal transfer timeout.
- `s.heard(p)` for rollback sessions: whether a player has spoken yet, directly or through
  the host. Check it before `s.silent(p) > 3.0` to avoid standing in while a page still loads;
  `silent` keeps counting from session start before the first packet, as before.
- `SLOPPY_NO_DRAW=1`: native game tests run update and scripted input without opening a
  window, calling draw or presenting frames. Timing stays the same; `SLOPPY_FIXED_STEP=1`
  also allows deterministic 1/60 s steps without saving a screenshot. Screenshots still render.
- Mipmaps: a texture drawn on a 3D mesh gets them the first time it is drawn, with trilinear
  filtering, so floors and walls far away turn to their average color instead of shimmering, on
  all five renderers (OpenGL and WebGL `glGenerateMipmap`, a Vulkan blit chain, Metal's blit
  encoder, and the software renderer, which chooses a level per pixel from the texture
  coordinates' change across the screen). Pixel-art textures (`smooth = false`, as after
  `pixel_art()`), 2D sprites, render targets and sky panoramas keep none. `set_mipmaps(t, on)`
  makes them now (for your own shaders, or while loading) or keeps a texture without them;
  `auto_mipmaps = false` turns the automatic ones off; `update_texture` has them made again at
  the next 3D draw; `sample_lod` reads a level in the software renderer too. A third more memory
  for those textures; 5.6 ms to make them for a 1024×1024 texture in the software renderer.
- PBR materials cost much less in the software renderer: opaque materials cast shadows with the
  plain depth programs, so no shadow-map pixel runs a fragment function (only alpha-masked
  materials need one). Frames are byte-identical. `bench/games/pbr_cost.jo`, a scene drawn with
  materials or with the simple lighting (release, one thread, instructions a frame): 90.7
  million with materials before, 57.3 after, against 40.8 with the simple lighting (materials
  cost +124% before, +41% after); debug 165.6 million before, 94.3 after. The character starter
  116.5 million before, 108.8 after (with the new fog). GPUs skip that work too.
- tools/web_shaders.mjs: its page opts into PBR materials and post effects, which a program
  prepares only when it uses them since 0.34.0 (the check expected them anyway: 13 startup
  programs instead of 14, 2 skeletal instead of 4).
- One `fog()` now fogs PBR materials as it fogs the simple lighting. Before, the PBR shader
  mixed the fog color into its linear light, as if it were linear, and then tone-mapped and
  sRGB-encoded it, so PBR surfaces faded toward a lighter, washed-out color than the sky's
  horizon and the simple-lit things beside them. Now the PBR color is taken back to the simple
  path's space (the inverse of ACES), fogged there and tone-mapped again: a PBR and a simple-lit
  surface that look alike fog alike at the same depth, and in thick fog both become the sky's
  horizon color (tests/t/fog_match.jo). Scenes without fog, or without materials, are
  unchanged; the character starter's reference frame (`new_character`, the only reference with
  materials and fog) changed for this.
- netplay: a relay session (`s.join_relay`) in a game that reads its own events every frame
  (`net.receive()`: a lobby's messages, the invite screens) never heard that it had connected,
  so it never joined its room and every player waited at tick 0, silently. The relay
  connection's events are the session's now, as its packets on `s.over`'s peers already were.
- `plane_mesh(size, tile = 4)`: a texture repeats every 4 meters across it (with
  `set_repeat(t, true)`), for a ground that runs to the horizon and shows its mipmaps; without
  `tile` it covers the plane once, as before.
- A game started with no display (neither `DISPLAY` nor `WAYLAND_DISPLAY`) says that
  `SLOPPY_SOFTWARE=1` runs it with no window, instead of asking whether DISPLAY is set.
  `frame_count()` suggests `frame_number()`.
- docs/MULTIPLAYER.md: "A room for up to four, joined by a link", a whole program: a
  matchmaking room's link, the host numbering its friends and starting a rollback session over
  them, and a friend whose page reloads coming back into the game (`s.admit`, the saved token);
  how rooms differ from a relay; `s.rejoined` is read after each `s.play`.

- `render_image` draws the 3D queued inside it: a picture made of `camera3d` and `draw_mesh`
  alone was empty (the 3D was drawn only when some 2D came after it). `screenshot()` draws the
  queued 3D before reading the pixels, and `draw_to` / `draw_to_screen` draw it into the
  picture it was queued for before switching (it went into the next one that 2D was drawn in).
  Two pictures in a row are alike: the second gets its own sky, depth and shadow casters though
  its render target may have the first one's number. Tests that compared pictures of 3D
  (`soft_instance_cull`, `mesh_material_defaults`) compared black ones; they now check that
  the scene shows, and `soft_instance_cull` holds the game's clock still (the wind sways with
  `elapsed()`).
- Web pages make less garbage each frame: `time()` and `elapsed()` have the page write the clock
  into the module's memory instead of returning a float (a float handed back was an object made
  for each of Aces' ~24 calls a frame); the sound goes to the audio thread through a shared ring
  with no messages where the page is cross-origin isolated, and elsewhere (GitHub Pages) as a
  copy per chunk with no buffers sent back; the chunk's address, the sound held and the frame's
  wait cross as small integers, and the frame pacing and audio scheduling keep their fractions
  in typed arrays. Aces in headless Chromium, JavaScript heap growth during play: 60 KB/s before,
  26 KB/s after (more than half of the rest is the promise that each frame of a program with
  tasks makes, for JSPI). tools/webperfcheck.mjs checks both ways the sound goes out.

## 0.35.0

Rollback players who restart (a crash, a reloaded page) come back into a running game
(`s.allow_rejoin`, `s.admit`); web builds start faster and lighter and make far less garbage
during play (a 19 MB module's first frame 4.1 s -> 3.3 s and 72 MB -> 2 MB of JS heap; Aces'
garbage during play 310 -> 60 KB/s), with `--wasm-file` to ship the module as a separate file
compiled while it downloads; Breakwater has a new look, layout menus and touch controls.
The page no longer has a `SLOPPY_WASM` variable: the module text is a non-running script
element (`#sloppy-wasm`), read once and let go.

- Web pages hold the program as base64 text in a script element that is not run, which the page
  decodes, compiles off the main thread and lets go as it loads; before, the text was a string
  in the page's script, which the browser parsed as code and kept, and the decoded bytes stayed
  too. A page with a 19 MB program is parsed in about 0.7 s instead of 1.4 s, holds 1.8 MB of
  JavaScript heap at its first frame instead of 72 MB, and its renderer's peak memory is 257 MB
  instead of 317 MB. Tools that read the page take the module from `id="sloppy-wasm"` (there
  is no `SLOPPY_WASM` variable any more).
- `sloppy build --target wasm --wasm-file` writes the program in `game.wasm` beside `game.html`
  (`-o game.zip`: both in the zip), for big games on a web site: the page fetches it and
  compiles it while it downloads (WebAssembly.compileStreaming; a server that does not say
  `application/wasm` gets the whole file first), and its name carries the module's hash
  (`game.wasm?v=...`), so a browser does not run one it kept from an older build. With a 19 MB
  program the page is parsed in 0.15-0.25 s. A page opened from disk cannot fetch the file and
  says what to do instead; without the option the page is one file, as before. The site's games
  are built this way.
- The web runtime makes less garbage per call and per frame: one view of wasm memory, made
  again only when the memory grows, instead of one per text, file or network call; one
  TextDecoder and TextEncoder; sound chunks go to the audio thread in buffers it gives back to
  be filled again, instead of a new 8 KB copy for each (about 385 KB a second); the pointer
  query, the canvas's size, the frame callback and the frame-pacing figures no longer make
  objects each frame; gamepads are read each frame only once one has been used. In 60 s of
  Aces the page's JavaScript heap grows 323 KB a second instead of 347, with 29 collections a
  minute instead of 32, and the audio thread has no major collections (2 a minute before); in a
  busy test page 39 KB a second instead of 59. What remained in Aces was mostly the module's
  numbers handed to WebGL calls: the next item.
  `tools/webperfcheck.mjs` (in CI) builds pages in headless Chromium and checks what they keep
  after starting and that the runtime makes no typed arrays, copies, coders, media queries or
  gamepad lists per frame.
- Web pages no longer make garbage for each WebGL call's numbers: a uniform's floats
  (`glUniform1f` to `glUniform4f`, ~450 a frame in Aces) are written to wasm memory and read
  there by the page, instead of each becoming a new heap number in JavaScript, and buffer and
  attribute offsets and sizes (`glVertexAttribPointer`, `glDrawElements`, `glBufferSubData`...)
  are 32-bit ints instead of a BigInt each call. In 60 s of Aces the page's JavaScript heap grows
  60-63 KB a second instead of 303-320, with 6-7 collections a minute instead of 28-29 (two
  runs); in the busy test page, which now also draws a shader of its own, 37 instead of 87.
  Native GL and Vulkan are unchanged. `tools/webperfcheck.mjs` counts the 64-bit ints and floats a busy page's
  module hands JavaScript each frame (its shader takes uniforms of each kind and draws an indexed
  mesh): 4 a frame (`clear`'s colour), 83 before.
- Rollback players who restart come back into a running game. `s.allow_rejoin(saved_token)` on
  every player's session: the host (the player the others play over, or in a mesh player 0, and
  1 for 0) gives each player a 256-bit token, `s.rejoin_token`, for the game to save. A program
  that starts again passes it back; the host checks the build and the token, plays for the
  player meanwhile (`stand_in`), and sends the game at its latest confirmed tick (its text,
  deflated, in pieces, at most `s.rejoin_limit`, 4 MB) and every input since. The returning
  machine plays them to catch up (`s.rejoining`), and from a tick the host chooses about half a
  second on, its own inputs replace the stand-in's, with a newer epoch in its packets so its old
  process's are left; the host's `s.rejoined` lists it. The others never pause. Over net's peers
  the host hands the new connection to the session with `s.admit(peer)`; through a relay nothing
  more is needed (a reloaded web page connects straight to the others again). Each message is
  sent again until acknowledged; a player that falls behind is sent a newer game; a wrong or
  expired token (`s.rejoin_grace`, 30 s after the host began playing for it), another build, a
  game over the limit, and sessions over UDP are refused, saying why in `s.problem`. A returning
  player that hears nothing from the host for 5 s (which gave up on it, quiet as long: a page in
  the background) asks again.
- `netplay.clock(now)`: netplay's own timing (sending again what was lost, how long a player has
  been quiet, a returning player's grace) on a test's clock, the `now` its `netplay.Link` runs
  on, so a test over a simulated network plays the same every time with no sleep. The rejoining
  tests use it: a returning player's messages lost on a Link were sent again after 0.25 s of
  real time, which in a test compiled to WebAssembly under Node (where sleep does nothing, and
  a frame takes 0.4 ms) was 600 frames of the Link's time, so it rarely caught up.
- Web pages in a relay room: a page that says hello (it has just come, or come back) gets a fresh
  WebRTC connection, in place of one still kept to its page before a reload.
- `net.receive_server()` leaves netplay's packets on the peers a session plays over, as
  `net.receive()` does.

## 0.34.1

- Web pages decode the embedded program without an intermediate array of characters
  (`Uint8Array.fromBase64` where the browser has it, else a plain loop over `atob`): a 20 MB
  module decodes in about 0.1 s instead of 2-4 s and leaves 20 MB of garbage instead of about
  490 MB, which the browser later collected in a 50-60 ms pause during play. The base64 text
  is released after decoding; saved data and the playground decode the same way.

## 0.34.0

The three API cleanups held for Sky Barons, landed with its call sites in the same change and
checked by its team (the same fight result as before). In a Sloppy checkout, run
`tools/bootstrap.sh` once after pulling, so `bin/sloppy` knows what the library now uses.

- Breaking: array `index_of(x)` returns `int?` (none when x is absent), matching strings; write
  `xs.index_of(x) ?? -1` for the old value, or `if let i = xs.index_of(x)`.
- Breaking: Map `has` is removed; use `m.contains(k)` or `k in m`.
- Breaking: rollback `Session.lag` and `Session.ping` are `lag_ms` and `ping_ms`, as on clients
  and servers (the same milliseconds).

## 0.33.0

Speed. Compiling: the checker, lowering, code generation and optimizer do 5-6% less work for
every program in two more rounds (hello.jo about 29% fewer instructions than in 0.31.0).
Running: arm64 debug builds keep vector math in NEON registers (game frames 11-29% fewer
instructions on Apple Silicon); release builds inline `each` with changed captured variables
(79% fewer), specialize `parallel_range` bodies (73% fewer) and keyed sorts; the software
renderer culls off-screen instances of the library's shaders and interpolates four values at a
time (Aces 19-24% fewer, frames byte-identical). Every code example in the docs, the site, the
playground and doc comments is now compiled in CI against the current API.

- Script examples report open failures with their OS reason and exit status, close streams on early returns, and preserve unreadable or invalid saved snapshots. The getting-started guide now shows checked regex input, `?` propagation, and EOF handling. The CSV reference example now reports conversion errors with defined functions.
- Errors for optional-only `if let` and `!` now explain how to handle, propagate, or unwrap checked results.

## 0.32.0

The first release from the API consistency review: lines starting "Breaking:" say what to
write instead, and each one is a compile error at the old use, never a silent change.
docs/STABLE.md now says which parts of the library are stable. Also: Vulkan pipelines are made
while assets load (no stutter the first time an effect appears), 2D programs no longer compile
3D code (a small game compiles 17% faster), Windows gamepads beyond XInput, font kerning, and a
`sloppy new` animated-character starter.

- Breaking: media writers take the destination first: `save_png(path, image)` and `save_wav(path, sound)`, matching `write_file`/`write_bytes`. Use `encode_png(image)`/`encode_wav(sound)` for bytes. No text/path same-type order changes.

- Breaking: `net.tcp_connect`/`net.tls_connect` return `int | net.NetError`, with host/port and failure details attached. Handle or propagate the error, or unwrap trusted connections. `tcp_why()` is removed; read the returned error's `message`. Connect/handshake timeouts remain 5/10 seconds; send/receive deadlines stay independent.

- Breaking: HTTP date reading is `http.parse_http_date(text)`, replacing `from_http_date`. `utc_offset(t)` additionally accepts fractional Unix seconds and floors them, matching `date(t)`; calendar precision and timezone semantics stay unchanged.

- Breaking: JSON list lookup is `get(index)`, replacing `at(index)`; object lookup stays `get(key)`. Use `as_float()` instead of `as_num()`. Optional-safe chaining and forgiving `as_list()`/`keys()` on noncontainers keep their existing behavior.

- Reversed random bounds (`hi < lo`) now panic for `random`, `random_int` and `Rng.next_int`. Equal bounds return `lo`; float calls preserve their existing random draw and integer calls preserve their no-draw behavior, so seeded game sequences stay unchanged. Valid intervals remain half-open.

- Breaking: redundant aliases are removed: Set `has` → `contains` (or `in`), `bisect_left/right` → `lower_bound/upper_bound`, `sort_by`/`sorted_by` → `sort(key = ...)`/`sorted(key = ...)`, `min_by`/`max_by` → `min(key = ...)`/`max(key = ...)`, string `words()` → `split()`, separator-first `join(sep, parts)` → `join(parts, sep)`, and `sinf`/`cosf` → `sin`/`cos` with f32 input. GPU `words(buffer)` and shader `mix` remain distinct supported spellings. Map `has` awaits game-team coordination.

- Menu `ui_text_field` now accepts up to 64 code points by default, matching HUD/layout. Pass `max_chars = 24` to keep the former limit. Widget argument orders stay unchanged and are documented together.

- Breaking: 2D physics `pin` is `hinge`, matching 3D. Write `w.hinge(a, b, at)`. 2D `set_motor` names its last argument `limit` instead of `max_torque`: force for sliders, torque for hinges/wheels. Argument order and units stay unchanged.

- Breaking: `play_music(m, volume, pan, looping, delay, at)` puts pan before looping, matching Sound's shared-option order; use named `looping` when migrating old positional tails. Sound still plays once by default and Music loops. Model `pose_at`/`Animator.play` and Animator fields use `looping`/`prev_looping` instead of `looped`/`prev_looped`.

- Instanced mesh draws now use the same default specular 0.3 as ordinary draws. Pass `specular = 0.2` explicitly to keep the previous instancing-only material.

- Breaking: byte asset loaders return checked errors: `load_image`/`load_png`/`load_jpeg`/`load_texture` return `ImageError`, `load_wav`/`load_ogg`/`load_music` return `AudioError`, and `load_font` returns `FontError` alongside the asset. Handle the error or use `.unwrap()` for trusted content, including embedded files. `load_model` returns `Model | ModelError`; `load_gltf` is removed, use `load_model`. `read_gltf` stays CPU-only. WAV truncation is an error; streaming music stops on detected corrupt packets, with `music_error(voice)` taking the error after playback.

- 2D games compile only their own rendering code; postprocessing no longer pulls in 3D,
  and classic 3D does not pull in PBR, skinning or sky-image filters. Vulkan prepares
  the shaders a game declares while its features and assets load, including deferred
  driver JIT. Unused skinning stays out of the driver; warm-up failures retry at first use.
  `warm_up()` also prepares declared shaders explicitly during a loading screen.

- Breaking: `hud_layout_*` bridges are private `__hud_layout_*` library implementation details; applications should use `layout` or the public `hud_*` widgets. Map/physics storage and render/audio queue types are excluded from the supported API reference.

- Breaking: `read_file`, `read_bytes` and `list_dir` return their value or `FileError`; handle it or unwrap trusted reads. `read_line(file)` returns a line, `none` only at EOF, or `FileError`. Streaming byte reads return empty at EOF and `FileError` on failure. Errors never become truncated successful reads. `file_error()` remains for bool/optional file operations such as writes and opens.

- Breaking: string `find`/`find_byte` become `index_of`, and `rfind` becomes `last_index_of`, all returning `int?`; handle `none` instead of `-1`. Regex `find` uses `start` instead of `from`; all starts outside `0..len(text)` give absence.
- Breaking: predicate `find_index` and rectangle `first_overlap` return `int?`; handle `none` instead of `-1`. Array `index_of` remains unchanged pending game-team coordination.

- Breaking: client/server lag simulation is `lag_ms(ms, jitter_ms)`, and client round-trip time is `ping_ms`. Values stay in milliseconds. Session `lag`/`ping` await game-team coordination.

- Breaking: netplay `udp`, server `listen`, `relay` and `relay_forever` return `void | net.NetError` on bind failure. Handle the result or use `.unwrap()`; sessions and servers also set `problem`.

- Breaking: WebSocket `net.listen` takes `(port, host = "", largest = 16 << 20)`, matching TCP/HTTP. Use named `largest` for message limits.
- Breaking: `http.binary` takes `(bytes, status = 200, type = "application/octet-stream")`, matching `http.text`; pass `type` by name for a custom content type.

- Breaking: use `task.wait_for(seconds)` for a timed completion flag; `task.wait()` returns the task result and no longer accepts a timeout.

- Breaking: `hex(text)` returns `vec4?`; handle invalid CSS colors with `if let` or an explicit fallback, or unwrap trusted literals. `hex(int)` stays 24-bit RGB.

- Dynamic JSON `as_int()` returns `none` for nonfinite or out-of-range numbers instead of saturating. Fractional values still truncate toward zero.

- Breaking: use `text.reversed()` for a new string; string `reverse()` is removed. Array `reverse()` still mutates and `reversed()` returns a copy.

- Breaking: `input`, `input_int` and `input_float` return optionals, with `none` at EOF or browser cancellation; handle `none` or unwrap expected input.

- Breaking: `ints(text)` returns `int[] | ParseError` on overflow; handle the error or write `ints(text).unwrap()` for trusted text.

- Breaking: `regex(pattern)` returns `Regex | RegexError`; handle the error or use `.unwrap()` for trusted patterns. `regex_error` is removed.

- `trim(text, chars)` matches whole Unicode code points, preserving valid UTF-8.

- Windows gamepad backends start on the first pad reader, including action and menu
  navigation reads. Drawing and keyboard/mouse-only programs leave both HID and XInput
  out of their build; first-use input edges remain available inside fixed updates.

- Windows gamepads support Raw Input HID alongside XInput: USB DualShock 4/DualSense,
  Switch Pro, common 8BitDo D-input layouts and generic joysticks/gamepads. Devices keep
  stable player slots across hot-plug, hats map to the d-pad, and raw controls remain
  available. Switch Pro USB startup is asynchronous. Descriptor/report fixtures cover
  mapping and input edges on Linux; Windows tests cover ABI layouts and packet staging.
  Sony Bluetooth extended reports and rumble are not supported.

- Wayland window icons use the optional xdg-toplevel-icon protocol, through libwayland or
  the wire transport, including libdecor windows. GNOME desktop-entry/app-id setup is documented.

- Loaded fonts apply horizontal pair kerning from legacy `kern` and GPOS pairs/classes,
  including extension lookups, with a bounded per-font cache. Drawing, rich text, widths,
  wrapping and text-field caret/hit positions agree; built-in and monospaced metrics stay fixed.

- Release helper specialization preserves the inliner's frame-intrinsic and export exclusions,
  including helpers with known callbacks and `@inline`.

- `sloppy new mygame character` starts an animated 3D character with Idle/Walk/Run
  crossfades and a follow camera, in a small valley (a tiled plaza in a ring of pillars, a path
  to a gate, trees and rocks on hills, warm sun, fog and shadows) built from a few lines of mesh
  helpers, with keyboard/gamepad/touch movement, a layout HUD and a pause menu. Its 24 KB CC0
  skinned glTF is included; web builds need no downloads.

- Calls with too few arguments point out a supplied value that fits a later parameter,
  naming the expected type before it and retaining the full function signature.

- FollowCamera and OrbitCamera have invert-X/Y look options and `update(..., input = false)`
  to continue following and smoothing while menus ignore camera input.

## 0.31.0

- Faster programs. Release builds: a function value passed to a small helper (`reduce`, `map`,
  `all`, `count`, a lambda) is inlined, level with a hand-written loop for most; whole vec4/mat4
  expressions use packed SSE on x86-64 and NEON on arm64 (vector math 32-63% fewer instructions,
  particles 49-69%), with results identical to debug builds. Debug builds: vector and matrix
  helpers run in registers (game frames 4-14% fewer instructions). The software renderer reuses
  its buffers (80% fewer allocations a frame in 3D games) and rich text builds no string per
  character.
- Faster compiling: the checker caches parser tokens, type metadata and short names, and
  library bodies inside `when` blocks are read only when used (hello.jo 23% fewer instructions,
  games about 5%). arm64 and macOS code is generated on several processors, as x86-64's was.
- Generic error trails keep the call in your own code and the innermost failure, with
  "... N more" between; panics describe the source expression instead of generated names.
- macOS: Apple's software OpenGL uses the software renderer's shadow limits.
- glTF external buffers and images resolve percent-escaped relative paths, including nested
  folders and UTF-8 filenames, from the supplied files map or `embed_dir`.
- Add a complete animated glTF scene guide with model sizing, PBR, a sky image and a follow
  camera; correct the Animator footstep example's missing model argument.
- WebGL2 shaders declare only the uniform fields each stage reads, keeping unused skin
  palettes out of ordinary lighting and fragment programs. Skeletal GL programs link on
  first skin load; shader failures report both stages, sources, resource counts and GPU
  limits. A WebGL2 minimum-resource audit covers library and example shaders in CI.
- Keyboard and gamepad layout navigation reaches controls beyond a scroll viewport, including
  nested and horizontal lists. Tab/shoulders traverse the complete tree and wrap; arrows prefer
  the nearest row before alignment instead of skipping offset buttons.
- Network tests use OS-assigned ports so concurrent suites can share a machine. `net.port()`
  and `net.tcp_port(server)` report bound listener ports; `http.port(listener = 0)` can report
  each of several HTTP listeners, and a netplay session reports its UDP port with `s.port()`.
- Layout has native sliders, switches, choices and text fields, with immediate value returns,
  keyed pointer capture and text editing, keyboard/gamepad adjustment, and Tab/shoulder focus
  navigation. Left/Right adjust the focused value control without moving to a neighboring box.
- Layout's value controls have a designed look: quiet rows whose labels and values line up,
  sliders that show their value (a percentage from 0 to 1), drawn chevrons and option dots on
  choices, rounded switches, and text fields as wells edged with the accent while typed in.
  `hud_style.field` and `hud_style.well` color them. `examples/layout.jo` has a Settings page.
- Browser fetches stream progress, abort on timeout/cancellation, honor redirect policy and
  default body types, and reject disk paths and explicit cookie jars. `net.fetch_all` waits
  through JSPI tasks; frame loops use `fetch_start`/`fetch_result`. Focused Chromium checks cover
  task waits, polling, methods, headers, bodies, CORS, redirects, retries and concurrency.
- Dates support strptime-style `parse_date(text, format)` and `date_text(d, format)`, with
  UTC/local zones and explicit offsets; `date_add`, `date_diff` and `duration_text` handle
  elapsed seconds. ISO parsing rejects empty fractions and incomplete offsets.
- Json values can be changed in place with `put`, `push`, `remove` and nested
  `set_path`/`push_path`/`remove_path`; wrong kinds and invalid paths give clear errors.
- Script guides now show the existing set constructor, membership and set algebra beside maps.
- Document existing buffered file/stdin line loops for scripts; reading bytes after a final
  unterminated file line now correctly returns an empty array.
- glTF morph targets: CPU blending of position/normal/tangent deltas (including sparse float
  data), node/mesh default weights, `Pose.weights`, animated and crossfaded weights, and cubic
  weight curves. Blending precedes skinning; each draw retains its own vertices and bounds
  for both color and shadows, including multiple poses of the same model in one frame.
- `sky_image(texture, intensity, rotation)` draws an equirectangular sky behind the 3D
  scene and supplies PBR ambient light, with cached GGX prefiltered rough reflections.
  `sky(...)` returns to the original gradient; `hide_sky()` retains the environment's light.
- 3D metallic-roughness PBR materials, used automatically by glTF models or selected with
  `draw_mesh(..., material = Material(...))`: GGX highlights, sky/ground ambient reflections,
  base/metallic-roughness/normal/occlusion/emissive maps, generated or exported tangents,
  two UV sets, alpha masks (including shadows), blended alpha and double-sided lighting.
  Existing draws without a material retain their lighting.
- Netplay checks game versions before play, with clear errors for different builds on rollback
  and client-server transports. The default `PROGRAM_BUILD_ID` identifies the program's sources;
  games with separate entry points can set a shared `version` string.
- Client-server games can retain disconnected players with `srv.rejoin_grace` and restore their
  number and state using `c.rejoin_token`, including after restarting the client. `srv.dropped`,
  `srv.rejoined` and final `srv.left` events track the lifecycle; `srv.peer(p)` resolves a stable
  player to its current connection. Bad or expired tokens are rejected; valid tokens can retire
  a stale connection before its loss is detected. Rejoining starts prediction and delta history
  afresh.
- Guides include a complete loopback rollback game and headless two-player commands,
  a raw HTTP stream produced by a task, and keyboard/gamepad handling for layout slots.
  Native form-login requests show the required Content-Type and encoded fields; the
  getting-started fetch guide links to cookie jars.

## 0.30.0

- Release builds: a local copied from a struct or vector field (`v = s.velocity`) no longer
  follows later changes to that field made under an `if`. Aggregate copies were split into
  integer-typed moves that common-subexpression elimination took to be independent of float
  stores. A generated matrix of copies (13 kinds, 5 origins, 10 ways of changing them) now runs
  in debug and release.
- Release builds: an index that is the loop counter times an unchanging value plus another
  (`b[k * n + j]`) is range-checked once before the loop instead of each time, with overflow
  guarded; `h[x] += 1` on x86-64 is one add to memory. Matrix kernels 8% fewer instructions,
  histograms 28%.
- macOS: a window the screen makes smaller than asked keeps drawing at its real size and
  backing scale (screenshots render offscreen at the size asked); two tasks waiting on one
  pipe or socket are both woken (a password prompt off the main thread and a fetch from a
  program's own server no longer hang); backtraces after `sloppy watch` reloads a function go
  on through its callers.
- `import layout as ui`: responsive rows, columns and panels, fit/grow/fixed/percent sizes,
  wrapping labels, HUD-styled buttons, bars, images and draw-time slots for existing widgets.
  Scroll containers clip, drag and glide; floating boxes attach to a parent's corners and draw
  last. Stable keys keep input and scroll state when rows move; buttons and focusable slots
  support direction navigation with keys and a gamepad. Solved boxes can be inspected headlessly.
- Layout's look: rounded buttons with hover, pressed, selected and disabled states, rounded
  panels with an edge, rounded bars over a track, a scrollbar that fades at rest and widens under
  the pointer, a focus ring shown once keys or a gamepad are used, and colored `ui.debug`
  outlines, all from new `hud_style` fields. Containers take `focusable = true` (cards), focus
  moved by keys scrolls into view, and `over(clip = true)` keeps a badge inside a scrolling list.
  New example: `examples/layout.jo`, an inventory screen from a wide window down to a phone.
- HTTP: `flash` and `flashes` carry signed, one-time messages across a redirect; `flashes`
  clears the cookie on the response passed to it.
- Fetch: opt-in `CookieJar` values keep cookies across requests and every redirect, matching
  domains, paths, Secure and expiry. `cookies = jar` works with fetch, fetch_start and fetch_all.
- HTTP: at most 16 streams per client address by default (`most_streams_per_address`); another
  gets 429. Trusted proxies use the forwarded client address, as rate limits do.
- Editors and website highlighting recognise `build` as a keyword only on a `build:` line.
  The language server allows it as a name in rename, completion and document symbols.
- Rollback netplay through a host sends one packet per peer per tick, combining unacknowledged
  inputs and stand-ins. Full mesh connections, including relay fallback, stay per pair.
  Receipt vectors and hashes are sent once per packet, and input text is shared across
  recipients.

## 0.29.2

- Parallel jobs (`parallel_range`, `parallel_map`, the software renderer's shading): a worker held
  up on a busy machine just after claiming past the end of one job could run a chunk of the next
  one that another thread ran too, and the job was then counted done before it was. The software
  renderer's vertex shader could then panic now and then (a memory access in lit_vs) under load.

## 0.29.1

- netplay: `srv.encoding((w, p, base) -> u8[])` and `c.decoding((bytes, base) -> W)`: the worlds
  in the game's own bytes, each made against the world that client last got (a delta), with no
  text or deflate between.
- Vulkan: a window whose surface cannot say what it holds (a compositor drawing with pixman) is
  drawn with OpenGL, not a panic.

## 0.29.0

- Two files that `use` (or `import`) each other share one copy of each: the program's own file is
  no longer read a second time as a module, with globals and types of its own (a struct passed
  between them was "expects a.W, found a.W", a global changed in one was not in the other).
- `build` is a name like any other (a field, a variable, a parameter): only `build:` alone on its
  line starts the build block.
- `inflate` gives none for any data that is not deflate (a packet from a peer), never a panic.
- `sun(direction, color, disc = 0)`: the light without the sun's disc and glow in the sky (light
  from a moon, a sky with no sun); in between, a dimmer disc.
- netplay's client and server:
  - The host plays too: a listening server's players below 0 are fed by hand (`srv.join(-1)`,
    `srv.receive`, `srv.outgoing()`), so the host's own client needs no connection.
  - `srv.per_player((w, p) -> World)`: each player is sent the world as they should see it (the
    soldiers near them), for a big world.
  - `srv.compress = false`: the worlds as plain text, cheaper for the server to make.
  - A client behind on the worlds (a slow link) is not sent the next until it has caught up,
    so the server's memory does not grow with what waits for it.
- Nightly fuzzing runs again (its programs follow the language: `c'a'`, constants that fit).
- Aces and Sky Barons: Fullscreen (and Leave fullscreen) in the in-fight menu, on computers too;
  Enter opens that menu as Escape does (a browser in fullscreen leaves it on Escape).
- Aces and Sky Barons: Escape out of the in-fight menu (in a web page) no longer brings it back
  at once: the mouse is taken again only once Escape is up (a browser lets go of a pointer
  locked while Escape is down, which paused the fight again).
- Sky Barons, round seven:
  - Flak bursts at a height its guns set for each craft: a guess at first (now and then a good
    one), then each shot a third nearer; a curtain at that height, following a climb or dive
    late, to be seen before it hits.
  - Banked, a craft also turns toward its lower wing.
  - Bailed out, T (the key one bailed out with) opens the parachute, F no longer; under it, a
    second after it opens, T is back to the fight (and only then said).
  - The computer's people take scouts, fighters and light bombers; the unusual crafts only once
    one has stood a minute unflown (or nothing else is free); they walk and run each at their own
    pace, take off in three lanes, and fly to the fight spread out, not in a line.
  - F held puts one's own side out (prompted on the screen); G still does.
  - Phones: out of a craft flying (not going down) only with In/Out held a second; Fire under a
    parachute fires the pistol.
  - Helicopters and the balloon off unless the lobby turns them on.
  - Red's scout a Fokker E.V in lozenge camouflage.
  - A first visit's menu shows Blue's fighter; the upright lobby no longer moves as the sides'
    size changes.
- Sky Barons: three new crafts. Da Vinci's aerial screw, a light helicopter: its trebuchet's
  boulder (dug from the ground, low and slow, B held; X throws it) brings down whatever it hits;
  its second seat a ballista. A carcopter, a motor car under a rotor: guns ahead, and a tail
  gunner who launches drones (X), little fighters with no one in them that shoot, then fly into
  what they chase. The balloon's basket is a ship (Red's a pirate's), with eight cannons round
  it: X fires the one nearest a gunner's aim. Helicopters: W and S lean ahead and back, A and D
  aside, the mouse turns; let go, they hold where they are and their height, Shift and Ctrl up
  and down. The computer's people fly them too.
- Sky Barons: up to 64 a side (the lobby's sizes 1 to 64; the computer's people on one line
  there, the results each side's best 8). Many a side, about a craft each, the rest parked in rows
  across the strip; a Dogfight's own number to win 10 for each six. A tick at 64 a side about
  0.55 ms (it was 1.7): the crafts on the ground listed once a tick for those walking and taxiing,
  and collisions looked for only between crafts near along x.
- Sky Barons: G puts one's own side out of one's craft (as its pilot; those in the air bail out),
  or, on foot by a craft on the ground, its pilot out and oneself in. Crafts that touch with one
  on the ground are no longer harmed: the one rolling stops that way and is eased apart.
- Sky Barons: the in-fight menu has "Back to the lobby" (the host's ends the fight for all, the
  room kept; "Leave" says it closes the room), and the results a button to click for it.
- Sky Barons: the ornithopter's long gun fires a shell so fast that a craft aimed at where it is
  is mostly hit (out to about 900 m), for 80 (a fighter's 100), killing those in the seats it
  passes through; a boom, and its pilot's view kicked. The pedals squeak instead of an engine's
  drone. On foot, falling or under a canopy, a pistol. Red's ultra bomber has gull-winged
  panels with engines and tall fins past its wings' ends, and a foreplane; Blue's three biplane
  cells in tandem.
- `run_hidden()` (lib/game): a web page's frames go on while it is hidden (in a tab not shown,
  or a window covered by another), called by a timer. Aces and Sky Barons online use it: hidden,
  a player's game stopped sending, the others took it for gone, and the two fights went on apart
  (with "no longer connected" now said where the ping was).
- Sky Barons: banked, a craft's nose falls toward the ground (on its side, half the rudder toward
  the sky holds it); the computer's pilots hold it so too.
- Sky Barons, round four: the ornithopter (a bicycle with two pairs of flapping wings, a bat on
  Red's side, a gull on Blue's, driven by its pilot's pedalling): a sniper and healer, R to look through the scope of its fast,
  far-reaching gun (unscoped, a lighter gun), its rockets health packs that seek the nearest
  craft (an enemy's too) and come back one each 6 s. Red's rocketeer is a witch on a broom with
  a black cat; rocketeers' flames pulse. The ultra bombers have three biplane cells in tandem.
- Sky Barons: a host and a friend whose games are different versions (one page loaded before
  the game changed) played different fights: each game now works out its version at start, and
  the lobby lets the other go, telling both to reload the page.
- Sky Barons: a fight of some kinds of craft alone has enough of them: each field has one more
  craft than its side has people, of the kinds allowed (rocketeers only: as many rocketeers; one
  a side only when there is something else to fly), parked in rows that do not overlap (more
  ultra bombers and zeppelins across the strip); the fields are flat farther round.
- Sky Barons: the computer's pilots taxiing waited forever behind a plane parked in their way
  (and all the others behind them): they steer round one standing, wait only for one moving,
  and after 6 s go on.
- Sky Barons, round three: a balloon (three seats, each a gun, bombs for all; no steering: the
  wind turns with height, so up or down chooses the way) and the rocketeer (a person on a rocket
  pack: fast, two bullets end it, a pistol, rockets without end, one a side); a fighter's third
  gun on its top wing (outside Classic); the kinds of craft in a fight chosen on the fight's
  page; Bomber escort's one bomber is the player who chose one (light or ultra); T while falling
  or under a parachute goes back to the fight; parachutes can be shot through; banked, wings
  hold less up (on its side, the rudder keeps a plane's nose up); the computer's pilots break off
  too close and keep clear of each other (none collide now); Blue's field was at the water's
  level; Classic shows no rockets; the menu's plane is the one chosen, with the insignia chosen.
- The site's games are built optimized (`--release`): their ticks take two thirds of the time.
- `on_panic(f)`: f is given a panic's message as the program ends with it (once; not for a
  panic that is caught), to keep it in a log of the program's own. Aces and Sky Barons write it
  to their logs: in a web page, reloaded, Settings' Save the log has it.
- Sky Barons: a machine gun's nest destroyed (in the Trench run) ended the game with a panic
  (its name was missing from the list said).
- Sky Barons, after its first playtest: an ultra bomber (each side's: a Svyatogor after the
  Ilya Muromets, and a Staaken giant; 60 m across, eight engines, seven gunners); collisions in
  the air (and bumps on the ground); what wins (crafts shot down, flags) and how long, chosen in
  the lobby, on a page of its own; the side that attacks, chosen; Flag raid (one side defends its
  flag) and Bomber raids (each side's bombers at the other's factory); anyone can man the guns on
  the ground (AA and machine guns: F, and T to leave); machine-gun nests at the fields and along
  a lower, narrower, twistier gorge, flak bursting over it; guns and parked planes can be
  destroyed (bullets test their whole path against buildings); AA guns shoot no lower than 15
  degrees and 120 m; F gets in, T gets out; Shift runs; a craft in the other side's colors is
  known only once one of them sees it fire (a narrow cone ahead of a pilot, a gun, a person), and
  its name and insignia are hidden till then; gunners see from the gun itself, which turns only
  where it can fire; the computer's pilots wait for a player near their craft, taxi out of the
  row before turning, and keep clear of each other; steering corrections scaled to each kind (no
  wobble), pushing down for a target a little below.
- Sky Barons (examples/skybarons): Aces' fork with more of everything. Scouts, fighters (and
  their rockets), bombers with gunners fore and aft, zeppelins with five gun positions; bombs
  dropped by hand; each side's airfield with its parked planes, hangars, fuel and guns against
  aircraft. People walk (WASD and the mouse), get into any seat of any craft (F), change seats
  (1 to 5, V), get out once landed, or bail out under a parachute; a craft in the other side's
  colors fools that side until it shoots at them. Fights: Dogfight, Classic (Aces'), Base attack,
  Capture the flag, the Trench run (up a gorge, under its guns) and the Bomber escort; friendly
  fire is a choice. Several files: `sim.jo` (the game, the same on every machine), `world.jo` (the
  two maps), `models.jo` (the crafts and buildings, built in code). In the gallery; its game is a
  test (`skybarons_sim`: the same hash natively and in a web page).
- `net.route` in a web page says "direct" or "relay" (from the connection's statistics, a moment
  after the first call); it was "" there, so Aces' online log could not tell.
- 3D particles are drawn as instances, one for each particle, its corners placed by the shader
  (they were six vertices each, made and sent every frame): 6000 particles' frame took 1.8 ms
  of CPU time, now 0.5.
- `draw_mesh_instanced(mesh, instance_buffer(list))`: instances kept on the GPU, sent once, for
  copies that do not move (a forest); an array is sent again every frame. Aces' 5800 trees and
  its clouds are kept so (about 460 KB a frame before).
- Aces: smoke and fire trails as many a second at any frame rate (on a 120 Hz screen they were
  twice as thick, and the long frames grew with the particles).
- Aces: the wind is a soft hiss again, quieter, and the engine a little louder (since noise has a
  pitch, the wind's `tone(400, .noise)` had become a loud low whoosh over the engine).
- `draw_mesh_instanced` made a new instance buffer every frame and never let it go (it was kept
  in the frame's copy of the mesh): GPU memory grew by the instances' size each frame, about
  0.5 MB for Aces' trees and clouds, until the game slowed to a stop. One buffer now takes each
  draw's instances in turn.
- Aces logs every fight, practice too, to `aces-log.txt` (it logged online fights alone, so
  Settings' save button did nothing after practice): each second the frames (average, slowest,
  long ones), the CPU's time in each part of a frame and the GPU's (Vulkan), the bullets and
  particles, online the netplay line, and memory and live objects; each fight starts with a line
  on the GPU, the browser and the screen. Save the log says what it did, or that there is none
  yet.
- `record_stats()` times frames and their zones with nothing shown, and `frame_stats_line()`
  gives the frames since its last call as a line for a game's own log (the zones nested in
  brackets); `graphics_info()` says how frames reach the screen and on what GPU (in a web page,
  the browser's name for it, the canvas's pixels and the browser). `memory_in_use()` in a web
  page is the size of its memory (it was 0).

- `?` on an error or nothing (`E?`, as `db.exec(...)` gives) passes the error on and goes on
  when there is none; it was an error ("every member ... is passed on").
- A value where a Json goes is made one, as `json_value(x)` makes it: `args.push(name)` to a
  Json[], `m["n"] = 4` in a `{str: Json}`, a Json[] for a Json parameter, `j == "ok"`.
- Messages: a type of an imported file's written without its module's name says it
  (`store.Item`); a lambda that can end without its value says why at its last line, as a
  function does.
- sqlite: one Db shared by a server's handlers is safe: a transaction is the task's that began
  it (another task's statements wait for it to end: one's rollback took another's saved insert
  with it), and a handler that panics in one has it rolled back (it stayed open, and every
  begin after failed). `db.transaction(f)`, `db.query_one[T]`; BLOBs (bytes in, a u8[] field
  out); run and query take one statement (`DELETE ...; DROP TABLE t` did the DELETE alone, and
  said nothing); a SELECT through run changes 0 rows; a column with no name a field can have
  (`count(*)`) is an error that says `AS total`, where its field kept 0.
- http forms: `http.form(r)` (an HTML form's fields, urlencoded or multipart), `http.form_all(r,
  name)` (each value of a name given twice), `http.uploads(r)` (a multipart form's files: name,
  filename without its directories, type, bytes; bounded by `largest`). `r.form`, `r.args`,
  `r.files`, `r.remote_addr` and Flask's other names say what to write.
- http tests: `http.handle("POST", "/todos", body, headers)` (or `http.handle(r)` of
  `http.request(...)`) answers as the server would, with no port: before's, after's, on_error's,
  a file read into the body. `http.listen(0)` takes a port no other program has and
  `http.port()` says which; `net.fetch(url, follow = false)` gives a redirect itself (its
  Location and Set-Cookie). `sloppy new x server`'s test uses handle.
- `@http.get("/")` or `@app.route("/")` above a function says a route is a call, given the
  function (`http.get("/", index)`), not that @http goes above a function.
- http: request log lines start with the time (`2026-10-20 16:15:38 127.0.0.1 "GET / ..."`).
- http JSON: `read_json` answers 400 to a number past a float's (`1e400`), Infinity or NaN.
- Cookies keep any text: `set_cookie` percent-encodes what a cookie's value cannot hold (`;`,
  `"`, `\`, spaces, line breaks, letters past ASCII, and `%`), and `parse_cookies` (r.cookies)
  decodes it (they were left out, or the value quoted, and non-ASCII sent raw).
- Docs: START.md's keeping data uses `import sqlite`; "Coming from Python" has rows for sqlite3
  and Flask (routes, request.form and args, jsonify, sessions and flash, redirect, abort,
  test_client); the server section says to `html_escape` what users wrote; `find`, `rfind` and
  `find_byte` say they give -1 when it is not there.
- Sound for rhythm games: `audio_time()` is smooth, the sound heard so far: read from the
  monotonic clock between mixes and kept to what the output reports it has played (ALSA's
  `snd_pcm_delay`, waveOut's position, the AudioQueue's time, a web page's queue and
  `outputLatency`), averaged; it never goes back and never passes the sound mixed (it moved in
  steps of a period, 10.7 ms, about 3 ms off a straight line; now about 0.2 ms). It starts with
  the sound: `audio_time()` and `audio_started()` start it too (natively they stayed 0 until a
  first `play`). Screenshot runs keep exactly 1/60 s a frame. `audio_latency()`: how long a
  sound played now takes to be heard; `audio_time_at(t)`: the clock at an `elapsed()` time.
- `play(s, at = t)` and `play_music(m, at = t)` start a sound when `audio_time()` is `t`, to
  the sample (Unity's `PlayScheduled`); one already past starts as far into it as it would be
  by then. A negative `delay` starts that far into the sound (it was taken as 0), and
  `play_music` has `delay` too, to the sample.
- `pause(id)`, `resume(id)`, `seek(id, t)` and `voice_time(id)` (where a voice is, as heard now)
  for sounds and music; music seeks from the Ogg page before `t`, to the sample.
- Presses counted and timed within a frame: `key_presses(k)` (two taps in one frame are 2;
  key_pressed says only that it was), `key_press_time(k, i)` and `key_release_time(k)` on
  `elapsed()`'s clock, from the desktop's times for the events (X11, Wayland, macOS, a browser's
  `timeStamp`; Windows' to about 16 ms), and `mouse_presses`, `mouse_press_time`,
  `action_presses`, `action_press_time`. SLOPPY_INPUT's `7.25:d+` presses d a quarter of the
  way through frame 7.
- Docs: rhythm games and music sync in START.md (the audio clock, scheduling, judging presses,
  calibration), and Unity's `AudioSettings.dspTime` and `PlayScheduled` in its table.
- Messages: `load_wav([])`, `load_ogg([])` and `load_music([])` say the file is empty; `c: Color`
  says colors are `vec4`s (`c: vec4`); `xs[end]` of an empty array says it is empty.
- netplay spectators: `s.feed(sent)` gives the inputs confirmed since `sent`, to send over
  any transport, and `netplay.watch(Game(), tick)` plays them a little behind the players; a
  late spectator is sent the game as it stands first.
- netplay: when two machines' games differ, a debug build writes its game at that tick to
  `netplay-desync-<tick>-p<me>.json`, to compare with the other machine's.
- `import sqlite`: databases through the system's SQLite (Linux's libsqlite3, macOS's and
  Windows' own): `sqlite.open(path)`, `db.exec(script)`, `db.run(sql, [values])` (rows changed,
  the last id), `db.query[T](sql, [values])` (rows into a struct by its fields' names, a BOOL
  column a bool), `db.query_json`, `db.value`, `begin`/`commit`/`rollback`, `SqlError`s with
  SQLite's message and code; values go to the ?s, so text that looks like SQL is only text.
  `x.f[T](args)`: a type argument in uniform call syntax. runtests: `# requires: sqlite`.
- `\u00e9` and `\U0001F600` in strings: a character by its code point (a JSON surrogate pair,
  `\ud83d\ude00`, is the one character). Messages: `s.find(x) != none` says find gives -1
  (`x in s` tests it), and comparing any value that is not optional with none says how one is
  declared; `r.json()` on a request says it would be http.json(r) and how its body is read.
- http: requests are read strictly, so that no request can hide in another's body behind a
  proxy (request smuggling): a Transfer-Encoding other than chunked is 501 (`gzip, chunked` was
  taken as no body and its chunks as the next request), both it and a Content-Length 400,
  Content-Lengths that differ or are not plain digits 400, a header with a space before its
  colon or a line that goes on from the one before 400, a lone \r 400; lines that end in \n
  alone are 400 at once (they waited 60 s for an answer); empty lines before a request are
  skipped; a chunk's size with more after it (`5x`) is 400.
- http: `send_event` splits its data at \r and \r\n too (a lone \r started an event of its own
  in a browser: `"hi\revent: admin"`), and an event's name and id lose their line breaks;
  `send_event(..., id = "42")`: the id a page's EventSource says it had last when it connects
  again (`r.headers.get("last-event-id")`).
- http: a stream whose client has gone is closed at once (200 pages that closed held 200
  connections until the next send), `http.stream_open(conn)` says whether it is open; an
  events() stream sent nothing for `http.heartbeat` seconds (15) is sent a comment, which keeps
  proxies from cutting it and finds clients gone without a word; at most `http.most_streams`
  (1000) are open, one more is 503; a stop (SIGTERM, `shutdown`) ends streams with their last
  chunk (curl said the transfer was cut, exit 18).
- http: `http.on_error = (r, code, why) -> Response` makes what the server answers itself (404,
  405, 500, and a request refused: 400, 408, 413, 431, 501, 503), JSON for an API; those go
  through `after()` too (a 413 skipped it, as text/plain). `http.files` is looked in after the
  other routes, so a GET of a POST's path is 405 with Allow (it was 404, the file route taking
  every GET); `/index.html/` is 404, not the file.
- http: `http.trust_proxy = ["127.0.0.1"]`: requests from the proxy in front have the client's
  address (`r.address`, the log's lines, a WebSocket's handshake), the last in X-Forwarded-For
  that is not a proxy listed; none trusted unless set.
- http: `http.set_signed_cookie(res, name, value, secret)` and `http.signed_cookie(r, name,
  secret)`: a cookie the client cannot change or make up (HMAC-SHA256 over its name, value and
  expiry, compared in constant time). `http.secure_cookies = true` makes every cookie Secure (for
  a site behind https); `SameSite=None` is Secure always, as browsers require; `clear_cookie`
  takes a domain and keeps the name to a cookie's characters.
- http: `http.allow(key, per_minute, burst = 0)`: a rate limit per key (a token bucket, at most
  100,000 keys kept). `http.before("/api/", f)` and `http.after("/api/", f)` for the paths under
  a prefix only, and `http.cors(..., prefix = "/api/")`. With sites listed, every answer of
  cors's paths says `Vary: Origin` (one to a site not listed did not, so a cache could give it
  to a listed one).
- http: `http.query_all(r, "tag")`: each value of a name given twice (`?tag=a&tag=b`; r.query has
  the last). A cookie sent twice is the first (`sid=one; sid=two` was two), as browsers send the
  one for the longer path first (`parse_cookies` too).
- http: `read_json` takes a body sent as JSON only (Content-Type: application/json or
  `...+json`, as net.fetch sends a JSON body), else 415: a form posted from another site's page,
  which goes with the browser's cookies and no CORS preflight, does not reach the handler.
- `sloppy new my_site server`: a web server to start from (a JSON API kept in a file, a page that
  uses it, live updates by server-sent events, a rate limit, JSON errors, a test). START.md: a
  whole WebSocket chat with rooms, the list of event streams kept to those open, cookies and
  sessions, trusting the proxy, backups of the data file, and a command that changes the file
  while the server runs (its change is written over: an admin route instead). The library
  reference lists the settings a program changes (`http.gzip`, `http.log_requests`...).
- Passwords no longer hold up a server: where tasks run, `crypto.hash_password`,
  `check_password` and `pbkdf2_sha256` make the hash on a helper thread (up to 4, started as
  needed) while the task that asked waits, and the others go on (as Node's thread pool does). A
  server with a task checking passwords all the time and four clients logging in: its `GET /ping`
  took 1250 ms (median), now 0.4 ms, and it answers 2.5x the logins. Without tasks, and in a web
  page, as before; `SLOPPY_THREADS=1` keeps it on the program's thread. (The library's own: the
  work is plain bytes, copied, as reference counts are not atomic; lib/std/thread.jo's
  `__off_thread`.)
- SHA-256 is 1.7x as fast (release; 1.7x debug too): its words worked on as 64-bit ints, a
  rotation a shift of the word written twice over. `hash_password`'s 100000 iterations take
  about a tenth of a second in a release build (OpenSSL: half that).
- Data that survives a power cut: `write_file(path, text, sync = true)` (and `write_bytes`)
  writes a new file beside it, puts it on the disk (fsync; macOS's F_FULLFSYNC; Windows'
  FlushFileBuffers), renames it over the old one and puts the directory on the disk too (Windows:
  MoveFileEx with MOVEFILE_WRITE_THROUGH); `append_file(path, line, sync = true)` is on the disk
  when it returns. START.md's "Keeping data": whole-file writes cost time as the data grows
  (320 bookings a second down to 120 at 2,000 records), and a recipe for a log of changes with
  the whole file written now and then. `append_file` on Windows appends (it read the whole file
  and wrote it again).
- Floats are written 2-6x faster (`print`, `str(x)`, `"{x}"`, `to_json`, `to_text`): Ryu's
  shortest digits, from 128-bit powers of five made at the first float written, in place of
  trying 1 to 15 digits and then exact big numbers. The same text for every f64 (checked against
  the old code and Python on 600,000 numbers); an f32 halfway between two shortest ones is the
  even one (`432.64062`, as C and Python write it), and some f32 at a power of two are a digit
  shorter. `to_json` of a 200,000-float array: 560 ns a float down to 170 (release; 1.6 us to
  0.64 debug): no text made for each number as it goes from to_text's text to JSON's.
- JSON: `to_json` (and a Json's text) writes NaN and the infinities as `null`, as
  `JSON.stringify` does (it wrote `Infinity`, which a browser's `JSON.parse` refuses);
  `from_json` reads `null` into a float as NaN, and still reads Python's `Infinity` and `NaN`.
  Strings are UTF-8: `parse_json`, `from_json` and `http.read_json` refuse a byte that is not
  (an error at it; the server's 400), and `to_json` writes such bytes as U+FFFD, so its text
  always reads in Python and browsers. A `\ud800` alone is U+FFFD (it made bytes that are not
  UTF-8), and `\ud800A` keeps its `A`.
- netplay clients: one the server closed is not connected any more (5 s later it took the server
  for gone and connected again, a reconnect = true one, though turned away on purpose); `c.view()`
  never goes back (a world that came late moved it back a little).
- JSON written on the spot: a map or array literal where a Json goes is one, its values of any
  types, a map or array in it one too (`to_json({"ok": true, "count": 3, "tags": ["a"]})`,
  `http.json({"error": "nope", "code": 7})`, `j: Json = {...}`, `return {...}` from a function
  giving a Json); a map of values of several types elsewhere says so.
- netplay sessions keep pace by how far ahead they are over a second or so, not at each packet:
  a machine with a slow frame plays the ticks it missed at its next one, and the others no
  longer hold still for it (3 machines with jitter and three 50 ms frames a second: 62 frames
  held still in 2 minutes, now none; a frame held still is the player's own plane stopping).
- netplay sessions send half as much: the inputs in a packet are deflated (an input's text
  repeats its fields' names), 264 bytes a packet on average down to 128 at 80 ms (another
  build's packets are said to be one). `deflate` of a short input is 6x faster: its tables are
  as big as the input, and a short block uses the fixed codes (109 us for 140 bytes, now 17).
- netplay sessions: inputs made while play waits are played on the ticks after, each change in
  turn (a button tapped during a wait was lost: 5 of 10 taps in a 0.4 s stall); `s.delay`
  changed after the session is made works, longer or shorter (4 hung the session, 1 did
  nothing); `s.inputs_at(t)`: everyone's inputs at a confirmed tick, for replays and spectators.
  MULTIPLAYER.md: choosing the delay from the ping, max_ahead, what ping includes, hitches,
  replays, local players.
- `action(name, inputs, player = 1)`: an action for one player, its keys theirs and its buttons
  their gamepad's (players on one keyboard: "p2 left" read the keyboard only for player 0, and
  any gamepad without a number). `SLOPPY_INPUT` drives other gamepads: `5:pad1_a+`,
  `6:pad1_lstick=1x0`.
- Messages: a function value of the wrong type says its own type beside the one wanted, with no
  `?T74` in it, and a fixed-size array where any length goes (`pads: Pad[2]` for a netplay
  tick); `s.play(a, b)` with too many arguments is said of the version taking s (it named
  AnimPlayer's or Sound's); a named argument that is a field of what the function makes says
  to set it after (`netplay.session(..., max_ahead = 6)`); a desync's message names globals
  read that differ between machines.
- Sound: `.noise` in `tone` has a pitch (a new level 16 times a cycle: 60 rumbles, 5000 hisses;
  it was white noise at any freq, so slides did nothing); a note's attack and release are at
  most half of it each (a 0.05 s blip with the 0.1 s release was half as loud);
  `encode_wav(sound)` and `save_wav(sound, path)` (16-bit stereo, as load_wav reads).
- Messages for PICO-8's habits: `cls`, `flr`, `rnd`, `mid`, `sgn`, `btn`, `btnp`, `spr`, `sspr`,
  `circ`, `circfill`, `rectfill`, `pset`, `sfx`, `music`, `dget`, `dset`, `cartdata`, `tostr`,
  `tonum` say what to write; a colour given as a number (`circle(p, 10, 8)`, `clear(7)`) says a
  colour is a vec4 (clear(7) named the version taking Actions). A name of a module imported
  with `import` used without it says `pal.PAL`. "did you mean" knows BigInt's names
  (`big_int`: bigint).
- Pixel art (`pixel_art()`): lines, circles, rings, arcs, ellipses, polylines and rects are
  whole pixels in exactly their colors on every renderer (a line a pixel wide is Bresenham's; a
  6-color picture had 48 colors from smoothed edges), and the software renderer draws at the
  game's resolution and scales it up by whole pixels (a 128 x 128 game's pixels were 4 and 6
  wide). `text` draws in `pixel_font()`, a 3 x 5 font like PICO-8's at whole-number scales (size
  6, 12...), unless `set_font` says; `set_font(pixel_font())` anywhere.
- `palette_swap(from, to)` draws one color as another (sprites, shapes, text) until
  `palette_reset()`, as PICO-8's `pal(c0, c1)`; `screen = true` swaps it in the whole picture
  as shown (`pal(c0, c1, 1)`). `pixel_image(rows, palette)` makes a picture from text, a
  character a pixel (`"..7cc7.."`). `Particles(colors = [...])` go through those colors as
  they age, drawn solid (no fading, which a fixed palette does not have).
- `key_repeat(k)`, `gamepad_repeat(b)`, `action_repeat(name)`: true as pressed, then after
  0.25 s 15 times a second while held (PICO-8's `btnp`; `delay` and `period` change it), in the
  game's time: SLOPPY_INPUT runs and `fixed_update`'s steps repeat too (`key_typed` follows the
  desktop's key repeat, which a scripted run has none of).
- `sloppy new my_game pico`: a game in PICO-8's style (128 x 128, its 16 colors, the pixel
  font, sprites written as text, a fixed 60 Hz step). START.md has "Coming from PICO-8".
- `sloppy watch`: the error and panic message over the game is drawn at the window's own pixels
  (over a 128 x 128 game it ran off the screen), and a panic in code a reload brought in says
  where it is (`in draw (game.jo:283)`, `called by the game loop`), not "the top level".
- Messages: `x || d` says `x ?? d` gives a default; `to_hex` says `crypto.hex_text`. A web page's
  failed fetch from its own server says the server did not answer, not CORS.
- `bytes(s)` of a text made for it (`bytes("hello {i}")`, `bytes(f(x))`) gives the text's memory
  back with the bytes: it was never freed (a netplay server lost some 0.5 MB a second with 100
  players).
- `net.gone(p)` is true once p's events have all been received, its `.left` last: a task looping
  `not net.gone(p)` lost some leaves.
- `from_json` reads a JSON surrogate pair (`\ud83d\ude00`, an emoji as Python and Java write it) as
  the one character (it gave two U+FFFD).
- netplay's server (listening on a port): a client sending more than one input a tick moves no
  faster at all (the catch-up input, one in 32 ticks, went to it every time: 3% faster); `srv.say(p, text)`,
  `srv.say_all(text)`, `c.say(text)` and `srv.messages`, `c.messages`: the game's own messages
  on the same connection (another message ended a client's connection).
- A task per WebSocket (`net.accept`, `net.receive([p], wait)`) costs less than one loop over
  `net.receive_server()`: a task reads its own peer's socket only (it read every peer's, each
  time), and the server's `net.wait` leaves a task's peers to it. An echo server with 200
  clients at 20 messages a second: 58-63% of a core, now 18% (the loop's: 29%). Peers are found
  by id at once (`send`, `close`, `gone`, `handshake`).
- `net.close(p, code = 1000, reason = "")`: the other side's `.left` event has the code and the
  reason (`e.code`, `e.text`, and `net.why(p)`), natively and in a web page; a page's own
  WebSocket has them in its close event. 1006: the connection was lost with no close. A closed
  socket reads and drops what still comes until the other side closes too (a browser that was
  sending got 1006 instead of the code: the close was lost to a reset). A client that got the
  server's handshake and close together saw neither.
- crypto: `pbkdf2_sha256(password, salt, iterations, n = 32)`, `hash_password(pw)` and
  `check_password(pw, stored)` (`pbkdf2-sha256$100000$salt$hash`), `constant_time_equal(a, b)`.
  SHA-256 is twice as fast in a debug build.
- http: `http.before((r: mut Request) -> Response?)` runs before the routes and may answer early
  (a sign-in, a rate limit) or change the request; `http.after((r, res) -> Response)` gets every
  answer (headers, a log). `http.cors(origins = ["*"], methods, headers, credentials, max_age)`
  answers CORS's preflights and lets the sites listed read the answers. Answers of text, JSON,
  JavaScript, SVG and wasm of 1 KB or more go gzip'd to clients that take it, files once per
  change (with an ETag of their own); `http.gzip = false` for none.
- JSON: a struct field whose name ends in `_` is the name without it in `to_json`, `json_value`
  and `from_json` (`when_: f64` is `"when"`): JSON names that are keywords. A keyword as a
  field's name says so.
- net: rooms, as Socket.IO's: `net.join_room(p, room)`, `net.leave_room(p, room)`,
  `net.send_room(room, msg, except = -1)`, `net.members(room)`, `net.rooms()`, `net.rooms(p)`;
  a peer that leaves leaves its rooms. A program that ends closes its peers with 1001 (going
  away).
- netplay: `c.reconnect = true` connects again by itself after a connection lost (or the server
  going away or restarting: 1001, 1006, 1011-1014), after 1, 2, 4... up to 30 s; not after a
  close on purpose. `c.problem` has the server's close reason and code.
- netplay at other tick rates: `srv.ticks_per_second` (`srv.run(20)` sets it) goes to the
  clients with each world (`c.ticks_per_second`); `c.interpolation` is in seconds (0.1); `c.view()`
  moves between plays by the time since the last, so drawn each frame at 60 it is smooth with a
  server at 20, and it follows the server's tick smoothed over the worlds as they come.

## 0.28.0

- Packages: each build block's names are its own package's. A package's `import util` is the
  `util` its own build block names, whatever the program calls `util` (the first name anywhere
  in the tree won, silently), and a program's package no longer hides a standard-library module
  from the packages it uses. Two packages can use two versions of a third: each gets its own, as
  modules of their own (`expects mathx.Vec (v1.0.0), found mathx.Vec (v2.0.0)`); one commit is
  fetched and compiled once. `sloppy.lock` has a line for each package as each build block names
  it (`pathgrid/mathx`), so a dependency's dependencies are pinned too.
- A package's main file is named after the package (its directory, or its repository without
  `.git` and `sloppy-`), not after the name a build block gives it.
- `sloppy add URL v1.2.0` (or `URL@v1.2.0`) adds a version; with none, the newest version tag
  (`vX.Y.Z`), else the default branch. A name goes after `as`. `sloppy update [name]` pins the
  packages' branches to their newest commits and lists newer version tags; installing a newer
  Sloppy is now `sloppy upgrade`.
- A directory or file beside the program with a package's name is an error naming both (the
  local one won, silently). A commit can be given by its first 7 or more characters.
- Package errors point at the package's line in the build block (the import as a note); one in
  a package's file says which package and version (`in package inikit (v1.1.0, 5d84792):`). A
  missing tag or branch lists the repository's branches and newest tags; a `file://` URL with no
  repository says so (not GitHub's hint); a package with no `.jo` files, or several and none named
  after it, says what it has. `import zzz` with nothing of that name says there is no package or
  standard module zzz.
- Names starting with `_` are private to their file in programs and packages: `m._x`,
  `from m import _x` and another file's struct field `v._x` are errors (`use` already left them
  out).
- `use a` and `use b` with a global, constant or type of the same name is an error, as two
  functions were (the first silently won).
- A type through a module's module, `x: pathgrid.grid.Grid[int]`, as calls had it; and `m.T` in
  type arguments (`from_json[cfg.Settings](s)`).
- Two modules' types of one name are named with their modules in messages (`expects b.Vec,
  found a.Vec`, not `expects Vec, found Vec`); `Heap[int]` after a `use` whose Heap hides the
  library's says so.
- `sloppy test dir` (and `sloppy test` alone, for `.`) runs the tests of each `.jo` file under
  it, with one count at the end.
- The build block's unknown option lists all the options.
- The language server goes to a package's main file from `import physics` and from its line in
  the build block, and to a package's file from `import 'physics/world.jo'`.
- Rollback netplay's packets are short text (a line of numbers, then the inputs, `=` for one the
  same as the one before): some 600 bytes became 150 for a player holding still, 60 a second to
  each other player. A packet to a peer whose path holds 16 KB not sent yet is left out (the next
  has its inputs too), where the backlog grew and the inputs came later and later.
- `redraw_on_input()`: a gamepad's buttons and sticks bring a frame too, natively (they were
  looked at only in frames drawn for something else).
- `m[k] = {}` for a map of maps, as `m[k] = []` for a map of arrays (it said the argument had
  the wrong type).
- A package whose git URL is wrong or private fails at once with what to check: git asked for a
  user name and password, in the terminal or a desktop's password window, and the build waited.
- `set_env` then `run_program` or `run_shell`: the program started got each variable whole (the
  environment pointed at strings given back by then, and a value could come out as another's).
- Docs: examples written before `global x` was needed say it (LANGUAGE, START, TEACHING,
  MULTIPLAYER).
- `net.backlog(peer)` in a web page: what its data channel holds (it was 0).
- Aces online: the others fly on for a third of a second (20 ticks) while one machine stops, and
  that machine plays the ticks it missed, up to a quarter of a second, where it gave them up and
  the others waited for it. In a web page the online log is kept in the browser's storage, and
  Settings' Save online log downloads it.

## 0.27.0

- Terminal programs: `import term` takes the whole terminal as a screen of characters, as curses,
  tcell or bubbletea do. `term.start(mouse = true)`, then `put`, `fill_rect`, `box`, `hline`,
  `vline` into a screen of cells (16 named colors, `color(n)` of 256, `color(rgb(...))` of 24 bits,
  `BOLD | UNDERLINE`...), and `flush()`, which writes only the cells changed since the last, in
  one write; East Asian characters and emoji take two cells. `read_event(wait = s)` gives keys
  (UTF-8 characters, ctrl, alt and shift, arrows, F1-F12, `e.name` as `"ctrl+up"`), the mouse
  (SGR: presses, drags, the wheel), resizes and pasted text as one event; a task waiting there
  lets the others run. The terminal is put back as it was however the program ends: its end,
  `exit()`, a panic or a crash (the message shown after), ctrl-c, SIGTERM. Linux, macOS and
  Windows (the console's events; VT output turned on); `start` gives false in a web page.
  `examples/files.jo` is a file browser, `sloppy new my_list tui` a list of things to do.
  `tools/termtest.py` drives programs through a pseudo-terminal.
- A second ctrl-c or SIGTERM ends a program from its handler with the usual code (130, 143) once
  a terminal program has started, so that the terminal is put back first.

- Tasks: `t.cancel()` makes the task's waits end at once with nothing (receive none, sleep
  returns, select takes `after`, `net.fetch` status 0, `tcp_receive` nothing), and `cancelled()`
  is true in it. Groups: `g = task_group()`, `g.spawn(f)`, `g.wait()` (false when one panicked:
  that one ends, the others are cancelled, `g.why()` says what), `g.cancel()`.
- `ch.send(v, wait = s)` (false: not sent in that time), `t.wait(wait = s)` (true once it has
  ended); `select` arms `t.wait() as r:` (a task has ended) and `stopping():` (ctrl-c); an arm on
  an optional channel that is none is never ready, the way to switch off a closed one.
- A loop of channel operations or selects that never waits (a select on a closed channel,
  try_send to many) no longer starves the other tasks: every 64th lets them take their turns; a
  full channel's `try_send` lets a just-woken receiver take what waits first.
- A time to wait that has passed (`after deadline - time()`, `receive(wait = -1.0)`) is no wait
  at all, not a panic; NaN still is one.
- Ctrl-c and SIGTERM end the `sleep` and `net.wait` of a task that has asked `stopping()` at once
  (they waited their whole time once a task had run), and `http.serve` stops at once. Once main has
  ended, tasks that go on are told, with where each waits; a second signal of either kind ends the
  program.
- `http.serve` waits up to `drain` seconds (10) for the handlers running to answer before it
  returns; `http.shutdown(wait)` does the same for a program's own loop.
- A panic in a task, a deadlock and `report_tasks()` say where each task was spawned;
  `task_count()`.
- TCP connections and servers are numbers of their own, not the system's sockets: a task waiting
  in `tcp_receive` on a connection another task closes wakes with nothing (it could read the next
  connection's bytes, given the same socket).
- `net.accept(wait)` gives a server's new WebSocket peer for a task of its own, and
  `net.receive([p], wait = s)` waits for that peer's events only (`receive()` and
  `receive_server()` leave them); `net.gone(p)`.
- `run_program` and `run_shell` let the other tasks run while the command runs (not on Windows);
  a task cancelled meanwhile ends it.
- Web: `net.fetch` waits in a program with tasks (it gave status 0 at once); a task's stack of
  the browser's is let go of once it ends (some 4.5 KB stayed for each).
- `receive(wait = s)` is about twice as fast.
- `dropped_files()`: the paths of files dropped onto the window, in the frame they arrive
  (Windows, X11, Wayland; in a web page, names of the page's copies, which `read_file` reads).
  `open_file_dialog(types, multiple, title)` and `save_file_dialog(name, types, title)` start the
  system's file dialog (Windows'; zenity's or kdialog's on Linux; AppleScript's on macOS; the
  browser's picker, at the click or key that asked), and `file_dialog_result(id)` gives the
  paths once chosen, as `net.fetch_result` gives an answer. In a page, saving gives the name at
  once: write it, then `download_file`. For tests: `SLOPPY_FILE_DIALOG`, SLOPPY_INPUT's `drop=`.
- `set_cursor(c)`: the mouse pointer's shape (`.ibeam`, `.hand`, `.resize_ew`, `.move`,
  `.not_allowed`, `.hidden`...) in web pages, on Windows, X11 and macOS, and on Wayland where
  the compositor has cursor shapes. Text fields show an I-beam under the pointer.
- `redraw_on_input()`: frames only as input comes, at the time `redraw_after(s)` asks, or after
  `request_redraw()` (tweens, a list's gliding and a caret's blinking ask themselves); the
  program sleeps between, natively and in a web page. An idle notes app with the software
  renderer: under 0.01 s of CPU in 3 s (7 s without it).
- `screen_fit(.native)`: a unit is a pixel as the desktop counts them, two of the screen's own at
  200% or on a phone (it was the screen's own, so a tool came out half size there).
- A window for a design smaller than 640 x 360 with `screen_fit(.native)` opens at its own size
  (it opened a whole number of times larger, as for pixel art, drawn in its corner), also when
  `screen_fit` comes after `window()`.
- Web: on a computer a hidden textarea has the typing focus, so what an input method composes
  (Japanese, Chinese, Korean) and the system's emoji panel inserts reach `text_input()`; keys
  that compose are no longer the program's keys.
- A match whose arms give no value, as the last line of a function, is a statement: it needs no
  `_:` arm (it was taken for the function's value and asked for one).
- Web: when frames come late (fewer than 50 a second) and the program's own work is not the
  cause, as on a phone that has grown hot, the canvas is drawn with fewer pixels, and with more
  again once frames keep up.
- Whole numbers written out whose sum, difference or product does not fit its type are an error
  (`BIG + 1` with `const BIG = 9223372036854775807`, `x: u8 = 200 + 100`), as is a shift of a
  number written out by its width or more (`1 << 70`, which gave 64). Hex numbers are bits and may wrap.
- Using what an in-place call gives back (`print(xs.sort_by(f))`, `y = xs.sort()`,
  `xs.sort().map(f)`) says that it changes xs and gives nothing back, and names the copying
  version (`sorted(xs)`); a function of the program's own says to end it with its value.
- Windows REPL: a character beyond ASCII typed in the console is read once (its first byte
  repeated). Hints for JavaScript's `shift`/`splice`, C++'s `erase` and others say `remove_at`.
- A `mut` parameter passed on to a read-only one is no longer copied when the function called
  changes no globals (an emulator's 64 KB machine was copied on every call: 2 µs, now 2 ns).
- A default naming an earlier parameter (`b: int = a`) works when the caller gives a variable
  (it said the variable was unknown).
- Messages for NumPy's habits: `X.T`, `X @ W`, `exp(X)` and `sqrt(X)` (`exp.(X)`), `X + 1.0`
  (`.+`), `X .** 2` (`.^`), `X[:, 0]` (`X[.., 0]`), `clip(X, lo, hi)` (`clamp.(...)`), `ln`;
  `GpuArray * GpuArray`; a library struct's missing operator no longer says to define it.
- `(^) = (a: V, k: f64) -> V: ...` defines the `pow` that `a ^ k` calls (it was never used).
- `f64(b)` and `f64.(mask)` of bools (1.0 and 0.0).
- An arm's patterns may name fields together when they name the same fields, of the same types
  (`.add(a, b), .mul(a, b):`); `.num(_)` names nothing.
- Messages: a function named where a type goes (`Rule = (Node, Node) -> f64`: `type Rule = ...`),
  a closure changing a parameter (a graph of nodes goes in an array), a variable holding a
  function given to `parallel_range`; `sloppy run x.jo --release` says the `--release` went to
  the program and the build is a debug one.
- `to_bytes(x)` and `from_bytes[T](b)`: a plain struct's bytes and back, for a save state written
  in one go.
- An array of numbers written out, given for a `u8[]` or `f64[]` parameter, takes that element
  type (`write_bytes(path, [0x89, 0x50])`, `mean_of([1, 2, 3])`), as it does in `x: u8[] = [...]`.
- A fixed-size array can be made from a comprehension, `pop: u8[256] = [loop i in 0..256: ...]`
  (a lookup table worked out); a count other than its size panics.
- `sound_stream()`, `push_samples(s, samples)` and `queued_samples(s)`: sound a program makes as it
  runs (an emulator's sound chip, a synthesizer), at its own rate, mono or stereo.
- `@inline`: release builds copy the function into every caller, whatever its size.
- An unsigned index whose every value is in a fixed-size array (a u16 into `u8[65536]`) is not
  checked.
- A line starting with `(` after a match that gives a value is a line of its own (it was taken
  as a call of the match's value).
- `u8(z + 1)` with z a u8 says the wrap is meant: no warning where it becomes an int. Shifting a
  narrow variable by its width or more (`hi << 8` with hi a u8, which is 0) is a warning that
  suggests `u16(hi) << 8`; LANGUAGE.md says how shifts on narrow types go.
- Messages: a byte table over several lines without commas (a matrix) where an array goes, and a
  function value called without its parameters' defaults.
- Messages for Go's habits with tasks: `c <- 5` and `v = <-c` (send and receive), `go f()`,
  `spawn(worker, 3)` and `spawn(worker(3))` (spawn((): worker(3))), a select arm written
  `v = c.receive():` or `case ...:`, and `stage = [A, B](...)` for a generic function. Giving a
  `T?` where a T goes says how to get the value (`x!`, `x ?? default`, `if let`), and for
  `receive` that it is none once the channel is closed.
- A widget's result dropped (`hud_text_field(r, name)` as a statement) is a warning: the widget
  gives back what the user changed. Assigning a library-private name (`__hud_focus = ...`) in a
  function is an error (it made a variable of the function's own).
- `window(900, 300)`: the message says title comes first, and to name `width = ...`.
- `shortcut(.s)`: Ctrl+S (Cmd+S on a Mac) for a tool's keys, with `shift = true` for
  Ctrl+Shift+Z.
- The built-in font has Latin Extended-A (ł ő č ş ğ ı ž ...), Romanian's ș ț and Cyrillic.
- `can_fullscreen()`: false in an iPhone's Safari, which has no fullscreen for a page.
- Aces: on a phone the throttle is a slider; a Fullscreen button in the menu, and a Fullscreen
  switch in Settings.
- `hud_text_field` and `ui_text_field` edit at a caret, drawn as a thin bar: a click puts it, a
  drag selects (a double click a word), arrows, home, end, ctrl+arrows by words, shift selecting,
  backspace and delete at the caret (ctrl: a word), ctrl+A, ctrl+C/X/V with the clipboard, undo
  and redo (ctrl+Z, ctrl+shift+Z, ctrl+Y; cmd on a Mac). A long text scrolls to keep the caret in
  view. `hud_style.selection` colors what is selected.
- `hud_text_area(r, text, id, max_chars, hint)`: several lines, wrapped at the box's width, with
  the same keys, enter for a new line, up and down by the lines as wrapped, page up and down, the
  wheel, and scrolling to keep the caret in view.
- Tab and shift+tab go between hud_ text fields in the order they are drawn (a field's text
  selected), and between a menu's items from a `ui_text_field`; `hud_focus(id)` gives a field the
  keyboard (`hud_focus("")` takes it away), `hud_focused(id)` says whether it has it, and
  `hud_submitted()` whether Enter was pressed in the field just drawn (ctrl+Enter in an area).
- A `hud_panel` takes the pointer from the hud_ boxes and ui_ items drawn before it, under it: a
  dialog's buttons are the only ones clicked while it is up. A list's own rows drawn as panels
  leave its wheel and dragging alone.
- `claim_press()`: the press now held is the program's (a row dragged out of a `hud_scroll`
  list): the list does not move with it, and letting go of it clicks no button;
  `press_claimed()` says whether it was.
- `clip(r)` is in the units of the 2D transform, as drawing is (it was in the screen's), so a
  `hud_scroll` list under `camera2d_fit` or `scale` clips where it shows, and `hud_text_field`'s
  text no longer disappears under a transform.
- `hud_button` cuts a label too long for it short with … (it shrank it, to 6 pixels high);
  `align = .left` (or `.right`) puts it at a side. `hud_checkbox`'s label is as large as
  `hud_style.text_size` (it was at most 0.7 of the box), cut short with … when its rectangle is
  wider than the box. `fit_text(s, width, size)` does the same for any text.
- `hud_scroll`'s bar is drawn over the rows, at the `no_clip()` after them (or as draw ends): rows
  as wide as the list no longer hide it.
- `pasted_text()`: the text pasted in this frame, for a widget of a program's own.
- `parallel_map`, `parallel_range` and `parallel_update` no longer count a reference to the
  function at each element, an atomic add every thread made on the same memory: 1024 small jobs
  took 150 µs, 30 times the serial loop, now about 15.
- `f64[,]`: `to_json` of a 2-D array no longer hangs; it writes lists of lists, and
  `from_json[f64[,]](text)` reads them (`T[,]` is now a type argument). `from_text`, `load_value`
  and `save_value` read back what `to_text` writes, the shape too: a 2-D array of one row prints
  as `[1.0 2.0;]` and one with no elements as `ndarray([], [0, 3])` (an `f64[,]` never given a
  value printed a panic).
- `x[idx, ..]`, `x[idx]`, `x[.., idx]` with an `int[]` or a `bool[]` mask pick those parts along
  the axis, in order (a mini-batch); `take(m, idx, axis)`.
- `argmax(m, axis)`, `argmin(m, axis)`; `keepdims = true` on them and on `sum`, `min`, `max` and
  `mean` along an axis; `softmax(m, axis)` and `logsumexp(m, axis)` (and of an `f64[]`), with the
  largest taken out first; `concat(a, b, axis)`, `concat(parts, axis)`, `vstack`, `hstack`.
- `csv_array(text)`: the numbers of a CSV file as an `f64[,]` (a header row left out; empty or NA
  is NaN). `to_bytes(xs)` and `to_bytes(m)` of arrays of plain values, `array_from_bytes[T](b)`
  and `ndarray_from_bytes[T](b)` back.
- `f64(true)`, `f64.(mask)`: bools convert to floats (1.0 and 0.0).
- `rows: f64[][] = [loop i in 0..n: m[i, ..]]`: a comprehension where a `T[][]` is expected
  converts each 1-D `T[,]` element, as an assignment does.
- `a * b` of two `f64[,]` of one shape that do not multiply as matrices says that `a .* b` is
  element by element.
- Numeric speed (release): the matrix product works in blocks that stay in the cache, four rows
  of b at a time, in vectorized loops (512x512: 4.5 to 40 GFLOP/s on 8 cores; 64x64x128: 1.5 to
  12-18); a dotted expression over `f64[,]` operands of one shape is one vectorized loop (4.1 to
  0.5 ns an element), and one with a row stretched down the rows a vectorized loop a row (2.3 to
  1.0); `sum(m, 1)` 8.9 to 1.0 ns an element, `max(m, 1)` 11.6 to 2.0; `exp` 1.7 times faster
  with the same results. Loops over `c[i * n + j]` and over `data(xs)` pointers vectorize (2.4 to
  4-5 GFLOP/s for a flat matrix product's inner loop). A row `m[i, ..]` read with `r[j]` in a loop
  is no longer copied at each element (7.1 to 2.0 ns; 1.1 for an `f64[]` row).

## 0.26.0

- In a function, `x = v` makes `x` the function's own variable unless the function says
  `global x`, as in Python, so a helper's `count = 0` stays its own whatever globals the file
  has. `x += 1`, `x.f = v` and `xs[i] = v` still change the global (they cannot make a variable).
  Reading the global `x` and then giving `x` a value in the same function, or a variable named as
  a global that is never read, is an error that says to write `global x`. Lambdas in top-level
  code change the globals around them; a lambda in a function follows that function. The rule
  that a function may not assign a global declared below it is gone (it cannot now).
- `not` is for bools: on an integer it is an error that suggests `x == 0` or `~x` (it flipped the
  bits before).
- `xs.remove_at(i)` takes out the element at index i (what `xs.remove(i)` did); `xs.remove(x)`
  takes out the first element equal to x, as Python's `list.remove` (false when there is none).
- `c'a'` is a character's code, a number: `c - c'0'`, `c'a' + k`, `[c'a'..c'z']` in a match,
  `c'é'` (233). `'a'` is text, as `"a"` is (as in Python): it no longer becomes a number where
  an integer is expected. Quoted text still stands for a byte where one is expected
  (`s[i] == "a"`, `s[i] - 'a'`, a match on a byte). `'a' + i` says to write `c'a'`.
- `as` after a match arm's patterns names the value matched, narrowed as the patterns narrow it:
  `_ as n if n > 100:`, `1..10 as d:`, `Circle as c:` (a union's member), `.rect(w, h) as r:`. A
  name alone still compares (`limit:`); an unknown one suggests `_ as n`.
- Tasks and channels, as Go's goroutines: `t = spawn((): f(x))` runs `f` alongside the rest of
  the program and `t.wait()` is its result; `ch = channel[int]()` (or `channel[int](100)`) with
  `send`, `receive` (none once closed and empty), `close`, `receive(wait = 2.0)`, `try_send`,
  `try_receive`, and `loop v in ch:`; `wait_all(tasks)`. Tasks take turns on the program's one
  thread: one that waits (a channel, `sleep`, the network, a line of input) lets the others run,
  and between two waits nothing else changes the program's variables. Every task waiting on what
  none will do is told, with where each waits. A game's tasks take their turns at the start of
  each frame (`next_frame()` waits for the next). Web pages run them where the browser can pause
  WebAssembly code (JSPI: Chrome and Edge 137 or later).
- An HTTP server's handlers run as tasks: one that waits (a fetch, `sleep`) no longer holds up
  the others, and a handler can fetch from its own server. `http.serve` after `http.listen` on the
  same port answers instead of returning false, so a test serves and fetches from itself with
  `spawn((): http.serve(port), background = true)` (a task the program's end does not wait for).
- `select:` takes the first of several channel operations that can go on, fairly, waiting until
  one can: arms `ch.receive() as v:`, `ch.send(x):`, `after seconds:` and `else:`. `yield_now()`
  lets the other tasks run. A channel of optionals is an error (receive's none means closed).
- A function type is taken as a type argument: `channel[() -> int]()`.

- Aces plays on a phone held upright: the menu, the lobby and Settings are laid out for a tall
  screen (the plane above the menu), the camera sees more up and down, and the buttons are at
  the bottom (Fire and Look on the right, the throttle's + and - on the left). On a phone either
  way up, a finger dragged anywhere but on a button aims, as the mouse does: the plane turns
  toward where it points. The on-screen stick is gone; Fire and the throttle's buttons light up
  while held.
- `touch_ids()`: a number for each finger in `touches()`, the same while it stays down, so a game
  can follow a finger from frame to frame (how far it moved: a drag that aims or turns a camera).

- `upper()` and `lower()` of text with letters past ASCII work on its bytes, eight at a time where
  they are ASCII, where they made a list of its characters and a string for each: 100 MB of text
  with an é in it now takes 0.1 s and 200 MB, where it took 10 s and 5.8 GB. Bytes that are not
  UTF-8 are kept as they are.
- Regular expressions match 3 to 50 times faster: the Pike VM keeps its threads in flat tables
  (it made an array for each thread's captures at each character), tests a class's ASCII
  characters in a bitmap, skips to the text every match starts with (`href="`) or past
  characters no match can start with; and on a long text a pattern without `^ $ \b \B` is
  matched by DFAs made as they are needed (one forward for where the match ends, one of the
  pattern reversed for where it starts, the VM then only for the groups, in the match).
  `find_all` of `[a-z]+` over 1.2 MB: 380 -> 45 ms; of `href="([^"]*)"` over 216 KB: 63 -> 14
  ms; `contains` that runs through 1.2 MB: 475 -> 9 ms. `find(s, r, from)` with `from` past
  the end gives none (it could panic).
- `url_join(base, link)`: where a link on a page leads, as RFC 3986 resolves it (`../` and `./`
  taken out, `/path`, `//host`, `?query`, `#fragment`; Python's urljoin, Go's ResolveReference),
  and `parse_url(s) -> Url | UrlError`: an address's scheme, user, host, port, path, query and
  fragment (an IPv6 host in `[ ]`, a bad port or a control character said), which prints as the
  URL put back together (`str(u)`, `"{u}"`). `url_encode(s, safe = "/")` keeps the characters
  given. A redirect's `Location` is followed with url_join (`../` in it was kept).
- `net.fetch_all(urls, at_once = 8, retries = 2, wait = 30.0, ...) -> HttpReply[]`: many
  requests, at most `at_once` on their way at a time, the answers in the order of the URLs (Go's
  worker pool, an errgroup with a limit). One that failed or found the server busy (status 0,
  429, 500, 502-504) is asked again after half a second, then 1, 2... (or the server's
  Retry-After), a POST or PATCH not; `done = (i, r): ...` sees each answer as it comes.
- net.fetch: a redirect loop's answer (a 302 after five redirects) says "too many redirects (a
  loop?)" in `why`, where it said nothing; headers over 64 KB say they are too large and what the
  most is, and an answer cut short in its headers says so, where both said "the server's answer
  is not HTTP".
- `net.fetch` (or `net.fetch_start`) in a `parallel_map` says to use `net.fetch_all`, or
  fetch_start and fetch_result, for many at once, where it named a variable of the library's
  own (`'__pace_real_time'`) and said to call it in a plain loop. A library function says what to
  do instead with `@no_parallel("...")`; without one, its hidden variables are not named.
- Messages: `text(b)` with a byte array says the text in it is `str_from_bytes(b)` (`text` draws
  in a window; it said "missing argument 'pos'"), and `text(s)` alone that it draws at a position,
  `print(s)` showing it in the terminal; `s.byte(i)` (and `char_at`) says `s[i]` is the byte
  already.
- `http.read_json(r, into)` sets the fields the body has and keeps the others as they were (a
  PATCH), where it replaced `into` with a new value, the fields not in the body at their defaults;
  a body that does not read leaves `into` as it was.
- parse_args' `--help` leaves out an option's name at the start of its field's comment (`#
  --words, or -w: count words too` shows as `-w, --words   count words too`, where the name came
  twice), and START.md's example no longer writes it there.
- START.md: a "Coming from Go" table: goroutines, channels and select (tasks), for the cores
  (parallel_map), mutexes (not needed), timeouts and cancelling, shutdown, errors as values (`?`,
  `error struct`, `void | E`), defer, httptest, go test, small static binaries and
  cross-compiling (each target's `-o`).

## 0.25.1

- Security: `net.fetch` refuses an address or a header value with a line break or another
  control character in it, and a header name that is not one (they were sent as they were: a
  link taken from a page could add headers of its own, or a request of its own); a space and
  bytes past ASCII in a path are percent-encoded, as browsers send them. `net.connect` refuses
  such an address too.
- Security: `lib/http.jo`'s answers keep each header on one line (a line break in a value, as
  `%0d%0a` decoded from a query, started a header of its own: `redirect(r.query["to"])` could
  set a cookie); `redirect` percent-encodes its address, a header with a name that is not one is
  left out, and `set_cookie` leaves out what would end a cookie or start an attribute (`;`),
  quoting a value with a space or a comma.
- A variable named `end` used inside `[ ]` is an error, where it was a warning: there `end` is
  the last index, so `text[start..end]` with an `end` of the program's own read another part.
- `net.fetch_result` on a fetch whose answer was given already (or one cancelled) stops the
  program saying so, where it gave a reply with status 0, as for a failed fetch, at each look.
- `assert(t is Todo)` and `assert(x != none)` narrow t and x for the lines after them.
## 0.25.0

- `counts = {}` with no type written: the key and value types come from the first `counts[k] =
  v` or `counts[k] += 1` (or `get(k, default)`) after it, as an empty `[]`'s come from a push
  (it said "cannot infer the type of an empty map"). Reading or printing it before then says the
  map's types are not known yet.
- `s.reversed()` for text, as for an array (text had only `reverse`).
- No "clear covers everything drawn before it" warning for a clear in each arm of a `match
  screen:` (or branch of an `if`): one of them runs, so nothing drawn in another comes before it.
- `var speed = 5` says `` `speed = 5` declares speed ``, with the name and value written (it
  said `x = 5`).
- `pixel_art()` makes the textures loaded after it sharp: `load_texture(file)` and `texture(img)`
  take their smoothing from `smooth_textures`, which it sets to false, where pixel sprites came out
  blurred, with dark fringes around their transparent pixels, unless each was loaded with `false`.
- `sprite_tiled(t, area, offset, scale, tint, src)` fills a rectangle with copies of a texture, or
  of a part of one (a frame of a sheet), shifted by `offset`: a background that repeats as the
  camera moves (Godot's motion_mirroring), the same on every renderer and with no set_repeat.
  `set_repeat` is documented, and what `sprite_region` shows past a texture's edge: the edge's
  pixels stretched (the texture again, after set_repeat).
- `origin` for `sprite`, `sprite_region`, `draw_frame` and `draw_anim`: the point of the picture
  put at the position given (`vec2(0.5, 1)`: a character's feet), where `sprite` puts its top left
  corner and the others its middle, as before. sprites.jo's docs have a table of where each draw
  function puts a picture.
- `AnimPlayer` plays a sheet's animations by name: `anim = anim_player(hero)`, `anim.play("run")`
  (another one starts from its first frame, the one playing goes on), `anim.draw(pos)`,
  `anim_frame`, `anim_done`. `draw_anim(sheet, "run", t, pos)` takes an animation's name, and one
  the sheet does not have says which it has.
- Tiled: tile objects (Insert Tile) keep their tile (`MapObject.tile`, `flip_x`, `flip_y`, and
  `draw_tile(map, id, center, size)` draws it), and their rect is from its top left corner as other
  objects' (Tiled places them by their bottom left: they came out a tile too low); objects have
  their `id` and `rotation`. The map's custom properties are `Tilemap.props` and a layer's
  `TileLayer.props`, and each tile's are kept, not only `shape` (now documented):
  `tile_prop(map, id, "hurts")`, `set_tile_prop`.
- Tiled: draw_tilemap draws layers at their offsets, with their parallax factors (from the map's
  parallax origin) and opacity, groups' passed on to their layers; image layers are layers with a
  picture (`image`, repeated across or down as Tiled repeats it); tile animations play.
- `tilemap_tiles(map, layer, box)`: the tiles a box touches (column, row, id); and
  `tilemap_touches(map, layer, box, "hurts")`: whether it touches a tile with that property (a
  hazard: Godot's custom data), or a tile id. The docs say that tilemap_hits counts any tile, an
  `.empty` one too.
- `map.edges = .sides` makes the map's left and right edges walls for tilemap_move (`.closed`: all
  four), where a box walked off the side into the void.
- `tilemap_move(..., platforms = rects, solids = rects)`: boxes that are not tiles stop it too,
  one-way (moving platforms) or from every side (crates, doors); the move's `platform` (or `solid`)
  says which one the box stands on, for the game to carry it.
- `ui_` menus scale their sizes with the design size (`ui_scale()`: its shorter side over 720), so
  at 480 x 270 a menu takes the part of the screen it takes at 1280 x 720, where its text was 34
  units tall; sizes a game sets in `ui_style` are used as they are. Games at 1280 x 720 look the
  same.
- `fixed_update(dt, step, rate = 60)` runs `step` at a fixed rate whatever the frame rate (Godot's
  _physics_process), and gives back how far the time is into the next step. In a step, a press
  (`action_pressed`, `key_pressed`, `gamepad_pressed`...) is seen in one step only, even one made
  in a frame with no step.
- Messages: `r.position` on a Rect (`vec2(r.x, r.y)`: its fields are x, y, w and h), and a field a
  Rect does not have says its fields; `sprite(sheet, pos)` with a SpriteSheet says it is drawn a
  frame at a time (`draw_frame(sheet, i, center)`); an action asked for by a name of another case,
  or a letter off, says the one meant (`no action "jump": did you mean "Jump"?`).
- A "Platformers" part of the library's docs: a small platformer (a moving platform carrying the
  player, spikes as a tile's property, walls at the level's ends, wall slides and wall jumps,
  coyote time and a jump buffer, a camera kept inside the level, fixed steps), and how its pieces
  fit.
- Tuple patterns: `match (i % 3, i % 5): (0, 0): ... (0, _): ...`, each part a value, a range,
  `.variant` or `_`, tuples inside tuples too (it said "unsupported pattern for this type").
  `"A" | "a":` in a match says an arm lists its values with commas.
- `row = g[1]` at the top of a file, then `row[2] = 7`, with row read nowhere after, warns that
  row is a copy and g stays as it was, as it did inside a function.
- `BigInt`: exact whole numbers of any size, as Python's `int` (lib/std/bigint.jo, no import):
  `bigint(2) ^ 1000`, `bigint("123456789012345678901234567890")`, `to_bigint(s)` (none when it
  is not a number; hex, binary and octal too). `+ - * / %`, `^`, `<< >>`, comparisons, `==`,
  printing, `str(x, 16)`, `min`/`max`/`sort`, map keys and sets work, with ints mixed in (`f *=
  i`, `x % 1_000_000_007`); `/` and `%` truncate as they do on ints, `mod` is Python's `%`.
  `int(x)`, `to_int(x)`, `f64(x)` give it back; `gcd`, `lcm`, `isqrt`, `pow_mod`, `inv_mod`,
  `digits`, `bit_length` take BigInts. Products go by Karatsuba past 48 digits of 32 bits, and
  long division and the schoolbook product two digits at a time with the 128-bit product;
  printing splits a long number in halves. Checked against Python on random operands. Times
  (debug build, release, Python 3.14): 2^100000 printed 8.7 ms, 5.9 ms, 2.2 ms; 5000! 9 ms,
  4.8 ms, 7.8 ms; Fibonacci(100000) by additions 0.29 s, 0.14 s, 0.20 s; a 2048-bit `pow_mod`
  as RSA's 32 ms, 25 ms, 29 ms.
- The compiler reads lib/std/bigint.jo only for a program that names `BigInt`, `bigint` or
  `to_bigint` (the editor and the interactive prompt always do): a program without one compiles
  as fast as before. `int(x)`, `str(x)` and `f64(x)` beside a function of that name ask which
  functions take the value once per type, where they asked at each call.
- `2 ^ 1000` and an integer literal past 64 bits say that `bigint(2) ^ 1000` and
  `bigint("...")` keep every digit.
- `cnt[c - 'a']` with c a byte of text is worked out as an int where one is wanted: a character
  before 'a' gives a negative number (it wrapped around as a byte), and there is no warning on
  the most common way of counting letters.
- `2 ^ 1000` with whole numbers is an error saying it does not fit in 64 bits and what `2.0 ^
  1000` is (it gave 0).
- Messages: `0..=n` (a range keeping its end is `[a..b]`), `ord(c)` (`s[i]` is the code
  already), `q.pop(0)` (`remove(0)`; a Deque), `a[1, 0]` on an array of arrays (`a[i][j]`), and
  `xs[1..].reverse()` (a slice is a copy: `xs.reverse(start, end)`).
- `ints(text)`: every whole number in a text, in one pass, a `-` right before one making it
  negative (`ints("x=3,y=-4")` is `[3, -4]`): the Advent of Code workhorse, without splitting.
  A million numbers in 10 MB take 30 ms, where `split()` and `to_int` took 250 ms (now 92 ms).
- `to_int` is about six times faster on plain decimal text (a sign and up to 18 digits: 27 ns
  a number, where it took 180 ns), with what it accepts and refuses as before; text it does
  not make a new string to trim any more either.
- `read_stdin()` reads straight into the text, where it copied it a byte at a time (10 MB: 3 ms,
  where it took 45 ms).
- `read_line()` shows what was printed before only when it waits for input, where it wrote it
  out at every line: reading a million lines and printing one for each took 2.2 s, now 0.45 s.
  A prompt still shows before the program waits (`input("name? ")`), and a program talking to
  another through pipes still gets its answers. `read_line` and `File.read_line` find the line
  end a word at a time; a line longer than 64 KB in a file read with `File.read_line` is no
  longer searched again from its start at each 64 KB (a 10 MB line took 1.1 s, now 20 ms).
- Allocation: a block of the heap is now one of 32, 48, 64, 96, 128, ... bytes (a power of two
  or one and a half times one), where it was a power of two: a short string (up to 7 bytes)
  takes 48 bytes where it took 64. Splitting 3 million short words peaked at 207 MB where it
  took 252 MB; the compiler itself takes 225 MB where it took 241 MB. Taking a block is faster
  too (fewer calls; no worker threads: no thread lookup), and `split()` makes its strings
  without clearing them first: `split()` takes 40% fewer cycles.
- Copies of up to 16 bytes (`mem_copy`, strings, slices) take two loads and two stores on x86-64,
  where `rep movsb` took some 30 cycles to start on processors without fast short copies.
- Release builds: an `if` whose value is an int (`c = if a[i] == b[j]: 0 else: 1`), and `max`
  and `min`, are conditional moves in loops, with no branch to guess wrong; an `if`'s int or
  float value is kept in a register, where it went through memory; and in a recursive function
  each branch of the `if` it returns gives back its own value (`fib(38)` took 0.47 s, now 0.31 s).
- Release builds drop the bounds checks of more loops (the indexes tested once in front of the
  loop, then a copy without the checks runs; where any could fail, the loop with them does):
  loops counting down (`loop c in cap, cap - 1..w - 1`: a step written as the start plus or
  minus a number is now known), indexes like `i - 1`, `i + w`, an outer loop's `i - 1` and
  `(i - 1) * w + j` (w and i what the loop does not change), and loops in top-level code, whose
  variables are globals: a loop that calls nothing and changes no global reads them, and their
  lengths, once in front of it. 0/1 knapsack (2·10^8 steps) took 0.66 s, now 0.35 s (g++ -O2:
  0.25 s); edit distance on two 5000-letter strings 0.26 s, now 0.09 s (g++: 0.06 s).

## 0.24.1

- WebRTC channels that may lose messages (`reliable = false`, as netplay uses) drop a message
  when the other side has not acknowledged a window's worth yet, where they kept it in a queue
  with no limit: while one machine was slow (a stall, a busy network), every packet after waited
  behind the queue, so both games stalled, and the queue grew for as long as it lasted.
  `net.dropped(peer)` counts them.
- Aces writes a line a second of online play to `online-log.txt` in its save folder (frames and
  the slowest, ticks, frames waiting for the others, rollbacks, each player's ping, direct or
  relayed, what waits to go to them, memory in use), to find out what a stutter was.
- `netplay`'s `s.stats_line()` (how play has gone since the last call, for such a log),
  `net.route(peer)` ("direct", "relay" through TURN, "websocket"), `net.backlog(peer)`, and
  `memory_in_use()` (the program's resident memory, Linux and Windows).
- A function made inside another can call itself by the name it is given (`dfs = (u: int): ...
  dfs(v)`, a DFS over the arrays it captures; `fib` with a memo map): it said "unknown function
  'dfs'". It calls itself directly, so no closure keeps itself alive.
- A character literal where a generic parameter is a u8 already: `xs.index_of('#')` on bytes,
  `grid[k] = '#'` for a `{int: u8}`, `s.add('x')` on a `Set[u8]` (it said "expects u8, found str").
- `x!` on none says what gave the none: "read_file(...) gave none: the file could not be read",
  "x is none" (it always spoke of to_int).
- `update = (tree: mut int[], i: int, v: int)` in a program with no draw is a function of its
  own (it was taken for the game's update, which takes the seconds).
- Messages: `x = none` for an `x: int` says to declare it `int?`; `s[i] = 98` on a string points
  to `bytes(s)` and `str_from_bytes`; `map(int, words)` says the array comes first; slices out of
  bounds show what was written (`0..10`, not `[0..9]`); `xs[..end)` no longer warns.
- From a competitive programmer's pass (C++ and Python contests, Advent of Code):
  - Number theory, exact for every int (lib/std/integer.jo): `gcd(a, b)`, `lcm(a, b)`,
    `isqrt(n)` (exact past 2^52, where `int(sqrt(f64(n)))` is not), `mul_mod(a, b, m)` (with the
    128-bit product: for m up to 2^63, where `a * b % m` overflows past about 3e9),
    `pow_mod(b, e, m)` (a negative e is a power of the inverse) and `inv_mod(a, m)` (an `int?`:
    none when there is no inverse); `u64` versions of gcd, lcm, mul_mod and pow_mod (moduli up to
    2^64: Miller-Rabin for every 64-bit number). `to_u64(s)` and `to_u64(s, base)` parse up to
    2^64 - 1.
  - Searching sorted arrays and orderings (lib/std/algo.jo): `lower_bound(xs, x)` and
    `upper_bound(xs, x)` (also as Python's `bisect_left` and `bisect_right`), `partition_point(xs,
    f)`, `next_permutation(xs)` and `prev_permutation(xs)` (C++'s, in place), `permutations(xs)`,
    `permutations(xs, k)` and `combinations(xs, k)` (in Python's order, all at once), and
    `xs.reverse(start, end)` for a part of an array.
  - `xs.join(" ")` for an array of any type: each element as print shows it (`[1 2 3].join(" ")`
    was an error: join took only text).
  - `eprint` takes what print takes: `eprint(5)`, `eprint("line", i, xs)` (it took one str).
  - `Heap[T]` takes int priorities as well as f64s, and keeps their order exactly: past 2^53, where
    neighboring ints are the same f64, they came out in the wrong order without a word.
    `pop_with_int_priority` and `peek_int_priority` give one back exactly.
  - `heapify(xs)`: an array made a heap in place, for `heap_pop`.
  - docs/CONTESTS.md: reading the input, the integer facts, the containers (as C++ and Python
    have them), recursion depth and an Advent of Code day with its example as a test. START.md's
    "Coming from Python" has sets (it said "a map to bool"), deques, heaps, bisect, gcd and
    pow(b, e, m); LANGUAGE.md and the library's math section say that there are no exact
    integers past 64 bits (Big is a float with a large exponent).

## 0.24.0

- Python's spellings for sorting by a key: `sorted(words, key = len)`, `xs.sort(key = (p):
  p.age, descending = true)`, `max(xs, key = len)` and `min` (as `sorted_by`, `sort_by`,
  `max_by`, `min_by`). `len`, `sqrt` and the compiler's other functions can be given as values
  beside the library's own of that name (`sorted_by(xs, len)` said "no version of 'len' matches
  (str) -> ?T17").
- `to_int(s)?` in a `-> int | E` (or `void | E`) function suggests `?? return E(...)` where it
  suggested `-> (int | E)?`; an empty `{}` or `set()` says how to write an empty set.
- `embed("sounds\\hit.wav")` and `embed_dir` with `\` build on Linux and macOS too (a path
  written on Windows said the file could not be read); on Windows `glob("data\\*.txt")` takes
  `\` as `/`.
- `-> void | E`: a function that gives back nothing but can fail. A bare `return` and reaching
  the end give the void, `?` on its call passes E on (with `-> E?` both members were passed on,
  so `?` could not be used), and the void prints as `void`. `-> void | E` said "expected ':'".
- `x ?? return v`, `x ?? continue` and `x ?? break`: the value, or leave there (as Kotlin's
  `?: return`): `n = to_int(s) ?? return ParseError("...")`.
- `xs.max(default = 0)` and `xs.min(default = ...)` for an array that may be empty (max of an
  empty one stops the program); `xs.max() ?? 0` says so.
- `sloppy tool.jo -- add x` gives the program `add x`: the `--` was passed on as its first
  argument (also for `sloppy watch`).
- A lambda inside a function may leave a parameter's type out where its body says it: `inc =
  (x): x + 1` (x an int), `h = (y): g(y) * 2` (y what g takes), and a lambda returned from a
  generic function (`compose = (f, g): (x): f(g(x))`). It said "cannot infer the type of
  parameter 'x'"; it still does where the body leaves it open (`(x): x * x`), naming the use.
- A tuple literal converts each element where a tuple type is expected (a tuple variable says to
  write it out, `(q.0, q.1)`): `heap_push(q, (d, p.x,
  p.y))` for a `(int, int, int)[]` with p an ivec2 (i32 components), and `g((1, "x"))` for
  `p: (int?, str?)`, said "expects (int, int, int), found (int, i32, i32)".
- `<` on vectors (a heap or a sort of `(dist, ivec2)` pairs) says they have no order and what to
  compare instead.
- From a Windows newcomer's pass:
  - A source file saved with a UTF-8 byte order mark (Notepad's "UTF-8 with BOM") compiles (it
    said "unknown function 'print'"), and `read_file` leaves the mark out, so `from_json`,
    `from_text` and `lines()` read such files (a settings file fell back to its defaults);
    `read_bytes` and `embed` keep every byte. A UTF-16 file (Windows PowerShell's `>`) says it
    is UTF-16 and how to save it as UTF-8, where it said it held binary data.
  - `"C:\Users\..."` says a Windows path goes in a raw string, `r"C:\Users\..."`, or with `/`
    (it said "unknown escape \U"); `"C:\temp\notes.txt"`, whose `\t` and `\n` are escapes,
    warns.
  - `sloppy hi.jo` with Notepad's `hi.jo.txt` there says so; a missing program says which
    folder it looked in; `sloppy hello` with a hello.jo asks "did you mean 'sloppy hello.jo'?".
  - `from_csv` gives a TextError where it gave rows of defaults: for a header naming none of
    the struct's fields (one column with `;` in it asks "is the separator ';'?", as European
    Excel saves), and for UTF-16 text.
  - `embed` of a missing file says why and the folder it looked from; one whose name differs
    in capitals (`Hit.wav` for `hit.wav`) warns where it builds (Windows, macOS), as it does
    not on Linux.
  - `text ?? ""` after `if text == none: return` says text is a str there (it said "needs an
    optional on the left").
  - C# habits: `Console.WriteLine`, `Path.Combine`, `File`, `Environment`, `Convert`,
    `int.Parse`/`float.Parse`, `1.5f` and `10L` say what Sloppy writes.
  - START.md says how to save and run a first program on Windows (Notepad's .txt, "Open in
    Terminal", the VS Code extension); LANGUAGE.md's "looks familiar" list has `s[i]` (a byte),
    `split("\n")` and `\r`, and `"C:\temp"`.
- Windows: `sloppy game.jo` shows what a game prints, and why it panicked, in the console it was
  started from. A game has no console of its own, and it was started without this one's input,
  output and errors, so all of it was lost (`sloppy watch game.jo` the same).
- Windows: a built game that stops with an error when nothing shows its errors (double-clicked)
  shows the error in a message box and writes it to `crash.txt` in its save folder
  (`%APPDATA%\<name>`), with what it wrote to standard error before. It closed with no word.
- Windows: ctrl-c under `sloppy tool.jo` is the program's: it runs its `on_quit`, and sloppy waits
  for it and ends with its exit code. sloppy ended at once, and the program with it, without its
  `on_quit`.
- Windows: `sloppy game.jo` builds into one file per program in the run cache and puts it in
  place of the last one, where it wrote a new `.new.exe` each time and never removed it.
- Windows: `sloppy build game.jo -o game.zip` writes game.exe in a zip, where it wrote a web page
  without a word (`--target wasm` still makes the web page's zip); `--target windows -o win.zip`
  wrote `win.zip.exe`. A Linux or macOS program with `-o x.zip` is an error that says to write it
  as it is. At a terminal, `sloppy build` says that the `.pdb` beside a Windows program is only
  for debuggers.
- `sloppy build` while the program it writes is still running says "game.exe is in use: is the
  program still running?", where it said "cannot write game.exe (a directory there, or no
  permission?)". Other errors in writing it say what they were.
- Windows: `file_error()` gives errors in words where it said "Windows error 123": a name Windows
  does not allow (with what it does not allow), no such drive, a drive not ready, and the system's
  own words for others.
- The program's name in the build block (its save folder's name) cannot have `* ? " < > |`, end
  with a dot or a space, or be CON, PRN, AUX, NUL, COM1 to COM9 or LPT1 to LPT9, on any system, as
  Windows allows none of them: such a name compiled, and the game could not save on Windows.
- The names `save_data`, `load_data` and `delete_data` take are refused, on every system, where
  Windows does not allow them as file names (`"high*score"`, `"con"`, `"best."`), with
  `file_error()` saying why: they worked on Linux and failed on Windows with "Windows error 123".
- Windows: `input()` and `read_line()` at the console give typed letters outside ASCII as UTF-8
  (`Zoë` is 4 bytes): they came in the console's old code page, one byte that was not text. A
  program that printed set the console to UTF-8 and left it so after it ended; it is put back.
- Windows: `glob("*.TXT")` finds `notes.txt`, as Windows' file names are the same in either case
  (elsewhere letters match only in the same case).
- Windows: `join_path` joins with `\` a path written with `\` or a drive (`C:\Users\me\Documents`
  and `report.txt` give `C:\Users\me\Documents\report.txt`, not `...\Documents/report.txt`).
- `home_dir()` and `documents_dir()`: the user's home directory and Documents folder (on Windows
  the folder Windows says, which OneDrive may hold; on Linux XDG_DOCUMENTS_DIR, else ~/Documents;
  "" in a web page).
- Windows: `parse_args` takes `/?` for help, as `--help` and `-h`.
- `sloppy new "my tool"` writes the commands it suggests with the path in quotes
  (`sloppy "my tool/my tool.jo"`), which did not run as shown; its .gitignore has the `.pdb`.
- Set literals: `{1, 2, 3}` is a `Set[int]` (it said "expected ':'"), `{loop w in ws: w}` makes
  one by a loop, and `{}` where a Set is expected is an empty one (`seen: Set[int] = {}`).
- No warning for a number with a format in a string, `"{42:05}"` (it took it for a regular
  expression's `{4}`).
- `m.items()` gives a map's (key, value) pairs as an array, in the order added (it said "no
  'items' for {str: int}"), for sorting them: `m.items().sorted_by((p): -p.1)`.
- Messages for other languages' habits: `(x) -> x * 2` and `x -> x * 2` (Java, Kotlin) say "a
  function value is written `(x): x * 2`, its body after a colon", with the code written, where
  they said "expected type name" or "expected ')'"; `f(x: 1)` (Swift, C#) says "a named argument
  is written `x = 1`"; `w = w.lower()` on a loop variable says `let w = ...` makes a new one;
  `write_file(p, s)!` says the bool it gives is for `assert(...)` or `if not ...:`.
- C functions take and give structs and vectors by value: `extern draw_circle_v = (center:
  vec2, radius: f32, color: Color)`, `extern get_mouse_position = () -> vec2`, `extern
  load_texture = (path: str) -> Texture2D`, where an extern said "C functions can only take
  scalar or pointer arguments" (and a `cfn` taking a struct passed its address, and one giving
  one back stopped the compiler). Each system's convention is followed: Linux x86-64's (up to 16
  bytes in integer and float registers by the kinds of its 8-byte halves, larger ones copied
  onto the stack, or given back through memory the caller gives), Windows x64's (1, 2, 4 or 8
  bytes as an integer, others as a pointer to a copy) and arm64's on Linux and macOS (1 to 4
  floats of one type in float registers, others up to 16 bytes in integer registers, larger ones
  as a pointer to a copy, given back through x8), also when the registers run out before a
  struct. Tested against C built by cc, clang and mingw on x86-64, arm64 and Windows
  (tests/t/c_structs.c: runtests builds a test's .c into a library next to it). A struct passed
  by value holds numbers, bools, pointers, vectors, fixed-size arrays and structs of them; one
  with a `str`, an optional or another type C has none like is an error where the extern is
  declared, as is a struct by value in a `@cabi` function (`p: *V2` takes it from C) or a web
  build's extern.
- Integer arithmetic that says when it overflows (lib/std/checked.jo): `checked_add`,
  `checked_sub` and `checked_mul` give an optional, `none` when the result does not fit the type;
  `saturating_add`, `_sub` and `_mul` give the type's largest or smallest value; `wrapping_add`,
  `_sub` and `_mul` wrap, as the operators do (in debug and release builds alike), saying it is
  meant. They are there for int, i32, i16, i8, u64, u32, u16 and u8. `checked_cast[u8](x)` is x
  as a `u8` when it is one of its values and `none` otherwise (where `u8(x)` keeps the low bits),
  `saturating_cast[u8](x)` 0 or 255 past the ends, for any integer type. Until now a program had
  to write the tests for overflow itself. `checked_mul` on int and u64 is the high half of the
  128-bit product (one instruction on x86-64 and arm64; a few on the web).
- A fixed-size array slices as a `T[]` does: with `a: int[4]`, `a[1..3]`, `a[[1..3]]`, `a[1..]`
  and `a[..2]` are new `int[]`s holding those elements, where they said "cannot slice int[4]". A
  slice with a constant end past the last index is an error when compiling. A fixed-size array
  is also taken by a function's `mut T[]` parameter: `sort(mut a)`, `a.reverse()`,
  `shuffle(mut a)` and `a.sort_by(...)` change it in place, where they said "argument 1 must
  have type int[] (mut parameters need an exact match)". It goes in as a `T[]` whose elements go
  back when the call returns; a call that changes its length panics, saying so.
- A `T[]` passes where a `T?[]` is expected (an argument, an assignment, a return), as a copy
  with its elements as optionals: `count([1 2 3])` for `count = (xs: int?[]) -> int` said
  "expects int?[], found int[]".
- `==` on a struct, tuple, array, fixed-size array, optional or enum uses the `==` of a member
  that has one of its own: a map's (the same entries, in any order), a set's, a deque's, a Big's
  and the program's own `(==) = (p: V, q: V) -> bool: ...`, where it compared those members field
  by field (`S(a) == S(b)` and `[a] == [b]` were false for maps `a == b` with their keys added in
  another order). The same for `contains`, `in` and map keys. Maps, sets, deques and Bigs have a
  `hash` of their own that agrees with their `==` (a map's adds up its entries' hashes, in any
  order), so they can be map keys and set values; a type of the program's with `==` but no hash,
  as a key or inside one, says "V has == of its own but no hash, which a map's key needs: define
  `hash = (v: V) -> u64: ...`, giving values that are == the same hash", where its fields were
  hashed and keys that are == could be two entries.
- `b += x` (and `-=`, `*=`, ...) on a bool says "operator + is not defined for bool and bool", as
  `b + x` does, where it compiled to a value that printed `true` and was neither `== true` nor
  `== false` (in a generic function too, `r += y` with T a bool). `&=` and `|=` stay.
- A change to a variable that holds a copy of another place, when nothing reads the variable
  after it, is warned of, where only a variable never read at all was before: the way Java and
  Python add at the end of a linked list (`cur = l.head!`, a loop to the last node, then
  `cur.next = Node(v)`) changed cur and left the list as it was, with no word. "'cur' is a copy (of
  l.head!), and this change to it is never read: it does not change l. To change l, change it
  through l (`l.head!.next = ...`), or with a function that takes it as a `mut` parameter and
  calls itself on the next one (`push_back(n: mut Node?, ...)`)". The copies are of fields,
  elements, `x!`, what `if let` and `loop let` bind (a copy of a copy says where that came from)
  and what a function gives back; a change read later, as on a loop's next round, after a `break`
  or `continue`, given back, stored or passed on, is not warned of. Passing such a copy as a `mut`
  argument with nothing reading it after (`if let nx = n.next: append(nx, v)`) says to pass
  `n.next!`, and `if let mut nx = n.next` says that the binding is a copy and to change `n.next!`,
  where it said a `let` variable can change already.
- A narrowed variable given another value in a branch that does not come back (`if n.v == 0: n =
  n.nx; return true`) is still narrowed after the branch (it was the whole optional again, and
  `n.v` after it an error). A `break` or `continue` counts when the narrowing is inside that loop.
- A tuple type is a type argument in a call (`id[(int, str)]((1, "a"))`, `f[(int, str)[]](...)`),
  where it was "expected a type".
- `x ?? EvalError(...)` with a default of another type says that the default is of the value's
  own type and gives the `if let v = x: v else: EvalError(...)` that gives back one or the other.
  "May be none" errors name the expression (`n.next!.value`, `if let v = n.next: v.value`) where
  they said `x`, and a call that no function of its name takes, when the program's own function
  of the name is the one whose error is shown, says the library's of that name do not take it
  either.
- Release builds walk a tree without copying its nodes: a variable only ever given parts of a
  parameter (`cur = n`, then `loop let c = cur: cur = c.left`), and the value a match, `if let` or
  `loop let` looks at when it is such a part (`match e: .bin(op, l, r)`), is the part's address,
  with no reference counting. A binary search tree's lookup: 20 -> 4.5 ns a level (28 -> 12 on a
  100,000-node tree); an expression evaluator, a million evaluations: 0.53 -> 0.40 s.
- `use bst` from a file with a short relative path (`foo.jo`) found no module: a name not found
  compared equal to a path of just the right length.
- Patterns: a match arm can have a condition after its patterns, `.rect(w, h) if w == h:`,
  `int if v < 0:`, `_ if n > 100:`; when it fails, the arms below are tried. The condition sees
  the names the arm binds and what it narrows, and what it tests with `is` holds in the arm. An arm
  with a condition does not count for naming each variant, and the error says so ("the arm for
  .rect has a condition, so a .rect that fails it is not matched: add an arm without one, or
  `_:`"), for a `bool`'s `true:` and `false:` and for `_ if ...:` too. `if let .bin(op, l, r) = e:`
  names a variant's fields when the value is that variant (with `else:`, `else if let`, `and` for a
  condition on them, as an expression, and in `[loop ...: if let ...]`), and `loop let .cons(head,
  tail) = list:` goes round while it is; the fields may hold the enum itself (`l: Expr`). `x is
  .num` and `x is not .num` test which variant a value is, for enums with or without fields, and
  `x == .num` for a variant with fields says to write that. Nested patterns and values in a field's
  place (`.bin("+", .num(a), _)`) are errors that give the condition to write instead
  (`.bin(op, l, _) if op == "+" and l is .num:`), and `x if x < 0:` says that a name in a pattern is
  a value to compare with (`_ if n < 0:`). The editor completes and hovers variants in patterns,
  after `is` and after `if let`.

- Recursion goes about 100 times deeper: a native program's main thread runs on a stack of its
  own, 1 GB of address space taken from the system only as it is used, with 1 MB below it that is
  never mapped (on Windows, the executable asks for a 1 GB stack that grows, and a frame bigger
  than a page touches its pages in order). `push_back` by recursion on a list of 100,000, a
  recursive quicksort of 150,000 sorted numbers, a depth-first search down a path of 200,000,
  and printing, `==` and hashing of lists a million long, which all stopped at about 87,000
  calls, run; a small function recursing goes 67 million calls deep (11 million for a list's
  `mut` walk). A hello world starts as before (2 MB resident, the same; the stack's few system
  calls add some microseconds). A stack overflow says how deep it got and what to do instead,
  `panic: stack overflow, 11,173,887 calls deep (a function that calls itself without end?
  Recursion this deep wants a loop instead, with an array as its stack if it needs one)`, and
  backtraces fold a few calls repeating (functions calling each other) into one line with a
  count, and keep the outermost calls of a stack too deep to list, so an overflow inside the
  library (printing a list) still says where the program's own code called it. The compiler's
  helpers show as what they do: `comparing two Node values`, not `h_eq_42`. In a web page,
  whose stack is the browser's (some 10,000 calls), running out is told the same way instead of
  as a JavaScript RangeError.
- `xs.swap(i, j)` checks its indexes and makes a shared array its own once, then moves the two
  elements as they are, and is inlined in release builds: 50 million swaps take 0.37 billion
  cycles, not 0.81 (by hand: 0.27). What makes a `panic`'s message is a rarely taken path, so a
  function that checks something before it works is inlined too.
- `assert(a == b)` (and `!=`, `<`, `<=`, `>`, `>=`) without a message says what the sides were:
  `assertion failed: xs == ys (xs is [1, 2], ys is [1, 3])`, text in quotes; each side is worked
  out once, as before, and a literal side is not repeated.
- `unwrap(r)` and `expect(r, "what it is")` (also `r.unwrap()`): the value of an optional, or of a
  result that can be an error (`int | ParseError`); none or an error stops the program, saying
  which, the error's fields and where (`config.jo:3: the settings file: ReadError(...)`).
- `Set[T]`: `set(xs)`, `s.add(x)` (true when it was new), `remove`, `x in s` (and `has`), `len`,
  `loop x in s` (in the order added), `union`, `intersection`, `difference`, `is_subset`, `==` in
  any order, printed as `{1, 2, 3}`. `Deque[T]`: `push` and `pop` at the back, `push_front` and
  `pop_front` at the front, each in the same short time, `first`, `last`, `d[i]`, `loop x in d`.
  `xs.heap_push(x)` and `xs.heap_pop()` keep an array as a heap, as Python's heapq does (tuples
  `(dist, node)` compared in order); `Heap`'s `pop_with_priority()` gives the priority with the
  value (its docs said `peek` did).
- Options go before or after the file for every command: `sloppy test --release f.jo`,
  `sloppy test f.jo --release words`, `sloppy check --target windows f.jo`, `sloppy --release run
  f.jo`, `sloppy watch --release f.jo` (when running a program, what follows the file is still its
  own arguments).
- LANGUAGE.md: inserting into and deleting from a binary search tree by recursion with `mut`, why
  a cursor (`cur = cur.next!`) changes only itself, nodes linked by index for doubly linked lists
  and parent links, how deep recursion goes, `[[1..5]]` (an array holding an array) next to
  `xs[[2..5]]` (a slice keeping both ends), and that a module's `main` does not run when it is
  brought in. TEACHING.md: data structures for a course (lists, trees, graphs, sets, deques,
  heaps, Python's names for them).
- Recursive types: a struct or enum can hold itself, as an optional (`next: Node?`), in an enum's
  variant (`bin(op: str, l: Expr, r: Expr)`), through a union (`child: Branch | Leaf`) or through
  another struct that holds it (`struct A: b: B?` and `struct B: a: A?`), where it had to go in an
  array (`kids: Expr[]`, indexed `kids[0]`). Such a field keeps its value in a box of its own on
  the heap, which copies share until one of them changes it (as arrays are shared): values stay
  values, and `==`, hashing, map keys, printing, `to_text`/`from_text`, `to_json`/`from_json`,
  `mut`, `loop mut`, `if let` and `match` work on them as on any other. Reading a boxed field is one
  load; a million-node list is built in about 60 ms and freed in a loop (not a million calls deep)
  in about 40 ms (release). A type with no value that ends (`struct Bad: me: Bad`) is an error that
  says to make it optional; such structs are not plain data, so `gpu_buffer`, shaders, `@packed`
  and C (by pointer) refuse them, saying why. gdb, lldb and natvis show a boxed field as its
  value, and it has its declared type in the debug information and the editor's hover.
- `Particles.draw` draws each particle as one quad of a soft dot texture through the sprite batch
  (it built a 12-triangle gradient circle on the CPU): 32,000 particles in 9 ms rather than 155 ms
  a frame (debug build, Vulkan), 6 ms rather than 73 ms in a release build, and 3 to 4 times faster
  on the software renderer; they look the same. `draw(glow = false)` draws round dots, not
  octagons.
- No faint lines between tiles through Vulkan: with its 4x antialiasing, a pixel on a tile's edge
  was shaded at its center, outside the tile, where the texture coordinate ran into the next tile
  of the tileset. The 2D batch's texture coordinate is now interpolated at the centroid, as it was
  with OpenGL and WebGL.
- Rect helpers: `right(r)` and `bottom(r)` (its edges), `r.move(v)`, `r.grow(2)` (each side out by
  2; negative shrinks), `r.clamp(bounds)` (moved to be inside another), `union(a, b)` and
  `first_overlap(r, rects)` (the index of the first it overlaps, -1 for none).
- `full_resolution()`: in draw, the rest of the frame is drawn at the window's own resolution, in
  the same units, over what `pixel_art()` (or `render_resolution`) drew: a HUD whose text stays
  sharp, where text 8 pixels tall at 320 x 180 is unreadable.
- `set_title(s)` changes the window's title while the game runs (the page's title on the web).
- Hints for pygame's habits: `r.colliderect(w)`, `r.collidepoint(p)`, `r.centerx`, `r.left`,
  `r.inflate(4, 4)` and the rest of Rect's names say what Sloppy calls them; setting `r.center` or
  `r.right` says to set x, y, w and h; `img.get_width()`, `set_alpha`, `subsurface`, `scale(img, ...)`,
  `flip(img, ...)` say what a Texture has; `K_LEFT` says `.left` (and `K_RETURN` `.enter`), as does
  `.return`; `random.randint` and `random.choice` get the hints `randint` and `choice` get;
  `screen.fill`, `pygame.display.flip()`, `import pygame`, `set_mode`, `Clock`, `SysFont`, `QUIT`,
  `KEYDOWN` say what to write instead; `text("hi", (10, 20))` says a position is `vec2(10, 20)`;
  `rect(x, y, w, h, c, 2)` mentions `rect_outline`. A field named like a function of another struct
  (`r.right` from `right(c: FlyCamera)`) is no longer offered for a Rect.
- A warning for drawing in a loop at the top of the file (pygame's `while running:` main loop),
  and for `rotate(v, 90)`: angles are radians.
- `enumerate(row)` with a str says how to loop over its characters, and errors show a generic
  parameter's type as written (`T[]`), not `$0[]`.
- The program's own function passed by name (`compute(move)`, `[grow]`) where the library has
  functions of that name too is the program's.
- Hints and docs write ranges the new way: `loop i in 0..n:`, `xs[a..b]`, `loop k, v in m:` for
  Python's `d.items()`; the hint for a character as text is `s[i..i + 1]`.
- docs/START.md: Coming from pygame. docs/LANGUAGE.md: Testing a game (screenshots, SLOPPY_INPUT and
  the other environment variables, and driving a headless browser), `full_resolution` in the
  pixel art section, and `remove`, `round` and angles among what looks familiar but means
  something else.

## 0.23.0

- `a..b` leaves `b` out, as Python's `range(a, b)`: `loop i in 0..n:` is n times, `0..xs.len()`
  every index, and slices go as Python's (`xs[2..5]` is `xs[2:5]`, `xs[..3]` the first three).
  Brackets still say which ends are kept: `[a..b]` both, `[a..b)`, `(a..b]`, `(a..b)`;
  `xs[[2..5]]` keeps element 5. `xs[a..end]` warns that it stops before the last element
  (`xs[a..]` goes to the end). The docs, examples and `sloppy new`'s games use the new form
  (`[a..b)` still works).
- In an array an operator joins its two sides whatever the spaces: `[a -b]` is one element, a - b,
  as `[a - b]` is (it was two, as in MATLAB, so a space changed the meaning). A negative element
  goes in parentheses or after a comma: `[a (-b)]`, `[1 (-2) 3]`, `[a, -b]`; `[a -b]` warns, and
  `sloppy fmt` writes it `[a - b]`.
- `import http`: HTTP servers. Routes of a method and a path with `:names` (and `*rest`), each
  answered by a function from a `Request` (method, path, query, params, headers, cookies, body and
  text) to a `Response` (`text`, `html`, `json`, `binary`, `status`, `redirect`, `file`, with
  `set_cookie`); `read_json(r, into)` reads a body into a struct or gives the 400 to send. Keep-alive,
  HTTP/1.0's close, HEAD, pipelined requests, chunked bodies and `Expect: 100-continue`, size limits
  (431, 413), 404 and 405 with Allow; `files(prefix, dir)` serves a directory (types, index.html,
  directories sent to their /, `..` and dotfiles refused, ETag and Last-Modified with 304), a piece at
  a time; server-sent events and chunked streams (`events()`, `send_event`); WebSockets on the same
  port, which become net's peers (`websocket(r)`); `log_line` and `log_requests`, `http_date`,
  `reason`, `mime_type`. A handler that panics is answered 500 and the server goes on. `http.serve(port)`
  answers until ctrl-c or SIGTERM; `http.listen` and `http.answer()` answer from a loop of the
  program's own. 25,000 to 38,000 requests a second over 50 keep-alive connections (`ab`, release
  build: ab is the limit), 8,000 a second on a new connection each, and one client's request on a
  new connection answered in 0.18 ms.
- `net.wait(seconds)`: a program with no window sleeps until something comes (a peer's message, a
  connection's bytes, a fetch's answer, a request for its server) instead of a fixed time. It waits
  with poll (WSAPoll on Windows).
- `net.fetch_start(url, ...)` and `net.fetch_result(f)`: a fetch that goes on while the program
  does (a game's frames, a server's other requests); several at once. In a web page it is the
  browser's fetch, so web builds can fetch too. `net.fetch` waits on it, and names are looked up
  without waiting on Linux.
- `net.tcp_write(c, data)` sends without waiting: what the other side has not taken goes later, as
  it takes it (`tcp_unsent(c)` says how much waits); `tcp_send` waits on poll rather than sleeping
  a millisecond at a time, and gives up after `wait` seconds in which nothing went. `tcp_receive`
  reads into one buffer kept for all (it made and zeroed 64 KB each call). `tcp_listen` and
  `net.listen` take the address to listen on (`host = "127.0.0.1"`: this machine only) and a
  backlog of 511 (it was 64); `tcp_address(c)` says where an accepted connection came from.
- `net.listen`'s WebSockets: a close from the other side is answered with its code (browsers saw
  1006, an error), a message over `largest` closes with 1009, `net.handshake(peer)` gives how a peer
  asked to connect (path, query, headers, cookies, origin, address), `net.unsent(peer)` how much waits
  to go out to it, and a peer with 8 MB waiting (a reader that stopped) is let go rather than kept
  growing; sending to a slow peer no longer copies what waits each time some of it goes.
- `HttpReply.all_headers` and `net.header_values(r, name)`: every header as it came (each
  Set-Cookie); `headers` joins a repeated one's values with ", " (it kept the last).
- `on_quit` in programs without a window: it runs as the program ends (its last line, `exit()`) or
  is stopped by ctrl-c, SIGTERM or its console closing; `stopping()` tells a loop that runs until
  then that it has been asked to stop. In a game, ctrl-c in the terminal closes it as its window's
  close button does, when it has an on_quit.
- `from_json`'s errors speak JSON: "expected , or } to end the object", "expected an object for
  Todo, found a list", "the text ends before title's value", "id: too large for an int",
  "title: expected a string, found a number", with the line and column; and it no longer takes what
  is not JSON (a missing or extra comma, a name without quotes).
- A slice past the end of the text to its end, `s[1..]` of "", says `string slice [1..] out of
  bounds: it starts after the end (length 0)` (it said `[1..-1]`).
- `parse_query(q)` and `parse_cookies(header)`: a query string's and a Cookie header's names and
  values.
- `?` passes a failure on: `n = parse(s)?` returns a none, or an error, from the function, and
  gives the value otherwise (`sum += parse_num(l)?` for `r = parse_num(l)`, `if r is ParseError:
  return r`, `sum += r`). An error is a type declared `error struct ParseError:` (or `error enum`),
  which adds nothing else; the library's JsonError, TextError and ModelError are. It is an
  expression, evaluated left to right wherever one goes: arguments, `loop` conditions (checked
  each time), `"{f()?}"`, `load()?.items[0]`, `total += n()?`, match arms; deferred code runs as
  for any return. The compiler says when the function's result type cannot hold what `?` returns
  (`make its result int | ParseError`), when a value has nothing to pass on (an `int`, or a union
  whose structs are not declared `error`) or everything would be, at the top level and in
  deferred code, and that `a?.b` is not optional chaining. Hover on a `?` shows the value's type
  and what it returns.
- A call whose result can be an error, written as a statement, warns that it is ignored
  (`save(path)` with `-> bool | SaveError`); `_ = save(path)` drops it on purpose.
- A return from inside an expression (`f(name(), if c: 1 else: return 0)`) releases what the
  statement held for the call, and a struct, array, tuple, map or text half built around it
  (they leaked).
- Bit helpers count and turn a number's own bits: `rotate_left(x: u32, 1)` stays a u32 (it
  turned 64 bits, giving numbers a u32 cannot hold), `leading_zeros(u8(0x80))` is 0 (it was 56),
  `popcount(i32(-1))` 32; for u8 to u64 and i8 to i32. `get_le`/`get_be` take any size from 1 to
  8 bytes (a 24-bit field). `to_int(s, base)` for bases 2 to 36; `to_int` reads 0b and 0o too.
- `set_env`, `unset_env` and `env_all()`: seen by `env` and by the programs started after.
- `get_le` of 1, 2, 4 or 8 bytes is one load (it read byte by byte): a hash over a file's words
  about 4 times as fast.
- The thread pool makes a wake call only for threads that are asleep.
- An interpolated string no longer keeps the room its builder grew ahead: `"item number {i}"`
  takes 64 bytes, not 128 (2 million of them: 142 MB, not 268).
- `fill(u8(0), n)` and other zeroed arrays leave fresh memory untouched until used, as C's
  calloc does: half a gigabyte of zeros costs nothing until written (it wrote every page).
- LANGUAGE.md's Calling C: a table of C's types (Windows' 32-bit `long`), and what crosses and
  for how long (`str` read-only to C, `data(xs)` until it grows, variadic arguments, print's buffer).
- Text is not a number: a one-character string in double quotes is a character's code only where
  a byte (`u8`) is expected (`s[i] == "a"`, `bytes.push("\n")`); single quotes, `'a'`, still are
  wherever an integer goes. `add(1, "2")` printed 51 and `x: int = "5"` made 53; now they are
  errors saying `to_int("2")` reads the number and `'2'` is the code (`n == "5"` too).
  `c in ['+', '-']` with `c: u8` works (the array's elements are bytes).
- Comparing structs (`==`, map keys, `contains`) that hold a function is an error naming the
  field (`circle(1) == circle(2)` was true: function fields were left out); arrays and optionals
  of functions too.
- An element passed as `mut` to a call that runs a function value changing its array
  (`hit(es[0], cb)`, cb removing es[0]) stops the program, saying the array changed size during
  `hit(es[0], ...)`, rather than putting the element back over another one; elements added at
  the end still work.
- A match on a function's last line gives each arm the function's result type: a `match` or `if`
  among the arms may give another member of a result union (`-> f64 | E` with `_: E("bad")`
  in an inner match was "expected f64, found E").
- Generic functions over unions infer two type parameters (`unwrap_or[T, X] = (r: T | X, d: T)`:
  `d` decides T, X is the rest), and explicit ones match (`unwrap_or[int, E](...)` said "expects
  int | E, found int | E"); when nothing decides which is which, the message says to give them.
- `T??` is `T?` (T? is T | none): `m.get(k)` on a `{str: int?}` works (it failed inside the
  library), `gen[int?](none)` parses, and `int??` can be written.
- An optional prints as the value it holds, as a union does: `x: str? = "a"` prints `a`, not
  `"a"` (in an array or map, text is still quoted).
- `x is E` on an `x: (A | E)?` narrows x to `A?` when it fails (`if p is E: return`, then
  `if p == none: return`, left p an `E | A`).
- A narrowed variable given another type in a loop that reads it as the narrowed one is an error
  (the next round read a B as an A, and panicked with "a closure changed it"); the run-time check
  that remains says which variable, where it was tested and that a function called since changed
  it (an `int?` one said "`!` found no value here ... as to_int of text ...").
- `match b:` with `true:` and `false:` arms is exhaustive; a union match missing a member names
  it as a type (`C`, not `.C`).
- `Tree.node("a", [])` on a generic enum infers `Tree[str]` from the arguments (and `Tree.leaf`
  from where it goes); `one(sqrt)` gives sqrt where a `(f64) -> f64` is wanted; changing a const
  (`XS.push(4)`, `bump(C)`) names it and says it would be a variable without `const`.
- "struct contains itself" names the field and suggests an array (`next: Node[]`) or indexes; an
  enum's says the same.
- LANGUAGE.md: characters and text, recursive data, `u8(x)` wrapping, `defer` and panics, which
  matches need `_:`, data enums' patterns and their limits, narrowing in loops, `T??`; its example
  of two elements passed as `mut` was `swap(xs[i], xs[j])`, which is `swap(xs, i, j)`.
  `to_int(" 42")` leaving out spaces around the number is stated.
- `^` is a power, and a warning says so where it looks like C's xor: whole numbers where one is
  written in hex or binary, is unsigned or sized (`a ^ b` with `a, b: u32` was 125), or sits next
  to `&`, `|`, `<<`, `>>` or `xor` (`h ^ (h >> 16)`). `x ^ 2` with an int x is still maths. The
  error for `c: u32 = a ^ 3` says it too.
- Calling C: an `extern` giving back a `str` is an error (it died at run time: C gives a pointer,
  `*u8`, read with `str_from_c`); so are `@cabi` functions taking or giving a `str` or an array
  (they crashed when C called them), and a struct with `str`, array or map fields given to C by
  pointer (`extern f = (e: *Entry)`: C would read Sloppy's text as its `char *`).
- C's variadic arguments get C's promotions: an `f32` goes as a double (`printf("%.2f",
  f32(2.5))` printed 0.00), and on x86-64 al says how many vector registers hold arguments (a
  double given to printf was read only by luck).
- `@packed` above a struct lays its fields out with no padding, as C's `__attribute__((packed))`
  (`epoll_event` is 12 bytes, not 16); it holds plain data. An attribute a struct does not take
  (`@whatever`) is an error listing the one it does; one above a variable or a `when` is an error
  too (it was dropped).
- A typed constant keeps its type where it is used: `const SIG: u8[] = [0x89, 0x50]` compares
  with a `u8[]` (it said "expected u8[], found int[]").
- A warning for returning the address of a function's own variable (`&x` as its last line or in
  `return`): x is gone when the function returns.
- `m.f[T](args)`: a module's generic function with its type arguments written at the call
  (`g.parse[Point](text)` said "cannot use overloaded or generic function as a value").
- `from_json` reads an enum's variants with fields as `to_json` writes them (`{"rect": [2, 3]}`),
  also as a member of a union with no `str` or map member.
- A number written as the argument for an optional union parameter (`(int | E)?`) goes to the
  member it fits, as it does in `x: (int | E)? = 5`.
- `break` and `continue` from inside an expression (an if-expression's or a match arm's block)
  drop what the statement holds so far and the values being built, as `return` does; an array
  literal of text or other references being built when one of these (or `?`) leaves is dropped
  without touching its elements not stored yet (it could crash).
- Messages say "an int", "an f32", "an (int | str)?" and "a Foe" (some said "a int", one "an Foe").
- `and` and `or` as values (`is_id = (c: u8) -> bool: c >= 'a' and c <= 'z' or c == '_'`) are
  made as branches, each comparison a jump, not 0/1 values tested again; a tokenizer's scan over
  14 MB went from 92 to about 70 ms (release).


## 0.22.0

- Floats print 5 times as fast where they need 16 or 17 digits (0.1 + 0.2): those digits are
  worked out exactly in 128-bit whole numbers instead of the arbitrary-precision way, which stays
  for the rest (very large and small numbers, f32s).
- The language server gives up a check that is no longer wanted while it runs: the editor
  cancelled the request, or the document changed (it went on to the end, up to seconds on a big
  program, before reading either).
- Messages: `while` says there is none and how a loop repeats; `v.pos` on a vector names the
  field (it named its first letter) and what a vector has; an enum with no variant like the one
  written lists its variants (`screen_fit(.fit)`: .expand, .letterbox, ...). START's Python and
  JavaScript tables have `range(n)` and `while`.
- JSON's whole numbers are exact: `parse_json` reads one as `Json.integer(i)` while it fits in an
  int (as Python's json does), `as_int` gives it as written (1234567890123456789 had become
  ...568), and `to_json` writes an int field as itself rather than 1.2345678901234568e+18.
- `print(j)` and `"{j}"` show a Json as JSON text (it was `object(["a"], [number(1.0)])`).
- `parse_json` is 5 times as fast (as fast as Python's json.loads on a 4.6 MB file): text with no
  escapes is sliced at once, numbers read where they are, words not tried at each value.
  `to_json` of a Json is twice as fast, and of any other value writes JSON straight from the
  value's text (no Json made in between): 0.94 s became 0.3 s on that file's structs.
- `parse_json` of a web page (an error page where JSON was expected) says it is HTML, not
  `1:1 a value was expected`.
- `url_encode`, `url_decode`, `url_query({"q": "x y", "page": "2"})` (Python's quote, unquote and
  urlencode), `html_unescape` (named entities of Latin-1 and punctuation, and numbers) and
  `html_escape`.
- A precision cuts text to that many characters, as Python's does: `"{name:<12.12}"` is a column
  12 wide (it was not cut). `first(s, n)` and `last(s, n)` on text count characters (a slice
  counts bytes, and can cut an é in two).
- `parse_args`'s `--help` shows each option's comment, the one beside its field or on the lines
  just above it; a field starting with h is -H (-h is help: it had no short form).
- Messages for JSON read as Python reads its dicts: `data["name"]` says to check
  `if data is JsonError:` first, then `data.get("name").as_str()`; `loop x in j` points to
  `j.as_list()` and `j.keys()`, `len(j)` to `j.as_list().len()`, and `j.get("a", 0)` to
  `j.get("a").as_int() ?? 0`.
- When no version of a function takes an argument and they all failed at it, the message says
  what that argument can be (`len(p)`: an array or a str, Map[K, V], Heap[T]...), not one
  version's parameter (`argument 'b' expects GpuBuffer[$0]`).
- `fetch(url)` without `import net` says it is `net.fetch`, after `import net` (any function of a
  library module the program does not import); `import requests` (urllib, http, httpx) says how
  net.fetch does it; `r.ok`, `r.status_code`, `r.json()` on an HttpReply say what it has.
- `parallel_map(urls, (u): net.fetch(u))` is said at the call, of net.fetch, which cannot run on
  many threads at once, rather than at a variable inside lib/net.jo.
- JSON in a string (`"{\"a\": 1}"`) is pointed to `{{` and raw strings (`r'{"a": 1}'`).
- `from_text` and `from_json` read back the `\x01` to_text writes for a control character.
- docs/START.md: "Fetching from the web" (net.fetch and from_json), and requests, urllib and
  html in Coming from Python.

- Phones (from a portrait game's test on emulated phones): buttons (`ui_button`, `ui_switch`,
  `ui_choice`, `hud_button`, `hud_checkbox`, a text field's focus) act as the press lets go, on
  the item it went down on, the mouse's too, as other toolkits' do; a finger that slides away is
  no tap. `hud_scroll` lists scroll by dragging anywhere in them (a finger or the mouse) and glide
  on when let go moving; a drag that starts on a row's Buy button scrolls and buys nothing. In a
  page the tap's frame runs at once as the finger lifts, so what a button does that browsers allow
  only then (the keyboard, fullscreen, the clipboard, sharing) still works. Keys and gamepads
  are as they were.
- Menus and `hud_` boxes take the pointer through the 2D transform they are drawn under: a
  phone's column laid out at 360 x 640 and fitted with `camera2d_fit` is tapped where it shows
  (they took the untransformed pointer). `hud_hovered` knows them where they show.
- A page turned from sideways to upright stayed zoomed out (its canvas was sized from the visual
  viewport, which the zoom made wider): the canvas is the page's layout size, and the page can
  not zoom (`minimum-scale=1, maximum-scale=1`). The page around the game is the color it clears
  the screen with.
- `css_pixel()`: a point (a CSS pixel) in 2D units, for things sized for a finger on any screen;
  `pixel_ratio()`: the window's pixels per point (the page's, Wayland's, a Retina Mac's,
  Windows' display scale). `design_size(w, h)` changes the 2D units while the game runs (a layout
  for each way a phone is held), and `window(...)` called again does (its new size was ignored).
- `safe_rect()`: the part of `visible_rect()` clear of a phone's notch, rounded corners and home
  bar (the page is `viewport-fit=cover` and reads CSS's safe-area insets).
- `touch_device()`: a touch screen, known before the first touch; on one, menus show no keyboard
  focus marks from the start, and draw their items as boxes no wider than the screen
  (`ui_style.margin` from its edges, `ui_style.box_color`).
- `upright_hint`: a game made taller than wide, on a phone held sideways, asks for it upright
  (`sideways_hint` asked only the other way).
- The phone's keyboard: the page moves up over it as far as the text field needs, the game
  keeping its size (it shrank the game to the part above it); put away by the player, the field
  lets go of it (it stayed focused, `ui_typing()` true); `ui_text_field` has the Paste button
  `hud_text_field` had, and starts typing on a tap, not as a finger slides over it.
- `swipe()`: the way a drag just went (left, right, up or down); `long_press()`: a finger held
  still (its button then takes no tap).
- A `ui_button` (or any menu item, or `ui_text`) with no `ui_begin` before it stops the game with
  what it needs; it was drawn half off the screen. `clip(r)` takes a Rect.
- `SLOPPY_TOUCH=1` and `SLOPPY_PIXEL_RATIO=3` try a game as on a phone's screen natively;
  START.md has a Phones section (a design size, points, the other way up, the notch, the
  keyboard, trying it). API.md's `hud_slider` had `hud_checkbox`'s description.
- `rk4(state, t, dt, rate)`: a simulation's step by the Runge-Kutta method, for a number, a
  vector, an f64[] or a struct with + and * of its own (TEACHING.md: a pendulum).
- `net.fetch` takes `method` ("POST", "PUT", "DELETE", "HEAD"...), `headers` (sent besides the
  usual ones: "Authorization"...), a `body` (its Content-Type, unless given, JSON when it starts
  with { or [), `save_to` (a successful answer goes to that file as it comes, not into memory)
  and `progress(got, all)`; redirects after a POST go on as browsers do (303, 301 and 302: a GET;
  307 and 308: the same request). The body is read as it comes (each piece was copied with all
  before it: downloads crawled, chunked ones worst): 100 MB over HTTP here in 0.12 s.
  `HttpReply.size` says how much came.
- `create_file(path)` and `f.write(bytes or text)`: a file written a piece at a time.
- AES-GCM is 2-4 times as fast (GHASH by integer multiplication, as BearSSL's ctmul64, which also
  takes as long whatever the key; AES on four words, no arrays a block): an https download takes a
  third of the time it did on the processor.
- A server that closes the connection during the handshake (as some answer a TLS version they do
  not speak) is said so; the reason was empty.
- TLS 1.2 too, for servers that do not speak 1.3 yet (httpbin.org's AWS load balancer,
  registry.npmjs.org, many companies' APIs): one hello offers both, as browsers' does, and 1.3 is
  used whenever the server has it (a server of 1.3 made to answer as 1.2 by something on the way
  is found out, RFC 8446's downgrade check). ECDHE-ECDSA and ECDHE-RSA with AES-128-GCM, keys
  agreed with X25519 or P-256, the extended master secret when the server takes it; the
  certificate checked as for 1.3, and the key exchange's signature (ECDSA, RSA PKCS#1 or PSS). No
  CBC suites, RSA key exchange, renegotiation, or versions older than 1.2: the reason says which
  the server wanted. A handshake takes about what 1.3's does (30-60 ms in a debug build).
  `crypto.tls12_prf` is TLS 1.2's PRF (WebRTC's DTLS uses it too); `SLOPPY_TLS_DEBUG=1` says
  which version a connection speaks.
- P-256 (WebRTC's keys and signatures, TLS's fallback key exchange) takes as long whatever the
  key: the field's arithmetic has no branch on its numbers, points add by a complete formula
  (Renes, Costello and Batina's), and a scalar is taken four bits at a time from a table read
  whole. Signing and checking a signature cost about what they did.
- Aces: the lobby has your name and insignia (as Settings has them); the shark's mouth is bigger
  and reaches the nose, round the triplane's cowling; Lock camera roll (Settings, off at first)
  keeps the horizon level in any view, with keys or a gamepad as with the mouse.


## 0.21.0

- TLS 1.3 in native programs (lib/tls.jo, the library's own: no OpenSSL): `net.connect("wss://...")`
  works from native builds as from web pages, `net.fetch(url)` gets what is at an http:// or
  https:// address (redirects followed; `HttpReply` with status, data, text, headers, why), and
  `net.tls_connect(host, port)` gives a stream for the `tcp_` functions (`net.tcp_why()` says why
  a connection failed). The server's certificate is checked as browsers check it: its chain to an
  authority the system trusts (Linux's and macOS's bundle of them, Windows' root store, which is
  asked for one it lacks), dates, signatures (ECDSA P-256 and P-384, RSA PKCS#1 and PSS; not
  SHA-1), constraints, and the name, with RFC 6125's wildcards. `net.trust_certificate(pem)` or
  `SLOPPY_CA_FILE` adds an authority (a test server's); there is no switch to skip the check.
  Keys are agreed with X25519 (P-256 when a server asks for it); AES-128-GCM. A handshake takes
  about 40 ms of a debug build's time. `SLOPPY_TLS_DEBUG=1` shows each handshake's steps.
- Invite's matchmaking: native builds reach the server at its wss:// address too (they connected
  to ws://...:7700 unencrypted); `invite.server(url)` takes only that address, and the server's
  port 7700 need not be open (docs/MATCHMAKING.md).
- crypto: SHA-384 and SHA-512, HKDF, X25519 keys, P-384 and RSA (PKCS#1 v1.5, PSS) signatures
  checked (against Wycheproof's vectors as well as the standards').

- Rooms, through a matchmaking server of your own: friends join with a short code ("KX7P4") or a
  link with it, and send nothing back. `tools/rendezvous.jo` is the server (it passes only the
  invite and reply codes: the games still connect straight to each other), and
  docs/MATCHMAKING.md sets it up on a small DigitalOcean droplet, with Caddy for wss:// and
  coturn for TURN (the server gives each game a TURN password good for a day). With
  `invite.server(url)`, Invite a friend opens this computer's room, whose code and link stay the
  same after a refresh or a restart (New code makes another); Join a friend takes the code; a
  friend who comes while the host's game is closed is told so and joins once it is open. Several
  friends a room (`invite.arrivals`, `room_busy`, `room_code`, `close_room`); Invite with a code
  instead stays, for when the server cannot be reached (the screen says so). Aces uses it
  (`MATCH_SERVER`); `SLOPPY_SERVER`, or a page's `?server=`, points any game at one.
- Play with anybody (`invite.anybody()`): the matchmaking server puts players who ask into a
  public room of their game that has space, or makes them the host of a new one (`public` in
  tools/rendezvous.jo's protocol: redeploy the server); one waiting for a public room whose host
  goes, or turns busy, is found another. `invite.open_room()` opens this computer's room with no
  screen, for a game's own lobby (`room_code`, `room_link`, `room_status`, `room_public`);
  `invite.start_codes()` is Invite with a code instead from a game's own button.
- A web browser with WebRTC turned off (Firefox's `media.peerconnection.enabled = false`) said
  only that no connection could be made: the invite screens now say WebRTC is off and how to turn
  it on, at once (`net.webrtc_missing()`; `net.invite` and `join_invite` fail with it).
- Aces: the menu is Make a room (the code big, and its link, in the lobby), Join a room and Play
  with anybody (a public room's fight starts by itself after 30 s, the computer filling the
  sides), or Invite a friend and Join a friend without a server. The lobby shows Red and Blue in
  two columns, each player's name and insignia and the computer's planes, the same on every
  player's screen; each player picks their own side (Switch side, Tab, a gamepad's X), practice
  too. An insignia (or name) changed in Settings during a fight now shows on everyone's screen
  (it showed from the next fight). The simulation is unchanged (the same hash).
- Aces: six more insignias, famous ones: the 94th Aero Squadron's hat in the ring
  (Rickenbacker's), a shark's mouth on the nose, Nungesser's black heart, Voss's face on the
  cowling, the Cigognes' stork (Guynemer's), the ace of spades; the crash is quieter.
- Lowline is gone (from the examples, the site's gallery and the playground); Aces takes its
  place among the render tests.
- A warning where `end` inside brackets (`xs[i..end]`, the last index) meets a variable named
  end: the brackets' meaning wins, so the variable was quietly not used.
- A struct field whose default makes another of the same struct (`rooms = [Room()]`) is an
  error that says so; the compiler went round without end and crashed (found by the fuzzer).
- `net.listen(port, largest)`: the biggest message a server takes from its peers; a connection
  that has not finished its handshake in 10 s is closed; a server reads all its connections into
  one buffer (it made a 64 KB one for each connection, each time it looked).
From a physics teacher's simulations (sliders, live charts, worksheets, links for students):
- The built-in font has Greek (θ ω π Δ λ μ), − √ ≈ ≠ ≤ ≥ ∞ ∑ ∫ ∂ ∝ ⋅ ∇ ∈, arrows, sub- and
  superscript digits (v₀, x⁴, 10⁻⁹), ′ ″ and ✓ ✗ (they drew as ?).
- Sliders: `ui_slider(label, value, step, low, high)` over any range; dragging snaps to the step;
  the slider pressed on keeps the drag until let go (a finger drifting onto the next row moved
  that one too); `hud_slider(rect, value, low, high, step, label)` anywhere on the screen.
- Menus: `ui_style = ui_light_style()` for a light background; a slider's track has an edge (it
  did not show on white); with a finger, no item looks chosen until tapped; a row with a long
  label grows no wider than the screen around the column.
- Charts: `equal_axes` (a trajectory's true shape), `legend_at` (a corner), dashed lines
  (`dash = 8.0`), `annotate(x, y, words)`, whole numbers and f32s accepted (a vec2's parts);
  points and thick lines at the plot's edge are no longer cut in half; a series given a color
  no longer shifts the others' colors.
- Messages: an array of one kind of number given for another says how to convert it
  (`[loop x in xs: f64(x)]`, or `[1.0, 2.0]`); `\"` inside `{...}` says quotes there need no
  backslash.
- The playground's *Link to play* runs a program on the whole page, without the editor (for
  students on phones); TEACHING.md has a section on simulations and where to put them.

- netplay: a second game on the same peers froze at its start when the other machine's first
  game still ran a moment (its packets said this one's inputs had long since arrived, so they
  were not sent again). Packets with inputs this session never made are another session's.

- netplay: the compiler warns where a session's tick, or a function of the program's it calls,
  takes random numbers, reads the clock or the input, or changes a global (a rollback does not
  put globals back): each is a desync found only when playing. It looked at the tick's own
  body before, for random numbers and the clock. `@deterministic` marks a function of your own
  whose function arguments are checked so.

- A phone held upright, playing a game made wider than tall: a note over it to turn the phone
  sideways (the game goes on under it; `sideways_hint(false)` for a game laid out for both ways).
- Thick `polyline`s (and `rect_rounded_outline`) are one band through their points: the bends
  had gaps, which made a rounded outline's corners a fan of spikes. Bends are mitred, a sharp
  one's point cut off at three times the thickness.
- The software renderer draws 3D faster (scene3d: about 150 ms a frame to 105-120 ms here; 26%
  fewer instructions): a 512x512 shadow map, in proportion to its half-resolution picture, four
  shadow taps where a GPU takes nine (`LitParams.shadow_taps`, `shadow_texel`), and triangle setup
  on all cores.
- Safari's engine checked: `tools/webkitcheck.py` runs Playwright's WebKit in a container. Invite
  codes work WebKit to WebKit, with Chromium both ways and with a native program (the reply
  pasted in 20 s later), and the gallery's games run as an iPhone with no errors. Real iPhones
  are not tried yet.

## 0.20.0

- Aces (examples/aces, in the gallery): biplanes in a dogfight, Red against Blue, up to six a
  side, players and the computer. Invite a friend, then more (each their own invite); the one
  who invites chooses the sides and starts, and passes on what goes between the others. Flown
  with the mouse, keys, a gamepad or two thumbs on a phone.
- netplay: `s.stand_in(p, input)` plays for a player who left, so the others play on (the game
  makes the input mean "the computer flies it"). The host takes in the inputs it passes on, so it
  has all anyone has of a player's; `s.stands_in(p)` says whether this machine does.
- `camera3d` takes an up direction (a camera that banks with a plane); 3D sound pans with it.
- Menus: a row is as wide as its label needs (a long label ran into its value), and a menu's
  values stay in one column.

## 0.19.1

- Invite codes between web pages work in Firefox: a page gave up while its friend was still
  pasting the reply in (Firefox's ICE stops for good after some seconds unanswered; Chrome's
  says failed and recovers, but the page closed it at once). A joining page whose ICE gave up
  starts again with the same certificate, ICE name and password (what its reply code holds),
  and a failure before connecting is waited out (20 s for the inviter, 10 minutes for the
  joiner). Tested Firefox and Chromium in every pairing with the reply pasted 0, 30 and 90 s
  later (tools/rtc_pages.mjs, in nettest.py).

## 0.19.0

From a 3D kart racer (a spline track, drifting, AI karts, a minimap, names over karts):
- `world_to_screen(vec3)` and `screen_ray` were off whenever the window was not the design area's
  shape (they took the design area for the whole picture, which 3D fills): names drifted off the
  karts, and picking missed.
- `"a" + panic("x")` and `"{panic("x")}"` (what never comes back, taken as a value) crashed the
  compiler; and after the error "recursive function needs an explicit return type", a second,
  wrong one (`cannot format a value of type void`) followed at its use.
- `SLOPPY_INPUT` presses a gamepad's buttons and moves its sticks and triggers (`5:pad_a+`,
  `6:lstick=1x0`, `lt=1`), for testing pad controls with no pad; what it cannot read, it says
  with every kind of item (touches were left out).
- Smooth paths (lib/game/curves.jo): `spline` and `spline_points` through points (Catmull-Rom),
  `path_length`, `point_along`, and `nearest_on_path` (how far round a track a kart is, for laps
  and positions; a point ahead to steer for).
- A chase camera: `update(cam, kart.pos, dt, heading = kart.yaw)` swings a follow camera round
  behind a vehicle, smoothly (`cam.chase`: how quickly).
- `play_at(..., looping = true)`: an engine heard where its kart is (with `move_sound`).
- `vec3 + vec2` says how a ground point goes into 3D (`vec3(p.x, 0, p.y)`).
- `custom_mesh` turns a triangle wound against its normals to face where they point (a road
  wound clockwise was invisible from above, with nothing saying why); its docs say which side
  is the front. `draw_mesh(..., double_sided = true)` draws both sides.
- Two menus drawn in one frame (one ended, another begun) took no input in the second: each
  menu keeps its own state now, and the frame's input is read once for all of them.

From a tower defense for phones (a grid, waves, towers built by tapping):
- `hud_hovered()` with a finger: the first tap on the world after one on a button was taken as
  the button's (the lifted finger leaves the pointer there), and a tap landing on a button was
  the world's that frame; it looks where the pointer is now. A button no longer stays lit after
  the finger lifts.
- A `loop mut` over a global array whose body calls a function that adds to it, removes from it
  or replaces it (itself or through what it calls) is an error naming the function; it looped
  over what was added, or wrote to an element of an emptied array. The Breakwater tutorial had
  one (a hit that ended the run emptied the bolts being looped over).
- `Pool[T]` and `Handle`: things that come and go (enemies, bullets), each found again by a
  handle that stays its own while others are removed, and says so once its thing is gone (a
  homing shot keeps its target); `pool[h].hp -= 1`, `pool.items` to loop over, `retain`.
- A struct given to a function along with a `mut` argument it is part of (`f(p, p.items[0])`), or
  part of a global the function changes, changed under the function as it wrote the other: it is
  passed as a copy then (the value it was, as everywhere else).
- `camera2d_fit(world, on)`: a world area shown as large as it fits in part of the screen (a
  board above the buttons on a phone held upright); START.md has the recipe.
- `visible_rect()` gives a `Rect` (`.w` is its width, `.h` its height), as the hud functions
  and `contains` take; it was a vec4 whose `.w` was the height.
- A struct that holds itself (`a: A`) is an error where it is declared, used or not; made with
  its defaults (`l: A`), it crashed the compiler (found by the error fuzzer).
- A struct field named by a keyword (`build: Rect`, `when: f64`) says so, as other names do.
- `SLOPPY_STATS=log` writes its summary every 2 seconds, as documented (it was every 120 frames);
  `fps()` gives the frames so far before its first half-second measure (it was 0).
- A circle is one square whose pixels are in or out by their distance from its center: its edge
  is smooth on every renderer (the software one too), and 2000 small circles draw 50 times faster
  there (18.6 ms, now 0.33). `segments = n` still draws a polygon. Lines, rings and arcs have
  smooth sides the same way (a band whose pixels are in or out by their distance from its middle). Ellipses and rings reuse
  their points (a circle of radius 1, made once for each number of segments).

- Rollback for three or four over invite codes, with no server: the others play over the host
  alone (`s.over([host, -1, -1])`), who passes on what goes between them.

## 0.18.0

- `net.invite()`, `net.invite_code(p)`, `net.join_invite(code)`, `net.accept_reply(p, reply)`:
  two games connect straight to each other with no server, the players passing two short codes
  (a chat message): web pages and native programs alike, on one network or across the internet.
  Native programs speak WebRTC now (lib/rtc.jo: ICE, DTLS 1.2, SCTP, data channels, in Sloppy),
  tested against Chromium both ways, OpenSSL, and on arm64 and Windows. Netpong's Invite a friend
  and Join a friend use them, from the website's page too.
From a persona making online two-player games with no server (tag with rollback, Connect Four
with chat):
- A rollback game that read `net.receive()` itself (to see its friend leave) took the session's
  packets over invite codes, and play stalled (Duel did): the session's packets are marked and
  stay its own; the game's own messages on the same peer (a chat, "again?") are the game's.
- A program's end (quit, its window closed, exit, a page closed) tells its peers at once; they
  waited 15 s of silence.
- A joining game waits for the inviter to paste the reply in for up to 10 minutes while that game
  answers (it gave up after 30 s); the inviter's 30 s start when the reply comes.
- What a failed connection says: a code with a character changed ("that code does not match the
  game that made it", not TLS words), a game that never answered (not "a network that allows no
  path"), an invite pasted where a reply goes, a reply pasted into Join a friend; on the Join
  screen the reason is the headline. `net.code_kind(code)`: "invite", "reply" or "".
- Codes broken across lines (a chat app wrapping them) are read whole.
- `s.over(peers)` with one peer short says how it goes (`[-1, friend]`).
- `sloppy new my_game online`: two players anywhere with no server, from the start (invite
  screens, rollback netplay, practice alone, touch).
- `chain([tween(...), tween(...)])`: tweens one after another, as one (`value()`, `done()`); and
  `done(tweens)` for a set started together (a match-3 persona's wish: the next move once all the
  falling pieces have landed).
- `struct Rematch: pass`: a struct with no fields (a message that is only its name); `pass` was
  refused. `zeros[int](rows, cols)` makes zeros of another type (`int[,]`). `rect(r, color)`
  and `rect_outline(r, thickness, color)` take a `Rect`, as the hud functions do.
- A warning where a netplay session's tick calls `random()`, `time()`, `elapsed()` and the like:
  each machine would get another game (a desync found only later, at run time).
- `Msg(Move(3))` with `Msg` a union says a Move is a Msg as it is (it was "unknown function");
  `from_text` reading a union says what it found (`expected a Move | Chat, found 'Mvoe'`).
- Native invite peers send much faster: sending n messages in a frame took time growing as n
  squared (20,000: 3.7 s, now 19 ms; 100,000 never all arrived, now in 5 s); at most 128 chunks
  go unacknowledged, so a big message no longer floods the other side (5 MB: 13 s, now 1.2 s;
  over 16 MB hung, 17 MB now arrives in 5 s). AES (tables) and GCM's GHASH (64-bit halves)
  are 10 times faster.
- `elapsed()` before the window opened was the machine's uptime (`s.silent(p)` was -656821);
  `s.problem`'s "not heard from" clears when the player is back.
- `net.turn_server(url, user, password)`: invites also offer a path through a TURN relay, for
  players whose networks allow no straight path (some mobile data, schools, offices); native
  programs speak TURN too (allocations, permissions, refreshes). Tested with coturn, relay only,
  native to native and native to Chromium both ways. `crypto.md5`, which TURN's credentials use.
- A native program's invite peer whose game went without a word (switched off, its network
  gone) is `.left` after 15 s of silence, with why; it waited for ever.
- `net.join_invite` takes a link with the code in it (`…?invite=code`) as well as the code;
  `page_url()` is a web page's own address, to make one. Netpong's invite is such a link: opened,
  the game joins by itself in a browser; from a computer, it links to the game on sloppy-lang.org,
  so a friend plays with nothing to install.
- `import invite`: the Invite a friend and Join a friend screens for any game (a link to send,
  a code back, copy, share and paste, on phones too, and why when nothing connected): a menu
  calls `invite.start()` or `invite.join()`, and draw shows `invite.screen()` until it gives the
  other player. `invite.from_link()` joins at once from an invite link.
- Netpong uses `invite`'s screens too.
- Duel (the rollback example) starts on a menu: Invite a friend plays anyone, anywhere, with no
  server (rollback over invite codes), on a phone too (steer toward a finger, a Fire button);
  it is on the website's examples page.
- `s.over(peers)`: rollback netplay over `net` peers, so over invite codes too: two players, in
  web pages or native programs, play a rollback game with no server.
- `import crypto`: SHA-1, SHA-256, HMAC, AES-128-GCM, P-256 ECDH and ECDSA, self-signed
  certificates, and `random_bytes` from the operating system (the start of WebRTC in native
  programs, for games that connect a desktop build and a web page with no server).
- Smooth edges natively, as in a web page: through Vulkan (Linux, Windows) the screen is drawn
  with 4 samples a pixel (MSAA), so shapes, lines and 3D edges are no longer jagged.
  `SLOPPY_MSAA=1` turns it off. (Not yet through Metal on macOS.)
- On a phone, a `hud_text_field` tapped brings up the phone's keyboard (in a web page there
  was no way to type before), with a Paste button at its end while it has it; the game fits
  above the keyboard. `ui_text_field` takes pastes too.
- `share(text)` opens the system's menu for sending text to another app (a phone's: a chat,
  Messages, mail) where `can_share()`; in a web page. `set_clipboard` in a phone's browser,
  refused outside a tap, is done at the end of the next one.
- Netpong plays on a phone: the paddle follows a finger (or the mouse held down), Back and
  Leave buttons where Escape was the only way, Share and Copy for the invite, the address typed
  into a text field, and the long codes shown in two lines.
- A native game hosting web pages (`net.listen`) refused about half of the browsers' connections
  since invite codes came: their base64 replaced the library's, and the WebSocket handshake's
  answer was written in the URL alphabet.
- A top-level `__x = ...` (a name the library uses for its own state) makes the program's or
  module's own `__x`, where it changed the library's without a word: a game's `__B64` broke
  `base64_encode`, and lib/rtc.jo's broke WebSocket servers.
- `when TARGET == "wasm": x = 1` on one line at the top level (as after `if`), where it was an
  error ("expected newline").
- A web page's error says what went wrong in Firefox and Safari too (it showed only where).
- Invite codes tested with Firefox as well (tools/nettest.py with SLOPPY_FIREFOX).
- A slice compared with `==` (`xs[1..4) == ys`) read the wrong memory and stopped the program.

From a creative coder (p5.js and Shadertoy: a flow field with trails, a shader piece with
post-processing, a step sequencer):
- `post_effects()` with `draw_to` and `draw_to_screen` drew a black screen: drawing back to the
  screen now goes under the effects.
- `noise()` in a shader drew other values than on the CPU (its hash was 64 bits, a shader's
  integers 32): noise is 32-bit now, the same on the CPU, Vulkan, the software renderer and the
  web. A shader with an integer that does not fit 32 bits is an error.
- `hash21` (the shader helper) hashes integers, not `fract(sin(...))`, which drew square seams
  on NVIDIA; it hashes the cell its point is in.
- `draw(prog, mesh, params)` with params of another type than the shader's functions take is
  an error, where prog is a global made by `make_shader(shader(vs, fs))`.
- `noise(x)` and `noise(x, y, z)`, beside `noise(x, y)`; `remap(x, a, b, c, d)` (p5's map) and
  `inverse_lerp`; `random_normal(mean, sd)`.
- GLSL's `sin`, `cos`, `floor`, `ceil`, `fract`, `pow`, `step`, `smoothstep` and `mix` (with a
  vector t) on vec2, vec3 and vec4, `abs`, `min` and `max` on vec4, on the CPU and in shaders.
- Errors for p5's and Shadertoy's habits: `TWO_PI`, `width`, `color(...)`, `stroke`,
  `strokeWeight`, `background`, `mouseX`, `mouseIsPressed`, `frameCount`, `beginShape`,
  `line(x1, y1, x2, y2)`, `text(s, x, y)`, `fill(r, g, b)`, `push()`, `map(x, a, b, c, d)`,
  `atan(y, x)`, `random(xs)`, `iTime`, `gl_FragColor`; `"void main() { ... }"` says the braces
  need doubling (it said "unexpected indentation"); a shader that reads a global says how to
  give it the value.
- Warnings for `hsv(200, ...)` (a hue goes from 0 to 1) and `rgba(0, 0, 0, 10)` (alpha too).
- START has "Coming from p5.js, Processing or Shadertoy", with a Shadertoy-style shader.

From an idle game (numbers past 1e300, a shop that scrolls, saves, offline progress, a chart):
- `log10` is exact at powers of ten (`log10(1000.0)` was 2.9999999999999996, so `floor` gave
  2) and as precise as C's elsewhere; `log2` is exact at powers of two; `{x:g}` follows.
- Charts label big numbers as 4B, 2T and 1e+25 (they wrote out every digit, and past about
  1e40 drew nothing at all), and tiny ones as 2e-06; `Chart(log_y = true)` puts y on a log scale.
- A `hud_button` (or any hud_ box) clipped out of sight with `clip` takes no clicks: rows of a
  scrolling list out of view were bought.
- `to_json` writes infinity and NaN as `Infinity`, `-Infinity` and `NaN` (as Python's json does),
  and `parse_json`, `from_json` and `to_float` read them; they were written as null, which
  `from_json` then refused.
- `min(a, b)` and `max(a, b)` take any type with its own `<`, as `min(xs)` did.
- A float literal too large for a float (`1e400`) is an error; it was infinity.
- `is_finite(x)` and `is_inf(x)`, beside `is_nan`.
- A `str` of the program's own for its type (`str = (b: Big) -> str: ...`) is how the type
  shows: in `print`, in `"{x}"`, inside arrays and other structs; `to_text`, `to_json` and
  saves still write its fields. `str(5)` beside it is still the conversion.
- `short_number(x)`: 999, 1.23K, 45.6M, 789B, 1.00T, then 1.23e+15.
From a match-3 puzzle game (a Phaser developer: tweens, cascades, specials, levels, touch):
- `sloppy test` on a game whose top calls `window(...)` runs its tests with no window, so with
  no display (it stopped at "cannot open a window").
- A `const` nothing uses is checked too: `const X = no_such(3)` was accepted.
- Changing a loop's element inside a function that runs later (`steps.then(0.1, (): g.scale =
  0.0)`) says to change it by its position, `xs[i]`; the advice before led to changing a copy.
- Errors for Phaser's and JavaScript's habits: `async`/`await`, `new Promise`, `this.tweens`,
  `this.time`, `this.add`, `game.config`, `scene.start`, `Phaser.Math`, `Array(8)`,
  `for (let i = 0; ...)`, `for (const g of gems)`, `let [a, b] = ...`, `const {x} = g`, labelled
  loops and `break outer`, `xs.push(1, 2, 3)` (`extend`), `xs.map((x, i): ...)`.
- `SLOPPY_INPUT` takes fingers: `5:touch1=400x300` puts finger 1 down (or moves it), `9:touch1-`
  lifts it; the first finger is the mouse too, as on a phone, so touch controls can be tested
  without one.
- START's JavaScript table has Phaser's tweens, scenes and chains of animations.
- Netpong explains itself: "How to play together" (the same network, one hosts, the other joins
  the address its screen shows, localhost on one computer); the host's screen shows this
  computer's address in large type. `net.local_address()` gives it; `net.stop_listening()`.
- `tools/netpong_relay.py` (Python, on Netpong's page of the website too): run it, and open the
  address it prints in two browsers on the same Wi-Fi; the first hosts. No Sloppy needed.
- A screenshot run of a program that uses `net` keeps to real time, as one using netplay did.
- Netpong on the website said only "could not reach": a web page cannot host, and one served
  over https reaches only a host on the same computer or a wss:// one. The game and its page say
  so now, and `net.why(peer)` in a web page gives the reason (an https page and a ws:// address
  fail at once with it, not after a wait; nothing answering says so).
- `hud_scroll(r, content_height)`: a list taller than its box, scrolled by the wheel and a bar;
  `hud_tooltip(text)`: a box of text beside the mouse, kept on the screen.
- `download_file(path)`: in a web page, the browser downloads a file the program wrote (a
  picture from `save_png`, an exported save); elsewhere it is already on disk.
- `loop i in 0.. and name, cost in items:` unpacks each pair (or more) while counting.
- A warning for `draw_to(rt)` in draw with no `draw_to_screen()` after it (the screen stayed
  blank).
- Windows: a Vulkan screenshot run with `SLOPPY_HEADLESS=1` opens no window (over ssh, where
  there is no desktop); `tools/gpucheck.ps1` is the Windows GPU check.
- `use big`: numbers past 1.8e308 (`big(1.5, 400)`), a mantissa and a power of ten, with
  arithmetic, comparison, `min`, `max`, `sort`, `pow`, `log10`, and saving as for numbers.
- `hud_text_field` pastes (ctrl+V, cmd+V), and keeps a clip it is drawn inside (a scrolling
  list's); a `hud_button`'s label shrinks to fit.
- `load_value` copies a save it cannot read to `name.bad` before falling back to the default,
  so the next save does not lose it.
- `audio_started()`: whether sound has begun (a web page's waits for a first click).
- Errors for JavaScript's habits: `JSON`, `localStorage`, `setInterval`, `setTimeout`, `btoa`,
  `isFinite`, `Number`, `toExponential`, `toLocaleString`; `Date.now()` points to `unix_time()`;
  `loop (k, v) in pairs`, `const xs = [...]` then `xs.push`, `"v is " + v`, `xs.reduce(f, 0)`,
  an `if` without `else` as a function's value, a map literal with values of several types, and
  an enum compared with a number each say what to write; `on_close` (and the like) points to
  `on_quit`, in one warning, not two; `[0..xs.len()]` warns that it includes xs.len().
- START has "Coming from JavaScript"; LANGUAGE has time away for an idle game, and says each
  frame starts black and a window may be scaled.
- Overloads are tried faster: a vector argument rules out the others at once (games compile
  about 1% faster).

From someone coming from Scratch (a catch game with clones, costumes, backdrops and a high-score
list; a maze with walls by color, a key, a door and a pen trail):
- START has a "Coming from Scratch" table: forever, clones, broadcasts, wait, touching,
  costumes, backdrops, the pen, say and ask, each as it is written here.
- A second `update`, `draw` or `main` is an error: only the first ran.
- Errors for Scratch's habits: `forever:`, `set x to 0`, `change x by 1`, `loop until`, and
  `create_clone`, `broadcast`, `say`, `touching`, `pick_random`, `go_to`, `glide`, costumes and
  the rest name the way it is done here.
- Clearer errors for `score > 10 and < 20`, `key_pressed(.1)`, `key_down(right)`, a function
  with nothing under it, `load_texture(cat1.png)`, `score = score + 1` before a first value,
  `Score` used as `score`, a color with no name (`BROWN`), `text("Score:", score, pos)`,
  `play("meow.wav")`, `embed("Cat1.png")` for cat1.png, `xs.add(x)` on `xs = []`, and a
  variable of whole numbers (or of text, `"0"`) given a fraction (or a number).
- An indented line that matches no line above it is told every place it could go.
- New warnings: `y == 650` in update, where y moves by fractions; `input()` in update or draw;
  a top-level `loop:` that never ends in a game; drawing in update with no draw.
- A warning is not shown twice when the compiler goes on to the next error.
- A frame natively starts black, as on the web: a draw with no `clear()` left a trail of the
  frames before (a picture kept from frame to frame is a render target).
- `sloppy build` at a terminal says what it made (`made apples.html`).

## 0.17.0

From a deck-building card game (a fanned hand, drag and drop, enemies' intents, a run of fights):
- A function field never given one (`on_click: () -> void`, left out) stopped the program with
  "memory access at 0x0" and sometimes no line: calling it now says which and where, and
  building the struct without it warns.
- `loop name, n, cost in items:` unpacks three or more names, as two did.
- `t.1()` calls a tuple's function element.
- `Actions`: steps one after another, each a wait after the one before
  (`turn.then(0.4, (): enemy_attack(0))`, `turn.update(dt)`, `turn.busy()`).
- `rect_rounded`, `rect_rounded_outline` and `ellipse`; `hud_text_field(..., hint = "seed")`.
- A tween read back from text keeps an ease (linear): it stopped the program when updated.
- `sloppy check` on a file of definitions alone (a module others use) no longer says each of
  its functions is never called; run, such a file gets one warning that nothing in it runs.

From a visual novel (dialogue, choices, portraits, music, save slots, Japanese text):
- A loaded font's missing characters are drawn with the built-in font (Latin and accents in a
  Japanese font drew nothing), else as `?`.
- `wrap_text` and `text_wrapped` break lines between Chinese, Japanese and Korean characters
  (they only broke at spaces), keeping 。、」 at the end of a line.
- `text(..., chars = n)` and `text_wrapped(..., chars = n)` draw the first n characters where
  the whole text puts them: dialogue that types itself out.
- `story(script)`: a story written as Ren'Py writes one (`label`, `character`, lines, `menu`
  with conditions, `$ trust += 1`, `if`/`elif`/`else`, `jump`, `call`/`return`, and commands
  such as `show mira happy` for the game), stepped through with `st.next()` and `st.choose(i)`;
  `st.save()` and `st.load(s)` keep its place, even after the script changes elsewhere.
- `sloppy new tale story`: a story game to start from (its script as Ren'Py's, a dialogue box,
  choices, portraits, its place kept between runs). `sloppy new a/b` makes `a` too.
- `on_quit`'s last line may give a value (`on_quit = (): save_value(...)`): it is dropped.
- `text_rich(s, pos, size, color, width, chars)`: `[color=yellow]...[/color]`, `[b]...[/b]` and
  `[i]...[/i]` where they are in the text, wrapped to a width, typed out with chars.
- `img.resized(w, h)` (a thumbnail), `free_texture(t)`, `xs.get(i)` (an element or none).
- `"{i}plans"` and `"{color=#ff0}gold{/color}"`: the errors say how to write the braces as
  text (they said "unknown name 'i'" and "`#` starts a comment").
- `sloppy watch` with its input not a terminal (run from a script, or with `< /dev/null`)
  restarted the game on every change, losing its state: it reloads in place now.
- A script (no `update` or `draw`) that makes a texture or loads a font opens no window: it
  draws with the software renderer, as `render_image` does.
- Screenshot runs play no sound: the mixer keeps to the frames' clock, so fades and
  `audio_time()` are the same every run.
- `UiStyle` and `HudStyle` (`ui_style`, `hud_style`) are in the API reference.
- A `ui_` menu shown again (back from Settings to the title) has the item it was left on
  chosen, not its first.
- `load_font` makes its glyphs on all cores: 0.2 s to 0.08 s for a font.
- `load_font` reads OpenType fonts with PostScript outlines (.otf, CFF), CJK ones too (Noto Sans
  CJK, the Japanese, Chinese and Korean font most systems have): it stopped with "not supported".

From an online arena (2-4 players, native and browser clients, a lobby, reconnects):
- `srv.run()` ticks a server 60 times a second on time. The loop the docs showed (`update`,
  then `sleep(1/60)`) ticked a little slower than the clients, whose inputs then piled up:
  150 ms of lag on one machine. A server also takes one extra input now and then from a client
  that is ahead, so a slight difference in clocks cannot build up.
- `c.connect(host, port, hello = "...")` and `srv.hello(p)`: a name or token sent with the
  connection. `c.disconnect()`; `connect` again works with the same client.
- `srv.lag(ms, jitter)` and `c.lag(ms, jitter)` simulate a slow network; `srv.waiting(p)` says
  how many of a player's inputs wait.
- Worlds travel compressed: a quarter of the bytes.
- A web page's `env("JOIN")` reads `?join=` too (URL parameters in any letters): the arena
  example said `?join=` and was ignored.
- A screenshot run of a connected client keeps to real time (as fast as possible, it sent its
  inputs faster than the server took them).
- A warning when a program uses a library struct's own `__` field (`c.__peer`).
- `net.why(peer)` says why a connection failed ("no machine named 'x' was found", "refused:
  nothing is listening on port 4600 there", "no answer in 10 seconds"), and netplay's
  "could not connect to the server" says it too.
- `SLOPPY_INPUT` keys type punctuation as a US keyboard does (shift+period is `>`).
- `text(..., mono = true)` (and `text_width`, `text_centered`): every character in a cell of
  one width, so `"{name:<12} {score:>5}"` columns line up with the built-in font.
- The game's hook as it ends is `on_quit = ():` (it was `quit`, which replaced the library's
  `quit()` that closes the window).

- `from_text`, `from_json` and `load_value` read structs nearly twice as fast (field names and
  numbers are read where they are, not copied first); `csv_rows` is 30% faster.

## 0.16.0

From data analysis (a CSV of 200k sales, group-bys, a regression, charts):
- `render_image(w, h, draw)`: a picture drawn with the 2D functions, exactly w x h pixels, from
  a script with no window or display (`save_png` it: a chart).
- Charts: `c = Chart(title = ..., x_label = ...)`, then `c.line(xs, ys, "name")`, `c.points`,
  `c.bars(labels, values)`, `c.histogram(values, bins)`; axes with round ticks, a grid and a
  legend. `draw_chart(c, rect)` in a game's draw, `chart_image(c, w, h)` for a picture.
- `r.next_normal(mean, sd)`: normally distributed numbers from a seeded `Rng`.
- `from_csv[T](text)`: each row a struct, its columns by the header's names, numbers checked
  (an empty one or NA is NaN, or none in an optional); 200,000 rows in 0.7 s with 47 MB. Blank
  lines no longer make rows.
- A matrix prints a row a line with its columns lined up (6 significant digits, the middle of a
  large one left out); `to_text` and lists keep the exact one-line form.
- `not mask` works element by element (NumPy's `~mask`); `NAN`; `variance` of whole numbers;
  `max(a, b, c)` and `min(a, b, c)`.
- Fixes: a `soa` array indexed with a mask or an array of indexes gave garbage (now a soa array
  of those elements); Vulkan stopped (`vkAllocateMemory failed`) drawing 100,000 shapes in a
  frame on a GPU without resizable BAR; the software renderer drew text blurred (its edge twice
  as soft as the GPU's); a `[loop ...]` with its body on the next line was reported at column 1.

From a roguelike (a dungeon, field of view, monsters that chase, items, saves):
- `field_of_view(grid, cell, radius)` (shadowcasting: what a cell sees past walls) and
  `line_cells(a, b)`; `path_step`, `path_distance` and `path_field` (a Dijkstra map) on grid
  cells (`ivec2`), with `taken = [...]` cells a step avoids (other monsters).
- The number pad: `Key.kp0` to `Key.kp9`, `kp_period`, `kp_plus`, `kp_minus`, `kp_star`,
  `kp_slash`, with NumLock on or off, on Linux (X11 and Wayland), Windows, macOS and the web.
- Typed text (`text_input()`, `hud_text_field`) follows the keyboard's layout on Linux: on
  Wayland it assumed a US keyboard (an AZERTY "a" typed "q"; AltGr and accented keys typed
  nothing), and on X11 only ASCII was typed.
- `quit = ():` runs as the game ends (its window closed, a page closed): the place to save.
- `delete_data(name)` forgets saved data (a game over), in a web page too.
- `if let t = e and t != "":` binds and tests at once; `'a' + i` is a character code as
  `i + 'a'` is (single quotes: no warning); `c in "aeiou"` for a character (a byte).

From command-line scripts (a build runner, a file renamer, a log reader, a duplicate finder):
- `parse_args[Options]("what it does")` reads the command line into a struct: `bool` fields are
  flags (`--verbose`, `-v`, `-vq`), others take a value (`--out x`, `--out=x`, `-o x`; numbers
  checked, enums by name), the last list field gets the other arguments, and `--help` is made
  from the fields and their defaults. A mistake is said with that help, and exit code 2.
  `read_args[T](words)` does the same without exiting, for tests.
- `run_program` and `run_shell` take `show = true` (the program's output shows as it runs,
  after what was printed before it) and `cwd = "dir"` (where it runs).
- `open_file(path)`, then `loop let line = f.read_line():` reads a file of any size a line at a
  time (96 MB in 0.5 s with 23 MB of memory); `f.read_bytes(n)`, `f.close()`.
- `main = () -> int` gives the exit code (in a web build, one other than 0 ends the program).
  A function whose last line is `exit(...)` or a panic (`die(msg)`) ends every path through it:
  `if ok: return x` then `die("...")` needs no value.
- `sloppy test file.jo words` runs only the tests with one of the words in their names; a test
  that calls `exit()` fails instead of passing.
- Text past ASCII: format widths (`"{name:<12}"`) and `pad_start`/`pad_end` count characters,
  not bytes; `upper`, `lower` and `capitalize` know accented Latin, Greek and Cyrillic letters;
  regex `\w` and `\b` take letters of any script.
- `file_error()`: why the last file operation that failed did ("permission denied", "no such
  file or directory", "the directory is not empty"), on Linux, macOS and Windows.
- `regex_error(pattern)`: what is wrong with a pattern a user typed, without stopping.
- `rename_file(a, b, replace = false)` fails when `b` is there, checked as it moves (no race
  between a check and the rename).
- `parse_date("2026-10-14T08:15:03+02:00")` reads ISO dates and times (a Date, or none).
- `sha256(bytes or text)`, `abs_path(path)`; `if let` in a comprehension
  (`[loop s in fields: if let n = to_float(s): n]`).
- `glob` leaves out hidden names (`.git`, `.env`) unless the pattern starts them with a dot, as
  the shell does, and `glob("src/*.jo")` lists one directory instead of walking all below it.
- `is_dir` is true for a directory that cannot be read; a CSV's byte order mark is not part of
  its first column's name; printed strings show `\r` and control characters as escapes.
- An untyped parameter with a default (`loud = false`) takes the default's type when a call
  leaves it out (it said "cannot infer type parameter"). `'{'` is a brace.
- The run cache (`sloppy-cache` in the temporary directory) stays under 500 MB.
- A warning for `@lib("libc.so.6")` in a Windows build (and a DLL in a Linux or macOS one): the
  program stopped when it called the function.

## 0.15.0

From a strategy game (1000+ units, flow fields, spatial hashes, save/load):
- A `soa` array in a saved struct lost the whole save: it was written as its inner arrays and
  could not be read back, and `load_value` gave the default without a word. soa arrays print
  and save as the array of their elements now, and read back; `load_value` says on stderr when
  what is kept does not read. Generic functions can take `soa T[]`.
- `from_text[S](f(x))` failed: the call's type arguments were taken by the call inside its
  argument.
- `parallel_range` and the other parallel helpers cost 0.4 ms a call on an idle machine and
  2-4 ms on a busy one (the caller waited for every worker thread to wake, even with nothing
  left to do): 0.004 ms now; the caller waits for the work, not the threads.
- `path_grid`'s flood is 10x faster (2.1 ms to 0.2 ms for a 128 x 128 grid); its docs say what
  it keeps (256 goals) and when it forgets them.
- `SLOPPY_SOFTWARE=1` with no display runs without a window (a benchmark with SLOPPY_FRAMES and
  SLOPPY_STATS failed to open one); a screenshot run's mouse starts in the middle of the window
  (in the corner, a game scrolling at the screen's edge scrolled); `SLOPPY_COPIES` with
  `sloppy game.jo` reports the game's copies, not the compiler's.
- Clearer errors: `{int}` for a set (a map to bool), `T` in a function that does not name its
  type parameters, a soa array's `mut` element in a combined loop; `mouse_button_pressed`,
  `get_mouse_position`, `is_key_down`, `delta_time` and the like name what Sloppy calls them.
- A game's own interface, placed anywhere and worked with the mouse or a finger: `hud_button`,
  `hud_panel`, `hud_bar`, and `hud_hovered()` so that a click on the interface is not also a
  click on the world behind it (the `ui_*` menus are a centered column, for menus).
- `Heap[T]`, a priority queue: `h.push(x, priority)`, `h.pop()` gives the least first (A*'s
  open list, events by time).
From a level editor (painting, layers, objects with properties, undo, save and load):
- `hud_text_field` (takes the keyboard when clicked, gives it back on Enter, Escape or a click
  elsewhere), `hud_checkbox`, and `hud_button(..., selected = true)` for tools and tabs;
  `ui_typing()` says a text field has the keyboard, so a game's letter shortcuts wait.
- SLOPPY_INPUT: `text=` with spaces runs to the next item (it took the rest of the line), and
  ctrl+letter or alt+letter types nothing (a scripted ctrl+z typed a "z").
- `to_json(x, 2)` keeps arrays of numbers on one line (a level's rows were one number a line).
- `loop mut` over `g.enemies` with `respawn(g)` in it says the call takes all of `g`; changing a
  character of a string says how; `has_point`, `mouse_scroll`, `text_size`, `get_ticks`,
  `str_to_int`, `list_files`, `erase`, `input_text`, `deep_copy` name what Sloppy calls them.
- Docs: saving to a file the player names (`write_file(path, to_text(x))`), thin lines at the
  software renderer's half resolution; examples/tiles.jo without needless `f32(...)`.
- Docs: what soa arrays have and do not have, and that reading a whole element reads every
  field; what a parallel call costs; `time()` for measuring code.

- Lines between tiles in web pages, flickering as the camera moved (seen on a scaled laptop
  screen): with the page's antialiasing, pixels along a tile's edge were shaded at their
  centers, outside the tile, so the texture was read past it, from the next tile in the
  tileset. The 2D shader reads within what each pixel covers now (centroid), and a part of a
  texture is read a little inside its edges (half a texel for smooth textures, which blend the
  next texel in).
- runtests: a test that runs out of time in the Wine or arm64 container is stopped there too
  (stopping `podman exec` left the program running inside, for hours).

From a music toy (a step sequencer and rhythm game):
- `play(s, delay = seconds)` starts a sound to the sample, and `audio_time()` is the mixer's
  clock: notes land on the beat whatever the frame rate (they started with the next frame's mix,
  up to a frame late).
- The mixer's soft clip made a signal just past 1.0 quieter than one just under it (1.01 came
  out 0.77, 0.99 as 0.99): a smooth knee from 0.75 now, louder never quieter.
- Fades change the volume every sample (they stepped once a mix call, which clicked).
- Without a sound device (or with SLOPPY_NO_AUDIO), sounds still end and fades finish: the
  mixer runs by the frames' time (voices piled up, `is_playing` stayed true).
- `note_freq` stops with a message for a name that is not a note (it gave 0); `midi_freq(n)`.
- `mtof`, `midi_to_freq`, `load_sound`, `play_sound` name `midi_freq`, `load_wav`, `play`;
  a keyword as an argument's name (`play(s, when = 0.1)`) says so.
- `Dir(n)` gives a simple enum's variant by its number, the other way from `int(Dir.east)`,
  checked when the program runs (`Key(int(Key.n1) + i)` for the number keys).
- `SLOPPY_INPUT` turns the mouse wheel (`3:wheel=1`); screenshot runs are the size asked for on
  a scaled Wayland display (the compositor's scale came at a different time each run).
- Docs: `dt` is at most 0.1 s (a clock reads `elapsed()` or `audio_time()`), `Sound(samples)`
  for synthesis, how the mix pans and limits, `melody`'s step in beats.

## 0.14.0

- Debug builds (the default) run array and reference-counting code faster on x86-64, arm64
  (macOS, Linux) and the web: making an
  array unique before a write and adding or dropping a reference are done inline when they can
  be (an unshared array, no threads running), and through a stub that keeps every register when
  not, so the register allocator never sees a call. nbody 1.8x, fannkuch 1.6x, sieve 1.4x and
  the swarm game benchmark 1.15-1.2x faster, with compile time unchanged (the IR stays one call
  each; release builds already inlined these). On arm64 (measured under qemu) nbody 1.8x and
  fannkuch 3x; in web pages (node) nbody 1.4x and swarm 1.3x.

- `sloppy test`: a failing test says FAILED under its name, with why indented below it and
  "in this test" for the test's own line (it said "panic:" and "the top level of").

From a 2D physics puzzle (a slingshot and cut-the-rope game with joints and sensors):
- A fast body met a wall at some speeds without a contact: the sweep that keeps fast bodies
  from passing through put it just off the surface, so no contact came and the speed it kept
  carried it back each step, held there and moving again later. It stops a little into the
  surface now, and the contact takes its speed (or bounces it).
- `bounce = 0` no longer rebounds (it came back at 30-150 px/s): after the positions move, the
  contacts are solved again aiming at the bounce alone (Box2D's relax pass), so the speed that
  pushed overlap out is not kept.
- `w.separated()`: the pairs that stopped touching in the last step (a body leaving a sensor).
- `m[k] = .wood` and `m.get(k, .ground)` for a map of an enum (the shorthand said the enum had
  no such variant).
- A function ending in a `match` whose arms give a value and none says the match is what the
  function gives back, and how to give back nothing.
- `SLOPPY_FRAMES=n` without a screenshot runs n frames and exits.
- Docs: 2D units (mass is density times area / 100; what an impulse is), how friction and bounce
  combine, that fast bodies are swept, that circles roll on (damping stops them), `add_body`'s
  frame at the center of mass, `outlines` for bodies of parts, `physics.box_part` with its
  module's name.

From publishing a game to the web (a one-button runner, tested in a phone-sized browser):
- `touches()`: every finger on a touch screen (the first is still the mouse), for on-screen
  buttons; `touch_input()` says the last input was a finger.
- `toggle_fullscreen()` from a tap works: browsers allow fullscreen only as a finger lifts (or in
  a click or key), so a request made while the finger is down is made then.
- A page's sound stops while its tab is hidden (its game gets no frames), and starts again when
  it is shown.
- A panic in a page shows where, as a native program does (`in update (game.jo:12)`, `called
  from ...`): the page reads the browser's wasm frames against a table of the program's calls
  in the module (about 0.7% of its size).
- The page says "loading…" while it downloads, and asks for no favicon when the game has none.
- `sloppy new`'s arcade game pauses when the window loses the focus (a click outside an itch.io
  frame).
- `save(...)` and `load(...)` suggest `save_data` and `load_data`; `window_visible`, `is_mobile`
  and other guesses name `window_focused`, `touches` and `touch_input`; a name's first word
  suggests the names it starts.
- `sloppy build --help` (and check, test, fmt, new, watch) shows the usage.
- START: phones (touch, orientation, fullscreen), focus, where saved data is kept, sound in
  hidden tabs, and that reading a missing map key is an error while `+=` starts it at zero.

From a first 3D game (a third-person collect-and-dodge game, built from the docs alone):
- A warning for `q1 * q2` on quaternions (values from `quat_*` functions and variables made
  from them): `*` multiplies the parts of the vec4s one by one; `quat_mul` turns. `q * v` and
  `m * v` (vec3) say `quat_rotate`, `transform_point` and `transform_dir`.
- A third-person camera: `follow_camera()`, with `flat_forward`/`flat_right` for walking where
  it looks and `pull_in` to keep it out of walls (after a `sphere_cast`).
- `Shake.offset3d(right)`: the screen shake for a 3D camera, in meters.
- `physics3d.terrain_triangles(size, divisions, height)`: the ground of a `terrain_mesh`, for
  `add_mesh`; `terrain_mesh` says where it lies (centered, `size` across).
- One yaw for the cameras and the 3D template (0 looks along -z, more turns left), and the
  directions written down in one place (draw3d: models face +z, `facing` turns -z).
- Docs: `draw_mesh` with alpha below 1 is see-through; physics layers and masks
  (`set_layers`); `OrbitCamera.drag_left`'s comment was cut off in the library list.
- The color warning leaves values a little above 1 alone (`rgb(3, 3, 3)`, brighter than white,
  for a flash in 3D); it is for 0-255 colors.
- `physics3d.world()` suggests `World`, the module's own name (it suggested `words`), and a
  name that starts a longer one suggests it (`poly`: `polygon`).
- A `[loop ...]` with its expression on the next line says it goes on the colon's line.
- The first scripted mouse position (`SLOPPY_INPUT`'s `mouse=`) is where the mouse is, not a
  move from (0, 0).

From a game jam (a twin-stick shooter built from the docs alone):
- `screen_to_world` and `world_to_screen` in `update` use the last `camera2d` (the transform is
  reset at the start of each frame, so in `update` they ignored the camera): aiming at the mouse
  works where it is read.
- `tilemap_move` says once when a box starts inside a solid tile (most often a floor tile left
  solid), and `tile_layer`'s doc says every tile is solid until `set_tile_shape` says otherwise.
- A warning when values given in order stop one or two fields short of a struct's number, text
  or struct field without a default (`P(1)` for `P(x, y)`: y would be zero unnoticed).
- A warning for `random(1, 6)` (a number with a fraction: `random_int(1, 7)` is a die). The
  `random_int(1, 6)` warning has a quiet form for when 1 to 5 is meant: `random_int(1, 5 + 1)`.
- `def move(self):` inside a struct says structs have no methods, and how the function is
  written instead.
- `SLOPPY_INPUT` takes spaces between items as well as commas, and reports a mouse position it
  cannot read (`mouse=900x2zz` was the mouse at y 0).
- `text`, `text_centered` and `text_wrapped` take `shadow =` (a color drawn under the text, to
  read over a busy scene); the library list's first-game section has the camera (mouse in the
  world), particles and screen shake.
- A variable given a value and never used, named as a global of a file this one does not
  `use`, says so and which file to `use` (the assignment made a variable of its own instead of
  changing the global).
- A name or function the program has in a file this one does not `use` (only in a file that
  file uses) says which file to `use`; `print(limit)` said to put it in quotes.
- The same warning at the same place is printed once (a generic function checked for several
  types printed it for each).

From a second pass with someone who had not programmed before:
- Warnings: a variable given a value and never used (`scor = score + n` in a function, with the
  global it was likely meant to be); a function nothing calls; drawing in `update` (the screen is
  cleared before `draw`); `clear` after drawing in `draw`; `sleep` in `update` or `draw`;
  `score += "1"` (the character code, not 1). The `random_int` warning only for the usual dice
  and percent ranges (`random_int(1, 6)`, `(1, 100)`), not for every range.
- Clearer errors: `print(hello)` (text goes in quotes); `enum Mode = ...`; `draw:` and
  `draw = :` without `()`; `repeat 5:`; `thorns = Rect[]` for an empty typed array; a text
  compared with a number; a string with no closing quote followed by more code, at its line.
- `polygon` draws concave shapes (a star, an L) correctly; it filled them as if convex.
- The built-in font has accented letters (é, ñ, ü, ß, Æ: all of Latin-1) and common punctuation
  (curly quotes, dashes, …, •, €, ™); they showed as `?`.
- An index past the end says when it is the length (the last is index n - 1) or the array is
  empty; a slice out of bounds is shown as written (`s[1..9]`, not `[1..10)`), with the last
  index; a missing map key reads as a sentence.
- The playground keeps more than one program: a menu of your programs (new, rename, delete),
  each saved as it is edited. Choosing an example no longer replaces what you wrote: an example
  becomes a program of yours when you edit it.
- Docs: the timer number in `every(1, 2.0)`; a tutorial section on many moving things (a
  struct, `loop mut`, `retain`).

## 0.13.0

From a teacher preparing a first programming class:
- `input(prompt)`, `input_int(prompt)` and `input_float(prompt)`: a line typed by the user, and
  numbers, asked again until what was typed is one.
- Web pages read standard input: in a browser, a box asks for each line (showing what the
  program printed last), so programs that ask questions work in the playground; under node,
  the real standard input.
- A web page (a debug build: the playground's) stops a loop that runs 5 seconds without a break,
  with a message, and shows what the program printed before it; the page hung.
- A warning for `random_int(1, 6)` (a die): the upper end is left out.
- Clearer errors: printing an empty `[]`; text and a number added (`age + 1` with age read as
  text); a character's code compared with text, or added to text; `print(hello world)`; a
  function that only prints used for its value; `(x: int) x * 2` without its `:`; a function
  whose last line makes a variable instead of giving it back; a line indented to no level
  above; an array of mixed kinds; a string without its closing quote; `!` on none at run time;
  "an int" for "a int".
- The REPL: `:type print` (and the other built-ins, `len` of an array) says what they are;
  `:quit`, `:exit` and `:doc` work.
- docs/TEACHING.md: running it in a class, programs that ask questions, an order to teach things
  in, the usual mistakes, and grading with `sloppy test`.

- Rebound: choosing an upgrade with the mouse no longer turns the shield toward the card (it
  stays where it was until the pointer moves), and the arena waits half a second, the shield
  free to turn, before the bolts move on.

From a performance-minded C programmer:
- Release builds: a temporary value the optimizer made could take what an earlier, larger
  function had known of the same slot (that it was some constant) and be replaced by it. Found
  by the unsigned division above; it could have hit any function after a larger one.
- Release builds vectorize integer sums over a loop (and `&`, `|`, `xor`), with partial sums in
  a vector added together after: 5x faster with AVX2, 3x with SSE2.
- `SLOPPY_COPIES=1`: each copy of a shared array of 64 KB or more (or a size given) is told with
  the line that changed it, to find hidden copies and the frame spikes they make.
- `sort_by`/`sorted_by` work out each element's key once (it was twice a comparison): 1.5x
  faster with a cheap key, much more with a costly one.
- `sloppy check` lowers the program too (without making code), so it finds what a build would:
  a `loop mut` that resizes its array, data races, shader errors (it passed such programs).
- `s = s + x` on text or an array is written `s += x` by the compiler: it adds to the end in
  place instead of copying all of s (a loop of them took time growing with the square).
- Release builds divide unsigned integers by a constant with a multiply (6x faster; `str(i)`
  and `"{i}"` 2.6x faster, as fast as C's snprintf).
- The CPU path of compute functions (OpenGL, the web, no GPU) copies its parameters once per
  run of ids instead of once per id: 9x faster, and no longer slower with more threads.
- A warning when arithmetic on a narrow type is widened right after (`n: int = a + a` with
  `a: u8` is worked out as a u8, so 200 + 200 is 144); an unknown attribute (`@inline`) is an
  error; `_ = f()` drops a value on purpose; `q->x`, `*p` and a loop after a loop's colon say what
  to write instead.
- LANGUAGE: a Performance section (copies, allocation, the loops release builds speed up,
  narrow numbers, profiling).

From a first try at multiplayer:
- A client-server game's server applies at most one input of each player a tick over time (a
  few more after a pause): a client that sent two a tick moved twice as fast.
- `s.problem` (rollback) and `c.problem` (client) say what is wrong, once on stderr too:
  packets that cannot be read (another build of the game), two machines with one player number,
  a player or the server not heard from for 5 seconds, the games differing (`s.desync`), no
  connection; `c.connected()` turns false when the server is gone.
- A module's function named as a library one (`cm.step`) can be given where a function goes.
- `s.udp` in a web page: a warning when building, and a message that says to use a relay.
  `?STUN=` in a page's address is the empty text (it was "1"; `?stats` alone is still on).
- MULTIPLAYER: what a tick must not do (globals, sounds: a rollback plays it again), testing with
  different seeds, what a client predicts with, a server without a window, losing the server.

From a game jam entry shipped to the browser:
- Web pages bigger than 4 MB are compiled off the main thread: above 8 MB (a few music tracks
  embedded) Chrome and Edge refused to start them.
- `-o game.zip` or `-o game.html` builds the web page, and `-o game.exe` the Windows program,
  without `--target` (it wrote a Linux program under that name); `--target web` is `wasm`; the
  output's directory is made if it is not there.
- Web pages let go of the keys held when the page loses the focus (a click outside an itch.io
  frame left the player walking), and try to start the sound at every key until it runs (Safari).
- Warnings: a web page that saves without a name of its own (pages on one site share their
  storage); `read_file("...")`/`read_bytes("...")` in a web page (it has no disk: `embed`).
- `window_focused()`: false while the player is in another window or tab (a game may pause),
  on every system and in web pages.
- `load_wav` given an Ogg file says to use `load_ogg` or `load_music`; a missing map key says
  which key it was nearly (`assets["playr.png"]`: did you mean player.png?).
- START: shipping to itch.io, and what to leave out of a Windows download.

From a Python programmer's scripts:
- `sloppy file.jo` keeps each program's build apart by its path: two `main.jo` in two
  directories, run at once, no longer run each other (or fail to write); the build is written
  beside and put in place, so a copy still running is not written over; builds not run for a
  week are removed. `args()[0]` is the program as it was named (`tool.jo`).
- `main()` called by the file itself (at its end, or in an `if`) runs once, there.
- Files: `make_dirs`, `delete_dir`, `rename_file`, `copy_file`, `append_file`, `file_time`,
  `walk_dir` (every file under a directory) and `glob("src/**/*.jo")`, on every system;
  `run_shell("ls *.jo | wc -l")` runs a command line through the shell.
- A warning for `{4}` in text (a regular expression's repeat puts the number 4 there instead:
  `{{4}}` or `r"..."`); `sloppy test` on a file without tests, or with pytest's `test_` functions,
  says how a test is written instead of "0 tests passed".
- Errors for Python's habits: `with open(...)`, `global`, `assert x, "msg"`, comprehensions and
  generators, `import re`/`sys`/`os`/`json`/..., `os.path.join`, `Counter`, `defaultdict`,
  `open`, `sys.argv`, `t[0]` on a tuple, `m.groups()`, `"{:.2f}".format(x)`, `"%.2f" % x`,
  `{x!r}`, a ternary in braces, `range(3)`, `set()`, `", ".join(ints)`, `regex("\d+")`, a
  module's function without its name, `isinstance`, `xs.index`, `isdigit`, `partition`,
  `splitlines`; no `?T16` in messages. The "nothing calls load" warning is gone, and
  `updated()` is no longer taken for a misspelled `update`.
- START: Scripts and tools, and a Coming from Python table.
- The 3D tutorial (Breakwater) without casts that are not needed (`f32(...)`, its `v3`), with
  `facing` for aiming, and a note on `import physics3d` for a bigger game.

From a Unity developer's first 3D game:
- Physics: `mass =` on every `add_...` (instead of the density's), `w.set_mass(b, m)`, in 2D
  and 3D; physics3d's header says what a density of 1000 weighs. `w.contacts()` forgets a body
  removed after the step, so reading the rest of them no longer stops the game.
- Rotations: `quat_euler(pitch, yaw, roll)`, `facing(dir)` and `quat_facing(dir)` (turn a
  model's front, -z, toward a direction), `quat_inverse`, `quat_from_mat4`, `scaling(2.0)`.
- Post effects (bloom, grading) leave the 2D drawn after the 3D (a HUD, text) as drawn, as
  Unity's overlay UI; a 2D game's are on all of it as before (`include_hud = true` for a 3D
  game's HUD too).
- A warning for an angle in degrees where radians go (`rotation_y(45)`: `45deg`).
- Errors for Unity's and C#'s habits: `transform.position`, `Input.GetKey`, `Mathf.Clamp`,
  `Debug.Log`, `GameObject`, `Instantiate`/`Destroy`, `GetComponent`, `Physics.Raycast`,
  `SceneManager`, `Quaternion`, `new List<T>()`/`new Color(...)`, `foreach (...)`/`switch
  (...)`/`while (...) {`, `void Start()`, `float speed = 5`, `public` fields, braces for a block,
  `(): int:`, `$"..."`, `v.normalized`/`v.magnitude`, `vec3.up`, `xs.Add`/`Remove`, a field of a
  physics Body (`b.velocity`: ask the world), `w.pos(b).y = 3` (a copy: `set_pos`),
  `gems.remove(g)` (remove takes a position), and Unity's collision callbacks (a warning).

- 2D physics: bodies of several shapes, `w.add_body(pos, [.circle(vec2(-40, 0), 15),
  physics.box_part(vec2(0, 0), vec2(80, 8))])`, held together as one (mass, center and turning
  inertia from all of them); `add_polygon` with a concave outline (an L, a U, a star) cuts it
  into convex parts instead of taking its convex hull; `w.outlines(b)` gives each part's.
- 2D physics: rays (and the sweep of fast bodies, which uses one) look only at bodies whose
  bounds the ray crosses: a scene of 300 bodies steps 1.7x faster.

- Errors: a color written as text (`"yellow"`: `YELLOW`, `rgb(...)` or `hex("#ff8800")`); an
  int variable given a fraction (`time_left = 30`, then `-= dt`: write `30.0`); a constant
  changed (make it a variable, rather than `let`); no compiler-made names or `?T` in
  "cannot infer" errors.

- `enemies = []` at the top level takes its type from what a function pushes into it, as a
  local array does (it needed `enemies: Enemy[] = []`).

## 0.12.0

For newcomers (from a first-time programmer working through the tutorial):
- New warnings: a value made and dropped on a line of its own (`x == 6` for `x = 6`, `speed +
  1`, `if hit: true` for `return true`); `got / total * 100` with whole numbers (0 for 3 of 4);
  `Draw = ():` or `updte = (dt: f64):` near the name the game calls, which then never runs.
- `update` and `draw` give nothing back: their last line is a statement (a value there was a
  type mismatch reported at `update =`).
- Drawing outside a frame (`circle(...)` on a line of the top level) says to draw in `draw`
  instead of crashing on a null pointer.
- Clearer errors: an enum's variant without its dot (`if screen == title`, `key_pressed(space)`,
  `screen = play`, `screen = .title` with no type to go by); a function where its result was
  meant (`play(sfx_coin)`, `input_axis * 400`); a missing `,` at the end of a line in a list; a
  quote inside text; a line one space too deep; `rect(...)` where `Rect(...)` was meant; an
  Image given for a Texture; `xs.add`/`xs.delete`; a variable made in `update` used in
  `draw`; `x = []` at the top level (the type of what is pushed later is suggested); a call
  that may give none (`to_float(load_data("best"))`: `?? ""` says what to use then) and an
  optional compared with `<` (said with the line that made it).
- Fewer words from compilers in errors: "no version of 'rect' takes 4 arguments" (said of all
  of them, not of the last one tried) for "no matching overload"; a value that may be none says
  what to do instead of "unwrap it".
- `draw()` inside `draw` (or `update(dt)` inside `update`) is an error: the game calls them.
  A menu left without `ui_end()` frame after frame stops with a message saying so.
- `melody("H4 ...")` stops with what a note is, instead of leaving the note out; a note without
  its octave (`"C"`) is in octave 4.
- The tutorial explains what it uses as it comes (functions giving back a value, arrays, `loop
  i < n`, enums and `.play`, `??`, where variables live) and shows a picture drawn with
  `sprite`; START's first program is simpler; the library's page starts with what a first
  game needs.
- A menu (ui_begin) no longer gives the focus to the item the pointer happens to rest on when
  it opens; only a move onto an item takes it.

Compiling:
- Up to five errors are reported at once: after an error in a function, the compiler checks the
  program again without that function's body for the next one (only when there are errors:
  a program that compiles is checked once, as before).
- Machine code is made on several processors (on Linux and macOS, for x86-64): after a program
  is lowered, forked workers each make the code of a run of its functions, release builds'
  loop versioning and hoisting with it, and the compiler joins them in order. The program is
  the same bytes as before. 10% off building bench/big.jo and the compiler on a busy 8-core
  machine; more on an idle one. `SLOPPY_EMIT_WORKERS=1` makes it all here.

Language and library:
- Tiled maps as Tiled saves them by default: `load_tiled("maps/level1.tmx", embed_dir("assets"))`
  reads XML maps (.tmx) as well as JSON ones, with tilesets in files of their own (.tsx, .tsj)
  and their images, each found next to the file that names it. CSV and XML layer data too.
- 2D physics: a body moving more than half its size in a step is swept along its path, so a
  fast bullet no longer passes through a thin wall between two steps.
- `embed_dir("assets")`: every file under a directory built into the program, as a map from
  its path there (`assets["sfx/hit.wav"]`).
- Effects on 2D drawing (LÖVE's `setShader`): `use_effect(fx, params)` runs a fragment function
  of your own for what is drawn until `no_effect()`, with `fx = make_shader(shader(effect_vs,
  my_fs))`; `base_color(p, u)` gives what the pixel would have been. On every renderer. Uniform
  structs may hold structs on OpenGL too, and `shader()` takes a generic vertex function.
- `ui_text_field("Name", name)`: a line of text typed into a menu (letters and space type
  there instead of moving through the menu; long text shows its end); `without_last_char(s)`
  (a backspace that takes a whole UTF-8 character).
- A parameter's default value may use earlier parameters (`h: f64 = w`, `label = "w={w}"`).
- `loop k, mut v in m` (as `loop mut k, v in m`); `name = (...): ...` at the top level for a
  variable of a function type declared above gives it a new value (it was a second definition);
  `xs[-1]` and `s[-3..]` are errors pointing to `end` (they panicked when run); a warning for a
  division of whole-number literals that gives 0 (`3 / 4 * 100`).
- Web builds can call JavaScript: the build block's `js = "glue.js"` goes into the page and sets
  the program's `extern` functions on `sloppy.env` (`sloppy.text(p, n)` reads text).
- A union passed where a function has an overload for each of its members calls the one for
  what it holds (`loop mut m in mobs: m.step(dt)` with `step` for `Walker` and for `Flyer`; `mut`
  ones change it in place), and a field every member has is read from whichever it is (`m.pos`).
- A warning for a variable whose fields or elements are changed but whose value is never read:
  a copy changed for nothing (`if let e = enemies.find(...): e.hp -= 5`, `first = xs[0]` then
  `first.hp = 9`), the habit of languages where objects are shared.
- From a JavaScript web-game developer pass: `net.send` of text sends a WebSocket text message;
  a panic in a web game shows over the canvas; a web build warns about `sleep`; a multi-line
  lambda followed by more arguments (`f(():\n    a(), 5)`) works; `hex("#ff8000")` (CSS colors,
  with alpha as `#rrggbbaa`); `find_index`; messages for a keyword as a name (`build = ...`),
  `throw`, `export`, `delete`, `typeof`, `import {...} from`, `[a, b] = xs`, `[...xs]`,
  `Array<int>`, C's `for (;;)`, `x = null`, `Date.now()`, `clear("#ff0000")`, a file name where
  its bytes go (`load_texture("hero.png")`: `embed`), `sort` with a comparison (`sort_with`), and
  JavaScript's array and map methods (`every`, `some`, `at`, `shift`, `m.set`, `m.size`...).
- `loop mut x in xs` whose body adds, removes or replaces elements of xs is an error (they were
  visited or skipped as the array changed under the loop); `xs.retain((x): keep)` keeps some in
  place. Assigning to a field of a narrowed optional or union (`x.hp = 7` after `if x is Enemy`,
  for globals and fields) works (only `-=` and the like did), as does `x!.f = v`.
- `Atomic`: a number parallel code changes together (`atomic(0)`, `add`, `get`, `set`,
  `compare_swap`, `set_max`): counts of work done, a flag that stops the other threads.
- `sin` and `cos` of an `f32` (shader code) give an `f32`, computed with shorter polynomials
  (30% faster; the same f32 but for a last-bit difference in 1 of 10000).
- The software renderer is about 3 times faster in games with post effects (Rebound: 45 to 14
  ms a frame in a debug build, 29 to 9 in a release one): bloom's blur and the final composite
  work on its pixels directly, other full-screen passes call their fragment function per pixel
  without rasterizing a triangle, and clears copy instead of looping.
- 2D physics: `weld` (two bodies as one), `slider` (along a line, with limits and a motor: a
  piston, a lift) and `wheel` (a car's: sprung along its suspension, turning, with a motor);
  `joint_translation`; `set_motor` and `set_limits` work on sliders too.
- A web build warns where the program calls what does nothing in a browser (`net.udp`,
  `net.listen`, `tcp_connect`, `tcp_listen`: library functions marked `@no_web("why")`).
- `clip(pos, size)` shows 2D drawing only inside a rectangle until `no_clip()` (LÖVE's
  scissor; screen units, not moved by `translate` or `camera2d`; per render target and frame;
  3D is not clipped), on every renderer.
- `text_wrapped(s, pos, width, size, color, align)` draws text broken into lines at spaces, each
  to the left, centered or to the right (LÖVE's `printf`), and gives the height it took;
  `wrap_text` gives the lines and `text_height` how tall text is. `text_centered` centers each
  line of text with line breaks, `text_width` is that of the widest line, and it works before
  there is a window (it stopped the program with a shader error).
- A row or column of a `T[,]` goes where a `T[]` is expected (`argmax(m[0, ..])`, a function of
  the program's own).
- Matrix products are 6 to 7 times faster (no bounds checks inside; big ones are shared among
  the threads).
- `xs[mask]` and `xs[idxs]` pick elements, as in NumPy (a `bool[]` mask, an `int[]` of
  indexes: `xs[xs .> 0.5]`, `xs[argsort(xs)]`); `xs[mask] = v` and `xs[idxs] = vs` set them.
- `random()` outside parallel code gives the same numbers whether or not a parallel job ran
  (the threads' generators come from the seed, and the main thread uses its own while it helps
  with a job; the software renderer's jobs had moved Rebound's turrets). `x ^ 2.0` is `x * x`
  (3x faster for `xs .^ 2`). `xs * 2.0`, `xs + 1.0`, `xs < 2.0` and `xs ^ 2` on number arrays
  point to `.*`, `.+`, `.<` and `.^`.
- From a LÖVE-developer pass: `update = (dt):` with dt untyped works (the compiler panicked);
  `[Kind.a, .b]` takes the enum from its first element (also as a generic function's argument);
  an `if` choice in a string's braces (`"{if w: 'x' else: 'y'}"`); messages for `#xs`, `..` on
  text, `local`, `{x = 1}`, `~=`, `tostring`, `pairs`, `require`, an `if ... else` right after a
  comprehension's colon; a warning for `keypressed` and the other callbacks nothing calls.
- From a NumPy-user pass: `random()` in parallel code no longer races on one generator (each
  worker thread has its own; `rng(seed + k)` for the same numbers each run); `sum` of floats is
  pairwise (ten million 0.1s make 1000000.0, as NumPy's do); NaN sorts last and makes `max`,
  `min` and `median` NaN; `variance`, `percentile`, `quantile`, `argmax`, `argmin`, `argsort`,
  `cumsum`, `diff`, `prod`, `histogram`, `covariance`, `correlation`, `solve`, `inverse`, `det`,
  `trace`, `diag`, `outer`.
- Removing from a map takes constant time (it rebuilt the map: 10,000 removals from 100,000
  entries took 10 s; now under 1 ms): a removed entry stays in place, marked gone, until half
  are gone. Loops, `keys`, `values`, `len` and printing see only what is there; the debuggers'
  printers (gdb, lldb, Visual Studio) too. Maps are equal with the same keys and values, in any
  order (`==` compared their insides).
- `@cabi` functions called on threads C made (pthreads, a library's callbacks) can allocate:
  once one is called, the allocator tells threads apart by their stacks and gives C's a state
  of their own, taken in turns (several at once crashed).
- `x: T` for a struct with default field values starts with them (as `T()` would), and so does
  a field left out whose own struct has defaults; they were zero, unlike a map's new entries.
- TCP in `import net`: `tcp_connect` (waiting up to a timeout), `tcp_listen`, `tcp_accept`,
  `tcp_send`, `tcp_receive` (waiting up to `wait` for the first bytes), `tcp_closed`,
  `tcp_close`: for tools and servers speaking other programs' protocols (HTTP and the like).
- Maps are faster: a slot keeps half of its entry's hash, so other entries are passed over
  without reading them, and a new key is probed for once (5M int keys: inserting 0.66 s, was
  0.80; looking them up 0.22 s, was 0.31).
- Bytes and bits (lib/std/bytes.jo): `get_le`/`get_be` (and signed), `put_le`/`put_be`,
  `append_le`/`append_be` for numbers in byte arrays; `popcount`, `leading_zeros`,
  `trailing_zeros`, `rotate_left`/`rotate_right`, `byte_swap`; `bytes_from(p, n)` and
  `str_from_c(p)` for C's memory. `reserve` for maps.
- C: `@lib(NAME)` takes a constant; a function value given where C wants a callback says it
  must be a top-level `@cabi` function; `malloc`/`free`/`memcpy` get hints. LANGUAGE.md gains a
  Pointers part with a worked example (qsort with a callback, an out-parameter), what threads C
  makes may run, and how shifts count.
- A warning when `import x` takes a file beside the program while the library has a module x.
- `x == v` with `x: T?` and `v: T` for any T with `==` (it was int only; none is never equal).
- `ivec2(x, y)` and `ivec3` take ints (as `i32(x)` makes them).
- Messages for Godot habits: `extends`, `signal`, a function written inside a struct, `randf`,
  `Color`, `Vector3`, `deg2rad`, `Basis`, `xs.size()`; a warning when `_process`/`_ready` are
  defined and nothing calls them; a function of the wrong type names the parameter that differs.
- `sloppy check` checks `update` and `draw` against what the game loop calls.
- A program's own `insert`, `push`, `len` (and the other built-in array and string functions)
  with an array or string first are used for its calls, where they were ignored.
- `x as f64` between a whole number and a float is an error that says `f64(x)` converts
  (`as` kept the bits); `f64_bits`, `f64_from_bits`, `f32_bits`, `f32_from_bits` for the bits.
- C functions: a `str` parameter is passed as C's `char *` (the bytes, ending in a zero; it
  passed the string's header); an array parameter is an error pointing to `data(xs)`. What C's
  stdio holds (`printf`) is written out when the program ends (it was lost in a pipe or file).
- Regular expressions: `regex(pattern)`, then `s.find(r)`, `find_all`, `matches` (all of the
  text), `contains`, `replace` (with `$1`, or a function of the match), `split`. Groups,
  classes, `\d \w \s \b`, `^ $` at lines, counted, greedy and lazy repeats, `(?i)`; matching
  takes time in proportion to the text (no runaway backtracking), works on characters, and
  skips ahead to where a match can start (a search for a word in 4 MB: 37 ms; Python's: 95).
- A warning for `{hits / shots:.1%}` with whole numbers (the fraction is dropped before it is
  formatted).
- Map comprehensions: `{loop w in words: w: len(w)}` (with `if` filters and nested loops, as in
  brackets).
- `TextError`'s fields are `message`, `line` and `column`, as `JsonError`'s are.
- `{x=}` in a string shows `x=` and then the value (Python's debugging form); a `#` in a format
  puts `0x`, `0b` or `0o` before the digits (`{255:#06x}` is `0x00ff`).
- `a, b = xs` unpacks an array of exactly that many elements (2 to 4; another length panics):
  `key, value = line.split("=", 1)`.
- `words` and `split` with a one-byte separator are about twice as fast (44 MB of text: 8 million
  words in 0.41 s, was 0.78; Python's split takes 0.44).
- Dates: `now()` and `date(t)` give a `Date` (year, month, day, hour, minute, second,
  weekday, offset) in the computer's time zone or UTC, `unix_time()` is the wall clock,
  `unix_time(d)` goes back, `date_text`, `month_name`, `weekday_name`, `utc_offset`. Time zones
  come from the system's zone file (or TZ), with daylight saving time past its table from the
  POSIX rule; Windows asks the system, a web page the browser.
- Paths: `file_name`, `dir_name`, `extension`, `without_extension`, `join_path`;
  `is_symlink`.
- Messages for more habits from other languages: `(x) => x * 2`, `===`/`!==`, a C-style
  `loop i = 0; ...`, backtick strings, `try:`/`except:`, `null` for a missing value, `{x: 1}`
  as an object, `m.key` on a map, `console.log`, `Math.random()`, `set[str]`, `ljust`/`zfill`;
  calling a function on a value that may be none says to unwrap it; a binary file given as
  source says so.
- `assert(x + 1 == 4)` fails with its condition: `assertion failed: x + 1 == 4`.
- `split(s, sep, max)` (Python's maxsplit), `count(s, sub)`, `pad_start`/`pad_end`,
  `capitalize`, `max_by`/`min_by`.
- LANGUAGE.md: an operator precedence table; narrowing after panic and exit; loops over an
  array that changes inside them.
- `is` with a member of an optional union (`f() is A` where f gives `A | B | none`), and with a
  union of some of a union's members (`r is AB`, `type AB = A | B`), narrowing too; `x is A or
  x is B` narrows x to `A | B`.
- At the top level, a global declared after `if r == none: panic(...)` sees r narrowed
  (`s: str = r`), as a function's variables do.
- `sloppy check` checks the test blocks too (only `sloppy test` did).
- `x ^ -n` on integers truncates like `/` (`2 ^ -1 == 0`; `0 ^ -1` panics), where it gave 1.
- `{7:>05}` pads with zeros, as Python does (an alignment ignored the 0).
- `sort` and `sorted` compare with `<` directly instead of through a function value, copy runs
  already in order as they are, and sort largest-first by reversing around the ascending sort
  (still stable): 2 million ints sort in 295 ms in a release build (was 430; C's qsort: 295).
- An error inside a generic function the program defines is followed by notes for the calls
  that made it, innermost first, with the types it was made for
  (`a.jo:13:20: note: in summarize(xs: P[]), called here`).
- Fixed: `assert(ok, "x is {x}")` (a message with something in it) crashed in debug builds when
  `ok` was true.
- `print` and `write` to a file or a pipe are collected and written in large pieces (a million
  lines: 0.25 s, 12 times faster); to a terminal each line goes at once, in one write. Standard
  error, reading input, each frame of a game, `sleep` and the program's end write out what was
  collected first; `flush_output()` does it by hand. `is_terminal()` says where output goes.
- `is_dir(path)` and `file_size(path)`; `read_file` of a directory is none (it was "").
- `exit(code)` ends narrowing as `return` does (`if r is int: exit(r)`, then `r` is the rest).
- Errors: casting a union (`x as int` on an `int | str` gave its bits; `is` narrows), and
  `s as *u8` on a string or an array (it gave the header's address; `data(s)` is what C wants);
  hints for comparing a union with one of its members.
- `@noinline`: release builds call the function rather than copy it into its callers.
- Formats `{x:e}`, `{x:.3E}`, `{x:g}` (as Python's), and `d` and `s` accepted; a format the
  library does not know is an error (`{x:.3z}` printed the number as if it were not there).
- A `@cabi` function can be given straight to a C function's callback parameter.
- `"-" * 40` is forty dashes (it was the character code of `-` times 40), and `3 * "="` works
  as in Python. `find` and `find_byte` look at eight bytes at a time (about 4 times faster on
  long text).
- `sloppy test` runs each test in a process of its own (Linux, macOS): a failing one is reported
  and the rest still run, then "N passed, M failed" and exit status 1.
- Debuggers (`-g`) show the program's globals, top-level variables included; gdb's printer shows
  an empty string as `""` (it failed with a Python error) and keeps to `print elements`.
- Release builds divide by a constant with a multiply (6.6 times faster histogram binning), and
  a loop over a string's bytes by index has no bounds checks, as one over an array has.
- A `match` statement on an enum or a union names each variant or has `_:`, as a match giving
  a value did (the language reference said so; a state added later is not left out quietly).
- Messages for habits from Unity and C#: `new T(...)`, `switch`, `yield`, `x?.f`,
  `struct B(A)`, a field read from a union of structs, a library module used without `import`.

Games:
- Physics: bodies joined by a joint no longer collide with each other (2D and 3D, as in Box2D),
  and 2D pins and rods take out their stretch from the positions after each step instead of by
  extra speed: a heavy weight on a chain of light links swings and stays on it (the last link,
  overlapping the weight, pushed it away and the chain flew apart, up to 1e13 px).
- `Animator`: plays a model's animations by name (`anim.play(robot, "Run")`, again: it goes
  on), fades from one to the next, plays one once (`finished`), `passed(t)` for events such as
  footsteps, and `pose(...)` to draw with.
- Physics: a sensor keeps reporting a body that falls asleep inside it, and does not wake it
  (2D and 3D; its contact vanished, and came back as new when it woke). `overlap_sphere`,
  `overlap_box` and `w.overlaps(character)`: the bodies, sensors too, in a shape or around a
  character (trigger zones, pickups); in 2D `overlap_circle` and `overlap_box`. A character on a moving platform is carried along and
  turned with it (`standing_on`); only lifts carried it.
- `move_toward` for numbers and vec3 (it was vec2 only); `OrbitCamera.drag_left = false` leaves
  the left button to the game; `?stats` in a page's address shows the overlay (only
  `?SLOPPY_STATS` did); docs: cylinder_mesh stands on its base, physics3d's `ground`, rays pass
  through sensors, fast bodies can pass through thin walls (no continuous collision yet).
- `show_cursor(false)` hides the mouse pointer over the window while it still moves (a
  crosshair drawn by the game); with `mouse_lock` the two keep track of each other (Linux X11
  and Wayland, Windows, macOS, the web).
- `tile_layer` keeps rows of spaces (open sky above a level); only the empty line after the
  opening quote and the closing quote's line are left out. Rows of spaces at the top were
  dropped, moving the tiles up against positions read from the same text.
- Screenshot runs (`SLOPPY_SCREENSHOT`) ignore the desktop's keys, mouse and typing, so they
  are the same each time on a machine with a display; only `SLOPPY_INPUT` gives them input.
- 3D particles: `Particles3D` with `emit` (in a cone around a direction), `update` and `draw`
  (glowing sparks that add up, or blended smoke and dust), soft dots facing the camera.
- `time_scale(s)`: update gets dt times s (slow motion, 0 pauses the game while it still
  draws and takes input); `frame_time()` is the scaled dt.
- Audio fades: `fade_volume(id, v, seconds)`, `fade_out(id, seconds)` (stops at the end) and
  `crossfade(old, sound_or_music, seconds)` from one loop or song to the next.
- Fixed: `set_fixed_rotation` did not keep spheres, capsules (3D) and circles (2D) from turning
  when they slid with friction; such a body now never turns, whatever hits it.
- `screen_ray(mouse_pos())`: the ray from the 3D camera through a point on the screen, for
  picking with a raycast. `angle_difference`, `turn_toward` and `approach_angle` turn the
  short way round. `find_animation` says (once) when a model has no clip of that name, and
  which it has.
- `SLOPPY_INPUT`'s mouse moves count as the pointer moving (`mouse_delta`, drags, mouse look).
- The 3D reference says which way things face (y up; a turn about y takes +z toward +x; glTF
  models face +z), and START.md how Unity's and Godot's ideas map to Sloppy's.
- Gamepads on macOS, through Apple's GameController framework (Xbox, PlayStation, Switch Pro
  and MFi controllers), with the same layout and functions as elsewhere.

Shipping:
- `sloppy build --target macos -o Game.app` makes an app bundle: the program, an Info.plist
  (its name in the Dock and the menu bar) and the build block's icon, signed (ad hoc) as a whole.

## 0.11.0

Games:
- Physics: limits and motors on 2D pins and 3D hinges (`lower`, `upper`, `motor_speed`,
  `max_torque`; `set_motor`, `set_limits`, `joint_angle`): doors that stop, wheels that drive,
  elbows that bend one way. Joints are solved more times each step, so chains and limits hold
  stiffer.
- 2D physics: `w.circle_cast(a, b, radius)`, the same in 2D.
- Physics: a body's handle is not the next body's when one is removed and another takes its place
  (it was: a stale handle moved the new body). Using a removed body's handle panics, `w.alive(b)`
  says false; a removed joint's (or one whose body went) does nothing, and `w.joint_alive(j)`
  says so.
- 3D physics: `w.sphere_cast(a, b, radius)`, a ray with thickness: where a ball moved from a to b
  first touches something (thick bullets, a camera kept out of walls, the ground under feet).
- Netplay: web pages in a rollback room connect straight to each other with WebRTC; their
  packets then go as over UDP (unordered, never resent, never held up behind a lost one) instead
  of through the relay's WebSockets. The relay passes on how they connect; a STUN server
  (`join_relay(..., stun = ...)`) finds their addresses; `s.direct(p)` says which players are
  reached straight. Pages that cannot reach each other keep to the relay.
- Netplay: `s.ping(p)` and a client's `c.ping`, the round trip in milliseconds (examples/duel and
  examples/arena show it).
- `world_to_screen(p)`: where a 3D point appears on the screen (none behind the camera), for names
  and health bars over heads; in 2D, where a world position appears under the camera.
- Fixed: 3D drawn after 2D in the same frame (a label drawn after each enemy) covered what was
  drawn before with the sky; only the last 3D drawn showed. Each later batch now goes over the
  earlier ones, and their shadows stay.
- `ui_choice("Level", ["forest", "cave", "tower"], level)`: one of several, in a menu.
- The software renderer draws small meshes on one thread: waking the others for each
  `draw_mesh` cost more than it saved (40 small cubes a frame: 10 times faster; Breakwater: twice).
- `ui_slider` moves by whole steps (0.8, less two steps, is 0.6, not 0.6000000000000001).
  `master_volume()` says what it was set to.
- `capsule_mesh(radius, height)`: the shape of physics3d's capsules and characters.
- `draw_line3d(a, b, color)` and `draw_grid3d()`: lines and a ground grid in 3D, for seeing paths,
  rays and distances while making a game.
- `random_direction()` (and `random_direction_3d()`), `random_point(low, high)`,
  `random_in_circle(center, radius)` and `random_color()`.
- `SLOPPY_INPUT` scripts the mouse too: `3:mouse_left+`, `2:mouse=400x300`; an item it cannot
  read is reported instead of ignored.
- Physics (2D and 3D): bodies at rest go to sleep, with all they touch, and are left out of each
  step until something touches, pushes or moves them, or what they rest on goes (`w.sleeping(b)`;
  `World(sleep = false)` keeps all awake). A settled pile of 200 boxes steps 15 times faster.

Language and library:
- `random()` differs from run to run: it starts from the clock (it always started from the same
  seed). `seed_random(n)` makes the numbers the same every run, as do `SLOPPY_SEED=n` and screenshot
  runs (`SLOPPY_SCREENSHOT`).
- Fixed: `xs[f(i)].v += d`, a vector (or a type with its own operators) at an index that is a
  call, failed to compile ("invalid expression"); the index is now computed once.
- `chr(c)` is the character with code point c, as in Python (`chr(233)` is "é"; it was one byte,
  which made text typed into a web page or a Windows console wrong past ASCII); `byte_str(b)` is a
  one-byte string. `split(s, "")` gives characters, not bytes. The language reference has a part on
  text: bytes, characters, and how wide text is drawn.
- `mut` in combined loops: `loop i in 0.. and mut e in enemies: e.hp -= i` changes the elements
  themselves while counting.
- `read_line()` reads a line typed in (or piped in), none when the input has ended, and
  `read_stdin()` all of it; `read_file("/dev/stdin")` reads a pipe. `input`, `raw_input` and
  `readline` point to `read_line`.
- `random_item(xs)` and `shuffle(xs)` (and `r.next_item(xs)`, `r.shuffle(xs)` with an `Rng`);
  `choice`, `randint` and `uniform` point to them. `draw_cube`, `draw_sphere` and `light` point to
  what draws them.
- `to_json(value)` and `from_json[T](text)` for any value: structs as objects by field name
  (fields left out keep their defaults, unknown ones are skipped), arrays, tuples and vectors as
  lists, maps, optionals as null, enums by name. `csv_rows(text)` and `to_csv(rows)` read and
  write CSV (quoted fields too). `median`, `std_dev`, `mean` of ints, `unique` and `group_by`.
- `round` is right for 0.49999999999999994 (it gave 1.0) and says how it rounds halves (away
  from zero; Python's goes to the even one).
- `pow` is within an ulp (fdlibm's; it was exp(y * log(x)), several ulps off for big results):
  `pow(2.0, 0.5) == sqrt(2.0)`.
- Sorting keeps equal elements in their order (sort by name, then by score, and the names stay in
  order within a score), and takes `descending = true`; `sorted_by(xs, key)` is a sorted copy.
- Tuples compare element by element (`sorted` of `(score, name)` pairs; `max`, `<`). `>`, `<=`
  and `>=` come from a struct's `<` (they were errors without their own definitions).
- `loop x in xs: if x > 0: n += 1` on one line: an `if` after a colon on the same line is the
  statement (it was an if expression, wanting an else).
- `split(s)` splits at spaces, as `words(s)` does; `tween(0, 10, 0.5)` goes through the
  fractions (with whole numbers it gave an int tween).
- `first(xs, n)` and `last(xs, n)`: the first or last n, or all when there are fewer.

Errors and hints:
- A warning for `s[0] + "!"`: it adds a byte and a character's code, not text.
- Comparing an optional with `none` narrows it, as `is` does: after `if x == none: return`, or
  inside `if x != none:` (and `x != none and x > 0`), `x` is its value. `x is not T` is
  `not (x is T)`. `x!` on a variable known to have its value is that value.
- Raw strings take either quote: `r'{"a": 1}'`. A string whose braces hold only a string
  (`'{"a": 1}'`, meant as JSON) is an error that says how to write braces; an unterminated
  interpolation and a bad one say so too.
- `int("5")` is an error (it was 53, the character's code): `to_int("5")` reads the number.
  (`int('5')` in single quotes, as character arithmetic writes it, is still the code.)
- A function that calls itself without its result type written (`fact = (n: int): ... fact(n - 1)`)
  says to write it, instead of "operator * is not defined for int and void".
- Assigning a global declared below the function is an error (it was a warning): a global
  added further down the file would quietly change what the function does.
- Hints for `x if c else y` in arguments, `n // 2`, `xs.map(str)`, `sort(key = ...)`,
  `circle(100, 100, ...)` (a position is one vec2), `draw_text`, `draw_rect`, `.copy()`; the
  panic for `xs[-1]` mentions `xs[end]`; `max`, `min`, `first` and `last` of an empty array say so.
- A warning for `hits / shots * 100.0` and other divisions of whole numbers that become floats
  (the fraction is gone before: 3 / 4 is 0).
- Hints for Python's `xs[:2]`, `a if c else b`, `if xs:` and `if n:`, for `score += 0.5` with an
  int score (make it `score = 0.0`), and for a color (vec4) given where a vec3 is wanted (`.rgb`).
- Comparing an optional with a value (`env("X") != ""`) says how: `(x ?? default) == value`
  or `if let`.
- The REPL's `:type f` of a function shows its versions and their notes.
- A struct's function field taking `self` says that structs have no methods and how to write one;
  an indentation error in a file that mixes tabs and spaces says so.
- Key names from other libraries (`.esc`, `.return`, `.left_ctrl`, `.left_arrow`) say which variant is
  meant (`.escape`, `.enter`, `.ctrl`, `.left`).

Compiling:
- The library's functions are read only when a program uses them (the lexer passes over their
  bodies): building an empty program takes 37% less work, small games 2 to 5% less, which more
  than pays for the library's growth in this release.

Shipping:
- `--target wasm -o game.zip` (for itch.io) deflates the page: a third of the size.
- `can_quit()` is false in a web page, where `quit()` cannot close anything; the arcade
  template's title menu leaves its Quit button out there.
- A macOS build shows the build block's icon in the Dock.
- `SLOPPY_INPUT` works in web pages too (`page.html?SLOPPY_INPUT=5:space+`), types letters,
  digits and spaces it presses into `text_input()`, and takes `9:text=ACE`.
- `--help`, `sloppy new` and START.md name every target; START.md says what a macOS build needs
  on a Mac, and what a Windows build's `.pdb` is.

Editor:
- The language server reads what has arrived before answering: a request the editor cancelled
  since is answered "cancelled", and one about a document changed since "content modified", so
  typing fast in a big program no longer queues up checks of old text.

Docs:
- The tutorial, the templates (`sloppy new`) and the library's examples leave out the `f32(...)`
  they did not need: f32 and f64 mix by themselves (`pos += input_axis() * 400 * dt`).
- The library reference lists each struct's fields and each enum's variants (`Key`'s names), and
  its headings are where they belong; `tanh` is with the math.
- `SLOPPY_INPUT` is described in full; enum matches, and that `loop c in s` gives bytes, are in
  the language reference; examples are linked on GitHub (the release does not include them).

## 0.10.0

Language:
- **Error messages that say what to write.** Habits from other languages get Sloppy's way
  instead of "expected end of statement": `def`, `fn`, `class`, `for`, `while`, `elif`, `var`,
  `let mut`, `:=`, `&&`, `||`, `!`, `i++`, `**`, `x => ...`, `lambda`, `c ? a : b`, braces, `//`
  comments, f-strings, `print "x"`, `len xs`, a missing `,` or `:`. Names from them get Sloppy's
  (`True`, `None`, `float`, `string`, `.append`, `.length`, `strip`, `parseInt`...), and the
  editor's quick fixes change them. A call that does not fit shows the function's parameters
  and the first argument that is wrong (`circle(100, 100, 20, RED)` is about `center`); with the
  program's own function and the library's of the same name, the program's is the one meant. A
  name used after its block ended says where it was made; `x(1)` with a variable `x`, `xs.len`
  without `()`, `p.hp` on a `P?`, `"n=" + n`, `0 < x < 10`, `[0] * 5`, `[0.0..1.0)`, `if v:` on
  an optional, `int("42")`, `key_down("space")` and `.left_arrow`, `x = "one"` after `x = 1`, a
  match without some variants (they are named), a wrong `update` or `draw` (reported there, not
  in the library) each say what to do.
- An error inside a library function made for the program's types (`sort` of structs without
  `<`, `max` of them) is reported at the program's call, with the library's line in parentheses
  and, for a struct without the operator, how to define it.
- New errors: `-> void` is kept (a function that says so and returns a value is an error; it
  used to return the value); assigning a constant (inside a function this made a variable that
  hid it); top-level code reading a global above the line that gives it its value (it was
  zero); a function named as a statement without being called (`update` for `update()`).
- Fixed: `a[f()]` where `f` grows the global array `a` read freed memory (the index is now
  evaluated first); an `if let` whose branches are statements, at the end of a function, was
  taken for the function's value.
- A warning for `s.trim()`, `xs.sorted()`, `normalize(v)` and the library's other functions
  that give a new value, called as a statement (it does nothing; `s = s.trim()` keeps it).
- A warning for colors written from 0 to 255 (`rgb(255, 128, 0)`; colors go from 0 to 1).
- Errors in an interpolation inside a string inside an interpolation point at the right place.
- `import name` in a file called name.jo is the library's module, not the file itself.

Tools:
- `sloppy run game.jo` runs a program, as `sloppy game.jo` does; a mistyped command says which
  one was meant (`sloppy bulid`). Panics name operators in the call stack (`[] (indexing)`, not
  `XX`), a missing map key says how to ask for one that may be missing, and a slice out of
  bounds shows the range as `[a..b)`.
- **Variables in debuggers on Windows**: `sloppy build -g` puts the variables and their types in
  the PDB (CodeView: S_LOCAL records with where each is, type records with their hashes), so
  Visual Studio, WinDbg, cdb and VS Code's C/C++ debugger show every frame's variables.
  `lib/debug/sloppy.natvis` shows strings as text, arrays and maps as their elements and
  optionals as their value or `none`; VS Code's F5 loads it. A function that saves registers
  now says where in its unwind codes (`.pdata`), so callers' variables held in them are right
  too. A program that panics with a debugger attached stops there. `tools/dbgtest.py` checks
  what cdb shows on Windows.
- `sloppy new <dir> platformer`: a 2D platformer to start from (a level written as text,
  slopes, platforms to jump up through, coins, a camera that follows), also in the gallery and
  the playground.

Games:
- **2D physics** (`import physics`): rigid bodies (circles, boxes, convex polygons) that
  collide, bounce, slide and stack, with friction, bounciness, density, damping and collision
  layers; `.fixed` and `.moving` bodies (floors, platforms); joints: pins, rods, ropes and
  springs, and dragging with the mouse; contacts after each step (new ones, how hard), sensors,
  raycasts, bodies at a point, a debug drawing. Pixels with y down, as drawing. Stepping is
  deterministic (a fixed internal step and order), for replays and rollback. examples/physics.jo
  (in the gallery and the playground): a pyramid, a bridge of planks, a wrecking ball.
- **3D physics** (`import physics3d`): rigid bodies (spheres, boxes, capsules) that collide,
  roll, slide and stack (box against box by separating axes and clipping, so piles and pyramids
  stand), a level's triangles (`add_mesh`, `physics3d.triangles(model_data)`, kept in a tree of
  boxes), joints (ball, hinge, rod, rope, spring), contacts, rays (bodies and triangles), and a
  character controller (`w.character`, `w.walk`): a capsule that walks up slopes and steps,
  slides down steeper slopes, stops at walls, keeps to the ground going down, jumps, and
  shoves dynamic bodies out of its way (a heavy one stops it).
  Deterministic stepping. examples/physics3d.jo: a yard to walk around and throw balls in.
  `sloppy new <dir> 3d` walks with it (steps, slopes, jumping), and its crates are knocked about
  by shots.
- **Rollback netplay** (`import netplay`): players on different machines play one game as if it
  ran on each alone. Only inputs travel; a missing remote input is predicted (the last one,
  repeated), and when the real one differs the game goes back and plays the ticks since again.
  Input delay, waiting when too far ahead, slowing down when ahead of the other's clock,
  inputs resent until acknowledged (loss is fine), hashes of confirmed ticks to catch
  machines whose games differ (`s.desync`), simulated latency, jitter and loss (`s.lag`, and
  `netplay.Link` for two sessions in one program). Over UDP (`s.udp`) or any transport
  (`s.outgoing()`, `s.receive(bytes)`), and through a relay over WebSockets, the way web pages
  play (`netplay.relay(port)` in a native program, which may itself be a player;
  `s.join_relay(host, port, room)`). examples/duel: two ships, over a LAN, in two windows, or
  with a web page.
- **Client and server netcode** (`netplay.server`, `netplay.client`): an authoritative server
  over WebSockets (native and web clients); the client's own inputs applied at once
  (prediction) and again on each world from the server that has not answered them yet
  (reconciliation); others drawn between two worlds a few ticks in the past (`c.view()`);
  lag compensation (`apply` gets the world the player was seeing). examples/arena: any number
  of players with lasers; tested with a web page's client in Chromium.
- **UDP** in `net`: `net.udp(port)`, `net.udp_send`, `net.udp_receive` (Linux, macOS, Windows).
- `net.receive(peers)` and `net.receive_server()`: the events of some peers only, for parts of a
  program that each have peers of their own.
- **Saving any value**: `save_value("settings", settings)` and `load_value("settings",
  Settings())` keep a value as text; `to_text(x)` and `from_text[T](text)` (a `T` or a
  `TextError` with the line and column) do it with a string. The text is what print shows
  (`Settings(volume=0.8, keys={"jump": 32}, mode=hard)`); fields go by name, so a field added
  since keeps its default and one removed is skipped, and saves from an older version still
  load. Numbers, strings, arrays, maps, optionals, tuples, structs, enums, unions and vectors.
- **GPU time in the frame statistics**: through Vulkan, the overlay (`show_stats()`,
  `SLOPPY_STATS=1` or `log`) shows the GPU's time for the frame and for each zone, from
  timestamps among the frame's commands; the 3D scene, its shadows and post-processing are zones
  of their own.
- **Slopes and one-way platforms in tilemaps**: `set_tile_shape(map, id, shape)` with
  `.platform` (landed on from above, passed through from below and the sides), `.slope(left,
  right)` (a floor rising or falling across the tile: `.slope(0, 1)`, gentle ones over two
  tiles), `.empty` or `.solid` (every tile, until set). `tilemap_move` walks a box up and down
  slopes, keeping it on the floor going down, and drops it through platforms with `drop =
  true`. In Tiled, a tile's custom property `shape` (`platform`, `slope 0 1`...).
- **Tweens**: `tween(from, to, seconds, ease)` for numbers, positions and colors, with `delay`
  and `once`, `repeat` or `pingpong`; `update`, `value`, `done`, `restart`, `retarget`. More
  easing curves: `linear`, `ease_in`, cubic, sine, back, `ease_out_elastic`, `ease_out_bounce`.

Docs:
- **Playing over a network** (docs/MULTIPLAYER.md, on the site): messages, rollback or a
  server and which fits a game, keeping a tick the same on every machine, ticks apart from
  frames, trying it on one machine, web pages.

## 0.9.0

Tools:
- **Packages**: `name = package("git URL" [, "tag, branch or commit"])` (or a directory) in the
  build block; `import name` loads the package's main file, `import 'name/file.jo'` another. The
  first build pins each to a commit in `sloppy.lock` beside the program and fetches it once,
  with git, into a cache, so builds after are the same and need no network. `sloppy add <url>`
  writes the line and fetches it. A package's own packages come along.
- **An examples gallery** on the website (sloppy-lang.org/examples): each game, example and
  `sloppy new` template, with its picture, to play in the browser or change in the playground.
- `run_program(program, args)`: run a program, wait for it, its exit code and output.
- **Variables in debuggers**: `sloppy build -g` (Linux on x86-64 and arm64, macOS) adds every function's
  parameters and locals with their types and where they are while it runs, and how each frame
  is made (`.debug_frame`), so gdb and lldb show the variables of every frame on the stack. A
  variable of a `-g` build lives on to the end of its function and stays where calls keep it.
  `lib/debug` has printers for gdb and lldb: strings as text, arrays and maps as their
  elements, optionals as their value or `none`, an enum with fields as its variant. In VS Code,
  F5 (**Sloppy: Debug File**) builds with `-g` and debugs through CodeLLDB or the C/C++
  extension, stopping where the program panics. `tools/dbgtest.py` checks what gdb and lldb
  show; the fuzzer also compares `-g` builds.
- **Quick fixes** (the language server's code actions, Ctrl+. in VS Code) for errors that say
  what to change: a misspelled name ("did you mean"), `loop mut` for a loop variable changed, a
  parameter changed made `mut`, a number of another type converted (or `2.0` written `2`).

Games:
- **Networking**: `import net`, then `net.listen(port)` (a server), `net.connect(host, port)`,
  `net.send(peer, msg)`, `net.send_all(msg)` and `net.receive()` each frame (peers joining and
  leaving, their messages, whole and in order). Over WebSockets: a web page and native programs
  play together, a native program being the server; on Linux, macOS, Windows and in browsers.
  examples/netpong: Pong for two over the network. `tools/nettest.py` checks a server and
  clients (and a web page's client, in a browser) in CI.
- A camera that follows (`follow(cam, target, dt, speed, deadzone)`) and a screen shake
  (`Shake`: `add` trauma, `update`, `offset`); sounds from a place (`play_at` in 2D, from a
  listener, and in 3D, from the camera; `move_sound` for one playing; `set_pan`).
- **Zones in the frame statistics**: `zone("physics")` ... `zone_end()` (or `zone("physics", f)`)
  times a part of the frame; the overlay (`show_stats()`, SLOPPY_STATS=1) lists each zone,
  nested, with its average and longest time over the last frames, and SLOPPY_STATS=log prints
  them. `update` and `draw` are zones already. Off, a zone costs a check.

Errors:
- An argument of the wrong type is pointed at, not the call.
- A function's final expression has its own line in backtraces and debuggers.

## 0.8.1

Fixed:
- The library's 3D example called `sun()` with the direction its light goes; it takes the
  direction toward the sun (now said where it is defined).
- The software renderer drew a faint box behind small text (16 px and less).

Faster:
- **arm64 code keeps values in registers** (macOS and Linux arm64): linear-scan allocation over
  the same lifetimes as on x86-64, callee-saved registers for values living across calls, x0-x7
  for those that live between calls; comparisons branch on the flags, constant operands are
  immediates, float constants are read from a literal pool. Under emulation, the compiler
  compiles itself in 8.5 s instead of 13.2 s, and is 4.4 MB instead of 6.6 MB.

Tools:
- **`sloppy fmt`**: code laid out one way: blocks indented by four spaces, one space around
  binary operators and after commas and colons, none inside brackets; line breaks, strings and
  comments stay (a comment after code keeps its column). Only spaces change, and only where
  the compiler reads the same tokens afterwards (the spaces it pays attention to, as in
  `[a -b]` and `x xor= 1`, included), else the file is left alone. `--check` lists what would
  change; `-` formats standard input. The language server formats (`textDocument/formatting`),
  and the VS Code extension formats on save.
- **`sloppy new <directory> [kind]`**: a project to start from, which runs as it is: `game` (the
  smallest: a window, update and draw), `arcade` (a 2D arcade game: a title menu, a score, a best
  score kept, sounds, particles, a pause menu), `3d` (first person: mouse look, walking and
  jumping among crates, shooting orbs) or `program` (for the terminal, with a test).
- Language server: symbols across the workspace's files (VS Code's Ctrl+T). The extension:
  **Sloppy: New Project** (`sloppy new` from the command palette).
- `tools/fuzz.py --arm64`: each random program also built for arm64 and run under qemu (each
  night in CI).

## 0.8.0

Platforms:
- **The interactive prompt and `sloppy watch` on macOS and Linux arm64.** The prompt compiles
  each input with the arm64 code generator, linked to the running session (far calls through
  veneers). On macOS the inputs' code goes into MAP_JIT memory (Apple silicon runs code made at
  run time only from there), the session starts without address space randomization (as
  debuggers start programs) so it is where its code was linked, and C functions an input uses
  for the first time are found when first called. A game run by `sloppy watch` on macOS keeps all
  its code in such a region, put there at start by a loader in its executable (a signed page
  cannot be patched), and takes patches through a copier outside it; files are watched by when
  they were last written. Every test of both runs on GitHub's arm64 Linux and macOS runners.
- `__code_sync(p, n)` for machine code written at run time (arm64: the caches).

Fixed:
- arm64: the prompt's jump buffer was too small for arm64's `__setjmp` (168 bytes), which wrote
  past it into the heap.
- macOS: a stack overflow in the prompt's input, or in anything running in a copy made by fork,
  killed it without a word (the copy's thread had no alternate signal stack).
- An error message about a type made of aliases of aliases (`(F, F) -> int` with
  `F = (G, G) -> int`...) took exponential time: type names are cut short past 150 parts.

Tools:
- CI checks compile speed against the commit before (`tools/speedcheck.py`: instructions
  counted, debug and release, the compiler, bench/big.jo and the games; above 1% fails).
- The fuzzers run each night with new seeds (.github/workflows/nightly.yml): programs built four
  ways, broken programs, GPU compute functions and fragment shaders on Mesa.

## 0.7.1

Editor (the extension is 0.4.0, now on the VS Code Marketplace and Open VSX both, published by
each release):
- Names are coloured by what they are: the language server sends semantic tokens (variables,
  parameters, fields, functions, structs, enums and their members, modules, constants as
  read-only, the standard library's names), and the grammar colours names before it answers.
- Fixed: inlay hints repeated (`x: int: int: int`) in a file whose program had errors; the
  brackets of `[a..b)` and `(a..b]` marked as unmatched; `(a..b]` running on into the next lines.
- Rename: an alias (`from m import x as y`) renames its binding and its uses; renaming to a
  keyword, or to a name that would change what other names mean, is refused; uses in open files
  that import the file are renamed too (and found by Find References).
- Names with non-ASCII letters work in every feature; signature help, hover and completion read
  strings as the compiler does; the outline finds `f=(x: int)` and multi-line signatures, and
  nothing inside strings; doc comments above `@attributes` show on hover; a generic function's
  hints only where all its instances agree.
- Files changed on disk (not in the editor) are checked again; closing a file keeps the errors
  other open files have for the files they share; new unsaved files get the language features.
- The extension: a server that fails to start no longer leaves requests waiting; restarting
  cannot start two servers; errors from an older version of a file are dropped; Run and Test stop
  when saving fails; Install Sloppy works on Linux arm64 and macOS too.
- Highlighting: octal numbers, `<<` and `<<=`, `ivec3`/`ivec4`, `f[int](x)`, interpolations as
  code; indentation after a line ending in `:` with a `#` in a string.

macOS: OpenGL at a Retina screen's full resolution (window sizes and the pointer in pixels, the
scale followed as the window moves between screens).

## 0.7.0

Platforms:
- **macOS on Apple Silicon** (`--target macos`, the default when the compiler runs on a Mac;
  the installer sets it up as on Linux, with no Xcode): Mach-O executables written by the
  compiler itself, with dyld binding the C functions they use and an ad hoc code signature, so
  they can be made on Linux too. The library's system calls go through libSystem; threads
  (`parallel_map` and the rest) are pthreads. Games open a Cocoa window (keyboard, mouse, wheel,
  mouse look, clipboard, fullscreen), draw with OpenGL 4.1 (or the software renderer) and play
  sound through AudioQueue. Every test and render test passes on a Mac, the compiler compiles
  itself there to the same bytes, and the language server works; CI runs all of it on a GitHub
  macOS runner, with a game on its screen. Not yet: Metal, Retina resolution (windows are drawn
  at one pixel per point), the interactive prompt and `sloppy watch`.
- **Linux on arm64** (`--target linux-arm64`, the default when the compiler runs on arm64; the
  installer has it too): a new code generator (compiler/arm64.jo), x86-64 system call numbers
  translated for arm64, C libraries loaded through arm64's ld.so, crash backtraces from arm64's
  registers. Every test passes there, and the compiler compiles itself on arm64 to the same
  bytes; CI runs the tests on an arm64 machine. Not yet: register allocation (values live in the
  frame, so the code is slower), the interactive prompt and `sloppy watch`.
- `ARCH` (`"x86_64"`, `"arm64"` or `"wasm32"`) beside `TARGET` (now also `"macos"`), for `when`.
- `@variadic(n)` on an `extern`: a C function with n fixed parameters, then C's `...` (macOS
  passes the others on the stack).

Graphics:
- `ivec3` and `ivec4` (i32 vectors, as `ivec2`), and compute functions over a 3D grid:
  `f(id: ivec3, params)` with `dispatch(compute(f), ivec3(w, h, d), params)` (groups of 4 by 4 by
  4 on the GPU).
- Shaders on OpenGL and the web: integer `+ - *` wrap on overflow as on the CPU (they are
  written through unsigned numbers; NVIDIA's GLSL compiler assumed signed results never
  overflow and simplified hash-like code wrongly). Found by tools/gpufuzz.py.
- Shaders: the smallest integer `/ -1` (and `% -1`) and `abs` of the smallest integer give
  what the CPU gives (itself, 0, itself); GLSL and SPIR-V leave them undefined, and Intel's
  OpenGL driver gave other values. Found by tools/gpufuzz.py on an Intel UHD 620, where every
  test and render test now passes with Vulkan and OpenGL.
- Web games take touch: the first finger is the mouse with its left button held, so dragging
  moves it (Rebound's shield follows a finger; before, only the first touch registered), and the
  page no longer scrolls or zooms under the game.

Docs:
- A new page, **Graphics and the GPU** (docs/GRAPHICS.md): the four renderers and when each
  runs, how shader functions reach each of them, what is the same and what differs, the three
  ways of computing on the GPU, and the switches for choosing and troubleshooting.

## 0.6.0

Graphics:
- **Vulkan.** Games draw through Vulkan 1.3 on Linux and Windows where the driver has it
  (OpenGL otherwise, or with `SLOPPY_VULKAN=0`), set up as current GPUs work best (after Mason
  Remaley's mr_gpu): every texture in one bindless array, buffers read by address, vertices
  fetched by the shader, dynamic rendering, per-frame upload memory, memory in large blocks.
  Frames are the same as with OpenGL; the CPU's time per frame is lower (Breakwater: 2.0 ms
  instead of 2.8). `SLOPPY_VK_VALIDATE=1` turns on the Khronos validation layer.
- The compiler turns shader functions into SPIR-V itself (as well as GLSL), so no shader
  compiler is needed; tools/spirvtest.py checks every module.
- Pipelines are kept between runs (a cache per program in `~/.cache/sloppy`, checked against
  the device and a hash): Breakwater's take 1-10 ms to make at start instead of 70 on NVIDIA.
  `SLOPPY_VK_PIPELINE_CACHE=0` leaves it out.
- **GPU buffers and compute functions** (lib/game/gpubuffer.jo): `gpu_buffer(xs)` keeps an array
  of plain data (numbers, bools, vectors and structs of them) on the GPU; a compute function
  `f(id: int, params)`, written in Sloppy, runs once per element with
  `dispatch(compute(f), n, params)`, reading and writing buffers by index (`u.bugs[id] = b`,
  `u.bugs[id].pos += v`), with atomics (`atomic_add`, `atomic_min`, `atomic_compare_exchange`...).
  Over a grid, `f(id: ivec2, params)` runs once per cell: `dispatch(k, ivec2(w, h), params)`.
  Shaders read buffers among their uniforms; buffers can be a mesh's vertices (`gpu_mesh`) or a
  draw's instances; `draw_indirect` draws as many as a compute function decided (`DrawArgs`),
  and `draw_indirect_count` takes how many draws there are from a buffer too. Compute
  functions can read textures. Barriers are automatic. Without Vulkan, buffers are CPU memory
  and compute functions run on every core, so the same program works with OpenGL, the software
  renderer and on the web.
- Subgroup operations in compute functions (`subgroup_add`, `subgroup_inclusive_add`,
  `subgroup_exclusive_add`, `subgroup_min`, `subgroup_max`, `subgroup_and/or/xor`,
  `subgroup_any/all`, `subgroup_elect`, `subgroup_broadcast_first`, `subgroup_size`): across the
  invocations the GPU runs together (32 on NVIDIA), 1 at a time on the CPU, so programs written
  for any size give the same results everywhere.
- GPU arrays run as Vulkan compute programs (with no window too), their `sum`, `min` and `max`
  on the GPU as with OpenGL.
- Shaders and compute functions follow the CPU's rules for numbers: unsigned division,
  remainders, shifts, comparisons, `min`, `max` and `clamp`; narrow integer types wrapping (`abs`
  too); float to integer conversions saturating; shifts by 32 or more; every compound
  assignment (`%=`, `>>=`, `and=`...) with its target and indexes computed once, before the
  right side; `ivec2(vec2(...))` converting each component; `i32(bool)`. (GPU arithmetic stays
  32-bit.)
- Arrays of arrays (`f32[2][3]`) work in shaders on OpenGL and the web (GLSL ES has none: they
  are kept in structs there). `fwidth()` in fragment shaders.
- Fixes: `-(-1.5)` in a shader broke GLSL (it read `--`); `mat4` takes integer vectors among
  its parts; a texture deleted, made again or given other sampling after a draw that uses it no
  longer changes that draw, and things released between frames wait for the frame that may
  still use them; a user struct named Texture is plain data.

Language:
- Type arguments at a call: `zero[int]()`, `gpu_buffer[Bug](100)`, `empty[str[]]()` (`T[]`
  written inside the brackets is the array type).
- `b[i].f = v` and `b[i].f += v` for types defining `[]` and `[]=` (a GpuBuffer, in compute
  functions too): the element is read, changed and written back. `b[f(x)] += v` computes the
  index once.
- `min`, `max`, `clamp` (and `abs` for signed ones) keep an integer type: `min(x, 5)` with
  `x: i32` is an `i32`, `max(a, b)` of two `u8` a `u8` (mixed types still take `int`'s). Ties
  between the library's overloads go to the one more arguments match exactly.
- Integer literals must fit: `x: u64 = -1` is an error like `x: u32 = -1`, as is a literal
  above 64 bits. Overloads rank integer types before `f64` before `f32` (`choose(-1)` with
  `u64` and `f64` overloads takes `f64`; it was ambiguous), and leave out what a call cannot
  match (`f(300)` with `f(x: i8)` and `f(x: i16)` is the `i16` one).
- Float to integer conversions saturate at the range of the type converted to (`u8(300.0)` is
  255, `i8(-200.0)` is -128, `u64(-1.0)` is 0); before, only `int` did. Signed division wraps
  like the rest of integer arithmetic (the smallest integer `/ -1` is itself, `% -1` is 0;
  native programs used to stop). `x %= y` on floats is `x % y`.
- Generic types are also worked out from what the result must be: `x: int = make((v): v + 1)`
  types the lambda's `v`, `f: () -> int = zero` picks `zero[int]`, and a lambda returning a
  member of a generic union makes that member. A generic function that expands without end
  stops with an error (found by its chain of instantiations: deep finite types and many
  instances are fine).
- `match` narrows a field (`match b.x:`) or a global in each arm, as it does a local variable;
  a closure using a name narrowed by `is` captures the variable itself, so it sees later
  changes and may assign it.

Memory safety and data races (from reviews of the compiler):
- An argument read from a global, a variable closures share, a capture, a `g!`, an operand of
  string or array `+` and `==`, or a part of `"...{x}..."` stays alive through the call, even
  if the callee (or a later argument) gives its variable another value; it used to be freed
  under the callee. (Where the callee cannot change that global, no reference is taken.)
- An element passed as `mut` (`hit(enemies[i])`) is written where it is, so while the call runs
  nothing may move or share its array: the same call can no longer also be given the array
  (`attach(nodes[0], nodes)`) or an element inside it, nor can a global array the function
  changes; the compiler says so. Where the function may call a function value that could
  resize the array, the element is passed as a copy and written back after the call.
- The data race check of `parallel_map` and the others covers partial applications
  (`f(k, _)`), calls of function values inside the function, `__fmt` functions and narrowed
  globals; a function kept in a variable is refused, since the compiler cannot see which it is.
  A function handing the function it is given on to them is marked `@parallel`, and such
  functions can only be called directly.
- On the CPU, negating an integer vector gave wrong components (it went through floats), and
  swizzles out of order (`v.zx`) read and wrote the wrong components (assigning one wrote past
  the vector). A swizzle naming a component twice cannot be assigned to (`v.xx = ...`).

Other fixes:
- Maps: keys that are unions, optionals or arrays work (they hashed wrongly), `-0.0` and `0.0`
  are one key as they are equal, and `remove` keeps the other entries in insertion order.
- Windows: a float given to a C function among its first four arguments also goes in the
  integer register (as varargs functions like `sprintf` read it); a @cabi function called from
  C may take more than four arguments; @cabi functions sign-extend narrow integers C passes.
- Editor: an unsaved change to a file is seen at once in the other open files that use it, and
  references across files follow a used file as it is opened and closed.

Tools:
- tools/gpufuzz.py: random compute functions run on the CPU, the GPU and lavapipe, and random
  fragment shaders drawn by the software renderer, OpenGL and Vulkan, must agree (`--reduce`
  shrinks a failure).

Website and install:
- The website works on phones: the top links fold into a menu, and a docs page's contents into
  a bar under the title. The pages are grouped (start, tutorials, reference), with previous and
  next links at the bottom.
- The install command shown is the one for your system (Linux, Windows; on a Mac, the
  playground), with a copy button. A new **Getting started** page (docs/START.md): installing, a
  first program and game, sharing it, editors.
- The Linux installer links `sloppy` into `~/.local/bin` when that is on the PATH (as on most
  systems), so the command works in the same terminal at once.
- **The library page, by topic** (arrays, strings, the window and input, 2D, 3D, sound...),
  each with a whole program to run in the playground (docs/api/; the tests build them), every
  function with its description, a search box (`?q=` links to a search), and the built-in
  functions (`print`, `push`, `pop`, `fill`, `embed`...), which were missing.

## 0.5.0

Games:
- **Breakwater** (examples/breakwater), a first-person shooter in one file: hold a platform at
  sea against waves of robots, with a shield that recharges, two weapons at a time (a pistol, a
  rifle, a shotgun, rockets, the robots' casters), grenades and melee; animated glTF robots and
  weapons by Quaternius (CC0). Play it at sloppy-lang.org/breakwater, or change it in the
  playground.
- A third tutorial, **Make a 3D shooter**: a small Breakwater in eight steps
  (docs/TUTORIAL_BREAKWATER.md): mouse look, cover, shots as rays, drones that fire back, waves.
- **Lowline** (examples/lowline): a glider down an endless valley, scoring for flying low.
- The playground keeps each game's files (icon, models) apart, and fetches large ones only when
  that game is chosen.

Library and language:
- **Controls players can change**: `action("jump", [.key(.space), .button(.a)])`, then
  `action_pressed("jump")`, `action_axis("left", "right")`...; `ui_controls()` in a menu lets the
  player rebind each action (press the new key or button), and the bindings are saved. Rebound
  has a Controls page. An array of shorthand values (`[.key(.space)]`) now takes its type from
  the parameter it is passed to. A long list of actions scrolls to fit the screen.
- **Several gamepads**: up to eight, each by its number (`gamepad_down(1, .a)`, `left_stick(1)`,
  `gamepads()`); without a number, any of them. Flight sticks and wheels: `joystick_button` and
  `joystick_axis` give a device's own inputs.
- **3D models**: `load_model` reads glTF 2.0 (.glb, or .gltf with its files): meshes placed by
  the scene's nodes, base colors, PNG and JPEG textures, vertex colors; `draw_model` draws one.
  `read_gltf` gives the model's data without the GPU (for collision, or to change it).
- **Animated models**: glTF skins (up to 64 joints, bent on the GPU) and their animations.
  `pose_at(model, find_animation(model, "Run"), time)` gives a pose (Blender's "Armature|Run"
  is found as "Run"), `blend_poses` fades from one to another, `turn_node` bends a joint (a
  spine aiming up), `node_transform` says where a joint is (to put a weapon in a hand);
  `draw_model(m, transform, pose = p)`. `draw_model` also takes `in_front` (a first-person
  weapon model).
- **JPEG**: `load_jpeg`, and `load_image`/`load_texture` read JPEG as well as PNG (baseline and
  progressive, any color sampling, grayscale, CMYK).
- 3D draws the camera cannot see are left out (meshes know their bounding sphere).
- **Paths over a grid** (lib/game/paths.jo): mark cells open or blocked, then `path_step(grid,
  from, to)` gives the next point to walk to round the walls (and `path_distance`): for enemies
  in 2D (tiles) or 3D (the ground's x and z).
- **Point lights** in 3D: `point_light(pos, color, radius)` for a frame (muzzle flashes, glowing
  shots, lamps); up to 8 light a frame, the ones nearest the camera.
- One mesh from many shapes: `add_box`, `add_cylinder` and `add_sphere` add a shape's vertices
  to an array (placed by a transform, in a color) for `custom_mesh`: a level or a robot drawn in
  one call. `draw_mesh(..., in_front = true)` draws over everything else (a first-person
  weapon that would poke into walls).
- Cameras for 3D: `orbit_camera` (drag to turn, the wheel to zoom) and `fly_camera` (WASD and
  the mouse), with gamepad sticks too; `camera3d(cam)` uses one.
- **Debugging on Windows**: `sloppy build` writes a PDB beside the program, and programs have
  unwind tables, so Visual Studio, WinDbg and RemedyBG show Sloppy functions, lines and call
  stacks (break at a function or a line, step through the source).
- The build block's `icon` is the window's icon on Linux too (X11); `PROGRAM_ICON` has its bytes.
- **The interactive prompt on Windows** (`sloppy` with no file), as on Linux: an input that has
  errors, panics, crashes or is stopped with ctrl-c leaves everything as it was before it.
- **Music that plays while it decodes**: `load_music` and `play_music` (Ogg Vorbis), for long
  tracks: no wait when they load, and little memory (`load_ogg` still decodes a sound whole).
- **Fonts**: `load_font` reads TrueType fonts (.ttf, .ttc) into sharp text at any size;
  `set_font` chooses the one `text` draws with. Text is UTF-8 now: accented letters, quotes,
  dashes and the euro sign in loaded fonts (characters a font lacks show as ?).
- A function that assigns a global declared further down its file gets a warning (it changes
  that global; `let x = ...` makes the function's own). A top-level `x = 0` now runs where it
  is, like other initializers.

## 0.4.0

Games:
- **Rebound** (examples/rebound) is the example game now, in place of Lumen: a one-file arcade
  game where you turn a shield to catch turrets' bolts and send them back (chain blasts, bank
  shots, upgrades, a saved best score). Play it at sloppy-lang.org/rebound, or change it in the
  playground.
- A second tutorial, **Make an arcade game**: a small Rebound in eight steps (docs/TUTORIAL_REBOUND.md).
- **Ogg Vorbis**: `load_ogg` (music at a tenth of the size of WAV).
- **Sprite sheets and animations**: `sprite_sheet`, `animation`, `draw_anim`, and
  `load_aseprite` for Aseprite's JSON with its tags.
- **Tilemaps**: from text (`tile_layer`) or Tiled's JSON (`load_tiled`), drawn by what is on
  screen (`draw_tilemap`), with `tilemap_move` for boxes that stop at walls and floors
  (examples/tiles.jo).
- **JSON** (`parse_json`, `to_json`, and `get`/`at`/`as_*` that chain) and **base64**.
- Menus ignore input in the frame they open, so the key that opened one does not also work it
  (`ui_ready()` for a game's own keys).
- `arc` (part of a ring) and `melody_loop` (music that loops without a seam).
- The playground opens an example by link (`#example=rebound`) and has the files examples use,
  like icons.

Language:
- At the top level, assigning to a variable of a `use`d module (or the library's, like
  `ui_style`) changes it, as in a function; before, it quietly made a new variable.
- Enums are members of unions like other types (`E | str` could not hold an `E`), and `.v` and
  `.v(args)` work as arguments, also for a union parameter.
- A function literal in a call's arguments works in an `if`/`loop` header
  (`if xs.any((x): x > 2): ...`).

## 0.3.1

Windows: `sloppy watch`, crash reports, the software renderer. Saving (`save_data`), menus
(lib/game/ui.jo), program icons, itch.io zips, the first tutorial, and correctness fixes from an
outside review. Earlier versions: the GitHub releases page.
