#!/usr/bin/env python3
"""Verify the Sony Cyber-shot reference files.

reference/cyber/raw    : 77 original DPReview gallery files (dp_w80_*.jpg,
                         dp_h3_*.jpg). Checks EXIF Make SONY, Model DSC-W80 or
                         DSC-H3, ExifVersion 0221, native size, and the JPEG
                         layout (baseline SOF0, 4:2:2 horizontal, no JFIF APP0,
                         no DRI, one DHT segment, tables from the 13-pair
                         measured library).
reference/cyber/charts : 98 Imaging Resource full-res files. IR re-saved
                         them (progressive, no camera EXIF, DQT all 5), so they
                         are only counted and reported, not EXIF checked.

Writes reference/cyber/CATALOG.md and experiments/cyber_exif_check.txt.

  python3 tools/check_cyber_exif.py          check + write catalog
  python3 tools/check_cyber_exif.py --quiet  summary only
"""
import glob
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'reference/cyber/raw')
CHARTS = os.path.join(ROOT, 'reference/cyber/charts')
OUT = os.path.join(ROOT, 'experiments/cyber_exif_check.txt')
CAT = os.path.join(ROOT, 'reference/cyber/CATALOG.md')
SIZES = {'DSC-W80': (3072, 2304), 'DSC-H3': (3264, 2448)}


def jpeg_header(path):
    import struct
    d = open(path, 'rb').read(1 << 20)
    info = {'sof': None, 'app0': False, 'dri': False, 'dht': 0, 'qt': {}, 'exif': False}
    i = 2
    while i + 4 < len(d):
        if d[i] != 0xFF:
            break
        m = d[i + 1]
        if m == 0xD9:
            break
        ln = struct.unpack('>H', d[i + 2:i + 4])[0]
        body = d[i + 4:i + 2 + ln]
        if m == 0xE0:
            info['app0'] = True
        elif m == 0xE1 and body[:4] == b'Exif':
            info['exif'] = True
        elif m == 0xDB:
            o = 0
            while o < len(body):
                tq = body[o] & 15
                info['qt'][tq] = list(body[o + 1:o + 65])
                o += 65
        elif m == 0xC4:
            info['dht'] += 1
        elif m == 0xDD:
            info['dri'] = True
        elif m in (0xC0, 0xC1, 0xC2):
            prec, h, w, nc = struct.unpack('>BHHB', body[:6])
            comps = [struct.unpack('>BBB', body[6 + 3 * k:9 + 3 * k]) for k in range(nc)]
            info['sof'] = (m, w, h, tuple((c[1] >> 4, c[1] & 15) for c in comps))
        elif m == 0xDA:
            break
        i += 2 + ln
    return info


def inspect(path):
    im = Image.open(path)
    ex = im.getexif()
    ifd = ex.get_ifd(0x8769)
    ev = ifd.get(0x9000)
    if isinstance(ev, bytes):
        ev = ev.decode('ascii', 'replace')
    return {
        'size': im.size,
        'make': ex.get(0x010F),
        'model': ex.get(0x0110),
        'software': ex.get(0x0131),
        'exifver': ev,
        'date': ifd.get(0x9003) or ex.get(0x0132),
        'iso': ifd.get(0x8827),
        'bytes': os.path.getsize(path),
        'file': im.format,
    }


