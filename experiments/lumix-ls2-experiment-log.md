# Lumix DMC-LS2 experiment log

Every LS2 experiment, in order, with its evidence. Labels: FACT, OBSERVATION,
HYPOTHESIS, ASSUMPTION, OPEN LIMIT. Related files: `experiments/ls2_*.txt`,
`experiments/lab_ls2/`, `research/lumix-ls2-image-science.md`,
`research/lumix-ls2-reference-dataset.md`.

---

## LS2-E1 (2026-12-26): collect and verify the reference set

- What: searched Imaging Resource, Photography Blog and other galleries;
  downloaded original full-size DMC-LS2 files into `reference/lumix/raw/`.
- Result: 79 files kept (196 MB); 2 non-original files removed
  (`LS2hSLI080.JPG` not camera output, `ls2_ir_YP*.JPG` had no camera EXIF).
- Evidence: `tools/check_ls2_exif.py`, `experiments/ls2_exif_check.txt`,
  `reference/lumix/CATALOG.md`: all 79 have Make Panasonic, Model DMC-LS2,
  Software Ver.1.0, ExifVersion 0220, sizes 2560x1920 / 1920x2560 (one
  2048x1536).
- Decision: `reference/raw/` (F30) is untouched and separate.

## LS2-E2 (2026-12-26): tone curve from the Kodak strip

- What: measured the 20 Kodak Gray Scale steps on `LS2hMULTI2560F.JPG`
  (white step 224.5). Checked the shadow continuation on darker patches.
- Result: table 224.5 .. 19.9; shadow linear-light slope 1.03; white step
  224.5 means the camera leaves ~12 % headroom, so the prototype maps white
  to 255 (exposure anchor) and clips above the white step.
- Model: table as direct LUT on linear luma; core check max abs miss 0.84
  code (threshold 1.5).
- Evidence: `research/lumix-ls2-image-science.md` (tone), `ls2_core_check.js
  tone` in `experiments/ls2_core_check.txt`.

## LS2-E3 (2026-12-26): colour measurement on two charts

- What: measured 24 ColorChecker patches on `LS2DB_STD.JPG` (DaveBox) and
  `LS2hMULTI2560F.JPG`; computed Lab LCh deltas against published sRGB.
- Result: agreement on 14 colour patches + hue-only on green/yellow; 6
  patches conflict or have different light and were not targeted (blue sky,
  purplish blue, light skin, yellow chroma, orange-yellow chroma defaults
  etc.). Dark skin L* is -3.5..-3.9 on both charts. Neutrals: no cast in
  daylight (R/G 0.975-1.012, B/G 0.991-1.025); chart lavender cast belongs
  to that shot.
- Model: 13 smooth Lab hue bands (see core), neutrals skipped, no shadow
  tint stage.
- First try (in-context scratch): bands were drawn from the averaged dC/dh
  table; check gives mean miss dC 2.7, dh 0.8; blue and purple under-gain
  because sRGB cannot hold the measured chroma at the input lightness
  (documented, not chased).
- Evidence: `ls2_core_check.js colour` in `experiments/ls2_core_check.txt`.

## LS2-E4 (2026-12-26): picture modes on the same scene

- What: compared `LS2DB_NAT/STD/VIV/COOL/WARM/BNW/SEP` (same camera, same
  exposure, ISO 80).
- Result: Natural = chroma x0.884 (sd 0.03), L* -1.3; Vivid = chroma x1.173
  (sd 0.06); Cool linear gains R 0.730 G 0.951 B 1.340 (rms 0.031); Warm
  R 1.161 G 0.946 B 0.645 (rms 0.022); B&W = Rec.601 luma of Standard;
  Sepia = luma + (26.5, -9.5, -30.5).
- Model: Natural and Vivid scale chroma in the Lab band stage and Natural
  applies linear light lift 0.953; Cool/Warm gains apply after tone in
  linear light; B&W/Sepia replace RGB after 8-bit encoding. Core check
  passes all mode tests; Vivid mean ratio 1.12-1.17 (gamut-limited
  patches).
- Decision: expose the 7 modes as the camera's measured renderings; do not
  combine Picture Adjustment and Colour Effect (not measured).

