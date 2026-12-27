#!/usr/bin/env python3
"""Same-scene ISO series audit on the Imaging Resource still life.

Measures, for f30_ir_SLI0100..SLI3200 (same scene, same framing):
  - flat patch noise (luma and chroma sigma) on mini ColorChecker neutral
    patches, from white to black (flat areas, no texture)
  - detail energy in two textured ROIs (bottle label text, linen cloth)
  - sharpening overshoot on the white patch edge of the mini chart
  - clipping percentage
  - neutral patch tone values (white .. black) across ISO
  - chroma of the red and blue patches across ISO

ROIs are fixed pixel boxes on the 2848 x 2136 image. Positions were checked
on the image by overlay (see experiments/notes; images are not stored).
The scene and framing do not change across the series, so changes between
files come from exposure time / ISO / noise reduction / encoding, not from
scene content. Shutter time halves with each ISO stop for 100-1600; at 3200
the aperture is f/6.4 instead of f/4.7.

Usage: python3 tools/iso_audit.py
"""

import os

import numpy as np
from PIL import Image

RAW = os.path.join(os.path.dirname(__file__), "..", "reference", "raw")
FILES = ["f30_ir_SLI0100.jpg", "f30_ir_SLI0200.jpg", "f30_ir_SLI0400.jpg",
         "f30_ir_SLI0800.jpg", "f30_ir_SLI1600.jpg", "f30_ir_SLI3200.jpg"]

# mini chart grid (see tools/chart_measure.py)
CH = {"x0": 1305.0, "y0": 1778.0, "dx": 51.2, "dy": 51.3}
NEUTRAL_COLS = [(0, 3, "white"), (1, 3, "n8"), (2, 3, "n6.5"),
                (3, 3, "n5"), (4, 3, "n3.5"), (5, 3, "black")]

ROIS = {
    "wall": (2680, 60, 2800, 160),      # flat bright wall
    "mug": (2320, 1600, 2480, 1780),    # flat black mug body
    "label": (1040, 1540, 1240, 1740),  # bottle label with small text
    "cloth": (200, 700, 340, 880),      # linen cloth, low contrast weave
}


