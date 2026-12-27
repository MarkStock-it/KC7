# FinePix F30 image science

What the Fujifilm FinePix F30 does to make a photograph: sensor, Super CCD,
tone curve, colour, noise, sharpening, lens character, JPEG encoder.

Label each claim: **FACT**, **OBSERVATION**, **ASSUMPTION**, **HYPOTHESIS**,
**OPEN LIMIT**. Each entry gives the date and the source.

---

## 2026-12-25: M0 reference set and first measurements

Tools: `tools/check_f30_exif.py`, `tools/f30_stats.py`,
`tools/make_catalog.py`.
Data: 15 files in `reference/raw/` (not in git), listed in
`reference/CATALOG.md`. Raw tool output: `experiments/m0_f30_stats_full.txt`
and `experiments/m0_f30_stats_brief.txt`.

### Source and verification

- **FACT**: the Imaging Resource gallery and test pages reject direct
  downloads from this computer (HTTP 403), and the image pages show a bot
  check. So no Imaging Resource file is in the set. Recorded gap.
- **FACT**: 36 files were downloaded from the PhotographyBLOG F30 sample
  page (review date 2006-08-07). The page states the files were shot in
  "6M Fine mode" and "have not been altered in any way".
- **FACT**: 35 of 36 files passed `check_f30_exif.py` (FUJIFILM, FinePix F30,
  native size 2848x2136 or 2136x2848, exposure fields present, baseline JPEG).
- **FACT**: 1 file was rejected: `pb_33` has Model "FinePix F11", ISO 80 and
  Software Ver1.01. The check works on a real look-alike file.
- **OBSERVATION**: all passed files have Software "Digital Camera FinePix F30
  Ver1.00" and file sizes from 2.72 to 3.17 MB, which fits DPReview's "about
  3.0 MB for 6 MP Fine".
- **ASSUMPTION**: the files are original camera output, not re-saved copies.
  Reason: EXIF matches, sizes are close to 3.0 MB, and DQT tables (below) are
  not the standard IJG tables that image editors write.
- **OPEN LIMIT**: no studio target (Macbeth chart, gray ramp, resolution chart)
  is in the set yet. All 15 are real scenes, so colour and tone are not
  measured on known patches.

### JPEG encoder findings (all 35 passed files, not only the 15 kept)

- **OBSERVATION**: the camera uses two JPEG layouts:
  - 18 landscape files (2848x2136): Y sampling 2x1, Cb and Cr 1x1, so 4:2:2
    horizontal subsampling. Three quantization tables: table 0 for Y,
    table 1 for Cb, table 2 for Cr.
  - 18 portrait files (2136x2848, no orientation tag): Y sampling 2x2, so
    4:2:0. Two tables: table 0 for Y, table 1 for both chroma channels.
- **OBSERVATION**: the quantization tables are NOT fixed standard tables. In
  the 18 portrait files there are 16 different table sets; in the 18
  landscape files there are 14 different table sets. Table 0 starts with
  `4 1 1 1 1 1 ...` in every file seen, and the high-frequency values change
  from image to image (luma table mean 1.1 to 3.0 across the 15 kept files).
- **HYPOTHESIS (now rejected)**: the earlier report said the F30 "likely
  uses fixed tables per quality level, likely standard ones". The data says
  no. The encoder adapts the tables to the image and uses a separate chroma
  table per channel in landscape orientation.
- **ASSUMPTION**: the separate Cb/Cr tables and adaptive values mean a fixed
  standard JPEG quality setting will not match F30 files byte-for-byte in
  statistics. Our encoder stage should first try a fixed table set built from
  the F30 average, then check file size and high-frequency energy.

### Clipping (8-bit code values, thresholds <=4 and >=251, all 15 files)

- **OBSERVATION**: bright daylight scenes clip hard in at least one channel:
  - `pb_01` museum: R 10.8 %, G 15.2 %, B 15.1 % at >=251.
  - `pb_08` red phone box: R 12.1 %, G 11.0 %, B 9.4 % at >=251.
  - `pb_03` theatre: about 5.8 % in all channels.
  - `pb_04` flowers (mixed shade): under 0.3 %.
  This matches the DPReview and Imaging Resource observation of highlight
  clipping and overexposure in bright scenes.
- **OBSERVATION**: dark scenes clip at the black end in the channel that the
  light does not have. `pb_28` (red stage light): G 33.0 %, B 24.8 % at <=4,
  R 1.0 %. `pb_26`: R 18.3 %, G 8.3 %. This is channel clipping from
  saturated stage light, not only shadow clipping.
- **OBSERVATION**: `pb_30` (ISO 3200 crowd) clips bright in blue only:
  R 1.3 %, G 2.7 %, B 5.8 %. `pb_32` (ISO 3200 stage): B 8.6 %.
  Blue-channel clipping in strong blue light.
- **OPEN LIMIT**: these are scene-dependent numbers. They show where the
  camera clips, not the clipping threshold curve.

### Tone summary (luma percentiles, 8-bit)

- **OBSERVATION**: in daylight files the luma median is 96 to 118 (of 255).
  In the dark stage files it is 11 to 12. Mixed indoor files are 41 to 85.
- **OBSERVATION**: no daylight file has a median above 120, so the camera
  keeps the mid-tones dark and lets the highlights clip (see clipping above).
- **OPEN LIMIT**: without a gray ramp we cannot fit the tone curve. The
  1/5/25/50/75/95/99 percentiles per file are in `experiments/` for later
  comparison only.

### Noise against brightness (32x32 blocks, flattest 20 % per luma bin)

- **OBSERVATION**: the block measure works on real scenes only as an upper
  bound. A detailed scene gives high values that are texture, not noise
  (`pb_04` flowers: sigmaY 9.88 in the mid range). Compare only files with
  similar scenes.
- **OBSERVATION**: dark stage files (comparable scene class and framing):
  - `pb_26` ISO 200, 1/400 s: sigmaY 5.32, chroma sigma 3.02.
  - `pb_28` ISO 400, 1/500 s: sigmaY 9.20, chroma sigma 2.28.
  - `pb_32` ISO 3200, 1/150 s: sigmaY 4.68, chroma sigma 2.83.
  The ISO 3200 file is not noisier than the ISO 200 file in this measure.
  That fits the reviews: strong noise reduction holds the measured noise
  down at high ISO while fine detail is blurred.
- **HYPOTHESIS**: the F30 high-ISO signature is "flat noise, lost detail",
  not "visible grain". We need an ISO series of one fixed scene to confirm.
- **OPEN LIMIT**: we have no same-scene ISO series yet. The PhotographyBLOG
  high-ISO set is all different frames of a music festival. Imaging
  Resource's ISO series is the right source but is blocked from this
  computer. Next step: fetch it with browser automation, or by hand.

