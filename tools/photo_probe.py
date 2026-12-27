#!/usr/bin/env python3
"""Probe one real photo for F30 comparison metrics.

Written for the paired-scene check (docs/validation-methodology.md level 3)
when only one photo of the pair is at hand. It reports:

  - file facts: size, embedded ICC profile, EXIF camera tag if present
  - white clipping: share of pixels >= 251 in R, G, B (same rule as
    tools/f30_stats.py: clipB), plus >= 245 and luma >= 251
  - dark end: share of pixels <= 4 (clipD) and luma percentiles
  - block noise rows: 32 px blocks, lowest 20 % sigmaY per luma bin,
    luma sigma and chroma sigma (same rule as tools/f30_stats.py)
  - shadow tint: near-neutral pixels grouped by luma band, median R,G,B,
    B/G and R/G; targets from experiments/prototype_validation.txt
  - named regions: median RGB and CIELAB L*, C*, h_ab

Color handling: if the file has an ICC profile (for example Apple
Display P3), pixels are converted to sRGB before Lab and before the tint
ratios, so numbers can be compared with the F30 sRGB measurements. Raw
(profile) numbers are also printed for the clipping and tint sections when
they differ.

Limits (state these with the result):
  - a resized or re-encoded copy has less noise and different high-frequency
    detail than the camera file;
  - clipping and tint survive resizing; noise sigma does not;
  - no camera tag means the camera is inferred from image properties only.

Usage: python3 tools/photo_probe.py PHOTO.jpg
"""

import io
import sys

import numpy as np
from PIL import Image, ImageCms, ExifTags

BINS = [(0, 32), (32, 64), (64, 96), (96, 128), (128, 160), (160, 192),
        (192, 224), (224, 256)]
BLOCK = 32
FLAT_FRACTION = 0.20

# boxes in original image pixels (x0, y0, x1, y1); chosen on the attached
# night yard photo. They cover materials, not chart patches.
REGIONS = {
    "leaves bright": (390, 90, 520, 210),
    "leaves shaded": (380, 380, 520, 520),
    "leaf yellow": (250, 175, 330, 260),
    "skin cheek": (760, 490, 850, 560),
    "skin arm": (560, 420, 640, 540),
    "white shirt": (640, 640, 820, 800),
    "AC white": (122, 440, 168, 470),
    "concrete pillar": (800, 90, 880, 220),
    "wall dark": (30, 200, 100, 330),
    "ground dark": (330, 720, 500, 800),
    "sky": (560, 10, 640, 50),
    "wrist skin": (960, 330, 1005, 375),
}

# F30 targets from experiments/prototype_validation.txt (sRGB code values)
SHADOW_TARGETS = [(18, 29, "1.14-1.21"), (34, 46, "1.10-1.14"),
                  (60, 67, "~1.05"), (80, 90, "1.00-1.02")]


def srgb_to_lab(rgb):
    a = np.asarray(rgb, dtype=np.float64) / 255.0
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = a @ M.T
    xyz = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16.0 / 116)
    return np.array([116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])])


def lch(rgb):
    L, a, b = srgb_to_lab(rgb)
    return L, float(np.hypot(a, b)), float(np.degrees(np.arctan2(b, a)) % 360)


def noise_rows(a):
    h, w, _ = a.shape
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    Y = 0.299 * R + 0.587 * G + 0.114 * B
    bh, bw = h // BLOCK, w // BLOCK
    cut = lambda v: v[:bh * BLOCK, :bw * BLOCK].reshape(bh, BLOCK, bw, BLOCK).transpose(0, 2, 1, 3)
    Yb, Rb, Gb, Bb = cut(Y), cut(R), cut(G), cut(B)
    mean = Yb.mean(axis=(2, 3))
    sy = Yb.std(axis=(2, 3))
    sc = np.sqrt(0.5 * ((Rb - Gb).std(axis=(2, 3)) ** 2 + (Bb - Gb).std(axis=(2, 3)) ** 2))
    rows = []
    for lo, hi in BINS:
        sel = (mean >= lo) & (mean < hi)
        k = int(sel.sum())
        if k < 20:
            rows.append((lo, hi, k, None, None))
            continue
        v = sy[sel]
        idx = np.argsort(v)[:max(1, int(k * FLAT_FRACTION))]
        rows.append((lo, hi, k, float(np.median(v[:len(idx)])),
                     float(np.median(sc[sel][idx]))))
    return rows


def tint_bands(a):
    """Near-neutral pixels (chroma <= 10 % of luma, min 8 code), by luma band."""
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    Y = 0.299 * R + 0.587 * G + 0.114 * B
    ch = np.maximum(np.maximum(R, G), B) - np.minimum(np.minimum(R, G), B)
    neutral = ch <= np.maximum(8, 0.10 * Y)
    out = []
    for lo, hi in [(10, 18), (18, 30), (30, 46), (46, 60), (60, 75), (75, 95), (95, 140)]:
        sel = neutral & (Y >= lo) & (Y < hi)
        n = int(sel.sum())
        if n < 200:
            out.append((lo, hi, n, None))
            continue
        r, g, b = np.median(R[sel]), np.median(G[sel]), np.median(B[sel])
        out.append((lo, hi, n, (r, g, b)))
    return out


