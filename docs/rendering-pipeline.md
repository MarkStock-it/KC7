# Rendering pipeline

Each processing stage in order: input, operation, color space, output, cost.
Keep this in step with the code.

## Entries

### 2026-12-25: browser prototype camera (`prototype/f30-camera.html`)

This is a prototype only. It runs in the browser (local Chromium, or Safari on
the iPhone once served over HTTPS). It is not the native AVFoundation app:
Xcode is not installed on this machine, so the iOS build cannot be made or
tested here yet.

Input: a live camera frame (`getUserMedia`, environment camera preferred) or a
photo picked with the file / phone camera button. The input is an already
processed sRGB image, not RAW (**OPEN LIMIT**).

| stage | operation | where | basis |
| --- | --- | --- | --- |
| 0. Framing | centre crop to the F30 wide end: 4:3 frame (landscape) or 3:4 frame (portrait, when the source is taller than wide), centre 2/3 of it (36 mm equivalent against the 24 mm iPhone main lens); the preview screen box follows the crop shape; saved file keeps the orientation (4:2:2 landscape / 4:2:0 portrait), long side up to 2048 px | sRGB input | **FACT**: F30 lens 8 mm on 1/1.7" sensor = 36 mm equivalent, files 2848x2136 landscape and 2136x2848 portrait (4:3); iPhone 17 Pro Max main camera 24 mm equivalent; **ASSUMPTION**: phone main lens is the input and its frame is not cropped by the user; portrait orientation kept since rev -r (was always landscape before: portrait sources lost top and bottom and the 4:2:0 path never ran) |
| 1. Blur at high ISO | gaussian on R, G, B; sigma 0.55 px at ISO 1600, 1.1 px at 3200 at the 2048 px long-side capture size, scaled with the image long side (720 px preview: 0.19 px and 0.39 px); none at 100-800 | linear RGB | **OBSERVATION**: label detail -29 % at 3200; radius is a **HYPOTHESIS**; size scaling since rev -s so the preview and the saved photo get the same blur relative to the frame (before, the 720 px preview had 2.8x the relative blur of the 2048 px capture) |
| 2. Colour | Lab LCh (D65) from linear RGB, runs before the tone curve (camera order); chroma weight clamp((C-6)/8) so neutrals skip; smooth Gaussian bands from both ColorChecker charts: red hue 27.5 (width 16) chroma x1.26, hue +5.5 deg; yellow hue 94 (12) chroma x0.90, hue +1.5 deg; orange hue 63.4 (10) chroma +5 %; warm-yellow hue 80 (15) hue +2 deg; dark warm hue 49.2 (6) when L*<50: chroma +40 %, hue -2.5 deg; light skin hue 51 (7) when L*>48: hue -4 deg; purple/magenta hue 330 (20) chroma +6 %, hue +6 deg; bluish green hue 177 (9) chroma -8 %, hue +10 deg; cyan hue 230 (14) chroma +6 %, hue +10 deg. Chroma limited to the sRGB gamut by 10-step bisection. | linear light | **OBSERVATION**: two charts, `experiments/prototype_validation.txt` section 2 and 10; a band is used only where both charts agree on sign |
| 3. Tone curve | the measured white step (221.6) maps to code 255 with GAIN 255 / 221.6, so input white reaches 251+ and clips; linear luma Y -> section from the measured Kodak Gray Scale table (20 points, code 17.8-221.6, log interpolation); below the darkest step (reflectance 0.01259, code 17.8) continue the measured shadow slope in linear light (L ~ r^1.03) to zero light, so zero light maps to code 0 (rev -r); above the white step: hard clip to 255; after the tone gain, if any channel is above linear 1.0 all three channels scale by 1/max (hue-preserving highlight clip, E56). The table applies in full to all colours (no saturation gate): saturated colours get the same gain as neutral greys | linear light, luma ratio applied to R, G, B | **OBSERVATION**: Kodak Gray Scale, midtone slope 1.34 in linear light (D 0.5-1.2), power p = 1.17; bright scenes clip hard (6-15 % of pixels >= 251 in 3 daylight files); white step -> 255 with GAIN 255 / 221.6 is an **ASSUMPTION** (exposure choice, kept in Phase 2 / E56; the studio white step sits at 221.6); charts show F30 colour patches at or above reference L*, while the table alone darkens red 41.3 -> 35.6 and dark skin 38.0 -> 30.9; the saturation gate that hid this was removed in Phase 2 (E56) |
| 5. Shadow tint | after the tone curve, near-neutral pixels (code spread <= 8, fading out to 20) below code 100: R/G set to 1.01 below code 80, B/G set to target 1.18 at code <= 20, falling 0.003 per code to 1.12 at 40, 1.06 at 60, 1.00 at 80; blended by the spread weight | 8-bit code values | **OBSERVATION**: F30 dark neutrals R/G 1.00-1.02 and B/G 1.14-1.21 at code 18-29, 1.10-1.14 at 34-46, ~1.05 at 63, 1.00-1.02 above 80 (Kodak Gray Scale, both ColorChecker charts, low-light files); setting the ratios also corrects a warm shadow cast like camera white balance |
| 6. ISO noise | luma: white gaussian noise per pixel. Chroma: two gaussian fields on a coarse grid, interpolated bilinearly into soft blobs; cell = max(1, round(4 x long side / 2048)) px (4 px at the 2048 px capture, 1 px at 720 px preview); node values scaled by 1/mean((1-f)^2 + f^2) so the field keeps unit sigma. Target sigma before save: sigmaY = 1.05 + y*wL(code), sigmaC = 0.95 + c*wC(code) with y = 0.10 / 0.06 / 0.35 / 1.00 / 1.68 / 3.45 and c = 0.08 / 0.10 / 0.44 / 0.69 / 0.49 / 1.68 (ISO 100..3200). wL: 1 to code 85, 0.60 at 131, 0.25 at 182, 0.08 at 220, 0.05 at 249+; wC: 1 to code 90, 0.45 at 131 rising to 0.55 at 280+ | 8-bit code values after the tone curve | **OBSERVATION**: mini-chart flat patches and still-life SLI series, table in `experiments/prototype_validation.txt` section 3; the 1.05 / 0.95 floors are the measured bright flat-patch noise. Chroma blob shape since rev -t (E22): white per-pixel chroma noise was crushed by the F30 JPEG (saved sigma 0.09-0.16 of input at typical photo table sets), 4 px blobs survive (saved 0.98-1.14 of input); saved-file chroma miss against the F30 targets 0.18-0.40 code, was 0.85-1.05 (`experiments/noise_roundtrip.txt`). **ASSUMPTION**: blob shape and cell size (the F30 chroma noise was measured as flat-patch sigma only) |
| 7. Strength blend | result mixed with the original input pixel, slider 0-100 %, default 100 % | 8-bit sRGB | comparison control only |
| 8. JPEG export | in-page baseline JPEG encoder (`F30.encodeJPEG`): APP1 basic EXIF right after SOI (Make FUJIFILM, Model FinePix F30, Software "KC7 emulation - F30 prototype", DateTime / DateTimeOriginal / DateTimeDigitized from the capture time in local time, ExifVersion 0220, ISOSpeedRatings = selected ISO, ColorSpace 1 = sRGB; 244-byte segment, rev -u); JFIF 1.01 APP0; APP2 sRGB ICC profile (588-byte littleCMS built-in sRGB, marker "ICC_PROFILE\0", one chunk, rev -t); RGB -> YCbCr full range; chroma by 2x1 (landscape) or 2x2 (portrait) box average; 8x8 FDCT; 4:2:2 landscape (Y table 0, chroma tables 1 and 2 with equal values) or 4:2:0 portrait (Y 0, chroma 1); DRI 4 MCUs; the four standard Annex K Huffman tables; restart marker every 4 MCUs; quantisation by one of the 20 measured F30 (luma, chroma) table pairs (zigzag order, `F30.Q`); set = finest whose estimated file stays within 4.2 bits per pixel (cost on every 4th MCU for images of 600 MCUs or more, DC on every MCU); filename `f30_proto_iso<ISO>_look<%%>_<timestamp>.jpg` | YCbCr 4:2:2 / 4:2:0 + JPEG | **FACT**: F30 files are baseline JPEG with the standard Huffman tables, DRI 4 in 20 of 25 files, 4:2:2 landscape / 4:2:0 portrait, 20 measured (luma, chroma) table pairs (luma sum 68-446), Fine files 2.83-3.25 MB at 6 MP = 3.72-4.27 bits per pixel (`experiments/f30_jpeg_encoder_audit.txt` section 1); F30 files carry no ICC profile and no EXIF ColorSpace tag (E20); they do carry APP1 Exif right after SOI with Make FUJIFILM, Model FinePix F30 and Software "Digital Camera FinePix F30 Ver1.00". **OBSERVATION**: iOS Files listed a saved page photo as "Display P3" when the file had no profile (E20), so the page now writes an sRGB profile: Pillow/ImageCms reads it as "sRGB built-in", decoded pixels unchanged, file +~600 B (E23). **OBSERVATION** (rev -u): the page now writes basic EXIF in APP1 right after SOI: date (local time), selected ISO, Make FUJIFILM, Model FinePix F30, Software "KC7 emulation - F30 prototype" and ColorSpace 1; Pillow reads all fields back; file +244 B (E25). **HYPOTHESIS**: the camera picks the finest library set that fits a size target, approximated by 4.2 bits per pixel; **ASSUMPTION**: 2x1 / 2x2 box chroma average; **OPEN LIMIT**: F30 rounding and DCT are not replicated, the EXIF is basic (no exposure, lens or orientation fields; Software marks the file as a prototype output, not an original F30 file), DRI 4 is always used (5 files have none), the profile display and EXIF display in iOS Files/Photos and the E20 file rewrite were not checked on the real phone |

