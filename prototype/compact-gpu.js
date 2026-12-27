/* =====================================================================
   WebGPU capture engines for the LS2 and Cyber-shot cores
   ---------------------------------------------------------------------
   Two engines, window.LS2GPU and window.CYBERGPU, loaded after
   ls2-core.js and cybershot-core.js. Each mirrors its CPU core stage by
   stage in WGSL compute shaders and then runs a generic 8x8 FDCT pass
   (4:2:2 horizontal, 4:2:2 vertical for LS2 portrait, or 4:2:0).
   Measured tables (LIN, ENC, TONE, CF, HD, DL, HDCT) come from the
   core's own gpuTables object, so the GPU path and the CPU path share
   one set of measured values.

   Capture: process shader(s) -> 8-bit frame -> FDCT -> coefficients to
   the core's encodeJPEG(img, { dct }) (Huffman, quantisation sets, EXIF,
   ICC unchanged). Live preview (E58): video crop -> GPU texture -> box
   resample -> the same process shader(s) -> optional JPEG artifact shader
   (8x8 DCT, quantise, IDCT with the camera's coarsest measured set and
   4:2:2 chroma) -> WebGPU canvas, with no getImageData per frame.

   Without WebGPU, or on any GPU error, the page stays on the CPU core
   (automatic fallback; debug state shows renderer and gpu.describe()).
   ===================================================================== */
