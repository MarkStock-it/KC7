# Panasonic Lumix DMC-LS2 image science

What the Panasonic Lumix DMC-LS2 (2006) does to make a photograph: sensor,
Venus Engine Plus, lens, tone, colour, picture modes, noise, detail, JPEG.

Labels: **FACT** (checked in a source or measured file), **OBSERVATION**
(measured on our reference files), **ASSUMPTION**, **HYPOTHESIS**,
**OPEN LIMIT**. Measurements were made on the 79 verified files in
`reference/lumix/raw/` (see `research/lumix-ls2-reference-dataset.md`).
Code: `prototype/ls2-core.js`. Checks: `tools/ls2_core_check.js`,
`tools/ls2_jpeg_verify.py`, outputs in `experiments/ls2_*.txt`.

---

## 2026-12-26: camera research and first measurements

### Camera and sources

- **FACT** (Panasonic specs, Imaging Resource review specification page,
  Photography Blog review): Panasonic Lumix DMC-LS2, announced 2006, 5.0 MP
  effective 1/2.5" CCD (5.36 MP total), Venus Engine Plus, 3x LUMIX DC Vario
  zoom 5.8-17.4 mm (35-105 mm equivalent), aperture F2.8-F5.6 at wide and
  F5.0-F10 at tele, MEGA O.I.S., ISO Auto / 80 / 100 / 200 / 400, shutter
  1/8-1/2000 s (plus starry sky), JPEG (Exif 2.2) only, 2560x1920 maximum,
  internal memory / SD, 2x AA batteries.
- **FACT** (review specifications): Picture Adjustment = Natural, Standard,
  Vivid; Colour Effect = Cool, Warm, Black and White, Sepia; White Balance =
  Auto, Daylight, Cloudy, Halogen, White set.
- **FACT** (review specifications): no RAW mode, no manual exposure.
- **OBSERVATION** (79 originals): Make `Panasonic`, Model `DMC-LS2`,
  Software `Ver.1.0`, ExifVersion 0220, 68 landscape 2560x1920 (one 3 MP
  2048x1536), 11 portrait 1920x2560. Check output:
  `experiments/ls2_exif_check.txt`, catalog `reference/lumix/CATALOG.md`.
- **FACT** (Photography Blog review text; not our measurement): default
  sharpening described as quite soft; noise low at ISO 80-100 and clearly
  higher at ISO 400. Our measurements below agree with both (E7, E8).
- **ASSUMPTION**: Panasonic does not publish the Venus Engine Plus tone
  curve, colour matrix, sharpening, noise-reduction or JPEG quantisation
  tables. All numbers below are fitted to original output files.

### JPEG container (measured on all 79 files)

- **OBSERVATION** (structure audit, E9): baseline DCT, no APP0 JFIF segment.
  APP1 Exif 2.2 sits directly after SOI; its length is 14-28 kB because it
  carries a Panasonic MakerNote and an embedded thumbnail (two `FF D8`
  inside APP1). No ICC profile.
- **OBSERVATION**: landscape: APP1, DQT (one segment, length 132, tables
  0 and 1), SOF0 (length 17, Y sampling 2x1 = 4:2:2 horizontal, both chroma
  components use quant table 1), DHT (one segment, payload 416, ids
  0x00/0x10/0x01/0x11), DRI segment with value 0, SOS (length 12,
  selectors 00/11/11). No restart markers appear (DRI is 0).
- **OBSERVATION**: portrait: APP1, DQT (two segments, length 67 each, table
  0 then table 1), SOF0 (Y sampling 1x2 = 4:2:2 vertical), four single-table
  DHT segments (payloads 29/179/29/179), NO DRI segment, SOS as landscape.
- **OBSERVATION**: no restart markers in any of the 79 files.
- **OBSERVATION**: 20 distinct (luma, chroma) quantisation table pairs
  appear across the 79 files (zigzag order), from sums 261/392 (finest) to
  1896/2994 (coarsest). The measured library is embedded in `LS2_Q` in
  `prototype/ls2-core.js`; sums in `experiments/ls2_jpeg_refs.txt`.
