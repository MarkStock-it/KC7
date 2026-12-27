#!/usr/bin/env python3
"""Verify the LS2 JPEG encoder (prototype/ls2-core.js) with Pillow.

  python3 tools/ls2_jpeg_verify.py basic
      synthetic images: structure, quantisation tables, 4:2:2 orientation,
      DHT layout, DRI, EXIF, decode PSNR
  python3 tools/ls2_jpeg_verify.py refs [n]
      encode decoded LS2 reference photos at native size with the page's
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

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'reference/lumix/raw')
NODE_TOOL = os.path.join(ROOT, 'tools/ls2_jpeg_check.js')
TMP = tempfile.mkdtemp(prefix='ls2jpeg_')
NORMAL_REFS = {'LS2hMULTI2560N.JPG', 'LS2RES2560N.JPG', 'LS2FAR2560N.JPG'}
ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48,
       41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15,
       23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]


def segments_bytes(d):
    i = 2
    while i < len(d) and d[i] == 0xFF:
        m = d[i + 1]
        if m == 0xD9:
            break
        L = struct.unpack('>H', d[i + 2:i + 4])[0]
        yield m, d[i + 4:i + 2 + L]
        if m == 0xDA:
            break
        i += 2 + L


def segments(path):
    return list(segments_bytes(open(path, 'rb').read()))


def zigzag_to_natural(q):
    nat = [0] * 64
    for k, v in enumerate(q):
        nat[ZIG[k]] = v
    return nat


def ref_info(path):
    d = open(path, 'rb').read()
    segs = segments(path)
    dqt = {}
    for m, p in segs:
        if m == 0xDB:
            j = 0
            while j < len(p):
                tq = p[j] & 15
                dqt[tq] = list(p[j + 1:j + 65])
                j += 65
    sof = [p for m, p in segs if m == 0xC0][0]
    dri = [struct.unpack('>H', p[:2])[0] for m, p in segs if m == 0xDD]
    dht = [(len(p), p[0]) for m, p in segs if m == 0xC4]
    order = [m for m, _ in segs if m not in (0xDA,)]
    return {
        'dqt': dqt, 'sof': sof[6:] if len(sof) > 6 else sof,
        'dri': dri, 'dht': dht, 'segorder': order[:8],
        'bytes': len(d), 'size': (struct.unpack('>H', sof[3:5])[0], struct.unpack('>H', sof[1:3])[0]),
        'bpp': len(d) * 8 / (struct.unpack('>H', sof[3:5])[0] * struct.unpack('>H', sof[1:3])[0]),
        'n_dqt_segs': sum(1 for m, _ in segs if m == 0xDB),
        'n_dht_segs': sum(1 for m, _ in segs if m == 0xC4),
        'n_segs': len(segs),
    }


def reference_library():
    """Measured sets from the reference LS2 files, finest (coarsest) first,
    same order as LS2_Q (ascending luma sum)."""
    sets = {}
    for f in sorted(glob.glob(os.path.join(RAW, '*.JPG'))):
        ri = ref_info(f)
        key = (tuple(ri['dqt'][0]), tuple(ri['dqt'][1]))
        sets.setdefault(key, []).append(os.path.basename(f))
    ordered = sorted(sets.items(), key=lambda kv: sum(kv[0][0]))
    return ordered


def run_node(rgb, w, h, qset=None, iso=None, quality=None, bpp=None, stride=None, date=None):
    inp = os.path.join(TMP, 'in.rgb')
    outp = os.path.join(TMP, 'out.jpg')
    np.asarray(rgb, dtype=np.uint8).tofile(inp)
    cmd = ['node', NODE_TOOL, 'raw', inp, str(w), str(h), outp]
    cmd += ['-' if qset is None else str(qset), '-' if stride is None else str(stride),
            '-' if bpp is None else str(bpp), '-' if iso is None else str(iso),
            '-' if quality is None else quality, '-' if date is None else date]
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
    ex = im.getexif()
    ifd = ex.get_ifd(0x8769)
    msgs = []
    if ex.get(0x010F) != 'Panasonic':
        msgs.append('Make %r' % ex.get(0x010F))
    if (ex.get(0x0110) or '').strip() != 'DMC-LS2':
        msgs.append('Model %r' % ex.get(0x0110))
    if ex.get(0x0131) != 'KC7 emulation - LS2 prototype' or 'emulat' not in (ex.get(0x0131) or '').lower():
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


def check_one(name, rgb, w, h, lib, qset=None, iso=80, quality=None):
    info, outp = run_node(rgb, w, h, qset, iso if iso != 80 else None, quality)
    segs = segments(outp)
    im = Image.open(outp)
    im.load()
    ok = True
    msgs = []
    if im.size != (w, h):
        ok = False; msgs.append('size mismatch %s' % (im.size,))
    portrait = h > w
    lay = [(l[1], l[2]) for l in im.layer]
    exp_lay = [(1, 2), (1, 1), (1, 1)] if portrait else [(2, 1), (1, 1), (1, 1)]
    if lay != exp_lay:
        ok = False; msgs.append('layer %s != %s' % (lay, exp_lay))
    if info['mode'] != ('422v' if portrait else '422h'):
        ok = False; msgs.append('mode %s' % info['mode'])
    # quantisation tables against the library set the encoder reported
    idx = info['qset'] - 1
    if qset is not None:
        idx = qset
    qy, qc = lib[idx][0]
    q = im.quantization
    if sorted(q.keys()) != [0, 1]:
        ok = False; msgs.append('table ids %s' % sorted(q.keys()))
    elif list(q[0]) != zigzag_to_natural(list(qy)) or list(q[1]) != zigzag_to_natural(list(qc)):
        ok = False; msgs.append('quant tables differ from library set %d' % (idx + 1))
    # DQT segment layout
    n_dqt = sum(1 for m, p in segs if m == 0xDB)
    dqt_lens = [len(p) for m, p in segs if m == 0xDB]
    if portrait:
        if n_dqt != 2 or dqt_lens != [65, 65]:
            ok = False; msgs.append('portrait DQT segs %s %s' % (n_dqt, dqt_lens))
    else:
        if n_dqt != 1 or dqt_lens != [130]:
            ok = False; msgs.append('landscape DQT segs %s %s' % (n_dqt, dqt_lens))
    # SOF0 sampling
    sof = [p for m, p in segs if m == 0xC0][0]
    want_sof = bytes([8, h >> 8, h & 255, w >> 8, w & 255, 3]) + (
        bytes([1, 0x12, 0, 2, 0x11, 1, 3, 0x11, 1]) if portrait else
        bytes([1, 0x21, 0, 2, 0x11, 1, 3, 0x11, 1]))
    if sof != want_sof:
        ok = False; msgs.append('SOF %s' % sof.hex())
    # DHT layout
    dhts = [(p[0], len(p)) for m, p in segs if m == 0xC4]
    if portrait:
        if [len(p) for m, p in segs if m == 0xC4] != [29, 179, 29, 179]:
            ok = False; msgs.append('portrait DHT lens %s' % [len(p) for m, p in segs if m == 0xC4])
    else:
        if [len(p) for m, p in segs if m == 0xC4] != [416]:
            ok = False; msgs.append('landscape DHT lens %s' % [len(p) for m, p in segs if m == 0xC4])
    # DRI: present with value 0 in landscape, absent in portrait; no RST markers
    dris = [struct.unpack('>H', p[:2])[0] for m, p in segs if m == 0xDD]
    if portrait:
        if dris:
            ok = False; msgs.append('portrait DRI %s' % dris)
    else:
        if dris != [0]:
            ok = False; msgs.append('landscape DRI %s' % dris)
    data = open(outp, 'rb').read()
    if any(0xD0 <= data[i + 1] <= 0xD7 for i in range(len(data) - 1) if data[i] == 0xFF and not (0xFF00 <= (data[i] << 8 | data[i+1]) <= 0xFFFF and False)):
        # check only outside entropy-stuffed bytes (FF D0..D7 cannot appear stuffed)
        ok = False; msgs.append('RST marker found')
    # segment order: E1 Exif, E2 ICC (prototype addition), DB..., C0, C4..., [DD], DA
    order = [m for m, p in segs]
    if order[0] != 0xE1 or order[1] != 0xE2 or 0xE0 in order:
        ok = False; msgs.append('segment order %s' % order[:5])
    exm = check_exif(im, iso)
    if exm:
        ok = False; msgs.append('EXIF: ' + '; '.join(exm))
    dec = np.asarray(im.convert('RGB'))
    p = psnr(dec, rgb)
    mad = float(np.mean(np.abs(dec.astype(np.int32) - rgb.astype(np.int32))))
    print('%-24s %4dx%-4d set %2d/%d Q %4d/%4d %-4s DRI %s %6d B %5.2f bpp PSNR %5.2f MAD %4.2f %4d ms  %s'
          % (name, w, h, info['qset'], 20, info['sumY'], info['sumC'], info['mode'],
             str(dris), info['bytes'], info['bpp'], p, mad, info['ms'],
             'OK' if ok else 'FAIL: ' + '; '.join(msgs)))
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

    tall = np.clip(np.zeros((370, 250, 3)) + np.arange(250)[None, :, None] * np.array([0.7, 0.8, 0.9])[None, None, :], 0, 255).astype(np.uint8)
    tall[40:330, 60:190] = (160, 120, 90)
    return [('smooth 333x221', smooth, 333, 221), ('texture 256x256', tex, 256, 256),
            ('flat 64x48', flat, 64, 48), ('portrait 240x320', port, 240, 320),
            ('odd portrait 250x370', tall, 250, 370)]


def basic():
    lib = reference_library()
    print('library sets measured from LS2 reference files:', len(lib))
    ok_all = True
    for name, rgb, w, h in make_cases():
        ok, info, dec = check_one(name, rgb, w, h, lib)
        ok_all = ok_all and ok
    name, rgb, w, h = make_cases()[0]
    ok, info, dec = check_one('smooth forced set 5', rgb, w, h, lib, qset=4)
    ok_all = ok_all and ok
    ok, info, dec = check_one('smooth ISO 400', rgb, w, h, lib, iso=400)
    ok_all = ok_all and ok
    print('BASIC:', 'PASS' if ok_all else 'FAIL')
    return ok_all


def refs(limit=8, quality_mode=False):
    lib = reference_library()
    print('LS2 reference library: %d sets' % len(lib))
    files = sorted(glob.glob(os.path.join(RAW, '*.JPG')))
    names = ['LS2hMULTI2560F.JPG', 'LS2DB_STD.JPG', 'LS2DB_NAT.JPG', 'LS2DBI080.JPG',
             'LS2hMULTI2560N.JPG', 'LS2RES2560N.JPG', 'LS2FAR2560N.JPG', 'LS2FAR2560F.JPG',
             'LS2FAR2048.JPG', 'LS2DBI400.JPG']
    names = names[:limit] if limit < len(names) else names
    print('file                  camera set(Y/C sum)  cam bpp | encoder set(Y/C)  enc bpp  bytes   fileB   ms  quality')
    for nm in names:
        f = os.path.join(RAW, nm)
        ri = ref_info(f)
        im = Image.open(f)
        rgb = np.asarray(im.convert('RGB'))
        h, w = rgb.shape[:2]
        cam = None
        for i, ((qy, qc), files_) in enumerate(lib):
            if nm in files_:
                cam = (i + 1, sum(qy), sum(qc))
        qual = 'normal' if nm in NORMAL_REFS else 'fine'
        info, outp = run_node(rgb, w, h, quality=qual)
        print('%-22s %2d (%4d/%4d)      %5.2f  | %2d (%4d/%4d)    %5.2f  %7d %7d %4d  %s'
              % (nm, cam[0], cam[1], cam[2], ri['bpp'], info['qset'], info['sumY'], info['sumC'],
                 info['bpp'], info['bytes'], ri['bytes'], info['ms'], info['quality']))
        im2 = Image.open(outp)
        im2.load()
        assert im2.size == (w, h)
        assert list(im2.quantization[0]) == zigzag_to_natural(list(lib[info['qset'] - 1][0][0]))
        assert info['mode'] == ('422v' if h > w else '422h')
        os.remove(outp)
        os.remove(os.path.join(TMP, 'in.rgb'))


def allrefs():
    """Set choice on all 79 references (native size). Slow (~2-4 min)."""
    lib = reference_library()
    files = sorted(glob.glob(os.path.join(RAW, '*.JPG')))
    match = 0; rows = []; close_n = [0]
    for f in files:
        nm = os.path.basename(f)
        ri = ref_info(f)
        cam_idx = 0
        for i, ((qy, qc), fl) in enumerate(lib):
            if nm in fl:
                cam_idx = i
        im = Image.open(f)
        rgb = np.asarray(im.convert('RGB'))
        h, w = rgb.shape[:2]
        qual = 'normal' if nm in NORMAL_REFS else 'fine'
        info, outp = run_node(rgb, w, h, quality=qual)
        diff = abs(info['qset'] - (cam_idx + 1))
        ok = diff == 0
        close = diff <= 2
        match += 1 if ok else 0
        if close: close_n[0] += 1
        rows.append((nm, cam_idx + 1, info['qset'], ri['bpp'], info['bpp'], '=' if ok else ('~' if close else '<>')))
        os.remove(outp); os.remove(os.path.join(TMP, 'in.rgb'))
        print('%-24s cam %2d  enc %2d  cam %.2f bpp  enc %.2f bpp  %s' % rows[-1])
    print('SET CHOICE: %d / %d exact (%.0f%%), %d / %d within 2 sets' % (
        match, len(files), 100.0 * match / len(files), close_n[0], len(files)))
    open(os.path.join(ROOT, 'experiments/ls2_jpeg_refs.txt'), 'w').write(
        'LS2 encoder table-set choice on all %d decoded reference files at native size\n' % len(files) +
        'qualities: Fine, except the three camera Normal files (LS2hMULTI2560N, LS2RES2560N, LS2FAR2560N)\n' +
        'file,camera_set,encoder_set,camera_bpp,encoder_bpp,match\n' +
        '\n'.join('%s,%d,%d,%.2f,%.2f,%s' % r for r in rows) +
        '\n\nSET CHOICE: %d / %d exact (%.0f%%), %d within 2 sets\n' % (
            match, len(files), 100.0 * match / len(files), close_n[0]))


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'basic'
    try:
        if what == 'basic':
            sys.exit(0 if basic() else 1)
        elif what == 'refs':
            refs(int(sys.argv[2]) if len(sys.argv) > 2 else 8, True)
        elif what == 'all':
            allrefs()
    finally:
        for f in glob.glob(os.path.join(TMP, '*')):
            os.remove(f)
        os.rmdir(TMP)
