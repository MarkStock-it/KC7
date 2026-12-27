/* =====================================================================
   Sony Cyber-shot (CCD compact era, e.g. DSC-W80 / DSC-H3, 2007)
   rendering core — camera profile v2.0 (refit to measured files)
   ---------------------------------------------------------------------
   Independent camera module. It shares no measured value with the F30 or
   LS2 profiles. Generic maths (sRGB transfer, Lab, blur, DCT, standard
   Huffman tables, sRGB ICC profile) is repeated here so the module runs
   alone in a browser or in Node.

   Measured on 77 original files (reference/cyber/raw, DPReview):
   DSC-W80 37 + DSC-H3 40, Make SONY, ExifVersion 0221, baseline JPEG.
   Pixels for charts (tone, colour, modes, sharpening, noise) come from
   98 Imaging Resource full-res files (reference/cyber/charts), which IR
   re-saved (progressive, no EXIF, DQT all 5), so they are used for pixel
   content only. Report: experiments/cyber_measure.txt
   (tools/cyber_measure.py). Notes: research/cybershot-image-science.md.

   Public object: window.CYBER = { version, process, encodeJPEG, Q, ISO,
   modes, modeList, curveCode, toneTable, profile, bpp, gpuTables }.
   gpuTables holds the measured arrays the WebGPU path uses (compact-gpu.js);
   encodeJPEG accepts precomputed FDCT coefficients through opts.dct.
   ===================================================================== */
(function (root) {
'use strict';

const CYBER_VERSION = 'cybershot-core-2.0';

/* ---------- generic sRGB helpers ---------- */
function srgbToLin(v){ return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function linToSrgb(x){
  x = Math.max(0, Math.min(1, x));
  return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}
const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) LIN[i] = srgbToLin(i / 255);
const ENC = new Float32Array(4097);
for (let i = 0; i <= 4096; i++) ENC[i] = 255 * linToSrgb(i / 4096);

/* ---------- generic Lab (D65, sRGB matrix) ---------- */
const LAB = [0, 0, 0], RGBT = [0, 0, 0];
function labF(t){ return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
function labInv(u){ return u > 6 / 29 ? u * u * u : (u - 16 / 116) / 7.787; }
function linToLab(r, g, b, out){
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const fx = labF(X), fy = labF(Y), fz = labF(Z);
  out[0] = 116 * fy - 16; out[1] = 500 * (fx - fy); out[2] = 200 * (fy - fz);
}
function labToLin(L, a, b, out){
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const X = labInv(fx) * 0.95047, Y = labInv(fy), Z = labInv(fz) * 1.08883;
  out[0] =  3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  out[1] = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  out[2] =  0.0557 * X - 0.2040 * Y + 1.0570 * Z;
}

/* ---------- generic random, blur, chroma field ---------- */
let gCache = null;
function gauss(){
  if (gCache !== null) { const v = gCache; gCache = null; return v; }
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  const m = Math.sqrt(-2 * Math.log(u));
  gCache = m * Math.sin(2 * Math.PI * v);
  return m * Math.cos(2 * Math.PI * v);
}
function chromaField(out, w, h, cell){
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
  const g = new Float32Array(gw * gh);
  let v = 0;
  for (let k = 0; k < cell; k++) { const f = k / cell; v += (1 - f) * (1 - f) + f * f; }
  const scale = 1 / (v / cell);
  for (let i = 0; i < g.length; i++) g[i] = gauss() * scale;
  for (let y = 0, i = 0; y < h; y++) {
    const gy = y / cell, iy = gy | 0, fy = gy - iy;
    const r0 = iy * gw, r1 = r0 + gw;
    for (let x = 0; x < w; x++, i++) {
      const gx = x / cell, ix = gx | 0, fx = gx - ix;
      const a = g[r0 + ix] + (g[r0 + ix + 1] - g[r0 + ix]) * fx;
      const b = g[r1 + ix] + (g[r1 + ix + 1] - g[r1 + ix]) * fx;
      out[i] = a + (b - a) * fy;
    }
  }
}
function blurChannel(ch, w, h, sigma){
  const rad = Math.max(1, Math.ceil(sigma * 2.6));
  const k = new Float32Array(2 * rad + 1); let sum = 0;
  for (let i = -rad; i <= rad; i++) { k[i + rad] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + rad]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(ch.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = -rad; j <= rad; j++) {
        let xx = x + j; if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1;
        s += ch[row + xx] * k[j + rad];
      }
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = -rad; j <= rad; j++) {
        let yy = y + j; if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1;
        s += tmp[yy * w + x] * k[j + rad];
      }
      ch[y * w + x] = s;
    }
  }
}
const C_SCR = { n: 0, R: null, G: null, B: null, R2: null, G2: null, B2: null,
  Y: null, Yb: null, out: null, N1: null, N2: null };

/* ---------- Cyber-shot tone response ----------
   Kodak Gray Scale, 20 steps, measured on W80hMULTI3072 and H3hMULTI3264
   (tools/cyber_measure.py). Each camera's strip was anchored so its white
   step maps to code 255 (W80 gain 1.101, H3 gain 1.052); the table below
   is the mean of both. Strong S-curve: bright upper mid-tones (code 181
   at 40 % reflectance), crushed shadows (code 68.8 at 7.9 %, 36.4 at
   3.2 %), hard clip above the white step. Below the darkest step
   (r 0.01259, code 22.7) the measured linear-light slope continues to
   zero light: output linear = 0.668 * r (steps 15-19, both cameras). */
const KODAK_R = [1.0, 0.79433, 0.63096, 0.50119, 0.39811, 0.31623, 0.25119,
  0.19953, 0.15849, 0.12589, 0.1, 0.07943, 0.0631, 0.05012, 0.03981,
  0.03162, 0.02512, 0.01995, 0.01585, 0.01259];
const CYBER_KODAK_Y = [255.0, 236.0, 216.3, 196.4, 181.1, 159.7, 145.1, 128.1,
  112.1, 99.3, 83.2, 68.8, 58.9, 50.1, 43.4, 36.4, 31.3, 26.7, 23.4, 22.7];
const CYBER_LOGR = KODAK_R.map(Math.log10);
const CYBER_LAST_LIN = srgbToLin(CYBER_KODAK_Y[19] / 255);
const CYBER_SHADOW_K = CYBER_LAST_LIN / KODAK_R[19];
function cyberCurveCode(r){
  if (r <= 0) return 0;
  if (r < KODAK_R[19]) return 255 * linToSrgb(CYBER_SHADOW_K * r);
  if (r >= KODAK_R[0]) return 255;
  const lr = Math.log10(r);
  for (let i = 0; i < 19; i++) {
    if (r <= KODAK_R[i] && r >= KODAK_R[i + 1]) {
      const t = (lr - CYBER_LOGR[i + 1]) / (CYBER_LOGR[i] - CYBER_LOGR[i + 1]);
      return CYBER_KODAK_Y[i + 1] + t * (CYBER_KODAK_Y[i] - CYBER_KODAK_Y[i + 1]);
    }
  }
  return CYBER_KODAK_Y[19];
}
const TN = 4096;
const CYBER_TONE = new Float32Array(TN + 1);
for (let i = 0; i <= TN; i++) {
  const s = Math.pow(i / TN, 2);
  const code = cyberCurveCode(s);
  const yOut = srgbToLin(code / 255);
  CYBER_TONE[i] = s > 0 ? yOut / s : 0;
}

