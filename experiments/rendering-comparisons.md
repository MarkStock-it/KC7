# Rendering comparisons

Side-by-side results: F30 reference, iPhone before, iPhone after. Note what
the eye sees and what the numbers show.

## 2026-12-25: prototype core against measured F30 targets (synthetic patches)

Raw numbers: `experiments/prototype_validation.txt` (revision
f30proto-prev-20261225-f). Input is synthetic; the deployed core ran in the
browser. No real photo comparison exists yet.

### Tone

20 Kodak Gray Scale steps through the core: max error 0.92 code against the
measured table with white anchor 245. **OBSERVATION**: the table and the LUT
are applied as measured. This does not validate the curve against the camera
beyond E6.

### Colour

| patch | F30 measured (two charts) | prototype before | prototype now |
| --- | --- | --- | --- |
| red | chroma +14.4, hue +4.5..+6.5° | chroma +8.1, hue +20.9° | chroma +5.7 (×1.26 applied), hue +5.5° |
| moderate red | chroma +8.9..+10.7, hue +3.4..+4.0° | chroma +6.9, hue +14.8° | chroma +3.9, hue +3.3° |
| yellow | chroma −7.6..−8.1, hue +1.2..+2.9° | chroma −13.4, hue +0.2° | chroma −8.5, hue +1.7° |
| orange | charts disagree (+2.5..+4.0) | chroma +7.2, hue +4.5° | chroma −2.7, hue +0.2° |
| skin, neutrals | within about ±4 chroma, eyes on neutrals | small | small, neutrals 0 |

- **OBSERVATION**: the first colour stage worked in a linear opponent space
  and its hue number matched an opponent hue angle (+5°) but not Lab hue,
  where the red patch turned +20.9° instead of +5° and lost chroma instead of
  gaining it. This was found only by running Lab metrics on the core.
- **OBSERVATION**: the new stage works in Lab LCh with hue bands measured on
  the ColorChecker (red near 27.5°, yellow near 94°). It sits before the tone
  curve, as in a camera pipeline.
- **OBSERVATION**: the prototype tone curve darkens the red patch (L* 41.3 →
  34.2), so the absolute Lab chroma gain reads +5.7 against the measured
  +14.4; the relative chroma boost (×1.26) and hue turn (+5.5°) are kept.
  The F30 charts show the red patch at L* 43-50 because of print and
  exposure, so absolute chroma is not comparable; the relative change is.
- **OPEN LIMIT**: the prototype's darkening of saturated reds is a
  consequence of treating the phone sRGB frame as reflectance; the F30 keeps
  saturated colours brighter relative to neutral grey. Not modelled.

### Noise

- **OBSERVATION**: the old shadow-only weight left the midtones almost clean
  (luma sigma 0.96 at output code ~119, ISO 3200; F30 mini-chart patch at code
  130 reads 2.50). The new weight (full below code 80, fade to 0 at 225)
  gives 2.72 at code ~141 and 1.65 at ISO 1600 there.
- **OBSERVATION**: at dark patches (code 20-85) the prototype now gives luma
  sigma 0.94 at ISO 100, 2.6 at 1600 and 4.3 at 3200; F30 black patch reads
  0.98 / 2.73 / 4.54. Chroma 0.88 / 2.0 / 2.6 against 0.77 / 1.44 / 2.63.
- **OPEN LIMIT**: mid-bright patches (code 180-220) stay low; noise above
  code 225 is zero while F30 flat patches read about 1-1.5 luma at all ISO
  (includes JPEG and paper floor). Noise is measured before chroma
  subsampling in the prototype.

### Chroma subsampling and speed

- **OBSERVATION**: 1-px red/blue checker: R-G RMS 127.5 → 82.1 (4:2:2) →
  55.2 (4:2:0).
- **OBSERVATION**: worst-case process time 424 ms for 1024×768 on desktop
  Chromium; not measured on the phone.

