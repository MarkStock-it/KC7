# Architecture

The parts of the app, what each part owns, and how data moves between them.

## Entries

### 2026-12-27: single-screen layout, tap fix after background, WebGPU F30 engine (E44)

- **FACT** (checked): the F30 core values are unchanged; the core keeps its
  export line `window.F30 = { process, encodeJPEG, Q, ISO, curveCode, crop };`
  and all Node tools pass (`f30_core_check.js all`, `f30_jpeg_check.js sums`,
  `f30_jpeg_verify.py basic`, `ls2_core_check.js all`, `ls2_jpeg_check.js sums`,
  `ls2_jpeg_verify.py basic`, `camera_profiles_check.js` 34/34).
- Single layout: the wide camera-back layout (plate top, LCD left, deck right)
  is now unconditional; the portrait layout is gone (user request: one
  screen, no portrait mode). A `max-width: 600px` rule shrinks the plate and
  deck so the LCD keeps the most width when a phone is held upright. The
  manifest asks for `orientation: landscape`. **FACT**: iOS Safari ignores the
  manifest orientation and has no `screen.orientation.lock()` (MDN compat /
  web sources), so the layout itself never depends on orientation.
- Tap bug after returning from background: root cause is the invisible iOS
  haptic `<input switch>` overlays, which were positioned from
  `getBoundingClientRect` only on resize/orientation/ResizeObserver. A stale
  overlay sat over the old portrait position and swallowed taps. `placeHap()`
  is now state-checked (writes nothing when unchanged) and also runs on
  `visualViewport` resize/scroll, `pageshow`, `focus`, `screen.orientation`
  change, `visibilitychange` (with two trailing passes and a `video.play()`
  wake-up) and on a 400 ms timer while visible. **OBSERVATION** (Chromium,
  iPhone emulation): 9 overlays match key boxes within 0 px after a body move
  with no resize event.
- WebGPU (`window.F30GPU`, inline after the core in `prototype/f30-camera.html`):
  F30 process stages and the 8x8 FDCT run in WGSL compute shaders on the
  phone GPU. Tables (`LIN`, `ENC`, `TONE`, `BAND_CF`, `BAND_HD`, `HDCT`) are the
  core's own arrays, so one set of measured values serves both paths.
  Preview writes the processed frame straight into a WebGPU canvas
  (`#gpuView`) with no CPU pixel readback; capture runs process + FDCT and
  feeds the coefficients to the same `encodeJPEG(img, { dct })` (Huffman,
  quantisation sets, EXIF, ICC unchanged). Without WebGPU, or on any GPU
  error, the page stays on the CPU core (automatic fallback; the debug state
  shows `renderer: webgpu | cpu` and `gpu.describe()`). Only F30 has a GPU
  path; LS2 stays on its CPU core.
- CPU path cleanups: both cores reuse scratch planes (`P_SCR`, `L_SCR`)
  instead of allocating ~40 bytes/pixel per frame; the original-image JPEG
  for the roll compare is made with async `toBlob` instead of a blocking
  `toDataURL`; debug state gains `renderer`, `gpu`, `env.webgpu`;
  `lastCapture.settings.renderer`. SW cache `f30-camera-v17`.
- **OBSERVATION** (Chromium 161, Metal, headless, `--enable-unsafe-webgpu`):
  GPU process output is pixel-identical to the CPU core with noise off
  (mean abs diff 0, max 0, 96x64 ISO 100/1600; blur at 720x540 ISO 3200:
  mean 0, max 1). GPU FDCT + `encodeJPEG` gives the same JPEG bytes as CPU
  on synthetic gradients (3213 B both, same Q set; portrait 4:2:0 8151 B
  both). Preview-size 720x540 process + readback: GPU 7-10 ms vs CPU
  157-200 ms. Capture 2048x1536: GPU process+FDCT 25 ms + encode 404 ms vs
  CPU 836 ms + 471 ms. First capture after warm-up 81 ms on an 853x640 fake
  stream.
- **OPEN LIMIT**: not tested on a real iPhone. WebGPU needs iOS/iPadOS 26+ /
  Safari 26+ (Safari 26 release notes; caniuse) — on an older iOS the page
  uses the CPU path. The GPU noise uses a hash RNG, not `Math.random`: the
  distribution and curves match, the exact noise values differ. LS2 encode
  and all CPU fallbacks are unchanged.

### 2026-12-26: browser prototype camera and support tools