- **OBSERVATION**: Fine files choose from sets 1-18; file sizes 2.0-2.6 MB
  (2.6-4.2 bits per pixel). The three camera Normal files
  (`LS2hMULTI2560N`, `LS2RES2560N`, `LS2FAR2560N`) use set 19 (716/1114)
  for the chart scenes and set 20 (1896/2994) for the detailed Far scene.
  This matches a rule "Normal = coarsest sets; Fine = finest measured set
  that fits about 4.1 bpp". The exact Fine choice varies between sets at
  similar bpp (OPEN LIMIT).
- **HYPOTHESIS**: the fixed DRI-0 segment in landscape and the separate DQT
  segments in portrait are firmware constants of the Venus JPEG writer.

### Tone response (measured, E2)

- **OBSERVATION** (Kodak Gray Scale on `LS2hMULTI2560F.JPG`, white step is
  the 20-step strip start, strip values measured in the saved file): output
  code for reflectance r (white 1.0 -> 1.26 %):
  `[224.5, 207.8, 190.4, 170.9, 156.1, 136.8, 123.5, 109.5, 94.9, 83.5,
  70.3, 58.6, 49.8, 43.0, 37.3, 31.6, 27.9, 24.1, 20.5, 19.9]`.
- **OBSERVATION**: white step 224.5 (not 255); the prototype maps white to
  255 (exposure anchor, same convention as the F30 profile). The LS2 curve
  is steeper in the upper midtones and darker in deep shadows than the F30
  (LS2 code at reflectance 0.1 is 70.3; reference F30 table gives 101).
- **OBSERVATION**: below step 19 the LS2 strip values continue with a
  linear-light slope around 1.03; the prototype continues the power law to
  zero light (black -> 0).
- **OBSERVATION**: several LS2 daylight files include clipped areas; for
  example 6.4 % of pixels are >= 251 in `LS2DB_COOL.JPG` (white metal).
  The prototype clips above the white step, as the F30 profile does.
- **OBSERVATION** (LS2 vs the F30): the F30 has a strong blue shadow lift
  (B/G 1.14-1.21 in dark neutrals). The LS2 has no such cast: daylight PB
  neutrals sit at R/G 0.975-1.012 and B/G 0.991-1.025, the chart greys are
  near neutral. So the LS2 core has **no shadow-tint stage**.

### Colour (measured on two charts, E3)

- **OBSERVATION**: two LS2 ColorChecker charts were measured: DaveBox
  (`LS2DB_STD.JPG`, patch grid 4x6 at x=[414,573,731,889], y=[205,370,530,
  692,855,1015]) and the multi target (`LS2hMULTI2560F.JPG`, grid at
  x=[576,728,880,1032], y=[316,468,626,780,938,1092]). Deltas are Lab LCh
  against published ColorChecker sRGB values.
- **OBSERVATION** (deviations agreeing in sign on both charts; chroma in
  codes, hue in degrees): red +11.7/+4; moderate red +6.5/-8; orange
  +8/+3; orange yellow +3.5/+4; yellow hue +2.7; yellow green +4/-5.4;
  green hue -3.7; foliage +9/-10; cyan +5/+18; bluish green -3/+15; blue
  +13/-2; blue flower +7/+3; purple +11/-3; magenta +11.5/-7.5. Blue sky
  (+8 chroma), purplish blue (+13 chroma), yellow chroma and light skin
  were not targeted (the two charts disagree or the light differs). Dark
  skin L* is 3.5-3.9 below the reference on both charts; the tone curve
  alone reproduces -3.7.
- **OBSERVATION**: neutrals do not move in chroma or hue under daylight.
  The multi target has a slight lavender cast (cool light); it is treated
  as that shot's lighting/auto white balance, not baked into the profile.
  The camera's white-balance presets (Daylight, Cloudy, Halogen, White set)
  are not modelled; the input's white balance passes through.
