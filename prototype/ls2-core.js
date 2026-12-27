/* =====================================================================
   Panasonic Lumix DMC-LS2 (2006) rendering core — camera profile v1.0
   ---------------------------------------------------------------------
   Independent camera module. It shares no measured value with the F30
   profile. Generic image maths (sRGB transfer, Lab, gaussian blur,
   chroma field, DCT, standard Huffman tables, sRGB ICC profile) is
   repeated here so the module runs alone in a browser or in Node.

   Measured on 79 original DMC-LS2 files (reference/lumix/raw):
   research/lumix-ls2-image-science.md, experiments/ls2_*.txt.

   Public object: window.LS2 = { version, process, encodeJPEG, Q, ISO,
   modes, modeList, curveCode, toneTable, profile, bpp, gpuTables }.
   gpuTables holds the measured arrays the WebGPU path uses (compact-gpu.js);
   encodeJPEG accepts precomputed FDCT coefficients through opts.dct.
   ===================================================================== */
(function (root) {
'use strict';

const LS2_VERSION = 'ls2-core-1.0';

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

/* ---------- generic random + blur + chroma field ---------- */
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
// Reusable scratch planes for ls2Process (same reason as in the F30 core:
// avoids about 40 bytes of garbage per pixel on every preview frame).
const L_SCR = { n: 0, R: null, G: null, B: null, R2: null, G2: null, B2: null, out: null, N1: null, N2: null };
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

/* ---------- LS2 tone response ----------
   Kodak Gray Scale (same reflectance table as the F30 notes), measured
   on LS2hMULTI2560F.JPG at 20 strip steps: reflectance r -> output code.
   White step code 224.5. Input white maps to 255 (exposure anchor,
   ASSUMPTION same as the F30 profile); hard clip above the white step,
   as in bright LS2 files (for example 6.4 % of pixels >= 251 in
   LS2DB_COOL.JPG).
   Below the darkest step (r 0.01259, code 19.9) the measured shadow
   slope in linear light (1.03, steps 15-18) continues to zero light. */
const KODAK_R = [1.0, 0.79433, 0.63096, 0.50119, 0.39811, 0.31623, 0.25119,
  0.19953, 0.15849, 0.12589, 0.1, 0.07943, 0.0631, 0.05012, 0.03981,
  0.03162, 0.02512, 0.01995, 0.01585, 0.01259];
const LS2_KODAK_Y = [224.5, 207.8, 190.4, 170.9, 156.1, 136.8, 123.5, 109.5, 94.9, 83.5,
  70.3, 58.6, 49.8, 43.0, 37.3, 31.6, 27.9, 24.1, 20.5, 19.9];
const LS2_LOGR = KODAK_R.map(Math.log10);
const LS2_GAIN = 255 / 224.5;
const LS2_SHADOW_P = 1.03;
const LS2_LAST_LIN = srgbToLin(LS2_KODAK_Y[19] / 255);
function ls2CurveCode(r){
  if (r <= 0) return 0;
  if (r < KODAK_R[19]) {
    const L = LS2_LAST_LIN * Math.pow(r / KODAK_R[19], LS2_SHADOW_P);
    return 255 * linToSrgb(L);
  }
  if (r >= KODAK_R[0]) return 255;
  const lr = Math.log10(r);
  for (let i = 0; i < 19; i++) {
    if (r <= KODAK_R[i] && r >= KODAK_R[i + 1]) {
      const t = (lr - LS2_LOGR[i + 1]) / (LS2_LOGR[i] - LS2_LOGR[i + 1]);
      return LS2_KODAK_Y[i + 1] + t * (LS2_KODAK_Y[i] - LS2_KODAK_Y[i + 1]);
    }
  }
  return LS2_KODAK_Y[19];
}
const TN = 4096;
const LS2_TONE = new Float32Array(TN + 1);
for (let i = 0; i <= TN; i++) {
  const s = Math.pow(i / TN, 2);
  const code = Math.min(255, ls2CurveCode(s) * LS2_GAIN);
  const yOut = srgbToLin(code / 255);
  LS2_TONE[i] = s > 0 ? yOut / s : 0;
}

/* ---------- LS2 colour bands (Standard picture adjustment) ----------
   Lab LCh hue bands that agree in sign on both LS2 charts: DaveBox
   (LS2DB_STD) and the multi target (LS2hMULTI2560F), each against the
   published ColorChecker sRGB values:
   red 26.6: +20% chroma, +4 deg; moderate red 19.5: +5%, -8 deg;
   orange 63.4: +13%, +3 deg; orange-yellow 79: +5%, +4 deg;
   yellow 92.7: +2.7 deg; yellow green 116.3: +6%, -5.4 deg;
   green 141.2: +6%, -3.7 deg; foliage 127.8: +35%, -8.8 deg;
   cyan 229.8: +16%, +18 deg; bluish green 177.1: -10%, +15 deg;
   blue series 271-298 (blue, blue flower, purplish blue, blue sky):
   +30% chroma; purple 316: +33%, -3 deg; magenta 342.4: +23%, -7.5 deg.
   Blue-sky, skin and yellow chroma deltas conflicted between the two
   charts (different light), so those use only the shared signs. */
const LS2_BANDN = 720;
const LS2_CF = new Float32Array(LS2_BANDN + 1), LS2_HD = new Float32Array(LS2_BANDN + 1);
for (let i = 0; i <= LS2_BANDN; i++) {
  const h = i * 0.5;
  const b = (h0, s) => Math.exp(-Math.pow((h - h0) / s, 2));
  LS2_CF[i] = 1 + 0.20 * b(26.6, 8) + 0.05 * b(19.5, 5.5) + 0.13 * b(63.4, 9)
    + 0.05 * b(79, 8) + 0.06 * b(116.3, 7) + 0.06 * b(141.2, 8) + 0.35 * b(127.8, 6.5)
    + 0.16 * b(229.8, 12) - 0.10 * b(177.1, 8) + 0.30 * b(283, 22)
    + 0.33 * b(316, 9) + 0.23 * b(342.4, 9);
  LS2_HD[i] = 4.0 * b(26.6, 8) - 8.0 * b(19.5, 5.5) + 3.0 * b(63.4, 9) + 4.0 * b(79, 8)
    + 2.7 * b(92.7, 8) - 5.4 * b(116.3, 7) - 3.7 * b(141.2, 8) - 8.8 * b(127.8, 6.5)
    + 18.0 * b(229.8, 12) + 15.0 * b(177.1, 8) - 3.0 * b(316, 9) - 7.5 * b(342.4, 9);
}

/* ---------- LS2 camera settings measured on LS2DB_* (same scene, same
   exposure, ISO 80): Picture Adjustment Natural / Standard / Vivid and
   Colour Effect Cool / Warm / B&W / Sepia. Natural vs Standard: chroma
   x 0.884 (sd 0.03) and L* -1.3. Vivid vs Standard: chroma x 1.173
   (sd 0.06). Cool and Warm: linear-light channel gains fitted on the
   24 patches (rms 0.031 / 0.022): Cool R 0.730 G 0.951 B 1.340;
   Warm R 1.161 G 0.946 B 0.645. B&W = Rec.601 luma of the colour image.
   Sepia = that luma plus measured offsets R +26.5, G -9.5, B -30.5. */
const LS2_MODES = {
  natural:  { id: 'natural',  label: 'Natural',  code: 'NAT',  kind: 'picture', chroma: 0.88, lift: 0.953 },
  standard: { id: 'standard', label: 'Standard', code: 'STD',  kind: 'picture', chroma: 1.0, lift: 1.0 },
  vivid:    { id: 'vivid',    label: 'Vivid',    code: 'VIV',  kind: 'picture', chroma: 1.17, lift: 1.0 },
  cool:     { id: 'cool',     label: 'Cool',     code: 'COOL', kind: 'effect', gains: [0.73, 0.951, 1.34] },
  warm:     { id: 'warm',     label: 'Warm',     code: 'WARM', kind: 'effect', gains: [1.161, 0.946, 0.645] },
  bw:       { id: 'bw',       label: 'B&W',      code: 'B&W',  kind: 'effect' },
  sepia:    { id: 'sepia',    label: 'Sepia',    code: 'SEP',  kind: 'effect' }
};
const LS2_MODE_LIST = ['natural', 'standard', 'vivid', 'cool', 'warm', 'bw', 'sepia'];

/* ---------- LS2 ISO noise and detail model ----------
   Saved-file measurements: DaveBox ISO series LS2DBI080..400 (24 patches,
   sigma luma / chroma), PB daylight flats at ISO 80 (luma sigma 1.1-1.2,
   chroma 2.1-2.5), SLI still life 100/200/400. LS2 has a much higher
   chroma floor than the F30 (about 2.3 at ISO 80, 7 at ISO 400) and
   visible luma noise in shadows at ISO 400 (sigma 7 at code 30, 0.7 at
   code 244). Edge rise 10-90 % on the ISO-12233 target: 2.44 px at ISO 80
   (centre 1.76, edges 2.4-2.8), no sharpening overshoot; 3.2-4.0 px at
   ISO 400. blur = gaussian sigma at the 2560 px long-side reference,
   scaled with the image long side; the wider edge blur adds 0.70 px in
   quadrature and fades in from 35 % of the half frame to the frame edge.
   Core check at 2048 px: 2.23 px ISO 80 centre, 2.69 px right edge,
   3.07 px ISO 200, 3.72 px ISO 400. */
const LS2_ISO = {
  80:  { y: 1.25, c: 2.60, blur: 1.05 },
  100: { y: 1.55, c: 3.00, blur: 1.05 },
  200: { y: 1.85, c: 4.60, blur: 1.40 },
  400: { y: 5.80, c: 7.20, blur: 1.75 }
};
const LS2_ISO_VALUES = [80, 100, 200, 400];
const LS2_DETAIL_REF = 2560;
const LS2_CORNER_SIGMA = 0.70;
const LS2_NOISE_REF = 2048;
const LS2_CW = 0.75;                   // generator sigma / saved chroma sigma (after JPEG)
function ls2WY(yc){
  if (yc <= 40) return 1;
  if (yc <= 74) return 1 - (yc - 40) * (0.15 / 34);
  if (yc <= 111) return 0.85 - (yc - 74) * (0.30 / 37);
  if (yc <= 158) return 0.55 - (yc - 111) * (0.25 / 47);
  if (yc <= 204) return 0.30 - (yc - 158) * (0.15 / 46);
  if (yc <= 244) return 0.15 - (yc - 204) * (0.12 / 40);
  return 0.03;
}
function ls2WC(yc){
  if (yc <= 140) return 1;
  if (yc <= 158) return 1 - (yc - 140) * (0.04 / 18);
  if (yc <= 204) return 0.96 - (yc - 158) * (0.34 / 46);
  if (yc <= 244) return 0.62 - (yc - 204) * (0.42 / 40);
  return 0.20;
}

function ls2Process(img, opts){
  opts = opts || {};
  const isoV = LS2_ISO[opts.iso] ? Number(opts.iso) : 80;
  const iso = LS2_ISO[isoV];
  const modeId = (opts.mode && LS2_MODES[opts.mode]) ? opts.mode : 'standard';
  const mode = LS2_MODES[modeId];
  const strength = opts.strength === undefined ? 1 : Math.max(0, Math.min(1, opts.strength));
  const w = img.width, h = img.height, n = w * h, src = img.data;
  if (L_SCR.n !== n) {
    L_SCR.n = n;
    L_SCR.R = new Float32Array(n); L_SCR.G = new Float32Array(n); L_SCR.B = new Float32Array(n);
    L_SCR.R2 = new Float32Array(n); L_SCR.G2 = new Float32Array(n); L_SCR.B2 = new Float32Array(n);
    L_SCR.out = new Uint8ClampedArray(n * 4);
    L_SCR.N1 = new Float32Array(n); L_SCR.N2 = new Float32Array(n);
  }
  const R = L_SCR.R, G = L_SCR.G, B = L_SCR.B;
  for (let i = 0, p = 0; i < n; i++, p += 4) { R[i] = LIN[src[p]]; G[i] = LIN[src[p + 1]]; B[i] = LIN[src[p + 2]]; }

  // optical / processing softness: base blur grows with ISO; a wider blur fades in toward the frame edges
  const ds = Math.max(w, h) / LS2_DETAIL_REF;
  const sC = iso.blur * ds;
  const sE = Math.sqrt(iso.blur * iso.blur + LS2_CORNER_SIGMA * LS2_CORNER_SIGMA) * ds;
  let R2 = null, G2 = null, B2 = null, corner = false;
  if (sE > 0.05) {
    R2 = L_SCR.R2; G2 = L_SCR.G2; B2 = L_SCR.B2;
    R2.set(R); G2.set(G); B2.set(B);
    blurChannel(R2, w, h, sE); blurChannel(G2, w, h, sE); blurChannel(B2, w, h, sE);
    if (sC > 0.05) { blurChannel(R, w, h, sC); blurChannel(G, w, h, sC); blurChannel(B, w, h, sC); }
    corner = true;
  }

  const RAD = 180 / Math.PI, DEG = Math.PI / 180;
  const out = L_SCR.out;
  const noiseOn = opts.noise !== false;
  let N1 = null, N2 = null;
  if (noiseOn && mode.id !== 'bw' && mode.id !== 'sepia') {
    const cell = opts.noiseCell ? Math.max(1, opts.noiseCell | 0) : Math.max(1, Math.round(4 * Math.max(w, h) / LS2_NOISE_REF));
    N1 = L_SCR.N1; N2 = L_SCR.N2;
    chromaField(N1, w, h, cell); chromaField(N2, w, h, cell);
  }
  const bwsep = mode.id === 'bw' || mode.id === 'sepia';
  const gains = mode.gains || null;
  const pic = mode.chroma || 1, lift = mode.lift || 1;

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
      // colour bands in Lab LCh, with the Natural/Vivid chroma scaling
      const mxC = Math.max(r, g, b), mnC = Math.min(r, g, b);
      if (mxC - mnC > 0.0015) {
        linToLab(r, g, b, LAB);
        const L = LAB[0];
        const C = Math.sqrt(LAB[1] * LAB[1] + LAB[2] * LAB[2]);
        if (C > 1) {
          let hh = Math.atan2(LAB[2], LAB[1]) * RAD; if (hh < 0) hh += 360;
          const satw = Math.min(1, Math.max(0, (C - 6) / 8));
          const bi = Math.min(LS2_BANDN, Math.round(hh * 2));
          let cf = 1 + (LS2_CF[bi] - 1) * satw;
          const turn = LS2_HD[bi] * satw;
          if (pic !== 1) cf *= pic;
          const hd = hh + turn;
          // dark skin L* falls 3.5-3.9 below the reference through the tone curve alone (no L band)
          if (Math.abs(cf - 1) > 0.002 || Math.abs(turn) > 0.05) {
            const Lb = L;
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
      if (lift !== 1) { r *= lift; g *= lift; b *= lift; }
      // LS2 tone curve on linear luma
      const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      let kT;
      if (Y < 1e-7) kT = 0;
      else {
        let idx = Math.round(Math.sqrt(Math.min(1, Y)) * TN); if (idx > TN) idx = TN;
        kT = LS2_TONE[idx];
      }
      r *= kT; g *= kT; b *= kT;
      // Cool / Warm colour effect: measured linear-light channel gains
      if (gains) { r *= gains[0]; g *= gains[1]; b *= gains[2]; }
      // hue-preserving highlight clip: above linear 1.0 scale all three
      // channels by the same factor instead of clipping them separately
      const hiClip = Math.max(r, g, b);
      if (hiClip > 1) { const kClip = 1 / hiClip; r *= kClip; g *= kClip; b *= kClip; }
      let ri = Math.max(0, Math.min(4096, Math.round(r * 4096)));
      let gi = Math.max(0, Math.min(4096, Math.round(g * 4096)));
      let bi = Math.max(0, Math.min(4096, Math.round(b * 4096)));
      let ro = ENC[ri], go = ENC[gi], bo = ENC[bi];
      // B&W / Sepia colour effect
      if (bwsep) {
        const ly = 0.299 * ro + 0.587 * go + 0.114 * bo;
        if (mode.id === 'bw') { ro = go = bo = ly; }
        else { ro = Math.min(255, ly + 26.5); go = Math.max(0, ly - 9.5); bo = Math.max(0, ly - 30.5); }
      }
      // ISO noise
      if (noiseOn) {
        const yc = 0.2126 * ro + 0.7152 * go + 0.0722 * bo;
        const sigL = 0.90 + iso.y * ls2WY(yc);
        const nL = gauss() * sigL;
        if (bwsep) { ro += nL; go += nL; bo += nL; }
        else {
          const sigC = iso.c * ls2WC(yc) * LS2_CW;
          const n1 = N1[i] * sigC, n2 = N2[i] * sigC;
          ro += nL + n1; go += nL - 0.5 * n1 - 0.5 * n2; bo += nL + n2;
        }
      }
      if (strength < 1) {
        ro = src[p] + (ro - src[p]) * strength;
        go = src[p + 1] + (go - src[p + 1]) * strength;
        bo = src[p + 2] + (bo - src[p + 2]) * strength;
      }
      out[p] = ro; out[p + 1] = go; out[p + 2] = bo; out[p + 3] = 255;
    }
  }
  img.data.set(out);
  return img;
}

/* =====================================================================
   LS2 JPEG encoder (measured on 79 original DMC-LS2 files)
   - baseline JPEG, no JFIF APP0; APP1 Exif right after SOI (compact
     prototype EXIF, see below); prototype addition: APP2 sRGB ICC
   - quantisation: one of 20 measured (luma, chroma) table pairs
     (zigzag order), selected by a bits-per-pixel budget
   - always 4:2:2: landscape Y 2x1 (MCU 16x8), portrait Y 1x2 (MCU 8x16)
   - standard Annex K Huffman tables: one DHT segment in landscape,
     four single-table DHT segments in portrait
   - landscape: DRI segment with value 0 (no restart markers); portrait:
     no DRI segment. No restart markers in any LS2 file.
   ===================================================================== */
const LS2_Q = [
  [1,1,1,1,1,1,1,1,1,1,2,1,1,2,2,2,2,2,2,2,2,3,2,2,2,2,4,3,4,4,4,3,4,4,5,5,7,6,5,5,6,5,5,4,6,7,6,6,7,7,7,7,7,4,6,8,8,8,7,8,7,7,7,7,
   1,2,2,2,2,2,3,2,2,3,7,5,4,5,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7],
  [1,1,1,1,1,1,1,1,1,1,2,2,1,1,2,2,2,2,2,2,2,3,4,2,2,2,2,3,5,5,4,4,3,4,4,4,5,5,6,5,5,6,7,7,6,6,7,6,4,4,7,7,7,7,8,8,8,6,7,8,7,7,7,7,
   1,2,2,2,2,2,3,2,2,3,7,5,4,5,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7],
  [1,1,1,1,1,1,1,1,1,1,2,1,1,2,2,3,2,2,2,2,2,4,3,3,2,3,5,4,5,5,5,4,5,5,6,6,8,7,6,6,7,6,6,5,7,8,7,7,8,8,8,8,8,5,7,9,9,9,8,9,8,8,8,8,
   1,2,2,2,2,2,4,2,2,4,8,6,5,6,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8],
  [1,1,1,1,1,1,1,1,1,1,2,1,1,2,2,3,2,2,2,2,2,4,3,3,2,3,5,4,5,5,5,4,5,5,6,6,8,7,6,6,7,6,6,5,7,9,7,7,8,8,9,9,9,5,7,10,10,10,9,10,8,9,9,9,
   1,2,2,2,2,2,4,2,2,4,9,6,5,6,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,9],
  [1,1,1,1,1,1,1,1,1,1,2,1,1,2,2,3,2,2,2,2,2,4,3,3,2,3,5,4,5,5,5,4,5,5,6,6,9,7,6,6,7,6,6,5,7,10,7,7,9,9,10,10,10,5,7,11,11,11,10,11,9,10,10,10,
   1,2,2,2,2,2,4,2,2,4,10,6,5,6,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10],
  [1,1,1,1,1,1,1,1,1,1,2,1,1,2,2,4,2,2,2,2,2,5,4,4,2,4,6,5,6,6,6,5,6,6,7,7,10,8,7,7,8,7,7,6,8,11,8,8,10,10,11,11,11,6,8,12,12,12,11,12,10,11,11,11,
   1,2,2,2,2,2,5,2,2,5,11,7,6,7,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11],
  [1,1,1,1,1,1,1,1,1,1,2,2,1,1,2,2,2,2,2,2,4,5,6,4,2,4,4,5,7,7,6,6,5,6,6,6,7,7,8,7,7,8,10,10,8,8,11,8,6,6,11,11,11,10,12,12,12,8,10,12,11,11,11,11,
   1,2,2,2,2,2,5,2,2,5,11,7,6,7,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11],
  [1,1,1,1,1,1,1,1,1,1,3,1,1,3,3,4,3,3,3,3,3,5,4,4,3,4,6,5,6,6,6,5,6,6,8,8,10,9,8,8,9,8,8,6,9,11,9,9,10,10,11,11,11,6,9,13,13,13,11,13,10,11,11,11,
   1,3,3,3,3,3,5,3,3,5,11,8,6,8,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11,11],
  [1,1,1,1,1,1,1,1,1,1,3,1,1,3,3,4,3,3,3,3,3,6,4,4,3,4,7,6,7,7,7,6,7,7,9,9,12,10,9,9,10,9,9,7,10,13,10,10,12,12,13,13,13,7,10,14,14,14,13,14,12,13,13,13,
   1,3,3,3,3,3,6,3,3,6,13,9,7,9,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13],
  [2,2,2,2,2,2,2,2,2,2,3,2,2,3,3,5,3,3,3,3,3,6,5,5,3,5,8,6,8,8,8,6,8,8,9,9,13,11,9,9,11,9,9,8,11,14,11,11,13,13,14,14,14,8,11,16,16,16,14,16,13,14,14,14,
   2,3,3,3,3,3,6,3,3,6,14,9,8,9,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14],
  [2,2,2,2,2,2,2,2,2,2,3,2,2,3,3,5,3,3,3,3,3,7,5,5,3,5,8,7,8,8,8,7,8,8,10,10,13,11,10,10,11,10,10,8,11,15,11,11,13,13,15,15,15,8,11,16,16,16,15,16,13,15,15,15,
   2,3,3,3,3,3,7,3,3,7,15,10,8,10,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15],
  [2,2,2,2,2,2,2,2,2,2,3,2,2,3,3,5,3,3,3,3,3,7,5,5,3,5,8,7,8,8,8,7,8,8,10,10,14,12,10,10,12,10,10,8,12,15,12,12,14,14,15,15,15,8,12,17,17,17,15,17,14,15,15,15,
   2,3,3,3,3,3,7,3,3,7,15,10,8,10,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15],
  [2,2,2,2,2,2,2,2,2,2,4,2,2,4,4,5,4,4,4,4,4,7,5,5,4,5,9,7,9,9,9,7,9,9,11,11,14,12,11,11,12,11,11,9,12,16,12,12,14,14,16,16,16,9,12,18,18,18,16,18,14,16,16,16,
   2,4,4,4,4,4,7,4,4,7,16,11,9,11,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16],
  [2,2,2,2,2,2,2,2,2,2,4,2,2,4,4,5,4,4,4,4,4,7,5,5,4,5,9,7,9,9,9,7,9,9,11,11,15,13,11,11,13,11,11,9,13,16,13,13,15,15,16,16,16,9,13,18,18,18,16,18,15,16,16,16,
   2,4,4,4,4,4,7,4,4,7,16,11,9,11,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16],
  [2,2,2,2,2,2,2,2,2,2,4,4,2,2,4,4,4,4,4,4,5,7,9,5,4,5,5,7,11,11,9,9,7,9,9,9,11,11,13,11,11,13,15,15,13,13,16,13,9,9,16,16,16,15,18,18,18,13,15,18,16,16,16,16,
   2,4,4,4,4,4,7,4,4,7,16,11,9,11,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16],
  [2,2,2,2,2,2,2,2,2,2,4,2,2,4,4,6,4,4,4,4,4,8,6,6,4,6,9,8,9,9,9,8,9,9,11,11,15,13,11,11,13,11,11,9,13,17,13,13,15,15,17,17,17,9,13,19,19,19,17,19,15,17,17,17,
   2,4,4,4,4,4,8,4,4,8,17,11,9,11,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17],
  [2,2,2,2,2,2,2,2,2,2,4,2,2,4,4,6,4,4,4,4,4,8,6,6,4,6,10,8,10,10,10,8,10,10,12,12,16,14,12,12,14,12,12,10,14,17,14,14,16,16,17,17,17,10,14,19,19,19,17,19,16,17,17,17,
   2,4,4,4,4,4,8,4,4,8,17,12,10,12,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17],
  [2,2,2,2,2,2,2,2,2,2,4,2,2,4,4,6,4,4,4,4,4,8,6,6,4,6,10,8,10,10,10,8,10,10,12,12,16,14,12,12,14,12,12,10,14,18,14,14,16,16,18,18,18,10,14,20,20,20,18,20,16,18,18,18,
   2,4,4,4,4,4,8,4,4,8,18,12,10,12,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18],
  [2,2,2,2,2,2,2,2,2,2,5,2,2,5,5,7,5,5,5,5,5,9,7,7,5,7,11,9,11,11,11,9,11,11,14,14,18,16,14,14,16,14,14,11,16,20,16,16,18,18,20,20,20,11,16,23,23,23,20,23,18,20,20,20,
   2,5,5,5,5,5,9,5,5,9,20,14,11,14,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20],
  [6,6,6,6,6,6,6,6,6,6,12,6,6,12,12,18,12,12,12,12,12,24,18,18,12,18,30,24,30,30,30,24,30,30,36,36,48,42,36,36,42,36,36,30,42,54,42,42,48,48,54,54,54,30,42,60,60,60,54,60,48,54,54,54,
   6,12,12,12,12,12,24,12,12,24,54,36,30,36,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54,54],
];
/* Bit budgets measured on the reference files: Fine files end at 2.4-4.2 bpp
   (finest table that fits ~4.1 bpp; low-detail charts stay on set 1 at
   2.6-3.1 bpp); all three Normal files use the two coarsest sets (19, then
   20 when set 19 would exceed ~2 bpp). The camera's exact table-choice rule
   for Fine (which varies between sets 5 and 18 at similar bpp) is not fully
   reproducible — OPEN LIMIT, experiments/lumix-ls2-failed-approaches.md. */
const LS2_BPP = { fine: 4.10, normal: 2.00 };
const LS2_NORMAL_MIN_SET = 18;
const ZIGZAG = new Uint8Array([0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63]);
const HDCT = new Float32Array(64);
for (let u = 0; u < 8; u++) {
  const c = u === 0 ? Math.SQRT1_2 : 1;
  for (let x = 0; x < 8; x++) HDCT[u * 8 + x] = c * Math.cos((2 * x + 1) * u * Math.PI / 16);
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

/* compact prototype EXIF (Exif 2.2, little-endian TIFF) in APP1: Make
   Panasonic, Model DMC-LS2, Software "KC7 emulation - LS2 prototype", DateTime,
   ExifVersion 0220, DateTimeOriginal, DateTimeDigitized,
   ISOSpeedRatings, ColorSpace 1. The original LS2 APP1 is 14-27 kB
   (Panasonic MakerNote and preview); the prototype writes only the
   standard fields. No exposure fields: the exposure is the phone's. */
function ls2DateTime(d) {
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
function ls2BuildExif(dateStr, iso) {
  const asc = s => { const a = []; for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i) & 255); a.push(0); return a; };
  const make = asc('Panasonic'), model = asc('DMC-LS2'), soft = asc('KC7 emulation - LS2 prototype'), dt = asc(dateStr);
  const isoV = Math.max(1, Math.min(65535, Math.round(iso || 80)));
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
  u16(exv, 0x9000); u16(exv + 2, 7); u32(exv + 4, 4); b[T + exv + 8] = 0x30; b[T + exv + 9] = 0x32; b[T + exv + 10] = 0x32; b[T + exv + 11] = 0x30;
  ent(dtoE, 0x9003, 2, dt.length, dtoO);
  ent(dtdE, 0x9004, 2, dt.length, dtdO);
  ent(csE, 0xA001, 3, 1, 1);
  u32(exifO + 62, 0);
  put(dtoO, dt); put(dtdO, dt);
  return b;
}

function ls2EncodeJPEG(img, opts) {
  opts = opts || {};
  const w = img.width, h = img.height, src = img.data;
  const hasDct = !!(opts.dct && opts.dct.Yc);
  // with opts.dct the pixels are not read (worker path: dimensions only)
  if (!w || !h || (!hasDct && (!src || src.length < w * h * 4))) throw new Error('ls2 encodeJPEG: bad image');
  const portrait = h > w;
  const mode = portrait ? '422v' : '422h';   // LS2 writes 4:2:2 in both orientations
  const land = !portrait;
  const exifDate = ls2DateTime(opts.date || new Date());
  const exifISO = opts.iso === undefined ? 80 : opts.iso;
  const quality = opts.quality === 'normal' ? 'normal' : 'fine';
  const mcuW = land ? 16 : 8, mcuH = land ? 8 : 16;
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
  if (land) {
    // 4:2:2 horizontal: chroma averages 2 source pixels in x, 1 in y
    for (let cy = 0; cy < ch; cy++) {
      const sy = cy < h ? cy : h - 1;
      for (let cx = 0; cx < cw; cx++) {
        let r = 0, g = 0, b = 0;
        for (let dx = 0; dx < 2; dx++) {
          const xx = cx * 2 + dx, sx = xx < w ? xx : w - 1, p = (sy * w + sx) * 4;
          r += src[p]; g += src[p + 1]; b += src[p + 2];
        }
        r /= 2; g /= 2; b /= 2;
        Cbp[cy * cw + cx] = -0.168736 * r - 0.331264 * g + 0.5 * b;
        Crp[cy * cw + cx] = 0.5 * r - 0.418688 * g - 0.081312 * b;
      }
    }
  } else {
    // 4:2:2 vertical: chroma averages 2 source pixels in y, 1 in x
    for (let cy = 0; cy < ch; cy++) {
      const y0 = cy * 2, sy0 = y0 < h ? y0 : h - 1, sy1 = y0 + 1 < h ? y0 + 1 : h - 1;
      for (let cx = 0; cx < cw; cx++) {
        const sx = cx < w ? cx : w - 1;
        const p0 = (sy0 * w + sx) * 4, p1 = (sy1 * w + sx) * 4;
        const r = (src[p0] + src[p1]) / 2, g = (src[p0 + 1] + src[p1 + 1]) / 2, b = (src[p0 + 2] + src[p1 + 2]) / 2;
        Cbp[cy * cw + cx] = -0.168736 * r - 0.331264 * g + 0.5 * b;
        Crp[cy * cw + cx] = 0.5 * r - 0.418688 * g - 0.081312 * b;
      }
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
    const exif = ls2BuildExif(exifDate, exifISO);
    u8(0xFF); u8(0xE1); u16(2 + exif.length);
    for (let k = 0; k < exif.length; k++) u8(exif[k]);
    // prototype addition: sRGB ICC profile (original LS2 files are untagged)
    u8(0xFF); u8(0xE2); u16(2 + 14 + ICC_SRGB.length);
    for (let k = 0; k < 12; k++) u8(ICC_HEADER[k]);
    u8(1); u8(1);
    for (let k = 0; k < ICC_SRGB.length; k++) u8(ICC_SRGB[k]);
    if (land) {
      u8(0xFF); u8(0xDB); u16(132);
      u8(0); for (let k = 0; k < 64; k++) u8(qs[k]);
      u8(1); for (let k = 0; k < 64; k++) u8(qs[64 + k]);
    } else {
      u8(0xFF); u8(0xDB); u16(67); u8(0); for (let k = 0; k < 64; k++) u8(qs[k]);
      u8(0xFF); u8(0xDB); u16(67); u8(1); for (let k = 0; k < 64; k++) u8(qs[64 + k]);
    }
    u8(0xFF); u8(0xC0); u16(17); u8(8); u16(h); u16(w); u8(3);
    u8(1); u8(land ? 0x21 : 0x12); u8(0);
    u8(2); u8(0x11); u8(1);
    u8(3); u8(0x11); u8(1);
    const ids = [0x00, 0x10, 0x01, 0x11];
    if (land) {
      let dlen = 2;
      for (let i = 0; i < 4; i++) dlen += 1 + 16 + H_VALS[i].length;
      u8(0xFF); u8(0xC4); u16(dlen);
      for (let i = 0; i < 4; i++) {
        u8(ids[i]);
        for (let k = 0; k < 16; k++) u8(H_BITS[i][k]);
        for (let k = 0; k < H_VALS[i].length; k++) u8(H_VALS[i][k]);
      }
      // DRI segment with interval 0, as in the landscape LS2 files (no restarts)
      u8(0xFF); u8(0xDD); u16(4); u16(0);
    } else {
      for (let i = 0; i < 4; i++) {
        u8(0xFF); u8(0xC4); u16(2 + 1 + 16 + H_VALS[i].length);
        u8(ids[i]);
        for (let k = 0; k < 16; k++) u8(H_BITS[i][k]);
        for (let k = 0; k < H_VALS[i].length; k++) u8(H_VALS[i][k]);
      }
    }
    u8(0xFF); u8(0xDA); u16(12); u8(3);
    u8(1); u8(0x00); u8(2); u8(0x11); u8(3); u8(0x11);
    u8(0); u8(63); u8(0);
    return Uint8Array.from(b);
  }

  function makeSink(write) {
    return { write: write, bits: 0, dcBits: 0, buf: write ? new Uint8Array(1 << 20) : null, pos: 0, bitBuf: 0, bitCnt: 0 };
  }
  function ensure(s, n) {
    if (s.pos + n > s.buf.length) {
      let len = s.buf.length * 2;
      while (len < s.pos + n) len *= 2;
      const nb = new Uint8Array(len); nb.set(s.buf); s.buf = nb;
    }
  }
  function putBits(s, v, len) {
    s.bitBuf = (s.bitBuf << len) | (v & ((1 << len) - 1));
    s.bitCnt += len;
    while (s.bitCnt >= 8) {
      s.bitCnt -= 8;
      const b = (s.bitBuf >>> s.bitCnt) & 255;
      ensure(s, 2);
      s.buf[s.pos++] = b;
      if (b === 0xFF) s.buf[s.pos++] = 0;
    }
    s.bitBuf &= (1 << s.bitCnt) - 1;
  }
  function flushBits(s) {
    if (s.bitCnt > 0) { const pad = 8 - s.bitCnt; putBits(s, (1 << pad) - 1, pad); }
  }
  function emitBlock(s, coef, off, qs, qoff, g, prev, ac) {
    const dcv = coef[off] / qs[qoff];
    const dc = dcv < 0 ? -Math.floor(-dcv + 0.5) : Math.floor(dcv + 0.5);
    const diff = dc - prev;
    const sz2 = bitSize(diff);
    if (sz2 > 11) throw new Error('ls2 encodeJPEG: DC out of range');
    if (s.write) {
      putBits(s, DC_CODE[g][sz2], DC_LEN[g][sz2]);
      if (sz2) putBits(s, diff < 0 ? diff + (1 << sz2) - 1 : diff, sz2);
    } else { s.bits += DC_LEN[g][sz2] + sz2; s.dcBits += DC_LEN[g][sz2] + sz2; }
    if (!ac) return dc;
    const acC = AC_CODE[g], acL = AC_LEN[g];
    let run = 0;
    for (let k = 1; k < 64; k++) {
      const v = coef[off + ZIGZAG[k]] / qs[qoff + k];
      const q = v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5);
      if (q === 0) { run++; continue; }
      while (run > 15) {
        if (s.write) putBits(s, acC[0xF0], acL[0xF0]); else s.bits += acL[0xF0];
        run -= 16;
      }
      const sz = bitSize(q);
      if (sz > 10) throw new Error('ls2 encodeJPEG: AC out of range');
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
        if (land) {
          py = emitBlock(s, Yc, ((my * ybw) + mx * 2) * 64, qs, 0, 0, py, ac);
          py = emitBlock(s, Yc, ((my * ybw) + mx * 2 + 1) * 64, qs, 0, 0, py, ac);
        } else {
          py = emitBlock(s, Yc, (((my * 2) * ybw) + mx) * 64, qs, 0, 0, py, ac);
          py = emitBlock(s, Yc, (((my * 2 + 1) * ybw) + mx) * 64, qs, 0, 0, py, ac);
        }
        const coff = (my * cbw + mx) * 64;
        pb = emitBlock(s, Cbc, coff, qs, 64, 1, pb, ac);
        pr = emitBlock(s, Crc, coff, qs, 64, 1, pr, ac);
        mcu++;
      }
    }
    if (s.write) flushBits(s);
  }

  const totalMcus = mcusX * mcusY;
  const hlen = buildHeader(LS2_Q[0]).length + 2;
  const budget = (opts.bpp || LS2_BPP[quality]) * w * h / 8;
  const stride = opts.stride !== undefined ? Math.max(1, opts.stride | 0) : (totalMcus >= 600 ? 4 : 1);
  let chosen;
  if (opts.qset !== undefined) chosen = Math.max(0, Math.min(LS2_Q.length - 1, opts.qset | 0));
  else {
    chosen = LS2_Q.length - 1;
    const cs = makeSink(false);
    const sampled = Math.ceil(totalMcus / stride);
    const first = quality === 'normal' ? LS2_NORMAL_MIN_SET : 0;
    for (let i = first; i < LS2_Q.length; i++) {
      cs.bits = 0; cs.dcBits = 0;
      scan(cs, LS2_Q[i], stride);
      const fullBits = cs.dcBits + (cs.bits - cs.dcBits) * totalMcus / sampled;
      const est = hlen + Math.ceil((fullBits / 8) * 1.006);
      if (est <= budget) { chosen = i; break; }
    }
  }
  const qs = LS2_Q[chosen];
  const header = buildHeader(qs);
  const ws = makeSink(true);
  scan(ws, qs, 1);
  const out = new Uint8Array(header.length + ws.pos + 2);
  out.set(header, 0); out.set(ws.buf.subarray(0, ws.pos), header.length);
  out[out.length - 2] = 0xFF; out[out.length - 1] = 0xD9;
  let sumY = 0, sumC = 0;
  for (let k = 0; k < 64; k++) { sumY += qs[k]; sumC += qs[64 + k]; }
  return { data: out, qset: chosen, sets: LS2_Q.length, mode: mode, quality: quality,
    bytes: out.length, sumY: sumY, sumC: sumC, dri: 0, stride: stride };
}

/* ---------- camera profile metadata (registry entry) ---------- */
const LS2_PROFILE = {
  id: 'ls2',
  make: 'Panasonic',
  model: 'DMC-LS2',
  software: 'KC7 emulation - LS2 prototype',
  label: 'LS2',
  name: 'Panasonic Lumix DMC-LS2',
  mark: 'Lumix DMC-LS2',
  title: 'Panasonic Lumix DMC-LS2 rendering prototype',
  version: LS2_VERSION,
  exportsKey: 'LS2',
  filePrefix: 'ls2_proto',
  isoValues: LS2_ISO_VALUES,
  defaultIso: 80,
  hasModes: true,
  modes: LS2_MODE_LIST,
  modeInfo: LS2_MODES,
  defaultMode: 'standard',
  hasQuality: true,
  qualityValues: ['fine', 'normal'],
  qualityInfo: { fine: { label: 'Fine', chip: 'Fine' }, normal: { label: 'Standard', chip: 'Standard JPEG' } },
  defaultQuality: 'fine',
  // lens 5.8 mm on a 1/2.5" sensor = 35 mm equivalent wide end;
  // iPhone main camera 24 mm equivalent -> centre 24/35 of a 4:3 frame
  cropScale: 24 / 35
};

root.LS2 = {
  version: LS2_VERSION,
  process: ls2Process,
  encodeJPEG: ls2EncodeJPEG,
  Q: LS2_Q,
  ISO: LS2_ISO,
  modes: LS2_MODES,
  modeList: LS2_MODE_LIST,
  curveCode: ls2CurveCode,
  toneTable: LS2_KODAK_Y,
  profile: LS2_PROFILE,
  bpp: LS2_BPP,
  gpuTables: { LIN: LIN, ENC: ENC, TONE: LS2_TONE, CF: LS2_CF, HD: LS2_HD, HDCT: HDCT }
};
})(typeof window !== 'undefined' ? window : (typeof module !== 'undefined' ? module.exports : globalThis));
