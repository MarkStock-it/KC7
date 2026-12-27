# Camera profile architecture

How two (and later more) cameras live in one app without sharing
camera-specific assumptions.

## What exists now

```
prototype/
  f30-camera.html   page, F30 core (inline, unchanged contract), shared UI
  ls2-core.js       Lumix DMC-LS2 core module (own process + encodeJPEG)
  sw.js             PWA shell (caches f30-camera.html + ls2-core.js + manifest + icons)
  manifest.webmanifest
```

- **FACT**: the F30 core is the section of the inline page script from
  `'use strict';` to the line
  `window.F30 = { process, encodeJPEG, Q, ISO, curveCode, crop };`.
  It is unchanged by the multi-camera work. `tools/f30_core_check.js`,
  `tools/f30_render.js`, `tools/f30_jpeg_check.js` still extract it by the
  same two markers and pass.
- **FACT**: the LS2 core is a separate file with its own closure and no DOM
  access. It exposes `window.LS2 = { version, process, encodeJPEG, Q, ISO,
  modes, modeList, curveCode, toneTable, profile, bpp }` and, under Node,
  the same object via `module.exports`. It repeats the small generic
  helpers it needs (sRGB transfer, Lab, DCT, Huffman tables, ICC bytes) so
  it runs alone and cannot alter F30 state. Helper code is generic
  infrastructure; every measured number in `ls2-core.js` is LS2's own.
- **OBSERVATION**: the shared UI builds a small registry:
  `CAM_REG = { list, profiles, get, next }`, published as `window.CAMERAS`.
  A profile is an object:

| field | F30 | LS2 |
| --- | --- | --- |
| `id`, `name`, `label`, `mark`, `title` | f30 / Fujifilm FinePix F30 / F30 / FinePix F30 / "Fujifilm FinePix F30 rendering prototype" | ls2 / Panasonic Lumix DMC-LS2 / LS2 / Lumix DMC-LS2 / "Panasonic Lumix DMC-LS2 rendering prototype" |
| `make`, `model`, `software` | FUJIFILM / FinePix F30 / KC7 emulation - F30 prototype | Panasonic / DMC-LS2 / KC7 emulation - LS2 prototype |
| `version` | `f30-core-inline` | `ls2-core-1.0` |
| `core` | `window.F30` | `window.LS2` |
| `isoValues`, `defaultIso` | 100..3200 / 100 | 80, 100, 200, 400 / 80 |
| `hasModes`, `modes`, `modeInfo`, `defaultMode` | false | true, seven measured renderings / standard |
| `hasQuality`, `qualityValues`, `qualityInfo`, `defaultQuality` | false | true, fine/normal, labels Fine / Standard JPEG, default fine |
| `cropScale`, `crop(vw, vh)` | 2/3; centre of 4:3 (36 mm equiv on 24 mm phone) | 24/35; centre (35 mm equiv) |
| `filePrefix` | `f30_proto` | `ls2_proto` |

- **FACT**: each profile's `processOpts(iso, strength, noise)`,
  `encodeOpts(iso)` and `tag()` read that camera's own state from
  `camState[this.id]`: mode and quality only when the profile has them.
  `encodeOpts` carries only `iso` plus `quality` (the LS2 encoder does not
  use `mode`). No option builder depends on the active camera's globals,
  so LS2 settings cannot leak into F30 output or vice versa. The F30 core
  also ignores unknown options (tested).
- **FACT**: settings are stored per camera in `camState`, built from each
  profile's `defaultIso`, `defaultMode` and `defaultQuality` (F30 is the
  default camera when present). `setCamera(id)` saves the current camera's
  values, loads the target's values (validated against that camera's
  lists), rebuilds the ISO chips, mode chips, quality chips, labels, mark,
  page title and Info-sheet section, and re-sizes the preview for the new
  crop. Switching does not touch the playback roll: every shot keeps its
  own camera label, mode, quality, output size and JPEG.
- **FACT**: capture snapshots the active camera object at shutter/file
  start and passes it to `finishCapture(cam, ...)`; `setCamera` ignores a
  switch while a capture is busy. A shot therefore cannot be encoded with
  another camera's core or crop. The capture reads the frame once and
  keeps a copy for the compare view instead of reading the canvas twice.
- **FACT**: the Info sheet blocks carry `data-info="<id>"`;
  `syncCameraUI` shows the active camera's block and hides the others, so
  a new camera adds one `<dl data-info="...">` block without editing the
  show/hide code. The camera chooser cards and option rows are built from
  profile metadata.
- **FACT**: the sharing boundary is the `process(img, opts)` /
  `encodeJPEG(img, opts)` interface and the profile object. The UI knows
  nothing about Lab bands, tone tables, ISO noise or quantisation sets.

## Rules for a new camera

1. Create `prototype/<name>-core.js` with a self-contained closure and
   export `<NAME>` plus a `profile` object (id, make, model, software,
   label, name, mark, title, version, exportsKey, filePrefix, isoValues,
   defaultIso, cropScale, hasModes/modes/modeInfo/defaultMode,
   hasQuality/qualityValues/qualityInfo/defaultQuality). No DOM, no
   reading other camera cores.
2. Every measured number comes from that camera's own reference files and
   is cited in `research/<camera>-*.md` and `experiments/<camera>-*.txt`.
   Generic helpers may be copied or shared; camera values never are.
3. Add the core script tag before the inline page script and add its
   `{ meta: window.<NAME>.profile, core: window.<NAME> }` pair to the
   `CAM_REG` source list. `crop` is made from `cropScale`; no metadata is
   patched in shared UI.
4. Settings defaults, camera chooser cards and option rows pick up the
   profile automatically. Add a `<dl data-info="<id>">` block in the Info
   sheet with FACT/OBSERVATION/HYPOTHESIS/OPEN LIMIT notes.
5. Add `tools/<name>_core_check.js`, `tools/<name>_render.js`,
   `tools/<name>_jpeg_check.js`, `tools/<name>_jpeg_verify.py`,
   `tools/<name>_lab.py`, and extend `tools/camera_profiles_check.js`.
6. Add the new core to `prototype/sw.js` SHELL and bump `CACHE`.
7. Re-run the F30 checks unchanged (`f30_core_check.js all`,
   `f30_jpeg_check.js sums`, `f30_jpeg_verify.py basic`) and the camera
   profile checks.

## Why not a bigger framework

- **OBSERVATION**: two cameras need one interface (`process`,
  `encodeJPEG`), one metadata object and one settings store. A plugin
  loader, class hierarchy or config language would add code without a
  second use yet. The registry is a plain object built in the page script
  (`CAM_REG`), and each core is an independent closure. That is enough to
  add a third camera as a new file and one entry.

## Checks

`node tools/camera_profiles_check.js` — metadata, separate parameter
tables, functional isolation on the same input, option isolation (LS2 mode
on F30, unsupported ISO fallback), repeatability, quant-table mutation
isolation, encoder option isolation, framing crops for landscape and
portrait, page wiring and service-worker shell. Output stored in
`experiments/multi_camera_check.txt`.
