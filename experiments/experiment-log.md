# Experiment log

One entry per experiment, newest last. Each entry: date, question, change,
measurement, result, decision.

## Entries

### 2026-12-25 E0: M0 reference set and stats

- Question: what can 15 real F30 JPEGs tell us about clipping, noise, JPEG?
- Tools: `tools/check_f30_exif.py`, `tools/f30_stats.py`.
- Result: tables vary per file; clipping strong in bright scenes; block noise
  estimator gave flat values across ISO (later found unreliable, see E2).
- Output: `experiments/m0_f30_stats_brief.txt`, `m0_f30_stats_full.txt`.

### 2026-12-25 E1: studio targets added

- Question: acquire chart, gray ramp and ISO series.
- Tools: curl with browser headers, `check_f30_exif.py`, `f30_stats.py`.
- Result: 10 Imaging Resource files added; 1 progressive re-encode rejected
  by the check. Block estimator flat across the ISO series. ISO 3200 frame
  uses f/6.4 vs f/4.7 at lower ISO.
- Output: `experiments/m0_ir_stats_full.txt`.

### 2026-12-25 E2: audit of the noise estimator (method check)

- Question: can the 32 px block "flattest 20 %" estimator be trusted on real
  scenes, and can the chroma proxy be trusted on JPEG?
- Method: synthetic images with known noise 2.0 (`tools/audit_noise_estimator.py`).
- Result: flat-field bias -3 %; texture leaks as amp/2; sharpening +55 %;
  clipping -15 %; periodic texture can be picked over noisy flat blocks
  (estimate 1.0 instead of 2.0); 8 px blocks -12 %; chroma proxy drops from
  1.47 to 0.10 after JPEG 4:2:2 q90. Whole-image block noise and chroma
  numbers from E0/E1 must not be used to compare noise between files.
- Decision: use flat known patches only; add second-difference estimator for
  scans; never compare sharpened/unsharpened files with this method.
- Output: `experiments/noise_estimator_audit.txt`.

### 2026-12-25 E3: ColorChecker patches, two charts

- Question: what colour response does the camera show on known patches?
- Tools: `tools/chart_measure.py`; grids for the mini chart (SLI) and the
  rotated big chart (MULTI) with OpenCV detection, checked by eye.
- Result: mean dE76 6.4 (multi) and 8.7 (mini). Reds: chroma +14.4 in both,
  hue +4 to +6 deg toward orange. Moderate red chroma +9..+11. Yellow chroma
  -8. Neutrals neutral in bright/mid tones; dark neutrals slightly blue.
  Black patch lower than nominal (0.12-0.15 of white against 0.21).
- Limit: chart print and lighting differ between the two charts; absolute
  dE and L* are not a camera score. Cyan hue is not consistent across charts.
- Output: `experiments/chart_measure_multi.txt`, `chart_measure_sli.txt`,
  `chart_sli_iso_brief.txt`.

### 2026-12-25 E4: same-scene ISO series, flat patch noise and detail

- Question: how do noise, chroma noise and detail change from ISO 100 to 3200?
- Tools: `tools/iso_audit.py` with fixed ROIs and mini-chart neutral patches;
  100 % crop sheets of the mini chart and the bottle label checked by eye.
- Result: flat patch luma sigma stays 1.0-2.1 up to ISO 800, rises to 1.3-2.7
  at 1600 and 1.2-4.5 at 3200 (dark patches most). Chroma sigma rises from
  about 1.0-1.3 to 1.8-3.2. Label detail energy 18.9 at 100 down to 13.4 at
  3200 (-29 %). Tone and colour of the still life barely change with ISO.
- Limit: one frame per ISO; JPEG tables differ between frames; patch edge
  overshoot is not usable (JPEG ringing same size as halo); mug ROI has
  highlights and is not flat (number discarded as a noise sample).
- Decision: noise model should raise shadow luma + chroma noise and cut
  detail at ISO 1600-3200; keep bright areas clean.
- Output: `experiments/iso_series_audit.txt`.

### 2026-12-25 E5: JPEG DQT parser verification

- Question: is the quantization-table extraction right?
- Result: for all 25 files the parsed tables equal Pillow's tables (values,
  sums, table count). Landscape uses 4:2:2 with 3 tables (Y, Cb, Cr),
  portrait 4:2:0 with 2 tables. 0 files mismatch.
- Output: `experiments/dqt_verify.txt`.

### 2026-12-25 E6: tone curve from Kodak Gray Scale and Q-60 gray wedge

- Question: what tone curve shape does the F30 JPEG show against known
  reflection densities?
- Tools: `tools/tone_curve.py` on `f30_ir_MULTI2848F.jpg` and `MULTI2848N.jpg`;
  Kodak Gray Scale 20 steps (right edge) with nominal D = 0.10 * k
  (A 0.00, M 0.70, B 1.60); Q-60 22-step gray row below the Q-60 target.
- Result: white step Y' = 221.6, M (D 0.70) = 100.0, D 1.1 = 52.9, D 1.8 =
  18.9, step 19 = 17.8. Linear-light log-log slope vs reflectance: 1.04
  (D 0-0.6), 1.34 (D 0.5-1.2), 1.03 (D 1.2-1.8). Against white-aligned
  plain sRGB: +3..+5 up to D 0.4, then -6 (D 0.7) to -15 (D 1.1), -9 at
  D 1.8. Fit Y' = 255*oetf(g*r^p): g=0.801, p=1.167, RMS 4.07 code (linear
  p=1 gives 9.01). Normal file: g=0.787, p=1.170, within 1.5 code per step.
  Dark steps show blue lift (B/G 1.14-1.21 at D 1.6-1.9) and floor near
  code 18-19. Q-60 row: Y' 217.3 to 15.4, D_est -0.01 to 2.14 with
  nonuniform spacing 0.04-0.19 (row is not equal-density steps); dark
  Q-60 patches turn magenta (print ink + chroma subsampling), not usable
  for colour. Light along the strip varies +/-3 % code.
- Limit: one frame, one lighting, strip densities are nominal (not
  densitometer readings); highlight shoulder has only 4 steps; no iPhone
  pair yet.
- Output: `experiments/tone_curve.txt`.

### 2026-12-25 E7: prototype camera (browser)

- Question: can the measured F30 rendering run as an interactive camera?
- Tool: `prototype/f30-camera.html` (single file, no build step); doc in
  `docs/rendering-pipeline.md`.
- Pipeline: measured Kodak tone table, red/yellow hue tweaks, ISO noise and
  blur model, 4:2:2 / 4:2:0 JPEG export.
- Check (core in the browser, synthetic pixels): grey ramp 128 -> 117,
  240 -> 233, 60 -> 41, 255 -> 245; red hue +5.0 deg (gamut-limited chroma);
  yellow chroma -10 %; dark patch sigma 3.5 at ISO 3200 against 0.8 at 100.
- Not checked: live camera capture (permission prompt blocked automation),
  saved JPEG file, real iPhone 17 Pro Max run (no Xcode, no device).
- Limit: input is the phone's sRGB frame, not RAW; F30 DQT not applied.

### 2026-12-25 E8: prototype core check against measured targets

- Question: does the deployed prototype core match the measured F30 numbers
  on known patches, and where does it miss?
- Tools: browser evaluation on the hosted page (revision
  `f30proto-prev-20261225-f`), calling the page's own `window.F30.process` and
  `F30.chromaSubsample`; results in `experiments/prototype_validation.txt`.
- Tone: 20 Kodak steps, max error 0.92 code against the measured table.
- Colour: found a real mismatch. The opponent-space colour stage matched
  opponent hue (+5 deg) but turned ColorChecker red +20.9 deg in Lab and
  gained only +8.1 chroma (measured +4.5..+6.5 deg, +14.4 chroma). Replaced
  with a Lab LCh stage before the tone curve: red hue +5.5 deg, chroma
  x1.26, moderate red hue +3.3 deg, yellow chroma -10 % relative and hue
  +1.7 deg, neutrals 0. Absolute red chroma gain reads +5.7 because the
  tone curve darkens the red patch (L* 41.3 -> 34.2); the F30 charts sit at
  L* 43-50. Remaining limit: saturated colours darken more than the F30.
- Noise: found midtone noise too low (code ~119 at ISO 3200: 0.96 vs 2.50
  measured on the mini chart). New weight full below code 80, fade to 0 at
  code 225, chroma 0.25 + 0.75 x weight. Now code ~141 at 3200: 2.72 luma;
  dark code 20-85: 0.94 / 2.6 / 4.3 luma at ISO 100 / 1600 / 3200 (target
  0.98 / 2.73 / 4.54). Mid-bright code 180-220 still low; bright above 225
  is 0 (OPEN LIMIT).
- Subsampling: 1-px red/blue checker R-G RMS 127.5 -> 82.1 (4:2:2) -> 55.2
  (4:2:0). Speed: 424 ms for 1024x768 worst case on desktop Chromium.
- Decision: keep the Lab colour stage and new noise weight; write the
  validation plan and comparison in `docs/validation-methodology.md` and
  `experiments/rendering-comparisons.md`. Next real check needs a paired F30
  and iPhone scene photo.
- Not checked: real photo through the prototype, phone speed, live camera
  and saved JPEG on the iPhone.

### 2026-12-25 E9: F30 framing, white clip, shadow blue lift (revision -h)

- Question: why does the output still read as "a filter on a phone photo"?
  The three gaps against a camera were framing, clipped whites and shadow
  colour.
- Change 1: framing. F30 lens 8 mm on 1/1.7" sensor = 36 mm equivalent in
  4:3; iPhone main lens 24 mm equivalent. Prototype now uses the centre 2/3
  of a 4:3 frame for preview, camera capture and picked photos. Saved files
  are 4:3 (2848x2136 like the F30, capped at 2048 long side).
- Change 2: tone anchor 255 (was 245) with hard clip above the white step
  (was an exponential soft shoulder). Grey ramp: 0 -> 19, 60 -> 43,
  128 -> 121, 240 -> 243, 250 -> 251, 255 -> 255. 20 Kodak steps within
  0.76 code of the table.
- Change 3: shadow blue lift after the tone curve: weight (75 - code)/60,
  blue x (1 + 0.20 weight). Flat neutrals: code 20 -> B/G 1.15, code 43 ->
  1.09, code 61 -> 1.05, code 87 -> 1.00 (targets from Kodak strip + both
  ColorChecker charts: 1.14-1.21 at 18-29, 1.09-1.10 at 34-46, 1.05 at 63).
- Colour and noise after the change: red hue +4.5 deg, chroma +12 % (Lab
  x1.26), moderate red +4.2 deg, yellow -8 % and +1.6 deg; dark noise
  0.94 / 2.62 / 4.29 luma at ISO 100 / 1600 / 3200 (target 0.98 / 2.73 /
  4.54).
- Check: crop numbers 4032x3024 -> 2688x2016, 1920x1080 -> 960x720,
  portrait 1080x1920 -> 720x540; synthetic 1600x1200 photo through the file
  path -> 1067x800 4:2:2 in 577 ms; desktop 960x720 worst case 392 ms;
  landscape layout still fits 932x430.
- Decision: keep. Remaining gaps: no paired F30/iPhone photo; sharpening not
  modelled; F30 JPEG tables not applied; live camera crop not checked on the
  phone; iOS stream aspect for the new constraint unknown.
- Output: `experiments/prototype_validation.txt` section 7.

## E10. Live preview drawn in the top-left corner (2026-12-25)
- What: user screenshot on the iPhone showed the live image only in a small
  top-left patch of the 4:3 stage.
- Cause: pcanvas was created off-screen and sized only inside sizeView(); the
  early return (view already 720x540, the usual case) skipped it, so pcanvas
  stayed 300x150 and each frame was drawn there and pasted into 720x540.
- Change: sizeView() checks view and pcanvas independently.
- Check: fake 1920x1080 / 1080x1920 / 3840x2880 streams in a 390x844
  viewport fill the whole 720x540 view; hosted preview rev -i (`?rev=10`)
  confirmed. Not checked on the real iPhone yet.
- Decision: keep.

## E11. Single-photo probe against F30 targets (2026-12-25)
- What: one attached photo (night yard with a lamp). Measured with the new
  tools/photo_probe.py; full numbers in experiments/photo_probe_single.txt.
- Observation: clip 0.07 % max channel (F30 bright scenes 5.8-15.2 %); lamp
  soft roll-off (99 % <= 242); dark neutrals B/G 0.95-1.00, R/G 1.10 (F30
  low-light files 1.13-1.20); black floor p1 = 18; low flat-window noise at
  1102 wide.
- Hypothesis: likely the iPhone photo (Display P3 ICC, no blue shadow tint,
  soft highlights). Counter: lifted floor, low noise. No camera tag.
- Check: prototype core (rev -i) on warm dark input (23,21,20) gives
  (21,19,21) (R/G 1.11, B/G 1.11); neutral (39,38,37) -> (25,25,28)
  (B/G 1.12); warm white (205,196,177) -> (209,201,181) (B/G 0.90). F30 dark
  neutral: R/G 1.00-1.02, B/G 1.14-1.21; F30 chart whites B/G 0.99-1.02.
  White balance is not a prototype stage.
- Decision: no prototype change yet; wait for the F30 original of the pair.

## E12. Colour, shadow and noise tune against the measured targets (2026-12-25)
- What: the paired F30 photo still did not arrive. Tuned the prototype core
  against the measured F30 chart, strip and ISO-series targets only.
- Tools: new tools/f30_core_check.js (extracts the page core and runs it in
  Node 24); outputs experiments/prototype_core_check_before.txt (rev -i) and
  prototype_core_check.txt (rev -k); numbers in prototype_validation.txt
  section 10.
- Colour: (1) lightness restore on chromatic pixels (neutral tone table stays
  on greys), because charts show F30 colour patches at or above reference L*
  while the table alone darkened them; (2) Lab stage extended to all coloured
  pixels with bands where both charts agree: orange chroma, orange-yellow
  hue, dark-warm (h 49, L*<50) chroma + hue, light-skin hue, purple/magenta,
  bluish green hue + desat, cyan chroma + hue, as a 0.5 deg hue lookup.
  Mean abs miss over 14 chromatic patches: dC 5.71 -> 1.96, dh 4.29 -> 1.68;
  red +14.1 vs +14.1..14.6, moderate red +8.9 vs +9.0..10.8, dark skin +6.0
  vs +4.4..7.7. Left as limit: purplish blue/blue/blue sky chroma (charts
  scatter in blue-purple), yellow-green/green hue, cyan hue magnitude.
- Shadow: old uniform blue x up to 1.2 replaced by near-neutral absolute
  ratios (R/G 1.01, B/G target 1.18 -> 1.00 by code 80; spread gate). Warm
  dark input 23,21,20 -> 19,19,23 (R/G 1.01, B/G 1.18) instead of 21,19,21
  (1.11/1.11); neutral ramp keeps measured B/G curve.
- Noise: kernel sigmaY = 1.05 + y*wL(code), sigmaC = 0.95 + c*wC(code) with
  measured flat floors; ISO 1600 dark chroma 2.03 -> 1.50 (target 1.44-1.48)
  and noise above code 220 restored (was zero). Mean abs miss 0.53-0.70 ->
  0.13-0.22 luma, 0.57-0.90 -> 0.16-0.41 chroma. ISO 1600 bright chroma still
  low on one frame (1.28 vs 2.31).
- Check: node --check on the inline JS passed; hosted preview rev
  f30proto-prev-20261225-k (?rev=12) shows the new code and matches the quick
  values; 960x720 speed 503 ms worst / 311 ms typical on desktop Chromium;
  fake 1280x960 stream live preview 12 fps at 720x540. Docs and the page's
  "what it does" panel updated.
- Decision: keep. Production not published. Still open: real iPhone run and
  any paired F30/iPhone photo; the F30 original of the promised pair did not
  arrive.

## E13. Second single-photo probe: dog photo, likely a prototype render (2026-12-25)
- What: one new attachment, 1280x960 dog photo (dark yard, black dog, white
  and red bag top right). Numbers in experiments/photo_probe_dog.txt.
- Fact: re-encoded copy: 4:2:0, DRI 80, no ICC, no Make/Model EXIF (only
  ColorSpace and pixel size), APP13 Photoshop 8BIM; no F30 photo of the scene.
- Observation: no white clip (0.00 % at 251+; 6 px at 254-255); dark floor
  19-20 with fixed tint (20,19,25 / 21,20,26; R-G = 1, B-G = 5..6; hpC
  0.00-0.02); tint bands: 18-30 B/G 1.32 R/G 1.05, 30-46 1.14/1.03, 46-60
  1.08/1.00, 60-75 1.03/1.00, 75-95 0.99/1.00; lit soft background hpY
  0.67-1.04 hpC 0.28-0.55; deep shadow hpY 0.19-0.49.
- Check: prototype core rev -k on synthetic flat fields, then LANCZOS
  2048 -> 1280 and JPEG 4:2:0 q90: dark ISO 100 -> 20,19,24 (B/G 1.26, R/G
  1.05), hpY 0.39, hpC 0.00; lit mid/bright hpY 0.59-0.91 at ISO 100-800,
  hpC 0.00-0.09. The 4:2:0 copy hides the page's chroma noise and reads the
  shadow tint 0.05-0.08 high; the photo's dark end matches that range.
- Hypothesis: either a prototype-page render from the iPhone (H1) or a
  direct iPhone 17 Pro Max low-light photo (H2); the file cannot decide.
- Decision: no prototype change. Asked how the photo was taken (prototype
  page, ISO, look %) and for the original file if available. Still waiting
  for the F30 photo of the pair.

## E14. F30 JPEG encoder in the prototype (page rev -l, 2026-12-25)
- What: the browser encoder picked its own JPEG settings; the F30 DQT, Huffman
  tables and restart markers were an open limit. New in-page encoder
  F30.encodeJPEG replaces canvas.toBlob on the capture path.
- Fact (25 reference files): baseline JPEG; DHT identical to the standard
  Annex K Huffman tables; DRI 4 MCUs in 20 of 25 files (none in pb_01, pb_16,
  pb_26, pb_28, pb_32); landscape 4:2:2 with tables 0 (Y), 1 and 2 (chroma,
  equal values in all 20); portrait 4:2:0 with tables 0 and 1; 20 distinct
  (luma, chroma) table pairs, luma sum 68-446; the 24 Fine files are
  2.83-3.25 MB at 6.08 MP = 3.72-4.27 bits per pixel.
- Change: F30_Q holds the 20 measured table pairs (zigzag order). Encoder
  writes JFIF, DQT, DRI 4, SOF0, standard Huffman tables, SOS; RGB -> YCbCr,
  box chroma 2x1 / 2x2, 8x8 FDCT, quantise, Huffman, byte stuffing, restart
  every 4 MCUs. Table choice: finest set whose estimated file stays within
  4.2 bits per pixel (HYPOTHESIS); cost counted on every 4th MCU for images
  of 600 MCUs or more, DC on every MCU (fixed a +1.3 % bias that pushed
  pb_08 from set 9 to set 13).
