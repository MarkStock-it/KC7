# Cyber-shot experiment log

## 2026-12-27: E47 Cyber-shot core (prototype/cybershot-core.js v1.0)

- Added a third camera profile: Sony Cyber-shot DSC-W80 (CCD compact class).
- Core pipeline (all HYPOTHESIS, from published reviews, see
  research/cybershot-image-science.md): WB bias -> saturation matrix with
  red push, warm skin, cyan toward blue -> exposure lift 1.06 + contrast
  1.16 S-curve with hard clip -> DRO-like shadow lift -> B&W/Sepia ->
  NR blur + corner blur -> unsharp mask -> purple fringe -> vignette ->
  ISO noise on output codes -> strength blend.
- Modes: Standard, Vivid, Natural, Portrait, Landscape, Sunset, B&W, Sepia.
  ISO 100-3200. Framing 24/35 like LS2.
- JPEG encoder: baseline, 4:2:0, standard Annex K tables scaled by quality
  (0.80 default), standard Huffman, EXIF SONY / DSC-W80 / "Cyber-shot
  prototype", sRGB ICC. Pillow decodes it: 320x240, layer subsampling
  1/2/2/0, ICC present, EXIF Make SONY Model DSC-W80.
- Checks: `cybershot_core_check.js` 37/37, `camera_profiles_check.js`
  40/40 (now three cores), LS2 39/39, F30 core and JPEG sums pass, inline
  page script `node --check` pass.
- Chromium (fake 1280x960 camera, local page, service worker blocked):
  camera list ['f30','ls2','cyber']; camera sheet picks cyber, badge CYB,
  8 mode chips; live preview mean RGB standard [140,131,120], sunset
  [151,129,100] (warm); capture opens the roll with a CYB photo; Info sheet
  shows the Cyber-shot block. Live preview about 10 fps CPU in headless
  Chromium (small test scene).
- OPEN LIMIT: no original Cyber-shot files measured; model is a hypothesis.
  No real iPhone test.

## 2026-12-27: E48 Sony Cyber-shot refit to measured files (core v2.0)

- Sources. First tried Imaging Resource full-res files, but every IR chart
  file is re-saved by IR (progressive SOF2, no camera EXIF, DQT all 5), so
  they cannot check EXIF or JPEG tables. Found 77 original camera files in
  the DPReview sample galleries (37 DSC-W80, 40 DSC-H3) and downloaded them
  to reference/cyber/raw (local only). All 77 pass `check_cyber_exif.py`:
  Make SONY, Model DSC-W80/DSC-H3, ExifVersion 0221, native size, baseline
  SOF0, 4:2:2 horizontal, no APP0, no DRI, one DHT segment (standard
  Huffman). 98 IR files stay in reference/cyber/charts for pixel
  measurements only.
- Measurements (`tools/cyber_measure.py` -> experiments/cyber_measure.txt):
  - JPEG tables: 13 measured (Y, C) quantisation pairs, Y sums 221..1251,
    C sums 333..1888; bpp 1.64-3.36 (mean 2.38).
  - Tone: Kodak 20-step strip W80+H3, white-anchored; mean table 255..22.7,
    S-curve steep, shadow linear slope 0.668.
  - Colour: 18 ColorChecker patches, mean chroma and hue deltas per patch;
    neutrals cool, B/G 1.009 (white) to 1.105 (neutral 3.5).
  - Modes: mini ColorChecker in SLCOL: Vivid x1.31 chroma + linear contrast
    1.09/gain 0.91; B&W = Rec.601 luma (miss 0.3 code); Sepia offsets
    +21.3/-7.5/-21.6.
  - Noise: SLI flat 64x64 blocks: dark/mid/bright sigma per ISO; shadows
    x9 from ISO 100 to 3200, mid/bright flatten.
  - Sharpening: black bar edge rise 2.39 / 1.89 px, overshoot +4.3 / +2.8 %,
    ring 4-9 %. Vignette white paper 4-7 % (W80), flat (H3).
- Core refit (v2.0): measured tone table, Lab bands + L* lift, shadow tint,
  four modes, noise weights, USM, vignette, 13-pair JPEG library with 4:2:2,
  baseline layout matching the originals, EXIF 0221. Sample luma-matrix
  approach replaced by measured Lab bands. Checks rewritten to measured
  targets: `cybershot_core_check.js` 54/54. `camera_profiles_check.js`
  40/40 updated for 4 modes and v2.0.
