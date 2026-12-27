#!/usr/bin/env python3
"""Verify the prototype's F30 JPEG encoder output with Pillow.

  python3 tools/f30_jpeg_verify.py basic
      synthetic images: structure, quantisation tables, DRI, decode PSNR
  python3 tools/f30_jpeg_verify.py refs [n]
      encode decoded F30 reference photos at native size with the page's
      encoder and compare the chosen table set with the camera's own set

Raw inputs are written to the system temp folder and removed after use.
"""
import glob
import json
import os
import struct
import subprocess
import sys
import tempfile
import time

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE_TOOL = os.path.join(ROOT, 'tools', 'f30_jpeg_check.js')
TMP = tempfile.mkdtemp(prefix='f30jpeg_')
ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48,
       41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15,
       23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]


def segments(path):
    d = open(path, 'rb').read()
    i = 2
    out = []
    while i < len(d) and d[i] == 0xFF:
        m = d[i + 1]
        if m == 0xD9:
            break
        L = struct.unpack('>H', d[i + 2:i + 4])[0]
        out.append((m, d[i + 4:i + 2 + L]))
        if m == 0xDA:
            break
        i += 2 + L
    return out


def zigzag_to_natural(q):
    nat = [0] * 64
    for k, v in enumerate(q):
        nat[ZIG[k]] = v
    return nat


def reference_library():
    """Measured sets from the reference F30 files, finest first (same order
    as F30_Q in prototype/f30-camera.html)."""
    sets = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'reference/raw/f30_*.jpg'))):
        dqt = {}
        for m, payload in segments(f):
            if m == 0xDB:
                p = 0
                while p < len(payload):
                    tq = payload[p] & 15
                    p += 1
                    dqt[tq] = list(payload[p:p + 64])
                    p += 64
        key = (tuple(dqt[0]), tuple(dqt[1]))
        sets.setdefault(key, []).append(os.path.basename(f)[4:-4])
    ordered = sorted(sets.items(), key=lambda kv: sum(kv[0][0]))
    return ordered


def run_node(rgb, w, h, qset=None, iso=None):
    inp = os.path.join(TMP, 'in.rgb')
    outp = os.path.join(TMP, 'out.jpg')
    np.asarray(rgb, dtype=np.uint8).tofile(inp)
    cmd = ['node', NODE_TOOL, 'raw', inp, str(w), str(h), outp]
    if qset is not None or iso is not None:
        cmd.append(str(qset) if qset is not None else '-')
    if iso is not None:
        cmd.extend(['-', '-', str(iso)])
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print('node failed:', r.stdout, r.stderr)
        sys.exit(1)
    info = json.loads(r.stdout.strip().split('\n')[-1])
    return info, outp


def psnr(a, b):
    mse = float(np.mean((a.astype(np.float64) - b.astype(np.float64)) ** 2))
    return 99.0 if mse == 0 else 10 * np.log10(255.0 * 255.0 / mse)


def check_exif(im, iso):
    """Basic EXIF written by the encoder: camera name, date, ISO, sRGB."""
    ex = im.getexif()
    ifd = ex.get_ifd(0x8769)
    msgs = []
    if ex.get(0x010F) != 'FUJIFILM':
        msgs.append('Make %r' % ex.get(0x010F))
    if (ex.get(0x0110) or '').strip() != 'FinePix F30':
        msgs.append('Model %r' % ex.get(0x0110))
    if ex.get(0x0131) != 'KC7 emulation - F30 prototype' or 'emulat' not in (ex.get(0x0131) or '').lower():
        msgs.append('Software %r' % ex.get(0x0131))
    for tag, label in ((0x0132, 'DateTime'), (0x9003, 'DateTimeOriginal'), (0x9004, 'DateTimeDigitized')):
        v = ex.get(tag) if tag == 0x0132 else ifd.get(tag)
        if not (isinstance(v, str) and len(v) == 19 and v[4] == ':' and v[10] == ' '):
            msgs.append('%s %r' % (label, v))
    if ifd.get(0x8827) != iso:
        msgs.append('ISO %r != %d' % (ifd.get(0x8827), iso))
    if ifd.get(0x9000) != b'0220':
        msgs.append('ExifVersion %r' % ifd.get(0x9000))
    if ifd.get(0xA001) != 1:
        msgs.append('ColorSpace %r' % ifd.get(0xA001))
    return msgs