- Check: node --check passed; tools/f30_jpeg_check.js sums: all 20 sets match
  the measured sums; tools/f30_jpeg_verify.py basic PASS (synthetic 333x221,
  256x256, 64x48, 240x320 portrait and one forced set 5: size, 4:2:2/4:2:0
  layer, DQT equal to the library set, DRI 4, Pillow decode, PSNR 20-41 dB,
  MAD 0.42-1.17 code). Table choice on 8 decoded F30 reference photos:
  mean 2.5 sets from the camera's own choice, output 3.81-4.20 bpp vs camera
  3.78-4.27 bpp; stride 1 and stride 4 choose the same set for all 8. Capture
  path at 2048x1536 (dog crop, Node 24 desktop): ISO 100 process 1363 +
  encode 592 ms, 1,309,997 B, 3.33 bpp, set 3; ISO 1600 1667 + 986 ms,
  1,548,899 B, 3.94 bpp, set 8; ISO 3200 1785 + 1526 ms, 1,614,330 B,
  4.11 bpp, set 17.
- Hosted check (preview rev f30proto-prev-20261225-l, ?rev=13, desktop
  Chromium): F30_Q and F30.encodeJPEG present; 320x240 synthetic frame ->
  set 3/20, 35,104 B, 82 + 41 ms; fake 1280x960 camera stream -> shutter ->
  result "853×640 · 4:2:2 · F30 Q set 3/20", 233,428 B, saved blob has DQT
  80/118/118, DRI 4, SOF0 4:2:2 and decodes in createImageBitmap; 2048x1536
  synthetic frame -> 1,537,137 B, 3.91 bpp, process 1294 ms + encode 992 ms;
  about panel updated.
- Decision: keep. Open limits: the size-budget table rule is approximate;
  F30 chroma averaging and DCT rounding unknown; EXIF not written; DRI 4
  always; phone speed and a saved file on the iPhone not checked; no paired
  F30/iPhone photo. Output: experiments/f30_jpeg_encoder_audit.txt,
  experiments/prototype_validation.txt section 11.

## E15. Encoder review: dead code removed (page rev -m, 2026-12-25)
- Change (prototype/f30-camera.html only): removed the unused
  `chromaSubsample` helper and its `window.F30` export (the capture path uses
  `F30.encodeJPEG`, which does its own chroma sampling); dropped the unused
  `opts.mode` / `opts.restart` overrides (layout and DRI are fixed to the
  measured F30 values); dropped unused `width` / `height` fields from the
  `encodeJPEG` result; `finishCapture` / `showResult` use `jpg.bytes` instead
  of a separate `blob.size` argument; smaller code in `emitBlock`.
- Check: inline script `node --check` OK; `f30_jpeg_check.js sums` OK (20
  sets); `f30_jpeg_verify.py basic` PASS with the same PSNR/MAD and bytes per
  case as rev -l; `f30_jpeg_verify.py refs 8` gives the same sets, sums and
  bytes as rev -l (for example pb_08 set 9, 3,195,592 B; ir_FAR2848 set 20);
  `f30_core_check.js all` ramp/colour/shadow unchanged, noise varies 0.01
  code as before. Hosted check (preview ?rev=14, desktop Chromium): window.F30
  keys are crop, curveCode, encodeJPEG, ISO, process, Q (no chromaSubsample);
  F30.encodeJPEG on a 64x48 canvas image -> set 1/20, 4:2:2, DRI 4, 874 B.
  Open limit unchanged: no real iPhone run, no paired F30 photo. Output:
  experiments/prototype_validation.txt section 12.

## E16. Camera-fit interface (page rev -n, 2026-12-25)
- Context (research, web sources): the iPhone Camera app always computes the
  photo (multiframe merge, local tone mapping, sharpening, noise reduction)
  and Smart HDR / Deep Fusion / Photonic Engine have no off switch on current
  iPhones; Photographic Styles change tone and colour, not the processing
  amount; ProRAW is RAW plus iPhone processing (iiwii.info, lenscraft.co.uk,
  prodostudios.com). A web page gets only a processed video stream from
  getUserMedia: no RAW, no manual shutter or ISO; exposure and focus lock
  failed on iOS in one test while zoom and frame rate worked (MDN, laz.dev).
  Halide Process Zero gives a single-frame, minimally processed capture
  (lux.camera). Sensor size is not the gap: F30 is a 1/1.7" CCD, 7.6x5.7 mm
  (43 mm2), 36-108 mm eq f/2.8-5 (DPReview, Imaging Resource); iPhone 17 Pro
  main is Type 1/1.28, 71.5 mm2, about 24 mm eq (Prodo Studios). Engineering
  assumption: the F30 pipeline adds blur, tone, tint and noise on top of a
  frame Apple already smoothed, sharpened and tone-mapped, so the unremoved
  phone processing is the main remaining gap in the live path.
- Change (prototype/f30-camera.html, UI only; rendering core and encoder
  untouched): the page is now a full-screen camera body that fits the screen
  (fixed inset, no scroll, safe-area padding) after the user's reference.
  Top deck: round ISO button and round Info button on the left, ridged grip
  in the centre (hold = see original), recessed power knob on the right with
  a live LED. Middle: 4:3 viewfinder sized to the free space with a thirds
  grid, status line and badge. Bottom deck: photo-file button and round
  thumbnail on the left, round shutter with centre cross and four ticks in
  the centre, ridged Look wheel on the right (drag up/down, arrow keys,
  wheel; a light line marks the value). ISO opens a pill over the viewfinder;
  Info opens the existing notes as a bottom sheet; the shutter result and
  compare toggle are unchanged. Removed the old page-flow controls.
- Check: inline script node --check OK; no stale element ids; core check
  all unchanged (ramp/colour/shadow identical, noise 0.01 code); jpeg sums
  OK (20 sets); jpeg verify basic PASS. Hosted check (preview ?rev=15,
  desktop Chromium, 390x844 viewport): page size 390x844 with no scroll;
  viewfinder 364x273 at (13,296); top deck 10..145 px; bottom deck 719..844;
  fake 640x480 stream -> live 427x320 at 17 fps, power knob live and
  aria-pressed true; shutter -> "F30 output · ISO 100 · look 100% · 427×320
  · 4:2:2 · F30 Q set 3/20", 56 KB, 3.4 bits/px, Q sum 80/118; thumbnail
  shows the result; look wheel ArrowDown x2 -> 90 % (aria-valuenow 90);
  ISO popover opens, chip 800 -> caption "ISO 800" and popover closes; Info
  sheet opens and closes; thumbnail reopens the result; power knob stops the
  camera (status "camera off", LED off, shutter disabled). No console
  errors. Not checked: real iPhone Safari look and touch, real capture,
  landscape on a device. Output: experiments/prototype_validation.txt
  section 13.

## 2026-12-25 E17: debug state (rev -p, preview ?rev=17)

- Request: provide a debug state that tells how the user's photo was taken,
  through the page's elements and variables.
- Change (prototype/f30-camera.html, UI and debug code only; rendering core
  and encoder untouched): added a "Debug state" block inside the Info sheet
  with a JSON readout and buttons Copy JSON / Save .json / Refresh. Added
  window.F30Debug with state(), text(), elements(), variables(). New capture
  record lastCapture (plus history of last 5, saved in localStorage key
  f30debug:v1) holds: source path (live camera / photo file), camera track
  label and settings, requested constraints, stream size, preview size,
  frames processed and fps, crop input rect and scale, output size, ISO and
  look strength, encoder result (Q set, sums, mode, DRI, stride, bytes,
  bits/px), timing, file name, and EXIF read from the file bytes (Make,
  Model, Software, LensModel, ExposureTime, FNumber, ISO, FocalLength,
  DateTimeOriginal, PixelX/YDimension, Orientation, ColorSpace). The
  snapshot also lists live script variables (running, busy, showOrig, iso,
  lookStrength, fps, stream track settings, lastResult, page URL/rev) and
  DOM element values with rects (buttons, ISO, wheel, file input, thumb,
  result, badge, status, video, canvases, app/stage/screen). Info button
  refreshes the block; ?debug=1 opens the sheet on load.
- Checks: inline node --check OK; readExif unit check in Node on a hand-made
  EXIF JPEG (Apple / iPhone 17 Pro Max / 17.2 / 1/60 s / f/1.78 / ISO 80 /
  6.76 mm / lens model / date) and on reference/raw/f30_ir_HOUSE.jpg
  (FUJIFILM FinePix F30, 1/42 s, f/3.7, ISO 100, 14.1 mm, 2848x2136);
  file without EXIF gives null. First preview deploy (rev -o) had a bug:
  inline EXIF values were read at the wrong offset (only Make/Model/
  Software parsed). Fixed and redeployed as rev -p.
- Hosted check (preview ?rev=17, desktop Chromium, 390x844): Info sheet
  shows the debug block (about 2.9 KB before a capture); fake 640x480 stream
  -> shutter -> lastCapture.source.kind "live camera", track width 640
  height 480 frameRate 30, streamSize 640x480, crop {sx:107, sy:80, sw:427,
  sh:320}, output 427x320, settings ISO 100 look 100 noise true, encode set
  1/20 sum 68/67 4:2:2 DRI 4 69933 B 4.09 bits/px, timing process 55 ms
  encode 33 ms total 96 ms; variables and elements present (btnPower live
  pressed true, status, result title, view 427x320, video 640x480). Photo
  file path with a test JPEG carrying EXIF: kind "photo file", file name
  IMG_0001.JPG, size, lastModified, decoded 320x240, EXIF Make Apple, Model
  iPhone 17 Pro Max, Software 17.2, lens model, 1/60 s, f/1.78, ISO 80,
  6.76 mm, date; history has both captures; localStorage saved; no console
  errors. Not checked: the Info sheet, copy and save buttons on the real
  iPhone (Safari clipboard/share), and a real iPhone photo with its own
  EXIF through the page. Output: experiments/prototype_validation.txt
  section 14.

## 2026-12-25 E18: debug JSON from the iPhone, landscape camera-back layout (rev -q, preview ?rev=18)

- User sent a debug JSON from the real phone (OBSERVATION, page preview
  without rev param): iPhone Safari (iOS 18.7, Safari 27.2) in standalone
  mode, landscape, viewport 956x440, screen 440x956, dpr 3. Capture path =
  live camera from "Back Triple Camera" 3840x2880 at 30 fps; preview canvas
  720x540 at 12 fps; crop input {sx 640, sy 480, sw 2560, sh 1920} scale 0.8
  -> output 2048x1536; ISO 100, look 100 %, noise true; F30 Q set 8/20 sum
  115/170, 4:2:2, DRI 4, stride 4, 1636218 B, 4.16 bits/px; timing process
  323 ms, encode 428 ms, total 831 ms; no EXIF (live stream has none).
  Two captures in history, same settings, Q set 8 both. The element rects
  showed the old landscape layout (top deck, centred screen 368x276, bottom
  deck).
- Request: in landscape, move the screen to the left instead of the middle,
  like the reference, with the shutter ("click button") on the right.
- Change (prototype/f30-camera.html CSS only, landscape media query; rendering
  core, encoder, JS untouched): the landscape page is now a camera-back
  layout. .app is a grid with two columns: the stage (viewfinder) spans the
  left column, and the controls sit in a right column clamp(260px, 38vw,
  380px): .topdeck (ISO, Info, grip, power knob) at the top and .botdeck
  (file button, thumbnail, shutter, Look wheel) at the bottom, wheel at the
  far right. --shutter is clamp(76px, 22vmin, 112px); buttons 40 px; knob
  44 px; wheel 40x72. Portrait layout unchanged.
- Check (hosted preview ?rev=18, desktop Chromium, fake 1280x960 stream, no
  console errors): at 956x440 the screen is 557x418 at (14,11), left of the
  shutter; right column at x 583..946; top deck y 6..60; shutter 97x97 at
  (716,335); wheel 40x72 at (904,348) at the far right; no page scroll.
  A landscape shutter click gave "F30 output · ISO 100 · look 100% ·
  853×640 · 4:2:2 · F30 Q set 1/20", result card opened. At 844x390 screen
  487x365 at (14,12), shutter 86x86 at (631,296), wheel at (792,303), all
  controls inside the viewport, no scroll. At portrait 390x844 the layout
  matches rev -p (screen 366x275 at (12,295), top deck 10..145, bottom deck
  719..834, shutter 113x113 at (138,719)). Not checked on the real iPhone:
  the landscape layout in Safari standalone. Output:
  experiments/prototype_validation.txt section 15.

## 2026-12-25 E19: portrait crop kept, black floor removed (rev -r, preview redeployed)

- Question: two defects found in the code audit. (1) `f30Crop` always cut a
  landscape crop, so portrait photos lost top and bottom and the 4:2:0 path
  never ran. (2) zero light was lifted to code ~19 with a blue tint.
- Fact (before): `f30Crop` 3024x4032 -> 2016x1512 landscape; 2136x2848 ->
  1424x1068 landscape. Process on flat 0,2,4,8 (noise off) -> 19,19,22.
  Reference F30 `f30_pb_26` and `f30_pb_28`: median luma 10.5 / 10.4,
  38.3 % / 35.8 % of pixels luma <= 8, p1 2.1 / 2.0.
- Change 1: `f30Crop` keeps the orientation (portrait source -> 3:4 frame,
  centre 2/3). `sizeView` sets the `.screen` box aspect from the canvas via
  `--ar`; `stopCamera` resets it to 4:3.
- Change 2: removed `FLOOR` / `FLOOR_LIN` floor. `curveCode` below the darkest
  Kodak step (r 0.01259, code 17.8) continues the measured shadow slope in
  linear light (L ~ r^1.03, measured D 1.2-1.8) to zero light. The 20-step
  table above that step is unchanged. (ASSUMPTION: shape below the darkest
  step is unmeasured.) The shadow tint ratios are unchanged.
- Check (after): inline `node --check` OK. `node tools/f30_core_check.js all`:
  grey ramp 0 -> 0,0,0; 20 -> 13,13,15; 40 -> 27,26,31; 128 -> 121; 255 -> 255;
  colour mean abs miss dC 1.96 / dh 1.68 (same as before); noise mean abs miss
  Y 0.14-0.23, C 0.16-0.41 (same as before). `f30_jpeg_check.js sums` OK (20
  sets). `f30_jpeg_verify.py basic` PASS (basic, 240x320 portrait 4:2:0).
  Audit: 3024x4032 -> 1536x2048 portrait, encode mode 420; 4032x3024 ->
  2048x1536 landscape, mode 422; 2136x2848 -> 1424x1899 portrait; dark flat
  noise off 0 -> 0,0,0; 8 -> 4,4,5; 12 -> 6,6,8; 20 -> 13,13,15; 28 ->
  19,19,23. Noise on ISO 100: 0 -> 0.5,0.5,0.5; 20 -> 12.8,12.7,14.9;
  28 -> 19.3,19.1,22.6.
- Preview redeployed: requestId f30-proto-prev-20261225-r-01 (preview only,
  succeeded). Hosted check at ?rev=19, desktop Chromium, 390x844 viewport,
  fake 720x960 portrait stream: F30.crop 3024x4032 -> 2016x2688 at (504,672);
  F30.process dark flat 0 -> 0,0,0; 8 -> 4,4,5; 12 -> 6,6,8; 20 -> 13,13,15;
  28 -> 19,19,23; live view 480x640; screen box 366x488 at (12,188) with
  --ar 0.7500; shutter -> "F30 output · ISO 100 · look 100% · 480×640 ·
  4:2:0 · F30 Q set 1/20", 121,667 B, 3.17 bpp, process 98 + encode 79 ms;
  no console messages. Power off resets --ar to 1.3333 and view to 720x540.
- Decision: keep. Not checked: page in Safari on the real iPhone (portrait
  preview box, portrait save 4:2:0). Open: blue tint at codes below 18 (now
  down to ~12) is below the measured range. Production not published.

## 2026-12-25 E20: Files Info screenshot of a saved prototype JPEG: iOS rewrote it

- What: user sent a screenshot (photo of the iOS Files Info panel; attachment
  736x1600 JPEG of the screenshot, not the saved photo file itself).
- OBSERVATION (screenshot): file name f30_proto_iso100_look100_20261225_182232-1.jpg,
  1.2 MB, 2048x1536, Color Profile Display P3, Depth 8, Orientation 1,
  EXIF PixelX/YDimension 2048/1536, TIFF Orientation 1, JFIF version 1.0.1,
  density unit 0, X/Y density 72, created 2:23 AM, modified 3:27 AM.
- FACT (page encoder output, checked in Node with tools/f30_jpeg_check.js raw):
  APP0 JFIF version 1.01, density unit 0, X/Y density 1/1, then DQT, DRI,
  SOF0, DHT, SOS; no APP1 (no EXIF/TIFF), no ICC profile.
- OBSERVATION (reference F30 files f30_ir_FAR2848/HOUSE/MULTI2848F/N): no
  EXIF ColorSpace tag (0xA001 absent) and no ICC profile.
- HYPOTHESIS: the file on the phone was rewritten by iOS when it was saved
  (for example Share / Save to Files), not by the page. If so, the F30
  measured quantisation tables and 4:2:2 layout may no longer be in the saved
  file, and the Display P3 tag changes how the sRGB pixel data is displayed
  (more saturated than the page render). The Info size 1.2 MB does not match
  the 1,636,218 B (1.6 MB) in the earlier iPhone debug JSON; it may be a
  different capture or a re-encode.
- OPEN LIMIT: cannot verify without the saved JPEG bytes. Need the file
  itself to read DQT, ICC, sampling factors and colour of the saved image.

## 2026-12-25 E21: high-ISO blur scaled with image size (rev -s, preview not redeployed)

- Question: the high-ISO blur used a fixed pixel sigma (0.55 px at ISO 1600,
  1.1 px at ISO 3200), so the 720 px preview got about 2.8x more relative blur
  than the 2048 px capture.
- Change (prototype/f30-camera.html, process only): `sigma = iso.blur *
  max(w, h) / BLUR_REF`, BLUR_REF = 2048 (the capture size where the sigma
  was set). 720 px preview: 0.19 px at ISO 1600, 0.39 px at 3200. 2048 px
  capture: unchanged (0.55 / 1.1 px). Skips the blur when sigma <= 0.05.
  Kernel and blurChannel are unchanged.
- Check: inline node --check OK; node tools/f30_core_check.js all exit 0
  (colour miss dC 1.96 / dh 1.68 unchanged; noise miss Y 0.13-0.23, C
  0.16-0.40); f30_jpeg_check.js sums OK (20 sets); f30_jpeg_verify.py basic
  PASS. Step-edge test (derivative sigma across an edge, noise off,
  baseline 0.50 px at ISO 100):
    ISO 3200: 2048x1536 1.06 px blur (0.052 % of long side); 720x540 0.27 px
              (0.037 %); 480x640 0.19 px (0.039 %). Was 0.153 % at 720 before.
    ISO 1600: 2048x1536 0.53 px (0.026 %); 720x540 ~0 (expected 0.19 px,
              below the pixel grid).
  So the preview now gets slightly less relative blur than the capture, not
  2.8x more: the point-sampled kernel at sigma < 0.5 px gives about 70 % of
  the requested sigma (realized 0.27 vs 0.39 px at 720).
- Decision: keep. Open limit: sub-pixel sigma on the preview is approximate.
  Not checked: real iPhone preview and capture at ISO 3200. Preview not
  redeployed; production not published.

## 2026-12-26 E22: chroma noise was lost in the F30 JPEG; blobs keep it (rev -t)