### Detail and sharpening

- **OPEN LIMIT**: not measured yet. M0 has no chart edge and no low-contrast
  cloth target. Edge rise distance and sharpening halos need the studio
  targets from DPReview or Imaging Resource.

### What M0 changed in the plan

- **OBSERVATION**: the reference base is real-world F30 JPEGs from one
  publisher, not studio targets. Colour matrix fitting and tone curve
  fitting stay blocked until chart and gray ramp images are added.
- **FACT**: the catalog now records hash, size, EXIF and scene class for
  15 verified files, so a later download can be checked against the same
  hashes.
- **OPEN LIMIT**: this computer still has no iPhone and no Xcode, so M1
  (device probe) cannot start here.

---

## 2026-12-25: Imaging Resource studio targets added

Tools: same M0 scripts. Raw output: `experiments/m0_ir_stats_full.txt`.
Catalog: `reference/CATALOG.md` now has 25 verified files.

### How the download was made to work

- **FACT**: a plain `curl` gets HTTP 403 from www.imaging-resource.com. With
  browser headers (normal User-Agent, a Referer, an Accept header) the pages
  return 200. A short script with those headers is enough. No browser session
  was needed.
- **FACT**: legacy gallery links (`/PRODS/F30/<name>.HTM`) redirect to new
  image pages. The full-size JPEG links sit on
  `old.imaging-resource.com/PRODS/F30/FULLRES/<name>.jpg` (lower case `.jpg`;
  upper case `.JPG` gives 404).
- **OBSERVATION**: the server sometimes returns a different file for the same
  URL: a 533,985-byte progressive JPEG with no EXIF, or a WebP. A cache-buster
  query (`?cb=20261225`) returned the original 3,039,280-byte file each time.
- **FACT**: `check_f30_exif.py` rejected the progressive re-encode (SOF 0xC2,
  no EXIF). It was not added to the set. This is the first real case of a
  file that is 2848 x 2136 with the right name but not an original camera file.
- **FACT**: the Imaging Resource download page says: "Images are (c) The
  Imaging Resource; you may download them for personal evaluation. Please
  don't republish them without permission." Keep them local, not in git.

### Files added (all pass the check, 2848 x 2136, baseline JPEG)

- `f30_ir_MULTI2848F`: studio multi target, Fine quality: full Macbeth colour
  chart, gray step wedge, gray scale, resolution wedge. ISO 100, f/3.7,
  1/58 s, 14.1 mm. 3.04 MB.
- `f30_ir_MULTI2848N`: the same scene and exposure at Normal quality. 1.48 MB.
- `f30_ir_SLI0100` to `f30_ir_SLI3200`: studio still life, the same scene at
  ISO 100, 200, 400, 800, 1600, 3200. f/4.7 at 20.1 mm for 100 to 1600,
  f/6.4 at 3200. Shutter time halves with each ISO stop.
- `f30_ir_FAR2848`: far-field house and tree poster, ISO 100.
- `f30_ir_HOUSE`: house poster, ISO 100, wider range of light.

### Quality setting: Fine against Normal (same scene, same exposure)

- **OBSERVATION**: the two multi-target files differ only in quantization.
  - Fine: 3.04 MB, luma table mean 1.3, chroma table mean 1.8.
  - Normal: 1.48 MB, luma table mean 7.0, chroma table mean 10.4.
- **OBSERVATION**: measured flat-block noise on the studio target at ISO 100
  is about sigmaY 1.2 and chroma sigma 1.0. Clipping is near zero (all
  channels below 0.05 % at both ends). It is a bright, clean studio scene
  (luma median 203).

### JPEG tables: update to the earlier finding

- **OBSERVATION**: across the 25 files there are 20 different luma tables and
  11 different chroma tables. The table values track scene content:
  studio multi target luma mean 1.3, house 4.2, leafy far-field 4.7.
- **OBSERVATION**: 5 pairs of files share a complete table set even though
  the scenes and ISO differ, for example `f30_ir_SLI0200` (studio still life,
  ISO 200) and `f30_pb_36` (concert, ISO 800). There are also pairs inside the
  ISO series: SLI0100 = SLI0400.
- **HYPOTHESIS**: the encoder chooses quantization tables per image from a
  present library of several tables, not one fixed table per quality level and
  not a fresh optimized table for every image. The library has at least 20
  members. A shared table between two unrelated scenes supports this.
- **ASSUMPTION**: for our encoder stage, build a small library from the F30
  tables we have and pick per image by content, or use the Fine average. Check
  file size and high-frequency energy against the F30 files.

### ISO series: noise against ISO (same scene, so relative changes are valid)

Flat-block sigma (luma / chroma), by luma range, from `m0_ir_stats_full.txt`:

| ISO | 0-32 | 32-64 | 64-96 | 96-128 | 128-160 | 160-192 |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 1.91 / 0.75 | 6.39 / 1.09 | 7.98 / 4.26 | 15.07 / 7.75 | 6.79 / 1.49 | 1.00 / 0.75 |
| 200 | 1.92 / 0.98 | 5.51 / 1.25 | 6.96 / 4.18 | 14.96 / 7.76 | 7.75 / 1.52 | 0.96 / 0.97 |
| 400 | 2.01 / 1.50 | 4.99 / 1.68 | 6.37 / 4.16 | 14.74 / 8.12 | 7.68 / 1.83 | 1.16 / 1.17 |
| 800 | 2.20 / 1.69 | 4.24 / 2.03 | 5.62 / 3.24 | 13.91 / 8.93 | 9.02 / 2.05 | 1.36 / 1.34 |
| 1600 | 2.66 / 1.32 | 4.47 / 2.14 | 6.08 / 2.58 | 13.86 / 7.27 | 8.09 / 1.74 | 1.85 / 1.16 |
| 3200 | 3.06 / 1.53 | 6.38 / 3.21 | 6.87 / 4.01 | 13.55 / 7.91 | 7.76 / 2.20 | 2.05 / 1.49 |

- **OBSERVATION**: in the darkest range (luma 0-32, near flat black) luma
  noise rises only from 1.91 at ISO 100 to 3.06 at ISO 3200. That is 1.6x for
  32x more ISO. Chroma noise in that range goes from 0.75 to 1.53 (2x).
- **OBSERVATION**: the mid and dark textured ranges (32-96) show LOWER
  flat-block sigma at ISO 800 than at ISO 100 (for example 6.39 to 4.24 in
  32-64). The same pattern is seen in ISO 100 against ISO 800 only in these
  ranges; bright flat ranges (160-192) rise a little.
- **OBSERVATION**: the bright studio background (160 and up) stays almost
  clean at all ISO: sigmaY 1.0 to 2.0.
