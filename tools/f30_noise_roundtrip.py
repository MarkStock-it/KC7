#!/usr/bin/env python3
"""Measure saved-file noise through the prototype pipeline.

Question: the noise stage is tuned against F30 flat-patch sigma measured in the
saved F30 JPEGs, but F30.process adds noise before the F30 JPEG encoder
(4:2:2 landscape / 4:2:0 portrait, measured quantisation tables). What noise
does the saved prototype file really have, and how far is it from the F30
mini-chart neutral targets?

Method: for every ISO and every target output code, make a flat patch, run
the page core (process + encodeJPEG) through tools/f30_render.js, and compute
luma and chroma sigma before and after JPEG (Pillow decode). Compare with the
F30 target table from tools/f30_core_check.js.

  python3 tools/f30_noise_roundtrip.py [size WxH] [reps]
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE = os.path.join(ROOT, 'tools', 'f30_render.js')
TMP = tempfile.mkdtemp(prefix='f30noise_')

CODES = [37, 80, 131, 182, 220, 249]
TARGET_Y = {
    100: [0.98, 1.02, 1.40, 1.14, 1.40, 1.22],
    200: [1.02, 1.23, 1.47, 1.15, 1.29, 1.18],
    400: [1.37, 1.61, 1.42, 1.24, 1.12, 1.48],
    800: [2.05, 1.91, 1.77, 1.45, 0.97, 1.34],
    1600: [2.73, 2.65, 2.70, 1.73, 1.25, 1.51],
    3200: [4.54, 4.43, 2.50, 2.14, 1.39, 1.15],
}
TARGET_C = {
    100: [0.77, 0.70, 1.09, 1.06, 1.09, 1.26],
    200: [0.28, 1.03, 1.21, 1.27, 1.29, 1.23],
    400: [1.39, 1.61, 1.98, 1.54, 1.37, 1.20],
    800: [1.64, 1.79, 2.24, 1.80, 1.61, 1.43],
    1600: [1.44, 1.48, 1.34, 1.08, 2.31, 2.36],
    3200: [2.63, 3.15, 1.39, 1.61, 1.85, 2.09],
}


def run(args):
    r = subprocess.run(['node', NODE] + [str(a) for a in args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stdout + r.stderr)
    return json.loads(r.stdout.strip().split('\n')[-1])


def sigmas(rgb):
    """rgb: HxWx3 float. Returns mean luma, sigma luma, sigma chroma (mean of
    R-G and B-G std), same definitions as tools/f30_core_check.js."""
    a = rgb.astype(np.float64)
    y = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    c1 = a[..., 0] - a[..., 1]
    c2 = a[..., 2] - a[..., 1]
    return float(y.mean()), float(y.std()), 0.5 * (float(c1.std()) + float(c2.std()))


def main():
    W, H = 256, 192
    reps = 3
    if len(sys.argv) > 1 and 'x' in sys.argv[1]:
        W, H = [int(v) for v in sys.argv[1].split('x')]
    if len(sys.argv) > 2:
        reps = int(sys.argv[2])
    gmap = run(['map'])
    inputs = []
    for want in CODES:
        best = min(gmap.items(), key=lambda kv: abs(kv[1] - want))
        inputs.append(int(best[0]))
    print('pipeline noise roundtrip: %dx%d, %d reps per cell, JPEG 4:2:2 landscape' % (W, H, reps))
    print('target output codes %s <- input greys %s' % (CODES, inputs))
    print('%5s %4s | %-32s | %-32s | %s' % ('ISO', 'code', 'pre-JPEG Y / C', 'saved JPEG Y / C', 'F30 target Y / C'))
    raw_in = os.path.join(TMP, 'in.rgb')
    raw_out = os.path.join(TMP, 'out.rgb')
    jpg_out = os.path.join(TMP, 'out.jpg')
    summary = {}
    for iso in [100, 200, 400, 800, 1600, 3200]:
        ey_pre = ec_pre = ey_post = ec_post = 0.0
        for k, g in enumerate(inputs):
            pre = []; post = []
            for r in range(reps):
                arr = np.full((H, W, 3), g, dtype=np.uint8)
                arr.tofile(raw_in)
                info = run([raw_in, W, H, jpg_out, json.dumps({'iso': iso, 'noise': True}), raw_out])
                pre.append(sigmas(np.fromfile(raw_out, dtype=np.uint8).reshape(H, W, 3)))
                dec = np.asarray(Image.open(jpg_out).convert('RGB'))
                post.append(sigmas(dec))
            pre = np.mean(pre, axis=0); post = np.mean(post, axis=0)
            ty, tc = TARGET_Y[iso][k], TARGET_C[iso][k]
            ey_pre += abs(pre[1] - ty); ec_pre += abs(pre[2] - tc)
            ey_post += abs(post[1] - ty); ec_post += abs(post[2] - tc)
            print('%5d %4d | %5.2f / %5.2f (code %5.1f)      | %5.2f / %5.2f (code %5.1f)      | %5.2f / %5.2f   %s' % (
                iso, CODES[k], pre[1], pre[2], pre[0], post[1], post[2], post[0], ty, tc, info['mode']))
        summary[iso] = (ey_pre / 6, ec_pre / 6, ey_post / 6, ec_post / 6)
        print('      mean abs miss      | pre  Y %.2f  C %.2f          | post Y %.2f  C %.2f' % summary[iso])
    print('\nSUMMARY mean abs miss against F30 mini-chart targets (6 neutral patches):')
    print('%5s | pre-JPEG Y  C  | saved JPEG Y  C' % 'ISO')
    for iso, v in summary.items():
        print('%5d |   %.2f  %.2f   |    %.2f  %.2f' % (iso, v[0], v[1], v[2], v[3]))
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == '__main__':
    main()