(function(root){
'use strict';

const ADAPTER_OPTS = { powerPreference: 'high-performance' };

/* Generic maths shared by the two process shaders. Same formulas as the
   cores: sRGB linear table lookup, Lab (D65, sRGB matrix), gamut test,
   integer-hash gaussian (Box-Muller on two hashed uniforms) and the
   bilinear chroma noise grid. The hash noise has the same distribution
   and curves as Math.random in the cores, but not the same values. */
const MATH_WGSL = `
fn labF(t: f32) -> f32 {
  if (t > 0.008856) { return pow(t, 1.0 / 3.0); }
  return 7.787 * t + 16.0 / 116.0;
}
fn labInv(u: f32) -> f32 {
  if (u > 6.0 / 29.0) { return u * u * u; }
  return (u - 16.0 / 116.0) / 7.787;
}
fn labToLin(L: f32, a: f32, b: f32) -> vec3<f32> {
  let fy = (L + 16.0) / 116.0;
  let fx = fy + a / 500.0;
  let fz = fy - b / 200.0;
  let X = labInv(fx) * 0.95047;
  let Y = labInv(fy);
  let Z = labInv(fz) * 1.08883;
  return vec3<f32>(
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.2040 * Y + 1.0570 * Z);
}
fn gamutOk(L: f32, c: f32, ca: f32, sa: f32) -> bool {
  let v = labToLin(L, c * ca, c * sa);
  return v.x >= 0.0 && v.x <= 1.0 && v.y >= 0.0 && v.y <= 1.0 && v.z >= 0.0 && v.z <= 1.0;
}
`;

const RAND_WGSL = `
fn hashU(x: u32) -> u32 {
  var v = x;
  v = v ^ (v >> 16u);
  v = v * 0x7feb352du;
  v = v ^ (v >> 15u);
  v = v * 0x846ca68bu;
  v = v ^ (v >> 16u);
  return v;
}
fn u01(a: u32, b: u32, s: u32) -> f32 {
  let h = hashU(a ^ hashU(b ^ hashU(s + 0x9e3779b9u)));
  return (f32(h & 0x00FFFFFFu) + 0.5) / 16777216.0;
}
fn gaussNode(a: u32, b: u32, s: u32) -> f32 {
  let u = max(u01(a, b, s), 1e-7);
  let v = u01(a ^ 0x517cc1b7u, b + 0x85ebca6bu, s);
  return sqrt(-2.0 * log(u)) * cos(6.283185307179586 * v);
}
fn chromaAt(px: i32, py: i32, s: u32, cell: f32, cellScale: f32) -> f32 {
  let gx = f32(px) / cell;
  let ix = i32(floor(gx));
  let fx = gx - f32(ix);
  let gy = f32(py) / cell;
  let iy = i32(floor(gy));
  let fy = gy - f32(iy);
  let ux = u32(ix);
  let uy = u32(iy);
  let g00 = gaussNode(ux, uy, s);
  let g10 = gaussNode(ux + 1u, uy, s);
  let g01 = gaussNode(ux, uy + 1u, s);
  let g11 = gaussNode(ux + 1u, uy + 1u, s);
  let a = g00 + (g10 - g00) * fx;
  let b = g01 + (g11 - g01) * fx;
  return (a + (b - a) * fy) * cellScale;
}
`;

/* ---------- LS2 process + output shader (single pass) ----------
   Mirrors ls2Process in ls2-core.js: linearise, base and corner blur
   (2D gaussian on linear RGB), Lab LCh colour bands, Natural/Vivid
   chroma scale, Natural lift, Kodak tone curve on linear luma, Cool /
   Warm linear gains, sRGB encode, B&W / Sepia, ISO luma + chroma noise,
   Look strength blend. Writes the 8-bit frame to outBuf and outTex. */
const LS2_WGSL = `
const LIN_O: i32 = 0;
const ENC_O: i32 = 256;
const TONE_O: i32 = 4353;
const CF_O: i32 = 8450;
const HD_O: i32 = 9171;

struct Params {
  w: f32, h: f32,
  isoY: f32, isoC: f32,
  sigmaC: f32, sigmaE: f32,
  noise: f32, seed: f32,
  cell: f32, cellScale: f32,
  strength: f32, pic: f32,
  lift: f32, gainsOn: f32,
  gR: f32, gG: f32, gB: f32, bwsep: f32,
  pad0: f32, pad1: f32, pad2: f32, pad3: f32, pad4: f32, pad5: f32,
};

@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> P: Params;
@group(0) @binding(2) var<storage, read> tab: array<f32>;
@group(0) @binding(3) var outTex: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var<storage, read_write> outBuf: array<u32>;

${MATH_WGSL}
${RAND_WGSL}

fn linOf(b: f32) -> f32 { return tab[LIN_O + i32(floor(b + 0.5))]; }
fn srcLin(px: i32, py: i32) -> vec3<f32> {
  let cx = clamp(px, 0, i32(P.w) - 1);
  let cy = clamp(py, 0, i32(P.h) - 1);
  let c = textureLoad(srcTex, vec2<i32>(cx, cy), 0);
  return vec3<f32>(linOf(c.r * 255.0), linOf(c.g * 255.0), linOf(c.b * 255.0));
}
fn blurLin(px: i32, py: i32, sigma: f32) -> vec3<f32> {
  var rad = max(1, i32(ceil(sigma * 2.6)));
  rad = min(rad, 4);
  var k: array<f32, 9>;
  var sum = 0.0;
  for (var i: i32 = -rad; i <= rad; i = i + 1) {
    let kv = exp(-f32(i * i) / (2.0 * sigma * sigma));
    k[i + rad] = kv;
    sum = sum + kv;
  }
  for (var i: i32 = -rad; i <= rad; i = i + 1) { k[i + rad] = k[i + rad] / sum; }
  var acc = vec3<f32>(0.0, 0.0, 0.0);
  for (var dy: i32 = -rad; dy <= rad; dy = dy + 1) {
    for (var dx: i32 = -rad; dx <= rad; dx = dx + 1) {
      acc = acc + srcLin(px + dx, py + dy) * (k[dy + rad] * k[dx + rad]);
    }
  }
  return acc;
}
fn wY(yc: f32) -> f32 {
  if (yc <= 40.0) { return 1.0; }
  if (yc <= 74.0) { return 1.0 - (yc - 40.0) * (0.15 / 34.0); }
  if (yc <= 111.0) { return 0.85 - (yc - 74.0) * (0.30 / 37.0); }
  if (yc <= 158.0) { return 0.55 - (yc - 111.0) * (0.25 / 47.0); }
  if (yc <= 204.0) { return 0.30 - (yc - 158.0) * (0.15 / 46.0); }
  if (yc <= 244.0) { return 0.15 - (yc - 204.0) * (0.12 / 40.0); }
  return 0.03;
}
fn wC(yc: f32) -> f32 {
  if (yc <= 140.0) { return 1.0; }
  if (yc <= 158.0) { return 1.0 - (yc - 140.0) * (0.04 / 18.0); }
  if (yc <= 204.0) { return 0.96 - (yc - 158.0) * (0.34 / 46.0); }
  if (yc <= 244.0) { return 0.62 - (yc - 204.0) * (0.42 / 40.0); }
  return 0.20;
}

fn shadeL(px: i32, py: i32) -> vec3<f32> {
  var r = 0.0;
  var g = 0.0;
  var b = 0.0;
  if (P.sigmaE > 0.05) {
    if (P.sigmaC > 0.05) {
      let bc = blurLin(px, py, P.sigmaC);
      r = bc.x; g = bc.y; b = bc.z;
    } else {
      let c0 = srcLin(px, py);
      r = c0.x; g = c0.y; b = c0.z;
    }
    let be = blurLin(px, py, P.sigmaE);
    let nx = (f32(px) + 0.5 - P.w * 0.5) / (P.w * 0.5);
    let ny = (f32(py) + 0.5 - P.h * 0.5) / (P.h * 0.5);
    let tt = min(1.0, sqrt(nx * nx + ny * ny));
    var wr = (tt - 0.35) / 0.65;
    wr = clamp(wr, 0.0, 1.0);
    wr = wr * wr;
    if (wr > 0.0) {
      r = r + (be.x - r) * wr;
      g = g + (be.y - g) * wr;
      b = b + (be.z - b) * wr;
    }
  } else {
    let c0 = srcLin(px, py);
    r = c0.x; g = c0.y; b = c0.z;
  }
  // --- colour bands in Lab LCh (same bands as the CPU core)
  let mxC = max(r, max(g, b));
  let mnC = min(r, min(g, b));
  if (mxC - mnC > 0.0015) {
    let X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
    let Y0 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    let fx = labF(X);
    let fy = labF(Y0);
    let fz = labF(Z);
    let L = 116.0 * fy - 16.0;
    let la = 500.0 * (fx - fy);
    let lb = 200.0 * (fy - fz);
    let C = sqrt(la * la + lb * lb);
    if (C > 1.0) {
      var hue = atan2(lb, la) * 57.29577951308232;
      if (hue < 0.0) { hue = hue + 360.0; }
      let satw = clamp((C - 6.0) / 8.0, 0.0, 1.0);
      let bi = min(720, i32(floor(hue * 2.0 + 0.5)));
      var cf = 1.0 + (tab[CF_O + bi] - 1.0) * satw;
      let turn = tab[HD_O + bi] * satw;
      if (P.pic != 1.0) { cf = cf * P.pic; }
      if (abs(cf - 1.0) > 0.002 || abs(turn) > 0.05) {
        let hd = hue + turn;
        let hp = hd * 0.017453292519943295;
        let ca = cos(hp);
        let sa = sin(hp);
        var cc = C * cf;
        if (!gamutOk(L, cc, ca, sa)) {
          var lo = 0.0;
          var hi = cc;
          for (var it: i32 = 0; it < 10; it = it + 1) {
            let mid = 0.5 * (lo + hi);
            if (gamutOk(L, mid, ca, sa)) { lo = mid; } else { hi = mid; }
          }
          cc = lo;
        }
        let nl = labToLin(L, cc * ca, cc * sa);
        r = clamp(nl.x, 0.0, 1.0);
        g = clamp(nl.y, 0.0, 1.0);
        b = clamp(nl.z, 0.0, 1.0);
      }
    }
  }
  if (P.lift != 1.0) { r = r * P.lift; g = g * P.lift; b = b * P.lift; }
  // --- LS2 tone curve on linear luma
  let Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  var kT = 0.0;
  if (Y >= 1e-7) {
    var idx = i32(floor(sqrt(min(1.0, Y)) * 4096.0 + 0.5));
    if (idx > 4096) { idx = 4096; }
    kT = tab[TONE_O + idx];
  }
  r = r * kT; g = g * kT; b = b * kT;
  if (P.gainsOn > 0.5) { r = r * P.gR; g = g * P.gG; b = b * P.gB; }
  // --- hue-preserving highlight clip: scale all channels together above 1.0
  let hiClip = max(r, max(g, b));
  if (hiClip > 1.0) { let kClip = 1.0 / hiClip; r = r * kClip; g = g * kClip; b = b * kClip; }
  // --- encode to 8-bit codes
  let ri = clamp(i32(floor(r * 4096.0 + 0.5)), 0, 4096);
  let gi = clamp(i32(floor(g * 4096.0 + 0.5)), 0, 4096);
  let bi = clamp(i32(floor(b * 4096.0 + 0.5)), 0, 4096);
  var ro = tab[ENC_O + ri];
  var go = tab[ENC_O + gi];
  var bo = tab[ENC_O + bi];
  // --- B&W / Sepia colour effect
  if (P.bwsep > 0.5) {
    let ly = 0.299 * ro + 0.587 * go + 0.114 * bo;
    if (P.bwsep < 1.5) {
      ro = ly; go = ly; bo = ly;
    } else {
      ro = min(255.0, ly + 26.5);
      go = max(0.0, ly - 9.5);
      bo = max(0.0, ly - 30.5);
    }
  }
  // --- ISO noise (luma white + chroma blobs, same curves as the CPU core)
  if (P.noise > 0.5) {
    let yc = 0.2126 * ro + 0.7152 * go + 0.0722 * bo;
    let nL = gaussNode(u32(px), u32(py), u32(P.seed)) * (0.90 + P.isoY * wY(yc));
    if (P.bwsep > 0.5) {
      ro = ro + nL; go = go + nL; bo = bo + nL;
    } else {
      let sigC = P.isoC * wC(yc) * 0.75;
      let n1 = chromaAt(px, py, u32(P.seed) ^ 0x1b873593u, P.cell, P.cellScale) * sigC;
      let n2 = chromaAt(px, py, u32(P.seed) ^ 0x85ebca6bu, P.cell, P.cellScale) * sigC;
      ro = ro + nL + n1;
      go = go + nL - 0.5 * n1 - 0.5 * n2;
      bo = bo + nL + n2;
    }
  }
  if (P.strength < 1.0) {
    let c = textureLoad(srcTex, vec2<i32>(px, py), 0);
    let sr = floor(c.r * 255.0 + 0.5);
    let sg = floor(c.g * 255.0 + 0.5);
    let sb = floor(c.b * 255.0 + 0.5);
    ro = sr + (ro - sr) * P.strength;
    go = sg + (go - sg) * P.strength;
    bo = sb + (bo - sb) * P.strength;
  }
  return vec3<f32>(clamp(floor(ro + 0.5), 0.0, 255.0), clamp(floor(go + 0.5), 0.0, 255.0), clamp(floor(bo + 0.5), 0.0, 255.0));
}
@compute @workgroup_size(8, 8)
fn mainCapture(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u32(P.w) || gid.y >= u32(P.h)) { return; }
  let c = shadeL(i32(gid.x), i32(gid.y));
  let i = gid.y * u32(P.w) + gid.x;
  outBuf[i] = u32(c.x) | (u32(c.y) << 8u) | (u32(c.z) << 16u) | 0xFF000000u;
  textureStore(outTex, vec2<i32>(i32(gid.x), i32(gid.y)), vec4<f32>(c / 255.0, 1.0));
}
@compute @workgroup_size(8, 8)
fn mainPreview(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u32(P.w) || gid.y >= u32(P.h)) { return; }
  let c = shadeL(i32(gid.x), i32(gid.y));
  textureStore(outTex, vec2<i32>(i32(gid.x), i32(gid.y)), vec4<f32>(c / 255.0, 1.0));
}
`;

/* ---------- Cyber-shot process, stage A (colour to float codes) ----------
   Mirrors cyberProcess up to the B&W / Sepia step: WB gains (R 1.001,
   B 1.009), base and corner blur on linear RGB, Lab LCh colour bands
   with muted-blue, skin and L* lift terms, Vivid chroma, Kodak tone
   curve on linear luma, Vivid soft-toe tone curve, sRGB encode, cool
   near-neutral shadow tint, B&W / Sepia. Writes float R, G, B codes to
   the mid storage buffer for stage B. */
const CYBER_A_WGSL = `
const LIN_O: i32 = 0;
const ENC_O: i32 = 256;
const TONE_O: i32 = 4353;
const CF_O: i32 = 8450;
const HD_O: i32 = 9171;
const DL_O: i32 = 9892;

struct ParamsA {
  w: f32, h: f32,
  sigmaC: f32, sigmaE: f32,
  vivid: f32, padA: f32,
  padB: f32, padC: f32,
  mono: f32,
  pad0: f32, pad1: f32, pad2: f32, pad3: f32, pad4: f32, pad5: f32,
  pad6: f32, pad7: f32, pad8: f32, pad9: f32, pad10: f32, pad11: f32,
  pad12: f32, pad13: f32, pad14: f32,
};

@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> P: ParamsA;
@group(0) @binding(2) var<storage, read> tab: array<f32>;
@group(0) @binding(3) var<storage, read_write> mid: array<f32>;

${MATH_WGSL}

// Vivid tone curve (E57): monotone cubic through linear-light neutral anchors
// L* 0->0, 14->6, 34->24, 52->48, 95->93; top kept from the old fit.
fn vividTone(x: f32) -> f32 {
  if (x <= 0.017298) { return ((197.744472 * x - 3.420536) * x + 0.394370) * x; }
  if (x <= 0.080082) { let t = x - 0.017298; return ((14.674538 * t + 0.526003) * t + 0.453538) * t + 0.006822; }
  if (x <= 0.201443) { let t = x - 0.080082; return ((-26.269233 * t + 6.095637) * t + 0.693124) * t + 0.041002; }
  if (x <= 0.876183) { let t = x - 0.201443; return ((-0.075037 * t + 0.004335) * t + 1.011950) * t + 0.167945; }
  if (x < 1.0) { let t = x - 0.876183; return ((3.582987 * t - 0.887267) * t + 0.915312) * t + 0.829670; }
  return 0.936200;
}

fn linOf(b: f32) -> f32 { return tab[LIN_O + i32(floor(b + 0.5))]; }
fn srcLinWb(px: i32, py: i32) -> vec3<f32> {
  let cx = clamp(px, 0, i32(P.w) - 1);
  let cy = clamp(py, 0, i32(P.h) - 1);
  let c = textureLoad(srcTex, vec2<i32>(cx, cy), 0);
  return vec3<f32>(linOf(c.r * 255.0) * 1.001, linOf(c.g * 255.0), linOf(c.b * 255.0) * 1.009);
}
fn blurLinWb(px: i32, py: i32, sigma: f32) -> vec3<f32> {
  var rad = max(1, i32(ceil(sigma * 2.6)));
  rad = min(rad, 4);
  var k: array<f32, 9>;
  var sum = 0.0;
  for (var i: i32 = -rad; i <= rad; i = i + 1) {
    let kv = exp(-f32(i * i) / (2.0 * sigma * sigma));
    k[i + rad] = kv;
    sum = sum + kv;
  }
  for (var i: i32 = -rad; i <= rad; i = i + 1) { k[i + rad] = k[i + rad] / sum; }
  var acc = vec3<f32>(0.0, 0.0, 0.0);
  for (var dy: i32 = -rad; dy <= rad; dy = dy + 1) {
    for (var dx: i32 = -rad; dx <= rad; dx = dx + 1) {
      acc = acc + srcLinWb(px + dx, py + dy) * (k[dy + rad] * k[dx + rad]);
    }
  }
  return acc;
}
fn neutralBG(yc: f32) -> f32 {
  if (yc >= 240.0) { return 1.009; }
  if (yc >= 212.0) { let t = (yc - 212.0) / 28.0; return 1.032 + t * (1.009 - 1.032); }
  if (yc >= 176.0) { let t = (yc - 176.0) / 36.0; return 1.037 + t * (1.032 - 1.037); }
  if (yc >= 124.0) { let t = (yc - 124.0) / 52.0; return 1.056 + t * (1.037 - 1.056); }
  if (yc >= 81.0) { let t = (yc - 81.0) / 43.0; return 1.105 + t * (1.056 - 1.105); }
  if (yc >= 50.0) { let t = (yc - 50.0) / 31.0; return 1.10 + t * (1.105 - 1.10); }
  return 1.10;
}

@compute @workgroup_size(8, 8)
fn mainA(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u32(P.w) || gid.y >= u32(P.h)) { return; }
  let px = i32(gid.x);
  let py = i32(gid.y);
  var r = 0.0;
  var g = 0.0;
  var b = 0.0;
  if (P.sigmaE > 0.05) {
    if (P.sigmaC > 0.05) {
      let bc = blurLinWb(px, py, P.sigmaC);
      r = bc.x; g = bc.y; b = bc.z;
    } else {
      let c0 = srcLinWb(px, py);
      r = c0.x; g = c0.y; b = c0.z;
    }
    let be = blurLinWb(px, py, P.sigmaE);
    let nx = (f32(px) + 0.5 - P.w * 0.5) / (P.w * 0.5);
    let ny = (f32(py) + 0.5 - P.h * 0.5) / (P.h * 0.5);
    let tt = min(1.0, sqrt(nx * nx + ny * ny));
    var wr = (tt - 0.35) / 0.65;
    wr = clamp(wr, 0.0, 1.0);
    wr = wr * wr;
    if (wr > 0.0) {
      r = r + (be.x - r) * wr;
      g = g + (be.y - g) * wr;
      b = b + (be.z - b) * wr;
    }
  } else {
    let c0 = srcLinWb(px, py);
    r = c0.x; g = c0.y; b = c0.z;
  }
  // --- Standard colour bands in Lab LCh; Vivid scales chroma
  let mxC = max(r, max(g, b));
  let mnC = min(r, min(g, b));
  if (mxC - mnC > 0.0015) {
    let X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
    let Y0 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    let fx = labF(X);
    let fy = labF(Y0);
    let fz = labF(Z);
    let L = 116.0 * fy - 16.0;
    let la = 500.0 * (fx - fy);
    let lb = 200.0 * (fy - fz);
    let C = sqrt(la * la + lb * lb);
    if (C > 1.0) {
      var hue = atan2(lb, la) * 57.29577951308232;
      if (hue < 0.0) { hue = hue + 360.0; }
      let satw = clamp((C - 6.0) / 8.0, 0.0, 1.0);
      let bi = min(720, i32(floor(hue * 2.0 + 0.5)));
      var cf = 1.0 + (tab[CF_O + bi] - 1.0) * satw;
      var turn = tab[HD_O + bi] * satw;
      // muted blues (blue flower) gain less than the strong blues
      let wb = clamp((C - 22.0) / 22.0, 0.0, 1.0);
      if (wb < 1.0) {
        let db = (hue - 293.0) / 10.0;
        let bb = exp(-(db * db));
        cf = cf - 0.240 * bb * satw * (1.0 - wb);
        turn = turn + 3.5 * bb * satw * (1.0 - wb);
      }
      // skin band at hue ~50: chroma and hue turn depend on L*
      let dsm = (hue - 50.0) / 7.0;
      let ws = exp(-(dsm * dsm)) * satw;
      var sl = 0.0;
      if (ws > 0.01) {
        sl = clamp((L - 45.0) / 20.0, 0.0, 1.0);
        cf = cf + ws * (0.40 + (0.05 - 0.40) * sl);
        turn = turn + ws * (-2.5 + (-11.2 + 2.5) * sl);
      }
      if (P.vivid != 1.0) { cf = cf * P.vivid; }
      let hd = hue + turn;
      var Lb = L + tab[DL_O + bi] * satw;
      if (ws > 0.01) { Lb = Lb + 1.5 * ws * (1.0 - sl); }
      Lb = clamp(Lb, 0.0, 100.0);
      if (abs(cf - 1.0) > 0.002 || abs(turn) > 0.05) {
        let hp = hd * 0.017453292519943295;
        let ca = cos(hp);
        let sa = sin(hp);
        var cc = C * cf;
        if (!gamutOk(Lb, cc, ca, sa)) {
          var lo = 0.0;
          var hi = cc;
          for (var it: i32 = 0; it < 10; it = it + 1) {
            let mid = 0.5 * (lo + hi);
            if (gamutOk(Lb, mid, ca, sa)) { lo = mid; } else { hi = mid; }
          }
          cc = lo;
        }
        let nl = labToLin(Lb, cc * ca, cc * sa);
        r = clamp(nl.x, 0.0, 1.0);
        g = clamp(nl.y, 0.0, 1.0);
        b = clamp(nl.z, 0.0, 1.0);
      }
    }
  }
  // --- measured tone curve on linear luma
  let Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  var kT = 0.0;
  if (Y >= 1e-7) {
    var idx = i32(floor(sqrt(min(1.0, Y)) * 4096.0 + 0.5));
    if (idx > 4096) { idx = 4096; }
    kT = tab[TONE_O + idx];
  }
  r = r * kT; g = g * kT; b = b * kT;
  // --- Vivid soft-toe tone curve (E57); Vivid is the only mode with vivid > 1
  if (P.vivid != 1.0) {
    r = vividTone(r);
    g = vividTone(g);
    b = vividTone(b);
  }
  // --- hue-preserving highlight clip: scale all channels together above 1.0
  let hiClip = max(r, max(g, b));
  if (hiClip > 1.0) { let kClip = 1.0 / hiClip; r = r * kClip; g = g * kClip; b = b * kClip; }
  let ri = clamp(i32(floor(r * 4096.0 + 0.5)), 0, 4096);
  let gi = clamp(i32(floor(g * 4096.0 + 0.5)), 0, 4096);
  let bi = clamp(i32(floor(b * 4096.0 + 0.5)), 0, 4096);
  var ro = tab[ENC_O + ri];
  var go = tab[ENC_O + gi];
  var bo = tab[ENC_O + bi];
  // --- cool shadow tint on near-neutral pixels: measured B/G by code
  let dch = max(ro, max(go, bo)) - min(ro, min(go, bo));
  if (dch < 22.0 && go > 1.0) {
    let wN = 1.0 - clamp((dch - 8.0) / 14.0, 0.0, 1.0);
    let yc0 = 0.299 * ro + 0.587 * go + 0.114 * bo;
    let tgt = neutralBG(yc0);
    let cur = bo / go;
    let nb = go * (cur + (tgt - cur) * wN);
    bo = bo + (nb - bo) * min(1.0, wN * 2.0);
  }
  // --- B&W / Sepia colour effects
  if (P.mono > 0.5) {
    let ly = 0.299 * ro + 0.587 * go + 0.114 * bo;
    if (P.mono < 1.5) {
      ro = ly; go = ly; bo = ly;
    } else {
      ro = min(255.0, ly + 21.3);
      go = max(0.0, ly - 7.5);
      bo = max(0.0, ly - 21.6);
    }
  }
  let i = gid.y * u32(P.w) + gid.x;
  mid[i * 3u] = ro;
  mid[i * 3u + 1u] = go;
  mid[i * 3u + 2u] = bo;
}
`;

/* ---------- Cyber-shot process, stage B (sharpen, vignette, noise) ----------
   Mirrors the rest of cyberProcess: unsharp mask on luma (sigma
   1.60 px at 3072 px, amount 0.55), lens vignette 1 - 0.05 r^2, ISO
   noise on codes (luma + chroma), Look strength blend with the input.
   Reads the float codes from the mid buffer, writes the 8-bit frame. */
const CYBER_B_WGSL = `
struct ParamsB {
  w: f32, h: f32,
  isoY: f32, isoC: f32,
  isoSh: f32, isoHi: f32,
  sigmaS: f32, noise: f32,
  seed: f32, cell: f32,
  cellScale: f32, strength: f32,
  mono: f32,
  pad0: f32, pad1: f32, pad2: f32,
};

@group(0) @binding(0) var<storage, read> mid: array<f32>;
@group(0) @binding(1) var<uniform> P: ParamsB;
@group(0) @binding(2) var srcTex: texture_2d<f32>;
@group(0) @binding(3) var outTex: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var<storage, read_write> outBuf: array<u32>;

${RAND_WGSL}

fn yAt(x: i32, y: i32) -> f32 {
  let cx = clamp(x, 0, i32(P.w) - 1);
  let cy = clamp(y, 0, i32(P.h) - 1);
  let idx = (u32(cy) * u32(P.w) + u32(cx)) * 3u;
  return 0.299 * mid[idx] + 0.587 * mid[idx + 1u] + 0.114 * mid[idx + 2u];
}
fn blurY(px: i32, py: i32, sigma: f32) -> f32 {
  var rad = max(1, i32(ceil(sigma * 2.6)));
  rad = min(rad, 4);
  var k: array<f32, 9>;
  var sum = 0.0;
  for (var i: i32 = -rad; i <= rad; i = i + 1) {
    let kv = exp(-f32(i * i) / (2.0 * sigma * sigma));
    k[i + rad] = kv;
    sum = sum + kv;
  }
  for (var i: i32 = -rad; i <= rad; i = i + 1) { k[i + rad] = k[i + rad] / sum; }
  var acc = 0.0;
  for (var dy: i32 = -rad; dy <= rad; dy = dy + 1) {
    for (var dx: i32 = -rad; dx <= rad; dx = dx + 1) {
      acc = acc + yAt(px + dx, py + dy) * (k[dy + rad] * k[dx + rad]);
    }
  }
  return acc;
}
fn wYc(yc: f32) -> f32 {
  if (yc <= 30.0) { return P.isoSh; }
  if (yc <= 142.0) { return P.isoSh + (1.0 - P.isoSh) * (yc - 30.0) / 112.0; }
  if (yc <= 204.0) { return 1.0 + (P.isoHi - 1.0) * (yc - 142.0) / 62.0; }
  return P.isoHi + (0.9 * P.isoHi - P.isoHi) * min(1.0, (yc - 204.0) / 51.0);
}
fn wCc(yc: f32) -> f32 {
  if (yc <= 50.0) { return 1.25; }
  if (yc <= 142.0) { return 1.25 - 0.25 * (yc - 50.0) / 92.0; }
  if (yc <= 204.0) { return 1.0 - 0.28 * (yc - 142.0) / 62.0; }
  return 0.72 - 0.12 * min(1.0, (yc - 204.0) / 51.0);
}

fn shadeB(px: i32, py: i32) -> vec3<f32> {
  let idx = (u32(py) * u32(P.w) + u32(px)) * 3u;
  var r = mid[idx];
  var g = mid[idx + 1u];
  var b = mid[idx + 2u];
  // unsharp mask on luma (sharpening)
  let y = 0.299 * r + 0.587 * g + 0.114 * b;
  let yb = blurY(px, py, P.sigmaS);
  let sh = 0.55 * (y - yb);
  r = r + sh; g = g + sh; b = b + sh;
  // lens vignette
  let nx = (f32(px) + 0.5 - P.w * 0.5) / (P.w * 0.5);
  let ny = (f32(py) + 0.5 - P.h * 0.5) / (P.h * 0.5);
  let rr = min(1.0, sqrt(nx * nx + ny * ny));
  let vig = 1.0 - 0.05 * rr * rr;
  r = r * vig; g = g * vig; b = b * vig;
  if (P.noise > 0.5) {
    let yc = 0.299 * r + 0.587 * g + 0.114 * b;
    let nL = gaussNode(u32(px), u32(py), u32(P.seed)) * P.isoY * wYc(yc);
    if (P.mono > 0.5) {
      r = r + nL; g = g + nL; b = b + nL;
    } else {
      let sigC = P.isoC * wCc(yc) * 0.62;
      let n1 = chromaAt(px, py, u32(P.seed) ^ 0x1b873593u, P.cell, P.cellScale) * sigC;
      let n2 = chromaAt(px, py, u32(P.seed) ^ 0x85ebca6bu, P.cell, P.cellScale) * sigC;
      r = r + nL + n1;
      g = g + nL - 0.5 * n1 - 0.5 * n2;
      b = b + nL + n2;
    }
  }
  if (P.strength < 1.0) {
    let c = textureLoad(srcTex, vec2<i32>(px, py), 0);
    let sr = floor(c.r * 255.0 + 0.5);
    let sg = floor(c.g * 255.0 + 0.5);
    let sb = floor(c.b * 255.0 + 0.5);
    r = sr + (r - sr) * P.strength;
    g = sg + (g - sg) * P.strength;
    b = sb + (b - sb) * P.strength;
  }
  return vec3<f32>(clamp(floor(r + 0.5), 0.0, 255.0), clamp(floor(g + 0.5), 0.0, 255.0), clamp(floor(b + 0.5), 0.0, 255.0));
}
@compute @workgroup_size(8, 8)
fn mainB(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u32(P.w) || gid.y >= u32(P.h)) { return; }
  let c = shadeB(i32(gid.x), i32(gid.y));
  let i = gid.y * u32(P.w) + gid.x;
  outBuf[i] = u32(c.x) | (u32(c.y) << 8u) | (u32(c.z) << 16u) | 0xFF000000u;
  textureStore(outTex, vec2<i32>(i32(gid.x), i32(gid.y)), vec4<f32>(c / 255.0, 1.0));
}
@compute @workgroup_size(8, 8)
fn mainPreviewB(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u32(P.w) || gid.y >= u32(P.h)) { return; }
  let c = shadeB(i32(gid.x), i32(gid.y));
  textureStore(outTex, vec2<i32>(i32(gid.x), i32(gid.y)), vec4<f32>(c / 255.0, 1.0));
}
`;

/* ---------- generic FDCT shader ----------
   Mirrors fdctBlock in the cores: YCbCr from the 8-bit frame, chroma
   averaged cxs x cys source pixels, Y level shift -128, 8x8 FDCT with
   the core's HDCT table, padded pixels clamped to the frame edge. One
   invocation per 8x8 block: all Y blocks, then Cb, then Cr. */
function dctShader(hdctO){
  return `
const HDCT_O: i32 = ${hdctO};

struct DctParams {
  w: f32, h: f32, pw: f32, ph: f32,
  cw: f32, ch: f32, ybw: f32, ybh: f32,
  cbw: f32, cbh: f32, totalY: f32, cxs: f32,
  cys: f32, yOff: f32, p0: f32, p1: f32,
};

@group(0) @binding(0) var dsrc: texture_2d<f32>;
@group(0) @binding(1) var<uniform> DP: DctParams;
@group(0) @binding(2) var<storage, read> dtab: array<f32>;
@group(0) @binding(3) var<storage, read_write> dcoef: array<f32>;

fn byteAt(x: i32, y: i32) -> vec3<f32> {
  let cx = clamp(x, 0, i32(DP.w) - 1);
  let cy = clamp(y, 0, i32(DP.h) - 1);
  let c = textureLoad(dsrc, vec2<i32>(cx, cy), 0);
  return vec3<f32>(floor(c.r * 255.0 + 0.5), floor(c.g * 255.0 + 0.5), floor(c.b * 255.0 + 0.5));
}
@compute @workgroup_size(64)
fn mainDct(@builtin(global_invocation_id) gid: vec3<u32>) {
  let ybw = i32(DP.ybw);
  let cbw = i32(DP.cbw);
  let cbh = i32(DP.cbh);
  let totalY = i32(DP.totalY);
  let totalC = cbw * cbh;
  let b = i32(gid.x);
  if (b >= totalY + 2 * totalC) { return; }
  var plane: array<f32, 64>;
  var base = 0;
  if (b < totalY) {
    let bx = b % ybw;
    let by = b / ybw;
    for (var v: i32 = 0; v < 8; v = v + 1) {
      for (var u: i32 = 0; u < 8; u = u + 1) {
        let c = byteAt(bx * 8 + u, by * 8 + v);
        plane[v * 8 + u] = 0.299 * c.x + 0.587 * c.y + 0.114 * c.z + DP.yOff;
      }
    }
    base = b * 64;
  } else {
    let cc = b - totalY;
    let isCr = cc >= totalC;
    let ic = select(cc, cc - totalC, isCr);
    let bx = ic % cbw;
    let by = ic / cbw;
    let cxs = i32(DP.cxs);
    let cys = i32(DP.cys);
    let n = f32(cxs * cys);
    for (var v: i32 = 0; v < 8; v = v + 1) {
      for (var u: i32 = 0; u < 8; u = u + 1) {
        var sr = 0.0;
        var sg = 0.0;
        var sb = 0.0;
        for (var dy: i32 = 0; dy < cys; dy = dy + 1) {
          for (var dx: i32 = 0; dx < cxs; dx = dx + 1) {
            let c = byteAt((bx * 8 + u) * cxs + dx, (by * 8 + v) * cys + dy);
            sr = sr + c.x; sg = sg + c.y; sb = sb + c.z;
          }
        }
        sr = sr / n; sg = sg / n; sb = sb / n;
        if (isCr) {
          plane[v * 8 + u] = 0.5 * sr - 0.418688 * sg - 0.081312 * sb;
        } else {
          plane[v * 8 + u] = -0.168736 * sr - 0.331264 * sg + 0.5 * sb;
        }
      }
    }
    base = (totalY + cc) * 64;
  }
  var tmp: array<f32, 64>;
  for (var y: i32 = 0; y < 8; y = y + 1) {
    for (var u: i32 = 0; u < 8; u = u + 1) {
      var s = 0.0;
      for (var x: i32 = 0; x < 8; x = x + 1) {
        s = s + dtab[HDCT_O + u * 8 + x] * plane[y * 8 + x];
      }
      tmp[y * 8 + u] = s;
    }
  }
  for (var u: i32 = 0; u < 8; u = u + 1) {
    for (var v: i32 = 0; v < 8; v = v + 1) {
      var s = 0.0;
      for (var y: i32 = 0; y < 8; y = y + 1) {
        s = s + dtab[HDCT_O + v * 8 + y] * tmp[y * 8 + u];
      }
      dcoef[base + v * 8 + u] = 0.25 * s;
    }
  }
}
`;
}

/* ---------- shared live-preview support (E58) ----------
   video crop -> GPU texture -> box resample to preview size -> camera
   process pass(es) -> optional JPEG artifact shader -> canvas texture.
   Nothing is read back to the CPU (no getImageData). The artifact shader
   runs one 16x8 MCU per workgroup: two 8x8 luma blocks and one 8x8 Cb and
   Cr block (4:2:2 horizontal), 8x8 FDCT, quantise with the camera's
   coarsest measured set in natural order, 8x8 IDCT, back to RGB. */
const ZIGZAG_PV = [0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
function previewQTable(Q){
  const q = Q && Q.length ? Q[Q.length - 1] : null;
  const out = new Float32Array(128);
  if (!q) return out;
  for (let k = 0; k < 64; k++) {
    out[ZIGZAG_PV[k]] = q[k];
    out[64 + ZIGZAG_PV[k]] = q[64 + k];
  }
  return out;
}
const RESAMPLE_WGSL = `
struct RsParams { sw: f32, sh: f32, dw: f32, dh: f32 };
@group(0) @binding(0) var rsSrc: texture_2d<f32>;
@group(0) @binding(1) var<uniform> RP: RsParams;
@group(0) @binding(2) var rsDst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8)
fn mainResample(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u32(RP.dw) || gid.y >= u32(RP.dh)) { return; }
  let sx = RP.sw / RP.dw;
  let sy = RP.sh / RP.dh;
  let nx = min(8, max(1, i32(ceil(sx))));
  let ny = min(8, max(1, i32(ceil(sy))));
  let x0 = f32(gid.x) * sx;
  let y0 = f32(gid.y) * sy;
  var acc = vec3<f32>(0.0, 0.0, 0.0);
  for (var j: i32 = 0; j < ny; j = j + 1) {
    for (var i: i32 = 0; i < nx; i = i + 1) {
      let px = clamp(i32(floor(x0 + (f32(i) + 0.5) * sx / f32(nx))), 0, i32(RP.sw) - 1);
      let py = clamp(i32(floor(y0 + (f32(j) + 0.5) * sy / f32(ny))), 0, i32(RP.sh) - 1);
      acc = acc + textureLoad(rsSrc, vec2<i32>(px, py), 0).rgb;
    }
  }
  textureStore(rsDst, vec2<i32>(i32(gid.x), i32(gid.y)), vec4<f32>(acc / f32(nx * ny), 1.0));
}
`;
function fxWgsl(hdctO){
  return `
const HDCT_O: i32 = ${hdctO};
struct FxParams { w: f32, h: f32, p0: f32, p1: f32 };
@group(0) @binding(0) var fxSrc: texture_2d<f32>;
@group(0) @binding(1) var<uniform> FP: FxParams;
@group(0) @binding(2) var<storage, read> fxTab: array<f32>;
@group(0) @binding(3) var<storage, read> fxQ: array<f32>;
@group(0) @binding(4) var fxDst: texture_storage_2d<rgba8unorm, write>;

var<workgroup> buf: array<f32, 256>;
var<workgroup> qbuf: array<f32, 256>;

fn fxAt(x: i32, y: i32) -> vec3<f32> {
  let cx = clamp(x, 0, i32(FP.w) - 1);
  let cy = clamp(y, 0, i32(FP.h) - 1);
  let c = textureLoad(fxSrc, vec2<i32>(cx, cy), 0);
  return vec3<f32>(floor(c.r * 255.0 + 0.5), floor(c.g * 255.0 + 0.5), floor(c.b * 255.0 + 0.5));
}
@compute @workgroup_size(128)
fn mainFx(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let lx = i32(lid % 16u);
  let ly = i32(lid / 16u);
  let bx = i32(wid.x) * 16;
  let by = i32(wid.y) * 8;
  let px = bx + lx;
  let py = by + ly;
  let c = fxAt(px, py);
  let lblock = lx >> 3;
  buf[lblock * 64 + ly * 8 + (lx & 7)] = 0.299 * c.x + 0.587 * c.y + 0.114 * c.z - 128.0;
  if (lx < 8) {
    let c0 = fxAt(bx + lx * 2, py);
    let c1 = fxAt(bx + lx * 2 + 1, py);
    let r = (c0.x + c1.x) * 0.5;
    let g = (c0.y + c1.y) * 0.5;
    let b = (c0.z + c1.z) * 0.5;
    buf[128 + ly * 8 + lx] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    buf[192 + ly * 8 + lx] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }
  workgroupBarrier();
  for (var k: u32 = lid; k < 256u; k = k + 128u) {
    let blk = i32(k / 64u);
    let idx = i32(k % 64u);
    let u = idx & 7;
    let v = idx >> 3;
    var sum = 0.0;
    for (var yy: i32 = 0; yy < 8; yy = yy + 1) {
      var row = 0.0;
      for (var xx: i32 = 0; xx < 8; xx = xx + 1) {
        row = row + fxTab[HDCT_O + u * 8 + xx] * buf[blk * 64 + yy * 8 + xx];
      }
      sum = sum + fxTab[HDCT_O + v * 8 + yy] * row;
    }
    let coef = 0.25 * sum;
    let qv = max(1.0, select(fxQ[idx], fxQ[64 + idx], blk >= 2));
    let t = coef / qv;
    let qi = select(floor(t + 0.5), -floor(-t + 0.5), t < 0.0);
    qbuf[blk * 64 + idx] = qi * qv;
  }
  workgroupBarrier();
  for (var k: u32 = lid; k < 256u; k = k + 128u) {
    let blk = i32(k / 64u);
    let idx = i32(k % 64u);
    let x = idx & 7;
    let y = idx >> 3;
    var sum = 0.0;
    for (var v: i32 = 0; v < 8; v = v + 1) {
      var col = 0.0;
      for (var u: i32 = 0; u < 8; u = u + 1) {
        col = col + fxTab[HDCT_O + u * 8 + x] * qbuf[blk * 64 + v * 8 + u];
      }
      sum = sum + fxTab[HDCT_O + v * 8 + y] * col;
    }
    buf[blk * 64 + idx] = 0.25 * sum;
  }
  workgroupBarrier();
  if (px < i32(FP.w) && py < i32(FP.h)) {
    let y0 = buf[lblock * 64 + ly * 8 + (lx & 7)] + 128.0;
    let cidx = ly * 8 + (lx >> 1);
    let cb = buf[128 + cidx];
    let cr = buf[192 + cidx];
    let r = clamp(floor(y0 + 1.402 * cr + 0.5), 0.0, 255.0);
    let g = clamp(floor(y0 - 0.344136 * cb - 0.714136 * cr + 0.5), 0.0, 255.0);
    let b = clamp(floor(y0 + 1.772 * cb + 0.5), 0.0, 255.0);
    textureStore(fxDst, vec2<i32>(px, py), vec4<f32>(r / 255.0, g / 255.0, b / 255.0, 1.0));
  }
}
`;
}

function createPreview(device, opt){
  let canvas = null, ctx = null;
  let vidTex = null, vidW = 0, vidH = 0, vidView = null;
  let inTex = null, inW = 0, inH = 0, inView = null;
  let prevTex = null, prevW = 0, prevH = 0, prevView = null;
  let layoutRes = null, layoutFx = null, pipeRes = null, pipeFx = null;
  let resParams = null, fxParams = null, fxQ = null;
  let resOk = false, fxOk = false, fxErr = '';
  const rp = new Float32Array(4), fp = new Float32Array(4);

  async function build(code, entry, layout, label){
    const mod = device.createShaderModule({ code: code, label: label + '-' + entry });
    if (mod.getCompilationInfo) {
      const ci = await mod.getCompilationInfo();
      const msgs = (ci.messages || []).filter(m => m.type === 'error');
      if (msgs.length) throw new Error(entry + ' shader: ' + msgs.map(m => m.message + ' @' + m.lineNum).join('; '));
    }
    const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    return device.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: entry } });
  }

  async function init(){
    try {
      resParams = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      layoutRes = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '2d' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d' } }
      ]});
      pipeRes = await build(RESAMPLE_WGSL, 'mainResample', layoutRes, opt.label + '-res');
      resOk = true;
    } catch (e) { resOk = false; }
    try {
      fxParams = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      layoutFx = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '2d' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d' } }
      ]});
      pipeFx = await build(fxWgsl(opt.hdctO), 'mainFx', layoutFx, opt.label + '-fx');
      fxQ = device.createBuffer({ size: 512, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(fxQ, 0, opt.qTable || new Float32Array(128));
      fxOk = true;
    } catch (e) { fxOk = false; fxErr = String((e && e.message) || e); }
  }

  function attach(canvasEl){
    if (!canvasEl) return false;
    try {
      const c = canvasEl.getContext('webgpu');
      if (!c) throw new Error('webgpu canvas context');
      c.configure({ device: device, format: 'rgba8unorm', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT, alphaMode: 'opaque' });
      canvas = canvasEl; ctx = c;
      return true;
    } catch (e) { canvas = null; ctx = null; return false; }
  }

  function render(videoEl, crop, w, h, artifacts, emit){
    if (!resOk || !ctx || !canvas || !videoEl || !emit) return false;
    const cw = crop ? crop.sw | 0 : 0, ch = crop ? crop.sh | 0 : 0;
    const sx = crop ? Math.max(0, crop.sx | 0) : 0, sy = crop ? Math.max(0, crop.sy | 0) : 0;
    if (!w || !h || cw < 1 || ch < 1) return false;
    try {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (!vidTex || vidW !== cw || vidH !== ch) {
        if (vidTex) vidTex.destroy();
        vidTex = device.createTexture({ size: [cw, ch], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
        vidView = vidTex.createView(); vidW = cw; vidH = ch;
      }
      if (!inTex || inW !== w || inH !== h) {
        if (inTex) inTex.destroy();
        inTex = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
        inView = inTex.createView(); inW = w; inH = h;
      }
      const wantFx = !!artifacts && fxOk;
      if (wantFx && (!prevTex || prevW !== w || prevH !== h)) {
        if (prevTex) prevTex.destroy();
        prevTex = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
        prevView = prevTex.createView(); prevW = w; prevH = h;
      }
      device.queue.copyExternalImageToTexture({ source: videoEl, origin: { x: sx, y: sy } }, { texture: vidTex }, [cw, ch]);
      const enc = device.createCommandEncoder();
      rp[0] = cw; rp[1] = ch; rp[2] = w; rp[3] = h;
      device.queue.writeBuffer(resParams, 0, rp);
      const bgR = device.createBindGroup({ layout: layoutRes, entries: [
        { binding: 0, resource: vidView },
        { binding: 1, resource: { buffer: resParams } },
        { binding: 2, resource: inView }
      ]});
      const pr = enc.beginComputePass();
      pr.setPipeline(pipeRes); pr.setBindGroup(0, bgR);
      pr.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pr.end();
      const curView = ctx.getCurrentTexture().createView();
      emit(enc, wantFx ? prevView : curView, inView, w, h);
      if (wantFx) {
        fp[0] = w; fp[1] = h; fp[2] = 0; fp[3] = 0;
        device.queue.writeBuffer(fxParams, 0, fp);
        const bgF = device.createBindGroup({ layout: layoutFx, entries: [
          { binding: 0, resource: prevView },
          { binding: 1, resource: { buffer: fxParams } },
          { binding: 2, resource: { buffer: opt.tables } },
          { binding: 3, resource: { buffer: fxQ } },
          { binding: 4, resource: curView }
        ]});
        const pf = enc.beginComputePass();
        pf.setPipeline(pipeFx); pf.setBindGroup(0, bgF);
        pf.dispatchWorkgroups(Math.ceil(w / 16), Math.ceil(h / 8));
        pf.end();
      }
      device.queue.submit([enc.finish()]);
      return true;
    } catch (e) { return false; }
  }

  return {
    init: init,
    attach: attach,
    render: render,
    ready: function(){ return resOk && !!ctx; },
    artifactsOk: function(){ return fxOk; },
    describe: function(){ return { resample: resOk, artifacts: fxOk, error: fxErr || null }; }
  };
}
root.KC7GPUPreview = { createPreview: createPreview, previewQTable: previewQTable, ZIGZAG: ZIGZAG_PV };

/* ---------- shared engine (device, buffers, pipelines, capture) ---------- */
function makeTables(src, layout){
  let n = 0;
  for (const it of layout) if (src[it[0]]) n = Math.max(n, it[1] + src[it[0]].length);
  const t = new Float32Array(n);
  for (const it of layout) if (src[it[0]]) t.set(src[it[0]], it[1]);
  return t;
}

function createEngine(opt){
  let device = null, adapterInfo = null, err = '';
  let initPromise = null;
  let tables = null, paramsA = null, paramsB = null, dctParamsBuf = null;
  let inTex = null, inTexW = 0, inTexH = 0, inView = null;
  let outTex = null, outTexW = 0, outTexH = 0;
  let outBuf = null, outBufBytes = 0;
  let midBuf = null, midBytes = 0;
  let coefBuf = null, coefBufBytes = 0;
  let layoutIn = null, layoutMid = null, layoutB = null, layoutDct = null;
  let pipeA = null, pipeB = null, pipeDct = null, pipePvA = null, pipePvB = null, dummy = null;
  let pv = null;
  let dctOk = false, dctErr = '';
  let seedCtr = 1;
  const pA = new Float32Array(24), pB = new Float32Array(16), pDct = new Float32Array(16);
  const state = { ok: false, failed: false };

  async function buildPipeline(code, entry, layout){
    const mod = device.createShaderModule({ code: code, label: opt.label + '-' + entry });
    if (mod.getCompilationInfo) {
      const ci = await mod.getCompilationInfo();
      const msgs = (ci.messages || []).filter(m => m.type === 'error');
      if (msgs.length) throw new Error(entry + ' shader: ' + msgs.map(m => m.message + ' @' + m.lineNum).join('; '));
    }
    const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    return device.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: entry } });
  }

  function init(){
    if (initPromise) return initPromise;
    initPromise = (async function(){
      if (typeof navigator === 'undefined' || !navigator.gpu) { err = 'WebGPU not available'; state.failed = true; return false; }
      try {
        const adapter = await navigator.gpu.requestAdapter(ADAPTER_OPTS);
        if (!adapter) { err = 'no GPU adapter'; state.failed = true; return false; }
        try {
          const info = adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : null);
          if (info) adapterInfo = { vendor: info.vendor || '', architecture: info.architecture || '', device: info.device || '', description: info.description || '' };
        } catch (e) {}
        device = await adapter.requestDevice();
        device.lost.then(function(info){
          state.ok = false; state.failed = true;
          err = 'device lost: ' + (info && info.message ? info.message : '');
        });
        tables = device.createBuffer({ size: opt.tables.length * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(tables, 0, opt.tables);
        paramsA = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        paramsB = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        dctParamsBuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        if (opt.stages === 2) {
          layoutMid = device.createBindGroupLayout({ entries: [
            { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '2d' } },
            { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
            { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
            { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }
          ]});
          layoutB = device.createBindGroupLayout({ entries: [
            { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
            { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
            { binding: 2, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '2d' } },
            { binding: 3, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d' } },
            { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }
          ]});
        } else {
          layoutIn = device.createBindGroupLayout({ entries: [
            { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '2d' } },
            { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
            { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
            { binding: 3, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d' } },
            { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }
          ]});
        }
        // The DCT pass is optional: if it fails to build, capture still uses
        // the GPU process pass and the CPU FDCT.
        try {
          layoutDct = device.createBindGroupLayout({ entries: [
            { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '2d' } },
            { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
            { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
            { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }
          ]});
          pipeDct = await buildPipeline(dctShader(opt.hdctO), 'mainDct', layoutDct);
          dctOk = true;
        } catch (e) { dctOk = false; dctErr = String((e && e.message) || e); }
        if (opt.stages === 2) {
          pipeA = await buildPipeline(opt.procA, 'mainA', layoutMid);
          pipeB = await buildPipeline(opt.procB, 'mainB', layoutB);
          pipePvB = await buildPipeline(opt.procB, 'mainPreviewB', layoutB);
        } else {
          pipeA = await buildPipeline(opt.procA, 'mainCapture', layoutIn);
          pipePvA = await buildPipeline(opt.procA, 'mainPreview', layoutIn);
        }
        dummy = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });
        if (opt.core && opt.core.Q && root.KC7GPUPreview) {
          pv = root.KC7GPUPreview.createPreview(device, {
            label: opt.label, tables: tables, hdctO: opt.hdctO,
            qTable: root.KC7GPUPreview.previewQTable(opt.core.Q)
          });
          await pv.init();
        }
        state.ok = true;
        // warm-up: pays the driver's first-use pipeline compile at start-up,
        // not on the first shutter tap
        try {
          const warmImg = { width: 32, height: 24, data: new Uint8ClampedArray(32 * 24 * 4) };
          await runProcessOnly(warmImg, { iso: opt.defaultIso, strength: 1, noise: false, mode: opt.defaultMode });
          if (dctOk) { const r = await runDct(32, 24); r.release(); }
          else await readPixels(32, 24);
        } catch (e) {}
        return true;
      } catch (e) {
        err = String((e && e.message) || e);
        state.failed = true; state.ok = false;
        return false;
      }
    })();
    return initPromise;
  }

  function ensureInput(w, h){
    if (!inTex || inTexW !== w || inTexH !== h) {
      if (inTex) inTex.destroy();
      inTex = device.createTexture({
        size: [w, h], format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
      });
      inView = inTex.createView();
      inTexW = w; inTexH = h;
    }
  }
  function ensureCapture(w, h){
    ensureInput(w, h);
    const bytes = w * h * 4;
    if (!outBuf || outBufBytes < bytes) {
      if (outBuf) outBuf.destroy();
      outBuf = device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      outBufBytes = bytes;
    }
    if (!outTex || outTexW !== w || outTexH !== h) {
      if (outTex) outTex.destroy();
      outTex = device.createTexture({
        size: [w, h], format: 'rgba8unorm',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
      });
      outTexW = w; outTexH = h;
    }
    if (opt.stages === 2) ensureMid(w, h);
  }
  function ensureMid(w, h){
    const mbytes = w * h * 3 * 4;
    if (!midBuf || midBytes < mbytes) {
      if (midBuf) midBuf.destroy();
      midBuf = device.createBuffer({ size: mbytes, usage: GPUBufferUsage.STORAGE });
      midBytes = mbytes;
    }
  }

  // Live preview: video crop -> GPU texture -> resample -> process pass(es)
  // -> optional JPEG artifact pass -> GPU canvas. No pixel readback.
  function attachPreviewCanvas(canvasEl){ return pv ? pv.attach(canvasEl) : false; }
  function preview(videoEl, opts){
    if (!state.ok || !pv || !pv.ready() || !videoEl || !opts) return false;
    const w = opts.width | 0, h = opts.height | 0;
    if (!w || !h) return false;
    if (opt.stages === 2) ensureMid(w, h);
    return pv.render(videoEl, opts.crop, w, h, !!opts.artifacts, function(enc, outView, inView, pw, ph){
      const seed = (seedCtr += 7) >>> 0;
      opt.fillA(pA, pw, ph, opts, seed);
      device.queue.writeBuffer(paramsA, 0, pA);
      if (opt.stages === 2) {
        opt.fillB(pB, pw, ph, opts, seed);
        device.queue.writeBuffer(paramsB, 0, pB);
        const bgA = device.createBindGroup({ layout: layoutMid, entries: [
          { binding: 0, resource: inView },
          { binding: 1, resource: { buffer: paramsA } },
          { binding: 2, resource: { buffer: tables } },
          { binding: 3, resource: { buffer: midBuf } }
        ]});
        const pa = enc.beginComputePass();
        pa.setPipeline(pipeA);
        pa.setBindGroup(0, bgA);
        pa.dispatchWorkgroups(Math.ceil(pw / 8), Math.ceil(ph / 8));
        pa.end();
        const bgB = device.createBindGroup({ layout: layoutB, entries: [
          { binding: 0, resource: { buffer: midBuf } },
          { binding: 1, resource: { buffer: paramsB } },
          { binding: 2, resource: inView },
          { binding: 3, resource: outView },
          { binding: 4, resource: { buffer: dummy } }
        ]});
        const pb = enc.beginComputePass();
        pb.setPipeline(pipePvB);
        pb.setBindGroup(0, bgB);
        pb.dispatchWorkgroups(Math.ceil(pw / 8), Math.ceil(ph / 8));
        pb.end();
      } else {
        const bg = device.createBindGroup({ layout: layoutIn, entries: [
          { binding: 0, resource: inView },
          { binding: 1, resource: { buffer: paramsA } },
          { binding: 2, resource: { buffer: tables } },
          { binding: 3, resource: outView },
          { binding: 4, resource: { buffer: dummy } }
        ]});
        const pass = enc.beginComputePass();
        pass.setPipeline(pipePvA);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(Math.ceil(pw / 8), Math.ceil(ph / 8));
        pass.end();
      }
    });
  }

  // Process pass(es) only: writes the 8-bit frame to outBuf and outTex.
  async function runProcessOnly(img, opts){
    const w = img.width, h = img.height;
    ensureCapture(w, h);
    device.queue.writeTexture({ texture: inTex }, img.data, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h]);
    const seed = (seedCtr += 7) >>> 0;
    opt.fillA(pA, w, h, opts || {}, seed);
    device.queue.writeBuffer(paramsA, 0, pA);
    const enc = device.createCommandEncoder();
    if (opt.stages === 2) {
      opt.fillB(pB, w, h, opts || {}, seed);
      device.queue.writeBuffer(paramsB, 0, pB);
      const bgA = device.createBindGroup({ layout: layoutMid, entries: [
        { binding: 0, resource: inView },
        { binding: 1, resource: { buffer: paramsA } },
        { binding: 2, resource: { buffer: tables } },
        { binding: 3, resource: { buffer: midBuf } }
      ]});
      const pa = enc.beginComputePass();
      pa.setPipeline(pipeA);
      pa.setBindGroup(0, bgA);
      pa.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pa.end();
      const bgB = device.createBindGroup({ layout: layoutB, entries: [
        { binding: 0, resource: { buffer: midBuf } },
        { binding: 1, resource: { buffer: paramsB } },
        { binding: 2, resource: inView },
        { binding: 3, resource: outTex.createView() },
        { binding: 4, resource: { buffer: outBuf } }
      ]});
      const pb = enc.beginComputePass();
      pb.setPipeline(pipeB);
      pb.setBindGroup(0, bgB);
      pb.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pb.end();
    } else {
      const bg = device.createBindGroup({ layout: layoutIn, entries: [
        { binding: 0, resource: inView },
        { binding: 1, resource: { buffer: paramsA } },
        { binding: 2, resource: { buffer: tables } },
        { binding: 3, resource: outTex.createView() },
        { binding: 4, resource: { buffer: outBuf } }
      ]});
      const pass = enc.beginComputePass();
      pass.setPipeline(pipeA);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pass.end();
    }
    device.queue.submit([enc.finish()]);
  }

  async function readPixels(w, h){
    const bytes = w * h * 4;
    const staging = device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(outBuf, 0, staging, 0, bytes);
    device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const px = new Uint8ClampedArray(staging.getMappedRange().slice(0));
    staging.unmap(); staging.destroy();
    return px;
  }

  function dctGeom(w, h){
    const g = opt.dctGeom(w, h);
    const mcusX = Math.ceil(w / g.mcuW), mcusY = Math.ceil(h / g.mcuH);
    const pw = mcusX * g.mcuW, ph = mcusY * g.mcuH, cw = mcusX * 8, ch = mcusY * 8;
    const ybw = pw >> 3, ybh = ph >> 3, cbw = cw >> 3, cbh = ch >> 3;
    return { pw: pw, ph: ph, cw: cw, ch: ch, ybw: ybw, ybh: ybh, cbw: cbw, cbh: cbh,
      totalY: ybw * ybh, totalC: cbw * cbh, cxs: g.cxs, cys: g.cys };
  }

  async function runDct(w, h){
    const gm = dctGeom(w, h);
    const total = gm.totalY + 2 * gm.totalC;
    const bytes = total * 64 * 4;
    if (!coefBuf || coefBufBytes < bytes) {
      if (coefBuf) coefBuf.destroy();
      coefBuf = device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      coefBufBytes = bytes;
    }
    pDct[0] = w; pDct[1] = h; pDct[2] = gm.pw; pDct[3] = gm.ph;
    pDct[4] = gm.cw; pDct[5] = gm.ch; pDct[6] = gm.ybw; pDct[7] = gm.ybh;
    pDct[8] = gm.cbw; pDct[9] = gm.cbh; pDct[10] = gm.totalY;
    pDct[11] = gm.cxs; pDct[12] = gm.cys; pDct[13] = -128;
    device.queue.writeBuffer(dctParamsBuf, 0, pDct);
    const bg = device.createBindGroup({ layout: layoutDct, entries: [
      { binding: 0, resource: outTex.createView() },
      { binding: 1, resource: { buffer: dctParamsBuf } },
      { binding: 2, resource: { buffer: tables } },
      { binding: 3, resource: { buffer: coefBuf } }
    ]});
    const staging = device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeDct);
    pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(Math.ceil(total / 64));
    pass.end();
    enc.copyBufferToBuffer(coefBuf, 0, staging, 0, bytes);
    device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    // copy out of the mapped range so the arrays can move to the encode worker
    const all = new Float32Array(staging.getMappedRange().slice(0));
    const yN = gm.totalY * 64, cN = gm.totalC * 64;
    const dct = {
      Yc: all.subarray(0, yN),
      Cbc: all.subarray(yN, yN + cN),
      Crc: all.subarray(yN + cN, yN + 2 * cN),
      ybw: gm.ybw, ybh: gm.ybh, cbw: gm.cbw, cbh: gm.cbh
    };
    return {
      dct: dct,
      release: function(){ try { staging.unmap(); } catch (e) {} try { staging.destroy(); } catch (e) {} }
    };
  }

  // Capture: GPU process, then GPU FDCT coefficients for encodeJPEG(img, {dct}).
  // Falls back to pixels if the DCT pipeline is not available.
  async function capture(img, opts){
    if (!state.ok) return null;
    try {
      await runProcessOnly(img, opts || {});
      const w = img.width, h = img.height;
      if (dctOk) {
        const r = await runDct(w, h);
        return { dct: r.dct, pixels: null, release: r.release };
      }
      const px = await readPixels(w, h);
      return { dct: null, pixels: px, release: function(){} };
    } catch (e) {
      err = 'capture: ' + String((e && e.message) || e);
      state.ok = false;
      return null;
    }
  }

  function describe(){
    return {
      supported: typeof navigator !== 'undefined' && !!navigator.gpu,
      ready: state.ok, failed: state.failed, error: err || null,
      adapter: adapterInfo, dct: dctOk, dctError: dctOk ? null : (dctErr || null),
      preview: pv ? pv.describe() : { resample: false, artifacts: false, error: null },
      mode: state.ok ? 'webgpu' : 'cpu'
    };
  }

  return {
    init: init, ok: function(){ return state.ok; },
    attachPreviewCanvas: attachPreviewCanvas,
    preview: preview,
    artifactsOk: function(){ return !!(pv && pv.artifactsOk()); },
    capture: capture, describe: describe,
    _process: runProcessOnly, _readPixels: readPixels
  };
}

/* ---------- LS2 engine ---------- */
function fillLs2(p, w, h, opts, seed){
  const core = root.LS2;
  const iso = core.ISO[opts.iso] || core.ISO[80];
  const mode = (opts.mode && core.modes[opts.mode]) ? core.modes[opts.mode] : core.modes.standard;
  const strength = opts.strength === undefined ? 1 : Math.max(0, Math.min(1, opts.strength));
  const ds = Math.max(w, h) / 2560;                       // LS2_DETAIL_REF in ls2-core.js
  const sC = iso.blur * ds;
  const sE = Math.sqrt(iso.blur * iso.blur + 0.7 * 0.7) * ds; // LS2_CORNER_SIGMA 0.70
  const cell = Math.max(1, Math.round(4 * Math.max(w, h) / 2048)); // LS2_NOISE_REF
  let v = 0;
  for (let k = 0; k < cell; k++) { const f = k / cell; v += (1 - f) * (1 - f) + f * f; }
  const gains = mode.gains || null;
  const bwsep = mode.id === 'bw' ? 1 : (mode.id === 'sepia' ? 2 : 0);
  p[0] = w; p[1] = h; p[2] = iso.y; p[3] = iso.c; p[4] = sC; p[5] = sE;
  p[6] = opts.noise !== false ? 1 : 0; p[7] = seed >>> 0; p[8] = cell; p[9] = 1 / (v / cell);
  p[10] = strength; p[11] = mode.chroma || 1; p[12] = mode.lift || 1; p[13] = gains ? 1 : 0;
  p[14] = gains ? gains[0] : 1; p[15] = gains ? gains[1] : 1; p[16] = gains ? gains[2] : 1; p[17] = bwsep;
  for (let i = 18; i < 24; i++) p[i] = 0;
}

/* ---------- Cyber-shot engine ---------- */
function fillCyberA(p, w, h, opts, seed){
  const core = root.CYBER;
  const iso = core.ISO[opts.iso] || core.ISO[100];
  const mode = (opts.mode && core.modes[opts.mode]) ? core.modes[opts.mode] : core.modes.standard;
  const ds = Math.max(w, h) / 3072;                       // CYBER_DETAIL_REF in cybershot-core.js
  const sC = iso.blur * ds;
  const sE = Math.sqrt(iso.blur * iso.blur + 0.6 * 0.6) * ds; // CYBER_CORNER_SIGMA 0.60
  const mono = mode.mono === 'bw' ? 1 : (mode.mono === 'sepia' ? 2 : 0);
  p[0] = w; p[1] = h; p[2] = sC; p[3] = sE;
  p[4] = mode.chroma > 1 ? mode.chroma : 1;
  p[5] = 0; p[6] = 0; p[7] = 0; p[8] = mono;
  for (let i = 9; i < 24; i++) p[i] = 0;
}
function fillCyberB(p, w, h, opts, seed){
  const core = root.CYBER;
  const iso = core.ISO[opts.iso] || core.ISO[100];
  const mode = (opts.mode && core.modes[opts.mode]) ? core.modes[opts.mode] : core.modes.standard;
  const strength = opts.strength === undefined ? 1 : Math.max(0, Math.min(1, opts.strength));
  const ds = Math.max(w, h) / 3072;                       // CYBER_DETAIL_REF
  const sigmaS = 1.6 * ds;                                // CYBER_SHARP_SIGMA
  const cell = Math.max(1, Math.round(4 * Math.max(w, h) / 2048)); // CYBER_NOISE_REF
  let v = 0;
  for (let k = 0; k < cell; k++) { const f = k / cell; v += (1 - f) * (1 - f) + f * f; }
  p[0] = w; p[1] = h; p[2] = iso.y; p[3] = iso.c; p[4] = iso.sh; p[5] = iso.hi;
  p[6] = sigmaS; p[7] = opts.noise !== false ? 1 : 0; p[8] = seed >>> 0;
  p[9] = cell; p[10] = 1 / (v / cell); p[11] = strength; p[12] = mode.mono ? 1 : 0;
  p[13] = 0; p[14] = 0; p[15] = 0;
}

/* Table layout shared with the process and DCT shaders. LIN 256, ENC 4097,
   TONE 4097, CF 721, HD 721, HDCT 64 (LS2); Cyber-shot adds DL 721. */
const LS2_LAYOUT = [['LIN', 0], ['ENC', 256], ['TONE', 4353], ['CF', 8450], ['HD', 9171], ['HDCT', 9892]];
const CYBER_LAYOUT = [['LIN', 0], ['ENC', 256], ['TONE', 4353], ['CF', 8450], ['HD', 9171], ['DL', 9892], ['HDCT', 10613]];

if (root.LS2 && root.LS2.gpuTables) {
  const tables = makeTables(root.LS2.gpuTables, LS2_LAYOUT);
  root.LS2GPU = createEngine({
    label: 'ls2-gpu', stages: 1, tables: tables, hdctO: 9892, core: root.LS2,
    procA: LS2_WGSL, defaultIso: 80, defaultMode: 'standard',
    fillA: fillLs2,
    dctGeom: function(w, h){
      const portrait = h > w;
      return { mcuW: portrait ? 8 : 16, mcuH: portrait ? 16 : 8, cxs: portrait ? 1 : 2, cys: portrait ? 2 : 1 };
    }
  });
}
if (root.CYBER && root.CYBER.gpuTables) {
  const tables = makeTables(root.CYBER.gpuTables, CYBER_LAYOUT);
  root.CYBERGPU = createEngine({
    label: 'cyber-gpu', stages: 2, tables: tables, hdctO: 10613, core: root.CYBER,
    procA: CYBER_A_WGSL, procB: CYBER_B_WGSL, defaultIso: 100, defaultMode: 'standard',
    fillA: fillCyberA, fillB: fillCyberB,
    dctGeom: function(){ return { mcuW: 16, mcuH: 8, cxs: 2, cys: 1 }; }
  });
}
})(typeof window !== 'undefined' ? window : (typeof module !== 'undefined' ? module.exports : globalThis));