/* ---------- Cyber-shot colour bands (Standard / Normal colour mode) ----------
   Lab LCh hue bands measured on the W80 and H3 multi-target ColorChecker,
   mean of both cameras, against the published sRGB reference:
   red 26.6: +37.5 %, +8.2 deg; moderate red 19.5: +23.3 %, +2.5 deg;
   orange 63.4: +15.6 %, +4.4 deg; orange yellow 79: +11.3 %, +4.5 deg;
   yellow 92.7: +3.8 %, +1.4 deg; yellow green 116.3: -0.6 %, -1.3 deg;
   foliage 127.8: +16.4 %, -3.3 deg; green 141.2: -6.7 %, +4.7 deg;
   bluish green 177.1: -12.4 %, +26.7 deg; cyan 229.8: +30.0 %, +24.7 deg;
   blue sky 271: +34.6 %, +1.1 deg; blue series 293 (blue, blue flower,
   purplish blue): +18 %, -3.5 deg; purple 317.8: +17.7 %, +0.2 deg;
   magenta 342.4: +9.3 %, +0.7 deg.
   Skin at hue 50 is lightness dependent: dark skin (L* 33) +40.8 %, -2.8
   deg; light skin (L* 70) +4.8 %, -11.2 deg (turn toward red).
   Blue flower (+7 % measured) and moderate-red hue turn come out high;
   blue-sky chroma and cyan are limited by sRGB gamut. */
const CYBER_BANDN = 720;
const CYBER_CF = new Float32Array(CYBER_BANDN + 1), CYBER_HD = new Float32Array(CYBER_BANDN + 1);
for (let i = 0; i <= CYBER_BANDN; i++) {
  const h = i * 0.5;
  const b = (h0, s) => Math.exp(-Math.pow((h - h0) / s, 2));
  CYBER_CF[i] = 1 + 0.350 * b(26.6, 7) + 0.120 * b(19.5, 5) + 0.156 * b(63.4, 9)
    + 0.113 * b(79, 7.5) + 0.038 * b(92.7, 7) - 0.006 * b(116.3, 7)
    + 0.164 * b(127.8, 6) - 0.067 * b(141.2, 8)
    + 0.300 * b(229.8, 11) - 0.124 * b(177.1, 8)
    + 0.240 * b(293, 10) + 0.346 * b(271, 8)
    + 0.177 * b(317.8, 8) + 0.093 * b(342.4, 8);
  CYBER_HD[i] = 8.2 * b(26.6, 7) + 2.5 * b(19.5, 5) + 4.4 * b(63.4, 9)
    + 4.5 * b(79, 7.5) + 1.4 * b(92.7, 7) - 1.3 * b(116.3, 7)
    - 3.3 * b(127.8, 6) + 4.7 * b(141.2, 8)
    + 24.7 * b(229.8, 11) + 26.7 * b(177.1, 8)
    - 3.5 * b(293, 10) + 1.1 * b(271, 8)
    + 0.2 * b(317.8, 8) + 0.7 * b(342.4, 8);
}
/* Lightness lift measured against the chart reference (L*): the tone curve
   alone lands 4-8 L* below the W80/H3 chart on blue, purplish blue, blue
   flower, blue sky, cyan, magenta and purple, and the measured chroma of
   those patches comes with the higher lightness. */
const CYBER_DL = new Float32Array(CYBER_BANDN + 1);
for (let i = 0; i <= CYBER_BANDN; i++) {
  const h = i * 0.5;
  const b = (h0, s) => Math.exp(-Math.pow((h - h0) / s, 2));
  CYBER_DL[i] = 1.0 * b(177.1, 8) + 6.8 * b(229.8, 12) + 4.5 * b(271, 8)
    + 11.0 * b(293, 10) + 8.0 * b(317.8, 8) + 5.0 * b(342.4, 9);
}

/* ---------- neutral shadow tint (white balance) ----------
   Measured daylight neutrals on the W80/H3 charts: white R/G 1.001
   B/G 1.009; neutral 8 1.031; neutral 6.5 1.037; neutral 5 1.056;
   neutral 3.5 1.105; black ~1.10 (dark noise is high). Greys are cool,
   and the blue lift grows as the tone falls. Near-neutral pixels get the
   measured B/G ratio for their output code; coloured pixels keep their
   hue. WB gains before the tone curve are R 1.001, G 1.0, B 1.009. */
const CYBER_TINT = [[255, 1.009], [240, 1.009], [212, 1.032], [176, 1.037],
  [124, 1.056], [81, 1.105], [50, 1.10], [0, 1.10]];
function cyberNeutralBG(yc){
  if (yc >= 255) return CYBER_TINT[0][1];
  for (let i = 0; i < CYBER_TINT.length - 1; i++) {
    const a = CYBER_TINT[i], b = CYBER_TINT[i + 1];
    if (yc <= a[0] && yc >= b[0]) {
      const t = (yc - b[0]) / (a[0] - b[0]);
      return b[1] + t * (a[1] - b[1]);
    }
  }
  return CYBER_TINT[CYBER_TINT.length - 1][1];
}

/* ---------- Cyber-shot colour modes ----------
   Measured on the mini ColorChecker in the W80/H3 SLCOL still life
   (NATURAL / VIVID / BNW / SEPIA, same scene and exposure):
   - Vivid vs Normal: chroma x 1.27 (W80) / 1.35 (H3) = 1.31 mean, plus
     a monotone tone curve in linear light through the measured neutral
     anchors (black L* 14 -> 6, neutral 3.5 34 -> 24, neutral 5 53 -> 48,
     white 95 -> 93; W80 and H3 agree; E57). A smooth soft toe joins zero,
     so deep shadows keep detail and do not clip to zero.
   - B&W: Rec.601 luma of the colour image (channel gap 0.00, luma miss
     0.3 code).
   - Sepia: that luma plus measured offsets R +21.3, G -7.5, B -21.6
     (W80 +22.0 / -6.5 / -20.6, H3 +20.3 / -8.5 / -22.5).
   The DSC-W80/H3 Color Mode menu has Normal, Vivid, Sepia and B&W only,
   so only these four measured modes are exposed. */
const CYBER_MODES = {
  standard: { id: 'standard', label: 'Standard', code: 'STD', kind: 'color', chroma: 1.0 },
  vivid:    { id: 'vivid',    label: 'Vivid',    code: 'VIV', kind: 'color', chroma: 1.31 },
  bw:       { id: 'bw',       label: 'B&W',      code: 'B&W', kind: 'effect', mono: 'bw' },
  sepia:    { id: 'sepia',    label: 'Sepia',    code: 'SEP', kind: 'effect', mono: 'sepia' }
};
const CYBER_MODE_LIST = ['standard', 'vivid', 'bw', 'sepia'];

