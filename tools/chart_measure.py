#!/usr/bin/env python3
"""Measure ColorChecker patches in the F30 reference images.

Two charts exist in the reference set:
  --chart sli    mini ColorChecker in the still life (f30_ir_SLI*.jpg),
                 6 columns x 4 rows, standard ColorChecker order.
  --chart multi  big ColorChecker on the studio multi target
                 (f30_ir_MULTI*.jpg), turned 90 degrees counter-clockwise:
                 image grid is 4 columns x 6 rows.

Grid positions were found from the images (cv2 connected components on the
patches, then a regular grid fit) and are fixed here for speed. The inner
60 % of each patch is averaged to avoid patch borders and printed labels.

Output: patch name, mean RGB (8-bit sRGB), Lab (D65), and deltaE76 against the
published ColorChecker Classic sRGB table (BabelColor average values).
The reference values are typical printed-chart values, not a measurement of
these specific charts, so deltaE is a guide only.

Usage:
  python3 tools/chart_measure.py reference/raw/f30_ir_SLI0100.jpg --chart sli
  python3 tools/chart_measure.py --brief reference/raw/f30_ir_SLI*.jpg --chart sli
"""

import os
import sys

import numpy as np
from PIL import Image

# Published sRGB values of the ColorChecker Classic 24 patches, D65
CC_REF = {
    "dark skin": (115, 82, 68), "light skin": (194, 150, 130),
    "blue sky": (98, 122, 157), "foliage": (87, 108, 67),
    "blue flower": (133, 128, 177), "bluish green": (103, 189, 170),
    "orange": (214, 126, 44), "purplish blue": (80, 91, 166),
    "moderate red": (193, 90, 99), "purple": (94, 60, 108),
    "yellow green": (157, 188, 64), "orange yellow": (224, 163, 46),
    "blue": (56, 61, 150), "green": (70, 148, 73), "red": (175, 54, 60),
    "yellow": (231, 199, 31), "magenta": (187, 86, 149), "cyan": (8, 133, 161),
    "white": (243, 243, 242), "neutral 8": (200, 200, 200),
    "neutral 6.5": (160, 160, 160), "neutral 5": (122, 122, 121),
    "neutral 3.5": (85, 85, 85), "black": (52, 52, 52),
}
CC_ORDER = list(CC_REF.keys())
NEUTRALS = ["white", "neutral 8", "neutral 6.5", "neutral 5", "neutral 3.5", "black"]

# SLI mini chart: 6 cols x 4 rows, classic order
SLI = {"x0": 1305.0, "y0": 1778.0, "dx": 51.2, "dy": 51.3, "cols": 6, "rows": 4}

# MULTI big chart: 4 cols x 6 rows, rotated: cell (r, c) = classic patch
# index (5 - r) + 6 * c  (0-based classic row-major index)
MULTI = {"x0": 674.0, "y0": 351.0, "dx": 168.3, "dy": 171.4, "cols": 4, "rows": 6,
         "rotated": True}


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


def measure(path, chart):
    with Image.open(path) as im:
        a = np.asarray(im.convert("RGB"), dtype=np.float32)
    h, w, _ = a.shape
    spec = SLI if chart == "sli" else MULTI
    half = 0.30 * min(spec["dx"], spec["dy"])
    out = {}
    for r in range(spec["rows"]):
        for c in range(spec["cols"]):
            cx = spec["x0"] + c * spec["dx"]
            cy = spec["y0"] + r * spec["dy"]
            x0, x1 = int(cx - half), int(cx + half)
            y0, y1 = int(cy - half), int(cy + half)
            if x0 < 0 or y0 < 0 or x1 > w or y1 > h:
                continue
            rgb = a[y0:y1, x0:x1].reshape(-1, 3).mean(axis=0)
            if spec.get("rotated"):
                idx = (spec["rows"] - 1 - r) + 6 * c
            else:
                idx = r * 6 + c
            out[CC_ORDER[idx]] = rgb
    return out


def de76(a, b):
    return float(np.linalg.norm(srgb_to_lab(a) - srgb_to_lab(b)))


def report(path, chart):
    m = measure(path, chart)
    print("=" * 76)
    print(os.path.basename(path), " chart:", chart)
    print("  %-15s %15s %18s %7s" % ("patch", "RGB", "Lab", "dE76"))
    des = []
    for name in CC_ORDER:
        if name not in m:
            continue
        rgb = m[name]
        lab = srgb_to_lab(rgb)
        d = de76(rgb, CC_REF[name])
        des.append(d)
        print("  %-15s %4.0f %4.0f %4.0f %6.1f %6.1f %6.1f %7.1f" % (
            name, rgb[0], rgb[1], rgb[2], lab[0], lab[1], lab[2], d))
    print("  mean dE76 over %d patches: %.1f" % (len(des), np.mean(des)))
    print("  neutrals: name R G B  R/G  B/G  (ideal 1.00 1.00)")
    for name in NEUTRALS:
        if name not in m:
            continue
        r, g, b = m[name]
        print("    %-11s %4.0f %4.0f %4.0f  %.2f %.2f" % (name, r, g, b, r / g, b / g))


def brief(path, chart):
    m = measure(path, chart)
    white = m.get("white", np.array([np.nan] * 3))
    black = m.get("black", np.array([np.nan] * 3))
    n8 = m.get("neutral 8", np.array([np.nan] * 3))
    desc = []
    for name in ("white", "neutral 8", "neutral 5", "black"):
        if name in m:
            desc.append("%s:%s" % (name, ",".join("%.0f" % v for v in m[name])))
    red = m.get("red", np.array([np.nan] * 3))
    blue = m.get("blue", np.array([np.nan] * 3))
    skin = m.get("light skin", np.array([np.nan] * 3))
    print("%-22s %s | light skin %s | red %s | blue %s" % (
        os.path.basename(path), " ".join(desc),
        ",".join("%.0f" % v for v in skin),
        ",".join("%.0f" % v for v in red),
        ",".join("%.0f" % v for v in blue)))


def main(argv):
    chart = None
    paths = []
    args = argv[1:]
    while args:
        a = args.pop(0)
        if a == "--chart":
            chart = args.pop(0)
        elif a == "--brief":
            continue
        else:
            paths.append(a)
    if not chart or not paths:
        print(__doc__)
        return 2
    for p in paths:
        if "--brief" in argv:
            brief(p, chart)
        else:
            report(p, chart)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