**Asumption on the shadow end (rev -r):** the curve below the darkest Kodak step is not measured. The extension uses the measured shadow slope 1.03 in linear light (D 1.2-1.8, `experiments/tone_curve.txt`). Reason: the old fixed floor (code 19 from zero light, with the blue shadow tint) did not match the dark F30 reference files `f30_pb_26` and `f30_pb_28` (median luma 10.4-10.5; 35.8-38.3 % of pixels at luma <= 8; OBSERVATION 2026-12-25). The measured table above the darkest step is unchanged.

Live preview runs at a reduced size (long side at most 720 px) at up to about
20 fps; a capture runs on the full camera frame (long side capped at 2048 px).
The viewfinder box now follows the camera aspect ratio, so a portrait phone
stream fills the width. The preview size is checked every frame, so turning
the phone from portrait to landscape swaps the preview and the capture shape
(4:2:0 portrait, 4:2:2 landscape). In phone landscape (height 560 px or less)
the page uses two columns: viewfinder on the left, controls and shutter on
the right, all on one screen (checked at 844 x 390 and 932 x 430). The colour tweak
runs on every pixel with linear-RGB channel spread above 0.0015, so cool colours are included and neutrals skip.
"Use photo" opens the phone menu (photo library / take photo / file) instead
of forcing the camera.