- Question: noise is added before the measured F30 JPEG encoder. What noise
  does the saved file keep, and how far is it from the F30 mini-chart neutral
  targets?
- Tools: new `tools/f30_render.js` (runs the page core from Node on raw RGB;
  subcommands map / blurprobe) and `tools/f30_noise_roundtrip.py` (flat
  patches at target output codes 37/80/131/182/220/249, default 2048x384,
  3 reps per cell; sigma before save from the raw process output, after save
  from a Pillow decode). Output: `experiments/noise_roundtrip.txt`.
- OBSERVATION (before change, 2048x384, 2 reps): white per-pixel chroma
  noise is almost removed by the F30 chroma tables. Saved/pre sigma x0.86
  (set 1), 0.15 (set 9), 0.09 (set 17), 0.00 (set 20). Saved chroma miss
  against the F30 targets 0.85-1.05 code at most ISOs (0.2-0.4 before save).
- OBSERVATION (blob test): chroma noise on a coarse grid, interpolated
  bilinearly, survives the same save: 4 px cells saved/pre x1.14 (set 1),
  1.06 (set 9), 1.07 (set 17), 0.98 (set 20); 8 px cells x1.13-1.20.
- Change (prototype/f30-camera.html, process only): chroma noise now comes
  from two coarse grids `chromaField(w,h,cell)`, cell = max(1, round(4 * long
  side / 2048)) px (4 px at 2048, 1 px at 720 preview), bilinear
  interpolation; luma noise unchanged (white). Node gaussians are scaled by
  1/v, v = mean((1-f)^2 + f^2) over the cell fractions, so the interpolated
  field has unit sigma (cell 1: 1.0, 2: 1.333, 4: 1.4545, large: 1.5). An
  earlier fixed x1.5 was wrong for cell 1 (the 96x96 core check).
- OBSERVATION (after the variance fix): inline node --check OK;
  `f30_core_check.js all` exit 0, colour mean abs miss dC 1.96 / dh 1.68
  unchanged, noise mean abs miss Y 0.14-0.23, C 0.21-0.41 (same range as
  before; 96x96 fields are cell 1, so this check does not exercise the blob
  shape). `f30_jpeg_check.js sums` OK (20 sets); `f30_jpeg_verify.py basic`
  PASS. Saved-file check (2048x384, 3 reps): pre-JPEG mean abs miss Y
  0.13-0.23, C 0.16-0.40; saved JPEG Y 0.11-0.27, C 0.18-0.40 (was C
  0.85-1.05). Full table in `experiments/noise_roundtrip.txt`.
- Limit: lab renders at 726-853 px wide use cell 1-2, not 4; the 2048 px
  capture path is where the F30 targets were measured. Luma noise stays
  white per pixel. The F30 chroma noise shape is not measured directly
  (flat-patch sigma only): blob shape and cell size are an ASSUMPTION.
- Decision: keep. Open: real saved file on the iPhone not checked.

## 2026-12-26 E23: sRGB ICC profile in the JPEG (rev -t)

- Question: E20 showed iOS Files lists a saved page photo as "Display P3"
  and the page writes no colour tag. Without a profile iOS can assign P3
  and show the sRGB pixel data wider gamut than intended.
- FACT (reference F30 files): no ICC profile, no EXIF ColorSpace tag (E20).
- Change (prototype/f30-camera.html, encoder header only): embedded the
  588-byte littleCMS built-in sRGB profile (base64 const `ICC_SRGB`) as one
  APP2 chunk right after APP0 JFIF in `buildHeader`; marker text
  `ICC_PROFILE\0`, sequence 1/1. File grows by about 600 bytes.
- Check: inline node --check OK; Pillow/ImageCms reads the profile (588 B,
  "sRGB built-in"), decoded pixels identical to the untagged version, layer
  4:2:2; `f30_jpeg_check.js sums` OK (20 sets); `f30_jpeg_verify.py basic`
  PASS with the same bytes, PSNR and MAD per case; `refs 8` gives the same
  sets and bytes within rounding (for example pb_15 set 7; ir_FAR2848 set
  20, 2,894,972 B). Hosted preview rev -t (?rev=20): 320x240 encode -> set
  19/20, 74,370 B, 4:2:2, bytes start FF D8 FF E0 (JFIF 1.01) then FF E2
  "ICC_PROFILE"; fake 720x960 portrait stream -> "F30 output · ISO 100 ·
  look 100% · 480×640 · 4:2:0 · F30 Q set 1/20", 131,748 B, APP2 ICC found,
  SOF 3 components 2x2 / 1x1 / 1x1. No console messages.
- Note: the F30 files carry no ICC; the profile is for correct display of
  the sRGB output on phones, not part of the F30 look.
- OPEN LIMIT: the saved file on the real iPhone (Files info panel, Share/Save
  path) was not checked again; the E20 rewrite question stays open.
- Decision: keep.

## 2026-12-26 E24: real-photo lab, sharpening blocked, blue/green bands rejected

- Lab tool: `tools/f30_lab.py` crops like the page, runs the page core
  through `f30_render.js`, writes `<name>_in.jpg`, `<name>_f30_iso<N>.jpg`,
  `<name>_cmp_iso<N>.jpg` and prints metrics (luma percentiles, clip %,
  dark neutral bands, zero/saturated channel %, saturation). Inputs copied to
  `experiments/lab/inputs/`: `night_yard.jpg` (1102x817, ICC P3, from
  .cloud-attachments 149fadad...) and `dog_yard.jpg` (1280x960, from
  9d5ac6bd...). Real photos, not F30 originals; no paired F30 scene.
- OBSERVATION (rev -t, ISO 100, noise on): night yard crop 726x545 -> Q set
  14/20, 204,703 B, 4.14 bpp, 4:2:2; dog 853x640 -> set 3/20, 267,088 B,
  3.91 bpp, 4:2:2. Night yard ISO 3200 -> set 19/20, 206,158 B, 4.17 bpp.
  Output has darker shadows and deeper blacks, slightly richer greens; the
  comparison sheets showed no visible artefacts (viewed). Full log:
  `experiments/lab/lab_run_rev_t.txt`.
- OBSERVATION (numbers): night yard ISO 100 luma p1 17.9 -> 12.1, p50 68.4 ->
  60.3, p95 194.5 -> 197.7; dark neutral band 18-29 B/G 0.756 -> 1.072,
  30-46 0.820 -> 1.009. Dog ISO 100 p1 17.6 -> 9.8, p50 30.9 -> 22.1; dark
  band 18-29 B/G 1.232 -> 1.175 (input already blue). Night yard ISO 3200
  clip_lo_4 0.07 -> 0.52 %, luma <= 8: 0 -> 0.9 %.
- OBSERVATION (2048x1536 Node timing, night yard upscaled): ISO 100 process
  1212 ms + encode 681 ms, set 4, 1,631,323 B; ISO 1600 1637 + 1129 ms, set
  13; ISO 3200 1755 + 1405 ms, set 18, 1,501,947 B.
- FAILED: sharpening measurement on the SLI mini-chart patch edges. Dark
  separator gaps sit between the patches (edge profile hits gap ~70 code),
  so no clean edge. No sharpening stage added (see failed-approaches.md).
- REJECTED: new blue and green colour bands. The charts conflict at the same
  hue (purplish blue +7 vs blue flower -1 chroma; foliage +11 % vs
  yellow-green -3.4 %; foliage hue -2.1 vs yellow-green +2.4). No band
  without agreement (rule from E12).
- limit: lab output sizes use chroma cell 1-2, not the capture cell 4.
- Decision: keep the lab tool; sharpening and blue/green colour stay open
  limits.

## 2026-12-26 E25: tactile 3D camera UI, camera-like controls, PWA offline shell, camera logo (rev -u)

- Request: clean up the CSS; follow the dark tactile reference as close as
  possible with 3D depth and animation; make the controls behave like a
  camera (the Fujifilm camera-back photo is the layout/control reference);
  disable double-tap zoom and text selection; make it a proper installable
  web app that works offline; create a camera-like logo. Design MCP used for
  project bootstrap (`collective_hello`) and browser gates (`design_test`,
  folder `prototype`).
- Change (`prototype/f30-camera.html`, CSS + markup + UI script only; the
  rendering core is byte-identical to the backup, checked by script): new
  style block with tokens and clear sections (matte grain, recessed trays,
  knurled dials, glass bezel reflection, press-in shadows, reduced-motion
  guard). ISO is now a knurled dial with an engraved value: drag up/down,
  mouse wheel or arrow keys step 100-3200 with a rotation snap; a tap opens
  the ISO chip list. The Look dial snaps to 5 % on release and still sets
  `--p` for the debug state. Shutter, keys, grip, thumb, sheets and result
  get press animations; a shutter click fires a short viewfinder flash;
  `navigator.vibrate` gives light haptics where the device supports it. All
  element IDs and `F30Debug` are kept. Captions are now screen-reader-only
  because the reference shows no labels; the status line shows ISO and look
  % when the camera is off.
- Touch: viewport `maximum-scale=1, user-scalable=no`; `touch-action:none`
  on body and `manipulation` on controls; `dblclick`, `gesturestart`,
  `gesturechange` and `contextmenu` default prevented; text selection off
  except the debug JSON pre.
- PWA: `prototype/manifest.webmanifest` (standalone, start_url
  `./f30-camera.html`, 3 icons), `prototype/sw.js` (cache-first offline
  shell, cache `f30-camera-v1`), `prototype/index.html` redirect, icon set
  generated by `tools/make_icons.py` (camera logo: `favicon.svg`,
  `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`,
  `apple-touch-icon.png`). `site/worker.js` sets `no-cache` on `sw.js`,
  the camera page and the manifest, and the manifest content type.
- Check: inline page script and `sw.js` pass `node --check`; manifest JSON
  parses; `f30_core_check.js all` exit 0 (mean abs miss Y 0.18, C 0.21);
  `f30_jpeg_check.js sums` OK (20 sets); `f30_jpeg_verify.py basic` PASS;
  script confirms the extracted core is identical to the pre-change file.
  Design MCP `design_test` (Playwright: desktop, 390 px, 360 px, reduced
  motion): first run 4 blocking items (no `<h1>`, `aria-label` on the file
  `<label>`, ISO visible text not in the accessible name, 10-10.5 px text).
  Fixed: hidden `h1`, screen-reader text in the label, dynamic ISO
  `aria-label`, 11 px minimum text. Screenshots in
  `.design-mcp/shots/prototype/` (desktop-01, mobile-01) were viewed: dial,
  grip, power housing, bezel screen, shutter and wheel match the dark
  reference. Second run after the fixes: PASS, 17 of 17 gates. The ISO
  engraving was then split into two lines ("ISO" over the value) because
  "ISO 100" overflowed the dial face at phone width; that briefly broke the
  accessible-name match and the h1 landmark. Third run after adding the
  space between the two engraving spans and moving the hidden h1 inside the
  header: PASS, 17 of 17 gates (0 blocking, 0 warnings); mobile screenshot
  re-checked and the value now sits inside the dial face.
- Preview deploy (preview environment only, requestId
  `f30-proto-prev-20261226-u-04`, 2026-12-26T11:22Z): succeeded. Hosted
  checks: root 302 to the camera page; page at `/f30-camera` (the host
  redirects `.html` to that path) carries the manifest link, the service
  worker registration and the new dial markup; manifest is served as
  `application/manifest+json` with no-cache; `sw.js` is served with
  `Service-Worker-Allowed: /` and no-cache; all five icons return 200.
- Not checked: real iPhone Safari (double-tap zoom, Add to Home Screen,
  offline service worker after the first load, landscape layout on the
  device). Production not published.
- Decision: keep. Preview deploy updated for phone testing.

## 2026-12-26 E25: basic EXIF in the JPEG (rev -u)

- Question: the saved page JPEG had no EXIF at all. iOS Files showed the
  file as Display P3 (E20) and may rewrite it; basic EXIF gives the date,
  the ISO setting and the camera name in the file itself.
- FACT (reference F30 files): all 25 files start with APP1 "Exif\0\0" right
  after SOI, then DQT; Make FUJIFILM, Model "FinePix F30    ", Software
  "Digital Camera FinePix F30     Ver1.00", Exif 2.2, ColorSpace 1.
- Change (prototype/f30-camera.html, encoder header only): new `buildExif`
  and `exifDateTime`; APP1 Exif 2.2 (little-endian TIFF, 244 B) right after
  SOI, before APP0 JFIF and APP2 ICC. IFD0: Make "FUJIFILM", Model "FinePix
  F30", Software "F30 prototype", DateTime (local capture time). Exif IFD:
  ISOSpeedRatings (selected ISO), ExifVersion "0220", DateTimeOriginal,
  DateTimeDigitized, ColorSpace 1 (sRGB). No exposure, lens or orientation
  fields are invented: the exposure is the phone's. `encodeJPEG(img, opts)`
  takes `opts.iso` and optional `opts.date`; the page passes the selected ISO.
  Software marks the file as prototype output, not original F30 camera data.
- Tools: `f30_jpeg_check.js raw` takes an optional ISO argument;
  `f30_render.js` passes ISO to the encoder; `f30_jpeg_verify.py basic`
  checks the EXIF fields and segment order APP1, APP0, APP2.
- OBSERVATION: inline node --check OK; `f30_core_check.js all` exit 0
  (colour miss dC 1.96 / dh 1.68; noise mean abs miss Y 0.18, C 0.21);
  `f30_jpeg_check.js sums` OK; `f30_jpeg_verify.py basic` PASS (smooth
  333x221 20,568 B, portrait 240x320 13,255 B, PSNR/MAD unchanged);
  `refs 8` same chosen sets, +244 B per file (pb_15 set 7 3,160,627 B;
  ir_FAR2848 set 20 2,895,218 B). Pillow dump of a 96x64 ISO 1600 encode:
  E1(244) Exif, E0(16), E2(604) ICC, DB, DD, C0; Make FUJIFILM / Model
  FinePix F30 / Software F30 prototype / date 2026:12:26 19:01:25 /
  ExifVersion b'0220' / ISOSpeedRatings 1600 / ColorSpace 1; verify OK.
- Hosted preview: requestId f30-proto-prev-20261226-u-01 (preview only,
  succeeded). At ?rev=21: direct 320x240 ISO 800 encode -> APP1 first, ISO
  tag 800, EXIF date and camera name; fake 720x960 portrait stream with ISO
  400 -> "F30 output · ISO 400 · look 100% · 480×640 · 4:2:0 · F30 Q set
  1/20", 141,927 B, EXIF ISO 400, APP1 first; console empty.
- OPEN LIMIT: real iPhone Safari not checked (Files info EXIF display,
  Share/Save rewrite from E20 stays open). iOS Photos may still add its own
  metadata on share.
- Decision: keep.

## 2026-12-26 E26: first real app photo sent from the phone (through Photos)

- Question: the user took a photo with the preview app on the real iPhone
  17 Pro Max and sent it. The file could not go through chat directly, so it
  was saved to iOS Photos first. What does the file show?
- FACT (file probe of the attachment, 465,767 B, sha256 637608386f…,
  copy at experiments/lab/inputs/app_photo_photos_1600x1200.jpg):
  size 1600x1200. Segments: APP0 JFIF 1.01 (density 72), APP1 Exif 64 B
  (big-endian, only ExifImageWidth 1600 and ExifImageHeight 1200), APP13
  "Photoshop 3.0" 8BIM, APP2 ICC_PROFILE (588 B), SOF0 1600x1200 with
  4:2:0 sampling, four Huffman tables, two DQT, DRI 100, SOS.
- FACT: the 588 B ICC profile is byte-identical to the prototype ICC_SRGB
  (littleCMS sRGB, sha256 88e0ea28…; same as the lab outputs). So the photo
  did pass through the prototype encoder and its sRGB profile survived.
- FACT: the file is not the prototype's own bytes. Quant table sums are
  Y 378 / C 614 (not in the 20-set F30 library); sampling is 4:2:0 (the
  prototype writes 4:2:2 for a landscape frame); DRI is 100 (prototype: 4);
  EXIF is a new 2-field file, not the rev -u EXIF (FUJIFILM, FinePix F30,
  F30 prototype, ISO, date). So the save chain re-encoded the file and
  replaced its metadata.
- OBSERVATION (content): indoor living room, white curtains/walls, black
  chairs, a green juice carton. Mean RGB 98.6/97.3/93.1; luma p1/p50/p95/p99
  2.0/79.7/221.0/232.2; pixels with max >= 254: 0.01 %; max <= 2: 0.79 %;
  mean saturation 0.157. Full frame viewed: deep chair shadows, neutral
  walls; it is a plausible prototype output, but no same-scene iPhone
  original exists, so the rendering match is not measured.
- HYPOTHESIS: iOS Photos (Save to Photos / share) did the rewrite: APP13
  Photoshop block, new EXIF with only pixel size, own quant tables, DRI 100,
  4:2:0. This agrees with E20 (a saved page photo was also rewritten).
  UNRESOLVED: whether Photos or the chat attach step shrank the frame from
  the 2048x1536 page capture (E18) to 1600x1200.
- OPEN LIMIT: with this path the rev -u EXIF (date, ISO, camera name) is
  lost, so E25 (does the file keep EXIF in iOS) is still not checked on a
  direct file. The file cannot check noise, sharpening or JPEG targets: it
  was resized and encoded with other tables.
- Decision: keep the photo as the first real-device app example. To see the
  app's own EXIF, the file must leave the phone without Photos (for example
  a file attachment, not a Photos attachment).

## 2026-12-26 E27: saved-file check text in the app (rev -v)

- Question: the real iPhone cannot attach the saved JPEG as a file to chat
  (the picker takes text/code/CSV/JSON). How can the phone show the reader
  the saved file's header and EXIF without a file transfer?
- Change (prototype/f30-camera.html, UI and debug code only, outside the
  core): new `jpegCheck(u8)` reads the encoder output bytes: byte count,
  segment markers with lengths, and `readExif` on the bytes. `recordDebug`
  stores it as `lastCapture.fileCheck` (also in localStorage).
  `fileCheckText()` makes 3 short lines. The Info sheet has a new block
  "Saved file check (read back from the JPEG bytes)" with a
  "Copy file check" button (clipboard, with a select-text fallback).
  `readExif` now reads ExifVersion (type 7, 4 chars) and maps tag 0x9000.
  Info sheet JPEG paragraph tells the user about this block.
- Reason: the Photos round trip (E26) loses the prototype EXIF and changes
  the bytes, so the rev -u EXIF can only be checked from the app's own
  bytes. A text readback can be sent as a chat message.
- Checks: inline `node --check` OK; `f30_core_check.js all` exit 0 (noise
  mean abs miss Y 0.18, C 0.21); `f30_jpeg_verify.py basic` PASS (same
  bytes, PSNR 33.29 dB / 40.56 dB).
- Hosted preview: requestId f30-proto-prev-20261226-v-01 (preview only,
  succeeded). At ?rev=22, fake 720x960 stream, ISO 400, shutter, Info:
  fileOut = "bytes 132272 / segments E1(244) E0(16) E2(604) DB(132)
  DD(4) C0(17) C4(418) / exif Make=FUJIFILM ; Model=FinePix F30 ;
  Software=F30 prototype ; DateTime=2026:12:26 19:20:05 ; ISO=400 ;
  ExifVersion=0220 ; DateTimeOriginal=2026:12:26 19:20:05 ;
  ColorSpace=1". Copy button present; console empty.
  Not checked: real iPhone Safari (Info sheet layout, clipboard copy).
