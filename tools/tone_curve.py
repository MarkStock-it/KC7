#!/usr/bin/env python3
"""Tone curve from the gray references on the Imaging Resource multi target.

Two neutral references are measured in reference/raw/f30_ir_MULTI2848F.jpg
(and MULTI2848N.jpg for a quality check):

1. Kodak Gray Scale, right edge of the target, 20 steps on a vertical strip
   (labels A,1..6,M,8..15,B,17..19). Nominal reflection densities are
   0.00 for A, 0.70 for M and 1.60 for B, in steps of 0.10 (Kodak data).
   So step k (0..19) has nominal density D = 0.10 * k and reflectance
   r = 10^-D relative to the white step. Kodak also quotes "0.05 to 1.95"
   for the Q-13 version; a constant +0.05 offset only changes overall gain
   and does not change the curve shape.

2. Q-60 gray row: the 22 neutral steps under the Q-60 color target
   (labels 1..22 above the row). Its nominal values are not known here, so
   it is used as an independent shape check: the fitted Kodak curve is
   inverted to get an equivalent density for each step, and the step spacing
   is compared with the expected uniform spacing.

Fixed grids were found from image profiles and checked on the image:
  Kodak strip: step boundaries at y = 478 + 64.4 * (k - 1), k = 0..19;
               patch area x = 2510..2585 (inner part of the strip).
               The dark patch of step 19 ends at y about 1682 (bright card
               edge below it), so all y windows are clipped to y <= 1681.
  Q-60 row:    x = 641..1208, 22 patches, y = 1718..1752.

Output: table per step, model fits (in 8-bit code values), and residual
against a white-aligned standard sRGB curve.

Usage:
  python3 tools/tone_curve.py [reference/raw/f30_ir_MULTI2848F.jpg ...]
"""

import os
import sys

import numpy as np
from PIL import Image
from scipy.optimize import least_squares

KODAK_LABELS = ["A", "1", "2", "3", "4", "5", "6", "M", "8", "9", "10",
                "11", "12", "13", "14", "15", "B", "17", "18", "19"]
KODAK_EDGE0 = 478.0
KODAK_STEP = 64.4
KODAK_X = (2510, 2585)
Q60_X = (641.0, 1208.0)
Q60_N = 22
Q60_Y = (1718, 1752)

LIN = np.array([0.2126, 0.7152, 0.0722])


def srgb_to_lin(v):
    v = np.asarray(v, dtype=np.float64) / 255.0
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(x):
    x = np.clip(np.asarray(x, dtype=np.float64), 0.0, 1.0)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)


def oetf255(x):
    return 255.0 * lin_to_srgb(x)


def load(path):
    with Image.open(path) as im:
        a = np.asarray(im.convert("RGB"), dtype=np.float64)
    return a


def kodak_steps(a):
    rows = []
    for k in range(20):
        y0 = int(round(KODAK_EDGE0 + KODAK_STEP * (k - 1))) + 8
        y1 = min(int(round(KODAK_EDGE0 + KODAK_STEP * k)) - 8, 1681)
        block = a[y0:y1, KODAK_X[0]:KODAK_X[1]]
        rgb = block.reshape(-1, 3).mean(axis=0)
        ycode = float(rgb @ LIN)
        sig = float((block @ LIN).std())
        rows.append((k, rgb, ycode, sig))
    return rows


def q60_steps(a):
    w = (Q60_X[1] - Q60_X[0]) / Q60_N
    rows = []
    for k in range(Q60_N):
        left = Q60_X[0] + k * w
        x0 = int(left + 0.30 * w)
        x1 = int(left + 0.70 * w)
        block = a[Q60_Y[0]:Q60_Y[1], x0:x1]
        rgb = block.reshape(-1, 3).mean(axis=0)
        ycode = float(rgb @ LIN)
        sig = float((block @ LIN).std())
        rows.append((k + 1, rgb, ycode, sig))
    return rows


def fit(ycode, r):
    """Fit three tone models to encoded luma Y' against reflectance r."""
    y = np.asarray(ycode, dtype=np.float64)

    def res_srgb(p):  # Y' = 255 * oetf(g * r + f)
        return oetf255(p[0] * r + p[1]) - y

    def res_srgb0(p):  # Y' = 255 * oetf(g * r)
        return oetf255(p[0] * r) - y

    def res_pow(p):  # Y' = 255 * oetf(g * r**p)
        return oetf255(p[0] * np.power(r, p[2]) + p[1]) - y

    def res_plain(p):  # Y' = 255 * clamp(g * r**p)
        return np.clip(p[0] * np.power(r, p[2]) + p[1], 0, 1) * 255.0 - y

    f1 = least_squares(res_srgb, [0.7, 0.0], bounds=([0.05, 0.0], [3.0, 0.2]))
    f2 = least_squares(res_srgb0, [0.7], bounds=([0.05], [3.0]))
    f3 = least_squares(res_pow, [0.7, 1e-4, 1.0], bounds=([0.05, 0.0, 0.3], [3.0, 0.2, 2.5]))
    f4 = least_squares(res_plain, [0.9, 0.0, 0.42], bounds=([0.05, 0.0, 0.2], [2.0, 0.2, 1.5]))

    def stats(f):
        e = f.fun
        return dict(p=f.x, rms=float(np.sqrt(np.mean(e ** 2))), mx=float(np.max(np.abs(e))))

    return stats(f1), stats(f2), stats(f3), stats(f4)


def fmt_rgb(rgb):
    return "%5.1f %5.1f %5.1f" % tuple(rgb)