/* ---------- Cyber-shot ISO noise and detail ----------
   Noise: SLI still life, flat 64x64 blocks, high-pass sigma of the saved
   JPEG (mean of W80 and H3). y = mid-tone luma sigma; sh = dark/mid
   ratio; hi = bright/mid ratio. Chroma sigma c is mid-tone, wc weight
   near neutral (dark 1.25, mid 1, bright 0.72). Measured luma sigma
   (dark / mid / bright) 0.46/0.49/0.19 at ISO 100, 1.86/1.65/1.11 at
   800, 4.64/1.88/1.13 at 3200: strong shadow noise growth, mid and
   bright tones held down by noise reduction.
   Blur: gaussian sigma at a 3072 px long side for optical + NR softness.
   Only the ISO 100 edge is measured (black bar, multi target: rise
   10-90 % 2.39 px W80, 1.89 px H3 = 2.14 px mean); blur growth with ISO
   is a HYPOTHESIS. Core check at 3072 px (ISO 100, noise off): rise
   1.85 px, white overshoot 4.5 %, dark undershoot 5.8 %. Sharpening: unsharp mask on luma, measured halo at
   the same edge: W80 +4.7 % white overshoot, H3 +2.9 % (mean ~+3.8 %),
   bar undershoot 0-9 %. Lens: white-paper falloff on the multi target
   ~4-7 % at the frame edge and corner for the W80, flat for the H3, so
   a mild vignette of 5 % at the corner (r^2) is used. Purple fringing
   was not measured and is not modelled. */
const CYBER_ISO = {
  100:  { y: 0.49, c: 0.51, sh: 0.94, hi: 0.39, blur: 1.00 },
  200:  { y: 0.56, c: 0.76, sh: 0.95, hi: 0.71, blur: 1.05 },
  400:  { y: 0.94, c: 0.95, sh: 0.86, hi: 0.73, blur: 1.15 },
  800:  { y: 1.65, c: 0.63, sh: 1.13, hi: 0.67, blur: 1.30 },
  1600: { y: 1.83, c: 0.48, sh: 1.51, hi: 0.67, blur: 1.40 },
  3200: { y: 1.88, c: 0.93, sh: 2.47, hi: 0.61, blur: 1.55 }
};
const CYBER_ISO_VALUES = [100, 200, 400, 800, 1600, 3200];
const CYBER_DETAIL_REF = 3072;
const CYBER_NOISE_REF = 2048;
const CYBER_CORNER_SIGMA = 0.60;
const CYBER_SHARP_SIGMA = 1.60;
const CYBER_SHARP_AMOUNT = 0.55;
const CYBER_VIGNETTE = 0.05;
const CYBER_CW = 0.62;
function cyberWY(yc, iso){
  if (yc <= 30) return iso.sh;
  if (yc <= 142) return iso.sh + (1 - iso.sh) * (yc - 30) / 112;
  if (yc <= 204) return 1 + (iso.hi - 1) * (yc - 142) / 62;
  return iso.hi + (0.9 * iso.hi - iso.hi) * Math.min(1, (yc - 204) / 51);
}
function cyberWC(yc){
  if (yc <= 50) return 1.25;
  if (yc <= 142) return 1.25 - 0.25 * (yc - 50) / 92;
  if (yc <= 204) return 1.0 - 0.28 * (yc - 142) / 62;
  return 0.72 - 0.12 * Math.min(1, (yc - 204) / 51);
}

/* Vivid tone curve (E57): monotone cubic (PCHIP) in linear light through the
   measured neutral anchors: L* 14 -> 6, 34 -> 24, 52 -> 48, 95 -> 93, plus
   0 -> 0 and 1 -> 0.936 (top kept from the old gain/contrast fit). The smooth
   soft toe has no zero crossing, so deep shadows keep detail. Each segment is
   a cubic in t = x - x0. The WGSL shader in compact-gpu.js has the same
   constants. */
function cyberVividTone(x){
  if (x <= 0.017298) return ((197.744472 * x - 3.420536) * x + 0.394370) * x;
  if (x <= 0.080082) { const t = x - 0.017298; return ((14.674538 * t + 0.526003) * t + 0.453538) * t + 0.006822; }
  if (x <= 0.201443) { const t = x - 0.080082; return ((-26.269233 * t + 6.095637) * t + 0.693124) * t + 0.041002; }
  if (x <= 0.876183) { const t = x - 0.201443; return ((-0.075037 * t + 0.004335) * t + 1.011950) * t + 0.167945; }
  if (x < 1.0) { const t = x - 0.876183; return ((3.582987 * t - 0.887267) * t + 0.915312) * t + 0.829670; }
  return 0.936200;
}

