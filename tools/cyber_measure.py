#!/usr/bin/env python3
"""Measure the Sony Cyber-shot reference files and write experiments/cyber_measure.txt.

Sources (local only, not redistributed):
  reference/cyber/raw/dp_*.jpg     77 original DSC-W80 / DSC-H3 files (DPReview
                                   galleries 2567530732 and 5930212924): camera
                                   EXIF, JPEG headers and quantization tables
  reference/cyber/charts/*.JPG     98 Imaging Resource full-res files (re-saved
                                   by IR: progressive, no EXIF, DQT all 5):
                                   ColorChecker, Kodak gray scale, ISO series,
                                   colour modes. Used for pixels only.

Run:  python3 tools/cyber_measure.py
"""
import glob
import os
import struct
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'reference/cyber/raw')
CHARTS = os.path.join(ROOT, 'reference/cyber/charts')
OUT = os.path.join(ROOT, 'experiments/cyber_measure.txt')

KODAK_R = [1.0, 0.79433, 0.63096, 0.50119, 0.39811, 0.31623, 0.25119,
           0.19953, 0.15849, 0.12589, 0.1, 0.07943, 0.0631, 0.05012,
           0.03981, 0.03162, 0.02512, 0.01995, 0.01585, 0.01259]
REF = {
    'dark skin': (115, 82, 68), 'light skin': (194, 150, 130), 'blue sky': (98, 122, 157),
    'foliage': (87, 108, 67), 'blue flower': (133, 128, 177), 'bluish green': (103, 189, 170),
    'orange': (214, 126, 44), 'purplish blue': (80, 91, 166), 'moderate red': (193, 90, 99),
    'purple': (94, 60, 108), 'yellow green': (157, 188, 64), 'orange yellow': (224, 163, 46),
    'blue': (56, 61, 150), 'green': (70, 148, 73), 'red': (175, 54, 60),
    'yellow': (231, 199, 31), 'magenta': (187, 86, 149), 'cyan': (8, 133, 161),
    'white': (243, 243, 242), 'neutral 8': (200, 200, 200), 'neutral 6.5': (160, 160, 160),
    'neutral 5': (122, 122, 121), 'neutral 3.5': (85, 85, 85), 'black': (52, 52, 52)}
# multi chart (rotated: 4 columns x 6 rows, top to bottom per column)
NAMES = [
    ['bluish green', 'blue flower', 'foliage', 'blue sky', 'light skin', 'dark skin'],
    ['orange yellow', 'yellow green', 'purple', 'moderate red', 'purplish blue', 'orange'],
    ['cyan', 'magenta', 'yellow', 'red', 'green', 'blue'],
    ['black', 'neutral 3.5', 'neutral 5', 'neutral 6.5', 'neutral 8', 'white']]
# mini chart in the still life (upright 6 x 4)
MINI = [
    ['dark skin', 'light skin', 'blue sky', 'foliage', 'blue flower', 'bluish green'],
    ['orange', 'purplish blue', 'moderate red', 'purple', 'yellow green', 'orange yellow'],
    ['blue', 'green', 'red', 'yellow', 'magenta', 'cyan'],
    ['white', 'neutral 8', 'neutral 6.5', 'neutral 5', 'neutral 3.5', 'black']]

LINES = []


def say(s=''):
    LINES.append(s)
    print(s)