- Decision: keep. Next: user copies the check text from the phone after
  one capture; that closes the rev -u EXIF check on the real device.

## 2026-12-26 E28: saved-file check from the real iPhone (rev -v)

- Question: does the rev -u EXIF and JPEG header come out right on the real
  iPhone 17 Pro Max in Safari (closes the E25 open limit)?
- OBSERVATION (user sent the "Copy file check" text from the Info sheet on
  the phone, page ?rev=22): bytes 1653224; segments E1(244) E0(16) E2(604)
  DB(197) DD(4) C0(17) C4(418); exif Make=FUJIFILM ; Model=FinePix F30 ;
  Software=F30 prototype ; DateTime=2026:12:26 19:24:48 ; ISO=100 ;
  ExifVersion=0220 ; DateTimeOriginal=2026:12:26 19:24:48 ; ColorSpace=1.
- OBSERVATION (user screenshot of the result screen on the phone): "F30
  output · ISO 100 · look 100% · 2048×1536 · 4:2:2 · F30 Q set 4/20";
  file f30_proto_iso100_look100_20261226_112359.jpg, 4.2 bits/px, Q sum
  83/118. The readback above is from a later capture (19:24:48 local; the
  screenshot file name is 11:23:59 UTC = 19:23:59 local), 1,653,224 B =
  1614 KB, 4.20 bits/px.
- FACT (local check): a 2048x1536 landscape encode in Node gives the same
  header E1(244) E0(16) E2(604) DB(197) DD(4) C0(17) C4(418). DB(197) is
  three quantisation tables (Y, chroma 1, chroma 2, same values), as in the
  F30 landscape files; DRI 4; C4(418) holds the four standard tables.
- Result: on the real iPhone the app's own JPEG starts with APP1 Exif 244 B,
  then JFIF, APP2 ICC, DQT, DRI, SOF, DHT. The EXIF reads back as designed:
  Make FUJIFILM, Model FinePix F30, Software F30 prototype, date and
  DateTimeOriginal in local time 2026:12:26 19:24:48, ISO 100 (matches the
  chosen setting), ExifVersion 0220, ColorSpace 1.
- Still open: the saved file after the iOS Photos round trip loses this
  EXIF (E26); the app file itself was not transferred byte for byte. No
  same-scene iPhone original exists for a rendering comparison.
- Decision: rev -u EXIF and rev -v readback are checked on the real device.
  Keep.

## 2026-12-26 E29: playback roll and easier Save (rev -w)

- Request: make saving easier, and replace the result card with a gallery
  you scroll through like the photos you just took. Also the user said the
  look is missing the F30 rendering character against the iPhone's overly
  high-quality look, not megapixels.
- Change (UI only, `prototype/f30-camera.html`; core unchanged): the result
  card is replaced by a full-screen playback roll. Photos taken in one
  session stay in memory (up to 10). Swipe up or down through the slides;
  the footer shows the current photo (ISO, Look, size, mode, Q set and sum,
  file name, KB, bits/px) and a photo counter "n / total". Tap a photo to
  see the original input, tap again for the F30 output. Save: if the browser
  can share files (`navigator.canShare({files})`), Save opens the phone share
  sheet with the JPEG File (`navigator.share`), so the photo goes to Photos
  with "Save Image"; otherwise Save starts a download. Download keeps the
  file link. The thumbnail opens the roll at the latest photo. Info sheet
  text updated; `prototype/sw.js` cache name bumped to v2.
- Checks (local): inline `node --check` OK; `node tools/f30_core_check.js all`
  exit 0; `python3 tools/f30_jpeg_verify.py basic` PASS.
- Checks (hosted preview, rev=23, fake 1440x1080 canvas stream, desktop
  Chromium): two captures (ISO 400, ISO 100) -> roll "2 / 2" at the newest
  photo; scroll to the first -> "1 / 2" with ISO 400 meta; tap toggles
  original input and back; Escape and the X close the roll; the thumbnail
  reopens it; Save fallback calls the anchor download with the right file
  name; with `navigator.canShare`/`share` stubbed, Save passes a File named
  f30_proto_iso100_...jpg, type image/jpeg, 358,881 B; footer fits 390x844
  (roll 0-844, footer 640-844); console empty. Note: in the hidden preview
  tab rAF and scroll events are paused, so the openRoll positioning also
  repeats in a timeout and the scroll handler is plain (no rAF).
- Not checked: the real iPhone share sheet / "Save Image" result and whether
  that path keeps the EXIF (the Photos round trip in E26 lost it). Scroll
  gesture and snap on a real phone not checked.
- Rendering note: resolution is not the gap: output is 2048x1536 (3 MP, F30
  size), not the phone's 12-48 MP. The remaining look gap is rendering:
  in-camera sharpening and lens changes are not modelled (E24), and the page
  gets the phone's already tone-mapped stream (HDR shadow lift, highlight
  hold), so the iPhone's clean high-dynamic-range base stays in the input.
  No paired F30/iPhone scene exists to fit that. No unmeasured look stage
  added.

## 2026-12-26 E30: solid 3D camera body redesign (rev -x)

- Request: the camera UI still looked flat and motionless; redesign it with
  a proper 3D look, using Playwright to see the page and iterate.
- Change (`prototype/f30-camera.html`, CSS + markup + UI script only; core
  byte-identical to the rev -u backup): the three separate plates are now one
  machined graphite body (`.body` inside `#rig`) with leatherette grain.
  The body is a real 3D slab: `.rig` and `.body` rotate with `perspective`
  (`.float`, 1150 px), rest pose `rotateX(11deg) rotateY(-9deg)` about the
  bottom-right corner, plus a slow `sway` (about +/-1 deg) and a `floaty`
  drift (z +14 px). The body wall is a 13-step solid `box-shadow` extrusion
  (top light to black) in the body plane, which moves with the rotation.
  Decks are raised sub-plates (`translateZ(8px)`), the viewfinder and the
  wells keep their own Z steps, and a contact shadow sits behind the body
  (`.body::before`) with a soft floor shadow in `.scene::after`.
- Motion and light: pointer tilt updates `--rx`, `--ry` on `#rig` (max
  about 4 deg), `--mx`, `--my` drive a pointer spotlight (`.scene::before`),
  the plate sheen and the viewfinder glare; on a phone the first power tap
  asks for device orientation and leans the body (not tested on a phone).
  Live state adds `.app.on` (power-on screen animation); ISO changes retrigger
  the dial snap; the Look wheel scrolls its ridges with `--rot`.
- Layout: portrait keeps the reference top/viewfinder/bottom stack; desktop
  centres the body (max 540 px wide, 900 px tall); landscape phone uses the
  camera-back layout (viewfinder left, top and bottom decks right) inside
  the same body. `FinePix F30` is engraved on the stage in portrait.
- Hit-testing bug found with Playwright: with the tilt about the centre, the
  bottom deck fell in front of the Z=0 plane and Chromium `elementFromPoint`
  stopped hitting the shutter, Look wheel, thumbnail and photo button
  (returned the deck instead). Moving the rotation origin to the bottom-right
  corner keeps every control at Z <= about 35 px and all 7 sample points hit
  each control at 24 sway samples in 390x844, 844x390 and 1440x900.
- Checks (local, headless Chromium with a fake canvas camera): `node --check`
  on the inline script OK; core identical (script); `f30_core_check.js all`
  exit 0; `f30_jpeg_check.js sums` all 20 sets OK; `f30_jpeg_verify.py basic`
  PASS; `node --check prototype/sw.js` OK; manifest parses. Playwright flow
  with real pointer input: power on -> live, ISO dial tap -> chips -> 800,
  Look wheel key -> 95 %, shutter -> playback roll "1 / 1" with 853x640
  4:2:2 JPEG, roll closes, Info sheet opens; no console or page errors.
  Screenshots checked for 390x844 (off, live, ISO list), 844x390, 956x440
  and 1440x900 (rest and pointer at top-left).
- Design MCP `design_test` on `prototype/` (job t-my4d231g): PASS, 17 passed,
  0 blocking, 0 warnings; screenshots in `.design-mcp/shots/prototype/`.
- Hosted preview (deploy `f30-proto-prev-20261226-x-05`): `/f30-camera`
  returns the new page (128,884 B, `keyframes sway` present), `/sw.js`
  serves `f30-camera-v3`, manifest 200 `application/manifest+json`;
  Playwright runs against the hosted URL (portrait, landscape, 956x440,
  desktop, ISO list, live portrait and landscape) show no page or console
  errors.
- Not checked: real iPhone Safari (device orientation, touch tilt, frame
  rate of the 3D transforms and animations on the phone, double-tap zoom,
  offline after the cache bump to `f30-camera-v3`).

## 2026-12-26 E30: real photo from the computer camera, EXIF read on disk

- Permission: user allowed taking photos with this Mac camera to test the
  EXIF files. MacBook Air, macOS 14.3, FaceTime HD Camera.
- OBSERVATION (browser): the desktop preview Chromium camera request worked
  (getUserMedia returned FaceTime HD Camera 1280x720). The app started a live
  stream, but the capture/preview then blocked that tab: page evaluate timed
  out (>10 s), reload and tab close did not recover the preview WebContents.
  Real-camera testing in this desktop preview browser is not usable; the
  iPhone Safari path was already checked (E18, E20, E28).
- OBSERVATION (native capture, `ffmpeg -f avfoundation -i 0`): one still
  `experiments/lab/inputs/mac_camera_room.jpg`, 640x480, 21,365 B, no EXIF,
  no ICC. The room was dark at 19:54: luma p50 6.1, 57 % pixels <= 4 (not a
  useful look sample, only an EXIF/pipeline sample).
- OBSERVATION (lab run, ISO 100, look 100, `tools/f30_lab.py`): crop 427x320
  at (106,80), scale 1.0; Q set 3/20, sums 80/118, 4:2:2, 61,568 B,
  3.60 bpp; process 83 ms, encode 30 ms. Output luma p50 7.1, 53 % <= 8,
  dark-neutral B/G 1.18-1.20 at 8-29.
- OBSERVATION (saved JPEG read on disk with Pillow / byte parser):
  segments E1(244) E0(16) E2(604) DB(197) DD(4) C0(17) C4(418) DA; ICC
  588 B; EXIF Make FUJIFILM, Model FinePix F30, Software F30 prototype,
  DateTime 2026:12:26 19:54:41; Exif IFD offset 130: ExifVersion 0220,
  ColorSpace 1, DateTimeOriginal 2026:12:26 19:54:41, DateTimeDigitized
  2026:12:26 19:54:41, ISOSpeedRatings 100. This is the same EXIF that the
  iPhone readback showed (E28). The F30 reference file f30_ir_FAR2848.jpg
  has the same DB(197) DD(4) C0(17) C4(418) sequence after its (large)
  EXIF APP1; the prototype adds the JFIF and ICC APP2 segments.
- `tools/check_f30_exif.py` rejects this file as an F30 original (size
  427x320, no exposure/f-number/focal-length fields), as designed: it is a
  prototype file, not a camera original.
- Files kept: `experiments/lab/inputs/mac_camera_room.jpg`,
  `experiments/lab/mac_camera_room_in.jpg`, `mac_camera_room_f30_iso100.jpg`,
  `mac_camera_room_cmp_iso100.jpg`.
- OPEN LIMIT: no real iPhone camera test here; desktop preview browser
  camera use jams the tab. A saved-file byte check on disk from the browser
  download was not done (native lab output checked instead).

## 2026-12-26 E31: camera-back redesign, gyro removed, gallery viewer

- User request: remove the gyro (device orientation) tilt effect; make the
  buttons real 3D controls close to the camera-back reference (silver top
  plate, black leatherette, big recessed screen, raised keys); make the
  save-photo area a phone gallery and hide the metadata text.
- OBSERVATION (Playwright screenshots, current state before edit): the old
  body read as flat dark cards; the playback view showed title, file info,
  byte/bitrate lines and a hint under the photo.
- VERIFIED FACT: core script text is byte-identical to the pre-3D backup
  (`node tools/f30_core_check.js all`, `f30_jpeg_check.js sums`, python
  compare against `/tmp/f30-camera.before-3d.html`). No DeviceOrientation,
  deviceorientation or enableOrientationTilt string remains in the page.
- What changed (prototype/f30-camera.html only):
  - Removed pointer tilt, device-orientation tilt, `--rx/--ry/--mx/--my`
    handlers, `.float` floaty animation, `.body` sway animation. The body
    sits solid and centered; buttons give the press feedback.
  - New CSS: leatherette `.body`, brushed silver `.topdeck` with raised
    bezels `.well`, metal `.rbtn` and dark `.rbtn.dark`, knurled silver ISO
    dial (`.dial-rim` knurl ring rotates with `--turn`), knurled compare
    grip, black-bezel recessed `.screen`, knurled metal-ring shutter around
    a concave centre, dark-bezel Look wheel with sharper ridges.
  - Portrait body is content-height and vertically centered (camera shape,
    not a tall slab); landscape keeps the camera-back layout: silver top
    plate across, screen left, control cluster right.
  - Gallery `.roll`: black full-screen viewer, translucent back chevron,
    small count, photo fitted full-screen, floating Save/Download pill
    buttons with icons. `#rollMeta`, `#rollHint`, `#rollSaveHint` and the
    "Playback" label are hidden; the JS still fills them (no JS change).
- OBSERVATION (Playwright, local): portrait 390x844, landscape 844x390,
  desktop 1440x900 screenshots show the new body with no errors; ISO sheet,
  shutter press, live preview and gallery states screenshotted; real-pointer
  flow (`/tmp/f30flow.js`) passes: power, ISO 800, look 95 %, shutter,
  gallery opens (1 / 1), close, info sheet.
- OPEN LIMIT: no real iPhone test (touch, Safari, timeline of presses).

## 2026-12-26 E32: landscape layout fills the phone screen

- User report: in landscape the camera does not fill the screen.
- OBSERVATION (Playwright, before change): at 844x390 the body had
  10/6/8 px margins and the 4:3 viewfinder was height-limited inside a
  wide stage (screen 380x285 in a 556x301 stage, 90 px empty side bands).
- Change (CSS landscape media only): `.float` padding 0, body radius 0 and
  no drop shadow, grid columns `minmax(0, auto) minmax(0, 1fr)`, viewfinder
  sized by stage height (`height: 100%; aspect-ratio: var(--ar)`), smaller
  top plate, larger landscape shutter/wheel. Service worker cache v5.
- OBSERVATION (Playwright, after change): at 844x390, 932x430, 956x440 and
  667x375 the body rect equals the full viewport (0,0 to vw,vh); screen at
  844x390 is 405x304 with 10 px margin; landscape live preview fills it.
  design_test PASS 17/17; hosted preview shows the same rects.
- OPEN LIMIT: real iPhone not tested (safe-area and notch overlap).

## 2026-12-26 E33: hardware realism pass on the controls (rev -z)

- User request: rebuild each control as a manufactured object (housings,
  sockets, rims, materials, physical press), using the camera-back
  reference; keep all functionality.
- OBSERVATION (baseline, Playwright element close-ups at 2x): ISO dial had
  a faint striped ring and plain white face; compare grip was a blurry grey
  block; power was a plain disc; shutter was a flat bright ring with
  gradient banding; Look wheel was soft bars; body texture was a regular
  dot grid.
- What changed (CSS + one span `.collar` in `.housing`, plus `dial-well`
  class; no JS logic changes):
  - Body: pebbled leather from an SVG feTurbulence + feDiffuseLighting tile
    (150 px, soft-light over a dark radial base).
  - Top plate: brushed aluminium (horizontal micro-brushing, anisotropic
    vertical sheen, machined edge lines).
  - Sockets: `.well` / `.well.dark` are dark recessed rings with a bright
    chamfer lip and contact shadow; ISO socket has an index notch.
  - ISO dial: bright diamond-knurled ring (two semi-transparent crossing
    groove layers over a brushed metal base) that rotates with `--turn`,
    cylinder wall below, machined bevel, engraved tick ring and value.
  - Info key: silver push button with rim chamfer, brushed face, engraved
    icon, 3-step side wall, cast shadow.
  - Power: fixed machined `.collar` on the plate; knob cap sinks into it;
    LED hole with green light when live.
  - Compare: black viewfinder housing with ribbed rubber eyecup and coated
    glass lens (still the hold-to-compare button).
  - Shutter: fixed diamond-knurled steel collar, dark recessed gap, raised
    brushed cap with engraved plus; only the cap depresses.
  - Look wheel: dark recessed bezel, crisper moving ribs, cylindrical
    shading, fixed index line.
  - Press feedback: `:active` uses a fast down time (.07 s) and a .24 s
    spring-back (`cubic-bezier(.2,.9,.28,1.3)`), shadow collapses inward.
- VERIFIED FACT: rendering core byte-identical to the pre-3D backup; core
  check and JPEG sums pass; JS syntax check passes.
- OBSERVATION (Playwright): real-pointer flow passes (power on, ISO 800
  with --turn 135deg, look 95 % with --rot 133px, shutter, gallery 1/1,
  close, info sheet, no console errors); close-ups of every control and the
  pressed states reviewed; 360x740 portrait and 844x390 landscape checked.
- OPEN LIMIT: no real iPhone test; CSS-only materials cannot match a
  physical photograph at every scale.

## 2026-12-26 E34: landscape-only layout, Safari-safe viewfinder size

- User report (with screenshot on iPhone-class landscape): layout broken —
  viewfinder stretched across the whole screen, controls pushed off the
  right edge. Also asked to remove portrait: a digicam screen is landscape
  only.
- Cause (OBSERVATION): the landscape viewfinder used `width:auto;
  height:100%` + `aspect-ratio` inside an `auto` grid column. Chrome
  resolves this, but the screenshot showed it blowing out in the phone
  browser. Also `.rig` grew past the window when top plate + viewfinder
  were 5 px taller than the window (`min-height:auto`).
- Change (CSS only; no JS):
  - The landscape camera-back layout is now the only layout (no
    orientation media query, no portrait stacking). Base tokens scale with
    viewport height. Viewfinder width is explicit:
    `min(calc((100dvh - var(--top-h) - 16px) * var(--ar)), calc(100vw - 190px))`
    with `aspect-ratio: var(--ar)`; no percentage heights, no container
    queries. `--top-h` = dial size + 22 px. `min-height:0` on `.rig`/`.body`.
  - Desktop frames the body in a 16 px margin with rounded corners.
  - Upright phones (portrait, max-width 700 px) show a "Turn the phone
    sideways" screen; camera UI stays underneath.
  - Landscape safe-area insets keep controls clear of the notch.
- OBSERVATION (Chromium, Playwright): viewport matrix 844x390, 932x430,
  956x440, 667x375, 568x320, 740x360, 1440x900, 1280x720 -> body equals
  viewport (or framed on desktop), viewfinder and shutter inside body, no
  sideways or vertical overflow; 390x844 and 360x740 show the rotate screen.
  Landscape real-pointer flow passes (power, ISO 800, look 95 %, shutter,
  gallery 1/1, close, info sheet, no errors). design_test PASS 17/17.