Checks that were run (2026-12-25, deployed page revisions
f30proto-prev-20261225-f and -h, full numbers in
`experiments/prototype_validation.txt`):
20 Kodak steps through the core within 0.92 code of the table with the 245
anchor; ColorChecker red chroma x1.26 and hue +5.5 deg, moderate red +3.3 deg,
yellow chroma -8.5 (relative -10 %) and hue +1.7 deg, neutrals 0; dark flat
(code 20-85) sigma luma 0.94 / 2.6 / 4.3 and chroma 0.88 / 2.0 / 2.6 at ISO
100 / 1600 / 3200; midtone code ~141 gives 2.72 luma at 3200; 1-px red/blue
checker R-G RMS 127.5 -> 82.1 (4:2:2) -> 55.2 (4:2:0); worst-case process
time 424 ms for 1024x768 on desktop Chromium. After the framing, anchor 255
and shadow lift change (revision -h): 20 Kodak steps within 0.76 code of the
255 anchor; grey ramp 0 -> 19, 60 -> 43, 128 -> 121, 240 -> 243, 250 -> 251,
255 -> 255; red chroma +12 % (Lab x1.26) and hue +4.5 deg, moderate red
+4.2 deg, yellow -8 % and +1.6 deg; dark neutral blue: code 20 -> 20,20,23
(B/G 1.15), code 43 -> 43,43,47 (B/G 1.09), code 61 -> B/G 1.05, code 87 ->
1.00; noise unchanged (code 20: 0.94 / 2.62 / 4.29 luma at ISO 100 / 1600 /
3200); crop checks 4032x3024 -> 2688x2016, 1920x1080 -> 960x720, portrait
1080x1920 -> 720x540; photo path end to end with a 1600x1200 test file:
result 1067x800, 4:2:2, 577 ms. The live camera path was not confirmed: the
browser showed its camera permission prompt and automation blocked until it
is answered. Real phone testing is done by the user.

After the colour, shadow and noise tune (revision
f30proto-prev-20261225-k, deployed preview checked at `?rev=12`, Node harness
`tools/f30_core_check.js`): colour mean abs miss over 14 chromatic
ColorChecker patches dC 5.71 -> 1.96, dh 4.29 -> 1.68; grey ramp unchanged;
warm dark input (23,21,20) -> (19,19,23) with R/G 1.01, B/G 1.18; noise mean
abs miss against the F30 mini-chart table 0.13-0.22 luma and 0.16-0.41
chroma at ISO 100-3200; 960x720 speed 503 ms worst case, 311 ms typical
chromatic frame at ISO 100 on desktop Chromium; fake 1280x960 camera stream
live preview 12 fps at 720x540. Not measured on the iPhone.

After the F30 JPEG encoder (revision `f30proto-prev-20261225-l`, tools
`tools/f30_jpeg_check.js` and `tools/f30_jpeg_verify.py`, log
`experiments/f30_jpeg_encoder_audit.txt`): all 20 embedded table sets match
the measured sums; four synthetic images (333x221, 256x256, 64x48, 240x320
portrait, plus one forced set) encode with the right size, 4:2:2 / 4:2:0
layer, quantisation tables and DRI 4, and Pillow decodes them (PSNR 20-41 dB;
MAD 0.42-1.17 code on the non-noise images). On 8 decoded F30 reference
photos re-encoded at native size the chosen set is 2.5 sets on average from
the camera's own set and the files are 3.81-4.20 bits per pixel against the
camera's 3.78-4.27; the input there is second-generation, which flatters the
encoder toward finer sets. Capture path on the dog attachment crop scaled to
2048x1536 in Node 24 (desktop): ISO 100 1,309,997 B 3.33 bpp set 3 (process
1363 ms + encode 592 ms), ISO 1600 1,548,899 B 3.94 bpp set 8 (1667 + 986),
ISO 3200 1,614,330 B 4.11 bpp set 17 (1785 + 1526). Hosted preview at
`?rev=13` (desktop Chromium): fake camera capture gives 853x640 4:2:2, set
3/20, 233,428 B, DQT 80/118/118, DRI 4, and the blob decodes; a synthetic
2048x1536 frame takes 1294 ms process + 992 ms encode. Not checked on the
iPhone.

Hosting (Freebuff Sites, preview environment):
`https://f30-prototype-camera-35azpj-preview.freebuff.site/` (site id in
`site/SITE_ID.txt`, manifest `deploy.json`, worker `site/worker.js`, local test
config `site/wrangler.toml`). Preview is published and served over HTTPS, so
Safari on the phone can use the live camera. Production was not published.