function cyberProcess(img, opts){
  opts = opts || {};
  const isoV = CYBER_ISO[opts.iso] ? Number(opts.iso) : 100;
  const iso = CYBER_ISO[isoV];
  const modeId = (opts.mode && CYBER_MODES[opts.mode]) ? opts.mode : 'standard';
  const mode = CYBER_MODES[modeId];
  const strength = opts.strength === undefined ? 1 : Math.max(0, Math.min(1, opts.strength));
  const w = img.width, h = img.height, n = w * h, src = img.data;
  if (C_SCR.n !== n) {
    C_SCR.n = n;
    C_SCR.R = new Float32Array(n); C_SCR.G = new Float32Array(n); C_SCR.B = new Float32Array(n);
    C_SCR.R2 = new Float32Array(n); C_SCR.G2 = new Float32Array(n); C_SCR.B2 = new Float32Array(n);
    C_SCR.Y = new Float32Array(n); C_SCR.Yb = new Float32Array(n);
    C_SCR.out = new Uint8ClampedArray(n * 4);
    C_SCR.N1 = new Float32Array(n); C_SCR.N2 = new Float32Array(n);
  }
  const R = C_SCR.R, G = C_SCR.G, B = C_SCR.B;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    R[i] = LIN[src[p]] * 1.001;
    G[i] = LIN[src[p + 1]];
    B[i] = LIN[src[p + 2]] * 1.009;
  }

  // optical / noise-reduction softness: base blur grows with ISO; a wider blur fades in toward the frame edges
  const ds = Math.max(w, h) / CYBER_DETAIL_REF;
  const sC = iso.blur * ds;
  const sE = Math.sqrt(iso.blur * iso.blur + CYBER_CORNER_SIGMA * CYBER_CORNER_SIGMA) * ds;
  let R2 = null, G2 = null, B2 = null, corner = false;
  if (sE > 0.05) {
    R2 = C_SCR.R2; G2 = C_SCR.G2; B2 = C_SCR.B2;
    R2.set(R); G2.set(G); B2.set(B);
    blurChannel(R2, w, h, sE); blurChannel(G2, w, h, sE); blurChannel(B2, w, h, sE);
    if (sC > 0.05) { blurChannel(R, w, h, sC); blurChannel(G, w, h, sC); blurChannel(B, w, h, sC); }
    corner = true;
  }

  const RAD = 180 / Math.PI, DEG = Math.PI / 180;
  const out = C_SCR.out;
  const noiseOn = opts.noise !== false;
  const mono = mode.mono || null;
  const vivid = mode.chroma > 1 ? mode.chroma : 1;


  for (let y = 0, i = 0, p = 0; y < h; y++) {
    const ny = (y + 0.5 - h * 0.5) / (h * 0.5);
    for (let x = 0; x < w; x++, i++, p += 4) {
      let r = R[i], g = G[i], b = B[i];
      if (corner) {
        const nx = (x + 0.5 - w * 0.5) / (w * 0.5);
        const t = Math.min(1, Math.sqrt(nx * nx + ny * ny));   // 0 centre, 1 frame edge and corner
        let wr = (t - 0.35) / 0.65; wr = wr < 0 ? 0 : (wr > 1 ? 1 : wr); wr *= wr;
        if (wr > 0) { r += (R2[i] - r) * wr; g += (G2[i] - g) * wr; b += (B2[i] - b) * wr; }
      }
      // Standard colour bands in Lab LCh; Vivid scales chroma
      const mxC = Math.max(r, g, b), mnC = Math.min(r, g, b);
      if (mxC - mnC > 0.0015) {
        linToLab(r, g, b, LAB);
        const L = LAB[0];
        const C = Math.sqrt(LAB[1] * LAB[1] + LAB[2] * LAB[2]);
        if (C > 1) {
          let hh = Math.atan2(LAB[2], LAB[1]) * RAD; if (hh < 0) hh += 360;
          const satw = Math.min(1, Math.max(0, (C - 6) / 8));
          const bi = Math.min(CYBER_BANDN, Math.round(hh * 2));
          let cf = 1 + (CYBER_CF[bi] - 1) * satw;
          let turn = CYBER_HD[bi] * satw;
          // muted blues (blue flower, C* ~31) gain less than the strong blues (C* ~50)
          const wb = Math.min(1, Math.max(0, (C - 22) / 22));
          if (wb < 1) {
            const bb = Math.exp(-Math.pow((hh - 293) / 10, 2));
            cf -= 0.240 * bb * satw * (1 - wb);
            turn += 3.5 * bb * satw * (1 - wb);
          }
          // skin band at hue ~50: chroma and hue turn depend on L* (dark vs light skin)
          const ws = Math.exp(-Math.pow((hh - 50) / 7, 2)) * satw;
          if (ws > 0.01) {
            const sl = Math.min(1, Math.max(0, (L - 45) / 20));
            cf += ws * (0.40 + (0.05 - 0.40) * sl);
            turn += ws * (-2.5 + (-11.2 + 2.5) * sl);
          }
          if (vivid !== 1) cf *= vivid;
          const hd = hh + turn;
          const Lb = Math.min(100, Math.max(0, L + CYBER_DL[bi] * satw + (ws > 0.01 ? 1.5 * ws * (1 - Math.min(1, Math.max(0, (L - 45) / 20))) : 0)));
          if (Math.abs(cf - 1) > 0.002 || Math.abs(turn) > 0.05) {
            const hp = hd * DEG, ca = Math.cos(hp), sa = Math.sin(hp);
            const fits = (c) => { labToLin(Lb, c * ca, c * sa, RGBT);
              return RGBT[0] >= 0 && RGBT[0] <= 1 && RGBT[1] >= 0 && RGBT[1] <= 1 && RGBT[2] >= 0 && RGBT[2] <= 1; };
            let c = C * cf;
            if (!fits(c)) {
              let lo = 0, hi = c;
              for (let it = 0; it < 10; it++) { const mid = 0.5 * (lo + hi); if (fits(mid)) lo = mid; else hi = mid; }
              c = lo;
            }
            labToLin(Lb, c * ca, c * sa, RGBT);
            r = Math.max(0, Math.min(1, RGBT[0]));
            g = Math.max(0, Math.min(1, RGBT[1]));
            b = Math.max(0, Math.min(1, RGBT[2]));
          }
        }
      }
      // measured tone curve on linear luma
      const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      let kT;
      if (Y < 1e-7) kT = 0;
      else {
        let idx = Math.round(Math.sqrt(Math.min(1, Y)) * TN); if (idx > TN) idx = TN;
        kT = CYBER_TONE[idx];
      }
      r *= kT; g *= kT; b *= kT;
      // Vivid soft-toe tone curve (E57): Vivid is the only mode with chroma > 1
      if (vivid !== 1) {
        r = cyberVividTone(r);
        g = cyberVividTone(g);
        b = cyberVividTone(b);
      }
      // hue-preserving highlight clip: above linear 1.0 scale all three
      // channels by the same factor instead of clipping them separately
      const hiClip = Math.max(r, g, b);
      if (hiClip > 1) { const kClip = 1 / hiClip; r *= kClip; g *= kClip; b *= kClip; }
      let ri = Math.max(0, Math.min(4096, Math.round(r * 4096)));
      let gi = Math.max(0, Math.min(4096, Math.round(g * 4096)));
      let bi = Math.max(0, Math.min(4096, Math.round(b * 4096)));
      let ro = ENC[ri], go = ENC[gi], bo = ENC[bi];
      // cool shadow tint on near-neutral pixels: measured B/G ratio by code
      const dch = Math.max(ro, go, bo) - Math.min(ro, go, bo);
      if (dch < 22 && go > 1) {
        const wN = 1 - Math.min(1, Math.max(0, (dch - 8) / 14));
        const yc0 = 0.299 * ro + 0.587 * go + 0.114 * bo;
        const target = cyberNeutralBG(yc0);
        const cur = bo / go;
        const nb = go * (cur + (target - cur) * wN);
        bo += (nb - bo) * Math.min(1, wN * 2);
      }
      // B&W / Sepia colour effects: Rec.601 luma of the colour image + measured offsets
      if (mono) {
        const ly = 0.299 * ro + 0.587 * go + 0.114 * bo;
        if (mono === 'bw') { ro = go = bo = ly; }
        else { ro = Math.min(255, ly + 21.3); go = Math.max(0, ly - 7.5); bo = Math.max(0, ly - 21.6); }
      }
      R[i] = ro; G[i] = go; B[i] = bo;
    }
  }

  // unsharp mask on luma (sharpening), measured halo
  const Y = C_SCR.Y, Yb = C_SCR.Yb;
  for (let i = 0; i < n; i++) Y[i] = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
  const sS = CYBER_SHARP_SIGMA * ds;
  Yb.set(Y);
  blurChannel(Yb, w, h, sS);

  let N1 = null, N2 = null;
  if (noiseOn && !mono) {
    const cell = opts.noiseCell ? Math.max(1, opts.noiseCell | 0) : Math.max(1, Math.round(4 * Math.max(w, h) / CYBER_NOISE_REF));
    N1 = C_SCR.N1; N2 = C_SCR.N2;
    chromaField(N1, w, h, cell); chromaField(N2, w, h, cell);
  }
  for (let y = 0, i = 0, p = 0; y < h; y++) {
    const ny = (y + 0.5 - h * 0.5) / (h * 0.5);
    for (let x = 0; x < w; x++, i++, p += 4) {
      const nx = (x + 0.5 - w * 0.5) / (w * 0.5);
      const rr = Math.min(1, Math.sqrt(nx * nx + ny * ny));
      let r = R[i], g = G[i], b = B[i];
      const sh = CYBER_SHARP_AMOUNT * (Y[i] - Yb[i]);
      r += sh; g += sh; b += sh;
      const vig = 1 - CYBER_VIGNETTE * rr * rr;
      r *= vig; g *= vig; b *= vig;
      if (noiseOn) {
        const yc = 0.299 * r + 0.587 * g + 0.114 * b;
        const nL = gauss() * (iso.y * cyberWY(yc, iso));
        if (mono) { r += nL; g += nL; b += nL; }
        else {
          const sigC = iso.c * cyberWC(yc) * CYBER_CW;
          const n1 = N1[i] * sigC, n2 = N2[i] * sigC;
          r += nL + n1; g += nL - 0.5 * n1 - 0.5 * n2; b += nL + n2;
        }
      }
      if (strength < 1) {
        r = src[p] + (r - src[p]) * strength;
        g = src[p + 1] + (g - src[p + 1]) * strength;
        b = src[p + 2] + (b - src[p + 2]) * strength;
      }
      out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = 255;
    }
  }
  img.data.set(out);
  return img;
}

