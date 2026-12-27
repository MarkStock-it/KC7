# Lumix DMC-LS2 reference dataset

Original Panasonic Lumix DMC-LS2 files used to measure and test the LS2
profile. The F30 set in `reference/raw/` is separate and not mixed with it.

## 2026-12-26: 79 verified original files

- **FACT** (checked with `tools/check_ls2_exif.py`, report
  `experiments/ls2_exif_check.txt`, catalog `reference/lumix/CATALOG.md`):
  79 JPEG files in `reference/lumix/raw/` (about 196 MB). Every file:
  Make `Panasonic`, Model `DMC-LS2`, Software `Ver.1.0`, ExifVersion
  `0220`. 78 files are 2560x1920 or 1920x2560; one is 2048x1536 (3 MP
  camera picture size, `LS2FAR2048.JPG`).
- **FACT** (orientation): 68 landscape (2560x1920, one 2048x1536), 11
  portrait (1920x2560). Portrait files: `LS2OUTAP0`, `LS2OUTDP0`,
  `LS2OUTFACP0`, `LS2OUTMP0`, `ls2_pb_01`, `_04`, `_08`, `_12`, `_14`,
  `_20`, `_25`.
- **FACT** (sources): two public review/test galleries, fetched
  2026-12-26:
  1. Imaging Resource, Panasonic Lumix DMC-LS2 review / test images
     (imaging-resource.com): test charts and studio series. File names start
     with `LS2` (`LS2hMULTI2560F/N`, `LS2DB_*`, `LS2DBI080..400`,
     `LS2FAR*`, `LS2FARI*`, `LS2RES*`, `LS2hSLI*`, `LS2LL*`, `LS2MAC*`,
     `LS2MUS*`, `LS2HOUSE*`, `LS2INF*`, `LS2OUT*`).
  2. Photography Blog, Panasonic Lumix DMC-LS2 review sample images
     (photographyblog.com): 25 files `ls2_pb_01.JPG` .. `ls2_pb_25.JPG`,
     5 MP Fine, mixed daylight, indoor, low light, macro, portrait.
- **FACT** (rejected files): `LS2hSLI080.JPG` was not original camera
  output (removed); files named `ls2_ir_YP*.JPG` had no camera EXIF (removed).
- **FACT** (licensing): both galleries publish samples for review and
  personal evaluation. The files are kept locally only for measurement and
  are not embedded in the app, deployed, or redistributed. Check each
  site's terms before any publication of the images.
- **FACT** (provenance): the source site is not stored in EXIF; it is
  recorded by the file name prefix and in this list. The cameras' own
  MakerNote and thumbnail are inside each APP1.

## What each series gives us

| series | files | use |
| --- | --- | --- |
| `LS2hMULTI2560F/N` | 2 | ColorChecker + Kodak grey + resolution targets in one scene; Fine and Normal; tone table, colour sheet, JPEG layout |
| `LS2DB_*` | 7 | same DaveBox scene in Natural, Standard, Vivid, Cool, Warm, B&W, Sepia at ISO 80: picture modes |
| `LS2DBI080/100/200/400` | 4 | ISO noise and detail on the same scene |
| `LS2FAR*`, `LS2FARI*` | 11 | detailed Far scene, Fine/Normal, modes, ISO series, white balance test scene |
| `LS2RES*`, `LS2hSLI*` | 10 | resolution chart, still life, colour patches at 100/200/400 |
| `LS2HOUSEWB*`, `LS2MUSWB*` | 5 | daylight/cloudy/halogen/auto white balance comparison |
| `LS2LL*`, `LS2MAC*`, `LS2INF*`, `LS2OUT*` | 15 | low light, macro, flash, indoor, portraits (4 portrait) |
| `ls2_pb_01..25` | 25 | real daylight/indoor/night scenes, 11 portrait files |

## Gaps and limits

- **OPEN LIMIT**: no RAW files exist for this camera (FACT: JPEG only), so
  sharpening, noise reduction and JPEG encoding cannot be fully separated.
- **OPEN LIMIT**: no paired LS2 and iPhone photograph of the same scene.
  All comparisons are cross-scene or reference re-render
  (`experiments/lumix-ls2-rendering-comparisons.md`).
- **OPEN LIMIT**: no lens test chart shot at several focal lengths beyond
  the IR resolution series (wide/tele variants exist for RES but not a
  distortion grid), so distortion is taken from the review text only.
- **OBSERVATION**: the PaintShop/Imaging Resource file naming is kept
  exactly as downloaded so checks can match files across tools.

## Checks

```
python3 tools/check_ls2_exif.py --quiet    # EXIF + sizes, writes report and catalog
python3 tools/ls2_jpeg_verify.py all       # encoder set choice on all 79 files
python3 tools/ls2_lab.py                   # re-render sheets and noise table
```
