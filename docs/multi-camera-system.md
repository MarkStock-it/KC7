# Multi-camera system (F30 + Lumix DMC-LS2)

The page now runs two independently reconstructed cameras. Everything runs
on the device; no image leaves it and no network is needed after first load.

## Use

- **Camera key** (left of the Info key, shows `F30` or `LS2`): opens the
  "Camera look" sheet. One card per camera shows its badge, full name and
  short facts. Tap a card to switch: the label, viewfinder mark, page
  title, ISO list, crop, Info sheet and options change at once, and the
  sheet stays open. The default on load is always the FinePix F30.
- **ISO dial**: F30 has 100/200/400/800/1600/3200; LS2 has 80/100/200/400
  (the camera's real list). Each camera remembers its own ISO.
- **Mode key** (shown only for the LS2, left of Info): opens the same sheet
  at the camera options. Under the cards are the LS2 picture mode chips —
  Natural, Standard, Vivid, Cool, Warm, B&W, Sepia — and the JPEG quality
  chips — Fine or Standard JPEG. The key face shows the active code (STD,
  WARM, SEP ...). The F30 card shows no options rows. Picture Adjustment
  (Natural/Standard/Vivid) and Colour Effect (Cool/Warm/B&W/Sepia) are
  noted in the Info sheet; the chips are the seven measured single settings
  (mixed combinations are not measured and not offered). Done, the X key,
  the dark backdrop or Escape closes the sheet.
- **Look wheel**: same control for both cameras; it blends the rendering
  with the input. Each camera keeps its own value.
- **Shutter / file / fake stream**: identical flow. The active camera's
  core and crop are used for preview, capture, picked photos and the saved
  JPEG. The saved file name shows camera, mode, ISO, quality and look:
  `f30_proto_iso100_look100_<ts>.jpg`,
  `ls2_proto_standard_iso80_fine_look100_<ts>.jpg`.
- **Playback roll**: shots from both cameras stay in the same session roll;
  each slide keeps its own camera, title, metadata and compare toggle.
- **Info sheet**: the top half switches between the F30 notes and the LS2
  notes; the Saved file check and Debug state below are common. The debug
  JSON includes `activeCamera`, `cameras`, `camState`, `mode`, `quality`
  and both core export lists (`coreExports.f30`, `coreExports.ls2`).

## How it works

| file | role |
| --- | --- |
| `prototype/f30-camera.html` | page + F30 core (unchanged contract) + shared UI and registry |
| `prototype/ls2-core.js` | LS2 rendering core and JPEG encoder module |
| `prototype/sw.js` | caches page, LS2 core, manifest and icons (cache `f30-camera-v11`) |

The shared UI builds `window.CAMERAS` (F30 + LS2 profiles). Every camera
has its own `process`, `encodeJPEG`, parameter tables, ISO list, modes and
framing crop. The F30 core line

`window.F30 = { process, encodeJPEG, Q, ISO, curveCode, crop };`

is unchanged; F30 tools still extract the core by its markers. LS2 lives in
its own file and is not read by the F30 core. Details:
`research/camera-profile-architecture.md`.

## LS2 profile in one page

- **Tone**: Kodak table measured on `LS2hMULTI2560F` (white step 224.5 ->
  255), shadow power 1.03 to zero, hard clip; Cool/Warm gains then a
  hue-preserving highlight clip (E56). No shadow tint (LS2 daylight
  neutrals are near neutral, unlike the F30 blue shadow lift).
- **Colour**: Lab LCh hue bands fitted on two LS2 charts (reds +20 % +4°,
  orange +13 % +3°, foliage +35 % -8.8°, cyan +16 % +18°, bluish green
  -10 % +15°, blues +30 %, purple +33 % -3°, magenta +23 % -7.5°, greens
  and yellows smaller), gamut-limited. Core check mean miss about 2.7
  chroma codes and 0.8 hue degrees.
- **Modes**: Natural chroma ×0.88 and lift 0.953; Vivid ×1.17; Cool and
  Warm linear gains from the chart fit; B&W = Rec.601 luma; Sepia = luma +
  (26.5, -9.5, -30.5).
- **ISO noise/detail**: ISO 80/100/200/400 noise curves measured on saved
  files (strong chroma noise, shadow-weighted luma noise at ISO 400);
  softness grows with ISO (gaussian 1.05/1.05/1.40/1.75 px at 2560 reference)
  plus edge softness toward the frame edge; no sharpening stage.
- **JPEG**: 4:2:2 (horizontal landscape, vertical portrait), measured 20
  table pairs, standard Annex K Huffman tables, same segment layout as the
  camera (single DQT/DHT + DRI 0 in landscape, split DQT/DHT and no DRI in
  portrait), compact Panasonic EXIF plus an sRGB ICC profile (prototype
  addition).
- **Crop**: centre 24/35 of the 4:3 frame (35 mm equivalent LS2 wide end on
  the 24 mm iPhone main camera), wider than the F30's 2/3. Long side up to
  2048 px.

Full measurements and limits: `research/lumix-ls2-image-science.md`.

## Checks (all run 2026-12-26)

```
sed -n '/^<script>$/,/^<\/script>$/p' prototype/f30-camera.html | sed '1d;$d' > /tmp/f30_inline.js && node --check /tmp/f30_inline.js
node --check prototype/ls2-core.js
node tools/f30_core_check.js all                 # F30 unchanged
node tools/f30_jpeg_check.js sums
python3 tools/f30_jpeg_verify.py basic
node tools/ls2_core_check.js all                 # LS2 targets: 39 passed
node tools/ls2_jpeg_check.js sums
python3 tools/ls2_jpeg_verify.py basic
python3 tools/ls2_jpeg_verify.py refs 10         # set choice samples
python3 tools/ls2_jpeg_verify.py all             # 46/79 exact, 68/79 within 2 sets
python3 tools/check_ls2_exif.py --quiet          # 79/79 originals
node tools/camera_profiles_check.js              # 34 passed
python3 tools/ls2_lab.py                         # comparison sheets + noise table
```

Results are saved in `experiments/ls2_core_check.txt`,
`experiments/ls2_jpeg_verify_basic.txt`, `experiments/ls2_jpeg_refs.txt`,
`experiments/multi_camera_check.txt`, `experiments/ls2_lab_summary.txt`,
`experiments/ls2_noise_roundtrip.txt`.

Browser check (local page, fake camera stream, 2026-12-26): page loads both
cores; the camera key opens the "Camera look" sheet with an F30 card and an
LS2 card; the LS2 card shows 7 mode chips and the Fine / Standard JPEG
chips, the F30 card hides the option rows; per-camera state stays
isolated; Info sheet switches; F30 capture writes
`f30_proto_iso100_look100_...jpg` (Q set 3, 422, DRI 4); LS2 Warm +
Standard JPEG capture writes `ls2_proto_warm_iso80_normal_look100_...jpg`
(Q set 19/20 sums 716/1114, 422h, DRI 0) with
E1(240) E2(604) DB(132) C0(17) C4(418) DD(4), EXIF Make Panasonic / Model
DMC-LS2 / Software LS2 prototype / ISO 80 / ExifVersion 0220 / ColorSpace 1;
LS2 portrait capture gives mode 422v with DB(67) DB(67), four DHT segments
(31/181/31/181) and no DRI. No console errors.

Hosted preview (published for testing only, 2026-12-26, preview deploy
`ls2-review-fixes-20261226-a`):
`https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera`
(add `?rev=<tag>` to bypass an old service worker cache). Served page
165,762 B, `ls2-core.js` 42,428 B with the new profile fields, `sw.js`
cache `f30-camera-v11`. After one reload to let the new worker take over
(rev=review3), the hosted page shows the new LS2 profile labels and
`camSheet`; with a fake stream: LS2 Standard/Fine capture writes
`ls2_proto_standard_iso80_fine_look100_...jpg` (439x329, Q set 1/20 sums
261/392, 422h, DRI 0, 35,862 B, Panasonic/DMC-LS2 EXIF, 240/604/132/17/418/4
segments); console empty. The first load after a deploy can still run the
old cached core until the new service worker reloads the page.

## Review fixes (2026-12-26)

- Camera sheet: switching back to the F30 hid the LS2 option rows again
  (the early return left them visible). Hidden flags are set before the
  return now.
- Shared code: each profile's option builders read its own state in
  `camState[this.id]`, not the active camera's globals. LS2 display
  metadata (`mark`, `title`, `qualityInfo`) is in its profile. `camState`
  is built from profile defaults. One generic crop uses `cropScale` per
  profile. Info-sheet blocks use `data-info`. Shared labels no longer say
  "Lumix"; debug core exports come from the registry.
- Capture: the active camera is snapshotted when the shot starts and
  camera switching is ignored while busy. One full-frame canvas read
  instead of two.
- LS2 Info sheet: the noise/detail paragraph now matches the core values
  (1.05/1.05/1.40/1.75 px blur, 0.70 px edge blur), replacing stale
  numbers (0.45/0.8/1.25 px, 0.35 px).
- Service worker cache bumped to `f30-camera-v11`.

## Limits (plain)

## Limits (plain)

- All LS2 accuracy checks use synthetic charts and decoded original LS2
  files. There is no paired LS2/iPhone photo of the same scene yet.
- The iPhone input is processed sRGB, not RAW, so phone sharpening and
  noise reduction remain in the input.
- Blue/purple LS2 chroma is limited by sRGB gamut; Fine JPEG table choice
  is approximate (58 % exact set, 86 % within two sets on reference files).
- White-balance presets, mixed picture modes, lens distortion, coma,
  vignetting and the exact noise-reduction algorithm are not modelled.
- Tested on a real iPhone (E51, E54): F30 ISO 100/3200, LS2 natural, vivid,
  warm, cool, JPEG Fine and Standard, Cyber-shot Standard, B&W and Vivid
  (ISO 100 and 3200) captures; files are 2048×1536 4:2:2 baseline JPEG with
  the expected EXIF. Not tested: LS2 B&W and Sepia, LS2 Standard mode,
  Cyber-shot Sepia, Files EXIF/ICC display after Save, share/save result.
- Measured phone speed (E54): F30 capture uses the GPU path (350 ms); LS2
  and Cyber-shot capture ran on the CPU core (LS2 1.7–2.4 s, Cyber-shot
  1.7–6.2 s per shot) and live preview drops to 3–11 fps there. E55 adds
  WebGPU capture paths for LS2 and Cyber-shot (`compact-gpu.js`); checked in
  Chromium only, not yet on the phone. E58 moves live preview to WebGPU for
  all cameras (shared `KC7GPUPreview`, optional JPEG artifact shader) and
  capture Huffman encode to `encode-worker.js` (main-thread fallback); still
  checked in desktop Chromium only, never on the phone.
- WebGPU was present and worked on the test phone (iOS 18.7 / Safari 27.2,
  E54), although caniuse lists iOS 18.x as off by default.
- Hosted preview is published for testing only. E52/E53 add an opt-in debug
  upload block in the Info sheet (off by default, press Enable upload; no
  key) so real-iPhone test photos and their debug state go to the preview
  site database/R2 and can be read directly from `/api/debug/*`.

## Add a third camera

1. Add `prototype/<name>-core.js` with its own closure and `profile`
   (including `mark`, `title`, `cropScale`, modes, qualities and their
   display labels).
2. Add one `<script src="./...">` line before the page script, add its
   profile/core pair to the `CAM_REG` source list, and add a
   `<dl data-info="<id>">` block in the Info sheet. The camera chooser
   cards, settings defaults and option rows come from the profile.
3. Add its tools and extend `camera_profiles_check.js`; add the file to the
   service-worker shell and bump `CACHE`.
4. Re-run the F30 checks unchanged and all camera checks.
See `research/camera-profile-architecture.md` for the profile fields.