def check_one(name, rgb, w, h, lib, qset=None, iso=100):
    info, outp = run_node(rgb, w, h, qset, iso if iso != 100 else None)
    im = Image.open(outp)
    im.load()
    ok = True
    msgs = []
    if im.size != (w, h):
        ok = False; msgs.append('size mismatch %s' % (im.size,))
    portrait = h > w
    lay = [(l[1], l[2]) for l in im.layer]
    exp_lay = [(2, 2), (1, 1), (1, 1)] if portrait else [(2, 1), (1, 1), (1, 1)]
    if lay != exp_lay:
        ok = False; msgs.append('layer %s != %s' % (lay, exp_lay))
    # quantisation tables against the library set the encoder reported
    idx = info['qset'] - 1
    if qset is not None:
        idx = qset
    qy, qc = lib[idx][0]
    q = im.quantization
    if sorted(q.keys()) != ([0, 1] if portrait else [0, 1, 2]):
        ok = False; msgs.append('table ids %s' % sorted(q.keys()))
    if list(q[0]) != zigzag_to_natural(list(qy)):
        ok = False; msgs.append('luma table differs from library set %d' % (idx + 1))
    if list(q[1]) != zigzag_to_natural(list(qc)):
        ok = False; msgs.append('chroma table 1 differs from library set %d' % (idx + 1))
    if not portrait and list(q[2]) != zigzag_to_natural(list(qc)):
        ok = False; msgs.append('chroma table 2 differs from library set %d' % (idx + 1))
    dri = 0
    for m, payload in segments(outp):
        if m == 0xDD:
            dri = struct.unpack('>H', payload[:2])[0]
    if dri != info['dri']:
        ok = False; msgs.append('DRI %s != %s' % (dri, info['dri']))
    exm = check_exif(im, iso)
    if exm:
        ok = False; msgs.append('EXIF: ' + '; '.join(exm))
    if [m for m, p in segments(outp)][:3] != [0xE1, 0xE0, 0xE2]:
        ok = False; msgs.append('segment order %s' % [m for m, p in segments(outp)][:3])
    dec = np.asarray(im.convert('RGB'))
    p = psnr(dec, rgb)
    mad = float(np.mean(np.abs(dec.astype(np.int32) - rgb.astype(np.int32))))
    print('%-22s %4dx%-4d set %2d/%d Q %3d/%3d %-3s DRI %d  %6d B  %5.2f bpp  PSNR %5.2f dB  MAD %4.2f  %4d ms  %s'
          % (name, w, h, info['qset'], 20, info['sumY'], info['sumC'], info['mode'], info['dri'],
             info['bytes'], info['bpp'], p, mad, info['ms'], 'OK' if ok else 'FAIL: ' + '; '.join(msgs)))
    return ok, info, dec