After the chroma-blob noise and the sRGB ICC profile (revision
`f30proto-prev-20261225-t-01`, preview checked at `?rev=20`, 2026-12-26):
saved-file noise through the F30 encoder, 2048x384, 3 reps per cell, mean abs
miss against the F30 mini-chart neutral targets, pre-JPEG Y 0.13-0.23 and C
0.16-0.40, saved JPEG Y 0.11-0.27 and C 0.18-0.40 (chroma was 0.85-1.05
before the blob change; `experiments/noise_roundtrip.txt`). The core check
(96x96 fields, cell 1) gives the same noise misses as before the change
(Y 0.14-0.23, C 0.21-0.41 in this run) and colour miss dC 1.96 / dh 1.68.
The JPEG gets an APP2 sRGB ICC chunk after JFIF; all 20 table sets and the
`f30_jpeg_verify.py` cases pass. Hosted page: keys process, encodeJPEG, Q,
ISO, curveCode, crop; 320x240 encode gives set 19/20, 74,370 B, 4:2:2, bytes
FF D8 FF E0 (JFIF 1.01) then FF E2 "ICC_PROFILE"; a fake 720x960 portrait
stream gives "F30 output · ISO 100 · look 100% · 480×640 · 4:2:0 · F30 Q set
1/20", 131,748 B, ICC found, SOF 2x2 / 1x1 / 1x1 sampling; no console
messages. Offline lab on two real photos (night yard, dog in a yard): outputs
and comparison sheets in `experiments/lab/`, numbers in
`experiments/lab/lab_run_rev_t.txt`. Open: sharpening is still not modelled
(edge measurement blocked), blue/green colour bands rejected (charts
conflict), lab sizes under 2048 px use chroma cell 1-2 instead of 4, and the
saved file on the real iPhone (ICC display in Files, Share/Save path) was not
checked.

After the basic EXIF segment (revision `-u`, preview checked at `?rev=21`,
2026-12-26, E25): the encoder writes an APP1 Exif segment right after SOI,
before APP0 JFIF and APP2 ICC, at the same place as the F30 files. Fields:
Make FUJIFILM, Model FinePix F30, Software "KC7 emulation - F30 prototype", DateTime,
ExifVersion 0220, DateTimeOriginal, DateTimeDigitized, ISOSpeedRatings
(selected ISO) and ColorSpace 1 (sRGB). No exposure fields are written. File
+244 B. `f30_jpeg_verify.py basic` PASS and `refs 8` unchanged in chosen sets
and bytes within the +244 B header; Pillow reads the EXIF back. Hosted page:
bytes start FF D8 FF E1 00 F4 "Exif\0\0" then FF E0 JFIF and FF E2 ICC; direct
320x240 encode with ISO 800 gives ISO tag 800; fake 720x960 portrait stream
with ISO 400 gives title "F30 output · ISO 400 · look 100% · 480×640 · 4:2:0 ·
F30 Q set 1/20", 141,927 B, EXIF ISO 400 and the capture date; no console
messages. Not checked: the saved file on the real iPhone (Files info panel
EXIF display, Share/Save rewrite).

-----------------------------------------------------------------------
Panasonic Lumix DMC-LS2 pipeline (`prototype/ls2-core.js`, profile v1.0)
-----------------------------------------------------------------------

The LS2 is a separate profile, not a filter on top of F30. The shared UI
passes the active camera's options to `LS2.process(img, opts)` and
`LS2.encodeJPEG(img, opts)`; no F30 measured value is used.

Process (in order):
1. Linearise sRGB input.
2. Optical/processing softness on linear RGB: gaussian sigma = ISO.blur x
   max(w,h)/2560 with ISO.blur 1.05 (ISO 80/100), 1.40 (200), 1.75 (400) px
   at the 2560 reference (edge rise 2.44 px measured; core 2.23 px at ISO 80
   in a 2048 frame). A wider blur (sqrt(blur^2 + 0.70^2)) is blended in from
   35 % of the half frame outward, weight 1 at the frame edge/corners
   (corner/edge rise measured 2.42-2.79 px vs 1.76 centre). No sharpening
   stage (measured overshoot 0.01-0.02).
3. Colour bands in Lab LCh: 13 measured hue bands (red 26.6 +20 %/+4 deg;
   moderate red 19.5 +5 %/-8 deg; orange 63.4 +13 %/+3 deg; orange-yellow
   79 +5 %/+4 deg; yellow hue +2.7 deg; yellow green 116.3 +6 %/-5.4 deg;
   green hue -3.7 deg; foliage 127.8 +35 %/-8.8 deg; bluish green 177.1
   -10 %/+15 deg; cyan 229.8 +16 %/+18 deg; blue 283 +30 %; purple 316
   +33 %/-3 deg; magenta 342.4 +23 %/-7.5 deg), gamut-limited to sRGB;
   neutrals skip the stage (no cast; no shadow tint, unlike F30). Natural /
   Vivid scale chroma here (0.88 / 1.17).
4. Natural linear lift 0.953 (measured L* -1.3).
5. Tone curve: measured Kodak table (white step 224.5 anchored to 255;
   values 224.5, 207.8, 190.4, 170.9, 156.1, 136.8, 123.5, 109.5, 94.9,
   83.5, 70.3, 58.6, 49.8, 43.0, 37.3, 31.6, 27.9, 24.1, 20.5, 19.9) on
   linear luma; shadow slope 1.03 to zero; hard clip.
6. Cool / Warm linear-light channel gains: Cool (0.730, 0.951, 1.340),
   Warm (1.161, 0.946, 0.645). If any channel is above linear 1.0, all three
   channels scale by 1/max (hue-preserving highlight clip, E56).
7. 8-bit sRGB encoding.
8. B&W = Rec.601 luma of the Standard image; Sepia = luma + (26.5, -9.5,
   -30.5), clipped.