def load(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(float)


def srgb_to_lab(rgb):
    a = np.asarray(rgb, float) / 255
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    X = (0.4124564 * a[..., 0] + 0.3575761 * a[..., 1] + 0.1804375 * a[..., 2]) / 0.95047
    Y = 0.2126729 * a[..., 0] + 0.7151522 * a[..., 1] + 0.0721750 * a[..., 2]
    Z = (0.0193339 * a[..., 0] + 0.1191920 * a[..., 1] + 0.9503041 * a[..., 2]) / 1.08883
    f = lambda v: np.where(v > 0.008856, np.cbrt(v), 7.787 * v + 16 / 116)
    fx, fy, fz = f(X), f(Y), f(Z)
    L = 116 * fy - 16
    A = 500 * (fx - fy)
    B = 200 * (fy - fz)
    C = np.hypot(A, B)
    h = np.degrees(np.arctan2(B, A)) % 360
    return L, A, B, C, h


def lch(rgb):
    _, _, _, C, h = srgb_to_lab(rgb)
    L, _, _, _, _ = srgb_to_lab(rgb)
    return float(L), float(C), float(h)


def dhue(a, b):
    d = (a - b + 180) % 360 - 180
    return d


def luma(rgb):
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]


# --------------------------------------------------------------- JPEG / EXIF
def jpeg_info(path):
    d = open(path, 'rb').read()
    info = {'bytes': len(d), 'segs': [], 'qt': {}, 'sof': None, 'app0': False,
            'exif': {}, 'dri': None, 'dht': 0}
    i = 2
    while i + 4 < len(d):
        if d[i] != 0xFF:
            break
        m = d[i + 1]
        if m == 0xD9:
            break
        ln = struct.unpack('>H', d[i + 2:i + 4])[0]
        body = d[i + 4:i + 2 + ln]
        info['segs'].append(m)
        if m == 0xE0:
            info['app0'] = True
        elif m == 0xE1 and body[:4] == b'Exif':
            tiff = body[6:]
            bo = '<' if tiff[:2] == b'II' else '>'
            off = struct.unpack(bo + 'I', tiff[4:8])[0]
            n = struct.unpack(bo + 'H', tiff[off:off + 2])[0]
            tags = {}
            for k in range(n):
                e = off + 2 + 12 * k
                tag, typ, cnt = struct.unpack(bo + 'HHI', tiff[e:e + 8])
                raw = tiff[e + 8:e + 12]
                if typ == 2 and cnt > 4:
                    so = struct.unpack(bo + 'I', raw)[0]
                    val = tiff[so:so + cnt].split(b'\0')[0].decode('ascii', 'replace')
                elif typ == 2:
                    val = raw[:cnt].split(b'\0')[0].decode('ascii', 'replace')
                elif typ == 3 and cnt == 1:
                    val = struct.unpack(bo + 'H', raw[:2])[0]
                elif typ == 4 and cnt == 1:
                    val = struct.unpack(bo + 'I', raw)[0]
                else:
                    val = raw
                tags[tag] = val
                if tag == 0x8769:
                    eo = val if isinstance(val, int) else 0
                    if eo:
                        en = struct.unpack(bo + 'H', tiff[eo:eo + 2])[0]
                        for j in range(en):
                            ee = eo + 2 + 12 * j
                            t2, ty2, c2 = struct.unpack(bo + 'HHI', tiff[ee:ee + 8])
                            r2 = tiff[ee + 8:ee + 12]
                            if t2 == 0x9000:
                                tags[0x9000] = r2[:c2].decode('ascii', 'replace')
                            elif ty2 == 3 and c2 == 1:
                                tags[t2] = struct.unpack(bo + 'H', r2[:2])[0]
            info['exif'] = tags
        elif m == 0xDB:
            o = 0
            while o < len(body):
                pq = body[o] >> 4
                tq = body[o] & 15
                tb = body[o + 1:o + 65]
                info['qt'][tq] = list(tb)
                o += 65
        elif m == 0xC4:
            info['dht'] += 1
        elif m == 0xDD:
            info['dri'] = struct.unpack('>H', body[:2])[0]
        elif m in (0xC0, 0xC1, 0xC2):
            prec, h, w, nc = struct.unpack('>BHHB', body[:6])
            comps = []
            for k in range(nc):
                cid, hv, tq = struct.unpack('>BBB', body[6 + 3 * k:9 + 3 * k])
                comps.append((cid, hv >> 4, hv & 15, tq))
            info['sof'] = (m, prec, h, w, comps)
        elif m == 0xDA:
            break
        i += 2 + ln
    return info