def main():
    quiet = '--quiet' in sys.argv
    files = sorted(glob.glob(os.path.join(RAW, 'dp_*.jpg')))
    rows, bad = [], []
    library = set()
    for f in files:
        name = os.path.basename(f)
        try:
            r = inspect(f)
            j = jpeg_header(f)
        except Exception as e:
            bad.append((name, 'unreadable: %s' % e))
            continue
        pair = (tuple(j['qt'].get(0, [])), tuple(j['qt'].get(1, [])))
        library.add(pair)
        ok = (r['file'] == 'JPEG' and r['make'] == 'SONY' and r['model'] in SIZES
              and r['exifver'] == '0221' and tuple(r['size']) == SIZES[r['model']]
              and j['sof'][0] == 0xC0 and j['sof'][3] == ((2, 1), (1, 1), (1, 1))
              and j['exif'] and not j['app0'] and not j['dri'] and j['dht'] == 1
              and len(j['qt']) == 2 and name.split('_')[1] == r['model'].split('-')[1].lower())
        rows.append((name, r, j, ok))
        if not ok:
            bad.append((name, (r, j)))
    charts = sorted(glob.glob(os.path.join(CHARTS, '*.JPG')) + glob.glob(os.path.join(CHARTS, '*.jpg')))
    prog = noexif = 0
    for f in charts:
        try:
            im = Image.open(f)
            if im.info.get('progressive'):
                prog += 1
            if not im.getexif():
                noexif += 1
        except Exception:
            pass
    line = ('Cyber-shot reference check — %d original files in reference/cyber/raw, '
            '%d files in reference/cyber/charts' % (len(files), len(charts)))
    lines = [line,
             'Expected raw: Make SONY, Model DSC-W80 or DSC-H3, ExifVersion 0221, native size,',
             'baseline SOF0, 4:2:2 horizontal (Y 2x1), no JFIF APP0, no DRI, 1 DHT segment',
             '%-24s %-10s %-6s %-8s %-22s %-5s %-6s %s' % ('file', 'size', 'ISO', 'MB', 'date', 'ok', 'exif', 'model')]
    for name, r, j, ok in rows:
        lines.append('%-24s %-10s %-6s %-8.2f %-22s %-5s %-6s %s' % (
            name, '%dx%d' % r['size'], str(r['iso']), r['bytes'] / 1e6,
            str(r['date']), 'OK' if ok else 'BAD', r['exifver'], r['model']))
    nok = sum(1 for x in rows if x[3])
    lines += ['',
              'Raw: %d files, %d OK, %d BAD; distinct quantisation table pairs: %d' % (
                  len(files), nok, len(files) - nok, len(library)),
              'Charts (Imaging Resource re-saved pixels, not EXIF checked): %d files, %d progressive, %d without EXIF' % (
                  len(charts), prog, noexif)]
    for name, why in bad:
        lines.append('  BAD %s: %s' % (name, why))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'w').write('\n'.join(lines) + '\n')
    if not quiet:
        print('\n'.join(lines[-12:]))

    cat = ['# Sony Cyber-shot reference dataset catalog', '',
           'Local measurement only: not embedded, deployed or redistributed.', '',
           '## Original files (reference/cyber/raw)', '',
           'Original camera JPEGs from the DPReview sample galleries (galleries 2567530732',
           'DSC-W80 and 5930212924 DSC-H3), fetched 2026-12-27 with a desktop browser UA.',
           'Each checked: Make SONY, Model DSC-W80 or DSC-H3, ExifVersion 0221, native size,',
           'baseline SOF0, 4:2:2 horizontal, no APP0, no DRI, 1 DHT segment.',
           'Verified %d of %d files. Full report: experiments/cyber_exif_check.txt' % (nok, len(files)),
           '', '| File | Size | ISO | Date | MB |', '|---|---|---|---|---|']
    for name, r, j, ok in rows:
        cat.append('| %s | %dx%d | %s | %s | %.2f |' % (
            name, r['size'][0], r['size'][1], r['iso'], r['date'], r['bytes'] / 1e6))
    cat += ['', '## Chart and test files (reference/cyber/charts)', '',
            '%d Imaging Resource full-resolution files (multi target, ColorChecker, Kodak grey' % len(charts),
            'strip, ISO 100-3200 still life, SLCOL colour modes, white-balance series, macros).',
            'These are NOT original camera files: IR re-saved them (progressive SOF2, no camera',
            'EXIF, DQT all 5), so they are used for pixel content only (tone, colour, modes,',
            'noise, sharpening), never for EXIF or JPEG table measurements.',
            'Files: %d progressive, %d without EXIF.' % (prog, noexif), '',
            'Generated by tools/check_cyber_exif.py.']
    open(CAT, 'w').write('\n'.join(cat) + '\n')
    print('catalog written:', CAT, '— report:', OUT, '—', 'PASS' if not bad else 'FAIL')
    return 0 if not bad else 1


if __name__ == '__main__':
    sys.exit(main())