9. ISO noise: luma sigma 0.90 + ISO.y x wY(code) (ISO.y 1.25/1.55/1.85/
   5.80 for 80/100/200/400; wY 1 at shadow to 0.03 at highlight); chroma
   sigma ISO.c x wC(code) x 0.75 (ISO.c 2.6/3.0/4.6/7.2; wC 1 to code 140,
   0.2 at 244); 4 px chroma blobs (1 px in preview). B&W/Sepia get luma
   noise only.
10. Look strength blends with the input.

ISO noise and detail parameters were tuned against saved-file measurements
(DB ISO series, PB flats, SLI; see research/lumix-ls2-image-science.md).
End-to-end noise table: experiments/ls2_noise_roundtrip.txt.

JPEG encoder (`LS2.encodeJPEG`): baseline DCT, no APP0; APP1 compact EXIF
(Make Panasonic, Model DMC-LS2, Software "KC7 emulation - LS2 prototype", DateTime,
ExifVersion 0220, DateTimeOriginal/Digitized, ISO, ColorSpace 1), APP2 sRGB
ICC (prototype addition; originals untagged). Landscape: one DQT segment
(130 payload, tables 0/1), SOF0 Y 2x1 (4:2:2 horizontal), one
DHT segment (416 payload, Annex K tables), DRI segment value 0, SOS
(selectors 00/11/11); no restart markers. Portrait: two DQT segments (65
payload each), SOF0 Y 1x2 (4:2:2 vertical), four single-table DHT segments
(29/179/29/179 payload), no DRI. Quantisation from 20 measured table pairs
(`LS2_Q`). Table choice: Fine = finest set that fits 4.10 bpp; Normal
(UI "Standard JPEG") = set 19, or set 20 if set 19 exceeds 2.0 bpp. On 79
decoded references: 46 exact sets, 68 within 2; 3/3 Normal exact.

Differences from F30 worth remembering: no shadow tint; 4:2:2 in both
orientations (F30 uses 4:2:0 portrait); DRI 0 landscape vs F30 DRI 4 with
restart markers; APP1 comes before APP2 ICC with no APP0 JFIF; screen
framing 24/35 vs 2/3; stronger chroma noise and softer base detail.

### 2026-12-27: WebGPU execution path (F30) and CPU fallback

- **FACT**: the rendering math is unchanged. The GPU compute shader in
  `prototype/f30-camera.html` mirrors the F30 stages in order: linearise
  (LIN table), optional high-ISO blur (2D gaussian on linear RGB, sigma
  `iso.blur x long side / 2048`, skipped below 0.05 px), Lab LCh colour
  bands (same `BAND_CF`/`BAND_HD` tables, skin weights, 10-step gamut
  bisection), tone curve (`TONE` table, all colours), hue-preserving highlight
  clip, 8-bit encode
  (`ENC` table), shadow tint, ISO noise (luma gaussian + chroma blob grid,
  cell size and curves as on CPU), strength blend. **OBSERVATION**: output
  equals the CPU core (mean abs diff 0-0.001 with noise off, max 1 where
  the gaussian blur runs in f32).
- **FACT**: the GPU FDCT pass reproduces `fdctBlock` (YCbCr from 8-bit
  output, 2x1 / 2x2 chroma average, 8x8 FDCT with the same `HDCT` table,
  padding clamp at the frame edge) and the core `encodeJPEG` accepts
  precomputed coefficients through `opts.dct`; quantisation-set choice,
  Huffman coding, restart markers, EXIF and ICC stay in the core. **OBSERVATION**:
  identical JPEG bytes to the CPU path on noise-free synthetic images (landscape
  4:2:2 and portrait 4:2:0).
- Noise on GPU: the noise values come from an integer hash RNG (Box-Muller on
  two hashed uniforms), so saved noise is statistically the same but not
  bit-identical to `Math.random`.
- Fallback: no `navigator.gpu`, no adapter, shader error, device loss or any
  runtime error sets `state.ok = false` and the page returns to the CPU
  core. The debug state reports `renderer` (`webgpu`/`cpu`) and
  `gpu.describe()`.
- Original preview path (E45-E49; replaced by the E58 path below): crop
  drawn to a 2D canvas, `copyExternalImageToTexture`, compute pass writes the
  WebGPU canvas texture (`rgba8unorm`). Capture path: `writeTexture` from the
  capture canvas, compute to a storage buffer and texture, FDCT, coefficient
  readback, CPU Huffman. E55 adds the same split (GPU process + FDCT, CPU
  Huffman with the core encoder and `opts.dct`) for the LS2 and Cyber-shot
  cores in `prototype/compact-gpu.js`. E58 (below) replaces the old preview
  path: all three cameras use WebGPU live preview plus an optional JPEG
  artifact shader, and capture Huffman encoding runs in `encode-worker.js`
  with a main-thread fallback.

### 2026-12-27: live preview source and frame pacing (E45)

- **FACT**: the GPU preview shader is unchanged; only the way the frame
  reaches it changed. `createImageBitmap(video, crop, {resizeWidth,
  resizeHeight, resizeQuality:'medium'})` crops and scales the camera frame
  in one browser call, then `copyExternalImageToTexture` uploads the bitmap.
  **OBSERVATION** (Chromium, 4K fake stream): 5.2 ms per frame vs 23.8 ms for
  a 2D canvas `drawImage` crop + upload. If the call rejects or returns the
  wrong size, the 2D canvas crop path is used (verified: 30 fps continues on
  the fallback).
