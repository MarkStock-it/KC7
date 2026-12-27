#!/usr/bin/env node
/* Check the LS2 rendering core (prototype/ls2-core.js) against measured
 * DMC-LS2 targets. Runs in Node on the same module the page loads.
 *
 *   node tools/ls2_core_check.js            all checks
 *   node tools/ls2_core_check.js tone       tone curve
 *   node tools/ls2_core_check.js colour     colour bands and modes
 *   node tools/ls2_core_check.js noise      noise model
 *   node tools/ls2_core_check.js detail     softness / edge rise
 *   node tools/ls2_core_check.js jpeg       encoder layout and options
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { LS2 } = require(path.join(__dirname, '..', 'prototype/ls2-core.js'));
const ls2Src = fs.readFileSync(path.join(__dirname, '..', 'prototype/ls2-core.js'), 'utf8');
const gpuSrc = fs.readFileSync(path.join(__dirname, '..', 'prototype/compact-gpu.js'), 'utf8');

const KODAK_R = [1.0, 0.79433, 0.63096, 0.50119, 0.39811, 0.31623, 0.25119, 0.19953, 0.15849, 0.12589,
  0.1, 0.07943, 0.0631, 0.05012, 0.03981, 0.03162, 0.02512, 0.01995, 0.01585, 0.01259];
const YT = [224.5, 207.8, 190.4, 170.9, 156.1, 136.8, 123.5, 109.5, 94.9, 83.5,
  70.3, 58.6, 49.8, 43.0, 37.3, 31.6, 27.9, 24.1, 20.5, 19.9];
const GAIN = 255 / 224.5;
const s2l = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const l2s = x => x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;

function flat(rgb, w, h) {
  w = w || 16; h = h || 16;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255; }
  return { width: w, height: h, data: d };
}
function run(rgb, opts, w, h) {
  const img = flat(rgb, w, h);
  LS2.process(img, Object.assign({ iso: 80, strength: 1, noise: false, mode: 'standard' }, opts || {}));
  const d = img.data, n = img.width * img.height;
  let R = 0, G = 0, B = 0;
  for (let i = 0; i < n; i++) { R += d[i * 4]; G += d[i * 4 + 1]; B += d[i * 4 + 2]; }
  return [R / n, G / n, B / n];
}
function toLab(rgb) {
  const a = rgb.map(v => s2l(v / 255));
  const X = (0.4124564 * a[0] + 0.3575761 * a[1] + 0.1804375 * a[2]) / 0.95047;
  const Y = 0.2126729 * a[0] + 0.7151522 * a[1] + 0.0721750 * a[2];
  const Z = (0.0193339 * a[0] + 0.1191920 * a[1] + 0.9503041 * a[2]) / 1.08883;
  const f = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function lch(l) {
  const C = Math.hypot(l[1], l[2]);
  let h = Math.atan2(l[2], l[1]) * 180 / Math.PI; if (h < 0) h += 360;
  return { L: l[0], C, h };
}
function dhue(a, b) { let d = a - b; while (d > 180) d -= 360; while (d < -180) d += 360; return d; }
const sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);

const CC = {
  'dark skin': [115, 82, 68], 'light skin': [194, 150, 130], 'blue sky': [98, 122, 157], 'foliage': [87, 108, 67],
  'blue flower': [133, 128, 177], 'bluish green': [103, 189, 170], 'orange': [214, 126, 44], 'purplish blue': [80, 91, 166],
  'moderate red': [193, 90, 99], 'purple': [94, 60, 108], 'yellow green': [157, 188, 64], 'orange yellow': [224, 163, 46],
  'blue': [56, 61, 150], 'green': [70, 148, 73], 'red': [175, 54, 60], 'yellow': [231, 199, 31],
  'magenta': [187, 86, 149], 'cyan': [8, 133, 161], 'white': [243, 243, 242], 'neutral 8': [200, 200, 200],
  'neutral 6.5': [160, 160, 160], 'neutral 5': [122, 122, 121], 'neutral 3.5': [85, 85, 85], 'black': [52, 52, 52]
};
// measured LS2 colour deviations shared by DaveBox and multi charts
// [dC code, dh deg, dL]; null = conflicting between charts, not targeted
const TG = {
  'dark skin': [null, null, -3.9], 'light skin': [null, null, null], 'blue sky': [8, null, null],
  'foliage': [9, -10, null], 'blue flower': [7, 3, null], 'bluish green': [-3, 15, null],
  'orange': [8, 3, null], 'purplish blue': [13, null, null], 'moderate red': [6.5, -8, null],
  'purple': [11, -3, null], 'yellow green': [4, -5.4, null], 'orange yellow': [3.5, 4, null],
  'blue': [13, -2, null], 'green': [null, -3.7, null], 'red': [11.7, 4, null],
  'yellow': [null, 2.7, null], 'magenta': [11.5, -7.5, null], 'cyan': [5, 18, null]
};

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  OK   ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

function tone() {
  console.log('TONE (20 Kodak steps, noise off, Standard; target = LS2 table scaled white step 255)');
  let maxe = 0;
  for (let i = 0; i < 20; i++) {
    const codeIn = Math.round(255 * l2s(KODAK_R[i]));
    const o = run([codeIn, codeIn, codeIn]);
    const yo = 0.299 * o[0] + 0.587 * o[1] + 0.114 * o[2];
    const tg = YT[i] * GAIN;
    maxe = Math.max(maxe, Math.abs(yo - tg));
    if (i % 2 === 0 || i === 19) console.log('    step ' + String(i + 1).padStart(2) + ' r ' + KODAK_R[i].toFixed(5) + ' in ' + String(codeIn).padStart(3) + ' -> ' + yo.toFixed(1) + ' target ' + tg.toFixed(1) + ' (' + sgn(yo - tg) + ')');
  }
  check('tone table within 1.5 code', maxe <= 1.5, 'max abs miss ' + maxe.toFixed(2));
  check('black maps to 0', run([0, 0, 0])[1] <= 0.01);
  check('white clips to 255', Math.abs(run([255, 255, 255])[1] - 255) < 0.01);
  check('curveCode monotonic', (() => { let p = -1; for (let r = 0; r <= 1.0001; r += 0.01) { const c = LS2.curveCode(r); if (c < p - 1e-6) return false; p = c; } return true; })());
}

function colour() {
  console.log('COLOUR (ColorChecker patches as input, noise off, Standard; target = measured LS2 chart deviation)');
  let eC = 0, eH = 0, nC = 0, nH = 0, dL = 0, nL = 0, darkDL = null;
  for (const name of Object.keys(CC)) {
    const ref = lch(toLab(CC[name]));
    const out = run(CC[name]);
    const oc = lch(toLab(out));
    const dC = oc.C - ref.C, dH = dhue(oc.h, ref.h), dLv = oc.L - ref.L;
    const t = TG[name] || [null, null, null];
    if (t[0] !== null) { eC += Math.abs(dC - t[0]); nC++; }
    if (t[1] !== null) { eH += Math.abs(dH - t[1]); nH++; }
    if (t[2] !== null) { dL += dLv; nL++; darkDL = dLv; }
    const mark = (t[0] === null && t[1] === null && t[2] === null) ? ' (no shared target)' : '';
    if (!name.startsWith('neutral') && name !== 'white' && name !== 'black') {
      console.log('    ' + name.padEnd(14) + ' dC ' + sgn(dC) + ' (' + (t[0] === null ? '—' : sgn(t[0])) + ')  dh ' + sgn(dH) + '° (' + (t[1] === null ? '—' : sgn(t[1]) + '°') + ')  dL ' + sgn(dLv) + (t[2] === null ? '' : ' (' + sgn(t[2]) + ')') + mark);
    }
    if (name.startsWith('neutral') || name === 'white' || name === 'black') {
      if (Math.abs(dC) > 0.2 || Math.abs(dH) > 0.2) { console.log('    neutral moved: ' + name + ' dC ' + dC.toFixed(2) + ' dh ' + dH.toFixed(2)); }
    }
  }
  check('colour chroma mean abs miss <= 4', eC / nC <= 4, (eC / nC).toFixed(2) + ' codes over ' + nC + ' patches');
  check('colour hue mean abs miss <= 2.5 deg', eH / nH <= 2.5, (eH / nH).toFixed(2) + '° over ' + nH + ' patches');
  check('dark skin L* within 1 of measured −3.9', nL === 1 && Math.abs(darkDL - (-3.9)) <= 1, 'proto dL ' + sgn(darkDL) + ' vs measured −3.9');
  check('neutrals do not move in chroma/hue', ['white', 'neutral 8', 'neutral 6.5', 'neutral 5', 'neutral 3.5', 'black'].every(n => {
    const ref = lch(toLab(CC[n])), oc = lch(toLab(run(CC[n])));
    return Math.abs(oc.C - ref.C) < 0.05 && Math.abs(dhue(oc.h, ref.h)) < 0.05;
  }));

  console.log('  MODES');
  const mids = ['red', 'blue', 'green', 'yellow', 'cyan', 'magenta', 'orange', 'purple', 'light skin'];
  for (const m of ['natural', 'vivid']) {
    let rc = 0, rl = 0, n = 0;
    for (const name of mids) {
      const a = lch(toLab(run(CC[name], { mode: 'standard' })));
      const b = lch(toLab(run(CC[name], { mode: m })));
      if (a.C > 10) { rc += b.C / a.C; rl += b.L - a.L; n++; }
    }
    rc /= n; rl /= n;
    if (m === 'natural') check('Natural chroma ratio 0.88 ± 0.05 and L* −1.3 ± 0.6', Math.abs(rc - 0.884) <= 0.05 && Math.abs(rl + 1.3) <= 0.6, 'ratio ' + rc.toFixed(3) + ', dL ' + sgn(rl));
    else check('Vivid chroma ratio 1.17 ± 0.07', Math.abs(rc - 1.173) <= 0.07, 'ratio ' + rc.toFixed(3) + ' (gamut-limited patches pull it down)');
  }
  const lin = v => v.map(x => s2l(x / 255));
  const gs = lin(run([128, 128, 128]));
  for (const [m, g, t] of [['cool', [0.730, 0.951, 1.340], 'rms 0.031'], ['warm', [1.161, 0.946, 0.645], 'rms 0.022']]) {
    const go = lin(run([128, 128, 128], { mode: m }));
    const r = [0, 1, 2].map(k => go[k] / gs[k]);
    const miss = Math.max(...r.map((v, k) => Math.abs(v - g[k])));
    check(m + ' linear gains match chart fit (' + t + ')', miss <= 0.08,
      'R ' + r[0].toFixed(3) + ' G ' + r[1].toFixed(3) + ' B ' + r[2].toFixed(3));
  }
  const std = run([194, 150, 130]), bw = run([194, 150, 130], { mode: 'bw' }), sep = run([194, 150, 130], { mode: 'sepia' });
  const ly = 0.299 * std[0] + 0.587 * std[1] + 0.114 * std[2];
  check('B&W = Rec.601 luma of Standard (within 1 code)', Math.abs(bw[0] - ly) <= 1 && bw[0] === bw[1] && bw[1] === bw[2], bw[0].toFixed(1) + ' vs ' + ly.toFixed(1));
  const se = [Math.min(255, ly + 26.5), Math.max(0, ly - 9.5), Math.max(0, ly - 30.5)];
  check('Sepia = luma + measured offsets (within 1.5 code)', sep.every((v, k) => Math.abs(v - se[k]) <= 1.5),
    sep.map(v => v.toFixed(1)).join(',') + ' target ' + se.map(v => v.toFixed(1)).join(','));
  const grey = run([128, 128, 128], { mode: 'bw' });
  check('B&W image is neutral', grey[0] === grey[1] && grey[1] === grey[2]);
}

function sig(img){
  const d = img.data, n = img.width * img.height;
  let y1 = 0, y2 = 0, c1 = 0, c2 = 0, ga = 0, gb = 0;
  for (let i = 0; i < n; i++) {
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
    const y = 0.299 * R + 0.587 * G + 0.114 * B;
    y1 += y; y2 += y * y;
    const cg = R - G, bg = B - G;
    ga += cg; c1 += cg * cg; gb += bg; c2 += bg * bg;
  }
  const my = y1 / n;
  return { y: Math.sqrt(Math.max(0, y2 / n - my * my)), c: 0.5 * (Math.sqrt(Math.max(0, c1 / n - (ga / n) ** 2)) + Math.sqrt(Math.max(0, c2 / n - (gb / n) ** 2))) };
}
function noise() {
  console.log('NOISE (256x256 flat fields, noise on, 4 px chroma cell; generator sigma before JPEG)');
  const codes = [31, 74, 111, 158, 204, 244];
  const res = {};
  for (const iso of [80, 100, 200, 400]) {
    res[iso] = {};
    let line = '    ISO ' + String(iso).padStart(3) + ':';
    for (const want of codes) {
      let best = 0, bd = 1e9;
      for (let g = 1; g < 255; g++) { const o = run([g, g, g]); const d = Math.abs(o[1] - want); if (d < bd) { bd = d; best = g; } }
      const img = flat([best, best, best], 256, 256);
      LS2.process(img, { iso, strength: 1, noise: true, noiseCell: 4, mode: 'standard' });
      const s = sig(img);
      res[iso][want] = s;
      line += ' code' + want + ' Y' + s.y.toFixed(2) + ' C' + s.c.toFixed(2) + ';';
    }
    console.log(line);
  }
  // Saved-file targets (after JPEG): ISO 400 luma by code, chroma floor at ISO 80/400
  const lowMid = [31, 74, 111, 158];
  check('ISO 80 chroma sigma 2.2–4.0 over low/mid tones', lowMid.every(c => res[80][c].c >= 2.2 && res[80][c].c <= 4.0), 'code 111 C ' + res[80][111].c.toFixed(2));
  check('ISO 400 chroma sigma 6.0–10.0 over low/mid tones', lowMid.every(c => res[400][c].c >= 6.0 && res[400][c].c <= 10.0), 'code 111 C ' + res[400][111].c.toFixed(2));
  check('ISO 400 shadow luma sigma 6–9 at code ~31', res[400][31].y >= 6 && res[400][31].y <= 9, res[400][31].y.toFixed(2));
  check('ISO 400 mid luma sigma 3.5–5.0 at code ~111', res[400][111].y >= 3.5 && res[400][111].y <= 5.0, res[400][111].y.toFixed(2));
  check('luma noise fades with code (shadow > mid > highlight)', res[400][31].y > res[400][111].y && res[400][111].y > res[400][244].y);
  check('chroma noise grows with ISO', res[80][111].c < res[100][111].c && res[100][111].c < res[200][111].c && res[200][111].c < res[400][111].c,
    [80, 100, 200, 400].map(i => res[i][111].c.toFixed(2)).join(' < '));
  check('luma floor stays > 0.5 at every ISO/tone', [80, 400].every(i => codes.every(c => res[i][c].y > 0.5)));
  check('B&W noise is luma only (R=G=B)', (() => {
    const img = flat([120, 120, 120], 96, 96);
    LS2.process(img, { iso: 400, strength: 1, noise: true, mode: 'bw', noiseCell: 4 });
    for (let i = 0; i < img.data.length; i += 4) if (img.data[i] !== img.data[i + 1] || img.data[i + 1] !== img.data[i + 2]) return false;
    return true;
  })());
}

function edgeRise(img, cx, cy, vertical){
  // average a strip and find 10% and 90% crossings
  const w = img.width, h = img.height, d = img.data;
  const L = (x, y) => { const p = (y * w + x) * 4; return 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]; };
  const half = 10;
  const xs = [], ys = [];
  if (vertical) {
    for (let x = Math.max(0, cx - half); x <= Math.min(w - 1, cx + half); x++) { let s = 0, n = 0; for (let y = cy - 30; y <= cy + 30; y++) { s += L(x, y); n++; } xs.push(x); ys.push(s / n); }
  } else {
    for (let y = Math.max(0, cy - half); y <= Math.min(h - 1, cy + half); y++) { let s = 0, n = 0; for (let x = cx - 30; x <= cx + 30; x++) { s += L(x, y); n++; } xs.push(y); ys.push(s / n); }
  }
  const lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 5) return 0;
  const cross = (t) => {
    const lv = lo + t * (hi - lo);
    for (let i = 1; i < ys.length; i++) {
      if ((ys[i - 1] - lv) * (ys[i] - lv) <= 0 && ys[i] !== ys[i - 1]) {
        const f = (lv - ys[i - 1]) / (ys[i] - ys[i - 1]);
        return xs[i - 1] + f * (xs[i] - xs[i - 1]);
      }
    }
    return NaN;
  };
  return cross(0.9) - cross(0.1);
}
function edgeImage(w, h, ex, dark, bright, vertical){
  const img = flat([0, 0, 0], w, h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const v = vertical ? (x >= ex ? bright : dark) : (y >= ex ? bright : dark);
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v;
  }
  return img;
}
function detail(){
  console.log('DETAIL (10–90 % edge rise in pixels; 256 px high-res reference scale = 2048 capture)');
  // reference geometry 2048x1536: centre edge and near-edge edge (right edge, mid height)
  const W = 2048, H = 1536;
  let prev = 0;
  for (const iso of [80, 200, 400]) {
    const mk = (ex) => { const img = edgeImage(W, H, ex, 50, 200, true); LS2.process(img, { iso, strength: 1, noise: false, mode: 'standard' }); return img; };
    const cen = mk(1024), edge = mk(2016);
    const rC = edgeRise(cen, 1024, 768, true), rE = edgeRise(edge, 2016, 768, true);
    console.log('    ISO ' + String(iso).padStart(3) + ': centre rise ' + rC.toFixed(2) + ' px, near right edge ' + rE.toFixed(2) + ' px');
    if (iso === 80) {
      check('ISO 80 centre rise 1.6–4.0 px (measured 2.4)', rC >= 1.6 && rC <= 4.0, rC.toFixed(2) + ' px');
      check('corner softness: edge rise > centre by 0.2–3 px (measured +0.6..+1.0)', rE - rC >= 0.2 && rE - rC <= 3.0, '+' + (rE - rC).toFixed(2) + ' px');
    }
    if (iso === 400) check('ISO 400 rise > ISO 80 rise (measured 2.4 -> 3.2)', rC > prev + 0.4, (prev ? prev.toFixed(2) + ' -> ' : '') + rC.toFixed(2) + ' px');
    prev = rC;
  }
  // unprocessed sharp edge for reference
  const sharp = edgeImage(W, H, 1024, 50, 200, true);
  console.log('    input sharp edge rise ' + edgeRise(sharp, 1024, 768, true).toFixed(2) + ' px');
  // small image scales softness with long side
  const mid = edgeImage(1024, 768, 512, 50, 200, true);
  LS2.process(mid, { iso: 80, strength: 1, noise: false, mode: 'standard' });
  const rs = edgeRise(mid, 512, 384, true);
  check('softness scales with image size (1024 px rise 1.0–1.9 px)', rs >= 1.0 && rs <= 1.9, rs.toFixed(2) + ' px');
}

function jpeg(){
  console.log('JPEG ENCODER');
  check('exports present', ['process', 'encodeJPEG', 'Q', 'ISO', 'modes', 'curveCode', 'profile'].every(k => k in LS2));
  const base = flat([128, 128, 128], 64, 48);
  const land = LS2.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(base.data) }, { iso: 80, quality: 'fine', date: '2026:12:26 12:00:00' });
  const port = LS2.encodeJPEG({ width: 48, height: 64, data: new Uint8ClampedArray(48 * 64 * 4).fill(128) }, { iso: 400, quality: 'fine', date: '2026:12:26 12:00:00' });
  const du = (j) => Array.from(j.data.slice(0, 12)).map(v => v.toString(16).padStart(2, '0')).join(' ');
  check('landscape 4:2:2 horizontal, DRI 0', land.mode === '422h' && land.dri === 0 && land.data[0] === 0xFF && land.data[1] === 0xD8);
  check('portrait 4:2:2 vertical', port.mode === '422v');
  function segList(j){ const d = j.data, out = []; let p = 2; while (p + 4 <= d.length) { if (d[p] !== 0xFF) { p++; continue; } const m = d[p + 1]; if (m === 0xDA) { out.push(m); break; } const L = (d[p + 2] << 8) | d[p + 3]; out.push(m); if (L < 2) break; p += 2 + L; } return out; }
  const ls = segList(land);
  check('APP1 Exif right after SOI, then APP2 ICC, no APP0', ls[0] === 0xE1 && ls[1] === 0xE2 && !ls.includes(0xE0), ls.slice(0, 8).map(v => v.toString(16)).join(' '));
  check('landscape DQT single segment, DHT single segment, DRI value 0, then SOS', (() => { const k = ls.indexOf(0xC4); return ls.filter(v => v === 0xDB).length === 1 && ls.filter(v => v === 0xC4).length === 1 && ls.includes(0xDD) && ls[ls.length - 1] === 0xDA; })());
  const ps = segList(port);
  check('portrait two DQT segments, four DHT segments, no DRI', ps.filter(v => v === 0xDB).length === 2 && ps.filter(v => v === 0xC4).length === 4 && !ps.includes(0xDD));
  const ascii = Buffer.from(land.data.slice(0, 1200)).toString('latin1');
  check('compact EXIF Make/Model/emulation Software', ascii.includes('Panasonic') && ascii.includes('DMC-LS2') && ascii.includes('KC7 emulation - LS2 prototype') && ascii.includes('0220'));
  check('no JFIF APP0', (() => { let p = 2; while (p < land.data.length - 4) { const m = land.data[p + 1]; if (m === 0xDA) break; if (m === 0xE0) return false; if (m === 0xE1 || m === 0xE2 || m === 0xDB || m === 0xC4 || m === 0xC0 || m === 0xDD) { p += 2 + ((land.data[p + 2] << 8) | land.data[p + 3]); continue; } p++; } return true; })());
  // bigger textured image for quality/size check
  const W = 256, H = 192, d = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  for (let i = 0; i < W * H; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const x = i % W, y = (i / W) | 0;
    d[i * 4] = (x * 0.7 + (seed >> 8) % 40) | 0; d[i * 4 + 1] = (y * 0.8 + (seed >> 12) % 40) | 0; d[i * 4 + 2] = ((x + y) * 0.4 + (seed >> 16) % 40) | 0; d[i * 4 + 3] = 255;
  }
  const img = { width: W, height: H, data: d };
  const fine = LS2.encodeJPEG({ width: W, height: H, data: new Uint8ClampedArray(d) }, { quality: 'fine', date: '2026:12:26 12:00:00' });
  const norm = LS2.encodeJPEG({ width: W, height: H, data: new Uint8ClampedArray(d) }, { quality: 'normal', date: '2026:12:26 12:00:00' });
  check('quality Fine uses a finer table set than Standard JPEG', fine.qset < norm.qset && fine.bytes > norm.bytes && norm.qset >= 18,
    'Fine set ' + (fine.qset + 1) + ' ' + fine.bytes + ' B; Normal set ' + (norm.qset + 1) + ' ' + norm.bytes + ' B');
  check('table sets from the 20 measured LS2 pairs', LS2.Q.length === 20 && LS2.Q.every(q => q.length === 128));
  check('mode option changes encoder input only through process (no mode in encoder)',
    (() => { const a = LS2.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(base.data) }, { mode: 'warm', date: '2026:12:26 12:00:00', qset: 0 }); const b = LS2.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(base.data) }, { mode: 'cool', date: '2026:12:26 12:00:00', qset: 0 }); return Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0; })());
}

function timing(){
  const W = 2048, H = 1536, d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    d[p] = (i % W) >> 3; d[p + 1] = ((i / W) | 0) >> 3; d[p + 2] = ((i % W + ((i / W) | 0)) >> 4); d[p + 3] = 255;
  }
  const img = { width: W, height: H, data: d };
  const t0 = Date.now(); LS2.process(img, { iso: 80, strength: 1, noise: true, mode: 'standard' }); const tp = Date.now() - t0;
  const t1 = Date.now(); LS2.encodeJPEG(img, { iso: 80, quality: 'fine', date: '2026:12:26 12:00:00' }); const te = Date.now() - t1;
  console.log('TIMING 2048x1536 (Node on this computer): process ' + tp + ' ms, encodeJPEG ' + te + ' ms');
  check('2048x1536 process under 4000 ms', tp < 4000, tp + ' ms');
}

function highlightClip(){
  console.log('HIGHLIGHT CLIP (hue-preserving scale above linear 1.0; noise off, ISO 80)');
  const g = (v, mode) => run([v, v, v], { mode: mode });
  const cool250 = g(250, 'cool'), cool150 = g(150, 'cool');
  const warm250 = g(250, 'warm'), warm150 = g(150, 'warm');
  const hue = (rgb) => lch(toLab(rgb)).h;
  const coolShift = Math.abs(dhue(hue(cool250), hue(cool150)));
  const warmShift = Math.abs(dhue(hue(warm250), hue(warm150)));
  check('Cool white 250 keeps the Cool hue (vs Cool 150)', coolShift <= 1.0 && cool250.every((v, k) => Math.abs(v - [195, 219, 255][k]) <= 1.5),
    'hue gap ' + coolShift.toFixed(2) + '°, out ' + cool250.map(v => v.toFixed(0)).join(','));
  check('Warm white 250 keeps the Warm hue (vs Warm 150)', warmShift <= 1.0 && warm250.every((v, k) => Math.abs(v - [255, 233, 197][k]) <= 1.5),
    'hue gap ' + warmShift.toFixed(2) + '°, out ' + warm250.map(v => v.toFixed(0)).join(','));
  check('LS2 CPU and WGSL scale all channels together',
    /const hiClip = Math\.max\(r, g, b\);/.test(ls2Src) && /hue-preserving highlight clip/.test(gpuSrc));
}

const what = process.argv[2] || 'all';
if (what === 'all' || what === 'tone') tone();
if (what === 'all' || what === 'colour') colour();
if (what === 'all' || what === 'noise') noise();
if (what === 'all' || what === 'detail') detail();
if (what === 'all' || what === 'jpeg') jpeg();
if (what === 'all' || what === 'clip') highlightClip();
if (what === 'all') timing();
console.log('\nLS2 CORE RESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