def jpeg_section():
    say('=' * 78)
    say('1. JPEG AND EXIF ON THE 77 ORIGINAL FILES (reference/cyber/raw, DPReview)')
    say('=' * 78)
    files = sorted(glob.glob(os.path.join(RAW, 'dp_*.jpg')))
    say('files: %d' % len(files))
    rows = []
    makes = {}
    models = {}
    exv = {}
    layouts = {}
    sub = {}
    app0 = 0
    dri = 0
    dht_segs = {}
    sof_types = {}
    qt_pairs = {}
    for f in files:
        r = jpeg_info(f)
        mk = r['exif'].get(0x010F, '?')
        md = r['exif'].get(0x0110, '?')
        makes[mk] = makes.get(mk, 0) + 1
        models[md] = models.get(md, 0) + 1
        ev = r['exif'].get(0x9000, '?')
        exv[ev] = exv.get(ev, 0) + 1
        m, prec, h, w, comps = r['sof']
        keys = tuple((c[1], c[2]) for c in comps)
        sub[keys] = sub.get(keys, 0) + 1
        layouts[tuple(r['segs'][:3])] = layouts.get(tuple(r['segs'][:3]), 0) + 1
        sof_types[m] = sof_types.get(m, 0) + 1
        if r['app0']:
            app0 += 1
        if r['dri'] is not None:
            dri += 1
        dht_segs[r['dht']] = dht_segs.get(r['dht'], 0) + 1
        pair = (tuple(r['qt'].get(0, [])), tuple(r['qt'].get(1, [])))
        qt_pairs.setdefault(pair, []).append(os.path.basename(f))
        rows.append((f, r, w, h, pair))
    say('Make: %s' % makes)
    say('Model: %s' % models)
    say('ExifVersion: %s' % exv)
    say('SOF marker: %s (0xC0 = baseline)' % {hex(k): v for k, v in sof_types.items()})
    say('component sampling (Y,Cb,Cr): %s' % {str(k): v for k, v in sub.items()})
    say('first segments (marker bytes): %s' % {str([hex(x) for x in k]): v for k, v in layouts.items()})
    say('APP0 JFIF present: %d files; DRI present: %d files; DHT segments per file: %s' % (app0, dri, dht_segs))
    say('quantisation table pairs: %d unique' % len(qt_pairs))
    say('')
    say('DQT library (stored zigzag order, Y then C; sums; files; bits/pixel):')
    lib = sorted(qt_pairs.items(), key=lambda kv: sum(kv[0][0]))
    for i, (pair, fl) in enumerate(lib):
        bpps = []
        for f, r, w, h, p in rows:
            if p == pair:
                bpps.append((os.path.basename(f), r['bytes'] * 8 / (w * h), r['bytes']))
        sy = sum(pair[0])
        sc = sum(pair[1])
        say(' set %2d  Ysum %4d Csum %4d  n=%2d  bpp %.2f-%.2f (mean %.2f)' % (
            i, sy, sc, len(bpps), min(b[1] for b in bpps), max(b[1] for b in bpps),
            sum(b[1] for b in bpps) / len(bpps)))
        say('   Y zigzag: %s' % ','.join(str(v) for v in pair[0]))
        say('   C zigzag: %s' % ','.join(str(v) for v in pair[1]))
    allb = sorted(r['bytes'] * 8 / (w * h) for f, r, w, h, p in rows)
    say('bits/pixel over all 77 files: %.2f-%.2f, mean %.2f, median %.2f' % (
        allb[0], allb[-1], sum(allb) / len(allb), allb[len(allb) // 2]))
    say('')
    say('File table choice vs chosen table (for the budget rule, see core notes):')
    for i, (pair, fl) in enumerate(lib):
        for f, r, w, h, p in rows:
            if p == pair:
                say('  set %2d  %-24s ISO %4s  %dx%d  %.2f MB  %.2f bpp' % (
                    i, os.path.basename(f), r['exif'].get(0x8827, '?'), w, h,
                    r['bytes'] / 1e6, r['bytes'] * 8 / (w * h)))
    say('')


# --------------------------------------------------------------- helpers
def sep_runs(v, th, minlen=4):
    out = []
    s = None
    for i, x in enumerate(v):
        if x < th and s is None:
            s = i
        if x >= th and s is not None:
            if i - s >= minlen:
                out.append((s, i - 1))
            s = None
    if s is not None and len(v) - s >= minlen:
        out.append((s, len(v) - 1))
    return out


def chart_patches(path, box, th):
    a = load(path)
    g = a.mean(2)
    x0, y0, x1, y1 = box
    reg = g[y0:y1, x0:x1]
    rr = [(s + y0, e + y0) for s, e in sep_runs(reg.mean(1), th)]
    cc = [(s + x0, e + x0) for s, e in sep_runs(reg.mean(0), th)]
    if len(cc) == 6:
        cc = cc[:1] + cc[1:5]
    rows = [(rr[i][1] + rr[i + 1][0]) / 2 for i in range(len(rr) - 1)]
    cols = [(cc[i][1] + cc[i + 1][0]) / 2 for i in range(len(cc) - 1)]
    out = {}
    hw = int((cols[1] - cols[0]) * 0.28)
    hh = int((rows[1] - rows[0]) * 0.28)
    for ci, cx in enumerate(cols):
        for ri, cy in enumerate(rows):
            m = a[int(cy) - hh:int(cy) + hh, int(cx) - hw:int(cx) + hw].reshape(-1, 3).mean(0)
            out[NAMES[ci][ri]] = m
    return a, out


def tone_section():
    say('=' * 78)
    say('2. TONE CURVE: KODAK GRAY SCALE, 20 STEPS')
    say('=' * 78)
    specs = [('W80', 'W80hMULTI3072.JPG', (2720, 2772), 455.0, 69.25),
             ('H3', 'H3hMULTI3264.JPG', (2936, 2990), 468.0, 74.8)]
    norm = {}
    for cam, name, xr, y0, step in specs:
        a = load(os.path.join(CHARTS, name))
        say('%s (%s): steps at y0 %.0f, step %.2f px, x %d-%d' % (cam, name, y0, step, xr[0], xr[1]))
        pts = []
        for k in range(20):
            yc = int(y0 + step * (k + 0.5))
            hh = int(step * 0.25)
            box = a[yc - hh:yc + hh, xr[0]:xr[1]].reshape(-1, 3)
            m = box.mean(0)
            pts.append((KODAK_R[k], luma(m), m))
        white = pts[0][1]
        gain = 255.0 / white
        say('  step  reflectance  R     G     B     Y     Y (white->255)')
        for k, (r, y, m) in enumerate(pts):
            say('  %4d  %.5f  %5.1f %5.1f %5.1f %5.1f  %5.1f' % (
                k, r, m[0], m[1], m[2], y, y * gain))
        norm[cam] = [p[1] * gain for p in pts]
        say('  white step code %.1f -> gain %.4f; step 19 code %.1f' % (white, gain, pts[-1][1]))
        # shadow slope: linear output / reflectance over steps 15..19
        sl = []
        for k in range(15, 20):
            L = (pts[k][1] * gain / 255)
            L = L / 12.92 if L <= 0.04045 else ((L + 0.055) / 1.055) ** 2.4
            sl.append(L / pts[k][0])
        say('  shadow slope (linear out / reflectance, steps 15-19): %s mean %.2f' % (
            ' '.join('%.2f' % v for v in sl), sum(sl) / len(sl)))
        say('')
    mean_tab = [(norm['W80'][k] + norm['H3'][k]) / 2 for k in range(20)]
    say('mean white-anchored table (W80 + H3) / 2:')
    say('  ' + ', '.join('%.1f' % v for v in mean_tab))
    say('')
    return mean_tab


def colour_section():
    say('=' * 78)
    say('3. COLOUR PATCHES AND WHITE BALANCE: COLORCHECKER ON THE MULTI TARGET')
    say('=' * 78)
    allp = {}
    for cam, name, box, th in [('W80', 'W80hMULTI3072.JPG', (630, 250, 1430, 1500), 75),
                               ('H3', 'H3hMULTI3264.JPG', (630, 250, 1480, 1520), 75)]:
        a, p = chart_patches(os.path.join(CHARTS, name), box, th)
        allp[cam] = p
        say('%s patches (RGB) and Lab difference against the published sRGB reference:' % cam)
        say('  patch           R     G     B     dL    dC%%   dh(deg)')
        for k in REF:
            L, C, h = lch(p[k])
            rL, rC, rh = lch(REF[k])
            dc = (C / rC - 1) * 100 if rC > 2 else 0
            dh = dhue(h, rh) if rC > 2 else 0
            say('  %-13s %5.1f %5.1f %5.1f  %+5.1f %+6.1f  %+6.1f' % (
                k, p[k][0], p[k][1], p[k][2], L - rL, dc, dh))
        say('')
    say('Mean colour difference W80 + H3 (chroma %, hue deg):')
    for k in REF:
        L1, C1, h1 = lch(allp['W80'][k])
        L2, C2, h2 = lch(allp['H3'][k])
        rL, rC, rh = lch(REF[k])
        if rC > 2:
            say('  %-13s  ref hue %5.1f  dC %+6.1f%%  dh %+5.1f  (W80 %+5.1f/%+5.1f, H3 %+5.1f/%+5.1f)' % (
                k, rh, ((C1 / rC - 1) + (C2 / rC - 1)) * 50,
                (dhue(h1, rh) + dhue(h2, rh)) / 2,
                (C1 / rC - 1) * 100, dhue(h1, rh), (C2 / rC - 1) * 100, dhue(h2, rh)))
    say('')
    say('White balance: near-neutral patches R/G, B/G:')
    for k in ['white', 'neutral 8', 'neutral 6.5', 'neutral 5', 'neutral 3.5', 'black']:
        s = []
        for cam in ('W80', 'H3'):
            R, G, B = allp[cam][k]
            s.append('%s %.3f %.3f (Y %.1f)' % (cam, R / G, B / G, luma(np.array([R, G, B]))))
        say('  %-10s %s' % (k, ' | '.join(s)))
    say('')


def mode_section():
    say('=' * 78)
    say('4. COLOUR MODES ON THE MINI COLORCHECKER (SLI still life, bottom centre)')
    say('=' * 78)
    cols = [1424, 1478, 1532.5, 1587, 1641.5, 1696]
    rows = [1900, 1956, 2011, 2065]
    for cam, sc in [('W80', 1.0), ('H3', 3264 / 3072)]:
        def mini(tag):
            a = load(os.path.join(CHARTS, '%shSLCOL_%s.JPG' % (cam, tag)))
            out = {}
            for ri, cy in enumerate(rows):
                for ci, cx in enumerate(cols):
                    c, r = int(cx * sc), int(cy * sc)
                    hw = int(13 * sc)
                    out[MINI[ri][ci]] = a[r - hw:r + hw, c - hw:c + hw].reshape(-1, 3).mean(0)
            return out
        nat, viv, bw, sep = mini('NATURAL'), mini('VIVID'), mini('BNW'), mini('SEPIA')
        colsN = [k for k in REF if k not in ('white', 'neutral 8', 'neutral 6.5', 'neutral 5', 'neutral 3.5', 'black')]
        rat = []
        for k in colsN:
            L1, C1, h1 = lch(nat[k])
            L2, C2, h2 = lch(viv[k])
            if C1 > 5:
                rat.append(C2 / C1)
        say('%s: Vivid/Natural chroma ratio mean %.2f sd %.2f' % (cam, np.mean(rat), np.std(rat)))
        say('  neutral L* Natural -> Vivid: ' + ', '.join(
            '%s %.1f->%.1f' % (k, lch(nat[k])[0], lch(viv[k])[0])
            for k in ['white', 'neutral 8', 'neutral 6.5', 'neutral 5', 'neutral 3.5', 'black']))
        gap = max(abs(bw[k][0] - bw[k][1]) + abs(bw[k][1] - bw[k][2]) for k in REF)
        err = np.mean([abs(bw[k][0] - luma(nat[k])) for k in REF])
        say('  B&W: max channel gap %.2f; mean |B&W - Rec.601 luma(Natural)| %.2f' % (gap, err))
        offs = [sep[k] - luma(nat[k]) for k in REF]
        offs = np.array(offs)
        say('  Sepia minus Natural luma: R %+.1f G %+.1f B %+.1f (sd %.1f %.1f %.1f)' % (
            offs[:, 0].mean(), offs[:, 1].mean(), offs[:, 2].mean(),
            offs[:, 0].std(), offs[:, 1].std(), offs[:, 2].std()))
        say('')


def noise_section():
    say('=' * 78)
    say('5. NOISE: SLI STILL LIFE, FLAT 64x64 BLOCKS, HIGH-PASS SIGMA (output codes)')
    say('=' * 78)
    blocks = {'W80': {'bright': (2240, 64), 'mid': (2976, 1984), 'dark': (2592, 1824)},
              'H3': {'bright': (3136, 736), 'mid': (128, 2080), 'dark': (2784, 1888)}}
    res = {}
    for cam, bs in blocks.items():
        say('%s: [mean Y, sigma Y, sigma C]' % cam)
        for iso in (100, 200, 400, 800, 1600, 3200):
            a = load(os.path.join(CHARTS, '%shSLI%04d.JPG' % (cam, iso)))
            line = '  ISO %4d' % iso
            res[(cam, iso)] = {}
            for k, (x, y) in bs.items():
                b = a[y:y + 64, x:x + 64]
                R, G, B = b[..., 0], b[..., 1], b[..., 2]
                yv = 0.299 * R + 0.587 * G + 0.114 * B
                def hp(c):
                    dx = np.diff(c, axis=1); dy = np.diff(c, axis=0)
                    return np.sqrt((dx.var() + dy.var()) / 2)
                sy = hp(yv)
                sc = 0.5 * (hp(R - G) + hp(B - G))
                res[(cam, iso)][k] = (float(yv.mean()), float(sy), float(sc))
                line += '  %s Y%5.1f s%.2f c%.2f' % (k, yv.mean(), sy, sc)
            say(line)
        say('')
    say('Mean W80+H3 sigma Y and sigma C by tone and ISO:')
    say('  ISO   bright Y  C     mid Y  C     dark Y  C')
    for iso in (100, 200, 400, 800, 1600, 3200):
        vals = {}
        for k in ('bright', 'mid', 'dark'):
            y = (res[('W80', iso)][k][1] + res[('H3', iso)][k][1]) / 2
            c = (res[('W80', iso)][k][2] + res[('H3', iso)][k][2]) / 2
            vals[k] = (y, c)
        say('  %4d  %6.2f %.2f  %6.2f %.2f  %6.2f %.2f' % (
            iso, vals['bright'][0], vals['bright'][1], vals['mid'][0], vals['mid'][1],
            vals['dark'][0], vals['dark'][1]))
    say('')


def detail_section():
    say('=' * 78)
    say('6. SHARPENING: EDGE ON THE BLACK BAR (MULTI), HORIZONTAL PROFILE')
    say('=' * 78)
    for cam, name in [('W80', 'W80hMULTI3072.JPG'), ('H3', 'H3hMULTI3264.JPG')]:
        a = load(os.path.join(CHARTS, name))
        yv = luma(a)
        edges = []
        for y in range(650, 850):
            row = yv[y, 1200:2100]
            xs = np.where(row < 100)[0] + 1200
            if len(xs) < 50:
                continue
            e = xs.min()
            while e > 1200 and yv[y, e - 1] < 100:
                e -= 1
            edges.append((y, int(e)))
        W = 20
        acc = [yv[y, e - W:e + W] for y, e in edges]
        prof = np.mean(acc, axis=0)
        hi = float(np.median(prof[:8]))
        lo = float(np.median(prof[-10:]))
        p = (prof - lo) / (hi - lo)
        def cross(lv):
            for i in range(1, len(p)):
                if (p[i - 1] - lv) * (p[i] - lv) <= 0 and p[i] != p[i - 1]:
                    return i - 1 + (lv - p[i - 1]) / (p[i] - p[i - 1])
            return float('nan')
        rise = abs(cross(0.9) - cross(0.1))
        mid = int(cross(0.5))
        over_w = (prof[:mid + 1].max() - hi) / (hi - lo) * 100
        under_b = (lo - prof[mid + 1:mid + 12].min()) / (hi - lo) * 100
        say('%s: paper %.1f, bar %.1f, rise 10-90 %% %.2f px, white overshoot %+.1f%%, bar undershoot %+.1f%%' % (
            cam, hi, lo, rise, over_w, under_b))
        say('  profile: ' + ' '.join('%.0f' % v for v in prof))
        say('')
    say('Note: the SLI ISO series has no stable straight edge, so blur growth above ISO 100')
    say('is not measured directly; the ISO 100 edge rise above sets the base softness.')
    say('')


def vignette_section():
    say('=' * 78)
    say('7. VIGNETTE: WHITE PAPER LUMINANCE AGAINST NORMALISED RADIUS (MULTI)')
    say('=' * 78)
    for cam, name in [('W80', 'W80hMULTI3072.JPG'), ('H3', 'H3hMULTI3264.JPG')]:
        a = load(os.path.join(CHARTS, name))
        yv = luma(a)
        H, W = yv.shape
        yy, xx = np.mgrid[0:H, 0:W]
        nx = (xx - W / 2) / (W / 2); ny = (yy - H / 2) / (H / 2)
        rr = np.sqrt(nx * nx + ny * ny)
        mask = (yv > 195) & (abs(a[..., 0] - a[..., 2]) < 14) & (abs(a[..., 0] - a[..., 1]) < 12)
        bins = np.linspace(0, 1.4, 15)
        say('%s (white paper pixels >195 luma):' % cam)
        for i in range(len(bins) - 1):
            m = mask & (rr >= bins[i]) & (rr < bins[i + 1])
            if m.sum() > 500:
                say('  r %.2f-%.2f  n %7d  Y %.1f' % (bins[i], bins[i + 1], int(m.sum()), yv[m].mean()))
        say('')
    say('Light falloff on the chart paper is small and partly lighting, so only a mild corner')
    say('vignette is applied (see core notes).')
    say('')


def base_quality_section():
    say('=' * 78)
    say('8. BASE IMAGE QUALITY: JPEG ARTIFACT METRICS ON THE 77 ORIGINALS')
    say('=' * 78)
    say('Metrics on the decoded 8-bit YCbCr luma, full native frame:')
    say('  block ratio  = mean |luma step| across the 8-px block boundaries divided by')
    say('                 the mean |luma step| inside the blocks (1.00 = no blocking)')
    say('  block excess = boundary step minus interior step, in code values')
    say('  detail       = mean |Laplacian| of luma, code values (content dependent)')
    files = sorted(glob.glob(os.path.join(RAW, 'dp_*.jpg')))
    rows = []
    for f in files:
        im = Image.open(f)
        im.load()
        w, h = im.size
        a = np.asarray(im.convert('YCbCr'), dtype=np.float32)
        Y = a[..., 0]
        gx = np.abs(np.diff(Y, axis=1))
        gy = np.abs(np.diff(Y, axis=0))
        wx = np.zeros(Y.shape[1] - 1, bool)
        wx[7::8] = True
        wy = np.zeros(Y.shape[0] - 1, bool)
        wy[7::8] = True
        rx = gx[:, wx].mean() / gx[:, ~wx].mean()
        ry = gy[wy, :].mean() / gy[~wy, :].mean()
        ex = gx[:, wx].mean() - gx[:, ~wx].mean()
        ey = gy[wy, :].mean() - gy[~wy, :].mean()
        lap = 4 * Y[1:-1, 1:-1] - Y[:-2, 1:-1] - Y[2:, 1:-1] - Y[1:-1, :-2] - Y[1:-1, 2:]
        rows.append((f, (rx + ry) / 2, (ex + ey) / 2, float(np.mean(np.abs(lap)))))

    def stats(vals):
        v = sorted(vals)
        n = len(v)
        return (float(np.median(v)), v[int(0.1 * (n - 1))], v[int(0.9 * (n - 1))], v[0], v[-1])

    for cam in ('DSC-W80', 'DSC-H3'):
        sub = [r for r in rows if ('dp_w80_' in r[0]) == (cam == 'DSC-W80')]
        br = stats([r[1] for r in sub])
        be = stats([r[2] for r in sub])
        say('%s (%d files): block ratio median %.3f (p10 %.3f, p90 %.3f); block excess median %.2f codes (p10 %.2f, p90 %.2f)' % (
            cam, len(sub), br[0], br[1], br[2], be[0], be[1], be[2]))
    for name, idx in (('block ratio (1.00 = none)', 1), ('block excess (codes)', 2), ('luma detail (codes)', 3)):
        st = stats([r[idx] for r in rows])
        say('all 77: %-26s median %.3f  p10 %.3f  p90 %.3f  min %.3f  max %.3f' % (name, st[0], st[1], st[2], st[3], st[4]))
    say('')
    say('FACT: the originals show clear 8-px block structure: the boundary luma step is on')
    say('average 9.4 % larger than the step inside the blocks (median 1.094). The ratio is')
    say('higher in low-detail scenes (set 0 files 1.15-1.20) where the block edges stand out,')
    say('and lower in busy scenes. Observation (E49): 17 decoded originals re-encoded by the')
    say('prototype at its chosen measured tables give 0.98-1.18 (bpp 2.32-2.69), the same band.')
    say('Comparison measured with the same metric on other reference sets:')
    say('  F30 originals (15 pb files): median 1.015, p10 1.006, p90 1.026 (about 4 bpp, fine tables)')
    say('  LS2 originals (79 files):    median 1.053, p10 1.028, p90 1.093; Standard JPEG files 1.10-1.21')
    say('So the Cyber-shot files are visibly more blocky than F30 Fine and LS2 Fine files.')
    say('')


def main():
    if not os.path.isdir(RAW):
        sys.exit('missing ' + RAW)
    jpeg_section()
    tone_section()
    colour_section()
    mode_section()
    noise_section()
    detail_section()
    vignette_section()
    base_quality_section()
    with open(OUT, 'w') as f:
        f.write('# Cyber-shot measurements (generated by tools/cyber_measure.py)\n')
        f.write('# Sources: reference/cyber/raw (DPReview originals, EXIF + JPEG),\n')
        f.write('# reference/cyber/charts (Imaging Resource full-res, pixels only)\n\n')
        f.write('\n'.join(LINES) + '\n')
    print('\nwrote', OUT)


if __name__ == '__main__':
    main()