Status: prototype only. The native iOS app (Swift, AVFoundation, Metal) is
not built. Xcode is not installed on this computer and no iPhone is attached,
so a native build and device test are not possible here (OPEN LIMIT). The
working camera is a single web page that runs the whole pipeline in the
browser on the phone.

#### 1. App: `prototype/f30-camera.html` (single file, no build step)

| part | owns |
| --- | --- |
| HTML + CSS | camera-body layout: top deck (ISO, Info, grip, power knob), viewfinder + status, bottom deck (photo file, thumbnail, shutter, Look wheel); portrait and landscape (two-column) layouts; playback roll (full-screen, swipe up/down through the photos of this session, tap a photo for original input, Save / Download bar); Info sheet with the rendering notes, the Saved file check block (header + EXIF read back from the saved JPEG bytes, short copyable text) and the Debug state block |
| core script | the rendering pipeline and the JPEG encoder; pure functions on pixel data, no DOM access |
| UI script | camera start/stop (`getUserMedia`), live preview loop, photo-file path, crop and size choice, ISO and Look controls, compare (hold to see the original), capture, playback roll (in-memory session photos, max 10, scroll-snap slides, Save through the Web Share API with a download fallback, Download link), saved-file check (JPEG segments + EXIF read back from the bytes), debug state (`window.F30Debug`) |

Core contract (required by the tools): the core runs from `'use strict'` to the
line `window.F30 = { process, encodeJPEG, Q, ISO, curveCode, crop };`. Nothing
in the core may sit after that line. `tools/f30_core_check.js` and
`tools/f30_render.js` extract the core by those two markers.

Core stages in `process(img, opts)`: linearise sRGB; optional high-ISO blur;
colour bands in Lab LCh; tone curve from the measured Kodak table; shadow
tint; noise (white luma + chroma blobs); Look strength blend. `encodeJPEG`
writes a baseline JPEG with the measured F30 quantisation tables, 4:2:2
(landscape) or 4:2:0 (portrait), DRI 4, standard Huffman tables, a basic APP1
Exif segment (date, ISO, camera name) and an APP2 sRGB ICC profile. Details
in `docs/rendering-pipeline.md`.

Data flow, live path (E58): camera frame -> `copyExternalImageToTexture`
crop -> box-average resample pass -> active camera process shader ->
optional JPEG artifact shader -> WebGPU canvas `#gpuView` (preview size, long
side up to 720 px); no `getImageData` on GPU frames. Without WebGPU the page
shows the 2D `#view` canvas with the CPU core + camera JPEG path (E49). On
shutter: centre crop of the full frame (long side capped at 2048 px) -> GPU
process + FDCT (or CPU core) -> DCT arrays sent to `encode-worker.js` for the
core `encodeJPEG` (quantisation set, Huffman, EXIF, ICC; falls back to the
main thread on worker error) -> Blob -> playback roll (new photo at the end),
thumbnail, debug record. The Save button calls
`navigator.share` with the JPEG File when the browser can share files (iPhone:
share sheet, "Save Image" goes to Photos); otherwise it starts a download.
Photo-file path: picked file -> decode -> same crop and pipeline.

#### 2. Tools (`tools/`)

| tool | role |
| --- | --- |
| `f30_core_check.js` | runs the extracted page core in Node on synthetic grey ramp, ColorChecker patches, dark neutrals and noise fields; compares with the measured F30 targets (`all`, plus single checks) |
| `f30_jpeg_check.js` | checks the 20 embedded quantisation sets against the measured sums; `raw` mode dumps header fields |
| `golden_image_check.js` | compares raw output of F30, LS2 and Cyber-shot cores on four fixed images (grey ramp, colour chart, skin, foliage) with `golden_images.json`; `--update` rebuilds the golden file only for approved changes |
| `f30_jpeg_verify.py` | encodes synthetic images with the page encoder and checks the files with Pillow (size, layers, DQT, DRI, decode, PSNR, MAD); `refs 8` re-encodes decoded F30 files and compares the table choice |
| `f30_render.js` | runs the page core from Node on raw RGB files; subcommands `map`, `blurprobe` |
| `f30_noise_roundtrip.py` | measures flat-patch sigma before and after the F30 JPEG and compares with the F30 mini-chart noise targets |
| `f30_lab.py` | offline photo lab: crop, render, save, comparison sheet, metrics |
| `chart_measure.py`, `tone_curve.py`, `iso_audit.py`, `f30_stats.py`, `photo_probe.py`, `check_f30_exif.py`, `audit_noise_estimator.py`, `make_catalog.py`, `make_report.py` | earlier measurement tools for the reference files, charts, ISO series and stats (E0-E13) |
| `camera_profiles_check.js`, `ls2_core_check.js`, `cybershot_core_check.js`, `ls2_jpeg_check.js` | Node checks for the LS2 and Cyber-shot cores, profile data, page wiring, cached shell and quantisation-set sums |
| `gpu_parity_check.js` | headless Chromium CPU vs GPU tolerance test, noise off, 15 cases (all cameras + preview size): mean abs diff <= 0.001, max <= 2 codes, same Q set |
| `preview_worker_check.js` | headless Chromium check of WebGPU preview (no `getImageData`), artifact shader on/off block structure, worker capture, and the three fallbacks (no Worker, worker error, no WebGPU) |