/* =====================================================================
   Cyber-shot JPEG encoder (measured on 77 original DSC-W80 / DSC-H3 files)
   - baseline JPEG, no JFIF APP0; SOI -> APP1 Exif -> prototype APP2 sRGB
     ICC -> DQT (one segment, Y + C) -> DHT (one segment, four standard
     Annex K tables) -> SOF0 -> SOS, exactly the original segment order
   - quantisation: one of 13 measured (luma, chroma) table pairs (stored
     zigzag order), chosen by a bits-per-pixel budget
   - always 4:2:2 horizontal (Y 2x1, Cb 1x1, MCU 16x8); all 77 originals
     have this sampling (portrait was not available in the originals)
   - no DRI segment and no restart markers (as in all 77 originals)
   - compact EXIF 0221: Make SONY, Model DSC-W80, Software, DateTime, ISO
   ===================================================================== */
const CYBER_Q = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,2,2,1,1,1,1,3,2,2,2,2,3,3,4,4,3,3,3,3,4,4,6,5,4,4,5,4,3,3,5,7,5,5,6,6,6,6,6,4,5,7,7,7,6,7,6,6,6,6,1,1,1,1,1,1,3,2,2,3,6,4,3,4,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,2,2,3,2,2,2,2,2,4,3,3,2,3,5,4,5,5,5,4,4,4,5,6,7,6,5,5,7,6,4,4,6,9,6,7,8,8,8,8,8,5,6,9,10,9,8,10,7,8,8,8,1,1,1,2,2,2,4,2,2,4,8,5,4,5,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8],
  [2,1,1,1,1,1,2,1,1,1,2,2,2,2,2,4,3,2,2,2,2,5,4,4,3,4,6,5,6,6,6,5,6,6,6,7,9,8,6,7,9,7,6,6,8,11,8,9,10,10,10,10,10,6,8,11,12,11,10,12,9,10,10,10,2,2,2,2,2,2,5,3,3,5,10,7,6,7,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10],
  [2,1,1,2,1,1,2,2,2,2,2,2,2,2,3,5,3,3,3,3,3,6,4,4,3,5,7,6,7,7,7,6,7,7,8,9,11,9,8,8,10,8,7,7,10,13,10,10,11,12,12,12,12,7,9,14,15,13,12,14,11,12,12,12,2,2,2,3,3,3,6,3,3,6,12,8,7,8,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12],
  [2,2,2,2,2,1,2,2,2,2,3,2,2,3,3,6,4,3,3,3,3,7,5,5,4,6,8,7,9,8,8,7,8,8,9,10,13,11,9,10,12,10,8,8,11,15,11,12,13,14,14,15,14,9,11,16,17,16,14,17,13,14,14,14,2,3,3,3,3,3,7,4,4,7,14,9,8,9,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14],
  [3,2,2,2,2,2,3,2,2,2,3,3,3,3,4,6,4,4,4,4,4,8,6,6,5,6,9,8,10,10,9,8,9,9,10,12,15,12,10,11,14,11,9,9,13,17,13,14,15,16,16,17,16,10,12,18,19,18,16,19,15,16,16,16,3,3,3,4,3,4,8,4,4,8,16,11,9,11,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16],
  [3,2,2,3,2,2,3,3,2,3,3,3,3,3,4,7,5,4,4,4,4,9,6,7,5,7,10,9,11,11,10,9,10,10,12,13,17,14,12,12,16,12,10,10,14,20,15,16,17,18,19,19,19,11,14,20,22,20,18,22,17,18,19,18,3,3,3,4,4,4,8,5,5,8,18,12,10,12,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18],
  [3,2,2,3,2,2,3,3,3,3,4,3,3,4,5,8,5,5,4,4,5,10,7,7,6,8,12,10,12,12,11,10,11,11,13,14,18,16,13,14,17,14,11,11,16,22,16,17,19,20,21,21,21,12,15,23,24,22,20,24,18,20,21,20,3,4,4,5,4,5,9,5,5,9,20,13,11,13,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20],
  [4,2,3,3,3,2,4,3,3,3,4,4,4,4,5,9,6,5,5,5,5,11,8,8,6,9,13,11,13,13,13,11,12,12,14,16,20,17,14,15,19,15,12,12,18,24,18,19,21,22,23,23,23,14,17,25,27,25,22,26,20,22,23,22,4,4,4,5,5,5,10,6,6,10,22,15,12,15,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22],
  [4,3,3,3,3,2,4,3,3,3,4,4,4,5,6,10,6,6,5,5,6,12,8,9,7,10,14,12,15,14,14,12,13,13,15,17,22,19,15,16,21,17,13,13,19,26,19,21,23,24,25,25,25,15,18,27,29,27,24,29,22,24,25,24,4,4,4,6,5,6,11,6,6,11,24,16,13,16,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24],
  [4,3,3,4,3,3,4,4,3,4,5,4,4,5,6,10,7,6,6,6,6,13,9,10,8,10,15,13,16,16,15,13,15,14,17,19,24,20,17,18,23,18,14,15,21,28,21,23,25,25,27,27,27,16,20,29,31,29,26,31,24,26,27,26,4,5,5,6,5,6,12,7,7,12,26,17,15,17,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26,26],
  [5,3,4,4,4,3,5,4,4,4,5,5,5,6,7,12,8,7,7,7,7,15,11,11,9,12,17,15,18,18,17,15,17,17,19,22,28,23,19,20,26,21,17,17,24,33,24,26,29,29,31,31,31,19,23,34,36,34,30,36,28,30,31,30,5,5,5,7,6,7,14,8,8,14,30,20,17,20,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
  [5,4,4,5,4,3,5,5,4,5,6,6,5,6,8,14,9,8,7,7,8,17,12,13,10,14,20,17,21,20,19,17,19,19,22,24,31,27,22,23,30,23,19,19,27,37,28,30,32,33,35,35,35,21,26,38,41,38,34,41,31,34,35,34,6,6,6,8,7,8,16,9,9,16,34,22,19,22,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34,34]
];
/* Budget: finest measured table whose file stays within CYBER_BPP bits per
   pixel. Fit on a 26-file sample (every table pair, one file per pair plus
   every fifth file): budget 2.50 bpp picks the camera's exact table in 10 of
   26 files and within one set in 15 of 26. The camera's exact table-choice
   rule is not reproduced (OPEN LIMIT); see experiments/cybershot-experiment-log.md. */
const CYBER_BPP = { standard: 2.50 };
const ZIGZAG = new Uint8Array([0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63]);

