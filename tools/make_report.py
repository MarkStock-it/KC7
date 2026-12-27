#!/usr/bin/env python3
"""Build the single-page visual report docs/visual-report.html.

The page shows the measured F30 evidence with interactive charts and real
crops from reference/raw (embedded as base64, so the file is self-contained):

  1. tone curve from the Kodak Gray Scale on the multi target
     (data from tools/tone_curve.py), plus the Q-60 gray row summary
  2. ColorChecker patches, measured against the published sRGB values
     (data from tools/chart_measure.py), for the multi chart and the mini
     chart in the still life
  3. same-scene ISO 100..3200 series: mini chart and bottle label crops,
     a wipe compare of ISO 100 against ISO 3200, and flat-patch noise /
     detail numbers (method from tools/iso_audit.py)

Usage: python3 tools/make_report.py [output.html]
"""

import base64
import io
import json
import math
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
sys.path.insert(0, HERE)

import chart_measure as CM  # noqa: E402
import iso_audit as IA  # noqa: E402
import tone_curve as TC  # noqa: E402

RAW = os.path.join(ROOT, "reference", "raw")
MULTI = os.path.join(RAW, "f30_ir_MULTI2848F.jpg")
SLI = os.path.join(RAW, "f30_ir_SLI0100.jpg")

CHART_BOX = (1270, 1740, 1600, 1975)
LABEL_BOX = (1030, 1525, 1255, 1755)


def b64_jpeg(im, quality=88):
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def tone_data():
    a = TC.load(MULTI)
    rows = TC.kodak_steps(a)
    ycode = np.array([r[2] for r in rows])
    r = np.array([10.0 ** (-0.10 * k) for k in range(20)])
    s1, _s2, s3, _s4 = TC.fit(ycode, r)
    L = TC.srgb_to_lin(ycode)
    g0 = float(L[0] / r[0])
    pred = TC.oetf255(g0 * r)
    g, f, p = [float(v) for v in s3["p"]]
    pow_pred = TC.oetf255(g * r ** p + f)
    # Q-60 gray row
    qrows = TC.q60_steps(a)
    yq = np.array([row[2] for row in qrows])
    Lq = TC.srgb_to_lin(yq)
    gq, fq = [float(v) for v in s1["p"]]
    d_est = -np.log10(np.clip((Lq - fq) / gq, 1e-4, None))
    dd = np.diff(d_est)

    def band(a0, a1):
        return float(np.polyfit(np.log(r[a0:a1 + 1]), np.log(L[a0:a1 + 1]), 1)[0])

    return {
        "D": [round(0.10 * k, 2) for k in range(20)],
        "label": TC.KODAK_LABELS,
        "Y": [round(float(v), 1) for v in ycode],
        "RGB": [[round(float(c), 1) for c in row[1]] for row in rows],
        "r": [round(float(v), 5) for v in r],
        "pred_srgb": [round(float(v), 1) for v in pred],
        "pred_pow": [round(float(v), 1) for v in pow_pred],
        "resid": [round(float(ycode[k] - pred[k]), 1) for k in range(20)],
        "g0": round(g0, 4),
        "fit": {"g": round(g, 4), "p": round(p, 4), "rms": round(s3["rms"], 2),
                "max": round(s3["mx"], 2)},
        "lin_rms": round(s1["rms"], 2),
        "slopes": {"hi": round(band(0, 6), 2), "mid": round(band(5, 12), 2),
                   "sh": round(band(12, 18), 2), "all": round(band(0, 14), 2)},
        "q60": {
            "n": [row[0] for row in qrows],
            "Y": [round(float(row[2]), 1) for row in qrows],
            "RGB": [[round(float(c), 1) for c in row[1]] for row in qrows],
            "d_est": [round(float(v), 3) for v in d_est],
            "dd": [round(float(v), 3) for v in dd],
        },
    }


def colour_data():
    out = {}
    for chart, path in (("multi", MULTI), ("sli", SLI)):
        m = CM.measure(path, chart)
        patches = []
        for name in CM.CC_ORDER:
            rgb = m[name]
            lab = CM.srgb_to_lab(rgb)
            ref = CM.CC_REF[name]
            labr = CM.srgb_to_lab(ref)
            C = math.hypot(lab[1], lab[2])
            Cr = math.hypot(labr[1], labr[2])
            h = math.degrees(math.atan2(lab[2], lab[1]))
            hr = math.degrees(math.atan2(labr[2], labr[1]))
            dh = (h - hr + 180.0) % 360.0 - 180.0
            patches.append({
                "name": name,
                "meas": [int(round(float(v))) for v in rgb],
                "ref": list(ref),
                "de": round(CM.de76(rgb, ref), 1),
                "dL": round(float(lab[0] - labr[0]), 1),
                "dC": round(float(C - Cr), 1),
                "dh": round(float(dh), 1),
            })
        out[chart] = {"patches": patches,
                      "mean_de": round(float(np.mean([p["de"] for p in patches])), 1)}
    return out


