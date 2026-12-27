# Sony Cyber-shot image science (CCD compact era)

Date: 2026-12-27. Profile: `prototype/cybershot-core.js` v2.0, refit to
measured DSC-W80 / DSC-H3 files. Report: `experiments/cyber_measure.txt`
(`tools/cyber_measure.py`). EXIF/JPEG check: `experiments/cyber_exif_check.txt`
(`tools/check_cyber_exif.py`).

Status: **measured profile**. 77 original files plus 98 chart files were
measured; the core uses the measured values listed below. Limits are listed
at the end.

## Sources

- 77 original camera JPEGs from the DPReview sample galleries (gallery
  2567530732 DSC-W80: 37 files; gallery 5930212924 DSC-H3: 40 files), local
  copy `reference/cyber/raw/dp_*.jpg`. All: Make SONY, Model DSC-W80 or
  DSC-H3, ExifVersion 0221, native size 3072x2304 / 3264x2448, baseline
  SOF0, 4:2:2 horizontal, no JFIF APP0, no DRI, one DHT segment (standard
  Huffman), no Software tag in IFD0.
- 98 Imaging Resource full-resolution files, local copy
  `reference/cyber/charts/*.JPG` (multi target, ColorChecker, Kodak gray
  strip, SLI ISO 100-3200 series, SLCOL NATURAL/VIVID/BNW/SEPIA, white
  balance series, macros). IR re-saved these files: **progressive SOF2, no
  camera EXIF, DQT all 5**. They are used for pixel content only (tone,
  colour, modes, noise, sharpening), never for EXIF or JPEG tables.
- Published reviews (DPReview W80/H3, Imaging Resource H3) for background
  only; the core no longer uses review numbers.
- Reference files stay local: not embedded, deployed or redistributed.

## Measured facts

### JPEG and EXIF (77 originals)

- FACT: baseline SOF0 in all 77 files; 4:2:2 horizontal (Y 2x1, Cb/Cr 1x1)
  in all 77; no APP0 JFIF; no DRI and no restart markers; one DHT segment
  (418 bytes = four standard Annex K tables); segment order APP1 Exif,
  DQT (132 bytes), DHT, SOF0, SOS.
- FACT: 13 unique quantisation table pairs (stored zigzag order). Y table
  sums 221, 292, 369, 441, 518, 592, 667, 736, 814, 884, 961, 1109, 1251;
  chroma sums 333, 443, 558, 668, 779, 891, 999, 1110, 1223, 1332, 1444,
  1666, 1888. They form a Sony library scaled in steps 1, 4/3, 5/3, 2, 7/3,
  8/3, 3, 10/3, 11/3, 4, 13/3, 5, 17/3.
- FACT: bits/pixel 1.64-3.36, mean 2.38, median 2.36. The camera picks the
  table per photo; files with every table pair stay in a roughly 1.6-2.9 MB
  range.
- FACT: ExifVersion 0221, Make SONY, Model DSC-W80 / DSC-H3. The prototype
  adds Software "KC7 emulation - Cyber-shot prototype" and an sRGB ICC profile.

### Tone curve (Kodak gray strip, multi target)

- OBSERVATION: 20 steps, W80 and H3, each strip white step mapped to 255
  (W80 gain 1.101, H3 1.052). Mean table:
  255.0, 236.0, 216.3, 196.4, 181.1, 159.7, 145.1, 128.1, 112.1, 99.3,
  83.2, 68.8, 58.9, 50.1, 43.4, 36.4, 31.3, 26.7, 23.4, 22.7 for
  reflectance 1.0 down to 0.01259.
- OBSERVATION: strong S-curve: upper mid-tones brighter than sRGB (181 at
  40 % reflectance vs 168), shadows crushed (68.8 at 7.9 % vs 80; 36.4 at
  3.2 % vs 51). Steepness is similar in both cameras.
- OBSERVATION: shadow slope in linear light below the last step: output
  linear = 0.668 x reflectance (steps 15-19). The core continues this to
  zero light (no floor).

### Colour and white balance (ColorChecker, multi target)

