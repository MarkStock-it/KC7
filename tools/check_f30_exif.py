#!/usr/bin/env python3
"""Check that a JPEG is a Fujifilm FinePix F30 camera file.

Rules from docs/research-report.md section B:
  - Exif Make is FUJIFILM
  - Exif Model is FinePix F30 (spaces stripped)
  - pixel size is one of the native F30 sizes (or its swapped form for
    portrait files that carry no orientation tag)
  - exposure fields are present: exposure time, f-number, ISO, focal length
  - file is baseline JPEG, Exif 2.2

Usage:
  python3 tools/check_f30_exif.py reference/raw/*.jpg
  python3 tools/check_f30_exif.py --json reference/raw/*.jpg

Exit code 0 if every file passes, 1 if any file is rejected.
Needs only Pillow and the standard library.
"""

import hashlib
import json
import os
import struct
import sys

from PIL import Image

MAKE_OK = "FUJIFILM"
MODEL_OK = "FINEPIXF30"
NATIVE_SIZES = {(2848, 2136), (3024, 2016), (2048, 1536), (1600, 1200), (640, 480)}

# EXIF tag numbers (Exif 2.2)
T_MAKE, T_MODEL, T_SOFTWARE, T_DATETIME, T_ORIENTATION = 271, 272, 305, 306, 274
T_EXIF_IFD = 34665
T_EXPOSURE, T_FNUMBER, T_ISO, T_EXIF_VERSION = 33434, 33437, 34855, 36864
T_FOCAL, T_COLORSPACE = 37386, 40961


def parse_jpeg_segments(data):
    """Return (segments, error). segments is a list of (marker, payload)."""
    segs = []
    if data[:2] != b"\xff\xd8":
        return segs, "not a JPEG (no SOI)"
    i = 2
    n = len(data)
    while i + 4 <= n:
        if data[i] != 0xFF:
            return segs, "bad marker at byte %d" % i
        marker = data[i + 1]
        if marker == 0xD9:  # EOI
            break
        if 0xD0 <= marker <= 0xD7 or marker == 0x01:
            i += 2
            continue
        length = struct.unpack(">H", data[i + 2:i + 4])[0]
        payload = data[i + 4:i + 2 + length]
        segs.append((marker, payload))
        if marker == 0xDA:  # SOS: entropy-coded data follows
            break
        i += 2 + length
    return segs, None


def sofinfo(segs):
    for m, p in segs:
        if m in (0xC0, 0xC1, 0xC2):
            prec = p[0]
            h, w = struct.unpack(">HH", p[1:5])
            nc = p[5]
            comps = []
            for c in range(nc):
                cid, hv, tq = p[6 + 3 * c: 9 + 3 * c]
                comps.append((cid, hv >> 4, hv & 15, tq))
            return {"sof_marker": "0x%02X" % m, "precision": prec,
                    "width": w, "height": h, "components": comps}
    return None


def dqt_tables(segs):
    tables = {}
    for m, p in segs:
        if m != 0xDB:
            continue
        j = 0
        while j < len(p):
            pq, tq = p[j] >> 4, p[j] & 15
            j += 1
            if pq == 0:
                vals = list(p[j:j + 64])
                j += 64
            else:
                vals = list(struct.unpack(">64H", p[j:j + 128]))
                j += 128
            tables[tq] = vals
    return tables


def read_exif(img):
    ex = img.getexif()
    out = {}
    exif_ifd = ex.get_ifd(T_EXIF_IFD) if hasattr(ex, "get_ifd") else {}
    for name, tag in (("make", T_MAKE), ("model", T_MODEL), ("software", T_SOFTWARE),
                      ("datetime", T_DATETIME), ("orientation", T_ORIENTATION)):
        out[name] = ex.get(tag)
    for name, tag in (("exposure_time", T_EXPOSURE), ("fnumber", T_FNUMBER),
                      ("iso", T_ISO), ("exif_version", T_EXIF_VERSION),
                      ("focal_length", T_FOCAL), ("colorspace", T_COLORSPACE)):
        out[name] = exif_ifd.get(tag)
    return out


