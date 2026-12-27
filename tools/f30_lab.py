#!/usr/bin/env python3
"""Run the prototype pipeline on real photo files and save outputs + metrics.

This is the offline comparison lab: it reproduces the page's crop and output
size, runs the page core (process + F30.encodeJPEG) through
tools/f30_render.js, and writes:

  <outdir>/<name>_in.jpg          cropped input, in the F30 frame
  <outdir>/<name>_f30_iso<N>.jpg  saved F30-rendered JPEG
  <outdir>/<name>_cmp_iso<N>.jpg  side by side: input | F30 output

and prints tone, clipping and colour metrics for input and output.

  python3 tools/f30_lab.py OUTFILE.jpg [--iso 100] [--look 100] [--outdir experiments/lab]
  python3 tools/f30_lab.py OUTFILE.jpg --iso 3200 --size 2048
"""
import argparse
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageCms

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE = os.path.join(ROOT, 'tools', 'f30_render.js')


def to_srgb(im):
    icc = im.info.get('icc_profile')
    if icc:
        try:
            src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            dst = ImageCms.createProfile('sRGB')
            im = ImageCms.profileToProfile(im.convert('RGB'), src, dst, outputMode='RGB')
        except Exception:
            im = im.convert('RGB')
    return im.convert('RGB')


def f30_crop(vw, vh):
    portrait = vh > vw
    ch = min(vh, vw * 4 / 3) if portrait else min(vh, vw * 3 / 4)
    cw = ch * (0.75 if portrait else 4 / 3)
    sw = max(2, round(cw * 2 / 3))
    sh = max(2, round(ch * 2 / 3))
    return round((vw - sw) / 2), round((vh - sh) / 2), sw, sh


def luma(rgb):
    a = rgb.astype(np.float64)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def metrics(rgb, label):
    a = rgb.astype(np.float64)
    y = luma(a)
    p = np.percentile(y, [1, 5, 25, 50, 75, 95, 99])
    out = {}
    out['size'] = '%dx%d' % (rgb.shape[1], rgb.shape[0])
    out['luma_p1_p5_p25_p50_p75_p95_p99'] = [round(float(v), 1) for v in p]
    out['clip_hi_251_pct'] = round(float(100 * (a.max(axis=2) >= 251).mean()), 2)
    out['clip_lo_4_pct'] = round(float(100 * (a.min(axis=2) <= 4).mean()), 2)
    out['luma_le8_pct'] = round(float(100 * (y <= 8).mean()), 1)
    # dark near-neutral B/G and R/G by output code band (F30 targets: 18-29
    # blue B/G 1.14-1.21, 34-46 1.10-1.14, ~63 1.05, >80 1.00-1.02)
    spread = a.max(axis=2) - a.min(axis=2)
    rows = []
    for lo, hi in [(8, 17), (18, 29), (30, 46), (47, 75), (76, 110)]:
        m = (y >= lo) & (y <= hi) & (spread <= 20) & (a[..., 1] > 1)
        if m.sum() < 50:
            rows.append([lo, hi, int(m.sum())])
            continue
        rg = float((a[..., 0][m] / a[..., 1][m]).mean())
        bg = float((a[..., 2][m] / a[..., 1][m]).mean())
        rows.append([lo, hi, int(m.sum()), round(rg, 3), round(bg, 3)])
    out['dark_neutral_bands_lo_hi_n_RG_BG'] = rows
    # channel-clipped pixels (any channel at 0 or 255) in near-black/mid?
    out['zero_channel_pct'] = round(float(100 * (a.min(axis=2) <= 0).mean()), 2)
    out['saturated_max_pct'] = round(float(100 * (a.max(axis=2) >= 255).mean()), 2)
    print('  %s: %s' % (label, json.dumps(out)))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('files', nargs='+')
    ap.add_argument('--iso', type=int, default=100)
    ap.add_argument('--look', type=int, default=100)
    ap.add_argument('--outdir', default=os.path.join(ROOT, 'experiments', 'lab'))
    ap.add_argument('--noise', action='store_true', default=True)
    args = ap.parse_args()
    os.makedirs(args.outdir, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='f30lab_')
    for f in args.files:
        name = os.path.splitext(os.path.basename(f))[0]
        if name.startswith('f30_pb_') or name.startswith('f30_ir_') or len(name) > 20:
            # keep output names short for chat attachments with hash names
            pass
        im = to_srgb(Image.open(f))
        vw, vh = im.size
        sx, sy, sw, sh = f30_crop(vw, vh)
        sc = min(1.0, 2048 / max(sw, sh))
        w, h = round(sw * sc), round(sh * sc)
        crop = im.crop((sx, sy, sx + sw, sy + sh)).resize((w, h), Image.LANCZOS)
        crop.save(os.path.join(args.outdir, name + '_in.jpg'), quality=92)
        arr = np.asarray(crop, dtype=np.uint8)
        raw_in = os.path.join(tmp, 'in.rgb'); jpg_out = os.path.join(tmp, 'out.jpg')
        arr.tofile(raw_in)
        opts = {'iso': args.iso, 'noise': True, 'strength': args.look / 100.0}
        r = subprocess.run(['node', NODE, raw_in, str(w), str(h), jpg_out, json.dumps(opts)], capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout, r.stderr); sys.exit(1)
        info = json.loads(r.stdout.strip().split('\n')[-1])
        outjpg = os.path.join(args.outdir, '%s_f30_iso%d.jpg' % (name, args.iso))
        shutil.copyfile(jpg_out, outjpg)
        dec = np.asarray(Image.open(outjpg).convert('RGB'))
        print('%s  input %dx%d -> crop %dx%d at (%d,%d) scale %.3f -> output %dx%d' % (name, vw, vh, sw, sh, sx, sy, sc, w, h))
        print('  encode: Q set %d/%d sums %d/%d mode %s bytes %d bpp %.2f; process %d ms, encode %d ms' % (
            info['qset'], info['sets'], info['sumY'], info['sumC'], info['mode'], info['bytes'], info['bpp'], info['msProcess'], info['msEncode']))
        metrics(arr, 'input (cropped)')
        metrics(dec, 'F30 out ISO %d' % args.iso)
        # side-by-side sheet at half size
        half = (max(1, w // 2), max(1, h // 2))
        a = crop.resize(half, Image.LANCZOS); b = Image.open(outjpg).convert('RGB').resize(half, Image.LANCZOS)
        sheet = Image.new('RGB', (half[0] * 2 + 6, half[1]), (20, 20, 20))
        sheet.paste(a, (0, 0)); sheet.paste(b, (half[0] + 6, 0))
        sheet.save(os.path.join(args.outdir, '%s_cmp_iso%d.jpg' % (name, args.iso)), quality=90)
    shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    main()