## LS2-E5 (2026-12-26): white balance files

- What: inspected `LS2HOUSEWB*`, `LS2MUSWB*`, `LS2FARWTT/W`, `LS2FOR` etc.
  series (auto / daylight / cloudy / halogen / white set).
- Result: differences between white-balance variants of a scene are large
  channel-balance offsets (for example tungsten vs daylight files). No
  preset stage was built: the prototype has no WB control, the phone input
  already carries its own white balance, and the variants were inspected
  visually rather than fitted.
- Decision: LS2 profile adds no cast and no shadow tint; WB presets are an
  OPEN LIMIT (not exposed).

## LS2-E6 (2026-12-26): JPEG container audit

- What: parsed all 79 files with Pillow and a byte parser: segment order,
  DQT tables, SOF sampling, DHT layout, DRI, restart markers, APP1 size.
- Result: no APP0 JFIF; APP1 Exif 2.2 with MakerNote + thumbnail (14-28 kB);
  no ICC. Landscape (68): one DQT segment (payload 130), SOF0 2x1 (4:2:2
  horizontal), one DHT segment (payload 416), DRI value 0; portrait (11):
  two DQT segments (65 each), SOF0 1x2 (4:2:2 vertical), four DHT segments
  (payload 29/179/29/179), no DRI. No restart markers in any file. 20
  distinct (luma, chroma) quant pairs.
- Decision: encoder copies this layout, adds compact EXIF and APP2 ICC
  (prototype deviation, same as F30, because iOS Files showed untagged
  JPEG as Display P3 before).
- Evidence: `research/lumix-ls2-image-science.md` (JPEG), `tools
  /ls2_jpeg_verify.py basic` in `experiments/ls2_jpeg_verify_basic.txt`.

## LS2-E7 (2026-12-26): ISO noise measurements

- What: measured saved-file patch sigma on `LS2DBI080..400` (24 patches),
  PB flat daylight windows and SLI coloured patches.
- Result: overall sigma luma/chroma 80: 1.96/3.09, 100: 2.21/3.40,
  200: 2.07/5.08, 400: 3.32/7.46; ISO 400 by code 31..244 luma
  7.03/5.8/4.0/2.2/1.56/0.74, chroma 7.3-9.3 mid; PB ISO 80 flats luma
  1.1-1.2, chroma 2.1-2.5. LS2 has much more chroma noise than F30 at the
  same ISO.
- Model: shadow-weighted luma sigma `0.90 + ISO.y*wY(code)`; 4 px chroma
  blobs with sigma `ISO.c*wC(code)*0.75`. Iteration 1: `0.85 + y` with
  CW 0.63 was low on luma (-0.3) and chroma (-20 % after JPEG); iteration
  2 raised ISO80/100 y to 1.25/1.55, base to 0.90 and CW to 0.75.
- Check: end-to-end saved-file table `experiments/ls2_noise_roundtrip.txt`
  sits on the ISO 400 luma targets within 0.1-0.7 (slightly above) and
  chroma 8.0 vs 7.3-9.3; ISO 80 luma 0.9-2.3, chroma 1.1-3.0.

## LS2-E8 (2026-12-26): detail, sharpening and edge softness

- What: 10-90 % edge rise on resolution charts and ISO series; radial
  comparison centre vs frame edges; overshoot check.
- Result: RES Fine rise 2.44 px, Normal 2.55; no overshoot (±0.01-0.02:
  no sharpening stage). Centre 1.76, left edge 2.42, right edge 2.79 px;
  wide 2.38, tele 2.74. ISO series rises growing to about 3.2-4.0 px at
  ISO 400.
- First model (scratch): base blur 0.45 px at 2560 reference gave a core
  edge rise of only 0.85 px (pixel-grid baseline 0.80 px): a sub-pixel
  gaussian is nearly a no-op on sampled pixels. Changed to 1.05 px at ISO
  80/100, 1.40 at ISO 200, 1.75 at ISO 400; corner extra 0.70 px. Core
  edge rise: ISO 80 centre 2.23, right edge 2.69; ISO 200 3.07; ISO 400
  3.72 px; 1024 px image 1.01 px.