def _clean(v):
    if isinstance(v, bytes):
        return v.decode("ascii", "replace").strip("\x00 ")
    if isinstance(v, str):
        return v.strip("\x00 ")
    return v


def check_one(path):
    res = {"path": path, "reasons": []}
    with open(path, "rb") as f:
        data = f.read()
    res["bytes"] = len(data)
    res["sha256"] = hashlib.sha256(data).hexdigest()

    segs, err = parse_jpeg_segments(data)
    if err:
        res["reasons"].append("jpeg: " + err)
        return res
    info = sofinfo(segs)
    if info is None:
        res["reasons"].append("no SOF segment")
        return res
    res["width"] = info["width"]
    res["height"] = info["height"]
    res["precision"] = info["precision"]
    res["components"] = len(info["components"])
    # baseline check
    if info["sof_marker"] != "0xC0":
        res["reasons"].append("not baseline (SOF %s)" % info["sof_marker"])
    # chroma subsampling from component sampling factors
    if info["components"] == 3:
        hv = [(c[1], c[2]) for c in info["components"]]
        res["subsampling"] = "%dx%d" % (hv[0][0], hv[0][1])
    res["dqt"] = sorted(dqt_tables(segs).keys())
    dq = dqt_tables(segs)
    res["dqt_hash"] = hashlib.sha256(
        b"".join(bytes(dq[k]) for k in sorted(dq))).hexdigest()[:16]

    with Image.open(path) as img:
        res["format"] = img.format
        ex = read_exif(img)
    ex = {k: _clean(v) for k, v in ex.items()}
    res["exif"] = {k: (str(v) if not isinstance(v, (int, float, type(None))) else v)
                   for k, v in ex.items()}

    make = str(ex.get("make") or "")
    model = str(ex.get("model") or "").replace(" ", "").upper()
    if make.upper() != MAKE_OK:
        res["reasons"].append("make is %r, expected FUJIFILM" % make)
    if model != MODEL_OK:
        res["reasons"].append("model is %r, expected FinePix F30" % ex.get("model"))
    w, h = res["width"], res["height"]
    if (w, h) in NATIVE_SIZES:
        pass
    elif (h, w) in NATIVE_SIZES:
        res["note"] = "portrait file stored as %dx%d" % (w, h)
    else:
        res["reasons"].append("size %dx%d is not a native F30 size" % (w, h))
    for key in ("exposure_time", "fnumber", "iso", "focal_length"):
        if ex.get(key) is None:
            res["reasons"].append("missing EXIF %s" % key)
    res["ok"] = not res["reasons"]
    return res


def fmt_row(r):
    if "sha256" not in r:
        return "REJECT %s: %s" % (r["path"], "; ".join(r["reasons"]))
    ex = r.get("exif", {})
    tag = "OK    " if r.get("ok") else "REJECT"
    line = "%s %s  %dx%d  %7d B  ISO %-4s  f/%-4s  %ss  %s  ff=%s" % (
        tag, os.path.basename(r["path"]), r.get("width", 0), r.get("height", 0),
        r["bytes"], ex.get("iso"), ex.get("fnumber"), ex.get("exposure_time"),
        ex.get("focal_length"), ex.get("software"))
    if r.get("reasons"):
        line += "  REASON: " + "; ".join(r["reasons"])
    if r.get("note"):
        line += "  NOTE: " + r["note"]
    return line


def main(argv):
    as_json = False
    paths = []
    for a in argv[1:]:
        if a == "--json":
            as_json = True
        else:
            paths.append(a)
    if not paths:
        print(__doc__)
        return 2
    results = [check_one(p) for p in paths]
    if as_json:
        print(json.dumps(results, indent=1, default=str))
    else:
        for r in results:
            print(fmt_row(r))
        bad = sum(1 for r in results if not r.get("ok"))
        print("\n%d files, %d ok, %d rejected" % (len(results), len(results) - bad, bad))
    return 0 if all(r.get("ok") for r in results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