#### 3. Reference data and results

`reference/` holds the F30 original files (do not change them).
`experiments/` holds logs, measurement outputs and the lab folder.
`research/` holds the background notes. `docs/` holds this file, the pipeline
and the validation method.

#### 4. Hosting (Freebuff Sites, preview only)

Site id in `site/SITE_ID.txt`, manifest `deploy.json`, worker
`site/worker.js`, static assets from `prototype/`. Preview URL:
`https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera`.
Production is not published. Each deploy uses a new requestId; the page is
checked at `?rev=<n>` to avoid a cached copy.

#### 5. Checks after a core change

1. Inline `node --check` on the page script.
2. `node tools/f30_core_check.js all`, `node tools/golden_image_check.js`.
3. `node tools/f30_jpeg_check.js sums`.
4. `python3 tools/f30_jpeg_verify.py basic` (and `refs 8` when the encoder
   header changes).
5. `python3 tools/f30_noise_roundtrip.py 2048x384 3` when noise changes.
6. Deploy preview, then check the hosted page (`?rev=<n>`): core keys, dark
   flat fields, EXIF and ICC in the saved bytes, fake camera stream capture
   (portrait for 4:2:0, landscape for 4:2:2), console clean.
7. Update the notebooks (`experiments/`, `docs/`).

### 2026-12-26: PWA shell and camera-like controls (rev -u)

- **FACT** (checked): the rendering core between `'use strict';` and the
  `window.F30 = { ... }` line is unchanged from rev -t; only CSS, markup and
  the UI script after that line changed.
- **FACT** (checked): `prototype/sw.js` and the inline page script pass
  `node --check`; the manifest parses; core, Q-set and JPEG checks pass.
- UI controls: ISO dial (drag/wheel/arrows step ISO, tap opens chips), Look
  dial (drag, snaps to 5 % on release), shutter with viewfinder flash,
  power knob with LED, grip compare hold, photo file, thumbnail, info sheet.
  All previous element IDs and `F30Debug` are kept for the debug state.
- PWA files: `prototype/manifest.webmanifest`, `prototype/sw.js` (cache
  `f30-camera-v1`, shell cached on install, navigations network-first with
  cache fallback), `prototype/index.html` redirect, `prototype/icons/`
  (camera logo; PNGs generated by `tools/make_icons.py`). `site/worker.js`
  adds no-cache headers for `sw.js`, the page and the manifest.
- **OBSERVATION** (design MCP `design_test` on `prototype/`): desktop, 390 px,
  360 px and reduced-motion runs pass after fixing four accessibility items
  (hidden `h1`, label name, ISO accessible name, 11 px minimum text);
  screenshots in `.design-mcp/shots/prototype/`.
- **OPEN LIMIT**: not checked in Safari on a real iPhone (double-tap zoom,
  Add to Home Screen, offline after first load, landscape).

### 2026-12-26: solid 3D camera body (rev -x)

- **FACT** (checked): the rendering core between `'use strict';` and the
  `window.F30 = { ... }` line is byte-identical to the rev -u backup; core,
  Q-set and JPEG checks pass; `prototype/sw.js` (cache `f30-camera-v3`) and
  the inline script pass `node --check`.
- Page structure: `#app > .scene > .float > .rig > .body`, with `.body`
  holding `.topdeck`, `.stage`, `.botdeck` and the engraved `.mark`. The
  `.well`, `.rbtn`, `.dial`, `.shutter*`, `.wheel`, `.screen`, `.vf-empty`
  classes and all element IDs are unchanged.