- Radial weight: first normalised to the corner (weight 0.27 at mid-edge)
  gave only +0.09 px edge softness; changed to reach 1.0 at the frame edge
  (and clamped at corners) → +0.46 px, close to measured +0.66.
- Evidence: `ls2_core_check.js detail` in `experiments/ls2_core_check.txt`.

## LS2-E9 (2026-12-26): JPEG encoder build, calibration and bug fix

- Built `LS2.encodeJPEG` in `prototype/ls2-core.js`: measured 20 sets,
  4:2:2 h/v, split segments, DRI 0 landscape, compact EXIF, APP2 ICC.
- Bug found by `ls2_jpeg_verify.py basic`: PSNR 6 dB and wrong scan bytes.
  Cause: the canonical Huffman builder never incremented `code` per symbol,
  so all code words were 0. Fixed; basic PASS (PSNR 33-48 dB on synthetic
  cases; all structure checks OK).
- Table selection: first budget Fine 3.85 bpp, Normal 1.75 bpp. Fine gave
  sets too coarse for charts and Normal picked sets 10-13 instead of the
  measured Normal sets 19-20. After measuring actual sizes at set 19/20 on
  the Normal refs (FAR-N set 19 is 2.70 bpp, set 20 is 1.85), budget was
  set to Fine 4.10 bpp over sets 1-20 and Normal 2.0 bpp over sets 19-20
  only.
- Result on all 79 decoded references at native size: exact set 46/79
  (58 %), within 2 sets 68/79 (86 %), 3/3 Normal files exact. Open:
  camera Fine choice varies between sets at similar bpp; not fully
  predicted.
- Evidence: `experiments/ls2_jpeg_verify_basic.txt`,
  `experiments/ls2_jpeg_refs.txt`.

## LS2-E10 (2026-12-26): multi-camera architecture and UI

- LS2 core kept in its own file `prototype/ls2-core.js` (no F30 core
  changes). F30 core extraction lines unchanged.
- Added registry (`window.CAMERAS`), per-camera `camState`, camera key
  (`#btnCam`), LS2 mode/quality key + pop-up (`#btnMode`, `#modePop`,
  `#modeChips`, `#qualityChips`), dynamic ISO chips, camera-aware Info
  sheet, mark, title, status, shot titles and filenames, debug fields.
- Service worker cache `f30-camera-v8` with `ls2-core.js` in the shell;
  manifest renamed "F30 + LS2 Camera".
- Checks: `camera_profiles_check.js` 27/27 PASS; F30 checks unchanged and
  PASS; inline syntax check PASS.

## LS2-E11 (2026-12-26): browser tests with a fake camera stream

- Local page over `http://127.0.0.1` with `navigator.mediaDevices.getUserMedia`
  replaced by `canvas.captureStream`.
- Results: page loads F30 and LS2; F30 default UI unchanged (mode key
  hidden, ISO 100); camera key switches and restores ISO/mode/quality;
  Info sheet switches between F30 and LS2 text; no console errors.
- F30 landscape capture: 853x640, Q set 3/20 sums 80/118, 422, DRI 4,
  254,817 B, file `f30_proto_iso100_look100_...jpg`.
- LS2 landscape capture: 878x658, Standard, ISO 80, JPEG Fine, Q set 1/20
  sums 261/392, mode 422h, DRI 0, 173,203 B, file
  `ls2_proto_standard_iso80_fine_look100_...jpg`, saved-file check shows
  E1(240) E2(604) DB(132) C0(17) C4(418) DD(4) and EXIF Make Panasonic,
  Model DMC-LS2, Software LS2 prototype, ISO 80, ExifVersion 0220,
  ColorSpace 1.
- LS2 portrait capture (960x1280 stream): 658x878, mode 422v, DQT segments
  DB(67) DB(67), DHT segments 31/181/31/181, no DRI, title "4:2:2
  portrait".
- Not checked: real iPhone camera, Save/Share sheet, Files EXIF display.

## LS2-E12 (2026-12-26): offline comparison lab

