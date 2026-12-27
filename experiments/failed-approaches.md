# Failed approaches

Approaches we tried that did not improve photographic fidelity. For each one:
what we tried, why it failed, what the evidence was, and what not to repeat.

## Entries

### 2026-12-25: whole-image block noise and chroma numbers as camera noise

- What we tried: `tools/f30_stats.py` 32 px block "flattest 20 %" per luma bin,
  and std of R-G / B-G per pixel as a chroma-noise proxy.
- Why it failed: the estimator reads scene texture (amp/2), is inflated by
  sharpening (+55 %), lowered by clipping and by periodic texture chosen as
  "flat", and the chroma proxy is destroyed by JPEG chroma subsampling
  (1.47 to 0.10 after 4:2:2 q90). It showed flat noise across ISO where flat
  patches show a real rise at 1600-3200.
- Evidence: `experiments/noise_estimator_audit.txt`.
- Do not repeat: comparing noise between different scenes, or between files
  with different sharpening or JPEG tables, with this method. Use flat
  patches (chart, gray card) or the second-difference estimator.

### 2026-12-25: patch edge overshoot as a sharpening measure

- What we tried: overshoot above the plateau on the mini chart patch edge
  across the ISO series.
- Why it failed: the values jump (3.8, 0.3, 0.6, 0.6, 3.0 code values) and
  every frame has a different JPEG quantization table, so JPEG ringing at
  8-pixel block edges is the same size as the sharpening halo.
- Evidence: `experiments/iso_series_audit.txt`.
- Do not repeat until a method separates JPEG ringing from sharpening (  for example many averaged edges, or compare against a known encoder).

### 2026-12-26: SLI mini-chart patch edges for sharpening (second attempt)

- What we tried: read the edge halo (overshoot) around the colour patches of
  the SLI mini chart to measure F30 sharpening.
- Why it failed: dark separator gaps sit between the patches, and the edge
  profile runs into the gap (about 70 code values), so no clean patch edge
  can be measured. The two charts have different layouts and print; the big
  MULTI chart edges are limited by JPEG ringing as before (entry above).
- Evidence: E24 in `experiments/experiment-log.md`.
- Do not repeat: measuring sharpening from chart patch edges until a clean
  edge source exists (for example a measured slanted-edge target or many
  averaged straight edges in a real scene). No sharpening stage was added.

### 2026-12-26: adding blue and green colour bands

- What we tried: check whether the two ColorChecker charts support new hue
  bands for saturated blue and green, like the red band.
- Why it failed: the charts disagree at the same hue. Purplish blue is about
  +7 in one chart and the blue flower about -1 in the other; foliage chroma
  about +11 % against yellow-green -3.4 %; foliage hue -2.1 deg against
  yellow-green +2.4 deg. A band is only added where both charts agree on
  sign and rough size (rule from E12).
- Evidence: E24 and the colour table in `experiments/prototype_validation.txt`
  section 2 and 10.
- Do not repeat: adding a blue or green band without new, consistent
  evidence (a cleaner chart or an original F30 photo of known colours).

### 2026-12-27: removing a CSS media query by keeping its brace block

- What we tried: turn `@media (min-aspect-ratio: 1/1) and (min-width: 540px) { ... }`
  into an always-on block by replacing only the `@media ... {` line with `{`.
- Why it failed: a bare `{ ... }` block is not valid CSS. The parser dropped
  the whole layout block, so the page fell back to the old portrait layout
  and the top plate controls were positioned off-screen (measured at
  844x390: body 620x747, ISO key at y -345).
- Fix: delete both the wrapper line and its closing brace so the declarations
  sit at top level.
- Evidence: E44 layout measurements before (body 112,8,620,747) and after
  (body 0,0,844,390; all 13 controls hit at their centre).
- Do not repeat: edit CSS blocks by removing the wrapper pair, and check the
  computed layout in the browser after any CSS wrapper change.

### 2026-12-27: half-size CPU preview without `putImageData` write-back

- What we tried (E45): draw the video crop into `pcanvas`, call
  `pctx.getImageData`, run `cam.core.process(img, ...)`, then scale `pcanvas`
  onto the view — but never wrote `img` back to `pcanvas`.
- Why it failed: `getImageData` returns a copy. The core changed the copy,
  and the view kept showing the raw camera frame. All LS2 colour effects
  (Cool, Warm, B&W, Sepia, Natural, Vivid) looked identical, and the F30 CPU
  fallback lost its look. Also `sizeView()` resized `pcanvas` every frame, so
  the CPU path resized it twice per frame.
- Fix: add `pctx.putImageData(img, 0, 0)` after the core call; let only the
  CPU preview path size `pcanvas`.
- Evidence: E46 (live view mean RGB per mode before [126,105,126] for all,
  after [99,99,142] cool and [123,99,101] warm).
- Do not repeat: after any core `process(img, ...)` on an `ImageData` copy in
  the preview, write it back to its canvas; check two modes on the live view.

## Cyber-shot model: flat-field tests biased by the lens vignette
- What was tried: a 16x16 or 256x256 flat grey field, averaged over the whole
  frame, to check white clip and noise sigma.
- Why it failed: the core applies the lens vignette across the whole frame, so
  the frame mean was darker than the tone table (white 228 not 255) and the
  vignette gradient inflated the noise sigma (8.4 instead of about 0.8).
- Fix: sample the centre pixel for tone and a 48x48 centre box for noise;
  check the vignette separately on a 300x300 field.
- Evidence: `tools/cybershot_core_check.js` 37/37 after the change.
- Do not repeat: test tone and noise at the frame centre when the pipeline
  has a vignette or corner stage.

## E48 Sony Cyber-shot refit: approaches that did not work (2026-12-27)

- **Using Imaging Resource full-res files for EXIF/JPEG facts.** All 98 IR
  files are re-saved by IR: progressive SOF2, no camera EXIF, DQT flat 5.
  Only DPReview originals carry camera EXIF and real tables. IR files kept
  for pixels only.
- **Per-channel tone curve instead of luma curve.** Applying the measured
  Kodak curve to R, G, B separately made chroma saturation overshoot
  (mean chroma miss 15.6 % vs 4.6 %): the measured camera tone behaves like
  a luma curve with colour-dependent lightness, not independent channel
  curves.
- **Luma curve alone on saturated patches.** It lands 4-8 L* below the
  measured chart on blue, blue sky, cyan, magenta, blue flower and
  purplish blue because those patches sit above the reference lightness.
  Fixed with a measured hue-band L* lift; blue, purple and purplish blue
  still miss 3-9 % chroma after sRGB gamut limits.
- **One blue band for all blues.** Gave +23 % on blue flower (measured
  +7 %). Muted blues (C* ~31) gain less than strong blues (C* ~50); added
  a chroma-dependent reduction for the blue band.
- **JPEG table choice by bits-per-pixel alone.** Finest-table-inside-budget
  at 2.50 bpp reproduces the camera's exact table in only 10/26 fit files
  (within one set 15/26); the camera likely uses more than file size
  (scene, ISO). Kept as an approximation and recorded as OPEN LIMIT.
- **Old engineering hypotheses dropped:** 4:2:0 JPEG, standard tables
  scaled by quality, exposure lift 1.06/contrast 1.16, saturation matrix,
  DRO shadow lift, portrait/landscape/sunset/natural modes, purple fringe,
  18 % vignette. None matched the measured files; the measured profile
  replaces them.