- 3D: `.float` carries `perspective: 1150px`; `.rig` and `.body` have
  `transform-origin: 100% 100%` and share `transform-style: preserve-3d`.
  Rest tilt `rotateX(11deg) rotateY(-9deg)` plus `--rx`/`--ry` from pointer
  or device orientation; `.body` animates `sway`, `.float` animates `floaty`.
  The body wall is a solid `box-shadow` extrusion (no extra 3D planes, so
  Chromium hit-testing stays correct). `.body::before` is the contact shadow,
  `.scene::after` the floor shadow, `.scene::before` the pointer spotlight
  driven by `--mx`/`--my` set on `#app`.
- UI script additions after the core: `--rx`, `--ry`, `--mx`, `--my` tilt
  handlers, `enableOrientationTilt()` on the first power tap,
  `.app.on` on live, dial snap class on ISO change, `--rot` on the Look
  wheel. The bottom-right rotation origin keeps the bottom deck near Z=0.
- **OBSERVATION** (Playwright, local): every control hit at 7 sample points
  over 24 sway samples in portrait, landscape and desktop; capture flow
  works end to end with real pointer input.
- **OPEN LIMIT**: not checked on a real iPhone (device orientation, frame
  rate, Safari touch behaviour).

### 2026-12-26: camera-back redesign (rev -y)

- **VERIFIED FACT**: the F30 rendering core is byte-identical to the
  pre-3D backup; only CSS, markup classes and the UI tilt code changed.
- Removed all tilt: pointer tilt, `DeviceOrientationEvent` permission and
  listener, `--rx/--ry/--mx/--my` CSS vars, `floaty` and `sway` animations.
  `.rig`/`.body` no longer use `preserve-3d` or 3D transforms.
- Body = black leatherette with a brushed silver `.topdeck` (was `.plate`).
  Controls sit on the real surface: `.well` bezels, silver `.rbtn`, dark
  `.rbtn.dark` on the lower deck, knurled `.dial` / `.dial-rim`, metal ring
  `.shutter`, knurled `.wheel` in a dark `.wheel-well`. Press feedback is
  `translateY` plus collapsed box-shadow.
- Portrait `.body` is `height: auto` (content height) and centered by
  `.rig`; `.screen` width is `min(100%, 480px)`. Landscape (max-height
  560px) keeps the camera-back grid: `top` row across, `stage` left,
  `botdeck` right, with `.stage` container queries for screen sizing.
- `<div class="roll">` is now a photo viewer: full-black background,
  translucent back button with chevron, count only, fitted photo, floating
  Save/Download pills (`mask-image` icons). `#rollMeta`, `#rollHint`,
  `#rollSaveHint` are hidden in CSS; their JS text fills are unchanged.
- **OBSERVATION** (Playwright): flow test and screenshots pass at 390x844,
  844x390 and 1440x900 with no console errors; design_test gates checked.
- **OPEN LIMIT**: real iPhone not tested.

### 2026-12-26: hardware control rebuild (rev -z)

- **VERIFIED FACT**: core byte-identical; no JS behaviour changed. One span
  `.collar` added to `.housing`; ISO `.well` gets `.dial-well`.
- Material system (one key light from top-left): pebbled leather tile (SVG
  feTurbulence + feDiffuseLighting, soft-light), brushed aluminium plate,
  silver diamond knurl (two crossing semi-transparent groove layers over a
  brushed base), rubberised dark keys, coated glass eyepiece.
- Layered anatomy per control: fixed socket/collar on the body, moving part
  above it, dark gap ring, chamfer highlights top-left, AO and contact
  shadows bottom-right; press moves only the moving part.
- **OBSERVATION** (Playwright close-ups): all controls and pressed states
  reviewed visually; interaction flow passes; layout checked at 360x740,
  390x844, 844x390 and 760x920.
- **OPEN LIMIT**: real iPhone not tested.

### 2026-12-26: second camera profile (Lumix DMC-LS2) and profile registry

- **FACT** (checked): the F30 core between `'use strict';` and
  `window.F30 = { process, encodeJPEG, Q, ISO, curveCode, crop };` is
  unchanged; `f30_core_check.js all`, `f30_jpeg_check.js sums` and
  `f30_jpeg_verify.py basic` pass; the inline page script passes
  `node --check`.
- New module `prototype/ls2-core.js` (loaded by a `<script src>` tag
  before the inline script): self-contained LS2 closure with its own sRGB,
  Lab, blur, DCT and Huffman helpers, tone table, colour bands, modes, ISO
  noise/detail model, 20-set JPEG encoder, compact Panasonic EXIF and sRGB
  ICC. Exports `window.LS2 = { version, process, encodeJPEG, Q, ISO, modes,
  modeList, curveCode, toneTable, profile, bpp }`; also `module.exports`
  for Node tools. Details: `research/lumix-ls2-image-science.md`.