### 2026-12-25: framing, highlight clip and shadow tint (revision -h)

- **OBSERVATION**: the prototype before this had three non-filter gaps: it
  kept the phone's wide 24 mm framing, its output never went above code 245
  (no clipped whites), and its deep shadows stayed neutral. The F30 is
  36 mm equivalent in 4:3, clips 6-15 % of pixels at 251+ in bright scenes,
  and shows a blue tint in dark neutrals (B/G 1.14-1.21 at code 18-29).
- Prototype now: centre 2/3 of a 4:3 frame; input white -> 255 with hard
  clip; shadow blue lift up to +20 % below code 75.
- Numbers: grey ramp 60 -> 43, 128 -> 121, 240 -> 243, 250 -> 251, 255 ->
  255; flat neutral code 20 -> 20,20,23 (B/G 1.15), code 43 -> 43,43,47
  (B/G 1.09), code 61 -> 1.05, code 87 -> 1.00; red hue +4.5 deg, moderate
  red +4.2 deg, yellow -8 % chroma, neutrals neutral; dark luma noise
  0.94 / 2.62 / 4.29 at ISO 100 / 1600 / 3200.
- **OPEN LIMIT**: sharpening, JPEG tables, lens falloff and corner softness
  are not modelled. Saturated reds still come out darker than the F30.

### What the eye sees

Not yet available: no iPhone photo and no F30 photo of the same scene have
been compared. Next step is the paired scene test in
`docs/validation-methodology.md` (level 3). The user's phone test of the
earlier revisions said the result still looked like a filter; that comment
drove the framing, clip and shadow changes above.

### 2026-12-25: single-photo probe (one of the promised pair only)

Raw numbers and labels: `experiments/photo_probe_single.txt`. Tool:
`tools/photo_probe.py`. Only one photo arrived; it is a chat-app copy
(1102x817, 4:2:0, ICC Display P3, no camera tag).

- **OBSERVATION**: white clip is almost zero (0.07 % max channel at 251+);
  the lamp area rolls off softly (99 % of the lamp box <= 242 in the
  strongest channel). Measured F30 bright scenes clip 5.8-15.2 %.
- **OBSERVATION**: dark neutrals are warm/neutral (code 18-30: B/G 0.95-1.00,
  R/G 1.10), not blue. F30 dark-neutral target: B/G 1.14-1.21, R/G about
  1.00-1.02. App-like downscale + JPEG does not remove the F30 tint (checked
  on pb_26 and pb_32: unchanged).
- **OBSERVATION**: black floor is lifted (min 13, p1 18) like the F30 tone
  ramp (0 -> 19).
- **OBSERVATION**: flat-window noise at 1102 wide is low: sigY 0.5-1.3 in
  dark/mid tones, sigC up to 1.0. Resize factor is unknown, so this cannot
  be compared with the full-res F30 noise table.
- **HYPOTHESIS**: likely the iPhone 17 Pro Max photo (moderate confidence).
  The missing blue dark tint and the soft highlight roll-off go against an
  F30 low-light frame; the Display P3 tag points to an Apple pipeline.
- Prototype on this photo's own tints (checked in the deployed core, rev
  -i): warm dark input (23,21,20) -> (21,19,21), R/G 1.11, B/G 1.11; mid
  dark neutral input (39,38,37) -> (25,25,28), R/G 1.00, B/G 1.12; flat
  neutral (67,66,66) -> (49,48,52), B/G 1.08. The blue lift works on neutral
  input, but a warm input keeps its red cast and gets less blue. F30 dark
  neutral: R/G 1.00-1.02, B/G 1.14-1.21. **OBSERVATION**: the prototype has
  no white balance stage; warm iPhone whites stay warm (shirt input
  (205,196,177) -> (209,201,181), B/G 0.90; F30 chart whites B/G 0.99-1.02).

### 2026-12-25: tune against measured targets (revision -k, no pair yet)