- **OPEN LIMIT**: the blue and purple bands ask for more chroma than sRGB
  can hold at the input lightness; gamut clamping keeps the core check at
  a mean miss of about 2.7 chroma codes and 0.8 hue degrees (the blue
  patches gain about +2 instead of +13). The camera writes YCbCr values
  that can carry more saturated blue than sRGB; the prototype output is
  sRGB.

### Picture modes (measured on the same scene and exposure, ISO 80, E4)

- **OBSERVATION**: compare `LS2DB_NAT`, `LS2DB_STD`, `LS2DB_VIV`,
  `LS2DB_COOL`, `LS2DB_WARM`, `LS2DB_BNW`, `LS2DB_SEP`:
  - Natural vs Standard: chroma x 0.884 (sd 0.03) and L* -1.3. Fitted as
    chroma multiplier 0.88 and linear light gain 0.953 before the tone
    curve (core check: chroma ratio 0.87, L* -1.3).
  - Vivid vs Standard: chroma x 1.173 (sd 0.06). Core check mean ratio
    1.122 on the test patches (gamut-limited patches pull it down).
  - Cool vs Standard: linear-light channel gains R 0.730, G 0.951,
    B 1.340 (fit rms 0.031 over the 24 patches).
  - Warm vs Standard: R 1.161, G 0.946, B 0.645 (fit rms 0.022).
  - Black and White = Rec.601 luma of the Standard image (values match
    within 1-2 code).
  - Sepia = that luma mapped to the measured sepia gradient
    R = Y + 26.5, G = Y - 9.5, B = Y - 30.5 (clipped); core check within
    1.5 code.
- **FACT** (specs): Picture Adjustment (Natural/Standard/Vivid) and Colour
  Effect (Cool/Warm/B&W/Sepia) are two separate camera menus. The
  prototype exposes the seven measured renderings as one mode list because
  only the single-setting renderings were measured. Mixed combinations
  (Vivid + Warm) are not exposed (OPEN LIMIT).

### Lens and optics (from specs and reviews; partly measured, E8)

- **FACT** (specs): 5.8-17.4 mm, F2.8-F5.6 wide, F5.0-F10 tele, 35-105 mm
  equivalent, 3x zoom, MEGA O.I.S.
- **OBSERVATION (review text, not re-measured)**: the Imaging Resource
  review reports barrel distortion about 0.5 % at wide and pincushion
  about 0.04 % at tele, with soft wide-angle corners and some coma.
  **ASSUMPTION**: these numbers come from the review text only. No
  distortion, coma or chromatic-aberration stage is implemented (OPEN
  LIMIT: too small to add without our own measurement; a wrong distortion
  model would hurt).
- **OBSERVATION** (own measurement, E8): on `LS2RES2560F.JPG` the 10-90 %
  edge rise is 2.44 px on average (Fine), 2.55 px (Normal); no sharpening
  overshoot or undershoot (0.01-0.02 amplitude). Radial softness: centre
  1.76 px, left edge 2.42 px, right edge 2.79 px. Wide 2.38 px, tele
  2.74 px on the same chart geometry.
- **ASSUMPTION**: focus distance, O.I.S. blur and aperture-dependent
  diffraction are not modelled.

### ISO noise and detail (measured, E7, E8)

- **OBSERVATION** (saved-file noise on 24 patches of `LS2DBI080..400`,
  sigma in code; luma / chroma): ISO 80 overall 1.96 / 3.09; ISO 100
  2.21 / 3.40; ISO 200 2.07 / 5.08; ISO 400 3.32 / 7.46. By output luma
  code, ISO 400: code 31: 7.03 / 7.3; 74: 5.8 / 9.3; 111: 4.0 / 8.7;
  158: 2.2 / 7.1; 204: 1.56 / 4.5; 244: 0.74 / 1.4. ISO 80: luma about
  2.1 / 1.9 / 2.2 / 1.86 / 1.85 / 0.87, chroma about 3.3 / 3.9 / 3.3 /
  2.8 / 2.5 / 1.5.