- Shared UI builds a camera registry `window.CAMERAS` (`{ list, profiles,
  get, next }`); each profile holds metadata (`mark`, `title`, `cropScale`,
  `qualityInfo` included), its core, ISO list, optional modes/quality and
  `crop(vw, vh)`. `processOpts`/`encodeOpts`/`tag` read the camera's own
  state in `camState[this.id]`; `encodeOpts` sends only `iso` plus
  `quality`. `camState` is built from profile defaults; F30 is the default
  camera. `setCamera(id)` swaps metadata, ISO/mode/quality chips, labels,
  mark, title, Info-sheet section (`data-info`), crop preview and status
  without touching the playback roll. Every shot stores its camera, mode,
  quality, title and filename. Capture snapshots the active camera at
  shutter/file start and `setCamera` ignores changes while busy.
- Markup/CSS: camera key `#btnCam` (`#camCap`), mode key `#btnMode` in
  `#modeWell` (hidden for F30). Both open the "Camera look" sheet
  `#camSheet` with camera cards `#camList` and options `#camOpts`
  (`#camModeRow` / `#modeChips`, `#camQualRow` / `#qualityChips`); option
  rows hide for cameras without modes (hidden flags set before the early
  return). Info-sheet blocks carry `data-info="f30"` / `"ls2"`. Existing
  IDs and `window.F30Debug` kept; debug state adds `activeCamera`, `mode`,
  `quality`, `cameras`, `camState`, `coreExports` (built from the registry)
  and `camSheet`.
- UI note: startup calls `buildCamList()` and `syncCameraUI()` (F30
  default). A camera card tap switches at once and the sheet stays open
  for mode/quality; switching while the camera runs resizes the preview to
  the new crop on the next frame path and adds the `.swap` fade. Camera
  switching is blocked while a capture is busy. Mode/quality chips apply
  at once. Escape, X, Done or the backdrop closes the sheet and returns
  focus to the key that opened it.
- Tools added: `ls2_core_check.js`, `ls2_jpeg_check.js`, `ls2_render.js`,
  `ls2_jpeg_verify.py`, `ls2_lab.py`, `check_ls2_exif.py`,
  `camera_profiles_check.js`. Evidence outputs in `experiments/ls2_*.txt`,
  `experiments/multi_camera_check.txt`, `experiments/lab_ls2/`.
- Framing: `cameraCrop(vw, vh, scale)` shared; F30 = 2/3 of 4:3 (36 mm
  equiv), LS2 = 24/35 (35 mm equiv, wider). LS2 portrait files write 4:2:2
  vertical (Y 1x2); landscape 4:2:2 horizontal (Y 2x1).
- PWA: `prototype/sw.js` cache `f30-camera-v11` includes `./ls2-core.js`;
  manifest name `F30 + LS2 Camera — digicam prototype`.
- Checks after this change: inline `node --check`; F30 tools unchanged
  (pass); `ls2_core_check.js all` (39/39 pass); `ls2_jpeg_check.js sums`
  (20/20); `ls2_jpeg_verify.py basic` PASS; `ls2_jpeg_verify.py all`
  (46/79 exact set, 68/79 within 2); `check_ls2_exif.py` (79/79);
  `camera_profiles_check.js` (34/34); `ls2_lab.py` (11 cases + patches +
  noise table). Browser fake-stream test: both cameras capture; camera
  chooser sheet shows the LS2 options and hides them for F30; LS2 portrait
  4:2:2v; EXIF/ICC read back; console empty.
- Preview deploys `ls2-multicam-prev-20261226-a` and
  `ls2-review-fixes-20261226-a` (preview environment only):
  `https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera`.
  After the review fixes the page (165,762 B), `ls2-core.js` (42,428 B with
  `qualityInfo`) and `sw.js` (cache v11) are served; after one reload for
  the new worker the hosted page shows the chooser sheet and LS2 labels;
  fake-stream LS2 Standard/Fine capture 439x329, Q set 1/20, 35,862 B,
  422h, DRI 0, Panasonic EXIF; console empty. Evidence:
  `experiments/prototype_validation.txt` sections 27.J and 28.
