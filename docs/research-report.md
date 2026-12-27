# Research report: FinePix F30 rendering on iPhone 17 Pro Max

Date: 2026-12-25
Status: first draft, phase 0 (research). No app code exists yet.

This report answers items A to J of the first assignment in `AGENTS.md`.

## Labels used for each claim

- **FACT**: checked in a named source, or checked on this computer.
- **OBSERVATION**: a reviewer's or our own measured or seen result.
- **ASSUMPTION**: an engineering choice, not yet proven.
- **HYPOTHESIS**: a claim we must test with an experiment.
- **OPEN LIMIT**: a known limit we cannot remove.

Sources are named in brackets.

## Sources read for this report

- [DPR] DPReview, Fujifilm FinePix F30 review, 2006-07-25:
  https://www.dpreview.com/reviews/5547335084/fujifilmf30/
- [IR] Imaging Resource, F30 review, 2006-08-19:
  https://www.imaging-resource.com/cameras/fujifilm-f30-review/
- [IR-test] Imaging Resource, F30 test shots:
  https://www.imaging-resource.com/cameras/fujifilm-f30-review/test/
- [IR-gallery] Imaging Resource, F30 gallery:
  https://www.imaging-resource.com/cameras/fujifilm-f30-review/gallery/
- [IR-spec] Imaging Resource, F30 specs table:
  https://www.imaging-resource.com/PRODS/F30/F30DAT.HTM
- [FUJI] Fujifilm press release for the F30, 2006-02-14 (Japanese):
  http://www.fujifilm.co.jp/news_r/nrj1487.html
- [DPR-news] DPReview news, F30 announcement, 2006-02-14:
  https://www.dpreview.com/articles/9625660358/fujif30
- [AVF] Apple, AVCapturePhotoOutput:
  https://developer.apple.com/documentation/avfoundation/avcapturephotooutput
- [AVF-raw] Apple, Capturing photos in RAW and Apple ProRAW formats:
  https://developer.apple.com/documentation/avfoundation/capturing-photos-in-raw-and-apple-proraw-formats
- [AVF-proraw] Apple, isAppleProRAWEnabled:
  https://developer.apple.com/documentation/avfoundation/avcapturephotooutput/isappleprorawenabled
- [WWDC21] Apple, Capture and process ProRAW images, WWDC21 session 10160:
  https://developer.apple.com/videos/play/wwdc2021/10160
- [APPLE-spec] Apple Support, iPhone 17 Pro Max tech specs:
  https://support.apple.com/en-us/125091
- [GSM] GSMArena, iPhone 17 Pro Max review, camera page:
  https://www.gsmarena.com/apple_iphone_17_pro_max-review-2884p6.php
- [LOC] Library of Congress, Apple ProRAW format description:
  https://www.loc.gov/preservation/digital/formats/fdd/fdd000594.shtml
- [WWDC26-lab] Apple, Camera and Photo Technologies Group Lab, WWDC26 session 8018
  (read as a search excerpt, not the full video).

## Checks on this computer (2026-12-25)

- **FACT**: Xcode is not installed. `xcodebuild` fails because only
  CommandLineTools is active. So this computer cannot build or run an iOS app.
- **FACT**: `swiftc` 5.10 is present and can build macOS command-line tools.
- **FACT**: Python 3.9.6 is present with numpy 2.0.2 and Pillow 11.3.0.
- **FACT**: macOS 14.3 on arm64.
- **FACT**: the workspace is not a git repository.
- **FACT**: OpenCV was not checked on this computer.

---

## A. FinePix F30 image characteristics

### Hardware and format

- **FACT**: sensor is a 1/1.7 inch Super CCD HR, sixth generation, 6.3 million
  effective pixels [DPR][FUJI][IR-spec].
- **FACT**: pixel pitch is about 2.51 micrometres [IR-spec]. Sensor area is
  given as 7.6 x 5.7 mm (43 mm2) [IR][DPR].
