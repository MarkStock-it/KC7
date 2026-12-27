#!/usr/bin/env python3
"""Build reference/CATALOG.md from the verified files in reference/raw/.

The raw images are not in git (see reference/.gitignore). This catalog keeps
the source URL, hash, size, EXIF summary and scene class in git instead.

Usage: python3 tools/make_catalog.py
"""

import hashlib
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
RAW_DIR = os.path.join(HERE, "..", "reference", "raw")
OUT = os.path.join(HERE, "..", "reference", "CATALOG.md")

PB_PAGE = ("https://www.photographyblog.com/pages/reviews/"
           "reviews_fujifilm_finepix_f30_4.php")
PB_IMG = ("https://img.photographyblog.com/reviews/"
          "fujifilm_finepix_f30/sample_images/fujifilm_finepix_f30_%s.jpg")
IR_BASE = "https://old.imaging-resource.com/PRODS/F30/FULLRES/"
FETCHED = "2026-12-25"

# PhotographyBLOG: file number -> (scene class, note)
PB_LABELS = {
    "01": ("daylight, architecture, high contrast", "museum columns, bright sky"),
    "03": ("daylight, architecture", "theatre front, stone facade"),
    "04": ("daylight, saturated colour", "flower wall, shade plus sun"),
    "08": ("daylight, saturated colour, high contrast", "red telephone box"),
    "11": ("daylight, street, people", "market street, mixed shade"),
    "05": ("daylight, street, people", "street, moving people"),
    "15": ("daylight, people, tele", "corridor, group of people, 24 mm"),
    "22": ("daylight, people, indoor edge", "market stall, people"),
    "24": ("indoor, saturated colour", "market shelf, goods in rows"),
    "16": ("indoor, shop", "shop front, shade"),
    "26": ("low light, stage", "dark concert scene, lit singer"),
    "28": ("low light, stage", "dark concert scene, red stage light"),
    "30": ("low light, crowd, flash (unverified)", "crowd, strong blue-cyan cast"),
    "32": ("low light, stage", "stage, spot lights"),
    "36": ("low light, stage, wide", "stage wide view with crowd"),
}

# Imaging Resource: local file name suffix -> (remote file name, scene, note)
IR_FILES = {
    "MULTI2848F": ("F30hMULTI2848F.jpg",
                   "studio target: colour chart + gray ramps, Fine quality",
                   "full Macbeth chart, gray steps, resolution wedge, ISO 100"),
    "MULTI2848N": ("F30hMULTI2848N.jpg",
                   "studio target: colour chart + gray ramps, Normal quality",
                   "same scene as MULTI2848F, Normal quality"),
    "SLI0100": ("F30hSLI0100.jpg", "studio still life, ISO series, ISO 100",
                "same still life scene at ISO 100"),
    "SLI0200": ("F30hSLI0200.jpg", "studio still life, ISO series, ISO 200", ""),
    "SLI0400": ("F30hSLI0400.jpg", "studio still life, ISO series, ISO 400", ""),
    "SLI0800": ("F30hSLI0800.jpg", "studio still life, ISO series, ISO 800", ""),
    "SLI1600": ("F30hSLI1600.jpg", "studio still life, ISO series, ISO 1600", ""),
    "SLI3200": ("F30hSLI3200.jpg", "studio still life, ISO series, ISO 3200", ""),
    "FAR2848": ("F30FAR2848.jpg", "studio far-field poster, daylight",
                "foliage and house poster, ISO 100"),
    "HOUSE": ("F30hHOUSE.jpg", "studio house poster, daylight",
              "high-contrast house scene, ISO 100"),
}


def num(v):
    try:
        return float(v)
    except Exception:
        return None


def row_for(path):
    with open(path, "rb") as f:
        data = f.read()
    with Image.open(path) as im:
        w, h = im.size
        ex = im.getexif()
        ifd = ex.get_ifd(34665) if hasattr(ex, "get_ifd") else {}
        return {
            "name": os.path.basename(path), "w": w, "h": h,
            "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "datetime": str(ex.get(306) or "").strip(),
            "iso": ifd.get(34855), "exp": num(ifd.get(33434)),
            "fn": num(ifd.get(33437)), "fl": num(ifd.get(37386)),
        }


def describe(name):
    """Return (source, source_url, scene, note) for one raw file."""
    if name.startswith("f30_pb_"):
        n = name.replace("f30_pb_", "").replace(".jpg", "")
        scene, note = PB_LABELS.get(n, ("?", ""))
        return "PhotographyBLOG", PB_IMG % n, scene, note
    if name.startswith("f30_ir_"):
        n = name.replace("f30_ir_", "").replace(".jpg", "")
        remote, scene, note = IR_FILES.get(n, (None, "?", ""))
        if remote is None:
            return "Imaging Resource", "?", scene, note
        return "Imaging Resource", IR_BASE + remote, scene, note
    return "?", "?", "?", ""


def main():
    files = sorted(f for f in os.listdir(RAW_DIR) if f.endswith(".jpg"))
    rows = [row_for(os.path.join(RAW_DIR, f)) for f in files]
    L = []
    L.append("# F30 reference image catalog\n")
    L.append("Fetched: %s. Raw files are in `reference/raw/` and are not in git."
             % FETCHED)
    L.append("Each file passed `tools/check_f30_exif.py` (FUJIFILM, FinePix F30,")
    L.append("native size, exposure fields present, baseline JPEG).")
    L.append("")
    L.append("## Sources\n")
    L.append("1. PhotographyBLOG, Fujifilm Finepix F30 sample page (review 2006-08-07).")
    L.append("   Says the files are 6M Fine mode and not altered:")
    L.append("   " + PB_PAGE)
    L.append("   Image URL pattern: " + PB_IMG % "<NN>")
    L.append("2. Imaging Resource, F30 test gallery. Download page says:")
    L.append("   \"Images are (c) The Imaging Resource; you may download them for")
    L.append("   personal evaluation. Please don't republish them without permission.\"")
    L.append("   Download pages: " + IR_BASE + "<name>.HTM")
    L.append("   Image files: " + IR_BASE + "<name>.jpg")
    L.append("")
    L.append("All images stay under the publisher's copyright. Do not publish them.\n")
    L.append("| file | source | scene class | note | WxH | bytes | ISO | exposure |"
             " f | focal | date | sha256 (first 12) |")
    L.append("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    for r in rows:
        src, url, cls, note = describe(r["name"])
        exp = ("%.4g s" % r["exp"]) if r["exp"] else "?"
        L.append("| %s | %s | %s | %s | %dx%d | %d | %s | %s | %s | %s mm | %s | %s |" % (
            r["name"], src, cls, note, r["w"], r["h"], r["bytes"], r["iso"], exp,
            r["fn"], r["fl"], r["datetime"], r["sha256"][:12]))
    L.append("")
    L.append("Full source URL per file: see the `describe()` table in "
             "`tools/make_catalog.py`.")
    L.append("")
    with open(OUT, "w") as f:
        f.write("\n".join(L))
    print("wrote %s with %d files" % (os.path.relpath(OUT), len(rows)))


if __name__ == "__main__":
    sys.exit(main())
