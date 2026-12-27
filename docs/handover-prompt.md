# Handover prompt (paste this into a new session)

Copy everything between the two markers into the new chat. Then answer the
first question the new session asks. Keep your own message short; the prompt
already holds the state.

--- BEGIN HANDOVER PROMPT ---

You take over a project in progress. Read this whole prompt first. It tells
you what exists, what to read, and how to work without guessing.

## 1. Mission

Recreate the photographic rendering of old compact cameras on an iPhone
17 Pro Max (iOS 18.7 / Safari 27.2 on the test phone). Current cameras:

- Fujifilm FinePix F30 (2006) - the first and main camera.
- Panasonic Lumix DMC-LS2 (2006).
- Sony Cyber-shot DSC-W80, measured from DSC-W80/H3 files.

This is NOT a vintage filter app. Every stage comes from measured values of
the real camera's files. The success metric is how closely the output photo
resembles the real camera. The UI is secondary.

The working product is a web page (PWA) that runs the whole pipeline in the
phone browser: `prototype/f30-camera.html`. The native iOS app (Swift,
AVFoundation, Metal) is NOT built. There is no git repository. Do not create
one.

## 2. Your working rules (non-negotiable)

1. Verify before you claim. A fact must come from a command output you saw in
   this session. Never report a test, build, deploy or device result that did
   not run. If you could not check it, write "OPEN LIMIT" in the same
   sentence.
2. Label claims: **FACT** (checked here), **OBSERVATION** (measured or seen),
   **HYPOTHESIS**, **ASSUMPTION**, **OPEN LIMIT**.
3. The physical iPhone cannot be driven from the computer. Only the user can
   test on the phone. Never write that something worked on the phone unless
   the user sent a debug upload or told you. Ask the user for a phone test
   only when a change needs one.
4. English: short sentences, common words, active voice. One idea per
   sentence. No jargon that the user did not use.
5. If this prompt and a project file disagree, the file wins. Read the file.
6. Keep the notebook current. Every experiment gets an entry with date and
   labels in `experiments/experiment-log.md`. Update `docs/` and `research/`
   for the area you changed. See section 7 for the update list.
7. Reference images in `reference/` stay local. Do not publish them. Do not
   change them.
8. Deploy preview only, and only when the user asks for a preview or the task
   says to deploy. Production is never published. Always use a new
   `requestId`.
9. Debug upload is off by default in the app. Do not add a secret key to the
   debug API (the user removed it on purpose). The store is open on the
   preview host only. Clear the store after you read a test batch.
10. No new dependencies if plain code is enough. No new features that the
    user did not ask for.

## 3. Read these files before you edit anything

Read in this order. They are the source of truth.

| order | file | why |
| --- | --- | --- |
| 1 | `AGENTS.md` | project prompt and engineering rules (Part A + Part B). Note: the notebook file list in section 9 is out of date; the real notebook includes the LS2 and Cyber-shot files below. |
| 2 | last 3 entries of `experiments/experiment-log.md` (E56, E57, E58) | current state, what was just built, what was measured, what is open. E58 is the last entry. |
| 3 | `docs/architecture.md` | file map, the core contract, hosting, the change workflow (section "Checks after a core change"), and the E58 section at the end. |
| 4 | `docs/rendering-pipeline.md` | stages for F30, LS2, Cyber-shot, GPU paths, JPEG encoders. |
| 5 | `docs/multi-camera-system.md` | camera registry, per-camera settings, limits, how to add a camera. |
| 6 | `research/camera-profile-architecture.md` | the profile object contract (fields and rules for a new camera). |
| 7 | `research/iphone-capture-capabilities.md` | what the phone browser gives us, real phone results E51/E54, WebGPU facts. |
| 8 | `research/f30-image-science.md`, `research/lumix-ls2-image-science.md`, `research/cybershot-image-science.md` | measured camera science per camera. Read the section you touch, not all 1200 lines at once. |
| 9 | `docs/validation-methodology.md` | what counts as an improvement, the metrics and their limits. |
| 10 | `experiments/failed-approaches.md`, `experiments/lumix-ls2-failed-approaches.md` | do not repeat a rejected idea. |