- OPEN LIMIT: Playwright WebKit crashed on this machine (bus error), so
  Safari itself was not run; no real iPhone test.

## 2026-12-26 E35: one responsive camera-back view for both orientations

- User request: no "turn phone sideways" screen; one view that works in
  any orientation. (Also found: external work added the F30/LS2 camera
  switch, Lumix mode key and popovers; all kept intact.)
- Change (CSS only; no JS):
  - Deleted the rotate prompt (CSS, keyframes, markup).
  - Landscape keeps screen left / deck right. Portrait (tall) stacks the
    same camera back: top plate, viewfinder, control deck below. Portrait
    top plate is a 2-row grid: dial, eyepiece, power on row 1; camera,
    mode and info keys centred on row 2 (fits 2 or 3 keys).
  - Viewfinder width is explicit in both orientations:
    landscape `min((100dvh - top-h - 16px) * ar, 100vw - 190px)`;
    portrait `min(100%, 560px, (100dvh - top-h - safe-top - 250px) * ar)`.
    Portrait tokens scale with viewport height so controls stay big.
- OBSERVATION (Chromium, Playwright): 844x390, 956x440, 667x375, 568x320,
  1024x768, 1440x900, 390x844, 360x740, 430x932, 768x1024 -> body fills
  viewport (framed on desktop), all parts inside body, no overflow; F30
  and LS2 (4 keys) screenshots checked in portrait and landscape; live
  portrait camera (ar 0.75) fits. Both orientation flows pass (power, ISO,
  look, shutter, gallery, close, sheet, no errors). design_test PASS 17/17.
- OPEN LIMIT: no real iPhone test; Playwright WebKit unavailable (crash).

## 2026-12-26 E36: fast 60fps press motion

- User: all CSS animations at 60fps; button presses felt static, slow,
  sloppy.
- Change:
  - Motion tokens: press down 45ms cubic-bezier(.25,.85,.35,1); release
    190ms cubic-bezier(.2,1.3,.35,1). Keys, ISO dial, power knob, eyepiece,
    thumb, shutter cap add a slight scale to the sink.
  - Removed every `box-shadow` / `background-position` transition from
    controls (they repaint each frame). Keys, dial, grip, thumb and shutter
    now move with `transform` only (GPU layer, `will-change: transform`);
    the shadow change is instant. Wheel tracks the finger 1:1 (no lag).
  - Removed `filter` from the power-on keyframes; shortened powerIn to
    42ms->0.42s, hudIn 0.4s, popovers 0.19s, info sheet 0.24s, ISO rim
    0.4s, dial snap 0.26s.
  - New JS: capture-phase pointerdown adds `.is-down` to controls
    (rbtn, dial, grip, thumb, shutter, xbtn, btn, dl); pointerup/cancel/
    blur removes it. This gives the press on the first touch frame on iOS,
    where `:active` can lag or not fire. CSS `.is-down` shares every
    `:active` rule. Disabled controls get no press.
- OBSERVATION (Chromium, 844x390 mobile context, fake 30fps stream):
  ISO, CAM, INFO, GRIP, SHUTTER all reach the pressed transform within
  110ms and return to none; frame pacing during 40 press/release cycles
  with the camera live: avg 16.7ms, p95 16.8ms, max 16.8ms (60fps),
  zero JS errors. Flows landscape + portrait pass. design_test PASS 17/17.
- OPEN LIMIT: no real phone test; headless Chromium only.

## 2026-12-26: E31 — second camera profile: Panasonic Lumix DMC-LS2 (multi-camera system)

- Request: add a genuinely separate Lumix DMC-LS2 reconstruction (not a
  filter) with its own research, references, core, settings, JPEG encoder,
  tests, comparisons and docs; F30 must keep working.
- Dataset: 79 verified original LS2 files in `reference/lumix/raw/`
  (`experiments/ls2_exif_check.txt`, `reference/lumix/CATALOG.md`). F30 set
  untouched. See `research/lumix-ls2-reference-dataset.md`.
- Measurements (two charts, mode series, ISO series, resolution charts,
  79-file JPEG audit) are in `research/lumix-ls2-image-science.md` and
  `experiments/lumix-ls2-experiment-log.md` (LS2-E1..E12).
- Implementation: `prototype/ls2-core.js` (own process, tone table, colour
  bands, 7 modes, ISO noise/detail, 20-set 4:2:2 JPEG encoder, compact
  Panasonic EXIF, sRGB ICC) + registry `window.CAMERAS` + camera key, LS2
  mode/quality key and Info-sheet section in `prototype/f30-camera.html`.
  F30 core text unchanged. `research/camera-profile-architecture.md`,
  `docs/multi-camera-system.md`.
- Checks (2026-12-26): F30 core mean abs miss Y 0.18 C 0.21 (unchanged);
  F30 Q sums OK; F30 JPEG basic PASS; LS2 Q sums 20/20; LS2 JPEG basic
  PASS; LS2 core check 39/39 PASS; camera profiles 27/27 PASS;
  LS2 reference EXIF 79/79; LS2 encoder set choice on all 79 refs 46 exact
  (58 %), 68 within 2 sets (86 %), 3/3 Normal exact.
- Browser fake-stream check: F30 and LS2 capture work; LS2 landscape
  writes E1/E2/DB(132)/C0/C4(418)/DD(4) with EXIF Make Panasonic, Model
  DMC-LS2, Software LS2 prototype, ISO 80; LS2 portrait gives 422v with
  DB(67)x2, C4(31/181/31/181), no DRI; camera switching restores each
  camera's ISO/mode/quality; Info sheet switches; roll keeps shots from
  both cameras; console empty.
- Lab: `experiments/ls2_lab_summary.txt`, `experiments/ls2_noise_roundtrip.txt`,
  `experiments/lab_ls2/` (11 reference cases + synthetic patch comparison +
  saved-file noise table). Reference re-render double-applies the LS2 tone
  curve; documented in `experiments/lumix-ls2-rendering-comparisons.md`.
- Failed/abandoned: `experiments/lumix-ls2-failed-approaches.md`
  (bpp-only Fine set rule, Normal budget, sub-pixel blur, corner weight
  normalisation, dark-skin L* band, double-processed reference comparison,
  shared temp file bug, blue/purple gamut limit).
- Hosted preview deploy `ls2-multicam-prev-20261226-a` checked on
  https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera?rev=ls2b:
  page + ls2-core.js + sw.js served; Chromium fake-stream captures pass for
  F30 (427x320, Q set 3, 422, DRI 4) and LS2 Warm + Standard JPEG
  (439x329, Q set 19, 422h, DRI 0, Panasonic EXIF); console empty.
  Details: `experiments/prototype_validation.txt` section 27.J.
- OPEN LIMIT: no paired LS2/iPhone scene; real iPhone untested (local or
  hosted page).

## 2026-12-26 E37: clean camera chooser sheet

- Request: camera mood switch (Fuji F30 / Lumix LS2) was hard to use;
  tapping the key should reveal a clean UI.
- OLD BEHAVIOR (experimental observation): the camera key silently cycled
  to the next camera; the Lumix mode key opened a small popover inside the
  viewfinder with 10.5px chips (F30 only had the cycle key).
- NEW:
  - Camera key (and the Lumix mode key) opens one bottom sheet, "Camera
    look", in the same style as the info sheet.
  - Inside: one card per camera (badge, full name, short facts), current
    card outlined with a check mark; under the cards, the selected camera's
    options appear: Picture mode chips (7) and JPEG quality chips (Fine /
    Standard JPEG) for the LS2; none for the F30. One "Done" button.
  - Tap a card: camera switches at once, sheet stays open so mode and
    quality can be picked in the same visit. Viewfinder canvas does a
    0.26s opacity/scale fade on switch (compositor only).
  - Closes by Done, the X button, tapping the dark backdrop, or Escape;
    focus returns to the key that opened it. Old #modePop is removed;
    #modeChips and #qualityChips now live in the sheet (IDs kept).
  - Chips raised to 11.5px text and 36px height; cards 64px minimum.
  - Debug now reports `camSheet` (hidden, cards with active mark).
- OBSERVATION (Chromium, 390x844 / 360x740 / 844x390, local and hosted):
  open via camera key, choose LS2, options reveal, choose Vivid, Done ->
  status "LS2 Vivid · JPEG Fine · ISO 80 · look 100%", mode key shows VIV,
  reopen via mode key, Escape closes. No console errors, no sideways
  scroll. design_test PASS 17/17. Flows portrait + landscape pass.
- OPEN LIMIT: no real phone test (Safari engine not available here).

## 2026-12-26 E39: centred top plate + power slide switch

- Request: centre the top-plate keys (F30, picture mode, info) together with
  the power button; make the power button a slide switch.
- OLD BEHAVIOR: top plate was a 3-column grid: keys at the far left, power
  knob at the far right; power was a push knob with a separate slot beside it.
- NEW:
  - Top plate is a centred flex row on wide layouts: ISO dial, camera key,
    mode key, info key, compare eyepiece, power slide. In portrait it wraps
    into two centred rows: dial + keys on row one, eyepiece + power slide
    on row two. Old grid placement / `display: contents` rules removed.
  - Power knob + socket slot replaced by a slide switch: recessed dark track
    `#powerSlide` with OFF dot (left) and green ON dot (right); silver cap
    `#btnPower` with power icon and LED. Drag the cap left/right or tap it;
    keyboard Enter/Space still toggles. While dragging the cap follows the
    finger with no transition (`--pos`); on release it snaps in 0.24s. Past
    half travel turns on/off; a small drag falls back OFF. On a camera
    start failure the cap returns to OFF.
  - `#btnPower` ID, `.live`, aria-pressed, title/labels and debug fields kept
    (debug `btnPower` adds `slideOn`, `slideRect`). Empty-view hint now says
    "Slide the power switch at the top to start." SW cache `f30-camera-v12`.
- OBSERVATION (Chromium, 390x844 / 844x390 fake stream):
  drag OFF->ON starts camera (live, cap at 48.0 / 38.6 px), drag ON->OFF stops
  it, tap toggles, Enter/Space toggles, small drag (< half) falls back OFF,
  no console errors. Layout: portrait rows centred (63..324 and 96..294 in
  390; 60..297 and 92..268 in 360); landscape row 221..623 in 844. Flows
  portrait + landscape pass; camera sheet test pass; viewport matrix ok at
  10 sizes; F30 core + JPEG checks pass; press/frame pacing 16.7 ms
  avg/p95/max. design_test PASS 17/17. Screenshots: /tmp/f30shots/top-*.png,
  slide-*.png; log E39.
- Hosted preview deploy `f30-proto-prev-20261226-y-08` checked on
  https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera?rev=e39:
  page 167,991 B with #powerSlide / .pthumb, old slot/knob gone; sw.js
  reports cache f30-camera-v12; top-plate geometry and console clean at
  390x844, 360x740, 844x390.
- OPEN LIMIT: no real phone test (Safari engine not available here).

## 2026-12-26 E38: fresh-eyes review of the LS2 multi-camera change

- Request: review the LS2 multi-camera change with fresh eyes; simplify
  what is unnecessary, check for bugs and camera-specific assumptions in
  shared code, and say what to fix before it is done.
- Findings fixed:
  1. Camera sheet (E37) bug: `buildModeChips` returned early for cameras
     without modes before setting `camOpts` / `camModeRow` / `camQualRow`
     hidden. After LS2 -> F30 the LS2 option rows stayed visible with
     empty chips. Hidden flags are now set before the return (browser
     verified: camOpts hidden on the F30 card, visible on the LS2 card).
  2. Shared registry leak: `processOpts` / `encodeOpts` / `tag` read the
     active camera globals `modeId` / `qualityId`, so a profile method for
     another camera could use the wrong mode. They now read
     `camState[this.id]`. `encodeOpts` no longer passes the unused `mode`.
     LS2 `mark`, `title`, `qualityInfo` moved from page patches/ternaries
     into `LS2_PROFILE`; `camState` is built from profile defaults;
     `ls2Crop` removed in favour of `cropScale` on each profile (the F30
     `f30Crop` helper stays because the F30 core export line uses it).
     Info-sheet blocks use `data-info`; shared mode labels are generic (no
     "Lumix mode" in shared UI or JS); debug `coreExports` is built from
     `CAM_REG`.
  3. Capture race: `activeCam()` was read again in `finishCapture` after a
     30 ms delay, so a camera switch during a capture could mix the old
     crop with the new core. The camera is snapshotted at shutter/file
     start, passed to `finishCapture(cam, ...)`, and `setCamera` ignores
     changes while `busy`. Removed one duplicate full-frame
     `getImageData` in `finishCapture` (the compare copy uses the same
     read).
  4. LS2 Info sheet noise/detail text was stale: it said 0.45/0.8/1.25 px
     blur and 0.35 px corner; the core uses 1.05/1.05/1.40/1.75 px and
     0.70 px. Text now matches the core and core-check values. LS2 core
     comments updated (old 30 % clip remark, old detail numbers, export
     list); unused `LS2_Q_SUMS` removed.
  5. Service worker `CACHE` bumped v10 -> v11 so installed pages pick up
     the new `ls2-core.js` profile fields together with the page.
- Not changed (remaining before done): no lens distortion/CA/vignetting/WB
  presets; preview runs softness and noise on the CPU (preview fps drops
  at LS2 settings on slow devices); legacy `f30Url` / `shot.camLabel`
  naming and `f30_debug_*.json` file name remain; SW static fallback still
  returns page HTML for a failed asset fetch; CSS colour hooks
  (`[data-cam="ls2"]`) and chooser card text "picture modes" are still
  tuned for these two cameras; real iPhone and a paired LS2/iPhone scene
  are still missing.
- Checks: inline `node --check` PASS; `node --check prototype/ls2-core.js`
  PASS; `ls2_core_check.js all` 39/39; `camera_profiles_check.js` 34/34
  (new checks: neutral labels, own-state options, data-info blocks,
  option rows hidden before the no-modes return, capture snapshot, Info
  sheet softness); `ls2_jpeg_check.js sums` OK; `ls2_jpeg_verify.py basic`
  PASS; F30 core Y 0.18–0.20 / C 0.21–0.22 (noise test random, same
  range as before), Q sums OK, JPEG basic PASS.
- Browser (local, fake 640x480 stream): camera key opens the sheet (F30*
  and LS2 cards); LS2 card -> 7 modes + Fine / Standard JPEG chips;
  Warm + Standard JPEG capture = 439x329, Q set 19/20 sums 716/1114, 422h,
  DRI 0, 17,118 B, Panasonic/DMC-LS2 EXIF; F30 card -> camOpts hidden
  true; F30 capture = 427x320, Q set 3/20 sums 80/118, 422, DRI 4,
  58,673 B; console empty.
- Hosted preview redeployed (`ls2-review-fixes-20261226-a`); rev=review3
  after one reload for the new worker: cache v11, LS2 profile mark/title
  and chip labels correct, mode key title "LS2 picture mode: Standard";
  LS2 Standard/Fine capture 439x329, Q set 1/20 sums 261/392, 422h, DRI 0,
  35,862 B, Panasonic EXIF, segments 240/604/132/17/418/4; console empty.
  A page loaded while the old worker still controls it can run the old
  cached core until the next reload; normal SW update behaviour, the
  cache bump is what makes the reload pick up the new core.

## 2026-12-26 E40: physical camera-back redesign (metal plate, leather body, control deck)

- Request: redesign the F30 page as a physical camera back after the setup
  blueprint: brushed silver top plate (ISO dial, F30 key, A key, viewfinder
  window, power slide), black pebbled leatherette body, screen left, dark
  control deck right (gallery key, function key, round nav pad with "+"
  shutter, vertical zoom rocker). Hybrid: generated material photos + CSS
  shapes. One view for any orientation.
- Assets (generated images, not photos of a real camera; see
  `prototype/assets/camera-body/README.md`): `metal-top-plate.jpg` (1400x460,
  92,619 B), `leatherette.jpg` (1024x1024, 310,237 B, seamless tile),
  `rubber-grain.jpg` (1024x1024, 319,553 B, seamless tile). CSS variables
  `--metal` / `--leather` / `--rubber`. `prototype/assets/camera-controls/`
  holds a README only: controls are HTML buttons + CSS, so they keep roles,
  focus, live values and press motion. SW cache v13; three JPEGs added to
  `SHELL`.
- Markup/CSS: top plate flex row (wide) / two rows (portrait): `.leftcol` =
  ISO dial, F30 key, A key; centre = viewfinder window (`.grip`, `#btnCompare`)
  with engraved model name (`.mark`, 11 px); right = power slide. LCD keeps
  all ids; new `.hud` (aria-hidden): 6M/5M chip `#hudMp`, battery SVG, focus
  brackets, clock `#hudClock` (real local time, 15 s refresh). `.hud` and
  `.grid` are hidden while the camera is off. Deck = recessed rubber panel:
  gallery key (`#file` label) + photo window (`#thumb`), Fn key (`#btnInfo`),
  round nav pad (`.dpad`: knurled rim, 4 `.nav` chevron keys, `#btnShutter`
  with "+" cap in the hub), vertical zoom rocker (`#lookWheel`, unchanged
  two-layer wheel CSS). Wide layout: body is a framed object width
  fit-content, height min(100vh - 24px, 760px); the plate uses
  `width: 0; min-width: 100%` so it spans both grid columns without
  inflating the deck column during track sizing.
- JS (UI part only, core byte-identical): `.nav` added to `PRESS_SEL`; nav
  up/down = `stepIso(+-1)`, left/right = look -+5 %; `MP_LABEL {f30:'6M',
  ls2:'5M'}`; `updateClock()`; `.shoot` on `.screen` pulses the focus
  brackets on shutter; A key (`#btnMode`) now always on the plate: disabled
  "A" for F30 (no picture modes), works for LS2; accessible names include
  the visible key text (Fn, mode code) after axe flagged
  label-content-name-mismatch on `#btnInfo`.
- Checks: `node --check` inline script PASS; `f30_core_check.js all` PASS
  (core unchanged); flows portrait + landscape PASS (ISO dial, look,
  capture, roll, sheet); camera chooser test PASS (F30/LS2, modes, quality);
  power slide test PASS (drag, tap, keyboard, small drag); viewport matrix
  10 sizes + live 390/844 ok (no overflow, screen/deck inside body); press
  test: press state on first frame, 16.7 ms frame pacing; new nav/HUD test:
  ISO up -> 200 (`--turn` 45deg), look left -> 95 %, shoot class + roll
  open, LS2 -> 5M + A key enabled; assets HTTP 200; design_test PASS 17/17.
  Screenshots: `/tmp/f30shots/e40-*.png`.
- Hosted preview deploy `f30-proto-prev-20261226-y-09` checked on
  https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera?rev=e40:
  page 171,712 B with #hudMp, .dpad, metal/leather/rubber URLs; sw.js
  reports cache f30-camera-v13 with 3 camera-body entries; three assets
  HTTP 200; fake-stream live 390x844 (body 378x594) and 844x390 (573x366),
  clock + 6M HUD, no console errors. Screenshots saved in
  `experiments/screenshots/e40/`.
- OPEN LIMIT: real iPhone/Safari not tested (Playwright WebKit not usable
  here); the deck keys and nav pad are CSS shapes, not photos; the rubber
  tile has a faint seam under its dark overlays.