- **FACT**: Fujifilm says the Super CCD HR has its photodiodes turned 45 degrees
  from the normal square grid, with octagonal shapes, to get more light
  [FUJI]. This is the "honeycomb" layout.
- **FACT**: the processor is named Real Photo Processor II by DPReview
  [DPR-news] and "Real Photo Engine II" by Fujifilm [FUJI]. It adds a stronger
  "double noise reduction": low-frequency and high-frequency noise are handled
  in separate steps [FUJI][IR].
- **FACT**: output is JPEG only, Exif 2.2. There is no RAW or TIFF mode
  [DPR][IR-spec].
- **FACT**: main size is 2848 x 2136 (4:3, 6.1 MP). There is also 3024 x 2016
  (3:2) [DPR][FUJI].
- **FACT**: lens is 8 to 24 mm (36 to 108 mm equivalent), f/2.8 to f/5.0 at
  full zoom, f/2.8 to f/8 aperture range [DPR][IR-spec][FUJI].
- **FACT**: ISO is 100, 200, 400, 800, 1600, 3200, plus auto [DPR].
- **FACT**: JPEG Fine at 6 MP is about 3.0 MB; JPEG Normal is about 1.5 MB
  [DPR]. Real gallery files are 1.4 to 3.3 MB [IR-gallery].
- **OPEN LIMIT**: the camera gives no RAW file. We only see its final JPEG.
  So we can reproduce the camera's finished rendering, not its sensor data.
  Any color matrix or tone curve we estimate describes "sensor plus processor
  plus JPEG encoder" as one block.

### Colour

- **OBSERVATION**: DPReview says colours are "a little less saturated than many
  consumer cameras", "natural and accurate". It also says "Chrome" mode is the
  high-saturation option [DPR].
- **OBSERVATION**: Imaging Resource says the F30 often has a slight warm cast,
  especially outdoors; it oversaturates strong reds and blues a little; reds
  move toward orange and cyan toward blue; skin tones came out a bit too pink
  and warm [IR].
- **OBSERVATION**: DPReview measured the auto white balance under incandescent
  light: red +9.6 %, blue -9.9 %. Under fluorescent light: red +3.4 %,
  blue -12.4 %. These are average errors, so a warm cast remains in low light
  [DPR].
- **ASSUMPTION**: the target look is the "Standard" colour mode, not "Chrome".
  The reviews describe Standard as the default that is close to natural.
- **HYPOTHESIS**: a 3 x 3 colour matrix plus a tone curve can carry most of
  the colour look, and a small hue-dependent correction can cover the
  red-to-orange and cyan-to-blue shifts. This must be tested on a colour chart.

### Tone, contrast, highlights, shadows

- **OBSERVATION**: DPReview describes a steep tone curve in the JPEG: very
  hard cut-off in shadows and highlights, but fairly flat mid-tones. Bright
  scenes look flat, and the lightest and darkest tones clip [DPR].
- **OBSERVATION**: DPReview says the camera tends to overexpose bright scenes.
  It recommends -0.67 EV exposure compensation in bright light. It suspects
  the shadow cut-off hides noise at higher ISO [DPR].
- **OBSERVATION**: Imaging Resource sees high contrast, washed-out highlights
  and deep shadows in its sunlit test; the shadow losses include noise
  reduction blur [IR].
- **OBSERVATION**: purple fringing appears at strong high-contrast edges and
  around specular highlights, mostly at the wide end [DPR].
- **OPEN LIMIT**: two reviewers agree on "high contrast, clipped ends, flat
  mid-tones", but no numeric tone curve is published. We must measure it from
  F30 gray-scale test images [IR-test].

### Noise and detail

- **OBSERVATION**: ISO 100 to 400 output is clean with good detail. ISO 800 is
  usable with slight fine-detail loss. ISO 1600 loses more fine detail to
  noise reduction. ISO 3200 has heavy noise reduction and colour bleeding
  [DPR][IR].