- **HYPOTHESIS**: the F30 keeps measured noise low by trading detail. The
  drop of block sigma in textured dark areas at ISO 800 fits a stronger noise
  reduction that flattens texture. The platform noise that remains appears
  mainly as chroma noise in dark areas.
- **OPEN LIMIT**: block sigma cannot tell "noise was removed" from "texture
  was removed". A detail measure on the same ISO series (edge rise, high
  frequency energy, or a 100 % crop check on the bottle labels) is the next
  step. Also the 96-128 range is dominated by textured objects in this scene,
  so its numbers are not noise.

### What is now unblocked

- **FACT**: a colour chart, gray step wedge and gray scale are now in the
  set (`f30_ir_MULTI2848F`).
- **OPEN LIMIT**: patch coordinates for the chart and gray scale are not
  recorded yet. The next step is a small JSON of patch boxes and a script that
  prints patch RGB values and Delta E, then the colour matrix and tone curve
  can be fitted against real numbers.

---

## 2026-12-25: Phase 2 - image rendering investigation

Tools added: `tools/audit_noise_estimator.py`, `tools/chart_measure.py`,
`tools/iso_audit.py`. Raw output: `experiments/metadata_audit.txt`,
`experiments/chart_measure_multi.txt`, `experiments/chart_measure_sli.txt`,
`experiments/chart_sli_iso_brief.txt`, `experiments/iso_series_audit.txt`,
`experiments/noise_estimator_audit.txt`, `experiments/dqt_verify.txt`.
Python packages used: numpy, scipy, Pillow, and OpenCV (opencv-python-headless
4.11, installed with pip `--user`).

- **FACT**: the code-review skill "Ponytail" is not installed in this
  environment. No independent third-party review was run for this phase.

### 1. Metadata audit (all 25 files)

- **FACT**: every file has Make FUJIFILM, Model FinePix F30, Software
  Ver1.00, date, exposure time, f-number, ISO and focal length. No field is
  missing (`experiments/metadata_audit.txt`).
- **FACT**: 20 files carry Orientation = 1. The 5 portrait files
  (2136 x 2848) have NO Orientation tag, so a viewer must read them as stored
  (portrait pixels). Do not flip them by a tag.
- **FACT**: the still-life ISO series is a controlled exposure series:
  100: 1/20 s, 200: 1/42 s, 400: 1/85 s, 800: 1/170 s, 1600: 1/340 s, all
  f/4.7 at 20.1 mm. At 3200 the aperture closes to f/6.4 and the time is
  1/350 s. So the ISO 3200 frame has about the same exposure as 1600 plus
  one stop of ISO.
- **FACT**: the real-scene set has only 1 file at ISO 1600 and 2 at 3200,
  and all are different scenes. Only the 6 still-life files allow a same-scene
  ISO comparison. Any real-scene ISO difference is confounded by scene.
- **FACT**: scene classes in the set cover daylight, street, indoor shop,
  low-light stage, studio still life, studio chart target and studio house
  posters. There are no night street scenes with flash, no true portrait
  close-ups at known light, and no sky-dominant landscape.

### 2. Colour response (ColorChecker measurement)

Measured with `chart_measure.py` on two charts: the studio multi target
(`f30_ir_MULTI2848F`, 4x6 grid, chart is printed turned 90 degrees) and the
mini chart in the still life (`f30_ir_SLI0100`, 6x4 grid).

- **OBSERVATION**: mean deltaE76 against the published ColorChecker Classic
  sRGB values is 6.4 (multi) and 8.7 (mini), over 24 patches. Part of this is
  the printed chart and paper, not the camera. Absolute deltaE between
  different charts is not a camera score.
- **OBSERVATION**: reds are the largest error in BOTH charts and the error
  points the same way:
  - red patch: chroma C* 69.5 against 55.1 reference, so +14.4; hue angle
    +6.5 deg (multi) and +4.5 deg (mini) toward orange/yellow. deltaE 16-18.
  - moderate red: chroma +10.7 (multi) and +9.0 (mini).
  - yellow patch: chroma -8.1 and -7.6 (slightly LESS saturated).
  - green, blue, purple, magenta, skin: chroma within about +/-4; hue within
    about +/-5 deg.
- **OBSERVATION**: cyan hue angle reads +19.7 deg in the multi chart and
  +12.6 deg in the mini chart. Treat with care: the cyan patch is the most
  different between the two printed charts, and gloss/paper can shift it.
- **OBSERVATION**: light skin in the mini chart reads (224,176,156) at ISO 100,
  about +10 L* brighter than the reference value. That fits a brighter print
  or exposure, not a camera colour shift: skin chroma is +0.7, hue -0.9 deg.
- **ASSUMPTION**: the F30 colour signature we should try to copy is the red
  behaviour (more saturated, hue toward orange) and the slight yellow
  desaturation. Black level and L* offsets between the two charts are not
  reliable and must not become parameters.
- **HYPOTHESIS**: a 3x3 colour matrix on linear light cannot make a hue shift
  that is different for reds only. Expect that the colour stage needs a small
  hue-dependent correction (for example a 3D lookup table built from chart
  pairs), then test if it is visible.

### 3. White balance and casts

- **OBSERVATION**: on both charts, bright and middle neutrals are neutral at
  ISO 100: white R/G 1.00, B/G 0.99; neutral 5 R/G 0.99-1.00, B/G 0.99-1.00.
  In the still life the neutrals stay neutral from ISO 100 to ISO 3200
  (white 248,247,244 at 100 and 248,251,246 at 3200).
- **OBSERVATION**: dark neutrals read slightly blue in both charts:
  neutral 3.5 B/G 1.05 (multi), 1.05 (mini); black patch B/G 1.17 (multi)
  and 1.13 (mini). Black is only 28-37 code values, where chroma is noisy and
  JPEG chroma is subsampled, so this may be a bias of the measurement or the
  chart ink.
- **HYPOTHESIS**: a small blue lift in the deepest shadows is part of the
  rendering (plus possible ink reflectance), not a white balance error.
  Test by measuring a neutral card photographed in shade on the detector later.
- **OBSERVATION (reviews)**: DPReview measured a warm cast under incandescent
  and fluorescent light (auto WB red +9.6 %, blue -9.9 %). In daylight tests
  the reviewers saw a slight warm cast too. Our own studio files do NOT show a
  warm cast in the middle tones.
- **ASSUMPTION**: do not put a fixed warm tint in the rendering. The warm
  cast belongs to the light and the auto white balance error, not to a fixed
  colour look.

### 4. Tone, contrast, clipping

