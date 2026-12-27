# iPhone 17 Pro Max capture capabilities

What the iPhone camera stack gives us and what it does not: RAW formats, manual
controls, exposure, white balance, lens choices, ISP steps we cannot bypass.
State clearly what is verified on a real device and what is assumed.

## Entries

### 2026-12-26: what is known so far (from web sources and the user's phone)

Target device: iPhone 17 Pro Max (the user's phone). Most evidence below comes
from a browser page on that phone, not from a native app.

#### Camera hardware (FACT from published sources, not measured here)

- iPhone 17 Pro main camera: large sensor ("Type 1/1.28", about 71.5 mm2),
  about 24 mm equivalent main lens (Prodo Studios, via E16 in
  `experiments/experiment-log.md`). Sources: DPReview and Imaging Resource
  for the F30 side; Prodo Studios for the iPhone side.
- F30 for comparison: 1/1.7" Super CCD HR VI, 7.6 x 5.7 mm, 8 mm lens =
  36-108 mm equivalent, f/2.8-5 (DPReview, Imaging Resource).
- Resolution check on the user's phone: main "Back Triple Camera" stream is
  3840x2880 at 30 fps (OBSERVATION, debug JSON from the phone, E18).

#### What the browser path gives (page on the phone)

- **OBSERVATION (E18, real iPhone Safari, iOS 18.7 / Safari 27.2, standalone,
  landscape 956x440 CSS px):** `getUserMedia` gives "Back Triple Camera"
  3840x2880 at 30 fps; the page's 720x540 preview ran at 12 fps; a capture
  produced 2048x1536, JPEG 4:2:2, F30 Q set 8/20, 1,636,218 B, process 323 ms
  and encode 428 ms. No EXIF in the live stream (a video stream has none).
- **OBSERVATION (E20, screenshot of iOS Files Info for a saved page photo):**
  file 2048x1536, 1.2 MB, listed as "Display P3", JFIF 1.0.1, density 72,
  EXIF pixel size and TIFF orientation present. The page encoder wrote JFIF
  1.01, density 1/1 and no EXIF, TIFF or ICC. So the file on the phone was
  rewritten after save (HYPOTHESIS: iOS Share / Save to Files), and the
  colour tag changed. The page now writes an sRGB ICC profile (E23); the
  saved file on the phone was not checked again.
- **OBSERVATION (E26, first real app photo from the phone, sent after saving
  to iOS Photos):** file 1600x1200, 465,767 B; APP0 JFIF 1.01, APP1 Exif with
  only pixel size, APP13 Photoshop, APP2 ICC. The ICC is byte-identical to
  the prototype sRGB profile, so the photo came through the prototype
  encoder. The file was re-encoded (4:2:0, DRI 100, quant sums 378/614, not
  an F30 set) and the prototype EXIF (date, ISO, camera name) was replaced.
  So a Photos round trip keeps the ICC but loses the EXIF; the direct saved
  file (E25) is still not checked. Which step shrank the frame from the
  2048x1536 page capture to 1600x1200 is unknown (Photos or chat attach).
- **OBSERVATION (E28, real iPhone, rev -v Info sheet "Copy file check"):**
  the app's own 2048x1536 landscape JPEG starts with APP1 Exif 244 B
  (Make FUJIFILM, Model FinePix F30, Software F30 prototype, DateTime and
  DateTimeOriginal 2026:12:26 19:24:48 local, ISO 100, ExifVersion 0220,
  ColorSpace 1), then E0(16), E2(604), DB(197) (three tables), DD(4),
  C0(17), C4(418); 1,653,224 B, 4.2 bits/px. Result title on the phone:
  ISO 100, 2048x1536, 4:2:2, Q set 4/20, Q sum 83/118. So the saved-file
  EXIF is correct on the real device; the Photos copy still replaces it.
- **OBSERVATION (E51, real iPhone 17 Pro Max, iOS 18.7 / Safari 27.2,
  standalone, landscape 956x440 CSS px, debug JSON, 2026-12-27):** the
  JPEG-compressed preview runs on the phone. Stream 3840x2880 at 30 fps,
  preview 720x540, livePerf renderer cpu, fps 12, draw 56.4 ms, render
  84.5 ms, frame gap 97.4 ms. The FPS counter only rises after a decoded
  JPEG frame is drawn. F30 ISO 100 capture: 2048x1536, WebGPU, qset 8/20
  (115/170), 4:2:2, DRI 4, 1,581,481 B, 4.02 bpp, 138 ms + 314 ms. LS2
  Standard + JPEG Standard capture: 2048x1536, qset 19/20 (716/1114),
  4:2:2 horizontal, DRI 0, 527,006 B, 1.34 bpp, 622 ms + 170 ms; file
  check shows EXIF Make Panasonic, Model DMC-LS2, Software "LS2 prototype",
  ISO 80, ExifVersion 0220, segments E1(240), E2(604), DB(132), C0(17),
  C4(418), DD(4). Not checked on the phone: LS2 B&W Fine, Cyber-shot
  modes, preview block ratio, Save/share result and the file after iOS Save.
- **FACT (web research, E16):** a web page gets only a processed video stream
  from `getUserMedia`: no RAW (no ProRAW, no Bayer RAW), no manual shutter or
  ISO. Exposure and focus lock failed on iOS in one test while zoom and frame
  rate worked (MDN, laz.dev). The Camera app always computes the photo
  (multiframe merge, local tone mapping, sharpening, noise reduction), and
  Smart HDR / Deep Fusion / Photonic Engine have no off switch on current
  iPhones; Photographic Styles change tone and colour, not the amount of
  processing (iiwii.info, lenscraft.co.uk, prodostudios.com). ProRAW is RAW
  plus iPhone processing (same sources). Halide's Process Zero gives a
  single-frame, minimally processed capture (lux.camera), but that is a
  native app, not a web page.
- **ASSUMPTION:** the page input is an already processed phone frame. The F30
  pipeline stages (blur, colour, tone, shadow tint, noise, JPEG) run on top
  of it. The phone processing we cannot remove (smoothing, sharpening, tone
  mapping) is the main open gap in the live path (E16).
- **OBSERVATION (E11, E13, attachments):** photos sent from the phone carried
  a Display P3 ICC profile (for example the 1102x817 night yard file). The
  offline lab converts input from its ICC profile to sRGB before the page
  core runs (`tools/f30_lab.py`).
- **OPEN LIMIT:** sensor size is not the gap (iPhone main sensor is larger
  than the F30 sensor). The gap is processing and control: no RAW, no manual
  exposure or ISO, no way to turn off the phone's own sharpening and noise
  reduction in a web page.

#### What a native app could use (not built or tested here)

- Swift + AVFoundation + `AVCapturePhotoOutput` are the intended path for a
  native app (AGENTS.md references). They can query the real capture formats
  on the device, including Bayer RAW / ProRAW (with `AVCapturePhotoOutput`
  and `AVCapturePhotoSettings`), manual exposure, focus and white balance.
- Whether ProRAW or standard Bayer RAW is the better input for F30 rendering
  is not yet tested on the device. ProRAW is RAW plus Apple processing
  (FACT from web sources above), so it is not the same as sensor RAW.
- **OPEN LIMIT:** no native build, no format list, no RAW/JPEG comparison on
  the phone yet. Xcode is not installed on this computer and no iPhone is
  attached. All device facts above come from the browser page and from the
  user's screenshots and debug JSON.

#### Sources

- Apple AVFoundation and AVCapturePhotoOutput documentation (developer.apple.com),
  as listed in AGENTS.md.
- DPReview Fujifilm FinePix F30 review; Imaging Resource F30 review.
- iiwii.info, lenscraft.co.uk, prodostudios.com (iPhone processing, ProRAW,
  sensor size), MDN and laz.dev (`getUserMedia` on iOS), lux.camera (Halide
  Process Zero) — read during E16 research on 2026-12-25.
- Device observations: debug JSON and screenshots sent by the user (E18, E20,
  E26, E28, and the photo attachments used in E11, E13, E24).

### 2026-12-27: WebGPU and orientation on the phone browser (web research)

- **FACT**: WebGPU shipped in Safari 26.0 for iOS 26, iPadOS 26, macOS and
  visionOS (Apple Safari 26.0 release notes, 2025-09-15; WebKit "Features in
  Safari 26.0"). On iOS every browser uses WebKit, so Chrome/Firefox on the
  phone get the same WebGPU. caniuse lists Safari on iOS 26.0+ as supported;
  iOS 18.x has it off by default. Sources:
  https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes
  and https://webkit.org/blog/17333/webkit-features-in-safari-26-0
- **FACT**: iOS Safari does not support the web app manifest `orientation`
  member and does not support `screen.orientation.lock()` (MDN browser
  compat data, caniuse, openpwa.net). A PWA cannot lock the phone to
  landscape; the page must use one fixed layout that does not switch with
  orientation. This is why the app now has a single layout.
- **ASSUMPTION**: on iOS 26+ the prototype's WebGPU shaders compile and run
  in standalone mode. Checked only in Chromium 161 on macOS (Metal backend);
  the phone has not run the WebGPU path yet. The page falls back to its CPU
  core when `navigator.gpu` is missing or the device fails.
- **OPEN LIMIT**: the E18 debug record reports iOS 18.7 / Safari 27.2; the
  version pair looks inconsistent and the phone's WebGPU availability needs
  one check on the device (Info sheet debug JSON: `gpu.supported`, `gpu.ready`,
  `gpu.error`).

### 2026-12-27: WebGPU and video frame callbacks on iOS (web sources)

- **FACT**: WebGPU is on by default from iOS/iPadOS 26 and Safari 26
  (WebKit blog 17333; gpuweb wiki; caniuse: Safari on iOS 26.0-27.2
  supported). On iOS/iPadOS 17.4-18.7 it is off by default behind a
  "WebGPU" feature flag (caniuse; webgputest.com notes the older flag
  exists and that updating the system is the fix). So the same page can run
  the WebGPU path on iOS 26+ and the CPU path on iOS 18.x.
- **FACT**: `HTMLVideoElement.requestVideoFrameCallback` is supported on
  Safari and Safari on iOS from 15.4 (web-platform-dx feature page).
- **OBSERVATION** (Chromium 161, Metal, headless, 4K fake camera stream):
  with the GPU preview on `createImageBitmap` and rVFC gating the preview
  holds 30 fps; without it the 2D canvas crop of the 4K frame took 23 ms per
  frame and the preview fell to 20-28 fps.
- **UNRESOLVED LIMITATION**: no iPhone measurement yet. The phone debug JSON
  (`variables.renderer`, `variables.gpu.error`, `variables.livePerf`) will
  show whether the phone runs the WebGPU or CPU path and where frame time
  goes.

### 2026-12-27: real-iPhone run E54 (iPhone 17 Pro Max, iOS 18.7 / Safari 27.2)

- **OBSERVATION** (device debug JSON, F30 captures): `variables.gpu` reports
  supported true, ready true, failed false, dct true, mode `webgpu`, adapter
  apple; the F30 capture used `renderer: webgpu` (process 97 ms, encode
  189 ms). WebGPU is therefore available and works on this iOS 18.7 phone,
  although caniuse lists iOS 18.x as off by default (the phone may have the
  WebGPU flag on).
- **OBSERVATION** (device): LS2 and Cyber-shot captures run on the CPU core
  (`renderer: cpu`): LS2 total 1.7–2.4 s, Cyber-shot 1.7–6.2 s per 2048×1536
  shot; live preview 7–11 fps (LS2) and 3–6 fps (Cyber-shot). Only F30 has a
  GPU capture path.
- **OBSERVATION** (device): `variables.gpu` is null in the LS2 and Cyber-shot
  debug records even though it is filled in the F30 records of the same
  session. Reason not known (OPEN).
- **OBSERVATION** (device): baseline 2048×1536 4:2:2 JPEG with APP2 sRGB ICC
  and EXIF (Make, Model, Software, DateTime original/digitized, ISO,
  ExifVersion, ColorSpace 1) from all three cameras; file dates are phone
  local time (UTC+8).

### 2026-12-27: WebGPU capture engines for LS2 and Cyber-shot (E55)

- **FACT**: `prototype/compact-gpu.js` adds `LS2GPU` and `CYBERGPU` (GPU
  process + FDCT, core encoder with `opts.dct`, CPU fallback), built on the
  same WebGPU features the phone already ran for F30 in E54.
- **OBSERVATION** (Chromium 161, headless, Metal): both engines init on
  adapter apple; GPU and CPU process outputs differ by at most 1-2 codes with
  noise off; 2048x1536 GPU process+FDCT takes 66-70 ms vs 2.5-2.8 s on the
  CPU core; full UI capture flow records `renderer: webgpu` and correct EXIF.
- **OPEN LIMIT**: not yet run on the phone. The E54 LS2/Cyber-shot records
  had `variables.gpu: null` because those cameras had no engine; the registry
  attaches one now, so a phone run should show `gpu.mode: webgpu` there too.
  Preview is still CPU + JPEG for all cameras, so preview speed on the phone
  is unchanged.
