#!/usr/bin/env python3
"""Rebuild the two tiling material textures (rubber-grain.jpg, leatherette.jpg).

Both 1024 x 1024 textures were built from four 512 px patches. Each patch had a
different brightness and a different grain, so the page showed the patch borders
as a checkerboard grid when it tiled them (220 px / 320 px), most of all on a
bright phone screen.

Fix:
1. Remove every shape larger than about 100 px (wrap-around low-pass), so the
   grain keeps its tone but has no brightness field.
2. Take one clean 512 px patch.
3. Cross-fade the opposite edges of that patch, so the patch tiles without a
   cut (the band is narrow and invisible in grain / pebble texture).
4. Lay the patch 2 x 2 into the 1024 x 1024 tile.

Usage: python3 tools/fix_material_textures.py <folder with the two JPEGs>
Default folder: prototype/assets/camera-body
"""
import os
import sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BODY = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'prototype', 'assets', 'camera-body')

JOBS = [
    # file, low-pass sigma in cycles per image, wrap band in px, JPEG quality
    ('leatherette.jpg', 10.0, 140, 84),
    ('rubber-grain.jpg', 10.0, 64, 84),
]


def flatten(arr, sigma):
    """Remove the wrap-around low-pass part (additive); keeps mean and grain."""
    h, w, _ = arr.shape
    fy = np.fft.fftfreq(h)[:, None] * h  # cycles per image
    fx = np.fft.fftfreq(w)[None, :] * w
    lp = np.exp(-(fx * fx + fy * fy) / (2.0 * sigma * sigma))
    out = np.empty_like(arr)
    for c in range(3):
        low = np.fft.ifft2(np.fft.fft2(arr[:, :, c]) * lp).real
        target = arr[:, :, c].mean()
        out[:, :, c] = arr[:, :, c] - low + target
    return np.clip(out, 0, 255)


def wrap_blend(q, band):
    """Make q periodic in x and y by cross-fading the opposite edges."""
    s = q.shape[0]
    b = min(band, s // 3)
    if b <= 0:
        return q
    t = (np.arange(b) + 0.5) / b
    t = t * t * (3 - 2 * t)  # smoothstep
    tx = t[None, :, None]
    ty = t[:, None, None]
    out = q.copy()
    # x: the tail band fades into the head band, so the wrap edge continues
    out[:, s - b:] = q[:, s - b:] * (1 - tx) + q[:, :b] * tx
    # y: the bottom band fades into the top band
    out[s - b:, :] = out[s - b:, :] * (1 - ty) + out[:b, :] * ty
    return out


def report(tag, arr):
    g = arr.mean(2)
    strips_r = [g[i * 32:(i + 1) * 32].mean() for i in range(32)]
    strips_c = [g[:, i * 32:(i + 1) * 32].mean() for i in range(32)]
    print(f'  {tag}: mean {g.mean():.1f} std {g.std():.1f} '
          f'row strips {min(strips_r):.1f}..{max(strips_r):.1f} '
          f'col strips {min(strips_c):.1f}..{max(strips_c):.1f}')


for fname, sigma, band, quality in JOBS:
    path = os.path.join(BODY, fname)
    src = Image.open(path).convert('RGB')
    arr = np.asarray(src).astype(np.float64)
    print(fname, arr.shape)
    report('before', arr)
    flat = flatten(arr, sigma)
    q = wrap_blend(flat[:512, :512], band)
    out = np.tile(q, (2, 2, 1))
    report('after ', out)
    Image.fromarray(out.astype(np.uint8)).save(path, quality=quality, optimize=True)
    print('  saved', os.path.getsize(path), 'bytes')