- Review cleanup (E38, 2026-12-26): fixed camera-sheet option rows left
  visible on F30; profiles now read their own state; LS2 display metadata
  moved into its profile; one generic crop; `data-info` Info blocks;
  capture camera snapshot and busy guard; one canvas read per capture;
  LS2 Info sheet noise/detail text matched to the core; SW cache v11.
- Top plate (E39, 2026-12-26): all plate controls centre in one flex row on
  wide layouts (ISO dial, camera key, mode key, info key, compare eyepiece,
  power slide); portrait wraps into two centred rows (dial + keys; eyepiece +
  power slide). Power is a slide switch `#powerSlide` with cap `#btnPower`
  (drag or tap, Enter/Space, snap past half travel); `.on` on the track
  mirrors `running`, `.live` on the cap for the LED. SW cache v12.
- Camera-back redesign (E40, 2026-12-26): brushed metal top plate
  (`--metal` photo + CSS light) with ISO dial, F30 key, A key, viewfinder
  window, engraved model name and power slide; pebbled leatherette body
  (`--leather` tile); LCD in a rubber-grain bezel (`--rubber`) left of a
  dark control deck on wide layouts (gallery key + photo window, Fn key,
  round nav pad with 4 `.nav` keys and the "+" shutter in its hub, vertical
  zoom rocker). Portrait stacks plate / screen / deck. LCD HUD adds 6M|5M
  chip, battery, focus brackets (pulse on `.screen.shoot`) and a real clock;
  HUD + grid hide while off. Nav keys: up/down step ISO, left/right trim
  look by 5 %. A key stays on the plate (disabled for F30). Material photos
  and control notes live in `prototype/assets/`; SW cache v13.
- Press haptics (E41, 2026-12-26): `pressHaptic(el)` runs in the global
  pointerdown handler (and on keyboard detail-0 clicks) with patterns in
  `HAP` (key 10, dial 4, nav 5, shutter [9,22,16], soft 6, tap 7) through
  `navigator.vibrate` (Android). On Apple touch devices without vibrate,
  `buildHapOverlays()` covers the click-only keys (F30, A, Fn, shutter,
  thumb, navUp/Down/Left/Right) with invisible native
  `<input type="checkbox" switch>` switches that give the iOS system tick
  and forward the click; positions follow layout (resize, orientation,
  ResizeObserver). Drag controls stay silent on iPhone. SW cache v14.
- Seamless material textures (E42, 2026-12-26): `rubber-grain.jpg` and
  `leatherette.jpg` were rebuilt by `tools/fix_material_textures.py` from one
  clean 512 px patch (wrap-around low-pass plus edge cross-fade, laid 2 x 2)
  because the four-patch originals showed a checkerboard grid on the control
  deck on a phone screen. CSS tile sizes are unchanged. SW cache v15.
- Full-screen wide layout (E43, 2026-12-26): in the wide media query the
  body fills the viewport (`width: 100%`, `height: 100dvh`, no `fit-content`,
  no `- 24px`, no 760 px cap, `border-radius: 0`, outer shadow off), the
  stage column is `minmax(0, 1fr)`, and the stage is a CSS size container
  (`container-type: size`) so the screen is
  `min(100cqw, 100cqh * --ar)` and takes all free space. Safe-area insets
  move to top plate, stage and deck padding. Portrait layout is unchanged.
  SW cache v16.
- **OPEN LIMIT**: no paired LS2/iPhone scene; real iPhone not tested;
  Fine table choice approximate; no lens distortion/CA/vignetting/WB
  presets; mixed LS2 mode combinations not measured.

### 2026-12-27: live preview frame rate (E45)

- GPU preview now takes a `createImageBitmap` crop (one in-flight request,
  2D canvas crop as fallback) instead of a 2D canvas crop of the 4K frame.
- New camera frames are detected with `requestVideoFrameCallback`; loop is
  no longer double-gated by the fixed 33 ms timer in that mode (15 ms cap).
- CPU fallback preview runs at half resolution (look unchanged; capture
  untouched); `F30GPU` caches the input view and params.
- Debug state: `variables.livePerf`. SW cache `f30-camera-v18`.

### 2026-12-27: third camera profile (Sony Cyber-shot), refit to measured files
- `prototype/cybershot-core.js` v2.0 loads before the inline script and exports
  `window.CYBER = { version, process, encodeJPEG, Q, ISO, modes, modeList,
  curveCode, toneTable, profile, bpp }`. No GPU path; CPU core only.