The F30 photo of the pair still did not arrive. The core was tuned against the
measured F30 references only. Tool: `tools/f30_core_check.js`; full before and
after tables in `experiments/prototype_core_check_before.txt` and
`experiments/prototype_core_check.txt`; summary in
`experiments/prototype_validation.txt` section 10.

- **OBSERVATION**: the neutral tone table darkened saturated chart patches
  (red L* 41.3 -> 35.6), but both F30 charts show colour patches at or above
  the reference L*. Saturated pixels now keep their input L* (tone factor
  blends toward 1 by linear-RGB saturation); neutrals keep the full measured
  curve.
- **OBSERVATION**: mean colour miss over 14 chromatic ColorChecker patches
  fell from dC 5.71 / dh 4.29 to dC 1.96 / dh 1.68. Red +14.1 (target
  +14.1..+14.6), moderate red +8.9 (+9.0..+10.8), dark skin +6.0
  (+4.4..+7.7), orange +3.3 (+2.6..+4.0), bluish green hue +9.9
  (+10.0..+10.2).
- **OBSERVATION**: on the single iPhone photo's tints the warm dark neutral
  (23,21,20) now renders (19,19,23), R/G 1.01, B/G 1.18 against the F30 dark
  neutral target R/G 1.00-1.02, B/G 1.14-1.21 (before: (21,19,21), 1.11 /
  1.11). Cool dark input is also set to the measured axis. Bright warm cast
  (white shirt B/G 0.90) is unchanged; no F30 bright non-neutral target.
- **OBSERVATION**: noise now uses a measured flat floor plus an ISO-scaled
  code weight. Mean miss against the F30 mini-chart table fell to 0.13-0.22
  luma and 0.16-0.41 chroma (was 0.53-0.70 and 0.57-0.90). ISO 1600 dark
  chroma 2.03 -> 1.50 (target 1.44-1.48); noise above code 220 is restored
  (was zero).
- **OPEN LIMIT**: purplish blue, blue and blue sky chroma, yellow-green and
  green hue, and cyan hue size still miss the charts (charts scatter in the
  blue-purple region). ISO 1600 bright chroma stays low on one frame. No
  paired F30/iPhone photo   exists, so the combined look is not yet compared
  with the real camera on one scene.

### 2026-12-26: real photos through the prototype (offline lab, rev -t)

Tool: `tools/f30_lab.py`; outputs and sheets in `experiments/lab/`; log
`experiments/lab/lab_run_rev_t.txt`. Inputs are photos sent to the chat
(night yard 1102x817; dog in a dark yard 1280x960), cropped like the page to
726x545 and 853x640. No F30 photo of these scenes exists (OPEN LIMIT).

- **OBSERVATION**: the output is darker in the shadows, with deeper blacks
  and slightly richer greens; no visible artefacts on the comparison sheets
  (night yard ISO 100 and 3200, dog ISO 100).
- **OBSERVATION (numbers)**: night yard ISO 100 luma p1 17.9 -> 12.1, p50
  68.4 -> 60.3, p95 194.5 -> 197.7; dark band 18-29 B/G 0.756 -> 1.072.
  Dog ISO 100 p1 17.6 -> 9.8, p50 30.9 -> 22.1; dark band B/G 1.232 ->
  1.175 (input already blue). Night yard ISO 3200 clip_lo_4 0.07 -> 0.52 %.
- **OBSERVATION**: saved files at these sizes: night yard ISO 100 set 14/20
  204,703 B 4.14 bpp, ISO 3200 set 19/20 206,158 B 4.17 bpp; dog ISO 100 set
  3/20 267,088 B 3.91 bpp.
- **OPEN LIMIT**: the lab sizes are below the 2048 px capture, so the chroma
  noise cell is 1-2 px, not 4 px; the saved chroma noise there is lower than
  on a full capture. Sharpening is not modelled.

