#!/usr/bin/env python3
"""Draw the F30 Camera app icons (camera logo) into prototype/icons/.

The logo is a small rangefinder-style camera: metal body, viewfinder hump,
big lens with an accent ring and a red shutter lamp. Drawn at 4x and shrunk
with LANCZOS so the edges stay clean.

  python3 tools/make_icons.py
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'prototype', 'icons')

BG = '#151514'
BODY = '#242422'
INK = '#f2eee5'
DARK = '#0d0d0c'
MID = '#8f887b'
ACCENT = '#e2543a'

S = 4  # supersampling factor


def draw_logo(size, safe=1.0):
    """Return an RGBA square icon. safe < 1 shrinks the glyph (maskable icons)."""
    n = size * S
    img = Image.new('RGBA', (n, n), BG)
    d = ImageDraw.Draw(img)

    def p(v):
        # scale a 0..1024 design unit into the canvas, centred with safe zoom
        c = n / 2.0
        return c + (v - 512) * (n / 1024.0) * safe

    def w(v):
        return v * (n / 1024.0) * safe

    # subtle top light on the body
    for y in range(n):
        t = y / n
        # keep the flat base colour; PIL has no gradients, a soft band is enough
        if t < 0.45:
            a = int(14 * (1 - t / 0.45))
            d.line([(0, y), (n, y)], fill=(255, 255, 255, a))

    def box(x0, y0, x1, y1, r, fill, outline=None, width=0):
        d.rounded_rectangle([p(x0), p(y0), p(x1), p(y1)], radius=w(r), fill=fill,
                            outline=outline, width=max(1, int(w(width))))

    # viewfinder hump
    d.polygon([(p(372), p(330)), (p(432), p(214)), (p(592), p(214)), (p(652), p(330))],
              fill=BODY)
    d.line([(p(372), p(330)), (p(432), p(214)), (p(592), p(214)), (p(652), p(330))],
           fill=INK, width=max(1, int(w(26))), joint='curve')
    # camera body
    box(120, 318, 904, 812, 96, BODY, INK, 26)
    # small viewfinder window and red shutter lamp
    box(190, 366, 300, 420, 18, DARK, INK, 14)
    d.ellipse([p(748), p(362), p(812), p(426)], fill=ACCENT)
    # lens rings
    cx, cy = 512, 572
    d.ellipse([p(cx - 170), p(cy - 170), p(cx + 170), p(cy + 170)], fill=DARK,
              outline=INK, width=max(1, int(w(26))))
    d.ellipse([p(cx - 116), p(cy - 116), p(cx + 116), p(cy + 116)],
              outline=MID, width=max(1, int(w(18))))
    d.ellipse([p(cx - 64), p(cy - 64), p(cx + 64), p(cy + 64)],
              outline=ACCENT, width=max(1, int(w(24))))
    # glass highlight
    d.ellipse([p(cx - 44), p(cy - 52), p(cx - 10), p(cy - 18)], fill=INK)
    return img.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    # "any" icons: full-bleed square, glyph fills most of it
    draw_logo(192).convert('RGB').save(os.path.join(OUT, 'icon-192.png'))
    draw_logo(512).convert('RGB').save(os.path.join(OUT, 'icon-512.png'))
    # apple touch icon: opaque square, iOS applies its own rounded mask
    draw_logo(180).convert('RGB').save(os.path.join(OUT, 'apple-touch-icon.png'))
    # maskable: keep the glyph inside the 80 % safe circle
    draw_logo(512, safe=0.78).convert('RGB').save(os.path.join(OUT, 'icon-maskable-512.png'))
    print('wrote icons to', OUT)


if __name__ == '__main__':
    main()