- OBSERVATION: mean W80+H3 chroma change and Lab hue turn against the
  published sRGB reference: red +37.5 %/+8.2 deg; moderate red +23.3 %/
  +2.5; orange +15.6 %/+4.4; orange yellow +11.3 %/+4.5; yellow +3.8 %/
  +1.4; yellow green -0.6 %/-1.3; foliage +16.4 %/-3.3; green -6.7 %/+4.7;
  bluish green -12.4 %/+26.7; cyan +30.0 %/+24.7; blue sky +34.6 %/+1.1;
  blue +17.8 %/-3.2; purplish blue +18.8 %/-4.3; blue flower +7.0 %/-1.6;
  purple +17.7 %/+0.2; magenta +9.3 %/+0.7; dark skin +40.8 %/-2.8;
  light skin +4.8 %/-11.2 (toward red). The two cameras agree in sign on
  every patch.
- OBSERVATION: silhouette lightness. Saturated blue/purple/cyan/magenta
  patches sit above the reference L* (blue +5.5, cyan +8.2, magenta +6.8,
  purplish blue +8.2, blue flower +6.6) while the W80/H3 tone table alone
  lands below; the core adds a measured hue-band L* lift (up to 11 at blue).
- OBSERVATION: cool neutrals that get cooler toward black: white B/G 1.009,
  neutral 8 1.031, 6.5 1.037, 5 1.056, 3.5 1.105, black about 1.10; R/G
  0.98-1.02 (W80 0.976 at neutral 5, H3 1.058 in the noisy black patch).
  This is a shadow tint, not a global WB error.

### Colour modes (SLCOL, mini ColorChecker in the still life)

- OBSERVATION: the W80/H3 Color Mode menu has Normal, Vivid, Sepia, B&W.
  Vivid vs Natural: chroma x1.27 (W80) and x1.35 (H3), mean 1.31, sd
  0.15-0.16, plus contrast in linear light (black L* 14 -> 6, neutral 3.5
  34 -> 24, neutral 5 52 -> 48, white 95 -> 93). An early linear fit
  (contrast 1.09 around 0.68, gain 0.91) clipped linear values below 0.056
  to zero; E57 replaced it with a monotone soft-toe cubic through these
  anchors.
- OBSERVATION: B&W is exactly Rec.601 luma of the Natural image (channel
  gap 0.00, mean luma miss 0.4 code W80 / 0.2 H3). Sepia is that luma plus
  R +22.0 / G -6.5 / B -20.6 (W80) and R +20.3 / G -8.5 / B -22.5 (H3).

### Noise (SLI ISO series, flat 64x64 blocks, high-pass sigma)

- OBSERVATION: mean W80+H3 luma sigma (dark / mid / bright):
  ISO 100 0.46 / 0.49 / 0.19; 200 0.53 / 0.56 / 0.40; 400 0.81 / 0.94 /
  0.68; 800 1.86 / 1.65 / 1.11; 1600 2.77 / 1.83 / 1.22; 3200 4.64 / 1.88
  / 1.13. Mid-tone chroma sigma 0.51 / 0.76 / 0.95 / 0.63 / 0.48 / 0.93.
- OBSERVATION: shadow noise rises fast with ISO (x9 from 100 to 3200),
  mid and bright tones flatten above ISO 800 (noise reduction holds them
  at about 1.9 and 1.1 code).

### Base image quality (77 originals, experiments/cyber_measure.txt section 8)

- OBSERVATION: the mean luma step across 8-px block boundaries is 1.094 times
  the mean step inside the blocks (median; p10 1.055, p90 1.151, range
  1.034-1.254); block excess 0.36 codes median. W80 median 1.082, H3 1.098.
  The blocking ratio is highest in low-detail scenes (fine-table files
  1.15-1.20). The same metric gives F30 originals 1.015 (15 pb files) and LS2
  originals 1.053 (79 files; LS2 Standard JPEG 1.104-1.205). So the measured
  Cyber-shot "low quality" includes clear 8-px block structure at about
  2.4 bpp, more blocky than F30 Fine / LS2 Fine.
- OBSERVATION: a 17-file sample of decoded originals re-encoded by the
  prototype at its chosen measured tables lands at 2.32-2.69 bpp and block
  ratio 0.98-1.18, the same band. A Chromium fake-camera capture gave 2.34 bpp
  and block ratio 1.090.

### Sharpening and lens (multi target)

- OBSERVATION: black bar edge, 10-90 % rise 2.39 px (W80) / 1.89 px (H3)
  = 2.14 px mean at 3072 px; white overshoot +4.3 % / +2.8 %; dark ring
  4.1 % / 9.0 %. Clearly a sharpened edge, but less halo than the old
  hypothesis.