- Registry entry: id `cyber`, profile meta make SONY, model DSC-W80, label
  CYB, filePrefix `cyber_proto`, ISO 100-3200, 4 measured modes (Standard,
  Vivid, B&W, Sepia), cropScale 24/35. Settings stay isolated per camera in
  `camState`. Info-sheet block `data-info="cyber"` (`#infoCyber`).
- Refit to 77 original DPReview DSC-W80/DSC-H3 files and 98 Imaging Resource
  chart files: measured tone table, Lab colour bands, cool shadow tint,
  Vivid/B&W/Sepia modes, ISO noise blocks, edge sharpening, vignette and the
  13-pair quantisation library with 4:2:2 baseline JPEG layout. Notes:
  `research/cybershot-image-science.md`; data: `experiments/cyber_measure.txt`,
  `experiments/cyber_exif_check.txt`, `reference/cyber/CATALOG.md`.
- Service worker cache: `f30-camera-v21`, shell adds `./cybershot-core.js`.
- Tools: `cyber_measure.py`, `check_cyber_exif.py`, `cybershot_core_check.js`
  (54 checks); `camera_profiles_check.js` covers three cores (40 checks).

### 2026-12-27: live preview through the camera JPEG encoder (E49)

- `loop()` in `prototype/f30-camera.html`: preview frames run the active camera
  core at half size, then go through the camera's own `encodeJPEG` at preview
  size (long side up to 720 px) and are decoded (`createImageBitmap`) before
  drawing. `jcanvas`/`jctx` hold the encode input; `pvJpegBusy`, `pvJpegSeq`
  and `pvJpegShown` drop stale frames and keep the last decoded frame.
- Debug: `variables.renderer` now comes from `livePerf` (`cpu` for the preview),
  `variables.preview` is `jpeg`; F30 WebGPU (`F30GPU`) still runs capture and
  sets `lastCapture.renderer = webgpu`.
- Service worker cache: `f30-camera-v23` (E52 adds the opt-in debug upload block).
- Debug upload (E52/E53, preview only): Info sheet block "Debug upload (test database)" is off by default. Press "Enable upload" to turn it on for the session (no key, E53). When on, each new capture is sent to worker `/api/debug/upload` (D1 table `debug_shots` + R2 `FILES`). Read paths `/api/debug/list`, `/api/debug/meta`, `/api/debug/file`, `/api/debug/clear` are open on the preview host, so the assistant can read the stored photos and EXIF directly.   The store is a public test path on the preview URL only; clear it after testing. Real-iPhone run with upload: FACT, E54 (12 shots from the real iPhone reached the store; EXIF, 4:2:2 baseline layout and debug state read directly).
- Checks: `cybershot_core_check.js` 54/54, `camera_profiles_check.js` 40/40,
  `ls2_core_check.js` 39/39, `ls2_jpeg_check.js sums` 20/20, `f30_core_check.js
  all`, `f30_jpeg_check.js sums`, `f30_jpeg_verify.py basic`, `ls2_jpeg_verify.py
  basic`, `check_cyber_exif.py` PASS, inline `node --check` pass.
- Preview deploy for E49: requestId `e49-cyber-jpeg-preview-20261227-a1`,
  succeeded; hosted `?rev=e49` returns 200, hosted `sw.js` is
  `f30-camera-v22`. Partially checked on a real iPhone (E51): preview 12 fps,
  F30 ISO 100 and LS2 Standard/JPEG Standard captures; LS2 Fine, Cyber-shot
  modes, Save/share and preview block ratio not checked.

### 2026-12-27: WebGPU capture paths for LS2 and Cyber-shot (E55)

- New module `prototype/compact-gpu.js` (script tag after the two core
  modules) exports `window.LS2GPU` and `window.CYBERGPU`. Both are built on
  one shared harness (adapter/device, table buffer, params, input texture,
  output buffer/texture, FDCT readback). The LS2 process is one WGSL compute
  pass; the Cyber-shot process is two passes (colour/tone, then sharpen,
  vignette, noise) with a float mid buffer. The generic FDCT pass reads the
  8-bit frame and writes coefficients in the core layout (4:2:2 horizontal,
  LS2 portrait 4:2:2 vertical, or 4:2:0).
- Measured tables stay in the cores: `LS2.gpuTables` and `CYBER.gpuTables`
  (LIN, ENC, TONE, CF, HD, DL, HDCT). Both cores' `encodeJPEG` now take
  precomputed coefficients through `opts.dct`, like F30. Capture flow in
  `finishCapture` is unchanged: `gpu.init` -> `gpu.capture` -> core
  `encodeJPEG(img, { dct })`, with automatic CPU fallback on any GPU error.
