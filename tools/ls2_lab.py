#!/usr/bin/env python3
"""Offline comparison lab for the Lumix DMC-LS2 profile.

Reproduces the page's framing and output size, runs the page cores through
tools/ls2_render.js and tools/f30_render.js, and writes:

  experiments/lab_ls2/<name>_ref.jpg        reference LS2 photo at output size
  experiments/lab_ls2/<name>_ls2.jpg        LS2 core output (mode/ISO/quality)
  experiments/lab_ls2/<name>_f30.jpg        F30 core output on the same input
  experiments/lab_ls2/<name>_cmp_ref.jpg    reference | LS2 output
  experiments/lab_ls2/<name>_cmp_cams.jpg   F30 output | LS2 output
  experiments/ls2_lab_summary.txt           metrics and encode records

  python3 tools/ls2_lab.py                  all comparison cases + noise table
  python3 tools/ls2_lab.py --noise-only     saved-file noise table only

Inputs are the decoded original LS2 references (no iPhone scene photo exists
yet), so this is a re-render and cross-scene comparison, not a paired test.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'reference/lumix/raw')
OUT = os.path.join(ROOT, 'experiments/lab_ls2')
SUMMARY = os.path.join(ROOT, 'experiments/ls2_lab_summary.txt')
LS2_RENDER = os.path.join(ROOT, 'tools/ls2_render.js')
F30_RENDER = os.path.join(ROOT, 'tools/f30_render.js')
DATE = '2026:12:26 12:00:00'

CASES = [
    ('LS2DB_STD.JPG', 'db_std', 'standard', 80, 'fine'),
    ('LS2DB_NAT.JPG', 'db_nat', 'natural', 80, 'fine'),
    ('LS2DB_VIV.JPG', 'db_viv', 'vivid', 80, 'fine'),
    ('LS2DB_COOL.JPG', 'db_cool', 'cool', 80, 'fine'),
    ('LS2DB_WARM.JPG', 'db_warm', 'warm', 80, 'fine'),
    ('LS2DB_BNW.JPG', 'db_bnw', 'bw', 80, 'fine'),
    ('LS2DB_SEP.JPG', 'db_sep', 'sepia', 80, 'fine'),
    ('LS2DBI400.JPG', 'db_iso400', 'standard', 400, 'fine'),
    ('LS2hMULTI2560F.JPG', 'multi_f', 'standard', 80, 'fine'),
    ('LS2OUTAP0.JPG', 'portrait', 'standard', 80, 'fine'),
    ('ls2_pb_03.JPG', 'scene_pb03', 'standard', 80, 'fine'),
]


def luma(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def srgb_to_lab(rgb):
    a = rgb.astype(np.float64) / 255.0
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    X = (0.4124564 * a[..., 0] + 0.3575761 * a[..., 1] + 0.1804375 * a[..., 2]) / 0.95047
    Y = 0.2126729 * a[..., 0] + 0.7151522 * a[..., 1] + 0.0721750 * a[..., 2]
    Z = (0.0193339 * a[..., 0] + 0.1191920 * a[..., 1] + 0.9503041 * a[..., 2]) / 1.08883
    f = lambda v: np.where(v > 0.008856, np.cbrt(v), 7.787 * v + 16 / 116)
    fx, fy, fz = f(X), f(Y), f(Z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def metrics(rgb):
    a = rgb.astype(np.float64)
    y = luma(a)
    p = np.percentile(y, [1, 5, 50, 95, 99])
    L, aa, bb = srgb_to_lab(rgb)
    C = np.hypot(aa, bb)
    return {
        'luma_p1_p5_p50_p95_p99': [round(float(v), 1) for v in p],
        'clip_hi_251_pct': round(float(100 * (a.max(axis=2) >= 251).mean()), 2),
        'luma_le8_pct': round(float(100 * (y <= 8).mean()), 1),
        'mean_L': round(float(L.mean()), 1),
        'mean_chroma': round(float(C.mean()), 1),
        'chroma_p90': round(float(np.percentile(C, 90)), 1),
    }


def run_render(tool, rgb, w, h, opts, tmp):
    inp = os.path.join(tmp, 'in.rgb')
    outp = os.path.join(tmp, 'out.jpg')
    np.asarray(rgb, dtype=np.uint8).tofile(inp)
    r = subprocess.run(['node', tool, inp, str(w), str(h), outp, json.dumps(opts)], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stdout + r.stderr)
    return json.loads(r.stdout.strip().split('\n')[-1]), outp


def fit_crop(im, scale, cap=2048):
    """Same framing as the page: centre crop of the 4:3 frame by linear scale."""
    vw, vh = im.size
    portrait = vh > vw
    ch = min(vh, vw * 4 / 3) if portrait else min(vh, vw * 3 / 4)
    cw = ch * (0.75 if portrait else 4 / 3)
    sw, sh = max(2, round(cw * scale)), max(2, round(ch * scale))
    sx, sy = round((vw - sw) / 2), round((vh - sh) / 2)
    s = min(1.0, cap / max(sw, sh))
    w, h = round(sw * s), round(sh * s)
    return im.crop((sx, sy, sx + sw, sy + sh)).resize((w, h), Image.LANCZOS), (sx, sy, sw, sh, s)


def label(im, text):
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 8 + 6 * len(text), 14], fill=(0, 0, 0))
    d.text((4, 2), text, fill=(255, 255, 255))
    return im


def render_case(tmp, ref_name, name, mode, iso, quality, log):
    f = os.path.join(RAW, ref_name)
    ref_full = Image.open(f).convert('RGB')
    ls2crop, ci = fit_crop(ref_full, 24 / 35)
    w, h = ls2crop.size
    ref = ref_full.resize((w, h), Image.LANCZOS)
    rgb = np.asarray(ls2crop, dtype=np.uint8)
    lopts = {'iso': iso, 'strength': 1, 'noise': True, 'mode': mode, 'quality': quality, 'date': DATE}
    linfo, ljpg = run_render(LS2_RENDER, rgb, w, h, lopts, tmp)
    out_im = Image.open(ljpg).convert('RGB')
    # F30 on the same frame (its own pipeline, ISO 100 default; its crop applied on the LS2 frame)
    f30crop, _ = fit_crop(ls2crop, (2 / 3) / (24 / 35))
    fw, fh = f30crop.size
    frgb = np.asarray(f30crop, dtype=np.uint8)
    fopts = {'iso': 100, 'noise': True, 'strength': 1.0}
    finfo, fjpg = run_render(F30_RENDER, frgb, fw, fh, fopts, tmp)
    f30_im = Image.open(fjpg).convert('RGB')

    ref.save(os.path.join(OUT, name + '_ref.jpg'), quality=90)
    out_im.save(os.path.join(OUT, name + '_ls2.jpg'), quality=92)
    f30_im.save(os.path.join(OUT, name + '_f30.jpg'), quality=92)

    # comparison sheets
    half = (max(1, w // 2), max(1, h // 2))
    a = ref.resize(half, Image.LANCZOS); b = out_im.resize(half, Image.LANCZOS)
    sheet = Image.new('RGB', (half[0] * 2 + 6, half[1]), (20, 20, 20))
    sheet.paste(label(a.copy(), 'LS2 original ' + ref_name), (0, 0)); sheet.paste(label(b.copy(), 'LS2 prototype ' + mode + ' ISO%d' % iso), (half[0] + 6, 0))
    sheet.save(os.path.join(OUT, name + '_cmp_ref.jpg'), quality=90)

    # F30 | LS2 at common height
    th = min(h, 512)
    c = f30_im.resize((max(1, round(fw * th / fh)), th), Image.LANCZOS)
    d = out_im.resize((max(1, round(w * th / h)), th), Image.LANCZOS)
    sheet2 = Image.new('RGB', (c.width + d.width + 6, th), (20, 20, 20))
    sheet2.paste(label(c.copy(), 'F30 ISO100'), (0, 0)); sheet2.paste(label(d.copy(), 'LS2 ' + mode + ' ISO%d' % iso), (c.width + 6, 0))
    sheet2.save(os.path.join(OUT, name + '_cmp_cams.jpg'), quality=90)

    mr = metrics(np.asarray(ref)); mo = metrics(np.asarray(out_im)); mf = metrics(np.asarray(f30_im))
    log.append('CASE %s (%s) -> mode %s, ISO %d, quality %s' % (name, ref_name, mode, iso, quality))
    log.append('  LS2 crop input %s, output %dx%d' % (str(ci), w, h))
    log.append('  encode: Q set %d/%d sums %d/%d mode %s bytes %d bpp %.2f; process %d ms, encode %d ms' % (
        linfo['qset'], linfo['sets'], linfo['sumY'], linfo['sumC'], linfo['mode'], linfo['bytes'], linfo['bpp'],
        linfo['msProcess'], linfo['msEncode']))
    log.append('  reference : ' + json.dumps(mr))
    log.append('  LS2 output: ' + json.dumps(mo))
    log.append('  F30 output: ' + json.dumps(mf) + ' (crop %dx%d, %d B, %d ms)' % (fw, fh, finfo['bytes'], finfo['msProcess']))
    for fn in (ljpg, fjpg, os.path.join(tmp, 'in.rgb')):
        if os.path.exists(fn):
            os.remove(fn)


def noise_table(tmp):
    """Saved-file noise: flat fields pushed through process + encodeJPEG and decoded."""
    lines = ['SAVED-FILE NOISE (flat fields, process + LS2.encodeJPEG, decoded with Pillow, 640x480, 4 px chroma cell)',
             'targets from LS2 saved references: ISO 80 luma ~1.2-2.1, chroma ~2.4-3.3;',
             'ISO 400 luma by output code 31/74/111/158/204/244: 7.0/5.8/4.0/2.2/1.56/0.74, chroma ~7.3-9.3 mid',
             'col. input -> output code, sigmaY, sigmaC']
    # input grey codes chosen to land near output codes 31, 74, 111, 158, 204, 244
    ins = [40, 80, 120, 160, 200, 225]
    w, h = 640, 480
    for iso in (80, 100, 200, 400):
        lines.append('ISO %d' % iso)
        for g in ins:
            rgb = np.full((h, w, 3), g, np.uint8)
            opts = {'iso': iso, 'strength': 1, 'noise': True, 'mode': 'standard', 'quality': 'fine', 'date': DATE, 'noiseCell': 4}
            info, jpg = run_render(LS2_RENDER, rgb, w, h, opts, tmp)
            a = np.asarray(Image.open(jpg).convert('RGB')).astype(np.float64)[24:-24, 24:-24]
            R, G, B = a[..., 0], a[..., 1], a[..., 2]
            y = 0.299 * R + 0.587 * G + 0.114 * B
            sy = float(y.std()); sc = float(0.5 * ((R - G).std() + (B - G).std()))
            lines.append('  in %3d -> code %5.1f  sigmaY %4.2f  sigmaC %4.2f  (Q set %d, %d B)' % (g, y.mean(), sy, sc, info['qset'], info['bytes']))
            os.remove(jpg); os.remove(os.path.join(tmp, 'in.rgb'))
    return lines


CC_REF = [
    ('dark skin', (115, 82, 68)), ('light skin', (194, 150, 130)), ('blue sky', (98, 122, 157)), ('foliage', (87, 108, 67)),
    ('blue flower', (133, 128, 177)), ('bluish green', (103, 189, 170)), ('orange', (214, 126, 44)), ('purplish blue', (80, 91, 166)),
    ('moderate red', (193, 90, 99)), ('purple', (94, 60, 108)), ('yellow green', (157, 188, 64)), ('orange yellow', (224, 163, 46)),
    ('blue', (56, 61, 150)), ('green', (70, 148, 73)), ('red', (175, 54, 60)), ('yellow', (231, 199, 31)),
    ('magenta', (187, 86, 149)), ('cyan', (8, 133, 161)), ('white', (243, 243, 242)), ('neutral 8', (200, 200, 200)),
    ('neutral 6.5', (160, 160, 160)), ('neutral 5', (122, 122, 121)), ('neutral 3.5', (85, 85, 85)), ('black', (52, 52, 52)),
]


def render_patches(tmp, log):
    """Same clean input (published ColorChecker sRGB values, flat synthetic
    patches) through both cores: the only truly paired camera comparison."""
    cols, rows, ps = 6, 4, 96
    w, h = cols * ps, rows * ps
    img = Image.new('RGB', (w, h), (128, 128, 128))
    for i, (nm, c) in enumerate(CC_REF):
        cx, cy = (i % cols) * ps, (i // cols) * ps
        img.paste(Image.new('RGB', (ps - 4, ps - 4), c), (cx + 2, cy + 2))
    rgb = np.asarray(img, dtype=np.uint8)
    linfo, ljpg = run_render(LS2_RENDER, rgb, w, h, {'iso': 80, 'strength': 1, 'noise': False, 'mode': 'standard', 'quality': 'fine', 'date': DATE}, tmp)
    ls2_im = Image.open(ljpg).convert('RGB')
    finfo, fjpg = run_render(F30_RENDER, rgb, w, h, {'iso': 100, 'strength': 1, 'noise': False}, tmp)
    f30_im = Image.open(fjpg).convert('RGB')
    img.save(os.path.join(OUT, 'patches_input.jpg'), quality=95)
    ls2_im.save(os.path.join(OUT, 'patches_ls2.jpg'), quality=95)
    f30_im.save(os.path.join(OUT, 'patches_f30.jpg'), quality=95)
    sheet = Image.new('RGB', (w * 3 + 12, h), (20, 20, 20))
    sheet.paste(label(img.copy(), 'input: published sRGB patches'), (0, 0))
    sheet.paste(label(f30_im.copy(), 'F30 core ISO100'), (w + 6, 0))
    sheet.paste(label(ls2_im.copy(), 'LS2 core Standard ISO80'), (2 * w + 12, 0))
    sheet.save(os.path.join(OUT, 'patches_cmp.jpg'), quality=93)
    log.append('CASE patches (synthetic published ColorChecker sRGB values, same input for both cameras)')
    log.append('  F30: Q set %d sums %d/%d, %d B, %d ms' % (finfo['qset'], finfo['sumY'], finfo['sumC'], finfo['bytes'], finfo['msProcess']))
    log.append('  LS2: Q set %d sums %d/%d, %d B, %d ms process, %d ms encode' % (linfo['qset'], linfo['sumY'], linfo['sumC'], linfo['bytes'], linfo['msProcess'], linfo['msEncode']))
    log.append('  input     : ' + json.dumps(metrics(rgb)))
    log.append('  F30 output: ' + json.dumps(metrics(np.asarray(f30_im))))
    log.append('  LS2 output: ' + json.dumps(metrics(np.asarray(ls2_im))))
    for fn in (os.path.join(tmp, 'out.jpg'), fjpg, os.path.join(tmp, 'in.rgb')):
        if os.path.exists(fn):
            os.remove(fn)


def main():
    noise_only = '--noise-only' in sys.argv
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='ls2lab_')
    log = []
    try:
        if not noise_only:
            log.append('LS2 offline lab — reference re-render comparison (inputs: decoded original LS2 files, LS2 framing 24/35)')
            log.append('date for EXIF: %s' % DATE)
            for case in CASES:
                render_case(tmp, *case, log)
                print('rendered', case[1])
            render_patches(tmp, log)
            print('rendered patches')
            log.append('NOTE: reference cases feed the decoded LS2 JPEG back into the LS2 core, so the')
            log.append('tone curve and colour bands apply a second time; the reference/output metrics')
            log.append('show direction and mode behaviour, not accuracy. Numerical accuracy is in')
            log.append('experiments/ls2_core_check.txt; the patches case is the paired-camera test.')
            log.append('')
        log += noise_table(tmp)
        dest = os.path.join(ROOT, 'experiments/ls2_noise_roundtrip.txt') if noise_only else SUMMARY
        open(dest, 'w').write('\n'.join(log) + '\n')
        print('written:', dest)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    main()
