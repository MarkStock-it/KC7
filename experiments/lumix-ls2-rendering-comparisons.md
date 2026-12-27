# Lumix DMC-LS2 rendering comparisons

What we compare, how, and what the results show. All outputs of the last run
are in `experiments/lab_ls2/`; numbers are in
`experiments/ls2_lab_summary.txt` and `experiments/ls2_noise_roundtrip.txt`.

## Workflow (reproduce)

```
python3 tools/ls2_lab.py                  # 11 reference cases + patches + noise table
python3 tools/ls2_lab.py --noise-only     # noise table only -> experiments/ls2_noise_roundtrip.txt
node tools/ls2_core_check.js all          # numeric targets (charts)
node tools/camera_profiles_check.js       # F30/LS2 isolation and framing
```

`tools/ls2_lab.py` reproduces the page's framing and output size
(long side cap 2048 px), decodes the reference, calls the same Node-rendered
core the browser uses (`tools/ls2_render.js` → `prototype/ls2-core.js`,
`tools/f30_render.js` → extracted F30 core), and writes for each case:

- `<name>_ref.jpg` — reference LS2 photo at output size
- `<name>_ls2.jpg` — LS2 prototype output (mode, ISO, quality in the name/log)
- `<name>_f30.jpg` — F30 output on the same frame (its own crop and core)
- `<name>_cmp_ref.jpg` — reference | LS2 prototype (same size, half-size sheet)
- `<name>_cmp_cams.jpg` — F30 | LS2 (same height sheet)
- `patches_cmp.jpg` — synthetic published ColorChecker values through input,
  F30 and LS2 (the paired same-input comparison)

## Cases in the last run (2026-12-26)

| case | reference | mode | ISO | quality |
| --- | --- | --- | --- | --- |
| db_std | LS2DB_STD.JPG | standard | 80 | fine |
| db_nat | LS2DB_NAT.JPG | natural | 80 | fine |
| db_viv | LS2DB_VIV.JPG | vivid | 80 | fine |
| db_cool | LS2DB_COOL.JPG | cool | 80 | fine |
| db_warm | LS2DB_WARM.JPG | warm | 80 | fine |
| db_bnw | LS2DB_BNW.JPG | bw | 80 | fine |
| db_sep | LS2DB_SEP.JPG | sepia | 80 | fine |
| db_iso400 | LS2DBI400.JPG | standard | 400 | fine |
| multi_f | LS2hMULTI2560F.JPG | standard | 80 | fine |
| portrait | LS2OUTAP0.JPG | standard | 80 | fine |
| scene_pb03 | ls2_pb_03.JPG | standard | 80 | fine |
| patches | synthetic CC sRGB | standard | 80 | fine |

Each case also renders F30 ISO 100 on the same input for the F30 | LS2
sheet. The LS2 crop is 24/35 of the frame; the F30 crop is its own 2/3 of
the LS2 frame, so the F30 sheet shows a narrower field of view (visible in
`scene_pb03_cmp_cams.jpg`).

## What the comparison shows (OBSERVATION)

- **Modes**: on the DaveBox scene the seven modes separate the same way as
  the camera files. Mean chroma of the double-processed output: Standard
  11.7 (reference 8.8), Natural 9.3 (7.8), Vivid 14.8 (10.5), Cool 27.4
  (16.7), Warm 26.9 (17.0), B&W 0.0 (0.0), Sepia 20.2 (21.1); the order
  Low < Standard < Vivid and Warm/Cool over Standard matches the camera
  files. Lab encode used Q set 1/20 for the seven DaveBox modes, the multi
  chart and the PB scene (same as the camera sets in `ls2_jpeg_refs.txt`);
  DBI400 used set 5 on the crop (camera set 4) and the portrait set 1
  (camera set 2). These are absolute numbers after double-processing, not
  target misses.
- **F30 vs LS2**: on the synthetic published ColorChecker input, LS2 output
  has darker shadows (5th percentile luma 53.0 vs F30 68.2) and higher mean
  chroma (33.6 vs F30 31.4) at the same input; the sheet
  `patches_cmp.jpg` shows the LS2's stronger reds/blues and the F30's blue
  shadow lift. On `scene_pb03_cmp_cams.jpg` the LS2 output looks slightly
  softer and flatter than the F30 output, consistent with the measured
  lower edge rise and no sharpening stage.
- **JPEG records**: `experiments/lumix-ls2-experiment-log.md` LS2-E9 and
  `experiments/ls2_jpeg_refs.txt` give the set-choice results on 79
  references (46 exact, 68 within 2 sets); saved-file noise in
  `ls2_noise_roundtrip.txt` sits on the ISO 400 luma targets and between
  the DB/PB chroma targets.

## Caveat that must be read with the sheets

- **OPEN LIMIT**: feeding a decoded LS2 reference into the LS2 core applies
  the camera rendering twice. The recorded output metrics for the 11
  reference cases (luma median about 84 vs reference 42 in `db_std`,
  chroma up) show this double application, not a failed reconstruction:
  the input is already tone-mapped and colour-boosted by the camera. The
  comparison sheets are for visual mode and encoder checks; the numeric
  accuracy of the profile is in `tools/ls2_core_check.js` against measured
  chart targets (tone max miss 0.84 code; colour mean miss 2.7 chroma /
  0.8 hue; modes as listed in `experiments/ls2_core_check.txt`; saved-file
  luma noise within 0.1-0.7 code of the ISO 400 targets).
- **OPEN LIMIT**: there is no paired LS2 and iPhone photograph of the same
  scene yet, so a true end-to-end comparison (iPhone input → LS2 output vs
  real LS2 photo) cannot be made here. When a paired scene is added, put
  the iPhone frame through `tools/ls2_render.js` and the LS2 reference
  beside it in the same sheet; no code change is needed.
- **OPEN LIMIT**: the F30 outputs shown are a contrast on the same frame,
  not a claim about F30 accuracy (F30 validation is separate).

## History

| date | change | evidence |
| --- | --- | --- |
| 2026-12-26 | first LS2 lab run: 11 reference cases, patches, noise table | `experiments/ls2_lab_summary.txt`, `experiments/lab_ls2/` |
| 2026-12-26 | patch case bug fix (shared temp path) and rerun; LS2 and F30 metrics now differ as expected | summary patch lines |