- OBSERVATION: white paper falloff with radius on the multi target: W80
  about 4-7 % at the frame edge and corner, H3 flat. Part of this can be
  lighting unevenness, so the core applies a mild 5 % vignette at r^2.
- NOT MEASURED: blur growth above ISO 100 (no stable straight edge in the
  SLI ISO series), purple fringing, distortion, corner softness.

## Core model (prototype/cybershot-core.js v2.0)

1. sRGB to linear; WB gains R 1.001, G 1.0, B 1.009.
2. Optical / NR blur (base sigma 1.00 px at 3072 px ISO 100, growing with
   ISO: 1.05-1.55 HYPOTHESIS) plus corner blur 0.60 px from 35 % radius.
3. Standard colour bands in Lab LCh from the measured table, with skin
   hue 50 handled by L* (dark vs light), muted-blue reduction, measured
   L* lift for blue/cyan/magenta ranges; Vivid multiplies chroma x1.31.
4. Measured tone curve on linear luma (k = output linear / input linear,
   table of 4097 steps). Vivid adds a monotone cubic tone curve (PCHIP) in
   linear light through the measured neutral anchors (L* 14 -> 6, 34 -> 24,
   52 -> 48, 95 -> 93; 1 -> 0.936) with a smooth soft toe and no zero
   crossing (E57).
5. Encode to sRGB codes; near-neutral pixels get the measured B/G ratio
   for their code (shadow tint). B&W = Rec.601 luma; Sepia = luma + R 21.3,
   G -7.5, B -21.6.
6. Unsharp mask on luma (sigma 1.60 px at 3072 px, amount 0.55), vignette
   5 % at r^2, ISO noise on output codes with measured tone weights
   (y = 0.49-1.88, c = 0.51-0.93, sh/hi weights per ISO), strength blend.
7. Live preview passes each rendered preview frame through the same encoder at
   preview size (up to 720 px) and shows the decoded JPEG (E49). The 8-px
   blocks are about 2.8x larger relative to the frame than in the 2048-px
   saved file (OPEN LIMIT).
8. JPEG encoder: measured 13-pair table library, 4:2:2 horizontal,
   baseline SOF0, one DQT, one DHT (standard Huffman), no DRI, no APP0;
   EXIF 0221 SONY / DSC-W80 / prototype software; sRGB ICC added; table
   choice = finest measured set inside 2.50 bpp.

## Checks

- `node tools/cybershot_core_check.js` (54 checks): measured tone table
  (max miss 1.65 codes, mean 0.76), colour bands (mean chroma miss 4.6 %,
  mean hue miss 0.4 deg), WB B/G within 0.003, four modes, noise at ISO
  100-3200 vs measured blocks, sharpening rise 1.85 px and overshoot
  4.5 %, vignette 7 codes, JPEG layout/tables/EXIF/sums, qset override.
- `node tools/camera_profiles_check.js` (40 checks): three cores, metadata,
  isolation, framing, wiring.
- `python3 tools/check_cyber_exif.py`: 77/77 originals OK, 98 chart files
  counted (progressive, no EXIF).
- `python3 tools/cyber_measure.py`: regenerates experiments/cyber_measure.txt.
- Chromium fake-camera test (see experiment log E48): preview and capture
  with the cyber profile, JPEG decoded by Pillow.

## Open limits

- Chart pixels come from IR re-saved files (progressive, flat DQT all 5,
  no camera EXIF). They keep the camera's rendered pixels but not its
  original compression; tone/colour/noise/sharpening are measured after
  IR's re-save. EXIF and JPEG tables come only from the 77 DPReview files.
- The camera's table-choice rule is not reproduced: a 2.50 bpp budget
  matches the exact table in 10/26 fit files and is within one set in
  15/26. Other factors (scene, ISO) may drive it.
- Blue, purple and purplish blue chroma still miss by 3-9 % after sRGB
  gamut limits; dark skin misses by 7 %.
- Blur growth with ISO, portrait sampling (no portrait originals),
  purple fringing, lens distortion, flash, scene modes, WB presets and the
  exact BIONZ noise-reduction algorithm are not modelled.
- No paired Cyber-shot/iPhone photo exists; the input is the phone's
  processed sRGB frame, not RAW.
- E58 live preview, JPEG artifact shader and capture worker encode were
  checked in desktop Chromium only (fake stream 25 fps GPU preview, worker
  encode with correct SONY EXIF); not run on a real iPhone (no phone
  connected), so profile fps, artifact look and worker time on iOS Safari
  are unknown.