const HDCT = new Float32Array(64);
for (let u = 0; u < 8; u++) {
  const cc = u === 0 ? Math.SQRT1_2 : 1;
  for (let x = 0; x < 8; x++) HDCT[u * 8 + x] = cc * Math.cos((2 * x + 1) * u * Math.PI / 16);
}
const H_BITS = [
  [0,1,5,1,1,1,1,1,1,0,0,0,0,0,0,0],
  [0,2,1,3,3,2,4,3,5,5,4,4,0,0,1,125],
  [0,3,1,1,1,1,1,1,1,1,1,0,0,0,0,0],
  [0,2,1,2,4,4,3,4,7,5,4,4,0,1,2,119]
];
const H_VALS = [
  [0,1,2,3,4,5,6,7,8,9,10,11],
  [1,2,3,0,4,17,5,18,33,49,65,6,19,81,97,7,34,113,20,50,129,145,161,8,35,66,177,193,21,82,209,240,36,51,98,114,130,9,10,22,23,24,25,26,37,38,39,40,41,42,52,53,54,55,56,57,58,67,68,69,70,71,72,73,74,83,84,85,86,87,88,89,90,99,100,101,102,103,104,105,106,115,116,117,118,119,120,121,122,131,132,133,134,135,136,137,138,146,147,148,149,150,151,152,153,154,162,163,164,165,166,167,168,169,170,178,179,180,181,182,183,184,185,186,194,195,196,197,198,199,200,201,202,210,211,212,213,214,215,216,217,218,225,226,227,228,229,230,231,232,233,234,241,242,243,244,245,246,247,248,249,250],
  [0,1,2,3,4,5,6,7,8,9,10,11],
  [0,1,2,3,17,4,5,33,49,6,18,65,81,7,97,113,19,34,50,129,8,20,66,145,161,177,193,9,35,51,82,240,21,98,114,209,10,22,36,52,225,37,241,23,24,25,26,38,39,40,41,42,53,54,55,56,57,58,67,68,69,70,71,72,73,74,83,84,85,86,87,88,89,90,99,100,101,102,103,104,105,106,115,116,117,118,119,120,121,122,130,131,132,133,134,135,136,137,138,146,147,148,149,150,151,152,153,154,162,163,164,165,166,167,168,169,170,178,179,180,181,182,183,184,185,186,194,195,196,197,198,199,200,201,202,210,211,212,213,214,215,216,217,218,226,227,228,229,230,231,232,233,234,242,243,244,245,246,247,248,249,250]
];
const DC_CODE = [new Uint16Array(16), new Uint16Array(16)], DC_LEN = [new Uint8Array(16), new Uint8Array(16)];
const AC_CODE = [new Uint16Array(256), new Uint16Array(256)], AC_LEN = [new Uint8Array(256), new Uint8Array(256)];
for (let g = 0; g < 2; g++) {
  for (let kind = 0; kind < 2; kind++) {
    const bits = H_BITS[g * 2 + kind], vals = H_VALS[g * 2 + kind];
    let code = 0, k = 0;
    for (let len = 1; len <= 16; len++) {
      for (let i = 0; i < bits[len - 1]; i++) {
        const sym = vals[k++];
        if (kind === 0) { DC_CODE[g][sym] = code; DC_LEN[g][sym] = len; }
        else { AC_CODE[g][sym] = code; AC_LEN[g][sym] = len; }
        code++;
      }
      code <<= 1;
    }
  }
}
const FDCT_TMP = new Float32Array(64);
function fdctBlock(plane, pw, r0, c0, out, off) {
  for (let y = 0; y < 8; y++) {
    const base = (r0 + y) * pw + c0;
    for (let u = 0; u < 8; u++) {
      const cb = u * 8; let s = 0;
      for (let x = 0; x < 8; x++) s += HDCT[cb + x] * plane[base + x];
      FDCT_TMP[y * 8 + u] = s;
    }
  }
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      const cb = v * 8; let s = 0;
      for (let y = 0; y < 8; y++) s += HDCT[cb + y] * FDCT_TMP[y * 8 + u];
      out[off + v * 8 + u] = 0.25 * s;
    }
  }
}
function bitSize(v) { let a = v < 0 ? -v : v, s = 0; while (a) { s++; a >>= 1; } return s; }

// sRGB ICC profile (littleCMS built-in sRGB, 588 bytes, free to use)
const ICC_SRGB = (() => {
  const s = 'AAACTGxjbXMEQAAAbW50clJHQiBYWVogB+oADAAZABMALgAXYWNzcEFQUEwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPbWAAEA' +
    'AAAA0y1sY21zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALZGVzYwAAAQgAAAA2Y3BydAAA' +
    'AUAAAABMd3RwdAAAAYwAAAAUY2hhZAAAAaAAAAAsclhZWgAAAcwAAAAUYlhZWgAAAeAAAAAUZ1hZWgAAAfQAAAAUclRSQwAAAggA' +
    'AAAgZ1RSQwAAAggAAAAgYlRSQwAAAggAAAAgY2hybQAAAigAAAAkbWx1YwAAAAAAAAABAAAADGVuVVMAAAAaAAAAHABzAFIARwBC' +
    'ACAAYgB1AGkAbAB0AC0AaQBuAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAADAAAAAcAE4AbwAgAGMAbwBwAHkAcgBpAGcAaAB0ACwA' +
    'IAB1AHMAZQAgAGYAcgBlAGUAbAB5WFlaIAAAAAAAAPbWAAEAAAAA0y1zZjMyAAAAAAABDEIAAAXe///zJQAAB5MAAP2Q///7of//' +
    '/aIAAAPcAADAblhZWiAAAAAAAABvoAAAOPUAAAOQWFlaIAAAAAAAACSfAAAPhAAAtsNYWVogAAAAAAAAYpcAALeHAAAY2XBhcmEA' +
    'AAAAAAMAAAACZmYAAPKnAAANWQAAE9AAAApbY2hybQAAAAAAAwAAAACj1wAAVHsAAEzNAACZmgAAJmYAAA9c';
  const b = atob(s), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
})();
const ICC_HEADER = [0x49, 0x43, 0x43, 0x5F, 0x50, 0x52, 0x4F, 0x46, 0x49, 0x4C, 0x45, 0];

function cyberDateTime(d) {
  const p2 = n => (n < 10 ? '0' + n : '' + n);
  if (typeof d === 'string') {
    const m = /^(\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2})$/.exec(d);
    if (m) return m[1];
    d = new Date(d);
  }
  if (!(d instanceof Date) || isNaN(d.getTime())) d = new Date();
  return d.getFullYear() + ':' + p2(d.getMonth() + 1) + ':' + p2(d.getDate()) + ' ' +
    p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}