def main(argv):
    if len(argv) != 2:
        print(__doc__)
        return 2
    path = argv[1]
    src = Image.open(path)
    icc = src.info.get("icc_profile")
    prof = None
    if icc:
        try:
            pr = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            prof = ImageCms.getProfileDescription(pr).strip()
        except Exception:
            prof = "unknown"
    ex = {}
    raw_exif = src.info.get("exif")
    if raw_exif:
        e = Image.Exif(); e.load(raw_exif)
        for k, v in e.items():
            ex[ExifTags.TAGS.get(k, k)] = v
        for k, v in e.get_ifd(0x8769).items():
            ex["Exif." + str(ExifTags.TAGS.get(k, k))] = v

    raw = np.asarray(src.convert("RGB"), dtype=np.float32)
    if icc:
        dst = ImageCms.createProfile("sRGB")
        rgb = np.asarray(ImageCms.profileToProfile(
            src.convert("RGB"), ImageCms.ImageCmsProfile(io.BytesIO(icc)), dst,
            outputMode="RGB"), dtype=np.float32)
    else:
        rgb = raw
    R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    Y = 0.299 * R + 0.587 * G + 0.114 * B

    print("file: %s" % path)
    print("size: %dx%d   ICC: %s   EXIF camera: %s / %s" % (
        src.width, src.height, prof,
        ex.get("Make", "-"), ex.get("Model", "-")))
    print("EXIF tags: %s" % ", ".join(sorted(ex.keys())))
    print("\nWhite clipping (sRGB-converted pixels)")
    for name, ch in (("R", R), ("G", G), ("B", B), ("all>=", None)):
        if ch is None:
            v = ((R >= 251) & (G >= 251) & (B >= 251)).mean() * 100
        else:
            v = (ch >= 251).mean() * 100
        print("  >= 251 %-6s %5.2f %%" % (name, v))
    print("  luma >= 251  %5.2f %%" % ((Y >= 251).mean() * 100))
    print("  luma >= 245  %5.2f %%   luma >= 240  %5.2f %%" % (
        (Y >= 245).mean() * 100, (Y >= 240).mean() * 100))
    if icc:
        rr, gg, bb = raw[..., 0], raw[..., 1], raw[..., 2]
        print("  raw profile pixels >= 251: R %.2f G %.2f B %.2f %%" % (
            (rr >= 251).mean() * 100, (gg >= 251).mean() * 100, (bb >= 251).mean() * 100))
    print("\nDark end")
    print("  <= 4: R %.2f G %.2f B %.2f %%" % tuple(
        (c <= 4).mean() * 100 for c in (R, G, B)))
    yp = np.percentile(Y, [0.1, 1, 5, 25, 50, 75, 95, 99])
    print("  luma p0.1/p1/p5/p25/p50/p75/p95/p99: " +
          " ".join("%.0f" % v for v in yp))
    print("  min luma %.0f" % Y.min())

    rows = noise_rows(rgb)
    print("\nBlock noise (32 px blocks, lowest 20 %% by sigmaY per luma bin)")
    print("  luma bin     blocks   sigY   sigC")
    for lo, hi, k, sy, sc in rows:
        if sy is None:
            print("  %3d-%-3d       %5d   -" % (lo, hi, k))
        else:
            print("  %3d-%-3d       %5d  %5.2f  %5.2f" % (lo, hi, k, sy, sc))
    mids = [r for r in rows if r[0] >= 64 and r[1] <= 192 and r[3] is not None]
    if mids:
        print("  sigY_mid (f30_stats rule, bins 64-192): %.2f   sigC_mid: %.2f" % (
            np.mean([r[3] for r in mids]), np.mean([r[4] for r in mids])))

    print("\nShadow tint, near-neutral pixels (chroma <= 10 %% luma)")
    print("  luma band     n        R    G    B    B/G    R/G   F30 target B/G")
    tg = {lo: t for lo, hi, t in SHADOW_TARGETS}
    for lo, hi, n, v in tint_bands(rgb):
        if v is None:
            print("  %3d-%-3d   %6d   -" % (lo, hi, n))
        else:
            r, g, b = v
            t = ""
            for tlo in tg:
                if abs(tlo - lo) < 6:
                    t = tg[tlo]
            print("  %3d-%-3d   %6d  %5.0f %4.0f %4.0f  %5.2f  %5.2f   %s" % (
                lo, hi, n, r, g, b, b / g, r / g, t))

    print("\nRegions (median RGB, Lab LCh)")
    print("  region             x0  y0   x1   y1    R    G    B      L*    C*   h_ab")
    for name, (x0, y0, x1, y1) in REGIONS.items():
        p = rgb[y0:y1, x0:x1].reshape(-1, 3)
        m = np.median(p, axis=0)
        L, C, h = lch(m)
        print("  %-16s %4d %3d %4d %4d  %4.0f %4.0f %4.0f  %5.1f %5.1f %5.1f" % (
            name, x0, y0, x1, y1, m[0], m[1], m[2], L, C, h))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