- Frame pacing: `requestVideoFrameCallback` (Safari/iOS 15.4+) marks new
  camera frames; the loop skips frames that carry no new camera image. If the
  API is missing or silent for 700 ms, the timer gate is used (33 ms GPU,
  50 ms CPU). CPU preview (no WebGPU) renders at half size (360x270) and
  scales up on the 720x540 view; capture is unaffected.
- `F30GPU` caches the input texture view and parameter array. The debug state
  reports `livePerf` (`fps`, `renderer`, `drawMs`, `renderMs`, `frameGapMs`,
  `videoFps`).

### 2026-12-27: CPU preview write-back fix (E46)

- **OBSERVATION**: the E45 half-size CPU preview dropped
  `pctx.putImageData(img, 0, 0)` after `cam.core.process(img, ...)`, so the
  view showed the raw video crop for every LS2 mode and the F30 CPU fallback.
  **Fix**: write the processed `ImageData` back to `pcanvas` before scaling it
  onto the view. `sizeView()` no longer resizes `pcanvas` each frame (the CPU
  preview path sizes it to half size). The GPU preview path is unchanged.

## Sony Cyber-shot pipeline (`prototype/cybershot-core.js`, profile v2.0)

Separate profile; shares no value with F30 or LS2. Refit to measured DSC-W80
and DSC-H3 files (research/cybershot-image-science.md, experiments/cyber_measure.txt).

1. sRGB to linear; WB gains R 1.001, G 1.0, B 1.009.
2. Optical / NR blur (base sigma 1.00 px at 3072 px long side at ISO 100;
   ISO growth 1.05-1.55 is a hypothesis) plus corner blur 0.60 px fading in
   from 35 % radius.
3. Standard colour bands in Lab LCh (measured W80+H3): red +37.5 %/+8.2 deg,
   orange +15.6 %/+4.4, cyan +30 %/+24.7, bluish green -12.4 %/+26.7, blue
   sky +34.6 %/+1.1, blues +18 %/-3.5, purple +17.7, magenta +9.3, foliage
   +16.4 %/-3.3, green -6.7 %/+4.7, yellow, yellow green; skin hue 50 by L*
   (dark +40.8 %/-2.8 deg, light +4.8 %/-11.2 deg); muted-blue reduction;
   measured L* lift on blue, cyan, purple, magenta ranges. Vivid x1.31 chroma.
4. Measured 20-step Kodak tone table (mean W80+H3, white step -> 255) applied
   as linear-luma gain; below the last step the shadow slope 0.668 carries to
   zero. Vivid adds a monotone cubic tone curve in linear light through the
   measured neutral anchors (L* 14 -> 6, 34 -> 24, 52 -> 48, 95 -> 93; 1 ->
   0.936) with a smooth soft toe and no zero crossing (E57). The earlier
   linear contrast+gain line (1.09 around 0.68, gain 0.91) clipped linear
   values below 0.056 to zero and was removed.
5. If any channel is above linear 1.0 after the tone gain (and Vivid curve),
   all three channels scale by 1/max (hue-preserving highlight clip, E56). Then
   sRGB encode; near-neutral shadow tint sets measured B/G by code (1.009 at
   white, 1.031/1.037/1.056/1.105 for neutrals 8-3.5). B&W = Rec.601 luma;
   Sepia = luma + R 21.3, G -7.5, B -21.6.
6. Unsharp mask on luma (sigma 1.60 px at 3072 px, amount 0.55), vignette
   1 - 0.05 r^2, ISO noise on output codes with measured per-ISO mid luma
   sigma 0.49-1.88, chroma 0.51-0.93 and dark/bright weights, strength blend.
7. JPEG: baseline SOF0, 4:2:2 horizontal always (MCU 16x8), 13 measured
   quantisation pairs, finest pair inside 2.50 bpp, one DQT and one DHT
   segment (standard Huffman), no DRI, no JFIF APP0, segment order APP1,
   APP2 (ICC, prototype addition), DQT, DHT, SOF0, SOS; compact EXIF 0221
   (SONY, DSC-W80, Software "KC7 emulation - Cyber-shot prototype"). Pillow decodes output
   (4:2:2, ICC, EXIF SONY/DSC-W80).

### 2026-12-27: JPEG-compressed live preview and base JPEG quality (E49)

- **FACT**: the saved file was already the camera JPEG (measured tables, measured
  sampling, measured layout). The live viewfinder did not pass through any
  compression; it showed the core output directly on the 2D canvas.
- **FACT (base quality, experiments/cyber_measure.txt section 8)**: on the 77
  Cyber-shot originals the mean luma step across 8-px block boundaries is
  1.094x the step inside blocks (p10 1.055, p90 1.151; block excess 0.359 codes
  median). W80 1.082, H3 1.098. Same metric: F30 originals 1.015 (p10 1.006,
  p90 1.026), LS2 originals 1.053 (p10 1.028, p90 1.093); LS2 Standard JPEG
  files 1.104-1.205. The Cyber-shot base files are visibly more blocky.