## 2026-12-26 E41: tactile press feel (haptics on every key)

- Request: keys should make the phone vibrate like real buttons when pressed.
- FINDING (verified fact, web sources Oct-Dec 2026): `navigator.vibrate` is
  not available in Safari on iPhone/iPad (all iOS browsers). On Android
  Chrome it works with patterns. On iPhone/iPad the only web haptic is the
  system tick of a native switch `<input type="checkbox" switch>` (iOS 18+);
  since iOS 26.5 a scripted click on the switch is silent and only a direct
  tap on the switch ticks.
- CHANGES (UI script only; core byte-identical):
  - Press haptics moved to the first frame: the global pointerdown handler
    calls `pressHaptic(el)` with per-control patterns in `HAP`: key 10 ms,
    dial detent 4 ms, nav tick 5 ms, shutter [9, 22, 16], soft 6 ms, tap 7 ms.
    Keyboard clicks (detail 0) get the same pattern from a capture click
    listener. Duplicate click-time haptics removed for F30 key, A key,
    shutter, nav steps, camera cards and roll Save. Power slide: press tick
    + snap on the state change (12 ms ON / 9 ms OFF). ISO detents use 4 ms.
  - iPhone/iPad (Apple touch and no `navigator.vibrate`):
    `buildHapOverlays()` lays an invisible real switch
    `<input type="checkbox" switch class="hap">` over each click-only key
    (F30, A, Fn, shutter, last-photo window, 4 nav keys): fixed position
    from the key's box, opacity 0, aria-hidden, tabindex -1, z-index 3
    (below the sheets). A tap toggles the switch (system tick) and the click
    is forwarded to the key; `.is-down` shows on pointerdown. Disabled keys
    get pointer-events none (MutationObserver on `disabled`). Positions
    update on resize, orientation change and ResizeObserver on `.body` and
    `.stage`.
  - Drag/hold controls (ISO dial, look wheel, power slide, viewfinder hold,
    photo file key) keep real pointer events: they vibrate on Android and
    stay silent on iPhone (no web API can tick from a drag).
  - SW cache v14.
- OBSERVATION (Chromium, local): Android simulation (vibrate stub, 390x844):
  one buzz per press — F30 key 10 ms on pointerdown, nav up 5 ms -> ISO 200,
  power tap 6 + 12 ms -> on, shutter [9,22,16] on pointerdown -> capture,
  keyboard Enter 10 ms; no overlays created. iPhone simulation (platform
  iPhone, vibrate deleted): 9 overlays match key boxes within 1.5 px,
  `switch` attribute set, aria-hidden, tabindex -1, disabled keys
  pointer-events none; overlay taps open the chooser, step ISO and capture;
  is-down shows then clears; overlays follow a 390x844 -> 844x390 rotation.
  Regression: f30press (first-frame press, 16.7 ms pacing), f30e40, f30cam,
  f30flow pass, no console errors; design_test PASS 17/17.
- Hosted preview: deploy `f30-proto-prev-20261226-y-10` checked on
  https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera?rev=e41
  (after the edge cache refreshed): page 176,028 B with `buildHapOverlays`
  and `pressHaptic`; sw.js cache f30-camera-v14; iPhone simulation on the
  hosted page: 9 overlays, all match their keys, `switch` set, tapping the
  F30 overlay opens the chooser, no console errors.
- OPEN LIMIT: no real iPhone test here; the native tick, its strength and
  timing need one check on the phone; drag controls do not tick on iPhone.

## 2026-12-26 E42: fix visible texture grid on the control deck (user report: "UI broken")

- Question: the user's iPhone landscape screenshot shows a checkerboard of
  slightly different dark patches across the deck, with a cross seam at the
  centre. Where does it come from?
- Measurement: pixel scan of the screenshot found seam steps at deck-local
  CSS about (+85, +83) px, and the same 2 x 2 (512 px) patch layout inside
  `prototype/assets/camera-body/rubber-grain.jpg` and `leatherette.jpg`:
  quadrant means 25.3 / 26.8 / 30.6 / 31.9 (rubber) and 17.5 / 18.1 / 20.9 /
  22.3 (leather). The four 512 px patches had different brightness and grain,
  so every tile edge and the patch cross showed when CSS tiled the image at
  220 px (deck) / 320 px (body). The user screenshot layout matched a local
  852 x 393 render (body 577 x 369, deck 195 x 278 CSS), so the layout was
  not the cause.
- Change: new `tools/fix_material_textures.py` rebuilds both textures:
  wrap-around low-pass (sigma 10 cycles/image) removes all shapes larger than
  about 100 px, then one clean 512 px patch is cross-faded on its opposite
  edges (band 64 px rubber, 140 px leather) and laid 2 x 2 into the 1024 px
  tile. JPEG quality 84. CSS tile sizes, HTML and JS unchanged.
- Result: 32 px strip means after the fix: rubber 29.0..29.4, leather
  19.2..21.2 (before 25.2..30.9 and 16.4..21.9); the 512 px internal seam
  and the wrap seam have the same jump as any neighbour pair. Local and
  hosted render at 852 x 393 (DPR 2) shows an even deck at x6 brightness
  boost; screenshots in `experiments/screenshots/e42/`.
- Checks: `node tools/f30_core_check.js all`, `/tmp/f30hap.js`, `/tmp/f30e40.js`,
  `/tmp/f30press.js` pass; design_test PASS 17/17. SW cache v15.
- Hosted preview: deploy `f30-proto-prev-20261226-y-11` checked on
  https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera?rev=e42:
  sw.js cache f30-camera-v15, served rubber-grain.jpg (322,434 B) and
  leatherette.jpg (327,108 B) match the local files (sha1 a9eab55740 /
  b73134199b), no console errors.
- OPEN LIMIT: no real iPhone test here; the texture was checked in Chromium
  at the same CSS size and DPR as the phone screenshot.

## 2026-12-26 E43: full-screen body in the wide (landscape) layout (user report: "Still not full screen")

- Question: in landscape the camera body showed dark studio margins on all
  sides. Why?
- Cause: the wide layout sized the body with `width: fit-content` and
  `height: min(100dvh - 24px, 760px)`, inside a `.float` wrapper with 12 px
  padding. The body stopped at its content width and height.
- Change (`prototype/f30-camera.html`, wide media query only):
  `.float` padding 0; `.body` `width: 100%; height: 100vh; height: 100dvh`,
  `border-radius: 0`, outer shadow off; grid columns `minmax(0, 1fr) auto`;
  `.stage` gets `container-type: size`; `.screen` width is
  `min(100cqw, calc(100cqh * var(--ar, 1.3333)))` so the viewfinder takes all
  free space and keeps its aspect ratio; safe-area insets are applied to the
  top plate, stage and deck padding. Portrait CSS is unchanged. SW cache v16.
- Result: measured body rect equals the viewport at 852 x 393 (0,0,852,393),
  956 x 440, 540 x 360 and 1280 x 800; screen 394.6 x 295.9 at 852 x 393
  (before 350 wide); deck and top plate inside the viewport; screen aspect
  ratio 1.333. Checks: `/tmp/f30wide.js` (new), `/tmp/f30e40.js`,
  `/tmp/f30hap.js`, `/tmp/f30press.js`, `/tmp/f30flow.js`,
  `node tools/f30_core_check.js all` pass; design_test PASS 17/17. Screenshots
  in `experiments/screenshots/e43/`.
- Hosted preview: deploy `f30-proto-prev-20261226-y-12` checked on
  https://f30-prototype-camera-35azpj-preview.freebuff.site/f30-camera?rev=e43:
  sw.js cache f30-camera-v16, page 176,238 B with the size-container rule and
  without `fit-content`, body rect 0,0,852,393, no console errors.
- OPEN LIMIT: no real iPhone test here; notch and home-indicator safe areas
  use `env(safe-area-inset-*)`, which Chromium reports as 0.

## 2026-12-27 E44: single-screen layout, tap fix after background, WebGPU F30 engine

- User report: (1) after leaving the app and coming back in landscape, the
  buttons could not be clicked until the phone was rotated to portrait and
  back; (2) the app felt slow; (3) make it one screen, no portrait mode;
  (4) use the phone GPU (WebGPU).
- Cause of (1) (FACT by inspection): the invisible iOS haptic `<input switch>`
  overlays were placed from `getBoundingClientRect` only on resize,
  orientationchange and ResizeObserver on `.body`/`.stage`. When the app
  resumed with a stale layout, an overlay stayed at the old position and
  intercepted taps meant for the key; rotating fired the events again and
  moved it back. The old portrait/landscape CSS media-query switch made a
  stale-layout resume possible in the first place.
- Changes (`prototype/f30-camera.html`, `ls2-core.js`, `sw.js`, manifest):
  - The wide camera-back layout is unconditional (portrait layout removed);
    a `max-width: 600px` rule shrinks plate/deck for an upright phone. The
    manifest asks for `orientation: landscape` (iOS ignores it; **FACT**:
    no manifest orientation or `screen.orientation.lock()` on iOS Safari).
  - `placeHap()` is state-checked and also runs on visualViewport events,
    pageshow, focus, orientation change, visibilitychange (plus trailing
    passes and `video.play()` wake) and a 400 ms timer while visible.
  - WebGPU engine `window.F30GPU`: WGSL process shader + FDCT shader, live
    preview straight to a WebGPU canvas, capture -> coefficients ->
    `encodeJPEG(img, {dct})`; CPU fallback on any failure. Debug state adds
    `renderer` and `gpu.describe()`.
  - CPU cores reuse scratch arrays (P_SCR, L_SCR); the roll compare JPEG is
    encoded with async `toBlob` instead of a blocking `toDataURL`.
  - SW cache `f30-camera-v17`.
- **OBSERVATION** (Chromium 161, Metal, headless, `--enable-unsafe-webgpu`,
  2026-12-27):
  - GPU vs CPU core, noise off: 96x64 ISO 100 and ISO 1600 mean abs diff 0,
    max 0; 720x540 ISO 3200 (blur active) mean 0, max 1.
  - GPU FDCT + encodeJPEG vs CPU: non-noise gradient 3213 B / Q set 7 both;
    constant 64x32 1594 B both; portrait 120x160 4:2:0 8151 B both.
  - 720x540 process + readback (preview does not read back): ISO 100
    7 ms vs 172 ms CPU; ISO 800 7 vs 157; ISO 3200 10 vs 200.
  - 2048x1536 gradient: GPU process+FDCT 25 ms, encode 404 ms (total 429)
    vs CPU process 836 ms, encode 471 ms (total 1307) — Node timing on the
    same class of machine was 0.8-2.2 s process and 0.5-1.4 s encode before
    the scratch-buffer change.
  - UI flow with a fake 1280x960 stream, 844x390: live preview on `webgpu`
    (`#gpuView` visible), capture f30_proto 853x640 4:2:2 Q set 1/20,
    process 11 ms + encode 59 ms, EXIF/ICC segments present, compare toggles
    to the async original (blob image loaded); every control hits at its
    centre; 390x844 viewport: one layout, LCD 225x169, all controls hit.
    LS2 still captures on CPU (`renderer: cpu`, 422h, DRI 0). iPhone
    emulation: 9 haptic overlays follow a body move with no resize event
    (680,259 -> 693,276 matching the key).
  - Console only two warnings: Playwright blocking the service worker and
    Chromium's notice that the canvas format `rgba8unorm` is not the
    device-preferred `bgra8unorm` (extra copy). WGSL storage textures cannot
    use BGRA, so this copy is kept.
  - Checks: inline `node --check`, `f30_core_check.js all`,
    `f30_jpeg_check.js sums`, `f30_jpeg_verify.py basic` PASS,
    `ls2_core_check.js all` 39/39, `ls2_jpeg_check.js sums`,
    `ls2_jpeg_verify.py basic` PASS, `camera_profiles_check.js` 34/34.
- **OPEN LIMIT**: no real iPhone test on this computer. WebGPU requires
  iOS/iPadOS 26+ (Safari 26 release notes; caniuse "Safari on iOS 26+").
  The phone's debug JSON in E18 reported iOS 18.7 / Safari 27.2; if WebGPU
  is off there, the page runs the CPU path and the debug state shows
  `renderer: cpu` and `gpu.supported/ready`. The GPU noise values differ
  per frame from the CPU `Math.random` values by design (same curves).
  First WebGPU preview frame pays a one-time pipeline compile; the capture
  pipelines are warmed during init.
- Screenshots: `.design-mcp/shots/prototype/rev-gpu-landscape.png`,
  `rev-gpu-live.png`, `rev-gpu-roll.png`, `rev-gpu-portrait.png`.

## 2026-12-27 E45: live preview frame rate (4K crop path, frame gating, CPU fallback)

- User report: after E44 the UI responses feel fast, but the live preview is
  still low fps; sometimes about 1 fps the day before. Ask: is that normal?
- Profile (OBSERVATION, Chromium 161, Metal, headless, `--enable-unsafe-webgpu`,
  fake 3840x2880@30 canvas stream, 844x390):
  - Before: live preview 20-28 fps (variable). `livePerf` split: draw (2D
    canvas `drawImage` crop 2560x1920 -> 720x540) 22.8-23.3 ms, GPU preview
    submit 0.1 ms, frame gap 38-54 ms.
  - Isolated frame cost: 2D `drawImage` crop + upload + GPU wait = 23.8 ms;
    `createImageBitmap(video, crop, {resizeWidth:720, resizeHeight:540,
    resizeQuality:'medium'})` + upload + wait = 5.2 ms ('low' 6.3 ms). The
    2D canvas crop of a 4K frame was the bottleneck, not the GPU shader.
  - Same machine, CPU-only preview (navigator.gpu undefined) at full 720x540:
    about 5 fps in the earlier runs; at half size (360x270) then scaled up:
    15 fps, render 40 ms/frame.
- Changes (`prototype/f30-camera.html`, `sw.js` v18):
  - GPU preview: `createImageBitmap(video, sx, sy, sw, sh, {resizeWidth,
    resizeHeight, resizeQuality:'medium'})`; one request in flight; on resolve
    the bitmap goes to `F30GPU.preview` (same shader, output unchanged) and
    is closed. Any reject or a size mismatch sets `pvBmpBroken` and the old
    2D canvas crop path is used from the next frame (no freeze).
  - Frame gating: `requestVideoFrameCallback` (Safari/iOS 15.4+, facts from
    web-platform-dx) counts new camera frames; the loop renders only when a
    new frame arrived (no duplicate processing of the same frame). Fallback
    if no callback arrives within 700 ms or the API is missing: the old
    timer gate (33 ms GPU, 50 ms CPU). GPU rate cap 15 ms in rVFC mode.
  - CPU fallback preview runs at half resolution (360x270) and is scaled up
    on the 720x540 view; same core, same look; capture stays full resolution.
  - F30GPU caches the input texture view and the parameter array (no per-frame
    allocation of those); debug state adds `livePerf` (`fps`, `renderer`,
    `drawMs`, `renderMs`, `frameGapMs`, `videoFps`).
- Results (OBSERVATION, same setup, 2560x1920 or 3840x2880 fake stream):
  - GPU preview: 30 fps steady, drawMs 1.7-4.3 ms, renderMs 0.1 ms, videoFps
    30, frame gap 35 ms, `#gpuView` visible.
  - createImageBitmap forced to reject: renderer stays webgpu, 30 fps,
    drawMs 11 ms through the 2D canvas crop fallback.
  - No WebGPU (`navigator.gpu` undefined): renderer cpu, 15 fps, render
    40 ms at half-size preview, view pixel non-black.
  - Capture parity unchanged after the view cache change: noise off mean 0,
    max 0; JPEG bytes equal CPU (3213 = 3213).
  - Checks: inline `node --check`, `f30_core_check.js all`,
    `f30_jpeg_check.js sums` (20 sets), `camera_profiles_check.js` 34/34,
    `ls2_core_check.js all` 39/39, `ls2_jpeg_check.js sums`,
    `f30_jpeg_verify.py basic` PASS, `ls2_jpeg_verify.py basic` PASS.
- Answers to the user: 1 fps is not normal and not a "digicam" effect. It was
  the CPU preview doing a full 720x540 process every frame, plus the 2D crop.
  The F30 LCD preview was a small, low-latency video feed, not the final
  processed image.
- **OPEN LIMIT**: no real iPhone test here. On the phone the debug state
  (`Info` -> Debug state -> `variables.renderer`, `variables.livePerf`,
  `variables.gpu.error`) is needed: `renderer: "cpu"` means the phone has no
  WebGPU (iOS 18.x has it off by default, flag only; iOS 26+ has it on by
  default — caniuse / WebKit release notes / webgputest.com) or the shader
  failed (see `gpu.error`). `livePerf.videoFps` shows what the camera stream
  itself delivers; `drawMs` and `renderMs` show where time goes.

## E46 — CPU preview showed the raw camera frame (regression from E45)

- **Report (user, phone)**: Cool, Warm and LS2 modes all look the same in
  the live preview; the image looks "more distorted".
- **Cause (OBSERVATION, Chromium fake camera)**: the E45 half-size CPU
  preview edit lost `pctx.putImageData(img, 0, 0)` after
  `cam.core.process(img, ...)`. The core changed the `ImageData` copy, but
  `pcanvas` still held the raw video crop, so the view showed the raw frame.
  LS2 uses only the CPU path; the F30 CPU fallback (no WebGPU) was also hit.
  Measured live view mean RGB with the same scene: standard/cool/warm/B&W all
  [126,105,126] (raw video), while the core on the same frame gives
  standard [115,102,125], cool [99,99,143], warm [123,99,102], B&W
  [107,107,107].
- **Fix** (`prototype/f30-camera.html`): add `pctx.putImageData(img, 0, 0)`
  before scaling `pcanvas` onto the view. Also stop `sizeView()` from
  resizing `pcanvas` to full size every frame (it was resized twice per
  frame, which clears the canvas each time); the CPU preview path owns the
  half-size `pcanvas`.
- **Verification (Chromium, fake 1280x960 camera stream, local page)**:
  - LS2 live view mean RGB now follows the mode: standard [115,102,124],
    natural [116,101,121], vivid [117,99,122], cool [99,99,142],
    warm [123,99,101], B&W [108,108,108], sepia [135,99,78].
  - F30 CPU fallback (`navigator.gpu` undefined): look 100 [122,96,115] vs
    look 40 [123,100,121]; capture on CPU works (254 ms).
  - F30 GPU preview unchanged: screenshots differ by look (100 vs 40) and
    ISO (100 vs 3200); `createImageBitmap` crop mean equals the 2D crop mean
    ([125,104,125]); capture webgpu (345 ms).
  - Checks: inline `node --check`, `f30_core_check.js all`,
    `f30_jpeg_check.js sums`, `camera_profiles_check.js` 34/34,
    `ls2_core_check.js all` 39/39, `ls2_jpeg_check.js sums`,
    `f30_jpeg_verify.py basic` PASS, `ls2_jpeg_verify.py basic` PASS.
- **OPEN LIMIT**: real iPhone still not tested here. The F30 GPU preview path
  (`createImageBitmap` crop/resize) was checked only in Chromium.