- **OBSERVATION**: the F30 has clearly lower luminance and chroma noise than
  the FinePix F10 and a class of 6 MP CCD cameras, at the same ISO [DPR].
- **OBSERVATION**: noise reduction blurs low-contrast fine detail such as hair
  and leaves, giving a "watercolour" look. Detail in high-contrast edges
  remains [DPR][IR].
- **OBSERVATION**: the F30 has more in-camera sharpening than the F10, and
  visible edge enhancement on high-contrast subjects [DPR][IR].
- **OBSERVATION**: resolution is about 1700 to 1750 lines per picture height
  in DPReview's chart test and 1300 to 1400 lines in Imaging Resource's test
  [DPR][IR]. The tests and units differ, so do not mix the two numbers.

### Lens

- **OBSERVATION**: barrel distortion at wide is 0.3 % [IR] or 0.5 % [DPR].
  There is no measurable distortion at tele, and no visible vignetting [DPR]
  [IR]. These two values differ; both are low.
- **OBSERVATION**: corners are soft at wide angle, mostly on the left side in
  Imaging Resource's sample. Tele corners are better [IR].
- **OBSERVATION**: chromatic aberration is moderate, about 5 to 6 pixels at
  the worst wide corner and 3 to 4 pixels at tele [IR].

### Other behaviour

- **OBSERVATION**: the built-in flash is strong for its size. "Intelligent
  flash" raises ISO and lowers flash power to balance subject and background
  [DPR]. Flash skin tones and colour chart results were rated good [DPR].
- **OBSERVATION**: the automatic flash mode often picks ISO 800, which DPReview
  lists as a fault [DPR].
- **FACT**: the camera has no image stabilisation [DPR][IR-spec].

---

## B. Reference image collection strategy

### Legal position

- **FACT**: the Imaging Resource gallery lists 14 real gallery files of
  2848 x 2136 (two are rotated to 2136 x 2848) with size, exposure, focal
  length and ISO for each [IR-gallery].
- **OBSERVATION**: the test pages link to studio test shots per ISO (100 to
  3200), colour chart shots, the sunlit portrait, the indoor portrait and
  ISO/noise series [IR-test].
- **OPEN LIMIT**: these images belong to their publishers and the photographer.
  We may keep a small local set for private analysis. We must not publish them,
  and must not put them in the repository.

### Rules for the dataset

- **ASSUMPTION**: keep the images in `reference/raw/` with a `.gitignore` rule,
  so no copyrighted file enters git. Store only links, hashes and measured
  numbers in `research/reference-dataset.md`.
- **ASSUMPTION**: record for each image: source URL, date downloaded, SHA-256
  hash, file size, full EXIF dump, and a label of the scene class.
- **ASSUMPTION**: scene classes follow the project prompt: daylight, portrait,
  indoor light, direct flash, night, low light, high contrast. Add one more:
  studio targets (colour chart, gray ramp, resolution chart).

### Verification before use

- **FACT**: the F30 writes Exif 2.2 JPEG [DPR][FUJI].
- **ASSUMPTION**: accept an image only when Exif Make is FUJIFILM, Exif Model
  is FinePix F30, the pixel size is one of the native sizes (2848 x 2136,
  3024 x 2016, 2048 x 1536, 1600 x 1200, 640 x 480), and exposure fields are
  present. Reject anything that fails.
- **OBSERVATION**: the gallery names start with `YDSCF` and the sizes match
  the F30 native sizes, which fits the model [IR-gallery]. Do not rely on the
  name alone. Other FinePix cameras have the same look on the outside.
- **OPEN LIMIT**: most online files are re-encoded. An image can have correct
  EXIF and still be a resized copy. Check JPEG quantization tables and file
  size against expected values (Fine about 3.0 MB, Normal about 1.5 MB) [DPR].

### What to take first

1. **FACT**: the studio multi-target at Fine quality, which has a full
   Macbeth colour chart and a gray scale [IR-test]. Use it for colour and tone.