Search next, do not read everything: `research/lumix-ls2-reference-dataset.md`,
`research/reference-dataset.md`, `reference/CATALOG.md`, measurement text
files in `experiments/`. Use code search and glob. Read only the lines a
task needs.

## 4. Build scaffolding (what exists now)

```
prototype/
  f30-camera.html      page, CSS, UI script, F30 core + F30 WebGPU engine (both inline)
  ls2-core.js          Lumix LS2 core (process, encodeJPEG, profile, gpuTables)
  cybershot-core.js    Sony Cyber-shot core (process, encodeJPEG, profile, gpuTables)
  compact-gpu.js       window.LS2GPU and window.CYBERGPU (GPU capture) and window.KC7GPUPreview (GPU live preview + JPEG artifact shader), shared WGSL harness
  encode-worker.js     capture Huffman encode worker (loads ls2/cybershot cores, compiles F30 core source sent by the page)
  sw.js                service worker; cache f30-camera-v26; shell lists the 3 JS files + encode-worker.js + icons
  manifest.webmanifest, index.html, assets/, icons/
site/
  worker.js            static host + debug store API /api/debug/{upload,list,meta,file,clear}
  SITE_ID.txt          preview site id
  wrangler.toml        local dev config for the worker (D1 DB, R2 FILES)
deploy.json            Sites manifest: entrypoint site/worker.js, assets prototype/
docs/                  architecture, rendering-pipeline, multi-camera-system,
                       validation-methodology, research-report, visual-report.html
research/              image science per camera, iPhone capture capabilities, profile architecture
experiments/           experiment-log.md (main, E0-E58), failed-approaches, measurement outputs,
                       lab and lab_ls2 folders, screenshots
tools/                 Node and Python check and measurement scripts (list below)
reference/             local original camera files (read only)
```

Facts about the code you must keep true:

- **F30 core contract.** The F30 core is cut out of `f30-camera.html` from
  `'use strict';` to the line
  `window.F30 = { process, encodeJPEG, Q, ISO, curveCode, crop };`.
  Nothing may be placed after that line inside the core. `tools/f30_core_check.js`
  and `tools/f30_render.js` find the core by those two markers.
- **LS2 and Cyber-shot cores** are separate files with their own closure, no
  DOM, and export both `window.<NAME>` and `module.exports` so Node can load
  them. They never change F30 state and F30 never changes them.
- **Profile object** (`window.LS2.profile`, `window.CYBER.profile`, F30 meta
  inline): id, make, model, software, label, name, mark, title, version,
  exportsKey, filePrefix, isoValues, defaultIso, cropScale, hasModes/modes/
  modeInfo/defaultMode, hasQuality/qualityValues/qualityInfo/defaultQuality.
  The shared UI builds the camera registry `CAM_REG` (`window.CAMERAS`) from
  `{ meta, core, gpu }` pairs. Settings live per camera in `camState`.
- **Capture flow** (`finishCapture` in the page): `gpu.init()` ->
  `gpu.attachPreviewCanvas()` (no-op for LS2/Cyber) -> `gpu.capture(img, procOpts)`
  -> returns `{ dct }` -> `core.encodeJPEG(img, {...encOpts, dct})`. Any GPU
  error falls back to the CPU core (`core.process` then `core.encodeJPEG`).
- **Measured tables live in the cores.** GPU shaders read `gpuTables` from the
  core (`LIN, ENC, TONE, CF, HD, DL, HDCT`), so one set of numbers serves CPU
  and GPU. Never type a measured number into the shader file.
- **Live preview** (E58): WebGPU for all three cameras when available:
  video crop -> `copyExternalImageToTexture` -> box-average resample pass ->
  camera process shader (`mainPreview`/`mainPreviewB`) -> optional JPEG
  artifact shader (`fxWgsl`, Info sheet "Live preview" `#pvFxToggle`, default
  on, `localStorage 'f30pvfx'`, `?jpegfx=0/1`) -> WebGPU canvas `#gpuView`
  (`rgba8unorm`, storage binding). No `getImageData` on GPU frames. CPU
  fallback (no `navigator.gpu`/no adapter): E49 CPU core + camera JPEG on the
  2D `#view` canvas. `livePerf.preview` is `webgpu+jpegfx`, `webgpu` or
  `cpu+jpeg`; debug `variables.preview` reads it; `variables.previewArtifacts`
  is the toggle state. Each engine has its own GPU device, so `warmGpu` must
  call `attachPreviewCanvas(gpuView)` on every camera switch (fixes blank
  preview after returning to a warmed camera).