## 2026-12-27: E47 third camera profile (Sony Cyber-shot)
- New module `prototype/cybershot-core.js`, registered as camera id `cyber`
  (profile "Sony Cyber-shot DSC-W80"), own JPEG encoder (4:2:0, standard
  tables scaled by quality), 8 modes, ISO 100-3200. SW cache bumped to
  f30-camera-v20. See `experiments/cybershot-experiment-log.md` and
  `research/cybershot-image-science.md`. All modelling is hypothesis from
  published reviews; no original files measured.
- Checks: `cybershot_core_check.js` 37/37, `camera_profiles_check.js` 40/40,
  LS2 39/39, F30 checks pass, `node --check` inline pass.
- OBSERVATION (Chromium, fake camera): cyber modes change the preview
  (standard [140,131,120] -> sunset [151,129,100]); capture saved and the
  roll opened.

## 2026-12-27: E48 Sony Cyber-shot refit to measured files
- Downloaded 77 original DPReview DSC-W80/DSC-H3 files (reference/cyber/raw)
  and kept 98 IR chart files (reference/cyber/charts, pixels only: IR
  re-saved them progressive/no EXIF). EXIF/JPEG check 77/77 OK.
- Measured tone, colour, white balance, modes, noise, sharpening and
  13-pair JPEG tables (`tools/cyber_measure.py` ->
  `experiments/cyber_measure.txt`). Refit `prototype/cybershot-core.js`
  v2.0 (4 measured modes, 4:2:2, measured tables, EXIF 0221). SW cache
  f30-camera-v21.
- Checks: `cybershot_core_check.js` 54/54, `camera_profiles_check.js`
  40/40, `check_cyber_exif.py` PASS. Details in
  `experiments/cybershot-experiment-log.md` (E48) and
  `research/cybershot-image-science.md`.
- Chromium fake camera: 4 cyber mode chips, vivid preview differs from
  standard, capture saved and decoded; preview deployed
  (`?rev=e48`), hosted sw.js f30-camera-v21, core cybershot-core-2.0.

## 2026-12-27: E49 base JPEG quality and JPEG-compressed live preview
- FACT (base quality, 77 Cyber-shot originals; tools/cyber_measure.py
  section 8): mean 8-px block-boundary luma step / interior step = 1.094
  median (p10 1.055, p90 1.151; excess 0.359 codes). W80 1.082, H3 1.098.
  Same metric: F30 originals 1.015 (15 pb), LS2 originals 1.053 (79; LS2
  Standard JPEG 1.104-1.205). Cyber-shot base files are clearly blockier.
- OBSERVATION: 17 decoded originals re-encoded by the cyber encoder at its
  chosen measured tables: 2.32-2.69 bpp, block ratio 0.98-1.18 (same band).
  LS2 encoder on 6 decoded originals: Fine 1.01-1.02 vs original 1.02-1.06;
  Standard JPEG 1.18-1.22 vs original 1.20 (3 camera Standard files).
- OBSERVATION (Chromium 1260, detailed 1280x960 fake feed, 900x1100 view):
  captures: cyber standard qset 12 (1251/1888) 878x658 2.34 bpp block ratio
  1.090; F30 qset 20 (446/668) 3.70 bpp 1.057; LS2 Standard JPEG qset 20
  (1896/2994) 1.72 bpp 1.180; LS2 Fine qset 8 (400/615) 4.03 bpp 1.029.
- CHANGE: preview frames now run the camera core at half size, then the
  camera's own encodeJPEG at preview size (long side up to 720 px), transparent decode
  (createImageBitmap) and draw; one encode in flight; stale frames dropped.
  Compare hold shows the unprocessed input. F30 WebGPU stays for capture.
  Preview fps measured 4-7 (cyber 4, F30 5, LS2 7; draw 50-72 ms, render
  130-215 ms). SW cache f30-camera-v22.
- OPEN LIMIT: preview compresses at 720 px, so its 8-px blocks are about
  2.8x larger relative to the frame than in the 2048-px saved file; the saved
  file is the measured output. Preview is CPU+JPEG, slower than the former
  WebGPU preview; no real iPhone test.
- CHECKS (run after edits): inline node --check exit 0; cybershot_core_check
  54/54; camera_profiles_check 40/40; ls2_core_check 39/39; ls2_jpeg_check
  sums 20/20; f30_core_check all exit 0; f30_jpeg_check sums 20/20;
  f30_jpeg_verify basic PASS; ls2_jpeg_verify basic PASS; check_cyber_exif
  PASS; cyber_measure.py exit 0.
- Final Chromium (detailed 1280x960 fake feed, 900x1100 view; capture size
  878x658 / 853x640 because the feed is small): preview 5-8 fps in the second
  run (cyber 6, F30 5, LS2 8); captures: cyber 1.092, F30 1.056, LS2 Fine
  1.033, LS2 Standard JPEG 1.181 block ratio. Compare hold not re-tested by
  script (code path draws the raw video frame; not viewed).
- Preview deploy requestId e49-cyber-jpeg-preview-20261227-a1 succeeded.
  Hosted f30-camera?rev=e49 200, contains preview JPEG code and the new info
  text; hosted sw.js f30-camera-v22; hosted core cybershot-core-2.0. Hosted
  Chromium fake camera: preview 'jpeg', renderer 'cpu', F30 4 fps, no page
  error.

## 2026-12-27: E50 compressed preview and captures across all camera settings
- FACT (code): the preview JPEG path reads the active camera settings every
  frame: cam.processOpts(iso, strengthV, true) carries ISO, look and picture
  mode; cam.encodeOpts(iso) carries LS2 JPEG quality (fine/normal). Captures
  use the same two option builders. No code change was needed.
- OBSERVATION (Chromium 1260, detailed 1280x960 fake feed, 900x1100 view,
  17 setting states; block ratio measured on the decoded 720x540 preview):
  preview block ratio 1.094-1.177 in every state. F30 ISO 100 look 95% 1.130,
  ISO 3200 1.160, look 0% 1.132. LS2 Standard Fine 1.121, Standard JPEG 1.174,
  Natural Fine 1.122, Vivid Standard JPEG 1.173, Cool Fine 1.124, Warm
  Standard JPEG 1.177, B&W Fine 1.117 (grey RGB equal), Sepia Standard JPEG
  1.174, ISO 400 Fine 1.154. Cyber Standard 1.116, Vivid 1.124, B&W 1.094,
  Sepia 1.096, ISO 3200 1.154. Debug preview 'jpeg' and renderer 'cpu' in all.
- OBSERVATION (saved captures, same run): filename, settings record, qset and
  table sums follow the selected mode/quality. LS2 Standard JPEG qset 20
  (1896/2994) 1.26-1.44 bpp; Fine qset 1-10 (e.g. B&W qset 1, 261/392, 3.38
  bpp); Cyber 13 sets qset 5-11, 2.41-2.48 bpp; F30 qset 18-19, 3.87-4.00 bpp.
  Layouts: LS2 422h, Cyber 422, F30 422. Saved-file compression stays in the
  measured bands for every mode and quality; LS2 Standard JPEG is the
  deliberately coarse quality and shows it in both preview and saved file.
- CHANGE: added static check in tools/camera_profiles_check.js that the
  preview loop passes cam.processOpts and cam.encodeOpts to the active core.
  No page or core edit, so SW cache v22 and preview ?rev=e49 stay current.
- OPEN LIMIT: only Chromium desktop fake-camera runs, not a real iPhone.

## 2026-12-27: E51 real iPhone 17 Pro Max test of compressed preview and saved captures (partial)
- OBSERVATION (real iPhone 17 Pro Max, iOS 18.7 / Safari 27.2, standalone,
  landscape 956x440 CSS px, debug JSON from the phone, 2026-12-27 10:02 UTC):
  getUserMedia gives "Back Triple Camera" 3840x2880 at 30 fps; preview is
  720x540 and 360x270 at half size. Preview livePerf: renderer cpu, fps 12,
  drawMs 56.4, renderMs 84.5, frameGapMs 97.4, 356 frames in the last camera
  session and 1035 frames processed in total.
- FACT (code): in the preview loop countLiveFrame() runs only inside the
  createImageBitmap(Blob) success handler. The 12 fps and the frame counts
  therefore come from decoded JPEG frames drawn to the view. `variables.preview`
  is a fixed label and is not by itself evidence. The JPEG preview path
  completes on the real iPhone. The 8-px block ratio of the phone preview was
  not measured (the page has no on-device meter).
- OBSERVATION (saved capture, F30 ISO 100 look 100, live camera): 2048x1536,
  crop 640/480/2560/1920, renderer webgpu, qset 8/20, sumY/C 115/170, 4:2:2,
  DRI 4, 1,581,481 B, 4.02 bpp; process 138 ms, encode 314 ms, total 527 ms.
  This matches the E18 real iPhone capture class (qset 8, 1,636,218 B) and
  stays inside the 4.2 bpp budget.
- OBSERVATION (saved captures, LS2 Standard + JPEG Standard, two shots):
  2048x1536, crop 604/453/2633/1975 (24/35 crop), scale 0.778, renderer cpu,
  qset 19/20, sumY/C 716/1114, 4:2:2 horizontal, DRI 0, 527,006 B and
  536,327 B, 1.34 and 1.36 bpp; process 622-694 ms, encode 170-174 ms, total
  862-942 ms. File check: E1(240), E2(604), DB(132), C0(17), C4(418), DD(4);
  EXIF Make Panasonic, Model DMC-LS2, Software "LS2 prototype", ISO 80,
  ExifVersion 0220, DateTime 2026:12:27 17:59:46 local. Qset 19/20 (716/1114)
  is valid: the LS2 Normal loop tries set 19 first and uses set 20 only when
  set 19 exceeds the 2.0 bpp budget; the measured camera files use set 19 on
  chart scenes and set 20 on the detailed Far scene. E50 desktop picked set
  20 because its detailed feed was busier.
- OPEN LIMIT (not tested in this run): LS2 B&W Fine, Cyber-shot Vivid / B&W /
  ISO 3200, preview block ratio on the phone, Save/share sheet outcome and the
  file after iOS Save. navigator.canShare for files reports true, but no Save
  was exercised in this JSON.
- No code change.

## E52 — 2026-12-27 — private debug upload store (preview only)

Goal: let the phone save test photos and debug JSON to a small database so the
assistant can read the files directly instead of copied text.

- FACT (built): preview site `3f6a9c2e-7d41-4b8a-9e15-2c8b5d7f4a10` now has a
  D1 database binding `DB` (table `debug_shots`) and an R2 bucket binding
  `FILES` (prefix `shots/`), attached in the preview environment only.
  `site/worker.js` serves `/api/debug/{upload,list,meta,file,clear}`. Every
  call needs header `X-Debug-Key`; the worker stores only the SHA-256 of the
  key. Upload takes multipart `file` (JPEG, max 12 MB, FFD8 magic checked) and
  `meta` (JSON: lastCapture, variables, elements, env).
- FACT (page): Info sheet has a new block "Debug upload (test database)" at
  the top of the debug area: password field `dbgKey`, button
  `dbgUploadToggle`, status line `dbgUploadOut`. Upload is off by default.
  The key is checked with `GET ./api/debug/list` before the toggle turns on.
  The key is kept in sessionStorage only. When on, `debugUploadShot()` runs
  after each new capture (`finishCapture` -> `done()`) and sends the saved
  JPEG bytes plus the debug state. Service worker cache is now
  `f30-camera-v23`. No other capture or rendering path changed.
- OBSERVATION (local workerd, `npx wrangler dev --config site/wrangler.toml`):
  wrong key -> 403; list -> 200 count 0; upload -> 200 with id; list -> count
  1; file download equals the uploaded bytes (922 B test JPEG); meta returns
  the stored JSON; clear -> deletedFiles 1, deletedRows 1; list -> 0.
- OBSERVATION (desktop Chromium 1260, fake camera, local workerd): key check
  turns the toggle to "Disable upload"; one F30 capture uploaded 1,151,872 B
  (qset 1/20, 3.33 bpp) with full debug meta; page errors none.
- OBSERVATION (live preview after deploy `e52-debug-upload-preview-20261227-a`):
  bindings DB and FILES attached, site published; live page shows the new
  block; `sw.js` serves `f30-camera-v23`; bad key 403; upload, list, file
  (same bytes), meta and clear all work. Store cleared: 0 rows at the end.
- OPEN LIMIT: not yet run on the real iPhone. The debug key is shared in chat
  only, not in the repo. This is a preview-only test path; remove or clear it
  after device testing.
- Checks: `tools/camera_profiles_check.js` 41 passed, 0 failed; inline script
  and worker `node --check` pass.

## E53 — 2026-12-27 — debug store: no key, open read, 10 phone photos did not arrive

Goal: after the user reported 10 debug photos, read them from the preview
store; the user asked to remove the secret debug key.

- FACT (live store at 10:27 UTC, 2026-12-27): with the E52 debug key,
  `GET /api/debug/list` returned `count: 0`, `shots: []`. No photo from the
  phone's 10-photo session reached the preview store. The site inspect quota
  snapshot is from 08:55 UTC (before the E52 deploy), so its zero write
  counters do not describe the phone session; the list response is the
  evidence.
- HYPOTHESIS (not checked on the phone): the upload was off in that session,
  or the key check failed on the phone, or the installed page was still the
  older cached build without the upload block. The phone UI state was not
  seen.
- FACT (change, preview host only): `site/worker.js` no longer checks
  `X-Debug-Key`; `DEBUG_KEY_SHA256` and `debugKeyOk()` are removed. All
  `/api/debug/*` routes are open. `prototype/f30-camera.html` has no key
  field; the Info sheet button `dbgUploadToggle` turns upload on or off and
  checks `GET ./api/debug/list` before it turns on. The on-state is kept in
  sessionStorage key `f30dbgup` (the old `f30dbgkey` item is removed on
  load). Upload stays off by default. Service worker cache is now
  `f30-camera-v24`. No capture or rendering code changed.
- OBSERVATION (local workerd, no key header): list 200 count 0; upload 200
  with id; list 200 count 1; clear 200 (1 file, 1 row); page has 0 `dbgKey`
  matches.
- OBSERVATION (preview deploy `e53-open-debug-preview-20261227-a`): state
  succeeded. Live `GET /api/debug/list` without a key returns 200
  `count: 0`; live `sw.js` is `f30-camera-v24`; live page has 0 matches for
  `dbgKey` and `X-Debug-Key`, and shows the new "Press Enable upload to
  start" text.
- OPEN LIMIT: the real-iPhone upload run has not happened yet. The open
  debug API is reachable by anyone with the preview URL; it is a preview
  test path only and will be cleared after testing.
- Checks: `tools/camera_profiles_check.js` 41 passed, 0 failed; worker and
  inline page script `node --check` pass.

## E54 — 2026-12-27 — first real-iPhone photos in the debug store (12 shots)

Goal: read the test photos the user took on the iPhone 17 Pro Max with debug
upload on, and check EXIF, JPEG layout and debug state of modes not tested
in E51.

- FACT (live store 10:39 UTC, 2026-12-27): `GET /api/debug/list` (no key)
  returned `count: 12`; ids, names and byte counts match the 12 files
  downloaded from `/api/debug/file`; all 12 `meta` downloads are valid JSON.
  Shots (camera, mode, quality, ISO): F30 100, F30 3200; LS2 natural/fine 80,
  natural/fine 400, vivid/fine 400, warm/fine 400, cool/fine 400,
  cool/normal 400; Cyber standard 100, bw 100, vivid 100, vivid 3200.
  Run time 10:35:57–10:38:01 UTC; page `/f30-camera`, landscape 956×440,
  standalone, dpr 3, iOS 18.7 / Safari 27.2.
- FACT (files, read with Pillow and a marker scan): all 12 are baseline
  JPEG (SOF0), 2048×1536, 3 components, 4:2:2 (yuvj422p), end with EOI and
  have 0 bytes after EOI. Segments: F30 = E1(244) E0(16) E2(604) DB DD C0
  C4 SOS; LS2 = E1(240) E2(604) DB C0 C4 DD SOS; Cyber = E1(242) E2(604)
  DB C4 C0 SOS (no DRI). All three have the APP2 ICC profile segment.
- FACT (EXIF read with Pillow): all 12 carry Make, Model, Software,
  DateTime, ExifOffset, ExifVersion, DateTimeOriginal, DateTimeDigitized,
  ISOSpeedRatings and ColorSpace=1. Values: FUJIFILM / FinePix F30 / F30
  prototype / 0220; Panasonic / DMC-LS2 / LS2 prototype / 0220; SONY /
  DSC-W80 / Cyber-shot prototype / 0221. ISO tag equals the ISO setting on
  every file (100…3200). Dates are the phone local time (UTC+8, e.g. file
  10:35:57 UTC shows 2026:12:27 18:35:57).
- OBSERVATION (pixels, numpy): Cyber B&W is true grey (mean RGB
  123/123/123, mean chroma gap 0.00). LS2 modes separate as designed on the
  same scene: natural 80/400 mean RGB 119/117/109, cool 109/121/132, warm
  129/115/90, vivid 124/121/112 (cool adds blue, warm adds red and removes
  blue). Cyber vivid reads warmer and darker than cyber standard (mean RGB
  106/103/95 vs 121/119/120, mean Y 103 vs 120); the framing also moved
  closer, so this is not a like-for-like comparison.
- OBSERVATION (LS2 Fine vs Standard JPEG, same cool/400 scene): Fine
  1,589,454 B, 4.04 bpp, Q set 1/20 (sumY 261, sumC 392); Standard
  392,323 B, 1.00 bpp, Q set 20/20 (sumY 1896, sumC 2994). Centre-block
  high-pass std 3.59 (Fine) vs 1.18 (Standard). This matches the design
  note that Standard JPEG uses the two coarsest pairs.
- OBSERVATION (phone speed, from `lastCapture.timingMs` and `livePerf`):
  F30 capture used the WebGPU path (settings.renderer `webgpu`, process
  97 ms, encode 189 ms, total 350 ms) and live preview ran 13 fps. LS2 and
  Cyber-shot captures ran on the CPU core: LS2 total 1.7–2.4 s (process
  1.3–1.9 s), Cyber total 1.7–6.2 s (process 1.2–5.7 s, one outlier 5.7 s
  at vivid 100). Live preview fell to 7–11 fps (LS2) and 3–6 fps (Cyber).
  Only F30 has a GPU capture path (architecture.md); LS2 and Cyber-shot use
  the CPU core, and that is now measured on the phone.
- OBSERVATION (WebGPU on the phone): `variables.gpu` in both F30 records
  reports supported true, ready true, failed false, dct true, mode
  `webgpu`, adapter apple. So WebGPU is available and worked in the F30
  capture path on this iOS 18.7 / Safari 27.2 phone, which contradicts the
  caniuse note that iOS 18.x has WebGPU off by default. `variables.gpu` is
  null in the 10 LS2 and Cyber-shot records; the reason is not known
  (OPEN; likely the debug state reports it only for the active F30 path).
- OBSERVATION (phone layout in this session): elements.view rect 416×307 px
  (ratio 1.355) inside screen rect 435×326 px (ratio 1.334 = 4:3). The
  preview block stays 4:3 within 1.6 % (integer pixel rounding).
- OBSERVATION: no meta has an error or exception field set; F30 meta only
  has the gpu keys `failed: false` and `error: null`.