2. The ISO series (100, 200, 400, 800, 1600, 3200) for noise and detail loss.
3. The sunlit portrait and the indoor portrait for highlight and shadow.
4. Ten to fifteen gallery photos across the scene classes for human checks.

- **OPEN LIMIT**: we cannot control a 2006 test scene, and the iPhone cannot
  shoot the same studio poster. Tier 1 validation compares statistics of the
  same kind of target (our own colour chart shot on both). Tier 2 validation
  needs the physical F30 camera and the same scene. Ask the owner later if an
  F30 is available.

- **OBSERVATION (update 2026-12-25)**: the Imaging Resource files were
  fetched later with browser-like HTTP headers. The studio targets are now in
  the set. Also, the F30 quantization tables are not fixed: see
  `research/f30-image-science.md` for the measured tables and the ISO series.

---

## C. iPhone 17 Pro Max capture capabilities and limits

### Hardware

- **FACT**: three rear cameras, all 48 MP: main 24 mm f/1.78, ultra wide 13 mm
  f/2.2 with 120 degree view, telephoto 100 mm f/2.8 with 4x zoom
  [APPLE-spec].
- **FACT**: the 2x (48 mm) setting is a crop of the main camera and gives
  12 MP. The 8x (200 mm) setting is a crop of the tele camera and gives 12 MP
  [APPLE-spec][GSM].
- **FACT**: sensor sizes reported by GSMArena: main about 1/1.28 inch, ultra
  wide and tele about 1/2.55 inch [GSM].
- **FACT**: the main sensor is a quad-pixel (48 MP) design: normal photo mode
  bins 4 pixels into 1 and gives 12 or 24 MP [GSM][APPLE-spec].

### Capture paths we can request from AVFoundation

- **FACT**: `AVCapturePhotoOutput` delivers stills as processed JPEG or HEIF,
  as DNG in Bayer RAW, or as DNG in Apple ProRAW. RAW plus processed at the
  same time is supported [AVF][AVF-raw].
- **FACT**: ProRAW needs `isAppleProRAWSupported`, then
  `isAppleProRAWEnabled = true`, set before the session starts
  [AVF-raw][AVF-proraw].
- **FACT**: Apple says ProRAW files are demosaiced and partly processed, still
  scene-referred, and can come from modes that fuse several captures
  [AVF-proraw].
- **FACT**: ProRAW is a DNG 1.6 file with 12-bit lossless RGB, made by an
  adaptive curve that Apple says reaches up to 14 stops; typical files are
  10 to 40 MB [WWDC21][LOC].
- **FACT**: from the WWDC26 lab excerpt: native Bayer RAW on a quad-pixel
  sensor is limited to the binned resolution, while ProRAW can give 48 MP
  because it is already demosaiced and linear [WWDC26-lab].
- **OBSERVATION**: the same lab excerpt says Bayer RAW is one frame, while a
  bracketed Bayer capture spaces frames about 0.1 to 0.25 s apart and ProRAW
  about 0.3 s (from a third-party summary). Treat timing numbers as unverified
  until we measure on device.
- **FACT**: Apple says standard RAW skips the pipeline's advanced processing,
  and that processed HEIF/JPEG is fused from several frames by Smart HDR, Deep
  Fusion or Night mode [AVF-raw][WWDC21].

### Mismatches with the F30

- **FACT**: the F30 wide end is 36 mm equivalent. The iPhone main camera is
  24 mm. A 1.5x crop of the main camera would give 36 mm [APPLE-spec][DPR].
- **FACT**: the F30 tele end is 108 mm. The iPhone tele camera is 100 mm
  [APPLE-spec][DPR]. These are close.
- **HYPOTHESIS**: shooting with the main camera and cropping to 36 mm gives
  the closest field of view to the F30 wide end, at about 8 MP from a 12 MP
  binned frame (or more from a 48 MP ProRAW frame).