- **Capture encode** (E58): GPU process + FDCT, then the DCT arrays (plain
  `Float32Array` copies, not mapped ranges) transfer to
  `prototype/encode-worker.js`, which runs the core `encodeJPEG` (Q set,
  Huffman, DRI, EXIF, ICC) and transfers the JPEG back. No `Worker`, worker
  script error or timeout -> main-thread `encodeJPEG` (`encodePath: 'main'`;
  arrays are detached after transfer, so the pixel FDCT runs). Debug:
  `lastCapture.settings.encodePath` (`worker`/`main`), `variables.worker
  {supported, ready, failed, lastPath, lastMs, error}`. Cores' `encodeJPEG`
  accepts `{width, height}` with `opts.dct` (no pixel buffer).
- `variables.renderer` comes from `livePerf` (`webgpu`/`cpu`);
  `lastCapture.settings.renderer` is `webgpu` or `cpu`.
- **Debug upload** (preview host only): Info sheet block "Debug upload (test
  database)". Button `#dbgUploadToggle` ("Enable upload"). The page checks
  `GET ./api/debug/list` before it turns on, then stores the on-state in
  sessionStorage `f30dbgup`. When on, each capture POSTs multipart `file`
  (JPEG) + `meta` (JSON) to `./api/debug/upload`. Off by default.
- **Service worker**: change `CACHE` in `prototype/sw.js` (now
  `f30-camera-v26`) each time any shell file changes, and add any new shell
  file to `SHELL` (E58 adds `./encode-worker.js`). The phone caches the page, so the user must reload the page
  twice (or use a new `?rev=`) to get a new build.

## 5. How to work, step by step

1. Start of session: run the environment check in section 6. Do not trust
   old numbers; look at the exit status and the count.
2. Read the notebook entry and pipeline section for the task (section 3).
3. Make the smallest change that solves the task. Put camera numbers in the
   core or research file with a source. Put shared UI in the page. Put GPU
   work in the engine that owns that camera. Edit existing files first.
4. Run the check set for that change (section 6). If a check fails, find the
   cause. Do not weaken a check to make it pass.
5. If the change touches rendering, GPU, JPEG, or the page flow, test it in
   headless Chromium (section 6) before you deploy:
   - WebGPU engines: compare GPU output with the CPU core on a synthetic
     image with noise off; expect mean abs diff <= ~0.001 and max 1-2 codes;
     same quantisation set; then run the full UI flow with a fake camera
     stream and read `lastCapture` / `variables.gpu` / saved-file check.
   - Use temp files under /tmp and delete them when done.
6. Deploy preview only when asked (section 6), then verify the hosted copy.
7. Log the experiment in `experiments/experiment-log.md` with date and labels,
   and update the matching `docs/` and `research/` sections. Fix the Limits
   list in `docs/multi-camera-system.md` when a limit is closed or found.
8. Final message: say what changed, what you ran and its result, what you
   could not check. Never open with "Done" or "Fixed". State a phone limit in
   the same sentence as any phone claim.

## 6. Commands you can run (this computer: macOS, zsh)

Environment (check first): `node --version` (was v24.19.0), `python3 --version`
(3.9.6, with Pillow 11.3.0 and numpy), `ffmpeg`, `sips`, no exiftool.

Node checks (run from the project root):