- OPEN LIMIT (not captured in this run): LS2 B&W and Sepia, LS2 Standard
  mode, Cyber-shot Sepia; Save/share sheet outcome and the file after iOS
  Save; noise comparison F30 100 vs 3200 on the same framing (the two F30
  shots have different framing, so their noise is not compared).
- No code change.

## 2026-12-27 E55: WebGPU capture path for LS2 and Cyber-shot

- Question: LS2 and Cyber-shot captures are slow on the phone (E54: 1.7-6.2 s)
  because only F30 has a GPU capture path. Can LS2 and Cyber-shot run their
  rendering process and the 8x8 FDCT on the phone GPU too?
- Change: new `prototype/compact-gpu.js` with two engines, `window.LS2GPU`
  and `window.CYBERGPU`, both built on one shared device/buffer/FDCT harness.
  - LS2: one WGSL compute pass (mirrors `ls2Process`): linearise, base and
    corner blur on linear RGB, Lab LCh colour bands, Natural/Vivid chroma,
    Natural lift, Kodak tone curve, Cool/Warm gains, sRGB encode, B&W/Sepia,
    ISO luma + chroma noise, Look strength blend.
  - Cyber-shot: two WGSL compute passes (mirror `cyberProcess` split at the
    unsharp mask): stage A = WB gains, blurs, Lab bands with muted-blue, skin
    and L* lift terms, Vivid chroma, tone curve, Vivid contrast/gain, encode,
    cool shadow tint, B&W/Sepia, float codes to a mid storage buffer;
    stage B = unsharp mask on luma, vignette, ISO noise, Look blend.
  - Generic FDCT WGSL shader (Y level shift -128, chroma average 2x1, 1x2 or
    2x2, HDCT from the core, edge clamp) shared by both engines; geometry
    follows the core layouts (LS2 4:2:2 horizontal landscape / vertical
    portrait; Cyber-shot 4:2:2 horizontal always).
  - Measured tables come from the cores themselves: `LS2.gpuTables` and
    `CYBER.gpuTables` (LIN, ENC, TONE, CF, HD, DL, HDCT). `encodeJPEG` in both
    cores now accepts precomputed coefficients through `opts.dct`, as F30 does.
  - Page: `<script src="./compact-gpu.js">` after the two core scripts; the
    registry attaches `gpu: window.LS2GPU` / `gpu: window.CYBERGPU`;
    `finishCapture` (unchanged) runs `gpu.init` -> `capture` -> core encoder
    with `dct`; automatic CPU fallback on any GPU failure. SW cache
    `f30-camera-v25` (shell adds `./compact-gpu.js`).
- **FACT** (Node checks, this computer): `camera_profiles_check.js` 46/46,
  `ls2_core_check.js` 39/39, `cybershot_core_check.js` 54/54,
  `ls2_jpeg_check.js sums` 20/20, `f30_jpeg_check.js sums` 20/20, `node --check`
  on all three scripts.
- **OBSERVATION** (Chromium 161, headless, Metal, `--enable-unsafe-webgpu`,
  synthetic gradient 192x144 and 144x192, noise off): both engines init on
  adapter apple (metal-3), `gpu.describe()` ready true, dct true, mode webgpu.
  GPU process output vs CPU core: mean abs code difference 0-0.0002, max 1-2
  codes (f32 vs f64 rounding; blurred edge pixels where the GPU uses a 2D
  kernel and the core a separable blur). GPU FDCT + core `encodeJPEG` picks
  the same quantisation set in every case; the JPEG bytes are identical to
  the CPU path in 5 of 13 noise-free LS2 cases and 0 of 4 Cyber-shot cases
  (1-11 bytes different otherwise, same table). With noise on, the GPU hash
  RNG gives different noise values as designed (same curves): LS2 ISO 400
  mean code difference 6.7, Cyber-shot ISO 800 1.8.
- **OBSERVATION** (same browser, 2048x1536 synthetic busy image, noise on):
  LS2 CPU process 2468 ms + encode 1397 ms; LS2 GPU process+FDCT 66 ms +
  encode 1320 ms. Cyber-shot CPU process 2761 ms + encode 1028 ms; GPU
  process+FDCT 70 ms + encode 998 ms. So the rendering pass is now off the
  CPU; the JS Huffman stage is the remaining cost on this computer.
- **OBSERVATION** (same browser, fake 1280x960 camera stream, full UI flow:
  camera sheet -> LS2 / Cyber-shot -> shutter): both captures record
  `settings.renderer: webgpu`, `variables.gpu` mode webgpu, dct true; LS2
  process 182 ms + encode 55 ms (878x658, qset 1/20, 422h, 182880 B), cyber
  process 189 ms + encode 44 ms (878x658, qset 1/13, 422, 122030 B). Saved
  file check segments and EXIF are correct (LS2: E1 240, E2 604, DB 132,
  C0 17, C4 418, DD 4; Panasonic DMC-LS2 LS2 prototype 0220. Cyber: E1 242,
  E2 604, DB 132, C4 418, C0 17; SONY DSC-W80 Cyber-shot prototype 0221).
- **OPEN LIMIT**: not tested on the real iPhone yet. E54 showed WebGPU works
  on the test phone for F30; LS2 and Cyber-shot GPU captures need one phone
  run. Preview stays on the CPU core + JPEG path for all cameras (E49), so
  live preview frame rate on the phone is unchanged by this work. The GPU
  noise values differ from `Math.random` (same distribution). `variables.gpu`
  was null in the E54 LS2/Cyber-shot records because those cameras had no
  engine; the registry now attaches one, to be confirmed on the phone.


## 2026-12-27 E56: Phase 2 fixes — tone gate, GAIN wording, hue-preserving clip, EXIF emulation label, golden images

- **FACT (code)**: the F30 tone curve now applies to all colours. Removed the
  saturation gate from the CPU `process()` and from the WGSL `shade()`
  function. The Info sheet no longer says saturated colours keep their input
  L*.
- **OBSERVATION** (F30, noise off, ISO 100, flat patches): dark skin
  [115,82,68] L* 38.0 -> 30.9 (out 100,64,49); red [175,54,60] 41.3 -> 35.6;
  foliage [87,108,67] 43.0 -> 37.6; blue sky [98,122,157] 50.6 -> 47.0;
  light skin 65.7 -> 65.8; neutral 5 stays 113,113,112; white [243,243,242]
  stays 245,245,244. Trade-off: the measured charts show F30 colour patches
  at or above the reference L*; the tables-pure curve darkens them. Accepted
  with the gate removal; record in `docs/rendering-pipeline.md`.
- **FACT**: F30 `GAIN = 255 / 221.6` stays (white step 221.6 -> 255). The
  Info sheet and pipeline doc now say "white step mapped to 255 (gain
  255 / 221.6)" instead of "uses that table directly". Tests pin the
  mapping: grey 123 -> 115.0 (measured table 100.0), grey 208 -> 213.0
  (measured 185.4), white 255 -> 255.
- **FACT**: highlight clipping is hue-preserving in the F30, LS2 and
  Cyber-shot CPU cores and WGSL shaders. If any channel is above linear 1.0,
  all three channels scale by 1/max before sRGB encode; channels are no
  longer clipped one by one.
- **OBSERVATION** (clip fix, noise off):
  - F30 [230,245,254] -> [231,246,255], hue shift vs input 0.00 deg (before
    -3.49 deg); [230,247,254] -> [231,248,255], 0.00 deg (before -3.95 deg).
  - LS2 Cool white 250 -> [195,219,255], hue gap 0.45 deg to Cool 150
    (before 42 deg); Warm white 250 -> [255,233,197], gap 0.52 deg to Warm
    150 (before 13.9 deg).
  - Cyber-shot Standard [240,245,255] -> [237.9,242.7,250.2], hue shift
    5.18 deg (before 22.85 deg); white [255,255,255] now lands at
    [254,254,255] at the centre, keeping the small blue WB gain (1.009)
    instead of a flat 255. The check was updated for this intended result.
  - **OBSERVATION** (desktop Chromium, WebGPU adapter apple metal-3, noise
    off): GPU capture vs CPU process, 512x384 busy image: F30 max diff 1
    (9 values), LS2 max 2 (16 values), Cyber-shot max 21 (5 pixels, the old
    corner-region outliers). Flat clipping patches match exactly for all
    three cores (F30 bright, F30 white, LS2 Cool/Warm white, Cyber
    bright/white). No page errors.
- **FACT**: EXIF Software now labels an emulation in all three cores and
  profiles: "KC7 emulation - F30 prototype", "KC7 emulation - LS2
  prototype", "KC7 emulation - Cyber-shot prototype". Make and Model are
  unchanged. Pillow reads the new Software tag from all three encoded
  files. Info sheet, pipeline doc, research notes and Python verifiers are
  updated; older log entries keep the old strings as historical records.
- **FACT**: golden-image tests added: `tools/golden_image_check.js` and
  `tools/golden_images.json` (17 KB). Four fixed images (grey ramp 256x8,
  colour chart 144x96, skin 96x64, foliage 96x64) for F30, LS2 and
  Cyber-shot, noise off, exact raw RGB compare. `--update` rebuilds the
  golden file for approved changes. 12/12 pass.
- **OBSERVATION** (checks on this computer): `f30_core_check.js all` 15/15,
  `f30_jpeg_check.js sums` 20/20, `ls2_core_check.js` 42/42,
  `cybershot_core_check.js` 57/57, `camera_profiles_check.js` 49/49,
  `golden_image_check.js` 12/12.
- **UNRESOLVED LIMITATION**: not tested on a real iPhone (no phone
  connected). Cyber-shot Vivid curve not changed: waiting for approval.
  Preview pipeline (known issue 5 / Phase 3) is not changed: preview still
  runs the CPU core plus JPEG encode and decode on the main thread.


## 2026-12-27 E57: Cyber-shot Vivid tone curve — soft toe, no zero crush

- **FACT (old behaviour)**: Vivid applied a per-channel linear contrast line
  in linear light: `((x - 0.68) * 1.09 + 0.68) * 0.91 = 0.9919 x - 0.05569`.
  It crossed zero at linear 0.05615 (about code 67), so every lower channel
  became 0. Neutral code 34 went to 0; dark red [54,30,30] went to [0,0,0].
- **FACT (new curve, E57)**: Vivid applies a monotone cubic (PCHIP) tone
  curve per linear RGB channel. Anchors: (0,0), L* 14 -> 6, 34 -> 24,
  52 -> 48, 95 -> 93, and 1 -> 0.9362 (top kept from the old fit). The
  first segment is a smooth soft toe; the curve is monotone (minimum slope
  0.37) and has no zero crossing. The CPU core (`cyberVividTone`) and the
  WGSL shader (`vividTone`) use the same constants; the `contrast/gain/pivot`
  uniforms were removed from `ParamsA`. Vivid chroma x1.31 is unchanged and
  applies before the curve.
- **OBSERVATION** (noise off, ISO 100): Vivid neutral G output, old -> new
  (standard in brackets): code 12: 0 -> 3 (8); code 22: 0 -> 6 (16); code 34:
  0 -> 11 (23); code 48: 0 -> 19 (35); code 64: 0 -> 31 (51). Monotone for
  codes 0-255.
- **OBSERVATION** (Vivid neutral anchors, model standard L* -> Vivid L*;
  measured target): code 48 (13.8) -> 5.9 (target 6; old 0); code 86 (33.6)
  -> 23.5 (target 24; old 16.2); code 122 (52.9) -> 49.0 (target 48; old
  46.0); code 242 (96.2) -> 94.1 (target 93; old 93.6 — the standard model
  itself sits about 1 L* above the reference at white).
- **OBSERVATION** (Vivid dark colours, standard -> Vivid; old Vivid):
  [54,30,30] [42,19,17] -> [28,6,6] (old [0,0,0]); [30,30,90] [29,33,90] ->
  [3,16,92] (old [0,0,84]); [120,100,80] [120,100,77] -> [114,81,47] (old
  [107,74,12]); dark skin [115,82,68] [123,78,61] -> [122,51,33] (old
  [115,30,0]).
- **OBSERVATION** (desktop Chromium, WebGPU adapter apple metal-3, noise
  off): GPU capture vs CPU process, Vivid: 11 flat patches (neutral codes
  12, 22, 34, 48, 86, 122, 242; dark red; dark blue; skin; warm) all match
  exactly (max diff 0). 512x384 busy image: max diff 1 (28 pixels differ by
  1, no pixel differs by 2 or more). No page errors.
- **OBSERVATION** (checks on this computer): `cybershot_core_check.js`
  64/64 (new Vivid anchor, curve, deep-shadow and monotone checks; mean
  chroma ratio 1.28, measured 1.31), `camera_profiles_check.js` 50/50 (new
  static check: the same curve constants in CPU and WGSL, no old contrast
  fields).
- **UNRESOLVED LIMITATION**: very saturated dark red [90,30,30] still gives
  [60,0,1] (old [48,0,0]): the existing Vivid x1.31 chroma gamut fit sets G
  to 0.00002 before the tone curve, so G stays at code 0. This comes from
  the chroma stage, not the tone curve; not changed without approval.
  Not tested on a real iPhone (no phone connected).

## 2026-12-27 E58: Phase 3 — WebGPU live preview, optional JPEG artifact shader, worker Huffman encode, CPU/GPU tolerance test

- **FACT (preview path)**: all three engines share `KC7GPUPreview.createPreview`
  in `prototype/compact-gpu.js`. Each GPU preview frame: video crop via
  `copyExternalImageToTexture` -> box-average resample compute pass to the
  preview size -> camera process shader (`mainPreview` / `mainPreviewB`, same
  measured tables as capture) -> optional JPEG artifact shader -> WebGPU
  canvas `#gpuView` (`rgba8unorm`). No 2D canvas and no `getImageData` on GPU
  frames. CPU fallback (no `navigator.gpu` or device not ready): E49 CPU core
  + camera JPEG on the 2D `#view` canvas.
- **FACT (artifact shader)**: optional toggle in Info sheet "Live preview"
  (`#pvFxToggle`, default on, `localStorage 'f30pvfx'`, `?jpegfx=0/1`). One
  128-thread workgroup = one 16x8 4:2:2 MCU (two 8x8 luma blocks + Cb + Cr):
  8x8 FDCT with the core `HDCT`, quantise with the camera's coarsest measured
  Q set (`previewQTable`, zigzag -> natural), IDCT, back to RGB. Preview
  approximation: all orientations 4:2:2 horizontal, preview-size block scale.
  Saved files do not use it.
- **FACT (worker)**: `prototype/encode-worker.js` (classic worker, added to
  the service-worker shell, cache `f30-camera-v26`) runs the core `encodeJPEG`
  from transferred DCT arrays. LS2/Cyber cores load with `importScripts`; the
  F30 core source is sent once by the page (`f30CoreSource`) and compiled in
  the worker. `runDct` copies the mapped staging range to a plain
  `Float32Array` so the buffers transfer. Cores' `encodeJPEG` accepts
  `{width, height}` with `opts.dct`. No Worker, worker error or timeout ->
  main-thread `encodeJPEG` (`encodePath: 'main'`; DCT arrays are detached, so
  the core pixel FDCT runs). Debug: `lastCapture.settings.encodePath`;
  `livePerf.preview` / `variables.preview` (`webgpu+jpegfx`, `webgpu`,
  `cpu+jpeg`); `variables.previewArtifacts`; `variables.worker {supported,
  ready, failed, lastPath, lastMs, error}`.
- **FACT (bug fixed during E58)**: the shared `#gpuView` canvas context can be
  configured for only one GPU device at a time, and each camera engine has its
  own device. Returning the preview to a camera that had already been warmed
  (F30 after LS2/Cyber) left the canvas configured for the previous camera's
  device: `gpuView.toDataURL` gave a 13 KB blank PNG while `livePerf` still
  reported `webgpu+jpegfx` at 20 fps. `warmGpu(cam)` now calls
  `attachPreviewCanvas(gpuView)` on every camera start/switch (engine init is
  cached). After the fix, F30 after the switch round-trip has normal content
  (mean RGB 171.9/139.0/110.5, std 59.4).
- **OBSERVATION (`tools/gpu_parity_check.js`, Chromium 161 headless, adapter
  apple metal-3, noise off, 15 cases: F30/LS2/Cyber landscape, portrait, modes,
  ISO, strength + 720x540 preview size)**: decoded CPU vs GPU mean abs diff
  0-0.000109 (limit 0.001), max diff 0-2 codes (limit 1-2), same quantisation
  set in all 15 cases, JPEG bytes 0-183 apart, SOI/EOI present. 15 passed,
  0 failed, no page errors.
- **OBSERVATION (`tools/preview_worker_check.js`, Chromium 161 headless, fake
  1280x960 30 fps stream, viewport 844x390)**: 24/24 checks. WebGPU preview:
  F30 24 fps (`renderMs` 0.7), LS2 23 fps, Cyber-shot 25 fps; 0 `getImageData`
  calls on `#view`/`#gpuView` during 0.8-1.0 s GPU preview windows. Captures:
  `encodePath worker` for all three, EXIF Make FUJIFILM/Panasonic/SONY,
  worker encode about 103 ms (F30 process+encode 104 ms, total 127-132 ms).
  Artifact on/off (F30, static stream): mean abs diff 1.53 vs on/on noise-only
  0.93; 8-px block step ratio horizontal 1.414/1.414 on vs 1.297 off; vertical
  1.108/1.094 on vs 0.783 off. Fallbacks: `Worker = undefined` ->
  `encodePath main`, valid JPEG; `encode-worker.js` aborted -> worker
  `failed true`, `encodePath main`, valid JPEG (138784 B, qset 5); `navigator.
  gpu` undefined -> `renderer cpu`, `preview cpu+jpeg`, 6 fps, capture still
  `encodePath worker`, valid JPEG. No page errors in any flow.
- **OBSERVATION (desktop preview before/after)**: E49 CPU + JPEG preview was
  4-7 fps in Chromium 1260 (viewport 900x1100); E58 GPU preview is 20-25 fps
  in Chromium 161 (viewport 844x390) on the same kind of fake stream. Chromium
  version and viewport differ, so this is a rough comparison, not a
  controlled benchmark. Phone not measured.
- **FACT (checks on this computer)**: `camera_profiles_check.js` 58/58 (8 new
  static checks: worker cached, `hasDct` relaxation in all cores, GPU preview
  wiring, no `getImageData` in the F30 preview function or GPU loop block,
  artifact shader/toggle, worker + fallback, debug fields, canvas re-attach on
  switch); `f30_core_check.js all` 15/15; `ls2_core_check.js` 42/42;
  `cybershot_core_check.js` 64/64; `f30_jpeg_check.js sums` 20/20;
  `ls2_jpeg_check.js sums` 20/20; `golden_image_check.js` 12/12;
  `f30_jpeg_verify.py basic` PASS; `ls2_jpeg_verify.py basic` PASS;
  `check_cyber_exif.py` PASS; `node --check` on all JS and the extracted page
  script OK.
- **UNRESOLVED LIMITATION**: never run on a real iPhone (no phone connected).
  WebGPU preview frame rate, artifact-toggle look, worker encode time and
  worker behaviour on iOS Safari 27.2 are unverified. GPU preview is proven
  only in headless desktop Chromium. Canvas format stays `rgba8unorm`
  (Chromium warns about the extra copy). No preview deploy was done for E58:
  the preview host still serves E55 with cache `f30-camera-v25`.
