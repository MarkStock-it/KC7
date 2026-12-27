# Lumix DMC-LS2 failed and abandoned approaches

Attempts that did not work, why, and what to avoid repeating. Each entry
names its evidence.

### 1. Matching the camera's Fine quantisation-table choice exactly

- What we tried: model the camera's table choice from file size alone.
  Budgets of 3.85 bpp, 4.10 bpp and 4.15 bpp were tested on reference files;
  for a same-bpp camera set (for example `LS2MAC.JPG` set 5 at 4.12 bpp and
  `LS2FARWTT.JPG` set 3 at 4.04 bpp) the camera's set was coarser than the
  finest set that fits the budget, and the chosen set changed between sets
  1-18 at similar bpp across files with no single bpp threshold.
- Why it failed: the Venus firmware likely adapts quantisation to scene
  content/noise, not only to a size target; we only have output files, not
  its trial-encode statistics. Also our re-encode of a decoded reference
  compresses slightly differently from the camera's original encode.
- Evidence: `experiments/ls2_jpeg_refs.txt` (46/79 exact, 68/79 within two
  sets), table above in `experiments/lumix-ls2-experiment-log.md` LS2-E9.
- Do not repeat: expecting a pure bpp budget to reproduce Fine sets exactly.
  The current rule (finest set under 4.10 bpp) is documented as an
  approximation. A better rule needs a side channel (for example matching
  the camera's own encoded size per table, which we cannot observe without
  the camera's pre-JPEG image).

### 2. Normal quality = finest measured set under 2.0 bpp

- What we tried: treat Fine and Normal as the same rule with different
  budgets (Fine 4.10, Normal 2.0 bpp over all sets).
- Why it failed: the encoder then picked sets 10-13 on the Normal
  reference files (camera files use sets 19 and 20 only). The Normal files
  are the two coarsest tables; the finer sets at that size are not what the
  camera does.
- Fix: Normal selection is restricted to sets 19-20 (set 20 when set 19
  exceeds 2.0 bpp). This reproduces all three Normal references.
- Evidence: `experiments/ls2_jpeg_refs.txt`, LS2-E9.

### 3. Sub-pixel base blur sigma 0.45 px (first detail model)

- What we tried: set the base gaussian softness to 0.35-0.45 px at the
  2560 reference, from the initial plan.
- Why it failed: the core edge rise at ISO 80 was 0.85 px, barely above the
  0.80 px pixel-grid baseline. A gaussian with sigma 0.36-0.45 px on a
  discrete pixel grid has neighbour weight below 3 % (kernel radius 1), so
  it does almost nothing. The measured camera 10-90 % edge rise is 2.44 px
  at 2560, which corresponds to a larger blur (about 1 px sigma at that
  scale).
- Fix: base sigma 1.05 px at 2560 (ISO 80/100), 1.40 at ISO 200, 1.75 at
  ISO 400 → core edge rise 2.23 px (ISO 80), 3.07 (200), 3.72 (400).
- Evidence: `experiments/ls2_core_check.txt` detail section.

### 4. Radial softness normalised to the corner

- What we tried: corner weight t = radius / corner radius, so the weight is
  1 only at the frame corners.
- Why it failed: at the right frame edge mid-height the weight was only
  0.27, so the edge rise grew by just +0.09 px, while the measured edge
  softness on `LS2RES2560F` is left edge 2.42 and right edge 2.79 against
  centre 1.76 (about +0.7-1.0 px).
- Fix: t = radius / half-frame with clamp at 1, so the extra softness
  reaches 1.0 at the frame edges and stays there in the corners. Core edge
  rise then goes from 2.23 (centre) to 2.69 px (right edge, +0.46 px).
- Evidence: LS2-E8, `experiments/ls2_core_check.txt`.

### 5. Dark-skin L* band added to the colour stage

- What we tried: after seeing dark skin L* at -3.7 with the tone curve
  alone, added a small Lab L* band (amplitude -1.15 at first, -2.15 before)
  to push the patch to the measured -3.9.
- Why it failed: the L* band was redundant and over-shot (the check
  reported a mean error of 1.0 against the target because the tone curve
  already gives -3.7, within 0.2 of the measured mean -3.9). Removed; the
  tone curve + colour bands alone match dark skin within 0.2 L*.
- Evidence: `experiments/ls2_core_check.txt` colour section.

### 6. Comparing decoded LS2 references directly through the LS2 core

- What we tried: feed original LS2 files back into `LS2.process` as if
  they were neutral phone input and compare tone/chroma metrics with the
  reference.
- Why it failed: the input already has the LS2 tone curve and colour
  bands; the core applies them again, so outputs are brighter and more
  saturated (for `db_std`: median luma 42 → 84, mean chroma 8.8 → 11.7).
  This is a double application, not a reconstruction error, and cannot
  measure accuracy.
- Fix: keep those sheets only for mode and encoder checks, clearly labelled;
  add the synthetic published-patch case (same clean input into F30 and
  LS2) as the paired camera comparison, and use `ls2_core_check.js` for
  numeric targets. Real accuracy still needs a paired LS2/iPhone scene.
- Evidence: `experiments/ls2_lab_summary.txt` note; LS2-E12.

### 7. Racing the two renders in the lab to one temp file

- What we tried: `run_render` wrote both camera outputs to the same
  `tmp/out.jpg`, and the patches case opened the LS2 image after the F30
  render had overwritten it.
- Why it failed: the "LS2 output" metrics were identical to the F30 output
  in the first patch run. Fixed by opening/saving each result immediately.
- Evidence: `experiments/ls2_lab_summary.txt` patch lines after the rerun
  (LS2 and F30 metrics differ).

### 8. Blue/purple chroma matching (not completed)

- What we tried: push blue and purple chroma to the measured +13/+11 with
  the Lab band gains.
- Why it failed: at the input lightness the requested Lab chroma is
  outside the sRGB gamut; gamut clamping returns only about +2 (blue) and
  +5 (purple). Forcing it would need darkening those colours, which would
  change L* without measurement.
- Status: left as a documented limit (mean chroma miss 2.7 codes). Do not
  force saturation by dropping lightness without a measured L* target.
- Evidence: `experiments/ls2_core_check.txt` colour line for blue/purple.