```
node --check prototype/ls2-core.js
node --check prototype/cybershot-core.js
node --check prototype/compact-gpu.js
node --check prototype/encode-worker.js
node --check site/worker.js
node --check prototype/sw.js
node tools/camera_profiles_check.js        # was 58/58 after E58
node tools/ls2_core_check.js               # was 42/42
node tools/cybershot_core_check.js         # was 64/64
node tools/f30_core_check.js all           # was 15/15
node tools/f30_jpeg_check.js sums          # was 20/20
node tools/ls2_jpeg_check.js sums          # was 20/20
node tools/golden_image_check.js           # was 12/12
```

For the inline page script: extract the script text and run `node --check`
on it (the page has one inline `<script>` after the three `<script src>`
tags).

Python checks (need the core files; run when the matching encoder changes):

```
python3 tools/f30_jpeg_verify.py basic
python3 tools/f30_jpeg_verify.py refs 8
python3 tools/ls2_jpeg_verify.py basic
python3 tools/check_cyber_exif.py
```

Headless Chromium checks (need the WebGPU launch args below):

```
node tools/gpu_parity_check.js       # was 15/15 after E58 (noise off tolerance)
node tools/preview_worker_check.js   # was 24/24 after E58 (preview, artifacts, worker, fallbacks)
```

Playwright (not in the project; use the installed copy):

- Module: `/Users/markelysalinas/.npm/_npx/e41f203b7505f1fb/node_modules/playwright`
  (v1.66.1, Chromium 161). Require it by absolute path in a /tmp script.
- WebGPU launch args: `['--enable-unsafe-webgpu','--use-angle=metal','--ignore-gpu-blocklist']`.
- Local server: `python3 -m http.server 8795 --bind 127.0.0.1 --directory prototype`
  started in the background. Stop it when done.
- UI flow on a fake camera stream: open the page, click `#btnCam`, click
  `.camopt[data-cam="ls2"]` or `[data-cam="cyber"]`, click `#camDone`, click
  the shutter, then click `#rollClose` (the playback roll opens after each
  capture). Read `window.F30Debug.state()` (`lastCapture`,
  `variables.gpu`, `variables.renderer`, `variables.livePerf`).

Preview deploy (Freebuff Sites; connect the sites tools first):

1. Confirm the user asked for a deploy (or the task says so).
2. `load_tools {group:"sites"}` then call the deploy tool with
   `{action:"deploy", siteId:<from site/SITE_ID.txt>, environment:"preview", requestId:"<new id>", manifestPath:"deploy.json"}`.
   Read the real site id from `site/SITE_ID.txt` and the preview URL from
   `sites {action:"inspect"}`, do not trust this prompt for an id.
3. Verify: hosted page at `?rev=<short tag>` returns 200, hosted `sw.js`
   shows the new `CACHE`, new files return 200, then run a headless Chromium
   smoke test on the hosted URL (engine init, capture, JPEG bytes).
4. Log the deploy requestId and the observed state in the experiment entry.

Debug store (preview host only, no key):

1. Ask the user to test on the phone. On the phone: Info sheet -> "Enable
   upload" -> take the shots. (The page must be the new build: reload twice
   or use `?rev=`.)
2. `curl -s <preview origin>/api/debug/list` -> list of shots (id, camera,
   mode, quality, iso, name, bytes).
3. For each id: `curl -s "<origin>/api/debug/file?id=<id>" -o /tmp/...jpg` and
   `curl -s "<origin>/api/debug/meta?id=<id>" -o /tmp/...json`.
4. Analyze the JPEG with Python (Pillow + marker scan): 2048x1536 baseline,
   4:2:2, segments, EXIF Make/Model/Software/ISO, ICC present, bytes after
   EOI. Read meta: `lastCapture.settings`, `timingMs`, `encode`,
   `fileCheck`, `variables.gpu`, `variables.livePerf`, `variables.renderer`,
   `env`. Compare with the notebook targets. Record in the log as E<n+1>.
5. Clear the store: `curl -s -X POST <origin>/api/debug/clear`, and confirm
   `list` shows count 0. Delete the /tmp files.

## 7. Notebook update list

- `experiments/experiment-log.md`: one new dated entry `## E<n> - date - title`
  with Question, Change, FACT/OBSERVATION/OPEN LIMIT, and the checks that ran.
  F30-only history also has `experiments/rendering-comparisons.md` and
  `experiments/failed-approaches.md`; LS2 has `experiments/lumix-ls2-*.md`;
  Cyber-shot has `experiments/cybershot-experiment-log.md` (read it when the
  task touches Cyber-shot).