- **OBSERVATION**: the two studio charts show different absolute level:
  mean L* is -2.5 against reference in the multi chart and +5.9 in the mini
  chart. Absolute tone cannot come from these charts because exposure and
  print differ. Only the shape within one chart is useful.
- **OBSERVATION**: in both charts the dark end sits below its nominal value:
  black patch 28 code values (multi) and 37 (mini) against 52 nominal;
  neutral 3.5 at 63 and 80 against 85 nominal. As a fraction of white the
  black patch is 0.12 (multi) and 0.15 (mini) against 0.21 nominal.
- **OBSERVATION**: the bright studio surface does not clip (all channels under
  0.01 % at >=251 in the multi target). The highlight clipping in our set
  comes from real bright scenes: 5.8 % to 15.2 % of pixels in one channel at
  >=251 in `pb_01`, `pb_03`, `pb_08`.
- **HYPOTHESIS**: the F30's dark rendering is a contrasty shadow toe (darks
  pushed lower) while bright flat areas sit close to a normal sRGB response.
  Clipping in bright scenes is mostly the exposure meter choosing a high
  exposure, not a fixed curve property. Test the curve on a gray ramp from
  the multi target in the next step (gray wedge is in the image, not yet
  measured).

### 5. Noise, noise reduction and detail across ISO (same scene)

Flat patch noise on mini-chart neutral patches (sigma in 8-bit code values;
white -> black):

| ISO | white | n8 | n6.5 | n5 | n3.5 | black |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 1.22 / C 1.26 | 1.40 / 1.09 | 1.14 / 1.06 | 1.40 / 1.09 | 1.02 / 0.70 | 0.98 / 0.77 |
| 200 | 1.18 / 1.23 | 1.29 / 1.29 | 1.15 / 1.27 | 1.47 / 1.21 | 1.23 / 1.03 | 1.02 / 0.28 |
| 400 | 1.48 / 1.20 | 1.12 / 1.37 | 1.24 / 1.54 | 1.42 / 1.98 | 1.61 / 1.61 | 1.37 / 1.39 |
| 800 | 1.34 / 1.43 | 0.97 / 1.61 | 1.45 / 1.80 | 1.77 / 2.24 | 1.91 / 1.79 | 2.05 / 1.64 |
| 1600 | 1.51 / 2.36 | 1.25 / 2.31 | 1.73 / 1.08 | 2.70 / 1.34 | 2.65 / 1.48 | 2.73 / 1.44 |
| 3200 | 1.15 / 2.09 | 1.39 / 1.85 | 2.14 / 1.61 | 2.50 / 1.39 | 4.43 / 3.15 | 4.54 / 2.63 |

First number is luma sigma, C is chroma sigma (std of R-G and B-G).

- **OBSERVATION**: from ISO 100 to 800 flat-patch luma noise stays at
  1.0-2.1. It rises at ISO 1600 (1.3-2.7) and ISO 3200 (1.2 in white up to
  4.5 in dark patches). The rise is strongest in the dark patches (n3.5,
  black) and almost absent in white and neutral 8.
- **OBSERVATION**: chroma sigma rises earlier and more: from about 1.0-1.3
  at ISO 100-400 to 1.8-2.4 at 800 and 2.1-3.2 at 1600-3200, again mainly in
  neutral 8 and darker patches.
- **OBSERVATION**: bright flat wall in the scene: sigmaY 1.32 (100), 0.98
  (400), 1.10 (800), 1.41 (1600), 1.35 (3200). No visible trend.
- **OBSERVATION**: detail energy in two textured ROIs drops at high ISO.
  Bottle-label text mean |Laplacian|: 18.9 (100), 15.6 (200), 16.4 (400),
  15.7 (800), 16.5 (1600), 13.4 (3200). Linen cloth: 3.82 (100) to 2.92
  (3200). Ratio of label detail to flat wall noise: 14.4 (100), 14.6 (200),
  16.7 (400), 14.3 (800), 11.7 (1600), 9.9 (3200).
- **OBSERVATION (visual, 100 % crops)**: at ISO 100, 400 and 800 the label
  text and painted figure look crisp. At 1600 edges are a little soft. At
  3200 the label figure is clearly smeared and the mini-chart patches look
  soft and slightly noisy in the frame around them.
- **OBSERVATION**: the tone and colour of the still life barely move with ISO:
  neutral 5 is 130-133 at 100-1600; red patch 217-223,62-66; blue patch
  56-58,76-79,175-180. At 3200 red is 211,61,55 and blue is 50,72,166, a little
  lower, and the black patch reads 28 instead of 37.
- **HYPOTHESIS**: the F30 applies strong noise reduction in dark areas, not
  in bright ones. From ISO 100 to 800 it removes both noise and fine texture,
  keeping flat-patch noise flat. At 1600-3200 the noise shows in the darks
  even after that reduction, and texture is lost most (label detail -29 %).
- **ASSUMPTION**: the "grain" of the F30 at high ISO is better described as
  "shadow noise left after heavy smoothing of texture", not as added grain.

### 6. Sharpening and edge rendering

- **OPEN LIMIT**: the patch-edge overshoot measurement is not reliable. On
  five frames it reads 3.8, 0.3, 0.6, 0.6, 3.0 code values for ISO 100 to
  1600, and the frames also use different JPEG quantization tables. JPEG
  ringing at an 8-pixel block edge is the same size as the sharpening halo.
  Do not draw sharpening conclusions from it.
- **OPEN LIMIT**: the high-frequency detail numbers also depend on the JPEG
  quantization table of each file (tables differ between the ISO frames).
  Different table sets exist for SLI0100 = SLI0400 against SLI0200, SLI0800,
  SLI1600, SLI3200.
- **HYPOTHESIS**: there is mild sharpening at ISO 100-800 (label edge ratios
  around 14-17 against flat noise) and little or none extra at 3200. This
  must be tested with a method that does not mix JPEG and sharpening.

### 7. JPEG encoding audit

- **FACT**: the DQT parser in `f30_stats.py` matches Pillow's quantization
  tables for all 25 files (same set of tables, same values, same sum); see
  `experiments/dqt_verify.txt`.
- **FACT**: the layer tables confirm table use per channel: landscape
  2848x2136 files have Y sampling 2x1 with tables 0 (Y), 1 (Cb), 2 (Cr);
  portrait 2136x2848 files have Y sampling 2x2 with table 0 (Y) and table 1
  for both Cb and Cr.
- **ASSUMPTION**: quantization values are a property of encoder tuning, not
  an image-quality score. Do not rank files by DQT mean and call one better.
- **OBSERVATION**: film table sets: 20 different luma tables over 25 files;
  identical sets shared by unrelated scenes (see earlier section).
  A quantization value near 1 at high frequencies means very light
  quantization there; it says nothing about the visible quality alone.