- **OPEN LIMIT**: depth of field cannot match. The F30 lens at 8 mm f/2.8 on a
  7.6 x 5.7 mm sensor gives almost everything in focus. The iPhone main camera
  at f/1.78 on a much larger sensor gives a shallower depth of field. The iPhone
  aperture is fixed. We can at most state this gap, not remove it.
- **OPEN LIMIT**: the iPhone flash is an LED, not a small xenon tube. Its light
  pattern and colour will not match the F30 flash. We can match white balance
  and tone after the flash, not the light itself.
- **OPEN LIMIT**: the F30 has no stabilisation and no multi-frame merging.
  Do not add iPhone-style multi-frame HDR if we want F30 behaviour. This is a
  design choice: emulate a 2006 single-frame camera, not a 2026 phone.
- **OPEN LIMIT**: this computer has no Xcode and no iPhone. No fact in this
  report about device behaviour was checked on a real device.

- **ASSUMPTION**: what the app can set manually: exposure duration, ISO within
  the device range, white balance gains, focus, and lens choice. Query the
  real ranges with `AVCaptureDevice` before relying on any value.

---

## D. RAW versus processed image acquisition

| Path | What the file holds | Apple work already done | F30 fit |
| --- | --- | --- | --- |
| Processed HEIF or JPEG | 8-bit, display-referred image | Demosaic, denoise, local tone mapping, sharpening, multi-frame merge, Apple colour look | Low: Apple's look is baked in, and we cannot separate its stages |
| Bayer RAW (DNG) | One frame of sensor mosaic, about 12 MP binned on this phone | Demosaic only in our decoder; no fusion, no Apple tone map | High purity, but single-frame noise is higher |
| Apple ProRAW (DNG) | Already demosaiced linear RGB, 12-bit, often fused from several frames, 12 or 48 MP | Demosaic and multi-frame fusion; scene-referred, not tone mapped | Medium-high: low noise and high range, but Apple fusion is not F30 behaviour |

- **FACT**: the table rows come from [AVF-raw], [AVF-proraw], [WWDC21] and
  [WWDC26-lab].
- **HYPOTHESIS**: ProRAW is the best practical input. Reason: it keeps wide
  dynamic range and low noise for our own tone curve and colour matrix, while
  Bayer RAW on this phone is limited to 12 MP and one frame.
- **HYPOTHESIS**: Bayer RAW may fit the F30 better in one way: the F30 also
  sees one frame with real sensor noise. Our noise stage would then start from
  real noise, not synthetic noise.
- **OBSERVATION risk**: ProRAW is "partly processed" by Apple, and Apple does
  not publish the steps [AVF-proraw]. Its fusion and denoise could remove detail
  in ways we cannot undo.
- **ASSUMPTION per prompt**: do not discard the processed path without a test.
  It is the baseline. If the processed path already sits close to the F30 on
  some measure, that is useful evidence about what is missing.
- **Plan**: capture the same scene on all three paths, with the same framing
  and light. Compare dynamic range, noise versus signal, colour after a neutral
  matrix, and edge detail. Pick the base from numbers, not from preference.

---

## E. Proposed rendering pipeline

All stages work on scene-linear float data until the tone stage. Each stage
has its own module, a versioned set of parameters, and an on/off switch for
ablation tests.

0. **Input and colour management.** Decode DNG with Core Image `CIRAWFilter`
   [AVF-raw]. Move to a wide linear working space (float16 on GPU). Never clip
   between stages. Keep the original file untouched.
1. **Crop and framing.** Optional crop to 36 mm equivalent on the main camera.
   Record the crop factor.
2. **White balance and adaptation.** **HYPOTHESIS**: keep the capture's white
   balance when it is neutral. Add a measured small warm shift for indoor
   scenes, taken from the F30 auto white balance errors (red +9.6 %, blue
   -9.9 % under incandescent) [DPR]. Do not hard-code a tint for all scenes.
