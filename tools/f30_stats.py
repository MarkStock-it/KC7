#!/usr/bin/env python3
"""Measure basic rendering statistics of F30 (or any) JPEG files.

For each file prints:
  - size, ISO, exposure, f-number, focal length (from EXIF)
  - JPEG quantization tables (DQT) and a short hash, chroma subsampling
  - percent of pixels clipped near black and near white, per channel and luma
  - luma percentiles (tone summary)
  - noise against brightness: 32x32 blocks are put in luma bins. In each bin
    the flattest 20 % of blocks are used. Prints median luma noise and median
    chroma noise (std of R-G and B-G).

Usage:
  python3 tools/f30_stats.py reference/raw/*.jpg
  python3 tools/f30_stats.py --brief reference/raw/*.jpg

Needs Pillow and numpy. Numbers in this tool are 8-bit sRGB code values from
the decoded JPEG. They are not linear light.
"""

import os
import struct
import sys

import numpy as np
from PIL import Image

BINS = [(0, 32), (32, 64), (64, 96), (96, 128), (128, 160), (160, 192),
        (192, 224), (224, 256)]
BLOCK = 32
FLAT_FRACTION = 0.20


def jpeg_info(data):
    segs = []
    i, n = 2, len(data)
    while i + 4 <= n:
        if data[i] != 0xFF:
            break
        m = data[i + 1]
        if m == 0xD9:
            break
        if 0xD0 <= m <= 0xD7 or m == 0x01:
            i += 2
            continue
        ln = struct.unpack(">H", data[i + 2:i + 4])[0]
        segs.append((m, data[i + 4:i + 2 + ln]))
        if m == 0xDA:
            break
        i += 2 + ln
    out = {"dqt": {}, "subsampling": None}
    for m, p in segs:
        if m == 0xDB:
            j = 0
            while j < len(p):
                pq, tq = p[j] >> 4, p[j] & 15
                j += 1
                if pq == 0:
                    out["dqt"][tq] = list(p[j:j + 64])
                    j += 64
                else:
                    out["dqt"][tq] = list(struct.unpack(">64H", p[j:j + 128]))
                    j += 128
        if m == 0xC0 and len(p) >= 9:
            nc = p[5]
            if nc == 3:
                hv = p[6 + 1]
                out["subsampling"] = "%dx%d" % (hv >> 4, hv & 15)
    return out


def read_exif(img):
    ex = img.getexif()
    ifd = ex.get_ifd(34665) if hasattr(ex, "get_ifd") else {}
    def num(v):
        try:
            return float(v)
        except Exception:
            return None
    return {
        "iso": ex.get(34855) if False else ifd.get(34855),
        "exposure": num(ifd.get(33434)),
        "fnumber": num(ifd.get(33437)),
        "focal_mm": num(ifd.get(37386)),
        "model": str(ex.get(272) or "").strip(),
    }


def exp_str(t):
    if not t:
        return "?"
    if t >= 0.4:
        return "%.1fs" % t
    return "1/%.0fs" % round(1.0 / t)


def measure(path):
    with open(path, "rb") as f:
        data = f.read()
    ji = jpeg_info(data)
    with Image.open(path) as img:
        ex = read_exif(img)
        a = np.asarray(img.convert("RGB"), dtype=np.float32)
    h, w, _ = a.shape
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    Y = 0.299 * R + 0.587 * G + 0.114 * B

    clip_dark = {c: float((v <= 4).mean() * 100) for c, v in zip("RGB", (R, G, B))}
    clip_bright = {c: float((v >= 251).mean() * 100) for c, v in zip("RGB", (R, G, B))}
    yp = np.percentile(Y, [1, 5, 25, 50, 75, 95, 99])

    # blocks
    bh, bw = h // BLOCK, w // BLOCK
    Yb = Y[:bh * BLOCK, :bw * BLOCK].reshape(bh, BLOCK, bw, BLOCK).transpose(0, 2, 1, 3)
    Rb = R[:bh * BLOCK, :bw * BLOCK].reshape(bh, BLOCK, bw, BLOCK).transpose(0, 2, 1, 3)
    Gb = G[:bh * BLOCK, :bw * BLOCK].reshape(bh, BLOCK, bw, BLOCK).transpose(0, 2, 1, 3)
    Bb = B[:bh * BLOCK, :bw * BLOCK].reshape(bh, BLOCK, bw, BLOCK).transpose(0, 2, 1, 3)
    block_mean = Yb.mean(axis=(2, 3))
    sy = Yb.std(axis=(2, 3))
    sc = np.sqrt(0.5 * ((Rb - Gb).std(axis=(2, 3)) ** 2 + (Bb - Gb).std(axis=(2, 3)) ** 2))

    noise_rows = []
    for lo, hi in BINS:
        sel = (block_mean >= lo) & (block_mean < hi)
        k = int(sel.sum())
        if k < 20:
            noise_rows.append((lo, hi, k, None, None))
            continue
        vals_y = np.sort(sy[sel])
        vals_c = sc[sel]
        nflat = max(1, int(k * FLAT_FRACTION))
        idx = np.argsort(sy[sel])[:nflat]
        noise_rows.append((lo, hi, k, float(np.median(vals_y[:nflat])),
                           float(np.median(vals_c[idx]))))

    return {"path": path, "w": w, "h": h, "bytes": len(data), "exif": ex,
            "jp": ji, "clip_dark": clip_dark, "clip_bright": clip_bright,
            "yp": yp, "noise_rows": noise_rows}


