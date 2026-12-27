#!/usr/bin/env python3
"""Audit of the block-based noise estimator used in tools/f30_stats.py.

The estimator: split the luma image into 32x32 blocks, group blocks by block
mean luma into 8 bins, and inside each bin take the 20 % blocks with the
lowest luma standard deviation (the "flattest" blocks). The median standard
deviation of those blocks is reported as "noise". Chroma noise is the same
scheme on the standard deviation of (R-G) and (B-G).

This script runs synthetic images with a KNOWN added noise and measures what
the estimator returns, and compares a second estimator based on the block
Laplacian (second differences), which is blind to linear gradients.

Run: python3 tools/audit_noise_estimator.py
"""

import io

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

rng = np.random.default_rng(7)


def block_stats(Y, block=32, flat_fraction=0.20, lo=64, hi=128):
    h, w = Y.shape
    bh, bw = h // block, w // block
    B = Y[:bh * block, :bw * block].reshape(bh, block, bw, block).transpose(0, 2, 1, 3)
    bm = B.mean(axis=(2, 3))
    bs = B.std(axis=(2, 3))
    # Laplacian inside each block (second difference, blind to a linear ramp)
    lap = (4 * B[:, :, 1:-1, 1:-1] - B[:, :, :-2, 1:-1] - B[:, :, 2:, 1:-1]
           - B[:, :, 1:-1, :-2] - B[:, :, 1:-1, 2:])
    ls = lap.std(axis=(2, 3)) / np.sqrt(20.0)
    sel = (bm >= lo) & (bm < hi)
    k = int(sel.sum())
    if k == 0:
        return float("nan"), float("nan"), 0
    nflat = max(1, int(k * flat_fraction))
    sy = np.sort(bs[sel])[:nflat]
    sl = np.sort(ls[sel])[:nflat]
    return float(np.median(sy)), float(np.median(sl)), k


def field(shape=(1024, 1024), mean=100.0):
    return np.full(shape, mean, dtype=np.float64)


def noise(img, sigma):
    return img + rng.normal(0, sigma, img.shape)


def texture(shape, amp, wl=4.0):
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]]
    return amp * np.sin(2 * np.pi * xx / wl) * np.sin(2 * np.pi * yy / wl)


def sharpen(img, amount=0.7, radius=1.0):
    return img + amount * (img - gaussian_filter(img, radius))


def main():
    TRUE = 2.0
    h, w = 1024, 1024
    print("Known added Gaussian noise sigma = %.1f" % TRUE)
    print("Both estimators use 32 px blocks, bin 64-128, flattest 20 %")
    print("%-56s %8s %8s %6s" % ("case", "std_est", "lap_est", "blocks"))

    cases = []
    cases.append(("flat field 100 + noise", noise(field(), TRUE)))
    xx = np.linspace(0, 255, w)[None, :].repeat(h, 0)
    cases.append(("gradient 0..255 + noise (not pure flat)", noise(xx * 0.39, TRUE)))
    for amp in (0.5, 1.0, 2.0, 4.0):
        cases.append(("flat + texture amp %.1f, no noise" % amp, field() + texture((h, w), amp)))
    cases.append(("flat + texture amp 1.0 + noise", noise(field() + texture((h, w), 1.0), TRUE)))
    cases.append(("flat + noise, then unsharp mask (0.7, r=1)", sharpen(noise(field(), TRUE))))
    for label, img in cases:
        sy, sl, k = block_stats(img)
        print("%-56s %8.2f %8.2f %6d" % (label, sy, sl, k))

    print("\nClipping near white (bin 224-256):")
    for mean, sig in ((252.0, 3.0), (240.0, 8.0)):
        img = np.clip(noise(field(mean=mean), sig), 0, 255)
        sy, sl, k = block_stats(img, lo=224, hi=256)
        print("  mean %.0f, true sigma %.1f, clipped at 255: std_est %.2f, lap_est %.2f" % (
            mean, sig, sy, sl))

    print("\nBlock size test (flat 100 + noise 2.0):")
    a = noise(field(), TRUE)
    for blk in (8, 16, 32, 64, 128):
        sy, sl, k = block_stats(a, block=blk)
        print("  block %3d px: std_est %.2f, lap_est %.2f, blocks %d" % (blk, sy, sl, k))

    print("\nSample count test (flat 100 + noise 2.0):")
    for size in (256, 512, 1024, 2048):
        sy, sl, k = block_stats(noise(field((size, size)), TRUE))
        print("  image %4d x %-4d: std_est %.2f, blocks %d" % (size, size, sy, k))

    print("\nSelection test: half flat+noise, half texture amp 2 (no noise):")
    mix = field()
    mix[:, :512] += rng.normal(0, TRUE, (1024, 512))
    mix[:, 512:] += texture((1024, 1024), 2.0)[:, 512:]
    sy, sl, k = block_stats(mix)
    print("  std_est %.2f, lap_est %.2f" % (sy, sl))

    print("\nSelection test: NO flat block (90 % noise + texture amp 1, 10 % texture amp 4):")
    mix2 = field() + texture((1024, 1024), 1.0) + rng.normal(0, TRUE, (1024, 1024))
    mix2[:100, :] += texture((100, 1024), 4.0)
    sy, sl, k = block_stats(mix2)
    print("  std_est %.2f (texture reported as noise; true noise 2.0)" % sy)

    print("\nChroma proxy: grey + small luma noise, std of R-G and B-G:")
    base = field(mean=128.0)
    rgb = np.clip(np.stack([base + rng.normal(0, 1.0, base.shape),
                            base + rng.normal(0, 1.0, base.shape),
                            base + rng.normal(0, 1.0, base.shape)], -1), 0, 255).astype(np.uint8)

    def chroma_sigma(arr):
        r = arr[..., 0].astype(np.float64)
        g = arr[..., 1].astype(np.float64)
        b = arr[..., 2].astype(np.float64)
        return float(np.sqrt(0.5 * ((r - g).var() + (b - g).var())))

    print("  before JPEG: %.2f" % chroma_sigma(rgb))
    for ss, name in ((1, "4:2:2"), (2, "4:2:0")):
        buf = io.BytesIO()
        Image.fromarray(rgb).save(buf, "JPEG", quality=90, subsampling=ss)
        buf.seek(0)
        arr = np.asarray(Image.open(buf).convert("RGB"))
        print("  after JPEG %s q90: %.2f" % (name, chroma_sigma(arr)))


if __name__ == "__main__":
    main()