- **Change** (`prototype/f30-camera.html` loop): each preview frame now goes
  video -> half-size core.process -> upscale to preview size (long side up to
  720 px) -> active camera `encodeJPEG` with its measured tables, sampling and
  layout -> decode through `createImageBitmap(Blob)` -> draw on the view.
  One encode/decode in flight; while busy the last decoded preview stays up.
  Compare hold still shows the unprocessed input. The F30 WebGPU engine stays
  in use for capture (capture output and bytes unchanged); the live preview
  runs the CPU core + JPEG for all three cameras, so `livePerf.renderer` is
  `cpu` and debug `variables.preview` is `jpeg`.
- **OBSERVATION** (Chromium 1260, M-series, detailed fake feed, viewport
  900x1100): compressed preview 4-7 fps (cyber 4, F30 5, LS2 7 fps; draw
  50-72 ms, render 130-215 ms). Before, CPU preview ran without JPEG.
- **OBSERVATION** (same run, saved files): cyber standard qset 12
  (1251/1888), 2.34 bpp, block ratio 1.090; F30 qset 20 (446/668), 3.70 bpp,
  ratio 1.057; LS2 Standard JPEG qset 20 (1896/2994), 1.72 bpp, ratio 1.180;
  LS2 Fine qset 8 (400/615), 4.03 bpp, ratio 1.029. Re-encoded reference
  samples with the Cyber-shot encoder (17 files) gave 2.32-2.69 bpp and block
  ratio 0.98-1.18, the measured band.
- **OPEN LIMIT**: the preview compresses at preview size, so its 8-px blocks are
  about 2.8x larger relative to the frame than in the 2048-px saved file. The
  saved file remains the measured reference output. The preview frame rate is
  lower than the old WebGPU preview; partially checked on a real iPhone (E51):
  12 fps in F30 and LS2, preview block ratio on the phone not measured.
- **FACT (E50)**: the preview and capture paths read the active camera
  settings each frame: picture mode (LS2 seven modes, Cyber-shot four modes),
  LS2 JPEG quality (Fine follows the finest table inside 4.1 bpp; Standard
  JPEG uses the two coarsest measured pairs), ISO and look strength all feed
  the process and encode calls. Chromium check of 17 setting states: every
  preview showed JPEG block structure (block ratio 1.094-1.177) and every
  saved file used the camera's measured tables for that setting. No code
  change was needed; `tools/camera_profiles_check.js` now asserts that the
  preview loop passes `cam.processOpts` and `cam.encodeOpts`.
- **OBSERVATION (E51, real iPhone 17 Pro Max, iOS 18.7 / Safari 27.2):** the
  compressed preview ran at 12 fps (720x540; livePerf renderer cpu, draw
  56.4 ms, render 84.5 ms, frame gap 97.4 ms), and the FPS counter only rises
  after a decoded JPEG frame is drawn. F30 ISO 100 saved capture: 2048x1536,
  qset 8/20 (115/170), 4:2:2, DRI 4, 4.02 bpp, 527 ms. LS2 Standard + JPEG
  Standard saved capture: 2048x1536, qset 19/20 (716/1114), 4:2:2 horizontal,
  DRI 0, 1.34 bpp, 862 ms, file check EXIF correct. Still not checked on the
  phone: LS2 B&W Fine, Cyber-shot modes, preview block ratio, Save/share
  result and the file after iOS Save.

### 2026-12-27: WebGPU capture for LS2 and Cyber-shot (E55)

- `prototype/compact-gpu.js` mirrors `ls2Process` in one WGSL pass and
  `cyberProcess` in two WGSL passes (stage A: colour and tone to float codes;
  stage B: unsharp mask, vignette, ISO noise, Look blend), then runs the
  generic 8x8 FDCT pass (4:2:2 horizontal; LS2 portrait 4:2:2 vertical;
  edge clamp, Y level shift -128, chroma average 2x1 / 1x2). Tables come from
  `LS2.gpuTables` / `CYBER.gpuTables`; `encodeJPEG(img, { dct })` in both
  cores writes quantisation set, Huffman, EXIF and ICC exactly as on CPU.
- **OBSERVATION** (Chromium 161, Metal, headless, noise off): GPU process
  output vs CPU core mean abs diff 0-0.0002, max 1-2 codes; same
  quantisation set in all 17 test cases; JPEG bytes identical or 1-11 bytes
  apart (float rounding). **OBSERVATION** 2048x1536: GPU process+FDCT 66-70 ms
  vs CPU process 2.5-2.8 s on the test computer. Noise uses the hash RNG
  (same curves, different values). **OPEN LIMIT**: not run on the real iPhone
  yet; preview remains CPU + JPEG.

### 2026-12-27: WebGPU live preview, JPEG artifact shader, capture worker (E58)

- **FACT (preview path)**: all three engines share `window.KC7GPUPreview`
  (`createPreview`) in `prototype/compact-gpu.js`. One preview frame:
  `copyExternalImageToTexture({source: video, origin: {x, y}})` crops the
  video frame into a texture -> box-average resample compute pass to the
  preview size (720x540 for 4:3 landscape, 540x720 portrait) -> the camera
  process shader (`mainPreview` for F30/LS2, `mainPreviewB` for Cyber-shot;
  same measured tables as capture) -> optional JPEG artifact shader -> the
  WebGPU canvas `#gpuView` (`rgba8unorm`, storage binding). No 2D canvas, no
  `getImageData` on GPU preview frames. GPU preview runs when `navigator.gpu`
  is present and the engine is ready; otherwise the page uses the E49 CPU
  core + camera JPEG path on the 2D `#view` canvas and hides `#gpuView`.