- `tools/ls2_lab.py` renders 11 reference cases (7 modes on DaveBox, ISO
  400, multi chart, portrait, PB scene) into `experiments/lab_ls2/` with
  reference | prototype and F30 | LS2 sheets, plus a synthetic
  published-ColorChecker patch sheet (same input into both cameras), plus
  a saved-file noise table.
- Important caveat recorded in the summary: the reference cases feed a
  decoded LS2 JPEG back into the LS2 core, so the tone curve applies a
  second time (outputs brighter, higher chroma than the reference). Those
  metrics show direction and mode behaviour only. The patches case is the
  paired comparison: F30 and LS2 give different output on the same input
  (LS2 darker shadows and higher mean chroma; F30 p5 luma 68.2 vs LS2
  53.0, mean chroma 31.4 vs 33.6).
- Bug found while building the lab: both render calls shared one temp
  output path and the LS2 image was opened after the F30 render; fixed by
  opening each image immediately.
- Evidence: `experiments/ls2_lab_summary.txt`,
  `experiments/ls2_noise_roundtrip.txt`, `experiments/lab_ls2/`.

## LS2-E13 (2026-12-26): review cleanup (E38)

- Request: fresh-eyes review of the LS2 multi-camera change; simplify,
  find bugs and shared-code leaks, say what remains before done.
- Fixed from the LS2 side: profile now carries `mark`, `title` and
  `qualityInfo` so shared UI no longer patches LS2 metadata or hardcodes
  LS2 quality labels; option builders read `camState[this.id]` and
  `encodeOpts` no longer sends the unused `mode`; crop uses profile
  `cropScale`; camera sheet option rows hide for the F30 (bug); capture
  uses a camera snapshot and blocks camera switching while busy; LS2 Info
  sheet softness text corrected to the core values (1.05/1.05/1.40/1.75 px,
  edge +0.70 px); stale core comments fixed and unused `LS2_Q_SUMS`
  removed; SW cache bumped to `f30-camera-v11`.
- No LS2 rendering value changed: `ls2_core_check.js all` 39/39 PASS,
  `ls2_jpeg_check.js sums` OK, `ls2_jpeg_verify.py basic` PASS, and the
  F30 regression is unchanged (Y 0.18–0.20 / C 0.21–0.22, same range as
  before).
- Verification and remaining limits: `experiments/experiment-log.md` E38
  and `experiments/prototype_validation.txt` section 28.

## 2026-12-27: E49 compressed live preview and JPEG artifacts

- OBSERVATION: LS2 originals (79) block ratio median 1.053 (p10 1.028,
  p90 1.093); Standard JPEG 1.104-1.205. Chromium capture: Fine 1.029 at
  4.03 bpp (qset 8), Standard JPEG 1.180 at 1.72 bpp (qset 20). Live preview now
  runs the LS2 encoder + decode each frame (7 fps in Chromium at 900x1100 view).
  Details: experiments/experiment-log.md E49.

## Open questions

- Fine table-choice rule of the camera (which set 1..18 at a given scene).
- Exact noise-reduction and sharpening behaviour at each ISO; the ISO 400
  edge-rise range spans 3.2-5.0 px on different scenes.
- Whether mixed Picture Adjustment + Colour Effect modes have interactions.
- Real-device results on iPhone 17 Pro Max (Safari camera, colour of stored
  files, per-shot timing at 2048 px, share/save path).

## 2026-12-27: E50 LS2 modes and qualities under the compressed preview
- Verified the preview JPEG path carries the selected LS2 picture mode and
  JPEG quality. Chromium 1260 fake camera, 720x540 preview block ratio:
  Standard Fine 1.121, Standard JPEG 1.174, Natural Fine 1.122, Vivid Standard
  JPEG 1.173, Cool Fine 1.124, Warm Standard JPEG 1.177, B&W Fine 1.117,
  Sepia Standard JPEG 1.174, ISO 400 Fine 1.154. Saved captures: Standard
  JPEG qset 20 (1896/2994) 1.26-1.44 bpp; Fine qset 1-10 (B&W qset 1,
  261/392, 3.38 bpp); 4:2:2 horizontal. Details:
  experiments/experiment-log.md E50. No code change.