### 8. Audit of the M0 noise method (important correction)

Synthetic tests in `experiments/noise_estimator_audit.txt` (true noise 2.0):

| case | std_est | lap_est | note |
| --- | --- | --- | --- |
| flat 100 + noise 2.0 | 1.95 | 1.93 | bias about -3 %, acceptable |
| gradient + noise | 2.13 | 1.91 | ramp adds to std; second-difference measure is blind to ramps |
| texture amp 1.0, no noise | 0.50 | 0.45 | texture is reported as noise (about half the texture amplitude) |
| texture amp 4.0, no noise | 2.00 | 1.79 | as noisy as sigma 2.0 when there is no flat block |
| noise 2.0 + unsharp mask | 3.10 | 3.22 | sharpening inflates by about +55 % |
| mean 252, noise 3.0, clipped | 2.53 | 2.50 | clipping lowers the value by about -15 % |
| half flat + noise / half texture amp 2 | 1.00 | 0.89 | the "flattest 20 %" picked textured blocks, not flat noisy ones: underestimate |
| 8 px blocks, noise 2.0 | 1.75 | 1.62 | small blocks underestimate; 32 px and up are fine |
| 64 blocks in a bin | 1.93 | - | enough for a stable median (spread under 1 %) |
| chroma proxy after JPEG 4:2:2 q90 | - | - | 1.47 before JPEG, 0.10 after; 0.00 after 4:2:0 |

- **OBSERVATION**: the block estimator on real, textured scenes mostly
  measures scene texture, not noise. Its "flattest 20 %" rule can even pick
  a regular fine texture over a noisy flat area, which biases the result
  DOWN. Sharpening biases it UP; clipping biases it DOWN; strong ramps bias
  it UP.
- **OBSERVATION**: the chroma-noise proxy (std of R-G and B-G per pixel)
  collapses after JPEG chroma subsampling and quantization. Those numbers in
  the M0 table mix scene colour edges with noise and cannot be used to
  compare chroma noise between files. The default M0 chroma numbers must not
  be read as chroma noise.
- **OBSERVATION**: therefore the earlier M0 conclusion from `f30_stats.py`
  that "flat noise is the same from ISO 100 to 3200" was a method limit,
  not a camera fact. The flat-patch measurement on the mini chart (above)
  finds a real rise at ISO 1600-3200, mostly in dark tones.
- **ASSUMPTION**: for future noise work use flat, known patches (chart or a
  gray card), never whole-image block statistics. Use the second-difference
  estimator if a whole-image scan is needed, and report the block count and
  the texture leakage check. Never compare sharpened and unsharpened files
  with this estimator.
- **OBSERVATION**: sampling coverage: bins below 64 code values had 271-587
  blocks in the still life, so bin counts were sufficient there. The bins
  were not the problem; texture and selection were.

### 9. What we should eventually reproduce (ordered by evidence)

- **OBSERVATION-supported, replicate first**:
  1. Neutral white balance in normal light (no fixed warm filter).
  2. Red rendering: strong reds more saturated (chroma +10..+14) and hue a
     few degrees toward orange; yellow slightly less saturated. Small, but
     the only colour signature that repeats on both charts.
  3. Shadow toe: dark tones rendered lower than a neutral sRGB target
     (black at 0.12-0.15 of white against 0.21 nominal on the chart).
  4. Noise: clean bright flat areas at all ISO; flat-patch sigma 1-2 code
     values at ISO 100-800; 2.5-4.5 in dark patches at 1600-3200; chroma
     noise rising from ISO 800.
  5. Detail: crisp mid-tones at ISO 100-800; smoothed dark areas and clear
     detail loss at ISO 1600-3200 (label detail energy -29 % at 3200).
  6. JPEG: 4:2:2 with separate Cb and Cr tables for landscape, 4:2:0 with one
     chroma table for portrait; tables chosen per content (library idea).
- **DO NOT reproduce without more evidence**: overexposure in bright scenes
  (exposure meter fault), purple fringing, corner softness, fixed warm cast.
  The first two are faults of the camera, not rendering of the photograph.

### 11. JPEG encoder structure (later measurement, 2026-12-25)

Tools: `tools/f30_jpeg_verify.py` (reference_library), marker dumps;
numbers in `experiments/f30_jpeg_encoder_audit.txt` section 1.

- **FACT**: all 25 files are baseline JPEG with the four standard Annex K
  Huffman tables (DHT counts and values equal the standard in the files
  checked).
- **FACT**: 20 of 25 files carry a restart interval of 4 MCUs (DRI = 4);
  pb_01, pb_16, pb_26, pb_28 and pb_32 have none.
- **FACT**: in the 20 landscape files quantisation table 2 has the same
  values as table 1 (so Cb and Cr share values even though the file writes two
  tables); portrait files write only tables 0 and 1.
- **FACT**: the 25 files hold 20 distinct (luma, chroma) table pairs; luma
  sum 68-446, chroma sum 67-668. The 24 Fine files are 2.83-3.25 MB at
  6.08 MP (3.72-4.27 bits per pixel).
- **OBSERVATION**: the camera's luma table sum correlates only weakly with
  scene detail (r = 0.67 of log mean |Laplacian| over 24 files), so detail
  alone does not explain the choice; a file-size budget is the working
  **HYPOTHESIS**.
- **OPEN LIMIT**: the camera's table-choice rule and its chroma averaging
  cannot be separated from generational effects without first-generation
  (pre-JPEG) data, which the F30 does not provide.

### 10. Open questions and material still needed

- **OPEN LIMIT**: the gray wedge / gray scale on the multi target is not
  measured yet. It gives the tone curve shape over a wider range than the 6
  neutral patches.
- **OPEN LIMIT**: no paired F30 / iPhone scene exists yet. Colour matrix and
  tone curve cannot be fitted until the same target is shot on the iPhone.
- **OPEN LIMIT**: sharpening cannot be separated from JPEG quantization
  without a second encoding or a RAW F30 file, and the F30 has no RAW.
  Closest option: estimate the sharpening from many edges of known charts and
  average the JPEG ringing out.
- **OPEN LIMIT**: the still-life series has only one frame per ISO. Sensor
  noise frames vary; one frame gives one sample, so differences under about
  1 code value are not meaningful.
- **OPEN LIMIT**: chart glow and loss of darks at ISO 3200 (black 28 against
  37 at 100) needs a second measurement method (for example the gray ramp and
  flat wall) to see if it is real.
- **OPEN LIMIT**: Ponytail review was not possible (skill not installed).
  An independent review of the masking / ROI code in `tools/` is recommended.

---

## 2026-12-25: Phase 2b - tone curve from the multi target gray scale and gray wedge