- **OBSERVATION**: PB daylight flat windows at ISO 80 give luma sigma
  1.1-1.2 and chroma 2.1-2.5. SLI still-life coloured patches: ISO 100
  2.4 / 3.4, ISO 200 2.3 / 5.4, ISO 400 3.2 / 7.5.
- **OBSERVATION**: LS2 chroma noise is much stronger than the F30 at the
  same ISO (about 2.3-3.3 at ISO 80, 7-8 at ISO 400). Luma noise is low
  in bright tones and visible in shadows at ISO 400.
- **OBSERVATION** (detail vs ISO, edge rise): DaveBox 80/100 about
  2.0-2.6 px -> 200 about 1.9-3.3 -> 400 about 3.2-3.4; Far chart 100
  about 1.9-2.0 -> 200 about 2.7-3.0 -> 400 about 3.5-5.0; SLI 100 about
  2.5-3.3 -> 200 about 3.1-3.6 -> 400 about 3.6-3.8. Gradient RMS falls
  about 15-20 % at ISO 400.
- **OBSERVATION** (Fine vs Normal): edge rise 2.44 vs 2.55 px (small
  difference); the bigger difference is JPEG quantisation (below).
- **HYPOTHESIS**: the ISO detail loss is a mix of noise, noise reduction
  and coarser quantisation; one isotropic gaussian softness increasing
  with ISO approximates it (core parameters below). The exact noise
  reduction algorithm is not known (OPEN LIMIT).

---

## Prototype LS2 core (v1.0, `prototype/ls2-core.js`)

`LS2.process(img, opts)` in order:
1. Linearise sRGB input.
2. Softness: gaussian blur on linear RGB, sigma = `ISO.blur x max(w,h)/2560`
   (ISO 80/100: 1.05, ISO 200: 1.40, ISO 400: 1.75 px at 2560 reference;
   at the 2048 capture cap these are 0.84 / 1.12 / 1.40 px). A second,
   wider blur (sigma = sqrt(blur^2 + 0.70^2)) is blended in radially:
   weight 0 up to 35 % of the half frame, 1 at the frame edge and corners.
   No sharpening stage.
3. Colour bands in Lab LCh with smooth hue gaussians (red 26.6, moderate
   red 19.5, orange 63.4, orange-yellow 79, yellow 92.7, yellow green
   116.3, green 141.2, foliage 127.8, cyan 229.8, bluish green 177.1,
   blue 283, purple 316, magenta 342.4), gamut-limited to sRGB. Natural /
   Vivid scale chroma here. Neutrals skip the stage (no cast added).
4. Natural light lift 0.953 (linear light).
5. LS2 tone curve from the measured Kodak table (white anchored to 255,
   hard clip, shadow power law 1.03 to zero).
6. Cool / Warm linear-light channel gains (after tone, before 8-bit).
7. 8-bit sRGB encoding.
8. B&W / Sepia: Rec.601 luma, sepia offsets +26.5 / -9.5 / -30.5.
9. ISO noise: luma sigma `0.90 + ISO.y x wY(code)` with
   ISO.y = 1.25 (80), 1.55 (100), 1.85 (200), 5.80 (400) and wY falling
   from 1 in shadows to 0.03 in highlights; chroma sigma
   `ISO.c x wC(code) x 0.75` with ISO.c = 2.6, 3.0, 4.6, 7.2 and wC ~1 to
   code 140 falling to 0.2 at 244. Chroma noise is drawn as soft 4 px
   blobs (1 px in the preview). B&W/Sepia get luma noise only.
10. Look strength blends with the input (same UI control as F30).

End-to-end saved-file noise (`experiments/ls2_noise_roundtrip.txt`, process +
encode + decode, 640x480, 4 px cell): ISO 80 sigmaY 0.9-2.3, sigmaC
1.0-3.0; ISO 400 code ~28/67/120/165/208/231: sigmaY 7.2 / 6.4 / 4.2 /
2.9 / 1.8 / 1.3, sigmaC ~8 until code 120 then falling. That sits on the
measured ISO 400 luma targets (7.0 / 5.8 / 4.0 / 2.2 / 1.56 / 0.74) with
small positive offsets (0.1-0.7 code), and between the DB and PB chroma
targets at ISO 80.