- The camera registry attaches `gpu: window.LS2GPU` and `gpu:
  window.CYBERGPU`, so `variables.gpu` now has a describe block for all three
  cameras when active. Preview stays on the CPU core + JPEG path (E49); the
  engines are capture only and `attachPreviewCanvas` is a no-op stub.
- SW cache `f30-camera-v25`; shell adds `./compact-gpu.js`.
- **FACT** (Node, this computer): `camera_profiles_check.js` 46/46,
  `ls2_core_check.js` 39/39, `cybershot_core_check.js` 54/54, JPEG sum checks
  20/20 and 20/20.
- **OBSERVATION** (Chromium 161, headless, Metal, `--enable-unsafe-webgpu`,
  noise off): GPU process output equals the CPU core (mean abs diff 0-0.0002,
  max 1-2 codes); same quantisation set in every test case; JPEG bytes
  identical in some cases and 1-11 bytes different in others (f32 vs f64
  rounding). Capture-size timing 2048x1536: LS2 GPU process+FDCT 66 ms vs
  CPU process 2468 ms; Cyber-shot 70 ms vs 2761 ms; the JS Huffman encode
  (about 1.0-1.4 s on this desktop) is unchanged. Full UI flow with a fake
  1280x960 stream: both cameras record `renderer: webgpu` and correct EXIF
  and segment order.
- **OPEN LIMIT**: not tested on the real iPhone (E54 confirmed WebGPU for
  F30 only). Preview frame rate on the phone is unchanged (preview is CPU
  + JPEG for all cameras). GPU noise uses the hash RNG (same distribution,
  different values).

### 2026-12-27: WebGPU live preview, JPEG artifact shader, capture worker (E58)

- **FACT**: all three cameras use `window.KC7GPUPreview.createPreview` in
  `prototype/compact-gpu.js` for live preview: video crop ->
  `copyExternalImageToTexture` -> box-average resample compute pass -> camera
  process shader (`mainPreview`/`mainPreviewB`) -> optional JPEG artifact
  shader (`fxWgsl`) -> WebGPU canvas `#gpuView` (`rgba8unorm`). No 2D canvas
  and no `getImageData` on GPU frames. The 2D `#view` canvas keeps the E49
  CPU core + JPEG preview for the no-WebGPU fallback.
- **FACT**: artifact shader: one 128-thread workgroup = one 16x8 4:2:2 MCU
  (2 luma + Cb + Cr 8x8 blocks), FDCT with core `HDCT`, quantise with the
  camera's coarsest measured Q set (`previewQTable`), IDCT, back to RGB.
  Toggle: Info sheet "Live preview" `#pvFxToggle` (default on, `localStorage
  'f30pvfx'`, `?jpegfx=0/1`). Preview approximation only: all orientations
  4:2:2 horizontal; preview-size block scale.
- **FACT**: `prototype/encode-worker.js` runs the capture `encodeJPEG` from
  transferred DCT arrays; LS2/Cyber cores via `importScripts`, F30 core source
  sent once by the page. Fallback to main-thread encode on no Worker, worker
  error or timeout (`encodePath: 'main'`). Debug fields: `livePerf.preview`
  (`webgpu+jpegfx`, `webgpu`, `cpu+jpeg`), `variables.preview`,
  `variables.previewArtifacts`, `variables.worker`, `lastCapture.settings.
  encodePath`. Service worker cache `f30-camera-v26`, shell adds
  `./encode-worker.js`.
- **FACT (bug fixed)**: the shared `#gpuView` canvas must be re-attached to
  the active camera's device on every camera switch (`warmGpu` ->
  `attachPreviewCanvas`); before the fix, returning to a warmed camera gave
  blank frames while `livePerf` still reported `webgpu`.
- **OBSERVATION**: `tools/gpu_parity_check.js`: 15/15, noise off, mean abs
  diff 0-0.000109, max diff 0-2 codes, same Q set in all cases, JPEG bytes
  0-183 apart. `tools/preview_worker_check.js`: 24/24, GPU preview 20-25 fps
  with 0 `getImageData` calls, worker capture `encodePath worker` with valid
  EXIF for all three, artifact shader on/off mean diff 1.53 and 8-px block
  ratios higher with the shader on, all fallbacks give valid JPEGs.
- **OPEN LIMIT**: never run on the real iPhone (no phone connected). Desktop
  Chromium 161 only. Preview host still serves E55 (cache v25).