- **FACT (artifact shader)**: `fxWgsl(hdctO)` in `compact-gpu.js`. One
  128-thread workgroup = one 16x8 MCU (two 8x8 luma blocks + 8x8 Cb and Cr,
  4:2:2 horizontal): 8x8 FDCT with the core `HDCT`, quantise with the
  camera's coarsest measured Q set (`previewQTable`, zigzag -> natural), IDCT,
  back to RGB. Info sheet block "Live preview" has `#pvFxToggle` (default on,
  `localStorage 'f30pvfx'`, `?jpegfx=0/1` override); off gives the plain GPU
  preview. **ASSUMPTION / preview approximation**: all orientations use 4:2:2
  horizontal, and the 8-px blocks are preview-size blocks (about 2.8x larger
  relative to the frame than in the 2048-px saved file). Saved files do not
  use the artifact shader.
- **FACT (worker)**: `prototype/encode-worker.js` (classic worker, in the
  service-worker shell) runs the camera core `encodeJPEG` from DCT arrays
  (quantisation set, Huffman, restart markers, EXIF, ICC). LS2 and Cyber-shot
  cores load with `importScripts`; the F30 core source is extracted once from
  the page inline script (`f30CoreSource`) and compiled in the worker with
  `new Function`. `runDct` copies the mapped staging range to a plain
  `Float32Array` so the buffers can be transferred. Cores' `encodeJPEG`
  accepts `{width, height}` with `opts.dct` (no pixel buffer). No `Worker`,
  worker script error or encode timeout -> main-thread `cam.core.encodeJPEG`
  (`encodePath: 'main'`); the DCT arrays are detached after transfer, so the
  fallback runs the core's pixel FDCT. Debug: `lastCapture.settings.encodePath`
  (`worker`/`main`), `variables.worker {supported, ready, failed, lastPath,
  lastMs, error}`, `livePerf.preview` (`webgpu+jpegfx`, `webgpu`, `cpu+jpeg`),
  `variables.preview`, `variables.previewArtifacts`.
- **FACT (bug fixed during E58)**: each engine has its own GPU device, and
  the shared `#gpuView` canvas context can only be configured for one device
  at a time. Returning to a camera that had already been warmed (F30 after
  LS2/Cyber) left the canvas configured for the last camera's device: the
  preview showed a blank frame while `livePerf` reported `webgpu` frames.
  `warmGpu(cam)` now calls `g.attachPreviewCanvas(gpuView)` on every camera
  start and switch (the engine init promise is cached).
- **OBSERVATION (`tools/gpu_parity_check.js`, Chromium 161 headless, adapter
  apple metal-3, noise off, 15 cases: F30/LS2/Cyber landscape, portrait,
  modes, ISO, strength, plus 720x540 preview size)**: CPU vs GPU decode mean
  abs diff 0-0.000109 (limit 0.001), max diff 0-2 codes (limit 1-2), same
  quantisation set in all 15 cases, JPEG bytes 0-183 apart, SOI/EOI present.
  15 passed, 0 failed. The noise-off tolerance statement in
  `docs/handover-prompt.md` holds on the test computer.
- **OBSERVATION (`tools/preview_worker_check.js`, Chromium 161 headless,
  fake 1280x960 30 fps stream, viewport 844x390)**: 24/24 checks. Preview on
  WebGPU: F30 24 fps (`renderMs` 0.7), LS2 23 fps, Cyber-shot 25 fps, all
  `renderer webgpu` / `preview webgpu+jpegfx`, 0 `getImageData` calls on
  `#view`/`#gpuView` in 0.8-1.0 s windows. Captures: `encodePath worker` for
  all three, EXIF Make correct (FUJIFILM/Panasonic/SONY), worker encode
  about 103 ms (F30 process+encode 104 ms, total 127-132 ms). Artifact on/off:
  mean abs diff 1.53 (on/on noise-only 0.93); horizontal 8-px block step
  ratio 1.414/1.414 on vs 1.297 off; vertical 1.108/1.094 on vs 0.783 off.
  Fallbacks: `Worker = undefined` -> `encodePath main`, valid JPEG;
  `encode-worker.js` aborted -> worker `failed true`, `encodePath main`,
  valid JPEG; `navigator.gpu` undefined -> `renderer cpu`, `preview cpu+jpeg`,
  6 fps, capture still `encodePath worker`, valid JPEG. No page errors.
- **OBSERVATION (desktop before/after)**: E49 CPU + JPEG preview measured
  4-7 fps in Chromium 1260 with a 900x1100 viewport; E58 GPU preview measures
  20-25 fps in Chromium 161 with an 844x390 viewport on the same kind of fake
  stream. Different Chromium and viewport, so this is a rough comparison,
  not a controlled benchmark. Not measured on a phone.
- **ASSUMPTION**: the worker encode moves Huffman coding off the main thread
  so the preview loop keeps running during capture. Worker time on the test
  computer is about 103 ms for F30; the phone was not tested.
- **OPEN LIMIT**: WebGPU preview, the artifact shader and the worker encode
  were never run on a real iPhone (no phone connected). GPU preview frame
  rate, memory and worker behaviour on iOS Safari 27.2 are unknown. The
  canvas format stays `rgba8unorm`; Chromium logs a warning that the
  preferred format is `bgra8unorm` (extra copy). Background-tab worker
  timeout is not tested on the phone. The preview host still serves the E55
  build (cache `f30-camera-v25`); local cache is `f30-camera-v26`.
