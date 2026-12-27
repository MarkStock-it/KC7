# Reference dataset

The F30 photographs and matched iPhone photographs we compare against. List
each pair, how it was taken, and what makes it useful.

## 2026-12-25: M0 set (15 files)

- **FACT**: 15 verified FinePix F30 files are in `reference/raw/` (not in git),
  cataloged in `reference/CATALOG.md`. Source: PhotographyBLOG F30 sample
  page, 6M Fine mode, fetched 2026-12-25.
- **FACT**: coverage by ISO: 100 (5 files), 200 (5), 400 (2), 800 (1),
  3200 (2). Scene classes: daylight, street/people, indoor shop, low-light
  stage, one candidate flash file.
- **FACT**: 1 downloaded file was rejected as a FinePix F11, not F30.
- **OPEN LIMIT**: no studio targets yet (chart, gray ramp, resolution chart).
  The Imaging Resource pages block direct download from this computer.

## Pairs

(none yet, needs the iPhone)

## 2026-12-25: Imaging Resource studio targets (10 files added)

- **FACT**: 10 more F30 files are in `reference/raw/` and in
  `reference/CATALOG.md`: multi target Fine and Normal (colour chart, gray
  ramps), still-life ISO series 100 to 3200, far-field poster, house poster.
- **FACT**: they were fetched from
  `old.imaging-resource.com/PRODS/F30/FULLRES/<name>.jpg` with browser-like
  headers and a cache-buster query. All pass `check_f30_exif.py`.
- **FACT**: the publisher says the files are for personal evaluation only;
  do not republish.
- **OBSERVATION**: the server returned one progressive JPEG without EXIF for
  one URL; the check rejected it.
- **FACT**: the set is now 25 files: 15 real scenes (PhotographyBLOG) and
  10 studio files (Imaging Resource).
- **OPEN LIMIT**: chart and gray-scale patch boxes are not recorded yet.
  (Update later the same day: chart patch grids are now in `tools/chart_measure.py`.)
- **OPEN LIMIT**: no iPhone files yet.

## 2026-12-25: metadata audit and dataset shape

Raw table: `experiments/metadata_audit.txt`.

- **FACT**: all 25 files have FUJIFILM / FinePix F30 / Software Ver1.00,
  date, exposure, f-number, ISO and focal length. No metadata is missing.
- **FACT**: 20 files have Orientation = 1. The 5 portrait files (2136 x 2848)
  have no Orientation tag. Treat them as portrait as stored.
- **FACT**: ISO counts: 100 x 10, 200 x 6, 400 x 3, 800 x 2, 1600 x 1,
  3200 x 3. Small counts at 400 and up.
- **FACT**: only the 6 still-life files (`f30_ir_SLI*`) form a same-scene ISO
  series. All other ISO differences mix scenes.
- **FACT**: the still life uses fixed f/4.7 and 20.1 mm for ISO 100-1600; at
  ISO 3200 it uses f/6.4 at 1/350 s, about the same exposure as ISO 1600.
- **OBSERVATION**: chart patch grids are recorded in `tools/chart_measure.py`
  (mini chart: x0 1305, y0 1778, step 51.2 x 51.3; multi chart: x0 674,
  y0 351, step 168.3 x 171.4, rotated 90 degrees). Both were found with
  OpenCV connected components and checked by eye on an overlay.
- **OPEN LIMIT (scene coverage)**: no true portrait close-up, no sky/landscape
  scene, no verified flash frame, no night street scene. The `pb_30` flash
  label is unverified.
- **OPEN LIMIT**: no paired iPhone frames exist yet, so no cross-camera
  comparison is possible.
- **OBSERVATION (tone reference grids, `tools/tone_curve.py`)**: on the
  multi target, the Kodak Gray Scale strip is at x 2510-2585, step edges
  at y = 478 + 64.4 * (k - 1), 20 steps; step 19 ends at y about 1682.
  The Q-60 gray row is at x 641-1208, y 1718-1752, 22 steps. Nominal
  densities are not stored in the files; Kodak aims (0.10 steps, A 0.00,
  M 0.70, B 1.60) are used as assumptions.