def print_full(m):
    ex = m["exif"]
    print("=" * 78)
    print("%s  %dx%d  %.2f MB" % (os.path.basename(m["path"]), m["w"], m["h"],
                                  m["bytes"] / 1e6))
    print("  model=%s  ISO=%s  exposure=%s  f/%s  focal=%s mm" % (
        ex["model"], ex["iso"], exp_str(ex["exposure"]), ex["fnumber"], ex["focal_mm"]))
    dq = m["jp"]["dqt"]
    print("  subsampling=%s  DQT tables=%s  luma DQT mean=%.1f  chroma DQT mean=%.1f" % (
        m["jp"]["subsampling"], sorted(dq), np.mean(dq[0]) if 0 in dq else 0,
        np.mean(dq[1]) if 1 in dq else 0))
    if 0 in dq:
        print("  luma DQT:", " ".join(str(v) for v in dq[0]))
    if 1 in dq:
        print("  chroma DQT:", " ".join(str(v) for v in dq[1]))
    cd, cb = m["clip_dark"], m["clip_bright"]
    print("  clip dark <=4:  R %.2f%% G %.2f%% B %.2f%%" % (cd["R"], cd["G"], cd["B"]))
    print("  clip bright >=251: R %.2f%% G %.2f%% B %.2f%%" % (cb["R"], cb["G"], cb["B"]))
    print("  luma pct 1/5/25/50/75/95/99: %s" % " ".join("%.0f" % v for v in m["yp"]))
    print("  noise vs luma (block 32x32, flattest 20%% per bin):")
    print("    luma range   blocks   median sigma_Y   median chroma sigma")
    for lo, hi, k, syv, scv in m["noise_rows"]:
        if syv is None:
            print("    %3d-%-3d       %5d   (too few blocks)" % (lo, hi, k))
        else:
            print("    %3d-%-3d       %5d   %8.2f         %8.2f" % (lo, hi, k, syv, scv))


def print_brief(m):
    ex = m["exif"]
    y = m["yp"]
    # overall noise: blocks in mid range 64-192
    mids = [(syv, scv) for lo, hi, k, syv, scv in m["noise_rows"]
            if syv is not None and lo >= 64 and hi <= 192]
    sy_mid = float(np.mean([p[0] for p in mids])) if mids else float("nan")
    sc_mid = float(np.mean([p[1] for p in mids])) if mids else float("nan")
    dq = m["jp"]["dqt"]
    print("%-14s %4dx%-4d ISO %-4s %-8s f/%-3s %5.1fmm  clipD %.2f/%.2f/%.2f  clipB %.2f/%.2f/%.2f  Y50 %.0f  sigY_mid %.2f  sigC_mid %.2f  dqtmean %.1f/%.1f" % (
        os.path.basename(m["path"]), m["w"], m["h"], ex["iso"], exp_str(ex["exposure"]),
        ex["fnumber"], ex["focal_mm"],
        m["clip_dark"]["R"], m["clip_dark"]["G"], m["clip_dark"]["B"],
        m["clip_bright"]["R"], m["clip_bright"]["G"], m["clip_bright"]["B"],
        y[3], sy_mid, sc_mid, np.mean(dq[0]) if 0 in dq else 0,
        np.mean(dq[1]) if 1 in dq else 0))


def main(argv):
    brief = "--brief" in argv
    paths = [a for a in argv[1:] if not a.startswith("--")]
    if not paths:
        print(__doc__)
        return 2
    for p in sorted(paths):
        m = measure(p)
        if brief:
            print_brief(m)
        else:
            print_full(m)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