- `docs/architecture.md`: a new dated section when files, flow, delegate
  paths or hosting change. Also update the "Checks after a core change" list
  if the check set changes.
- `docs/rendering-pipeline.md`: a new dated section when a render stage
  changes.
- `docs/multi-camera-system.md`: when the camera system or its Limits change.
- `research/<camera>-image-science.md` and
  `research/iphone-capture-capabilities.md`: when you learn a new measured
  fact.
- `reference/CATALOG.md` / `research/*reference-dataset.md`: when you add
  reference files.

## 8. Current state at handover (end of 2026-12-27, after E58)

These are the last recorded facts. Recheck the ones your task depends on.

- **FACT**: Node checks at E58: `camera_profiles_check.js` 58/58,
  `ls2_core_check.js` 42/42, `cybershot_core_check.js` 64/64,
  `f30_core_check.js all` 15/15, `f30_jpeg_check.js sums` 20/20,
  `ls2_jpeg_check.js sums` 20/20, `golden_image_check.js` 12/12, Python
  basic/EXIF checks PASS, `node --check` on all scripts and the inline page
  script.
- **FACT**: Chromium browser checks at E58: `tools/gpu_parity_check.js` 15/15
  (noise off, mean abs diff 0-0.000109, max 0-2 codes, same Q set, bytes
  0-183 apart) and `tools/preview_worker_check.js` 24/24 (GPU preview for all
  three cameras with 0 `getImageData` calls, artifact shader on/off block
  structure, worker capture `encodePath: worker`, all fallbacks valid).
- **OBSERVATION** (Chromium 161 headless, Metal, WebGPU): the LS2 and
  Cyber-shot GPU engines match the CPU cores (mean abs diff 0-0.0002, max
  1-2 codes, same quantisation set), and cut the 2048x1536 process from
  about 2.5-2.8 s to 66-70 ms on the computer. Capture Huffman encode now
  runs in `encode-worker.js` (about 103 ms for F30 on the computer); CPU
  fallback stays on the main thread. Full UI flow with a fake stream gives
  `renderer: webgpu` for all cameras and correct EXIF (FUJIFILM; Panasonic
  DMC-LS2 LS2 prototype 0220; SONY DSC-W80 Cyber-shot prototype 0221).
- **OBSERVATION** (Chromium 161 headless, fake stream, desktop): GPU preview
  20-25 fps for all three cameras; E49 CPU + JPEG preview was 4-7 fps in
  Chromium 1260 (different viewport, rough comparison). Artifact shader
  on/off mean abs diff 1.53, horizontal 8-px block ratio 1.414 vs 1.297 off,
  vertical 1.108 vs 0.783. No-WebGPU CPU fallback preview 6 fps.
- **OBSERVATION** (real iPhone 17 Pro Max, E54, before E55): F30 capture used
  WebGPU (process 97 ms, encode 189 ms, total 350 ms; preview 13 fps). LS2 and
  Cyber-shot ran on the CPU core: LS2 total 1.7-2.4 s, Cyber-shot 1.7-6.2 s;
  live preview 7-11 fps (LS2) and 3-6 fps (Cyber-shot). WebGPU is available
  on this iOS 18.7 / Safari 27.2 phone even though older web notes said iOS
  18 has it off.
- **OPEN LIMIT**: E55 (LS2/Cyber GPU capture) has NEVER been run on the
  real iPhone. It is only proven in headless Chromium on the computer. The
  next phone test must confirm `lastCapture.settings.renderer: webgpu`,
  `variables.gpu` is non-null for LS2/Cyber, correct EXIF and speed.
- **OPEN LIMIT**: E58 (GPU preview, artifact shader, worker encode) has
  NEVER been run on the real iPhone. Desktop Chromium only. Phone fps,
  artifact look, worker time/memory and the canvas format warning
  (`rgba8unorm` vs preferred `bgra8unorm`) are unverified on iOS Safari.
