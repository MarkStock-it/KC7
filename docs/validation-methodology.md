# Validation methodology

How we measure whether the output gets closer to the F30. Which metrics, which
reference images, which conditions, and what counts as an improvement.

## 2026-12-25: validation plan and first core check

### What counts as an improvement

A change is an improvement only if it moves the output toward a measured F30
value on a known input, and does not damage an unrelated measured property.
The eye test on real photos has the final vote: a number match that looks
wrong is not a win.

### Levels of validation

1. **Core vs measured targets (synthetic input, browser).** Feed known
   sRGB patches (Kodak Gray Scale reflectances, ColorChecker Classic values,
   flat grey fields) through the deployed `F30.process` and compare with the
   F30 numbers in `experiments/`. This checks the code against the table, not
   the table against the camera.
2. **Real photo through the prototype vs the F30 references.** Run the
   prototype on real phone photos of scenes in the reference classes
   (daylight, indoor, flash, night, low light, high contrast) and compare with
   the F30 files in `reference/CATALOG.md`:
   - RGB and luma histograms and percentiles;
   - Lab colour differences on known patches (when a chart is in frame);
   - tone curve on a grey card or chart strip;
   - flat-patch noise sigma (luma and R-G / B-G) at each ISO;
   - detail energy on text / cloth crops (-29 % at ISO 3200 target);
   - clipping fractions at the low and high ends.
   Status: **OPEN LIMIT** - no paired set yet.
3. **Paired F30 + iPhone 17 Pro Max scene test (needs the phone).** Two
   photos of one scene in the same light: one from the F30, one from the
   prototype. Run level 2 metrics on the pair. This is the only test that can
   measure the full chain (phone optics, phone JPEG, prototype rendering)
   against the F30 output.
4. **On-device checks (needs the iPhone).** Live camera preview, shutter,
   saved JPEG opens in Photos, orientation portrait and landscape, file name
   and size, no memory crash at 2048 px, time for one capture.

### Metrics and their known limits

- **Tone**: Kodak Gray Scale table is the reference; compare output code per
  step, max error and mean error. Limit: one studio frame, nominal densities.
- **Colour**: Lab LCh change (ΔC*, Δh_ab) against the published ColorChecker
  sRGB values, for both charts. Report absolute and relative (per cent)
  chroma change. Limit: chart print and exposure differ between the two
  charts; absolute ΔE is not a camera score; cyan is inconsistent.
- **Noise**: sigma of flat patches, luma and chroma (mean of R-G and B-G
  variance), by ISO and by output code. Limit: one frame per ISO; JPEG
  quantization and chart paper add a floor of about 1 code; chroma sigma is
  reduced by 4:2:2/4:2:0 subsampling in the saved file.
- **Detail**: mean |Laplacian| on the bottle label and linen cloth (relative
  drop with ISO). Limit: JPEG tables differ between ISO frames.
- **JPEG**: sampling factors (4:2:2 landscape, 4:2:0 portrait) and DQT table
  use, parsed from the file. Limit: F30 tables are adaptive; not reproduced.
- **Speed**: time for one `F30.process` call at capture size, on the desktop
  and on the phone. Limit: desktop numbers do not predict the phone.

### Rules

- Measure the deployed core, not a copy or a mock.
- One frame gives one noise sample: differences under about 1 code are not
  meaningful.
- Never tune a value on a single noisy measurement; a parameter needs support
  from both charts or from two scenes.
- Do not fit to a print or chart artefact (dark Q-60 magenta cast, chart
  exposure, light gradient along the strip).
- Record what failed as well as what passed.


## 2026-12-27: golden-image tests (Phase 2)

- `tools/golden_image_check.js` compares four fixed synthetic images for each
  core (F30 ISO 100, LS2 ISO 80 Standard, Cyber-shot ISO 100 Standard; noise
  off, look strength 1) against `tools/golden_images.json` byte for byte (raw
  RGB, tolerance 0).
- Images: **grey ramp** (256x8, neutral 0-255), **colour chart** (144x96, the
  24 published ColorChecker sRGB patches in 24x24 blocks), **skin** (96x64,
  dark skin, dark-to-light gradient, light skin) and **foliage** (96x64,
  foliage, foliage-to-green gradient, green).
- The golden file is only rebuilt for an approved rendering change:
  `node tools/golden_image_check.js --update`. A failing check prints the
  changed value count, the largest code difference and the first differing
  pixel.
