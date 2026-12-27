#!/usr/bin/env python3
"""Verify that reference/lumix/raw files are genuine Panasonic DMC-LS2 output.

Checks EXIF Make, Model, Software, ExifVersion and image size for every file.
Writes reference/lumix/CATALOG.md and experiments/ls2_exif_check.txt.

  python3 tools/check_ls2_exif.py          check + write catalog
  python3 tools/check_ls2_exif.py --quiet  summary only
"""
import glob
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'reference/lumix/raw')
OUT = os.path.join(ROOT, 'experiments/ls2_exif_check.txt')
CAT = os.path.join(ROOT, 'reference/lumix/CATALOG.md')


def inspect(path):
    im = Image.open(path)
    ex = im.getexif()
    ifd = ex.get_ifd(0x8769)
    return {
        'size': im.size,
        'make': ex.get(0x010F),
        'model': ex.get(0x0110),
        'software': ex.get(0x0131),
        'exifver': ifd.get(0x9000),
        'date': ifd.get(0x9003) or ex.get(0x0132),
        'iso': ifd.get(0x8827),
        'bytes': os.path.getsize(path),
        'focal': ifd.get(0x920A),
        'exptime': ifd.get(0x829A),
        'fnumber': ifd.get(0x829D),
    }


def main():
    quiet = '--quiet' in sys.argv
    files = sorted(glob.glob(os.path.join(RAW, '*.JPG')) + glob.glob(os.path.join(RAW, '*.jpg')))
    rows, bad = [], []
    for f in files:
        try:
            r = inspect(f)
        except Exception as e:
            bad.append((os.path.basename(f), 'unreadable: %s' % e))
            continue
        ok = (r['make'] == 'Panasonic' and r['model'] == 'DMC-LS2'
              and (r['software'] or '').startswith('Ver.1.0')
              and r['exifver'] == b'0220'
              and tuple(r['size']) in ((2560, 1920), (1920, 2560), (2048, 1536), (1536, 2048)))
        rows.append((os.path.basename(f), r, ok))
        if not ok:
            bad.append((os.path.basename(f), r))
    lines = []
    lines.append('LS2 reference EXIF check — %d files in reference/lumix/raw' % len(files))
    lines.append('Expected: Make Panasonic, Model DMC-LS2, Software Ver.1.0, ExifVersion 0220, 2560x1920 / 1920x2560 (one 3 MP file 2048x1536)')
    lines.append('%-24s %-10s %-8s %-22s %-6s %-5s %-8s %s' % ('file', 'size', 'ISO', 'date', 'MB', 'ok', 'software', 'make/model'))
    for name, r, ok in rows:
        sw = (r['software'] or '').strip()
        lines.append('%-24s %-10s %-8s %-22s %-6.2f %-5s %-8s %s %s' % (
            name, '%dx%d' % r['size'], str(r['iso']), str(r['date']), r['bytes'] / 1e6,
            'OK' if ok else 'BAD', sw, r['make'], r['model']))
    lines.append('')
    lines.append('TOTAL: %d files, %d OK, %d BAD' % (len(files), len(rows) - len([1 for x in rows if not x[2]]), len(bad)))
    for name, why in bad:
        lines.append('  BAD %s: %s' % (name, why))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'w').write('\n'.join(lines) + '\n')
    if not quiet:
        print('\n'.join(lines))

    # catalog
    cat = ['# Lumix DMC-LS2 reference dataset catalog', '',
           'All files are original, unedited camera JPEGs (EXIF Make Panasonic, Model DMC-LS2,',
           'Software `Ver.1.0`, ExifVersion 0220). Sources: Imaging Resource (IR) and',
           'Photography Blog (PB). Retrieval and licensing notes: research/lumix-ls2-reference-dataset.md.',
           '', 'Verified %d of %d files. Full check: experiments/ls2_exif_check.txt' % (
               len(rows) - len([1 for x in rows if not x[2]]), len(files)), '',
           '| File | Size | ISO | Date | MB |', '|---|---|---|---|---|']
    for name, r, ok in rows:
        cat.append('| %s | %dx%d | %s | %s | %.2f |' % (name, r['size'][0], r['size'][1], r['iso'], r['date'], r['bytes'] / 1e6))
    open(CAT, 'w').write('\n'.join(cat) + '\n')
    print('catalog written:', CAT, '— report:', OUT, '—', 'PASS' if not bad else 'FAIL')
    return 0 if not bad else 1


if __name__ == '__main__':
    sys.exit(main())