def report(path):
    a = load(path)
    print("=" * 92)
    print(os.path.basename(path))
    print()
    print("1. Kodak Gray Scale (20 steps, nominal D = 0.10 * k, A=0.00 M=0.70 B=1.60)")
    print("   %-4s %-4s %5s %8s %17s %7s %6s %6s %6s %8s %8s" % (
        "k", "lbl", "D", "r", "RGB", "Y'", "sigY", "R/G", "B/G", "L_lin", "L/r"))
    ycode, r = [], []
    rows = kodak_steps(a)
    for k, rgb, yc, sig in rows:
        D = 0.10 * k
        rk = 10.0 ** (-D)
        L = float(srgb_to_lin(yc))
        ycode.append(yc)
        r.append(rk)
        print("   %-4d %-4s %5.2f %8.5f %17s %7.1f %6.2f %6.2f %6.2f %8.4f %8.4f" % (
            k, KODAK_LABELS[k], D, rk, fmt_rgb(rgb), yc, sig,
            rgb[0] / rgb[1], rgb[2] / rgb[1], L, L / rk))
    ycode = np.array(ycode)
    r = np.array(r)

    s1, s2, s3, s4 = fit(ycode, r)
    print()
    print("   Fits to the 20 steps (residual in 8-bit code values):")
    print("   A  Y' = 255*oetf(g*r + f)      g=%.4f f=%.5f  rms=%.2f max=%.2f" % (
        s1["p"][0], s1["p"][1], s1["rms"], s1["mx"]))
    print("   B  Y' = 255*oetf(g*r)          g=%.4f            rms=%.2f max=%.2f" % (
        s2["p"][0], s2["rms"], s2["mx"]))
    print("   C  Y' = 255*oetf(g*r^p + f)    g=%.4f f=%.5f p=%.3f rms=%.2f max=%.2f" % (
        s3["p"][0], s3["p"][1], s3["p"][2], s3["rms"], s3["mx"]))
    print("   D  Y' = 255*(g*r^p + f)        g=%.4f f=%.5f p=%.3f rms=%.2f max=%.2f" % (
        s4["p"][0], s4["p"][1], s4["p"][2], s4["rms"], s4["mx"]))

    # linear-light slope in three density bands
    L = srgb_to_lin(ycode)
    for name, (a0, a1) in (("highlights D 0.0-0.6", (0, 6)),
                           ("midtones  D 0.5-1.2", (5, 12)),
                           ("shadows   D 1.2-1.8", (12, 18)),
                           ("all       D 0.0-1.4", (0, 14))):
        sl = float(np.polyfit(np.log(r[a0:a1 + 1]), np.log(L[a0:a1 + 1]), 1)[0])
        print("   log-log slope of linear light vs r, %s: %.3f" % (name, sl))
    print()

    # white-aligned standard sRGB prediction
    g0 = float(L[0] / r[0])
    pred = oetf255(g0 * r)
    pm = oetf255(s3["p"][0] * r ** s3["p"][2] + s3["p"][1])
    print("   White-aligned standard sRGB (linear in r, g0 = L(A) = %.4f):" % g0)
    print("   %-4s %-4s %5s %8s %7s %7s %7s %7s" % (
        "k", "lbl", "D", "r", "Y'meas", "Y'sRGB", "diff", "pow_res"))
    for k, (_, rgb, yc, _) in enumerate(rows):
        print("   %-4d %-4s %5.2f %8.5f %7.1f %7.1f %+7.1f %+7.1f" % (
            k, KODAK_LABELS[k], 0.10 * k, r[k], yc, pred[k], yc - pred[k], yc - pm[k]))
    print()

    # illumination along the strip: paper white margin just left of the strip
    print("   Paper white margin left of the strip (x 2481..2493) along y:")
    for y in (450, 800, 1200, 1600):
        rgb = a[y:y + 30, 2481:2493].reshape(-1, 3).mean(axis=0)
        print("     y=%4d  RGB %s  Y'=%.1f" % (y, fmt_rgb(rgb), float(rgb @ LIN)))
    print()

    # Q-60 gray row
    print("2. Q-60 gray row (22 steps, labels 1..22; nominal densities not available)")
    print("   %-3s %17s %7s %6s %6s %6s %9s %7s" % (
        "n", "RGB", "Y'", "sigY", "R/G", "B/G", "D_est", "dD"))
    qrows = q60_steps(a)
    yq = np.array([row[2] for row in qrows])
    Lq = srgb_to_lin(yq)
    g, f = s1["p"]
    r_est = (Lq - f) / g
    d_est = -np.log10(np.clip(r_est, 1e-4, None))
    for i, (n, rgb, yc, sig) in enumerate(qrows):
        dd = "" if i == 0 else "%7.3f" % (d_est[i] - d_est[i - 1])
        print("   %-3d %17s %7.1f %6.2f %6.2f %6.2f %9.3f %s" % (
            n, fmt_rgb(rgb), yc, sig, rgb[0] / rgb[1], rgb[2] / rgb[1], d_est[i], dd))
    print("   D_est range: %.3f (step 1) to %.3f (step 22)" % (d_est[0], d_est[-1]))
    dd = np.diff(d_est)
    print("   step spacing dD: mean %.3f, min %.3f, max %.3f, std %.3f" % (
        dd.mean(), dd.min(), dd.max(), dd.std()))
    co = np.polyfit(np.arange(1, 23), d_est, 1)
    print("   linear fit D_est = %.3f + %.4f * n" % (co[1], co[0]))


def main(argv):
    paths = argv[1:] or [
        "reference/raw/f30_ir_MULTI2848F.jpg",
        "reference/raw/f30_ir_MULTI2848N.jpg",
    ]
    for p in paths:
        report(p)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