`LS2.encodeJPEG(img, opts)`:
- 4:2:2 horizontal (Y 2x1) when landscape, 4:2:2 vertical (Y 1x2) when
  portrait; baseline DCT, standard Annex K Huffman tables (same tables as
  every LS2 file), zigzag quantisation from the 20 measured table pairs.
- Segment layout exactly as measured: APP1 Exif (compact prototype EXIF:
  Make Panasonic, Model DMC-LS2, Software `KC7 emulation - LS2 prototype`, DateTime,
  ExifVersion 0220, DateTimeOriginal/Digitized, ISO, ColorSpace 1) then
  APP2 sRGB ICC (prototype addition; original files are untagged), DQT
  (one 132-length segment landscape; two 67-length segments portrait),
  SOF0, DHT (one 416 payload segment landscape; four segments 29/179/29/179
  payload portrait), DRI with value 0 in landscape (absent in portrait),
  SOS. No restart markers.
- Table set choice: Fine = finest measured set whose estimated size fits
  4.10 bpp; Normal (UI label "Standard JPEG") = sets 19-20, using set 20
  when set 19 would exceed 2.0 bpp. On all 79 decoded reference files this
  matches the camera's set 46/79 (58 %) exactly and 68/79 (86 %) within two
  sets (`experiments/ls2_jpeg_refs.txt`). On the three Normal files it
  matches all three.
- Size selection is estimated on a sampled pass (every 4th MCU for images
  with 600+ MCUs) then encoded in one pass; `qset`/`bpp` can be forced for
  tests.

## Open limits

- No paired LS2/iPhone photograph of the same scene yet; all tests use
  original LS2 files or synthetic targets. Accuracy is measured against
  chart targets, not against a real iPhone capture of an LS2 scene.
- The iPhone input is its processed sRGB frame, not RAW. Phone sharpening,
  noise reduction and local tone mapping are baked into the input; the LS2
  core cannot remove them (same limit as the F30 profile, stronger here
  because the LS2 is softer and noisier).
- Blue/purple chroma and the Fine table-choice rule are approximate.
- White-balance presets, mixed picture-mode combinations, distortion,
  coma, vignetting, O.I.S. and the exact NR algorithm are not modelled.
- Real iPhone test (Safari camera, Files EXIF/ICC display, share sheet) is
  still pending, as for the F30.

### JPEG artifacts and live preview (2026-12-27, E49)

- OBSERVATION: 79 LS2 reference files have a mean 8-px block-boundary luma
  step 1.053 times the interior step (p10 1.028, p90 1.093); Standard JPEG
  files measure 1.104-1.205 at about 1.5-2 bpp. F30 1.015; Cyber-shot 1.094.
- FACT: the saved prototype file already used the measured LS2 tables; E49
  also sends each live preview frame through the LS2 encoder and shows the
  decoded JPEG. Chromium fake-camera captures: Fine qset 8 (400/615), 4.03 bpp,
  block ratio 1.029; Standard JPEG qset 20 (1896/2994), 1.72 bpp, ratio 1.180.
  OPEN LIMIT: preview block scale (720-px frame) is larger than in the saved file.
- FACT (E58, replaces the E49 preview path): LS2 live preview uses the shared
  WebGPU `KC7GPUPreview` path (video crop -> resample -> LS2 process shader ->
  optional JPEG artifact shader -> canvas; no `getImageData` on GPU frames).
  The artifact shader quantises one 16x8 4:2:2 MCU with the coarsest measured
  LS2 Q set (preview approximation; all orientations 4:2:2 horizontal,
  preview-size block scale; saved files unchanged). Chromium fake-stream:
  23 fps GPU preview, artifact on/off mean abs diff 1.53, 8-px block ratios
  higher with the shader on (h 1.414 vs 1.297, v 1.108 vs 0.783, F30 stream).
  CPU core + JPEG fallback stays without WebGPU. Phone not tested. OPEN LIMIT:
  artifact look and GPU preview fps on the real phone are unknown.