3. **Camera colour response.** A 3 x 3 matrix from iPhone linear RGB to the
   F30's output colour, fitted on colour-chart pairs (our chart shot on the
   iPhone against F30 chart images). Then an optional small hue-dependent
   correction for the red-to-orange and cyan-to-blue shifts [IR]. A 3 x 3 matrix
   alone cannot bend hues, so plan for a 3D lookup table only if the matrix
   leaves a measured error.
4. **Tone response.** One global curve fitted on gray-ramp pairs. The reviews
   say: steep shoulder, hard toe, flat mid-tones [DPR][IR]. Model it as a
   monotone curve or a small set of control points, not as an added contrast
   slider.
5. **Highlight and shadow cut-off.** Part of stage 4. **ASSUMPTION**: do not
   copy the F30's exposure error (overexposure in bright light) [DPR]. Copy its
   tone shape, not its faults. State this choice in the app notes.
6. **Noise model.** Measure luminance and chroma noise against signal level in
   the F30 ISO series. Apply a signal-dependent noise model with the same
   statistics, and a smoothing step that removes low-contrast detail like the
   F30's noise reduction does [DPR][IR]. This is measured noise behaviour, not
   a grain overlay. **OPEN LIMIT**: it cannot reproduce the Super CCD pixel
   pattern. Keep this stage off at ISO 100 unless data shows it helps.
7. **Detail and sharpening.** Fit an edge profile from F30 high-contrast chart
   edges. Use an unsharp mask or edge-aware sharpen with a measured radius and
   amount. **HYPOTHESIS**: a small amount of blur on low-contrast areas closes
   the gap to the F30 noise reduction.
8. **Resolution and resampling.** Output at 2848 x 2136 (or 3024 x 2016, 3:2).
   Downsample with a good kernel. Optional later stage: soft corners at wide
   [IR]. Do not add lens distortion or vignette; the F30 has almost none [DPR]
   [IR].
9. **JPEG encoding.** Extract the quantization tables from real F30 files
   (JPEG DQT segments). **HYPOTHESIS**: the F30 uses fixed tables per quality
   level, likely standard ones. Test the tables on our output. Use 4:2:0 chroma
   subsampling if the F30 files show it. Check file size against 1.5 MB
   (Normal) and 3.0 MB (Fine) [DPR].

- **OBSERVATION**: the F30 has no local tone mapping. Adding local contrast
  would move us away from the F30, not closer. Keep any local operator off by
  default.
- **ASSUMPTION**: order matters. Tone before or after noise changes the look.
  Keep the order above (like a camera: noise is in the sensor data, then tone,
  then sharpen, then JPEG) so each stage stays explainable.

---

## F. Recommended tools and architecture

### App (target device)

- **ASSUMPTION**: Swift with AVFoundation for capture and Metal for processing.
  Reason: 12 MP float stages on the CPU are too slow for live use, and Metal
  keeps data on the GPU.
- **ASSUMPTION**: use Core Image only for DNG decoding (`CIRAWFilter`). Do the
  F30 stages in our own Metal compute kernels, because each stage needs exact
  control and we must be able to test it alone.
- **ASSUMPTION**: one protocol `Stage` with `apply(texture, params)`. A
  pipeline is an ordered list of stages from a Codable config. A config file
  names the preset, for example `f30_standard_v1`.
- **ASSUMPTION**: two entry points: live view with a preview path (lower
  cost) and full-quality path for the saved photo. Keep the original DNG.
- **ASSUMPTION**: skip Design MCP and hosting in the early phases. There is
  no interface to design yet, and the prompt says the interface is secondary.
- **OPEN LIMIT**: OpenCV was listed as a source in the prompt. Do not add it
  to the iOS app: it is a large dependency and it does not use Metal for our
  custom math. It is fine for offline analysis scripts.

### Research and analysis (this computer)

- **FACT**: Python 3.9 with numpy and Pillow is present.
- **ASSUMPTION**: write all analysis scripts in Python with numpy and Pillow.
  If DNG parsing is needed here, check for a library first (for example
  rawpy or tifffile); do not write a DNG decoder from scratch.