- Failed / rejected approaches: see experiments/failed-approaches.md (E48).
- Core check numbers: tone max miss 1.65 codes; colour mean chroma miss
  4.6 %, hue 0.4 deg; WB B/G within 0.003; noise ISO 800 dark 1.86 (meas
  1.86), ISO 3200 dark 4.60 (4.64); edge rise 1.85 px, overshoot 4.5 %;
  JPEG qset/sums/layout pass.
- JPEG table-choice fit on a 26-file sample: budget 2.50 bpp gives the
  camera's exact table in 10/26 files, within one set in 15/26.
- OPEN LIMIT: chart pixels are IR re-saved; table-choice rule approximate;
  blue/purple/purplish blue chroma miss 3-9 %; blur growth above ISO 100
  and fringing not measured; no paired iPhone/Cyber-shot scene; no real
  iPhone test.
- Pillow decode of core output: JPEG RGB 320x240, baseline (progressive
  False), subsampling layers (1,2,1,0),(2,1,1,1),(3,1,1,1) = 4:2:2, ICC 588
  bytes, EXIF Make SONY, Model DSC-W80, Software "Cyber-shot prototype",
  ExifVersion 0221, ISO 100/400. The 320x240 test picked table pair 0 (Y
  sum 221); a larger frame is covered by the core check qset tests.
- OBSERVATION (Chromium, fake camera, local server): camera cards
  f30 / ls2 / cyber; cyber mode chips standard, vivid, bw, sepia (no other
  modes); preview mean standard [124,102,102] -> vivid [104,74,79]; capture
  saved cyber_proto_vivid_iso100_look100_20261227_085518.jpg, file check
  segments E1(242) E2(604) DB(132) C4(418) C0(17), EXIF SONY / DSC-W80 /
  Cyber-shot prototype / 0221 / ISO 100; info sheet opens with the cyber
  block only (5749 chars, incl. OPEN LIMIT).
- Preview deploy (requestId e48-cyber-refit-20261227-a1): succeeded; hosted
  sw.js shows f30-camera-v21 and lists cybershot-core.js, hosted core shows
  CYBER_VERSION 'cybershot-core-2.0', page f30-camera?rev=e48 returns 200
  with the new info text.
- Checks re-run after docs: f30_core_check all exit 0, ls2_core_check all
  39/39, ls2_jpeg_check sums 20/20, inline script node --check exit 0.

## 2026-12-27: E49 Cyber-shot base JPEG quality and compressed live preview

- Base-quality section added to tools/cyber_measure.py (section 8) and
  experiments/cyber_measure.txt: 8-px block ratio median 1.094 (p10 1.055,
  p90 1.151), block excess 0.359 codes, detail 7.27 codes; W80 1.082, H3 1.098.
  F30 1.015 and LS2 1.053 with the same metric: the Cyber-shot originals are
  clearly blockier.
- Re-encode sample (17 originals, decoded then encoded by cybershot-core):
  2.32-2.69 bpp, block ratio 0.98-1.18.
- Preview loop now runs encodeJPEG + decode on each preview frame (all cameras);
  Chromium preview 4 fps for cyber; capture unchanged (qset 12, 2.34 bpp,
  block ratio 1.090). See experiments/experiment-log.md E49.
- Hosted preview check (Chromium, fake camera): sw f30-camera-v22, page
  ?rev=e49 200 with the preview JPEG code; F30 preview reported jpeg/cpu 4 fps.

## 2026-12-27: E50 Cyber-shot settings under the compressed preview
- Verified the preview JPEG path carries the selected Cyber-shot picture
  mode. Chromium 1260 fake camera, 720x540 preview: Standard 1.116, Vivid
  1.124, B&W 1.094, Sepia 1.096 block ratio; ISO 3200 Standard 1.154. Saved
  captures: Cyber 13 tables, qset 5-11, 2.41-2.48 bpp, 4:2:2, all file checks
  ok. Details: experiments/experiment-log.md E50. No code change;
  camera_profiles_check.js now asserts the preview loop passes processOpts
  and encodeOpts.