def make_cases():
    yy, xx = np.mgrid[0:221, 0:333].astype(np.float64)
    smooth = np.stack([xx / 332 * 255, yy / 220 * 255, (xx + yy) / (332 + 220) * 255], axis=-1)
    bars = [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (0, 255, 255), (255, 0, 255)]
    for i, c in enumerate(bars):
        x0 = 20 + i * 50
        smooth[30:110, x0:x0 + 40] = c
    smooth[140:200, 40:160] = (210, 180, 150)
    smooth[140:200, 200:300] = (18, 18, 20)
    smooth = np.clip(smooth + 0.5, 0, 255).astype(np.uint8)

    rng = np.random.default_rng(7)
    tex = rng.integers(0, 256, size=(256, 256, 3), dtype=np.uint8)
    # mix noise with a gradient so the encoder sees mid tones and detail
    g = np.linspace(30, 220, 256, dtype=np.float32)[None, :, None]
    tex = np.clip(0.5 * tex.astype(np.float32) + 0.5 * g, 0, 255).astype(np.uint8)

    flat = np.zeros((48, 64, 3), np.uint8)
    flat[:, :] = (120, 120, 120)
    flat[0:16, 0:16] = (20, 20, 20)
    flat[0:16, 16:32] = (235, 235, 235)
    flat[0:16, 32:48] = (180, 40, 40)
    flat[0:16, 48:64] = (40, 90, 60)

    py, px = np.mgrid[0:320, 0:240].astype(np.float64)
    port = np.stack([px / 239 * 200 + 20, py / 319 * 200 + 20, 120 + 60 * np.sin(px / 30)], axis=-1)
    port = np.clip(port + 0.5, 0, 255).astype(np.uint8)
    port[40:120, 40:200] = (200, 150, 120)
    port[200:280, 60:180] = (30, 40, 90)
    return [('smooth 333x221', smooth, 333, 221), ('texture 256x256', tex, 256, 256),
            ('flat 64x48', flat, 64, 48), ('portrait 240x320', port, 240, 320)]


def basic():
    lib = reference_library()
    print('library sets measured from reference files:', len(lib))
    ok_all = True
    for name, rgb, w, h in make_cases():
        ok, info, dec = check_one(name, rgb, w, h, lib)
        ok_all = ok_all and ok
    # fixed set override: set 5 forced on the smooth image
    name, rgb, w, h = make_cases()[0]
    ok, info, dec = check_one('smooth forced set 5', rgb, w, h, lib, qset=4)
    ok_all = ok_all and ok
    ok, info, dec = check_one('smooth ISO 3200', rgb, w, h, lib, iso=3200)
    ok_all = ok_all and ok
    print('BASIC:', 'PASS' if ok_all else 'FAIL')
    return ok_all


def refs(limit=8):
    lib = reference_library()
    names = ['ir_MULTI2848F', 'pb_16', 'pb_15', 'ir_SLI0100', 'pb_08', 'pb_30', 'pb_04', 'ir_FAR2848']
    if limit < len(names):
        names = names[:limit]
    print('set selection on decoded F30 reference photos, encoded at native size')
    print('file             camera set (Y/C sum)   encoder set (Y/C sum)   bytes      bpp   file size   ms')
    for nm in names:
        f = os.path.join(ROOT, 'reference/raw/f30_%s.jpg' % nm)
        im = Image.open(f)
        rgb = np.asarray(im.convert('RGB'))
        h, w = rgb.shape[:2]
        cam = None
        for i, ((qy, qc), files) in enumerate(lib):
            if nm in files:
                cam = (i + 1, sum(qy), sum(qc))
        info, outp = run_node(rgb, w, h)
        print('%-16s %2d (%3d/%3d)          %2d (%3d/%3d)          %8d  %5.2f  %8d B  %5d'
              % (nm, cam[0], cam[1], cam[2], info['qset'], info['sumY'], info['sumC'], info['bytes'],
                 info['bpp'], os.path.getsize(f), info['ms']))
        im2 = Image.open(outp)
        im2.load()
        assert im2.size == (w, h)
        assert list(im2.quantization[0]) == zigzag_to_natural(list(lib[info['qset'] - 1][0][0]))
        os.remove(outp)
        os.remove(os.path.join(TMP, 'in.rgb'))


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'basic'
    try:
        if what == 'basic':
            sys.exit(0 if basic() else 1)
        elif what == 'refs':
            refs(int(sys.argv[2]) if len(sys.argv) > 2 else 8)
    finally:
        for f in glob.glob(os.path.join(TMP, '*')):
            os.remove(f)
        os.rmdir(TMP)