def luma(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def patch(a, c, r, half=12):
    cx = CH["x0"] + c * CH["dx"]
    cy = CH["y0"] + r * CH["dy"]
    return a[int(cy - half):int(cy + half), int(cx - half):int(cx + half)]


def roi(a, box):
    x0, y0, x1, y1 = box
    return a[y0:y1, x0:x1]


def laplacian_energy(y):
    lap = (4 * y[1:-1, 1:-1] - y[:-2, 1:-1] - y[2:, 1:-1]
           - y[1:-1, :-2] - y[1:-1, 2:])
    return float(np.mean(np.abs(lap)))


def edge_over_under(a, c, r):
    """Horizontal profile across the left edge of a patch.

    Returns (peak overshoot in code values, min undershoot in code values,
    10-90 % rise width in pixels) relative to the patch plateau.
    """
    Y = luma(a)
    cx = CH["x0"] + c * CH["dx"]
    cy = CH["y0"] + r * CH["dy"]
    y0, y1 = int(cy - 10), int(cy + 10)
    xs = np.arange(int(cx - 26), int(cx + 8))
    prof = Y[y0:y1, xs.min():xs.max() + 1].mean(axis=0)
    plateau = prof[-8:].mean()
    dark = prof[:6].mean()
    mid = dark + 0.5 * (plateau - dark)
    # locate the rising edge near the left border (x = cx - 20)
    lo, hi = dark, plateau
    above_hi = prof - plateau
    overshoot = float(above_hi[6:-2].max())
    under = float(lo - prof[6:-2].min())
    # 10-90 % rise width around the crossing
    lo10, lo90 = dark + 0.1 * (plateau - dark), dark + 0.9 * (plateau - dark)
    def cross(level):
        for i in range(1, len(prof)):
            if prof[i - 1] < level <= prof[i]:
                t = (level - prof[i - 1]) / (prof[i] - prof[i - 1])
                return xs.min() + i - 1 + t
        return np.nan
    rise = cross(lo90) - cross(lo10)
    return overshoot, under, float(rise)


def main():
    print("%-18s %6s %9s %9s %9s %9s %9s %9s %9s %9s %9s" % (
        "file", "ISO", "sigY_wall", "sigY_mug", "label_HF", "cloth_HF",
        "overshoot", "rise_px", "clipB%", "clipD%", "lap/sig"))
    rows = {}
    for f in FILES:
        p = os.path.join(RAW, f)
        with Image.open(p) as im:
            iso = im.getexif().get_ifd(34665).get(34855)
            a = np.asarray(im.convert("RGB"), dtype=np.float32)
        Y = luma(a)
        wall = luma(roi(a, ROIS["wall"]))
        mug = luma(roi(a, ROIS["mug"]))
        sig_wall = float(wall.std())
        sig_mug = float(mug.std())
        lab_hf = laplacian_energy(luma(roi(a, ROIS["label"])))
        clo_hf = laplacian_energy(luma(roi(a, ROIS["cloth"])))
        over, under, rise = edge_over_under(a, 0, 3)
        clip_b = float((a >= 251).mean() * 100)
        clip_d = float((a <= 4).mean() * 100)
        # neutral patch noise and values
        neutrals = {}
        for c, r, name in NEUTRAL_COLS:
            pt = patch(a, c, r)
            py = luma(pt)
            rg = pt[..., 0] - pt[..., 1]
            bg = pt[..., 2] - pt[..., 1]
            neutrals[name] = {
                "Y": float(py.mean()), "sigY": float(py.std()),
                "sigC": float(np.sqrt(0.5 * (rg.var() + bg.var()))),
                "RGB": [float(v) for v in pt.reshape(-1, 3).mean(axis=0)],
            }
        red = patch(a, 2, 2)
        blue = patch(a, 0, 2)
        rows[f] = dict(iso=iso, sig_wall=sig_wall, sig_mug=sig_mug,
                       lab_hf=lab_hf, clo_hf=clo_hf, over=over, under=under,
                       rise=rise, clip_b=clip_b, clip_d=clip_d,
                       neutrals=neutrals, red=red, blue=blue)
        print("%-18s %6d %9.2f %9.2f %9.2f %9.2f %9.2f %9.2f %9.2f %9.2f %9.2f" % (
            f, iso, sig_wall, sig_mug, lab_hf, clo_hf, over, rise,
            clip_b, clip_d, lab_hf / sig_wall))

    print("\nNeutral patches (mini chart): value Y / sigmaY / chroma sigma")
    names = [n for _, _, n in NEUTRAL_COLS]
    print("%-8s" % "ISO" + "".join("%-22s" % n for n in names))
    for f, r in rows.items():
        cells = []
        for n in names:
            v = r["neutrals"][n]
            cells.append("%5.1f Y %4.2f C %4.2f  " % (v["Y"], v["sigY"], v["sigC"]))
        print("%-8d" % r["iso"] + "".join("%-22s" % c for c in cells))

    print("\nNeutral RGB means (cast check) and red/blue patch means")
    for f, r in rows.items():
        n = r["neutrals"]
        print("ISO %4d  white %s  n5 %s  black %s  red %s  blue %s" % (
            r["iso"],
            ",".join("%.0f" % v for v in n["white"]["RGB"]),
            ",".join("%.0f" % v for v in n["n5"]["RGB"]),
            ",".join("%.0f" % v for v in n["black"]["RGB"]),
            ",".join("%.0f" % v for v in r["red"].reshape(-1, 3).mean(axis=0)),
            ",".join("%.0f" % v for v in r["blue"].reshape(-1, 3).mean(axis=0))))


if __name__ == "__main__":
    main()