// compact prototype EXIF 0221: Make SONY, Model DSC-W80, Software, DateTime,
// ISOSpeedRatings, ExifVersion 0221, DateTimeOriginal/Digitized, ColorSpace 1
function cyberBuildExif(dateStr, iso) {
  const asc = s => { const a = []; for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i) & 255); a.push(0); return a; };
  const make = asc('SONY'), model = asc('DSC-W80'), soft = asc('KC7 emulation - Cyber-shot prototype'), dt = asc(dateStr);
  const isoV = Math.max(1, Math.min(65535, Math.round(iso || 100)));
  const mkO = 74, mdO = mkO + make.length, swO = mdO + model.length, dtO = swO + soft.length;
  let exifO = dtO + dt.length; if (exifO & 1) exifO++;
  const dtoO = exifO + 2 + 5 * 12 + 4, dtdO = dtoO + dt.length;
  const b = new Uint8Array(6 + dtdO + dt.length);
  const B = [0x45, 0x78, 0x69, 0x66, 0, 0];
  for (let i = 0; i < 6; i++) b[i] = B[i];
  const T = 6;
  const u16 = (o, v) => { b[T + o] = v & 255; b[T + o + 1] = (v >> 8) & 255; };
  const u32 = (o, v) => { b[T + o] = v & 255; b[T + o + 1] = (v >> 8) & 255; b[T + o + 2] = (v >> 16) & 255; b[T + o + 3] = (v >>> 24) & 255; };
  const put = (o, arr) => { for (let i = 0; i < arr.length; i++) b[T + o + i] = arr[i]; };
  const ent = (e, tag, type, count, val) => { u16(e, tag); u16(e + 2, type); u32(e + 4, count); u32(e + 8, val); };
  u16(0, 0x4949); u16(2, 42); u32(4, 8);
  u16(8, 5);
  ent(10, 0x010F, 2, make.length, mkO);
  ent(22, 0x0110, 2, model.length, mdO);
  ent(34, 0x0131, 2, soft.length, swO);
  ent(46, 0x0132, 2, dt.length, dtO);
  ent(58, 0x8769, 4, 1, exifO);
  u32(70, 0);
  put(mkO, make); put(mdO, model); put(swO, soft); put(dtO, dt);
  u16(exifO, 5);
  ent(exifO + 2, 0x8827, 3, 1, isoV);
  const exv = exifO + 14, dtoE = exifO + 26, dtdE = exifO + 38, csE = exifO + 50;
  u16(exv, 0x9000); u16(exv + 2, 7); u32(exv + 4, 4);
  b[T + exv + 8] = 0x30; b[T + exv + 9] = 0x32; b[T + exv + 10] = 0x32; b[T + exv + 11] = 0x31;
  ent(dtoE, 0x9003, 2, dt.length, dtoO);
  ent(dtdE, 0x9004, 2, dt.length, dtdO);
  ent(csE, 0xA001, 3, 1, 1);
  u32(exifO + 62, 0);
  put(dtoO, dt); put(dtdO, dt);
  return b;
}

function cyberEncodeJPEG(img, opts) {
  opts = opts || {};
  const w = img.width, h = img.height, src = img.data;
  const hasDct = !!(opts.dct && opts.dct.Yc);
  // with opts.dct the pixels are not read (worker path: dimensions only)
  if (!w || !h || (!hasDct && (!src || src.length < w * h * 4))) throw new Error('cyber encodeJPEG: bad image');
  const mcuW = 16, mcuH = 8;
  const mcusX = Math.ceil(w / mcuW), mcusY = Math.ceil(h / mcuH);
  const pw = mcusX * mcuW, ph = mcusY * mcuH, cw = mcusX * 8, ch = mcusY * 8;
  // opts.dct: ready-made FDCT coefficients (same layout as Yc/Cbc/Crc below)
  // from the WebGPU DCT pass; when absent the coefficients are computed here.
  let ybw, ybh, cbw, cbh, Yc, Cbc, Crc;
  if (opts.dct && opts.dct.Yc) {
    Yc = opts.dct.Yc; Cbc = opts.dct.Cbc; Crc = opts.dct.Crc;
    ybw = opts.dct.ybw; ybh = opts.dct.ybh; cbw = opts.dct.cbw; cbh = opts.dct.cbh;
  } else {
  const Yp = new Float32Array(pw * ph), Cbp = new Float32Array(cw * ch), Crp = new Float32Array(cw * ch);
  for (let y = 0; y < ph; y++) {
    const sy = y < h ? y : h - 1;
    for (let x = 0; x < pw; x++) {
      const sx = x < w ? x : w - 1, p = (sy * w + sx) * 4;
      Yp[y * pw + x] = 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2] - 128;
    }
  }
  // 4:2:2 chroma: average each horizontal pair of source pixels
  for (let cy = 0; cy < ch; cy++) {
    const yy = Math.min(h - 1, cy);
    for (let cx = 0; cx < cw; cx++) {
      const x0 = Math.min(w - 1, cx * 2), x1 = Math.min(w - 1, cx * 2 + 1);
      const p0 = (yy * w + x0) * 4, p1 = (yy * w + x1) * 4;
      const r = (src[p0] + src[p1]) * 0.5;
      const g = (src[p0 + 1] + src[p1 + 1]) * 0.5;
      const b = (src[p0 + 2] + src[p1 + 2]) * 0.5;
      Cbp[cy * cw + cx] = -0.168736 * r - 0.331264 * g + 0.5 * b;
      Crp[cy * cw + cx] = 0.5 * r - 0.418688 * g - 0.081312 * b;
    }
  }
  ybw = pw >> 3; ybh = ph >> 3; cbw = cw >> 3; cbh = ch >> 3;
  Yc = new Float32Array(ybw * ybh * 64); Cbc = new Float32Array(cbw * cbh * 64); Crc = new Float32Array(cbw * cbh * 64);
  for (let by = 0; by < ybh; by++) for (let bx = 0; bx < ybw; bx++) fdctBlock(Yp, pw, by * 8, bx * 8, Yc, (by * ybw + bx) * 64);
  for (let by = 0; by < cbh; by++) for (let bx = 0; bx < cbw; bx++) {
    fdctBlock(Cbp, cw, by * 8, bx * 8, Cbc, (by * cbw + bx) * 64);
    fdctBlock(Crp, cw, by * 8, bx * 8, Crc, (by * cbw + bx) * 64);
  }
  }

  function buildHeader(qs) {
    const b = [];
    const u8 = v => { b.push(v & 255); };
    const u16 = v => { b.push((v >> 8) & 255, v & 255); };
    u8(0xFF); u8(0xD8);
    const exif = cyberBuildExif(cyberDateTime(opts.date || new Date()), opts.iso === undefined ? 100 : opts.iso);
    u8(0xFF); u8(0xE1); u16(2 + exif.length);
    for (let k = 0; k < exif.length; k++) u8(exif[k]);
    u8(0xFF); u8(0xE2); u16(2 + 14 + ICC_SRGB.length);
    for (let k = 0; k < 12; k++) u8(ICC_HEADER[k]);
    u8(1); u8(1);
    for (let k = 0; k < ICC_SRGB.length; k++) u8(ICC_SRGB[k]);
    u8(0xFF); u8(0xDB); u16(132);
    u8(0); for (let k = 0; k < 64; k++) u8(qs[k]);
    u8(1); for (let k = 0; k < 64; k++) u8(qs[64 + k]);
    let dlen = 2;
    for (let i = 0; i < 4; i++) dlen += 1 + 16 + H_VALS[i].length;
    u8(0xFF); u8(0xC4); u16(dlen);
    const ids = [0x00, 0x10, 0x01, 0x11];
    for (let i = 0; i < 4; i++) {
      u8(ids[i]);
      for (let k = 0; k < 16; k++) u8(H_BITS[i][k]);
      for (let k = 0; k < H_VALS[i].length; k++) u8(H_VALS[i][k]);
    }
    u8(0xFF); u8(0xC0); u16(17); u8(8); u16(h); u16(w); u8(3);
    u8(1); u8(0x21); u8(0);   // Y 2x1 (4:2:2 horizontal)
    u8(2); u8(0x11); u8(1);
    u8(3); u8(0x11); u8(1);
    u8(0xFF); u8(0xDA); u16(12); u8(3);
    u8(1); u8(0x00); u8(2); u8(0x11); u8(3); u8(0x11);
    u8(0); u8(63); u8(0);
    return Uint8Array.from(b);
  }
  function makeSink(write) {
    return {
      write: write, buf: new Uint8Array(1 << 18), pos: 0, bitBuf: 0, bitCnt: 0,
      bits: 0, dcBits: 0,
      ensure(extra) {
        if (this.pos + extra > this.buf.length) {
          let len = this.buf.length * 2;
          while (len < this.pos + extra) len *= 2;
          const nb = new Uint8Array(len); nb.set(this.buf.subarray(0, this.pos)); this.buf = nb;
        }
      }
    };
  }
  function putBits(s, v, len) {
    s.bitBuf = (s.bitBuf << len) | (v & ((1 << len) - 1));
    s.bitCnt += len;
    while (s.bitCnt >= 8) {
      s.bitCnt -= 8;
      const bb = (s.bitBuf >>> s.bitCnt) & 255;
      s.ensure(2);
      s.buf[s.pos++] = bb;
      if (bb === 0xFF) s.buf[s.pos++] = 0;
    }
    s.bitBuf &= (1 << s.bitCnt) - 1;
  }
  function flushBits(s) {
    if (s.bitCnt > 0) { const pad = 8 - s.bitCnt; putBits(s, (1 << pad) - 1, pad); }
  }
  function emitBlock(s, coef, off, qs, qoff, g, prev, ac) {
    const v = coef[off] / qs[qoff];
    const dc = v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5);
    const diff = dc - prev;
    const sz2 = bitSize(diff);
    if (sz2 > 11) throw new Error('cyber encodeJPEG: DC out of range');
    if (s.write) {
      putBits(s, DC_CODE[g][sz2], DC_LEN[g][sz2]);
      if (sz2) putBits(s, diff < 0 ? diff + (1 << sz2) - 1 : diff, sz2);
    } else { s.bits += DC_LEN[g][sz2] + sz2; s.dcBits += DC_LEN[g][sz2] + sz2; }
    if (!ac) return dc;
    const acC = AC_CODE[g], acL = AC_LEN[g];
    let run = 0;
    for (let k = 1; k < 64; k++) {
      const vv = coef[off + ZIGZAG[k]] / qs[qoff + k];
      const q = vv < 0 ? -Math.floor(-vv + 0.5) : Math.floor(vv + 0.5);
      if (q === 0) { run++; continue; }
      while (run > 15) {
        if (s.write) putBits(s, acC[0xF0], acL[0xF0]); else s.bits += acL[0xF0];
        run -= 16;
      }
      const sz = bitSize(q);
      if (sz > 10) throw new Error('cyber encodeJPEG: AC out of range');
      const sym = (run << 4) | sz;
      if (s.write) {
        putBits(s, acC[sym], acL[sym]);
        putBits(s, q < 0 ? q + (1 << sz) - 1 : q, sz);
      } else s.bits += acL[sym] + sz;
      run = 0;
    }
    if (run > 0) {
      if (s.write) putBits(s, acC[0], acL[0]); else s.bits += acL[0];
    }
    return dc;
  }
  function scan(s, qs, stride) {
    let py = 0, pb = 0, pr = 0, mcu = 0;
    for (let my = 0; my < mcusY; my++) {
      for (let mx = 0; mx < mcusX; mx++) {
        const ac = stride === 1 || mcu % stride === 0;
        py = emitBlock(s, Yc, (my * ybw + mx * 2) * 64, qs, 0, 0, py, ac);
        py = emitBlock(s, Yc, (my * ybw + mx * 2 + 1) * 64, qs, 0, 0, py, ac);
        const coff = (my * cbw + mx) * 64;
        pb = emitBlock(s, Cbc, coff, qs, 64, 1, pb, ac);
        pr = emitBlock(s, Crc, coff, qs, 64, 1, pr, ac);
        mcu++;
      }
    }
    if (s.write) flushBits(s);
  }

  const totalMcus = mcusX * mcusY;
  const budgetBpp = opts.bpp || CYBER_BPP.standard;
  const budget = budgetBpp * w * h / 8;
  const stride = opts.stride !== undefined ? Math.max(1, opts.stride | 0) : (totalMcus >= 600 ? 4 : 1);
  let chosen;
  if (opts.qset !== undefined) chosen = Math.max(0, Math.min(CYBER_Q.length - 1, opts.qset | 0));
  else {
    chosen = CYBER_Q.length - 1;
    const cs = makeSink(false);
    const sampled = Math.ceil(totalMcus / stride);
    for (let i = 0; i < CYBER_Q.length; i++) {
      cs.bits = 0; cs.dcBits = 0;
      scan(cs, CYBER_Q[i], stride);
      const fullBits = cs.dcBits + (cs.bits - cs.dcBits) * totalMcus / sampled;
      const hlen = buildHeader(CYBER_Q[0]).length;
      const est = hlen + Math.ceil((fullBits / 8) * 1.006);
      if (est <= budget) { chosen = i; break; }
    }
  }
  const qs = CYBER_Q[chosen];
  const header = buildHeader(qs);
  const ws = makeSink(true);
  scan(ws, qs, 1);
  const out = new Uint8Array(header.length + ws.pos + 2);
  out.set(header, 0); out.set(ws.buf.subarray(0, ws.pos), header.length);
  out[out.length - 2] = 0xFF; out[out.length - 1] = 0xD9;
  let sumY = 0, sumC = 0;
  for (let k = 0; k < 64; k++) { sumY += qs[k]; sumC += qs[64 + k]; }
  return { data: out, qset: chosen, sets: CYBER_Q.length, mode: '422', bpp: budgetBpp,
    bytes: out.length, sumY: sumY, sumC: sumC, dri: 0, stride: stride };
}