- **ASSUMPTION**: keep the repo layout:
  - `app/` iOS project (later phase)
  - `tools/` Python analysis scripts
  - `reference/` local images, git-ignored
  - `research/`, `experiments/`, `docs/` the notebook
- **FACT**: Xcode is missing on this computer. Phase 1 needs a Mac with Xcode
  and a connected iPhone 17 Pro Max.

---

## G. Validation methodology

### Two tiers

- **Tier 1, statistics on matching targets.** Shoot our own targets on the
  iPhone: a Macbeth-style colour chart, a gray ramp, a resolution chart, a
  white textured cloth, and a dark textured cloth. Compare our output with F30
  studio test images of the same kind of target [IR-test]. This needs no F30
  camera.
- **Tier 2, paired real scenes.** Only if the owner has a physical F30: same
  scene, same light, both cameras. This is the strongest check.
- **OPEN LIMIT**: today we do not know whether the owner has the F30 camera.
  Ask before tier 2 planning.

### Measures

- Colour: mean and max Delta E 2000 on chart patches. Report in sRGB and in
  Lab. Record the viewing illuminant.
- Tone: gray ramp output plotted against input, in stops. Report the shoulder
  and toe points and the mid-tone slope.
- Clipping: percent of pixels below a dark threshold and above a bright
  threshold, per channel.
- Noise: standard deviation of a flat patch per channel against patch
  brightness, at each ISO. Compare luminance and chroma separately.
- Detail: 10 to 90 % edge rise distance on high-contrast chart edges, and a
  flat-patch-to-edge sharpness ratio to see sharpening halos.
- Low-contrast detail: local contrast in hair, cloth, or foliage patches.
  This is where F30 noise reduction shows [DPR][IR].
- Size and encoding: file size and quantization tables against F30 files.
- Human check: blind side-by-side pairs, no labels, one question at a time
  ("which one is the F30?"). Keep the answers in `experiments/`.
- **ASSUMPTION per prompt**: no single score. A change counts as an
  improvement only if it wins on the measures it targets and does not lose on
  human check. Numerical match alone is not a pass.
- **OPEN LIMIT**: Delta E needs the correct chart patch positions. Record crop
  coordinates per image in a small JSON file, not by eye each time.

---

## H. Technical uncertainties and needed experiments

1. What is the F30 tone curve? **HYPOTHESIS**: a steep shoulder and toe with
   flat mid-tones can be fitted from the gray ramp in the studio test image
   [IR-test]. Experiment: extract patch means from the gray scale, fit a curve,
   check the error.
2. Are F30 JPEG quantization tables fixed and extractable? Experiment: parse
   DQT segments from gallery files, compare across files.
3. Which iPhone ISO maps to which F30 ISO? Experiment: shoot a gray card at
   each iPhone ISO, compare noise statistics to the F30 ISO series.
4. Does ProRAW or Bayer RAW give a better base for the F30 look? Experiment:
   three-path capture of one scene, compare range, noise, colour, detail.
5. Does ProRAW fusion or denoise remove detail the F30 keeps? Experiment:
   compare Bayer RAW and ProRAW on fine text and low-contrast cloth.
6. Is the F30 colour look linear enough for one 3 x 3 matrix? Experiment:
   fit on chart patches, look at residual hue error. Add a 3D lookup table
   only if the error is real and visible.
7. Does the processed iPhone path already sit close to the F30 in some scenes?
   Experiment: baseline numbers from processed HEIF against F30 references.
8. How much of the F30 look is the lens (soft corners, chromatic aberration,
   purple fringing)? Experiment: compare wide and tele reference images;
   decide if lens character is worth a later stage.
9. What is the depth-of-field gap in practice for portrait distances?
   Experiment: test shots at 1 m, 2 m and 5 m.