def iso_data():
    out = {"steps": []}
    for f in IA.FILES:
        p = os.path.join(RAW, f)
        with Image.open(p) as im:
            iso = int(im.getexif().get_ifd(34665).get(34855))
            rgb_im = im.convert("RGB")
            a = np.asarray(rgb_im, dtype=np.float32)
            chart_img = rgb_im.crop(CHART_BOX)
            label_img = rgb_im.crop(LABEL_BOX)
        Y = IA.luma(a)
        neut = {}
        for c, r, name in IA.NEUTRAL_COLS:
            pt = IA.patch(a, c, r)
            neut[name] = round(float(IA.luma(pt).std()), 2)
        wall = round(float(IA.luma(IA.roi(a, IA.ROIS["wall"])).std()), 2)
        lab_hf = round(float(IA.laplacian_energy(IA.luma(IA.roi(a, IA.ROIS["label"])))), 2)
        clo_hf = round(float(IA.laplacian_energy(IA.luma(IA.roi(a, IA.ROIS["cloth"])))), 2)
        out["steps"].append({
            "iso": iso,
            "file": f,
            "chart": b64_jpeg(chart_img),
            "label": b64_jpeg(label_img),
            "wall": wall,
            "sig": neut,
            "lab_hf": lab_hf,
            "clo_hf": clo_hf,
        })
    # wipe images: ISO 100 and ISO 3200 label crops at 2x
    with Image.open(os.path.join(RAW, "f30_ir_SLI0100.jpg")) as im:
        a100 = im.convert("RGB").crop(LABEL_BOX)
    with Image.open(os.path.join(RAW, "f30_ir_SLI3200.jpg")) as im:
        a3200 = im.convert("RGB").crop(LABEL_BOX)
    w, h = a100.size
    out["wipe"] = {
        "w": w * 2, "h": h * 2,
        "low": b64_jpeg(a100.resize((w * 2, h * 2), Image.LANCZOS)),
        "high": b64_jpeg(a3200.resize((w * 2, h * 2), Image.LANCZOS)),
    }
    return out


HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>FinePix F30 - visual evidence</title>
<style>
  :root{
    --paper:#f2eee6; --card:#fbf9f4; --ink:#1c1b19; --muted:#6d675d;
    --line:#d8d0c3; --accent:#a33a24; --accent-soft:#f0dcd2; --blue:#2f5876;
    --mono: ui-monospace,"SF Mono",Menlo,Consolas,monospace;
    --sans: ui-sans-serif,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;
  }
  *{box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--sans);
       line-height:1.5;-webkit-font-smoothing:antialiased}
  .wrap{max-width:1080px;margin:0 auto;padding:40px 24px 64px}
  header.hero{padding:22px 0 30px;border-bottom:1.5px solid var(--ink)}
  .kicker{font-family:var(--mono);font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin:0 0 10px}
  h1{font-size:clamp(30px,5vw,52px);line-height:1.02;letter-spacing:-.02em;font-weight:680;margin:0 0 14px;max-width:18ch}
  .lead{font-size:17px;color:var(--ink);max-width:68ch;margin:0 0 18px}
  .labels{display:flex;flex-wrap:wrap;gap:8px;font-family:var(--mono);font-size:11px;letter-spacing:.06em}
  .tag{display:inline-block;padding:3px 8px;border:1px solid var(--ink);border-radius:3px;background:var(--card);
       font-family:var(--mono);font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;vertical-align:2px}
  .tag.obs{background:#e7efe9;border-color:#5b7a6a}
  .tag.ass{background:#f4ecd7;border-color:#a98f4f}
  .tag.hyp{background:#e5e9f2;border-color:#6c7ea6}
  .tag.lim{background:#f0dcd2;border-color:#a33a24}
  section.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:30px 32px 34px;margin:26px 0;
               box-shadow:0 1px 0 rgba(28,27,25,.04)}
  .sec-head{display:flex;align-items:baseline;gap:14px;margin:0 0 6px}
  .num{font-family:var(--mono);font-size:13px;color:var(--accent);padding-top:4px}
  h2{font-size:clamp(22px,2.6vw,30px);line-height:1.12;letter-spacing:-.01em;margin:0;font-weight:640}
  .sub{color:var(--muted);font-size:14.5px;margin:6px 0 22px;max-width:76ch}
  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:0 0 24px}
  .stat{border:1px solid var(--line);background:#fff;border-radius:10px;padding:12px 14px}
  .stat .v{font-family:var(--mono);font-size:24px;font-weight:600;letter-spacing:-.02em;line-height:1.15}
  .stat .v small{font-size:13px;font-weight:500;color:var(--muted)}
  .stat .k{font-size:12px;color:var(--muted);margin-top:2px}
  .chartbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 8px}
  .seg{display:inline-flex;border:1px solid var(--ink);border-radius:8px;overflow:hidden;background:#fff}
  .seg button{appearance:none;border:0;background:transparent;font:inherit;font-size:13px;padding:7px 13px;cursor:pointer;color:var(--ink)}
  .seg button + button{border-left:1px solid var(--ink)}
  .seg button.on{background:var(--ink);color:var(--card)}
  .legend{display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;color:var(--muted);margin-left:auto}
  .legend i{display:inline-block;width:22px;height:0;border-top:2.5px solid;vertical-align:middle;margin-right:6px}
  .legend i.dash{border-top-style:dashed;border-color:#8b8377}
  .legend i.solid{border-color:var(--accent)}
  .legend i.dot{border:0;width:9px;height:9px;border-radius:50%;background:var(--ink);margin:0 6px 0 0}
  .plotwrap{position:relative;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 8px 6px}
  svg.plot{display:block;width:100%;height:auto}
  .swatches{margin-top:18px}
  .swatches .rowlabel{font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:10px 0 4px}
  .strip{display:grid;grid-template-columns:repeat(20,1fr);height:46px;border-radius:6px;overflow:hidden;border:1px solid var(--line)}
  .strip span{display:block}
  .stepnums{display:grid;grid-template-columns:repeat(20,1fr);font-family:var(--mono);font-size:10px;color:var(--muted);text-align:center;margin-top:3px}
  .notes{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:20px}
  .note{font-size:14px;background:#fff;border:1px solid var(--line);border-left:3px solid var(--line);border-radius:8px;padding:12px 14px}
  .note p{margin:0 0 6px}
  .note p:last-child{margin:0}
  .note.obs{border-left-color:#5b7a6a}
  .note.ass{border-left-color:#a98f4f}
  .note.lim{border-left-color:var(--accent)}
  .charttabs{display:flex;gap:6px;margin:0 0 14px;flex-wrap:wrap}
  .charttabs button{appearance:none;border:1px solid var(--line);background:#fff;border-radius:999px;font:inherit;font-size:12.5px;padding:5px 13px;cursor:pointer;color:var(--muted)}
  .charttabs button.on{border-color:var(--ink);color:var(--ink);font-weight:600}
  .ccgrid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px 12px}
  .cc{display:flex;flex-direction:column;gap:5px;min-width:0}
  .cc .pairs{display:flex;gap:4px}
  .cc .chip{flex:1 1 0;aspect-ratio:1/1;border-radius:5px;border:1px solid rgba(0,0,0,.14);min-width:0}
  .cc .nm{font-size:11.5px;line-height:1.2;color:var(--ink);text-transform:capitalize;overflow-wrap:anywhere}
  .cc .de{font-family:var(--mono);font-size:11px;color:var(--muted)}
  .cc.flag .nm{font-weight:650}
  .cc.flag .de{color:var(--accent)}
  .pairhead{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;font-family:var(--mono);font-size:10.5px;color:var(--muted);margin-bottom:8px;text-transform:uppercase;letter-spacing:.05em}
  .suchdr{font-family:var(--mono);font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin:22px 0 8px}
  .wipewrap{display:grid;grid-template-columns:minmax(280px,450px) 1fr;gap:24px;align-items:start}
  .wipe{position:relative;user-select:none;border-radius:10px;overflow:hidden;border:1px solid var(--line);background:#000;line-height:0;width:100%}
  .wipe img{display:block;width:100%;height:auto}
  .wipe .top{position:absolute;inset:0;width:100%;height:100%}
  .wipe .pill{position:absolute;top:10px;font-family:var(--mono);font-size:11px;background:rgba(20,20,20,.78);color:#fff;padding:3px 7px;border-radius:4px;letter-spacing:.04em}
  .wipe .pill.l{left:10px}.wipe .pill.r{right:10px}
  .wipe .divider{position:absolute;top:0;bottom:0;width:2px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.45);pointer-events:none}
  .wipe .knob{position:absolute;top:50%;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;background:#fff;border:1px solid rgba(0,0,0,.35);
               box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:12px;color:#222;pointer-events:none}
  .wipehint{display:flex;align-items:center;justify-content:space-between;font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:8px}
  input[type=range]{width:100%;accent-color:var(--accent);margin-top:12px}
  .wipeinfo{font-size:14px;color:var(--ink);max-width:46ch}
  .wipeinfo p{margin:0 0 10px}
  .iso-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
  .iso-cell{background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
  .iso-cell img{display:block;width:100%;height:auto}
  .iso-cell .cap{display:flex;justify-content:space-between;align-items:baseline;font-family:var(--mono);font-size:11.5px;padding:7px 10px;color:var(--muted)}
  .iso-cell .cap b{color:var(--ink);font-weight:600;letter-spacing:.02em}
  table.data{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:8px;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
  table.data th,table.data td{padding:8px 10px;text-align:right;border-bottom:1px solid #ebe5da}
  table.data th{font-family:var(--mono);font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:600;background:#f6f1e8;white-space:nowrap}
  table.data td:first-child,table.data th:first-child{text-align:left}
  table.data tr:last-child td{border-bottom:0}
  table.data td{font-family:var(--mono);font-variant-numeric:tabular-nums}
  table.data td.hi{color:var(--accent);font-weight:650}
  .scroll{overflow-x:auto;border-radius:10px}
  footer{margin-top:34px;padding-top:18px;border-top:1.5px solid var(--ink);font-size:13px;color:var(--muted)}
  footer code{font-family:var(--mono);font-size:12px;color:var(--ink)}
  .tip{font-family:var(--mono);font-size:11px;color:var(--muted)}
  .hidden{display:none}
  @media (max-width:820px){
    section.card{padding:22px 16px 24px}
    .notes,.wipewrap{grid-template-columns:1fr}
    .ccgrid,.pairhead{grid-template-columns:repeat(4,minmax(0,1fr))}
    .iso-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  }
  @media (max-width:520px){
    .ccgrid,.pairhead{grid-template-columns:repeat(3,minmax(0,1fr))}
    .iso-grid{grid-template-columns:1fr}
  }
</style>
</head>
<body>
<div class="wrap">

<header class="hero">
  <p class="kicker">Fujifilm FinePix F30 · 2006 · visual evidence</p>
  <h1>What the F30 files actually show</h1>
  <p class="lead">Measured from the original F30 JPEGs in <code>reference/raw</code> (Imaging Resource studio targets). Each result is marked as a fact, an observation, an assumption, a hypothesis, or an open limit. Hover any swatch or point for its numbers.</p>
  <div class="labels">
    <span class="tag">Fact</span><span class="tag obs">Observation</span><span class="tag ass">Assumption</span><span class="tag hyp">Hypothesis</span><span class="tag lim">Open limit</span>
  </div>
</header>

<section class="card" id="tone">
  <div class="sec-head"><span class="num">01</span><h2>Tone curve, from the gray scale</h2></div>
  <p class="sub">Kodak Gray Scale on the multi target, 20 steps on the right edge. Step density is 0.10 per step (A = 0.00, M = 0.70, B = 1.60), so reflectance falls from 1.0 at the white step to 0.013 at step 19. The chart plots measured code value against the density of the step.</p>
  <div class="stats">
    <div class="stat"><div class="v">1.34</div><div class="k">midtone slope in linear light (D 0.5–1.2). Plain linear is 1.00.</div></div>
    <div class="stat"><div class="v">1.17</div><div class="k">power fit on reflectance, p (with standard sRGB encoding after it)</div></div>
    <div class="stat"><div class="v">−15 <small>code</small></div><div class="k">darkest gap against plain sRGB, at D 1.1 (53 vs 68)</div></div>
    <div class="stat"><div class="v">18–19</div><div class="k">black floor code value at D 1.8–1.9, with a small blue lift</div></div>
  </div>
  <div class="chartbar">
    <div class="seg" id="toneSeg">
      <button data-mode="compare" class="on">Measured vs curves</button>
      <button data-mode="residual">Difference vs plain sRGB</button>
    </div>
    <div class="legend" id="toneLegend">
      <span><i class="dot"></i>measured step</span>
      <span><i class="dash"></i>plain sRGB, same white</span>
      <span><i class="solid"></i>power fit p = 1.17</span>
    </div>
  </div>
  <div class="plotwrap"><svg class="plot" id="toneSvg" viewBox="0 0 900 430" role="img" aria-label="Tone curve chart"></svg></div>

  <div class="swatches">
    <div class="rowlabel">Measured F30 steps (Kodak Gray Scale, A to 19)</div>
    <div class="strip" id="stripMeas"></div>
    <div class="stepnums" id="stripMeasNums"></div>
    <div class="rowlabel">Plain sRGB, same white level (what a linear camera would give)</div>
    <div class="strip" id="stripRef"></div>
  </div>

  <div class="notes">
    <div class="note obs"><p><span class="tag obs">Observation</span> The curve has an S shape: flatter at the top (slope 1.04, D 0–0.6), steep in the middle (1.34, D 0.5–1.2), flat again at the bottom (1.03, D 1.2–1.8).</p></div>
    <div class="note obs"><p><span class="tag obs">Observation</span> Against plain sRGB the camera is +3 to +5 code brighter up to D 0.4, then darker everywhere: −6 at D 0.7 (100 vs 106), −15 at D 1.1, −9 at D 1.8. A power fit with p = 1.17 gives RMS 4.1 code (a plain linear fit gives 9.0).</p></div>
    <div class="note obs"><p><span class="tag obs">Observation</span> The deepest steps tint blue: B/G rises from 0.99 at white to 1.14–1.21 at D 1.6–1.9. The blue channel stops near code 21–22 while R and G go to 18. The Normal-quality file gives the same curve within 1.5 code per step.</p></div>
    <div class="note ass"><p><span class="tag ass">Assumption</span> Kodak aim densities are used as the truth; the strip was not read with a densitometer. Light along the strip varies about ±3 % in code value (about ±0.05 density), smaller than the −0.2 to −0.3 density gap to plain sRGB.</p></div>
  </div>

  <div class="suchdr">Q-60 gray row (22 smaller steps under the color target)</div>
  <div class="notes" style="margin-top:0">
    <div class="note obs"><p><span class="tag obs">Observation</span> Runs from code 217 (step 1) to 15 (step 22). Steps are not equally spaced in density (0.04 at the bright end to 0.19 at steps 16–19). Inverting the Kodak curve gives a smooth density series −0.01 to 2.14, so the row agrees with the same tone curve. Its nominal values are not in our files, so it cannot give an absolute curve.</p></div>
    <div class="note ass"><p><span class="tag ass">Assumption</span> The dark Q-60 patches turn magenta (step 22: 19.0, 13.8, 20.9), unlike the blue lift on the Kodak strip. Treat this as print ink plus JPEG chroma subsampling on 25-pixel patches, not camera colour.</p></div>
  </div>
</section>

<section class="card" id="colour">
  <div class="sec-head"><span class="num">02</span><h2>Colour on the ColorChecker</h2></div>
  <p class="sub">Each patch shows the F30 value (left chip) next to the published ColorChecker sRGB value (right chip), with ΔE76 and, where it matters, the change in chroma (C) and hue angle (h). Two charts were measured: the big multi chart and the mini chart inside the still life. Print and light differ between them, so only the pattern shared by both is a camera signature.</p>
  <div class="charttabs" id="ccTabs">
    <button data-chart="multi" class="on">Multi chart (24 patches)</button>
    <button data-chart="sli">Mini chart in still life</button>
    <span class="tip" id="ccMean" style="align-self:center;margin-left:8px"></span>
  </div>
  <div class="pairhead"><span>F30 · std</span><span></span><span></span><span></span><span></span><span></span></div>
  <div class="ccgrid" id="ccGrid"></div>
  <div class="notes">
    <div class="note obs"><p><span class="tag obs">Observation</span> Reds are the largest error in both charts and point the same way: red chroma +14.4 (69.5 vs 55.1) and hue +6.5° (multi) / +4.5° (mini) toward orange. Moderate red chroma +10.7 / +9.0. Yellow is slightly less saturated (−8.1 / −7.6). Other patches stay within about ±4 chroma.</p></div>
    <div class="note obs"><p><span class="tag obs">Observation</span> Neutral and bright patches are neutral (R/G and B/G 0.98–1.02). Dark neutrals and the black patch tint slightly blue (B/G 1.13–1.17), the same direction as the gray scale.</p></div>
    <div class="note lim"><p><span class="tag lim">Open limit</span> Absolute ΔE differs between the two charts because print, exposure and light differ (mean L* −2.5 on multi, +5.9 on mini). Do not turn these numbers into filter settings. Cyan hue is not consistent across the charts.</p></div>
    <div class="note ass"><p><span class="tag ass">Assumption</span> The colour signature to copy first: stronger, orange-leaning reds and slightly weaker yellows. A 3×3 matrix on linear light cannot make a hue shift only for reds, so expect a small hue-dependent correction later.</p></div>
  </div>
</section>

<section class="card" id="iso">
  <div class="sec-head"><span class="num">03</span><h2>ISO 100 to 3200 on one scene</h2></div>
  <p class="sub">Six frames of the same still life: ISO 100, 200, 400, 800, 1600, 3200. Framing is the same, exposure halves with each stop (f/4.7; f/6.4 at 3200). Look at the crops yourself: drag the slider to compare ISO 100 and ISO 3200 on the bottle label.</p>

  <div class="wipewrap">
    <div>
      <div class="wipe" id="wipe">
        <img id="wipeLow" alt="ISO 100 label crop">
        <div class="top" id="wipeTop"><img id="wipeHigh" class="top" alt="ISO 3200 label crop"></div>
        <span class="pill l">ISO 100</span><span class="pill r">ISO 3200</span>
        <div class="divider" id="wipeDiv"></div>
        <div class="knob" id="wipeKnob">⇆</div>
      </div>
      <input type="range" id="wipeRange" min="0" max="100" value="50" aria-label="Compare ISO 100 and ISO 3200">
      <div class="wipehint"><span>ISO 100 on the left</span><span>ISO 3200 on the right · shown at 2×</span></div>
    </div>
    <div class="wipeinfo">
      <p><span class="tag obs">Observation</span> Up to ISO 800 the label text and painted figure look crisp. At ISO 1600 edges are a little soft. At ISO 3200 the figure is clearly smeared and the flat chart patches look soft and slightly noisy.</p>
      <p><span class="tag obs">Observation</span> Detail energy on the label falls from 18.9 (ISO 100) to 13.4 (ISO 3200), −29 %. The ratio of label detail to flat-wall noise falls from 14.4 to 9.9.</p>
      <p><span class="tag obs">Observation</span> Tone and colour barely move with ISO: neutral 5 stays 130–133 up to 1600; red stays 217–221, 62–66; blue stays 56–59, 76–79, 174–177. At 3200 the black patch reads 28 instead of 37.</p>
    </div>
  </div>

  <div class="suchdr">Mini ColorChecker in the scene, native pixels</div>
  <div class="iso-grid" id="isoChart"></div>

  <div class="suchdr">Bottle label with text, native pixels</div>
  <div class="iso-grid" id="isoLabel"></div>

  <div class="suchdr">Numbers behind the crops</div>
  <div class="scroll">
  <table class="data" id="isoTable">
    <thead><tr>
      <th>ISO</th><th>Flat wall σY</th><th>White patch σY</th><th>Neutral 5 σY</th><th>Neutral 3.5 σY</th><th>Black patch σY</th><th>Label detail</th><th>Cloth detail</th>
    </tr></thead>
    <tbody></tbody>
  </table>
  </div>
  <div class="notes">
    <div class="note obs"><p><span class="tag obs">Observation</span> Flat-patch luma noise stays at 1.0–2.1 up to ISO 800. It rises at ISO 1600 (1.3–2.7) and 3200 (1.2 in white up to 4.5 in the darkest patches). The rise is strongest in dark patches and almost absent in bright areas.</p></div>
    <div class="note lim"><p><span class="tag lim">Open limit</span> This corrects the earlier M0 line that noise is flat across ISO. That came from a whole-image block estimator that reads scene texture, not noise (see <code>experiments/noise_estimator_audit.txt</code>). One frame per ISO; JPEG tables differ between frames.</p></div>
  </div>
</section>

<footer>
  <p><strong>Where the numbers come from:</strong> <code>experiments/tone_curve.txt</code>, <code>experiments/chart_measure_multi.txt</code>, <code>experiments/chart_measure_sli.txt</code>, <code>experiments/iso_series_audit.txt</code>. Claims and reasoning: <code>research/f30-image-science.md</code>. Built by <code>tools/make_report.py</code> from the original files in <code>reference/raw</code>.</p>
  <p><strong>Not shown:</strong> there is no iPhone frame of these targets yet, so this page shows the F30 alone. Sharpening and the exact JPEG tables are open limits.</p>
</footer>

</div>

<script id="data" type="application/json">__DATA_JSON__</script>
<script>
const DATA = JSON.parse(document.getElementById('data').textContent);

/* ---------- tone curve ---------- */
const NS = 'http://www.w3.org/2000/svg';
const svg = document.getElementById('toneSvg');
const cv = DATA.curve;
const PAD = {l:58, r:22, t:22, b:52};
const W = 900, H = 430;
const PW = W - PAD.l - PAD.r, PH = H - PAD.t - PAD.b;
function el(tag, attrs, parent){
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function srgbOetf(x){
  x = Math.max(0, Math.min(1, x));
  return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1/2.4) - 0.055;
}
const DMAX = 1.9;
const xD = d => PAD.l + PW * (d / DMAX);
function drawTone(mode){
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const isRes = mode === 'residual';
  const yMin = isRes ? -22 : 0, yMax = isRes ? 12 : 255;
  const yC = v => PAD.t + PH * (1 - (v - yMin) / (yMax - yMin));
  // grid + y ticks
  const yticks = isRes ? [-20, -15, -10, -5, 0, 5, 10] : [0, 50, 100, 150, 200, 250];
  yticks.forEach(v => {
    el('line', {x1: PAD.l, x2: W - PAD.r, y1: yC(v), y2: yC(v),
      stroke: v === 0 ? '#8b8377' : '#ebe5da', 'stroke-width': v === 0 ? 1.3 : 1}, svg);
    const t = el('text', {x: PAD.l - 10, y: yC(v) + 4, 'text-anchor': 'end',
      'font-family': 'ui-monospace,Menlo,monospace', 'font-size': 11.5, fill: '#6d675d'}, svg);
    t.textContent = isRes ? (v > 0 ? '+' + v : v) : v;
  });
  // x ticks by density
  [0, 0.4, 0.7, 1.0, 1.4, 1.9].forEach(d => {
    el('line', {x1: xD(d), x2: xD(d), y1: PAD.t, y2: PAD.t + PH, stroke: '#f0ebe2', 'stroke-width': 1}, svg);
    const t = el('text', {x: xD(d), y: H - PAD.b + 20, 'text-anchor': 'middle',
      'font-family': 'ui-monospace,Menlo,monospace', 'font-size': 11.5, fill: '#6d675d'}, svg);
    t.textContent = d.toFixed(1).replace(/\.0$/, '');
  });
  const xt = el('text', {x: PAD.l + PW / 2, y: H - 12, 'text-anchor': 'middle',
    'font-family': 'ui-sans-serif,system-ui,sans-serif', 'font-size': 12.5, fill: '#6d675d'}, svg);
  xt.textContent = 'Kodak Gray Scale step density  (0 = white step, 1.9 = darkest)';
  const yt = el('text', {x: 16, y: PAD.t + PH / 2, 'text-anchor': 'middle', transform: 'rotate(-90 16 ' + (PAD.t + PH / 2) + ')',
    'font-family': 'ui-sans-serif,system-ui,sans-serif', 'font-size': 12.5, fill: '#6d675d'}, svg);
  yt.textContent = isRes ? 'measured − plain sRGB (code value)' : 'JPEG code value (0–255)';
  if (!isRes) {
    // plain sRGB curve
    let pts = [];
    for (let i = 0; i <= 200; i++) {
      const d = DMAX * i / 200;
      const r = Math.pow(10, -d);
      pts.push(xD(d).toFixed(2) + ',' + yC(255 * srgbOetf(cv.g0 * r)).toFixed(2));
    }
    el('polyline', {points: pts.join(' '), fill: 'none', stroke: '#8b8377', 'stroke-width': 2,
      'stroke-dasharray': '6 5'}, svg);
    // power fit
    pts = [];
    for (let i = 0; i <= 200; i++) {
      const d = DMAX * i / 200;
      const r = Math.pow(10, -d);
      pts.push(xD(d).toFixed(2) + ',' + yC(Math.min(255, 255 * srgbOetf(cv.fit.g * Math.pow(r, cv.fit.p)))).toFixed(2));
    }
    el('polyline', {points: pts.join(' '), fill: 'none', stroke: '#a33a24', 'stroke-width': 2.4}, svg);
    // measured points
    cv.D.forEach((d, i) => {
      const c = el('circle', {cx: xD(d), cy: yC(cv.Y[i]), r: 4.6, fill: '#1c1b19', stroke: '#fbf9f4', 'stroke-width': 1.6}, svg);
      c.style.cursor = 'crosshair';
      el('title', {}, c).textContent = 'step ' + cv.label[i] + '  D=' + d.toFixed(2) +
        '  r=' + cv.r[i] + '  F30=' + cv.Y[i] + '  sRGB=' + cv.pred_srgb[i] + '  RGB ' + cv.RGB[i].join(' ');
    });
  } else {
    const bw = PW / DMAX * 0.05;
    cv.D.forEach((d, i) => {
      const v = cv.resid[i];
      const y0 = yC(0), y1 = yC(v);
      const rr = el('rect', {x: xD(d) - bw, y: Math.min(y0, y1), width: bw * 2, height: Math.max(1.5, Math.abs(y1 - y0)),
        fill: v >= 0 ? '#2f5876' : '#a33a24', rx: 1.5}, svg);
      el('title', {}, rr).textContent = 'step ' + cv.label[i] + '  measured ' + cv.Y[i] + '  plain sRGB ' + cv.pred_srgb[i] + '  diff ' + (v > 0 ? '+' : '') + v;
      if (i % 2 === 0 || i === 19) {
        const t = el('text', {x: xD(d), y: PAD.b ? (v >= 0 ? y1 - 5 : y1 + 12) : y1, 'text-anchor': 'middle',
          'font-family': 'ui-monospace,Menlo,monospace', 'font-size': 10, fill: '#6d675d'}, svg);
        t.textContent = (v > 0 ? '+' : '') + v;
      }
    });
  }
  // axis frame
  el('line', {x1: PAD.l, x2: PAD.l, y1: PAD.t, y2: PAD.t + PH, stroke: '#1c1b19', 'stroke-width': 1.4}, svg);
  el('line', {x1: PAD.l, x2: W - PAD.r, y1: PAD.t + PH, y2: PAD.t + PH, stroke: '#1c1b19', 'stroke-width': 1.4}, svg);
}
drawTone('compare');
document.querySelectorAll('#toneSeg button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('#toneSeg button').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  drawTone(b.dataset.mode);
  document.getElementById('toneLegend').style.opacity = b.dataset.mode === 'residual' ? .35 : 1;
}));

/* swatch strips */
const meas = document.getElementById('stripMeas'), refs = document.getElementById('stripRef'), nums = document.getElementById('stripMeasNums');
cv.Y.forEach((y, i) => {
  const s = document.createElement('span');
  s.style.background = 'rgb(' + cv.RGB[i].map(v => Math.round(v)).join(',') + ')';
  s.title = 'step ' + cv.label[i] + '  F30 Y\'=' + y + '  RGB ' + cv.RGB[i].join(' ');
  meas.appendChild(s);
  const p = document.createElement('span');
  const pv = Math.round(cv.pred_srgb[i]);
  p.style.background = 'rgb(' + pv + ',' + pv + ',' + pv + ')';
  p.title = 'step ' + cv.label[i] + '  plain sRGB Y\'=' + cv.pred_srgb[i];
  refs.appendChild(p);
  const n = document.createElement('span'); n.textContent = cv.label[i]; nums.appendChild(n);
});

/* ---------- ColorChecker ---------- */
const ccs = DATA.colour;
const cg = document.getElementById('ccGrid');
const ccMean = document.getElementById('ccMean');
function drawCC(chart){
  const d = ccs[chart];
  cg.innerHTML = '';
  ccMean.textContent = 'mean ΔE76 ' + d.mean_de.toFixed(1) + ' over 24 patches';
  d.patches.forEach(p => {
    const cell = document.createElement('div');
    cell.className = 'cc' + (['red', 'moderate red', 'yellow'].includes(p.name) ? ' flag' : '');
    cell.title = p.name + '  F30 rgb(' + p.meas.join(',') + ')  std rgb(' + p.ref.join(',') + ')  ΔE ' + p.de + '  ΔL ' + p.dL + '  ΔC ' + p.dC + '  Δh ' + p.dh + '°';
    const pairs = document.createElement('div'); pairs.className = 'pairs';
    const m = document.createElement('div'); m.className = 'chip'; m.style.background = 'rgb(' + p.meas.join(',') + ')';
    const r = document.createElement('div'); r.className = 'chip'; r.style.background = 'rgb(' + p.ref.join(',') + ')';
    pairs.appendChild(m); pairs.appendChild(r);
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = p.name;
    const de = document.createElement('div'); de.className = 'de';
    let txt = 'ΔE ' + p.de.toFixed(1);
    if (['red', 'moderate red', 'yellow'].includes(p.name)) txt += '  ΔC ' + (p.dC > 0 ? '+' : '') + p.dC + '  Δh ' + (p.dh > 0 ? '+' : '') + p.dh + '°';
    de.textContent = txt;
    cell.appendChild(pairs); cell.appendChild(nm); cell.appendChild(de);
    cg.appendChild(cell);
  });
}
drawCC('multi');
document.querySelectorAll('#ccTabs button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('#ccTabs button').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  drawCC(b.dataset.chart);
}));

/* ---------- ISO series ---------- */
const iso = DATA.iso;
const labHF = iso.steps.map(s => s.lab_hf);
const maxHF = Math.max(...labHF), minHF = Math.min(...labHF);
function fillGrid(id, key){
  const g = document.getElementById(id);
  iso.steps.forEach((s, i) => {
    const c = document.createElement('div'); c.className = 'iso-cell';
    const im = document.createElement('img'); im.src = s[key]; im.alt = 'ISO ' + s.iso + ' crop'; im.loading = 'lazy';
    const cap = document.createElement('div'); cap.className = 'cap';
    cap.innerHTML = '<b>ISO ' + s.iso + '</b><span>' + (key === 'chart' ? '' : 'label detail ' + s.lab_hf.toFixed(1)) + '</span>';
    c.appendChild(im); c.appendChild(cap); g.appendChild(c);
  });
}
fillGrid('isoChart', 'chart');
fillGrid('isoLabel', 'label');
const tb = document.querySelector('#isoTable tbody');
iso.steps.forEach(s => {
  const tr = document.createElement('tr');
  const hotF = (v) => v >= 4.0 ? ' class="hi"' : '';
  const hotD = (v) => v <= minHF + 0.8 ? ' class="hi"' : '';
  tr.innerHTML = '<td>' + s.iso + '</td>' +
    '<td>' + s.wall.toFixed(2) + '</td>' +
    '<td>' + s.sig.white.toFixed(2) + '</td>' +
    '<td>' + s.sig['n5'].toFixed(2) + '</td>' +
    '<td' + hotF(s.sig['n3.5']) + '>' + s.sig['n3.5'].toFixed(2) + '</td>' +
    '<td' + hotF(s.sig.black) + '>' + s.sig.black.toFixed(2) + '</td>' +
    '<td' + hotD(s.lab_hf) + '>' + s.lab_hf.toFixed(2) + '</td>' +
    '<td>' + s.clo_hf.toFixed(2) + '</td>';
  tb.appendChild(tr);
});
/* wipe */
const wl = document.getElementById('wipeLow'), wh = document.getElementById('wipeHigh'), wtop = document.getElementById('wipeTop');
wl.src = iso.wipe.low; wh.src = iso.wipe.high;
const div = document.getElementById('wipeDiv'), knob = document.getElementById('wipeKnob'), rng = document.getElementById('wipeRange');
function setWipe(v){
  const p = v + '%';
  wtop.style.clipPath = 'inset(0 0 0 ' + p + ')';
  div.style.left = p; knob.style.left = p;
}
setWipe(50);
rng.addEventListener('input', e => setWipe(e.target.value));
</script>
</body>
</html>
"""


def main(argv):
    out = argv[1] if len(argv) > 1 else os.path.join(ROOT, "docs", "visual-report.html")
    data = {
        "curve": tone_data(),
        "colour": colour_data(),
        "iso": iso_data(),
    }
    html = HTML.replace("__DATA_JSON__", json.dumps(data, ensure_ascii=False))
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    print("wrote %s (%.1f KB)" % (out, os.path.getsize(out) / 1024.0))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