/* ---------- camera profile metadata (registry entry) ---------- */
const CYBER_PROFILE = {
  id: 'cyber',
  make: 'SONY',
  model: 'DSC-W80',
  software: 'KC7 emulation - Cyber-shot prototype',
  label: 'CYB',
  name: 'Sony Cyber-shot DSC-W80',
  mark: 'Cyber-shot',
  title: 'Sony Cyber-shot rendering prototype',
  version: CYBER_VERSION,
  exportsKey: 'CYBER',
  filePrefix: 'cyber_proto',
  isoValues: CYBER_ISO_VALUES,
  defaultIso: 100,
  hasModes: true,
  modes: CYBER_MODE_LIST,
  modeInfo: CYBER_MODES,
  defaultMode: 'standard',
  hasQuality: false,
  // 5.8 mm lens on a 1/2.5" sensor = 35 mm equivalent wide end (W80);
  // iPhone main camera 24 mm equivalent -> centre 24/35 of a 4:3 frame
  cropScale: 24 / 35
};

root.CYBER = {
  version: CYBER_VERSION,
  process: cyberProcess,
  encodeJPEG: cyberEncodeJPEG,
  Q: CYBER_Q,
  ISO: CYBER_ISO,
  modes: CYBER_MODES,
  modeList: CYBER_MODE_LIST,
  curveCode: cyberCurveCode,
  toneTable: CYBER_KODAK_Y,
  vividTone: cyberVividTone,
  profile: CYBER_PROFILE,
  bpp: CYBER_BPP,
  gpuTables: { LIN: LIN, ENC: ENC, TONE: CYBER_TONE, CF: CYBER_CF, HD: CYBER_HD, DL: CYBER_DL, HDCT: HDCT }
};
})(typeof window !== 'undefined' ? window : (typeof module !== 'undefined' ? module.exports : globalThis));