10. Should the app copy F30 faults (overexposure in bright light, warm casts)?
    **ASSUMPTION**: no. Copy the rendering, not the mistakes. Revisit only if
    the owner asks for full fault fidelity.
11. Do F30 camera files on the web survive re-encoding? Experiment: check DQT,
    dimensions and file size against expected values.

---

## I. Phased implementation roadmap

Each phase ends with a written entry in `experiments/` or `research/`.

- **Phase 0, reference data and offline kit (this computer, no device).**
  Build the reference catalog with hashes and EXIF checks. Write Python tools:
  read JPEG stats, DQT tables, gray patch values, noise against brightness,
  edge profiles. Measure the F30 references. No app code.
  Exit: numbers in `research/f30-image-science.md`.
- **Phase 1, device probe.** Small Swift app that prints camera devices, lens
  types, `availableRawPhotoPixelFormatTypes`, ProRAW support flags, exposure
  and ISO ranges. Captures one scene on all three paths, with a JSON sidecar.
  Needs Xcode and the phone.
  Exit: report D answered with measured values, not guesses.
- **Phase 2, prototype in Python.** Apply the F30 stages to the Phase 1 files
  offline. Tune against the phase 0 numbers. Fast to change, slow to run.
  Exit: first visual comparison pairs and first metric table.
- **Phase 3, Metal pipeline.** Port the stages that survive phase 2 into
  Metal compute kernels in the app. Test each stage on the same files and
  check the output matches the Python prototype within a small tolerance.
  Exit: on-device processing of a saved photo, one original file untouched.
- **Phase 4, minimal camera app.** Live capture, one F30 preset, preview, save.
  No extra features. No custom interface design yet.
- **Phase 5, validation and refinement.** Tier 1 and, if available, tier 2.
  ISO-dependent settings, flash scene settings, failed-approach log.

- **OPEN LIMIT**: phases 1 and 3 to 5 need Xcode and a real iPhone 17 Pro Max.
  Neither is on this computer.

---

## J. Small first milestone

**M0: reference data and measurement kit, done on this computer.**

Can be built and tested today with the tools that exist here (Python 3.9,
numPy, Pillow).

Deliverables:

1. `reference/raw/` with a `.gitignore` rule, and a `reference/CATALOG.md` or
   TSV with source URL, date, SHA-256, file size, EXIF summary, scene class.
2. A verification script `tools/check_f30_exif.py`. It accepts or rejects a
   file with the rules in section B, and prints a reason.
3. A stats script `tools/f30_stats.py` that prints, for one F30 image:
   size, DQT tables, percent of clipped dark and bright pixels, per-channel
   noise on flat patches, and gray ramp values.
4. Ten to fifteen verified F30 reference images, chosen per section B, kept
   out of git.
5. One page of measured results in `research/f30-image-science.md`, each claim
   labeled.

Test for M0: run both scripts on every image. Every result is either a number
or an explicit reason the image was rejected. No hand edits to numbers.

What M0 cannot do: anything that needs the iPhone or Xcode. That is M1
(device probe), as in Phase 1.

---

## Short critique of our own assumptions

- **OBSERVATION**: the biggest risk is that neither Apple path is close to the
  F30 base data. The F30 is a single-frame small sensor with strong noise
  reduction; the iPhone is a multi-frame large sensor with modern processing.
  We can match the final appearance of its JPEG, but the underlying noise and
  detail structure will differ.
- **OBSERVATION**: the "F30 look" described by the two reviews has two sides:
  clean low-light output (strength) and clipped contrast in sunlight (fault).
  The project must choose which one to copy, scene by scene. This report
  proposes copying the rendering, not the exposure faults.
- **HYPOTHESIS**: a good result is possible with a colour matrix, one tone
  curve, a mild sharpening match and the F30 JPEG quantization. Noise modeling
  and lens character are optional extras to judge later with numbers.
- **OPEN LIMIT**: no claim here was tested on an iPhone 17 Pro Max or on a
  real F30. All device and camera claims come from published sources until
  the experiments in section H run.