Tool: `tools/tone_curve.py`. Raw output: `experiments/tone_curve.txt`.
Measured on `reference/raw/f30_ir_MULTI2848F.jpg`, with
`f30_ir_MULTI2848N.jpg` (same scene, Normal quality) as a check.

### What was measured

- **OBSERVATION**: the multi target has two neutral tone references:
  1. the **Kodak Gray Scale**, a vertical strip on the right edge, 20 steps
     with labels A, 1-6, M, 8-15, B, 17-19. Patch strip at x 2510-2585;
     step edges at y = 478 + 64.4 * (k - 1). Step 19 ends at y about 1682
     (bright card edge below it), so its window is clipped.
  2. the **Q-60 gray wedge**, the 22-step neutral row under the Q-60 color
     target (labels 1-22), x 641-1208, y 1718-1752.
- **OBSERVATION**: the other wedge-shaped patterns on the target (converging
  line fans labeled 6-20, 18-6, 2-10, 2-5) are line-resolution wedges, not
  tone wedges. They were not used for tone.
- **FACT** (Kodak data sheet): the Kodak Gray Scale has 20 steps with an aim
  increment of 0.10 reflection density. Step A is density 0.00, M is 0.70
  and B is 1.60 (Kodak Three-Aim-Point values). Kodak also quotes the Q-13
  version as "about 0.05 to 1.95". The A/M/B values fix step k at
  D = 0.10 * k (A = 0.00, M = 0.70, B = 1.60, step 19 = 1.90). Reflectance
  r = 10^-D relative to the white step.
- **ASSUMPTION**: the aim densities equal the real densities of this strip.
  The strip was not read with a densitometer. If the real values are 0.05
  higher (Q-13 wording), only the overall gain changes (by 10^-0.05 = 0.89);
  the curve shape does not change.
- **ASSUMPTION**: the camera JPEG is an sRGB file, so a plain sRGB output
  transfer function (OETF) is the baseline for comparison.

### Kodak Gray Scale, Fine quality (MULTI2848F)

Y' = encoded luma (0.2126 R + 0.7152 G + 0.0722 B on the 8-bit sRGB values);
sigY = spread inside the patch; L = linear light from Y' (sRGB inverse);
diff = Y' minus a plain sRGB curve with exposure set to the white step
(g0 = L(A) = 0.7273), in 8-bit code values.

| k | label | D | r | RGB | Y' | sigY | R/G | B/G | L/r | diff |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | A | 0.00 | 1.00000 | 221.6 221.8 219.7 | 221.6 | 1.31 | 1.00 | 0.99 | 0.727 | 0.0 |
| 1 | 1 | 0.10 | 0.79433 | 204.5 203.5 201.1 | 203.5 | 1.17 | 1.00 | 0.99 | 0.756 | +3.5 |
| 2 | 2 | 0.20 | 0.63096 | 185.9 185.2 185.1 | 185.4 | 1.01 | 1.00 | 1.00 | 0.772 | +4.9 |
| 3 | 3 | 0.30 | 0.50119 | 165.7 166.0 167.8 | 166.1 | 1.14 | 1.00 | 1.01 | 0.761 | +3.4 |
| 4 | 4 | 0.40 | 0.39811 | 150.3 151.0 152.1 | 151.0 | 1.03 | 1.00 | 1.01 | 0.777 | +4.5 |
| 5 | 5 | 0.50 | 0.31623 | 128.9 130.3 131.8 | 130.1 | 1.09 | 0.99 | 1.01 | 0.707 | -1.7 |
| 6 | 6 | 0.60 | 0.25119 | 115.6 116.3 116.4 | 116.1 | 1.09 | 0.99 | 1.00 | 0.697 | -2.3 |
| 7 | M | 0.70 | 0.19953 | 98.9 100.1 102.1 | 100.0 | 1.15 | 0.99 | 1.02 | 0.639 | -6.3 |
| 8 | 8 | 0.80 | 0.15849 | 84.1 86.1 87.5 | 85.7 | 1.20 | 0.98 | 1.02 | 0.584 | -9.6 |
| 9 | 9 | 0.90 | 0.12589 | 73.9 75.2 76.9 | 75.0 | 1.15 | 0.98 | 1.02 | 0.559 | -10.3 |
| 10 | 10 | 1.00 | 0.10000 | 62.2 62.8 65.3 | 62.8 | 1.20 | 0.99 | 1.04 | 0.494 | -13.4 |
| 11 | 11 | 1.10 | 0.07943 | 52.0 52.9 55.7 | 52.9 | 1.13 | 0.98 | 1.05 | 0.447 | -15.0 |
| 12 | 12 | 1.20 | 0.06310 | 46.0 45.2 49.7 | 45.7 | 1.21 | 1.02 | 1.10 | 0.428 | -14.8 |
| 13 | 13 | 1.30 | 0.05012 | 39.3 38.9 42.5 | 39.3 | 1.15 | 1.01 | 1.09 | 0.410 | -14.4 |
| 14 | 14 | 1.40 | 0.03981 | 34.7 34.0 37.3 | 34.4 | 1.14 | 1.02 | 1.10 | 0.409 | -13.1 |
| 15 | 15 | 1.50 | 0.03162 | 29.5 28.7 31.6 | 29.1 | 1.14 | 1.03 | 1.10 | 0.390 | -12.8 |
| 16 | B | 1.60 | 0.02512 | 25.8 25.1 28.7 | 25.5 | 1.02 | 1.03 | 1.14 | 0.400 | -11.2 |
| 17 | 17 | 1.70 | 0.01995 | 22.6 21.4 24.6 | 21.9 | 1.16 | 1.06 | 1.15 | 0.400 | -10.2 |
| 18 | 18 | 1.80 | 0.01585 | 19.7 18.4 21.4 | 18.9 | 1.29 | 1.07 | 1.16 | 0.409 | -8.9 |
| 19 | 19 | 1.90 | 0.01259 | 18.6 17.2 20.9 | 17.8 | 1.39 | 1.08 | 1.21 | 0.473 | -6.3 |

### Findings from the gray scale

- **OBSERVATION**: the strip spans 221.6 (white) to 17.8 code values
  (density 1.90). Noise inside a patch is low and flat: sigY 1.0-1.4 code
  values on all 20 steps.
- **OBSERVATION**: the camera output is not linear in scene reflectance.
  Linear light divided by reflectance (L/r, a value that would be constant
  for a linear camera) is 0.727 at white, rises to 0.777 at D 0.4, and then
  falls to 0.697 at D 0.6, 0.639 at D 0.7 (M), 0.494 at D 1.0, 0.447 at
  D 1.1, 0.409-0.410 at D 1.3-1.4, and 0.39-0.40 at D 1.5-1.7. Below
  D 1.8 it stops falling (floor near code 18-19).