- **OPEN LIMIT**: Save/share sheet outcome and the file after iOS Save are
  untested. Not yet captured on the phone: LS2 B&W, LS2 Sepia, LS2 Standard
  mode, Cyber-shot Sepia. No paired real-camera/iPhone scene exists for any
  camera except the F30 files already logged.
- **OPEN LIMIT**: GPU noise uses a hash RNG (same curves, different values
  from `Math.random`). GPU FDCT + core encodeJPEG output differs from the CPU
  path by 1-11 bytes in some cases (float rounding), with the same table.
- **HYPOTHESIS** (E54): `variables.gpu` was null in the LS2/Cyber debug
  records because those cameras had no engine then. The registry now
  attaches one. Confirm on the phone.

Hosting (recorded at E55, verify with `sites inspect`):

- Preview URL: `https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera?rev=e55`
- Site id (also in `site/SITE_ID.txt`): `3f6a9c2e-7d41-4b8a-9e15-2c8b5d7f4a10`
- Preview bindings: D1 `DB` (table `debug_shots`) + R2 `FILES` (prefix `shots/`),
  preview environment only. Production is not published.
- Last preview deploy: requestId `e55-gpu-ls2-cyber-preview-20261227-a`, state
  succeeded, published true. Hosted smoke test passed (both engines init,
  LS2 10197 B qset 0, Cyber-shot 7623 B qset 0).
- Service worker cache on the host: `f30-camera-v25` (E55 build). E58 local
  cache is `f30-camera-v26`; not deployed yet.

## 9. Open next steps (pick with the user, do not do them all)

1. Deploy E58 preview only if the user asks, then real-phone test: reload
   (`?rev=e58`, twice if the old cache stays), enable debug upload, take F30,
   LS2 and Cyber-shot shots at ISO low and high. Check
   `lastCapture.settings.renderer`, `encodePath` (`worker` expected),
   `variables.preview` (`webgpu+jpegfx`; `webgpu` with the artifact toggle
   off; `cpu+jpeg` if WebGPU preview failed), `variables.worker`, fps and
   EXIF. Read the store with the debug workflow, log the entry, clear the
   store.
2. If a phone capture runs slow or the preview is blank: check `renderer`,
   `encodePath`, `variables.worker.error`, `gpu.describe()` and
   `lastCapture.settings.renderer`. Fallbacks to `cpu` or `main` are silent by
   design.
3. Real-phone checks still open from E54/E55: LS2 B&W/Sepia/Standard,
   Cyber-shot Sepia, Save sheet outcome, preview fps and artifact look.
4. Untested phone cases from E54 list (LS2 B&W/Sepia/Standard, Cyber Sepia,
   Save sheet).
5. Accuracy work only with measured data (see `docs/validation-methodology.md`).
   Never tune to a single noisy frame.

## 10. Pitfalls that caused bugs before

- WGSL has no ternary `?:`; use `select()`. `target` is a reserved word in
  WGSL; use another name.
- When you add or change any file that `sw.js` caches, bump `CACHE`. A phone
  with the old cache shows the old page.
- The F30 core markers must stay exact. Do not add code after the
  `window.F30 = {...};` line.
- Do not copy camera numbers between cameras. Each measured table belongs to
  one camera. Generic helper code may be shared.
- `variables.gpu` and `lastCapture` come from `debugState()`; keep its shape
  compatible with the debug store analysis (`meta.lastCapture.settings`,
  `meta.variables.gpu`, ...).
- Do not trust `sites inspect` quota snapshots for store state; use
  `/api/debug/list` as the evidence.
- Delete /tmp test scripts, screenshots and downloaded shots when done. Keep
  temp files out of the project folder.
- Do not run `git` commands that change state; there is no git repository.

## 11. What to reply first

Send a short message with:
- the results of the environment checks (section 6, first batch),
- the last experiment number you found in `experiments/experiment-log.md`,
- the current `CACHE` value in `prototype/sw.js`,
- one sentence asking what the user wants to do next (or confirm the task the
  user already gave you).

Do not make any edit or deploy before that.

--- END HANDOVER PROMPT ---