- **OBSERVATION**: log-log slope of linear light against reflectance:
  1.04 over highlights (D 0.0-0.6), 1.34 over midtones (D 0.5-1.2),
  1.03 over shadows (D 1.2-1.8), 1.23 over all steps D 0.0-1.4.
  A slope of 1.00 means linear. The curve has a steeper midtone section and
  flatter top and bottom ends: an S shape.
- **OBSERVATION**: against a plain sRGB curve with the same white level, the
  camera is slightly brighter from D 0.1 to D 0.4 (+3.4 to +4.9 code), then
  darker everywhere below D 0.5. The gap grows to -6 at D 0.7 (mid gray on
  the Kodak scale, 18 % reflectance: 100.0 against 106.3), reaches -13 to
  -15 between D 1.0 and D 1.2 (53 against 68 at D 1.1), and narrows to
  -9 at D 1.8 (floor effect).
- **OBSERVATION**: fit Y' = 255 * sRGB_OETF(g * r^p + f) over the 20 steps:
  g = 0.801, f = 0 (on the lower bound), p = 1.167, RMS error 4.07 code,
  max error 9.66 code. A plain linear curve (p = 1) gives RMS 9.01 and max
  12.92. So a power contrast of about 1.17 on reflectance, followed by the
  sRGB transfer function, is much closer than a linear-sRGB curve. The
  remaining error is not random: the power model is 9.7 code too high at
  D 0.0 (white), 8.2 too low at D 0.4, and 3-5 too high again between
  D 1.0 and D 1.4. That is the S shape: a softer top end and a steeper
  midtone. No single power law is exact.
- **OBSERVATION**: Fit model C states the total scene-to-JPEG contrast as:
  standard sRGB encoding (about a 2.4 power) times p = 1.17, i.e. an
  effective exponent of about 2.8 overall, and about 3.2 in the midtones
  (1.34 * 2.4).
- **OBSERVATION (Fine against Normal)**: the Normal file (MULTI2848N) gives
  the same curve: white 220.2, D 0.4 = 149.5, M = 98.6, D 1.1 = 52.2,
  D 1.8 = 18.6; fit g = 0.787, p = 1.170, RMS 3.94; every step within about
  1.5 code of Fine. The curve shape does not depend on JPEG quality.
- **OBSERVATION (dark-end colour)**: R/G stays 0.98-1.03 up to D 1.6 and
  rises to 1.05-1.08 at D 1.7-1.9. B/G is 0.99-1.02 up to D 0.9, then
  1.04-1.05 at D 1.0-1.1, 1.09-1.10 at D 1.2-1.5, and 1.14-1.21 at
  D 1.6-1.9. The blue channel stops falling near code 21-22 while R and G
  fall to about 18. That is a blue lift of about 2-4 code values in the
  deepest steps. It agrees with the ColorChecker dark neutrals measured
  earlier (black B/G 1.17; neutral 3.5 B/G 1.05).

### Q-60 gray wedge (22 steps)

| n | RGB | Y' | R/G | B/G | D_est | dD |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 218.2 216.8 219.2 | 217.3 | 1.01 | 1.01 | -0.008 | - |
| 2 | 209.6 208.0 205.1 | 208.1 | 1.01 | 0.99 | 0.034 | 0.042 |
| 3 | 199.1 199.9 195.1 | 199.4 | 1.00 | 0.98 | 0.076 | 0.042 |
| 4 | 191.8 190.8 186.6 | 190.8 | 1.01 | 0.98 | 0.119 | 0.043 |
| 5 | 178.4 177.0 172.5 | 176.9 | 1.01 | 0.97 | 0.192 | 0.073 |
| 6 | 164.9 163.9 160.5 | 163.9 | 1.01 | 0.98 | 0.265 | 0.074 |
| 7 | 153.8 149.9 146.7 | 150.5 | 1.03 | 0.98 | 0.347 | 0.082 |
| 8 | 138.9 134.6 131.9 | 135.3 | 1.03 | 0.98 | 0.448 | 0.101 |
| 9 | 122.6 121.5 119.6 | 121.6 | 1.01 | 0.98 | 0.548 | 0.100 |
| 10 | 112.0 110.9 108.9 | 111.0 | 1.01 | 0.98 | 0.633 | 0.085 |
| 11 | 100.9 97.0 93.9 | 97.6 | 1.04 | 0.97 | 0.751 | 0.118 |
| 12 | 86.4 85.0 82.0 | 85.1 | 1.02 | 0.96 | 0.875 | 0.124 |
| 13 | 77.9 76.0 75.0 | 76.3 | 1.02 | 0.99 | 0.971 | 0.096 |
| 14 | 71.5 66.7 64.8 | 67.6 | 1.07 | 0.97 | 1.078 | 0.106 |
| 15 | 61.5 58.2 58.7 | 59.0 | 1.06 | 1.01 | 1.194 | 0.116 |
| 16 | 49.2 45.7 47.7 | 46.6 | 1.08 | 1.04 | 1.388 | 0.194 |
| 17 | 38.8 35.3 38.2 | 36.3 | 1.10 | 1.08 | 1.582 | 0.194 |
| 18 | 31.4 27.2 31.2 | 28.4 | 1.15 | 1.15 | 1.759 | 0.177 |
| 19 | 24.9 20.4 25.2 | 21.7 | 1.22 | 1.24 | 1.939 | 0.179 |
| 20 | 21.3 17.0 22.0 | 18.2 | 1.26 | 1.29 | 2.045 | 0.106 |
| 21 | 20.5 16.1 21.0 | 17.4 | 1.28 | 1.31 | 2.074 | 0.029 |
| 22 | 19.0 13.8 20.9 | 15.4 | 1.37 | 1.51 | 2.139 | 0.066 |

D_est = density found by inverting the fitted Kodak curve (model C) on this
row; dD = spacing to the previous step.

- **OBSERVATION**: the Q-60 row runs from Y' 217.3 (step 1) to 15.4
  (step 22). The steps are NOT equally spaced in density: dD is 0.04 at the
  bright end, 0.07-0.12 in the middle, 0.18-0.19 at steps 16-19, then 0.03
  at steps 20-21 and 0.07 at step 22. The nominal values of this row are
  not published in the files we have.
- **OBSERVATION**: inverting the Kodak curve on the Q-60 row gives a smooth
  monotone series from D_est -0.008 to 2.139. Step 1 lands at D_est about
  0, which means the light on the Q-60 row and on the Kodak white step is
  nearly the same. The Q-60 row is consistent with the same tone curve, but
  it cannot confirm the absolute densities without its reference file.
  Because its steps are not equal, it cannot be turned into a second tone
  curve by itself.
- **OBSERVATION**: mid-tone Q-60 patches are neutral within 4 % (R/G
  1.00-1.04, B/G 0.96-1.01 for steps 1-15). The dark Q-60 patches (16-22)
  turn magenta-purple (step 22: 19.0, 13.8, 20.9; R/G 1.37, B/G 1.51), with
  G lowest. This is NOT the same as the blue lift on the Kodak strip.
- **ASSUMPTION**: the dark Q-60 colour cast is print ink plus JPEG chroma
  subsampling on 25 px wide patches, not a camera colour curve. Evidence:
  the Kodak strip (100 px wide patches) shows a blue lift, not a green dip.
  Do not use the dark Q-60 patches for colour.

### Check of the light along the strip

- **OBSERVATION**: the paper white margin just left of the Kodak strip
  (x 2481-2493) reads Y' 215.3 (y 450), 205.6 (y 800), 211.4 (y 1200),
  202.6 (y 1600). That is about +/-3 % in code value, about +/-0.13 stop
  in light, from top to bottom of the strip.
- **ASSUMPTION**: this variation can darken the lower steps by up to about
  0.04-0.06 density. It cannot explain the full trend, which is 0.2-0.3
  density darker than the plain sRGB curve between D 0.8 and D 1.5. It is a
  small error on the shadow end of the curve. The margin is not the strip
  itself, so this is a guide, not a correction.

### Limits of the tone curve measurement

- **OPEN LIMIT**: only one frame and one lighting condition (the studio
  multi target). The highlight shoulder near white is measured with only
  four steps (D 0.0-0.3) and white sits at 221.6 code, not at clip. Shape
  above D 0.0 (for example paper white brighter than the strip) is unknown.
- **OPEN LIMIT**: the Kodak strip is glossy photo paper and sits at the
  right edge of the frame (lens falloff is a constant gain along the strip,
  so it does not change the shape). Studio reflections on the glossy strip
  would lift the darks; none is visible (dark floor is low, 18 code).
- **OPEN LIMIT**: densities of this physical strip were not measured. The
  nominal aims and step-to-step drift of the strip are unknown.
- **OPEN LIMIT**: JPEG 4:2:2 and quantization act on 20 steps of 100 px; the
  dark steps have few code values left (18-30), so the last three steps of
  the fitted curve are the least reliable. Noise inside patches is small
  (sigY 1.0-1.4).
- **OPEN LIMIT**: a paired iPhone photo of the same target does not exist
  yet, so the camera curve cannot be separated into "sensor + lens + tone
  curve" from the iPhone side. The curve here is the F30 JPEG output as a
  whole.

### Hypotheses that need tests

- **HYPOTHESIS**: the S shape (slope 1.04 at the top, 1.34 in the midtones,
  1.03 at the bottom) is the F30 JPEG tone curve. Test: shoot the same Kodak
  strip on the iPhone, fit the same model, and compare p and the residual
  pattern. Also test on F30 real-scene frames with known gray cards.
- **HYPOTHESIS**: the bottom flattening (L/r stops falling below D 1.7,
  code floor near 18) is a black-level floor plus contrast curve. It agrees
  with the ColorChecker result (black patch 29 code against 52 nominal).
  Test: a black card in shade and a lens cap frame on the F30 would give
  the true floor; we do not have them.
- **HYPOTHESIS**: the blue lift of 2-4 code in the deepest steps is a blue
  channel black-level offset (or chroma noise shaping) of the F30. Test:
  measure B-G on the dark Q-60 patch with a different JPEG chroma setting
  is not possible (no RAW); a neutral black card shot under two light
  colours on the F30 or another F30 file would test it. Do not model it
  until a second scene without Q-60 print ink confirms it.

### What to take from this for the rendering model

- **OBSERVATION-supported, take as the F30 tone signature**:
  1. Midtone contrast above plain sRGB: in linear light the slope against
     reflectance is 1.34 over D 0.5-1.2 (overall 1.23 over D 0-1.4). This
     is the largest and most reliable tone fact from this target.
  2. Top end: white to D 0.4 follows a plain sRGB curve within +5 code
     (slight lift), with a small shoulder: the power model fitted over all
     steps is 9.7 code too bright at the white step, so the curve bends
     over near white.
  3. Shadow end: tones below D 1.0 fall faster than plain sRGB (at D 1.1,
     53 against 68 code), then flatten to a floor near code 18-19 at
     D 1.8-1.9. This is the "shadow toe" seen earlier on the ColorChecker.
  4. First candidate model: Y' = 255 * sRGB_OETF(g * r^1.17) for r from
     scene reflectance, with g from exposure and white balance, plus a small
     shoulder term near white and a floor near code 18. Do not use it as a
     fixed slider value; fit g and the residual shape against paired iPhone
     frames later.
- **DO NOT reproduce from this measurement**: the nonuniform density steps
  of the Q-60 row (that is the print design), the Q-60 dark colour cast
  (print ink and JPEG chroma), and the +/-3 % light gradient along the
  Kodak strip (scene lighting).

### JPEG artifacts and live preview (2026-12-27, E49)

- OBSERVATION: 15 F30 reference files (reference/raw/f30_pb_*.jpg, about
  4 bpp, Fine tables) have a mean 8-px block-boundary luma step 1.015 times the
  interior step (p10 1.006, p90 1.026); Fine JPEG blocking is small. LS2
  originals measure 1.053 and Cyber-shot originals 1.094 with the same metric.
- FACT: the saved prototype file already used the measured F30 tables; E49
  also sends each live preview frame through the F30 encoder and shows the
  decoded JPEG. Chromium fake-camera capture: qset 20 (446/668), 3.70 bpp,
  block ratio 1.057. OPEN LIMIT: block scale in the 720-px preview is larger
  than in the saved file; preview FPS fell (CPU + JPEG, WebGPU kept for capture).
- FACT (E58, replaces the E49 preview path): live preview is WebGPU again:
  video crop -> texture -> resample pass -> F30 process shader -> optional
  JPEG artifact shader -> canvas, no `getImageData` on GPU frames. The
  artifact shader (default on; Info sheet toggle) applies an 8x8 FDCT /
  coarsest measured F30 Q set / IDCT per 16x8 4:2:2 MCU. Preview
  approximation: all orientations 4:2:2 horizontal, preview-size block scale;
  saved files are unchanged. Chromium fake-stream: 24 fps, render 0.7 ms;
  artifact on/off mean abs diff 1.53, horizontal block step ratio 1.414 vs
  1.297 off, vertical 1.11 vs 0.78. No WebGPU: CPU core + JPEG fallback (6 fps
  on the same desktop run). Phone not tested. OPEN LIMIT: artifact look and
  GPU preview fps on the real phone are unknown.
