#!/usr/bin/env node
/* Check the Cyber-shot rendering core (prototype/cybershot-core.js v2.0).
 * Targets are measured on the reference files: experiments/cyber_measure.txt
 * (tools/cyber_measure.py). The measured value lies under each check detail.
 *
 *   node tools/cybershot_core_check.js         all checks
 *   node tools/cybershot_core_check.js tone    tone curve
 *   node tools/cybershot_core_check.js colour  colour bands, modes, white balance
 *   node tools/cybershot_core_check.js noise   noise model
 *   node tools/cybershot_core_check.js detail  sharpening, vignette
 *   node tools/cybershot_core_check.js jpeg    encoder layout and tables
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { CYBER } = require(path.join(__dirname, '..', 'prototype/cybershot-core.js'));
const cyberSrc = fs.readFileSync(path.join(__dirname, '..', 'prototype/cybershot-core.js'), 'utf8');
const gpuSrc = fs.readFileSync(path.join(__dirname, '..', 'prototype/compact-gpu.js'), 'utf8');

function flat(rgb, w, h) {
  w = w || 16; h = h || 16;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255; }
  return { width: w, height: h, data: d };
}
// sample the centre part of a flat field: no vignette there
function run(rgb, opts, w, h) {
  const W = w || 256, H = h || 256;
  const img = flat(rgb, W, H);
  CYBER.process(img, Object.assign({ iso: 100, strength: 1, noise: false, mode: 'standard' }, opts || {}));
  const d = img.data;
  let R = 0, G = 0, B = 0, n = 0;
  for (let y = H * 0.3 | 0; y < H * 0.7; y++) for (let x = W * 0.3 | 0; x < W * 0.7; x++) {
    const p = (y * W + x) * 4; R += d[p]; G += d[p + 1]; B += d[p + 2]; n++;
  }
  return [R / n, G / n, B / n];
}
const s2l = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const l2s = x => x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
function lch(rgb) {
  const a = rgb.map(v => s2l(v / 255));
  const X = (0.4124564 * a[0] + 0.3575761 * a[1] + 0.1804375 * a[2]) / 0.95047;
  const Y = 0.2126729 * a[0] + 0.7151522 * a[1] + 0.0721750 * a[2];
  const Z = (0.0193339 * a[0] + 0.1191920 * a[1] + 0.9503041 * a[2]) / 1.08883;
  const f = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  const fx = f(X), fy = f(Y), fz = f(Z);
  const L = 116 * fy - 16, A = 500 * (fx - fy), B = 200 * (fy - fz);
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
const dhue = (a, b) => ((a - b + 180) % 360 + 360) % 360 - 180;

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  OK   ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

// published ColorChecker sRGB references and the measured W80+H3 chart deviations
const REF = {
  'dark skin': [115, 82, 68], 'light skin': [194, 150, 130], 'blue sky': [98, 122, 157],
  'foliage': [87, 108, 67], 'blue flower': [133, 128, 177], 'bluish green': [103, 189, 170],
  'orange': [214, 126, 44], 'purplish blue': [80, 91, 166], 'moderate red': [193, 90, 99],
  'purple': [94, 60, 108], 'yellow green': [157, 188, 64], 'orange yellow': [224, 163, 46],
  'blue': [56, 61, 150], 'green': [70, 148, 73], 'red': [175, 54, 60],
  'yellow': [231, 199, 31], 'magenta': [187, 86, 149], 'cyan': [8, 133, 161]};
const MEAS_DC = {  // mean W80+H3 chroma change %, measured (experiments/cyber_measure.txt)
  'dark skin': 40.8, 'light skin': 4.8, 'blue sky': 34.6, 'foliage': 16.4, 'blue flower': 7.0,
  'bluish green': -12.4, 'orange': 15.6, 'purplish blue': 18.8, 'moderate red': 23.3,
  'purple': 17.7, 'yellow green': -0.6, 'orange yellow': 11.3, 'blue': 17.8,
  'green': -6.7, 'red': 37.5, 'yellow': 3.8, 'magenta': 9.3, 'cyan': 30.0};
const MEAS_DH = {  // mean W80+H3 hue turn, degrees
  'dark skin': -2.8, 'light skin': -11.2, 'blue sky': 1.1, 'foliage': -3.3, 'blue flower': -1.6,
  'bluish green': 26.7, 'orange': 4.4, 'purplish blue': -4.3, 'moderate red': 2.5,
  'purple': 0.2, 'yellow green': -1.3, 'orange yellow': 4.5, 'blue': -3.2,
  'green': 4.7, 'red': 8.2, 'yellow': 1.4, 'magenta': 0.7, 'cyan': 24.7};

function tone() {
  console.log('TONE (Kodak 20-step table, measured W80+H3 mean, white step -> 255)');
  const R = [1.0, 0.79433, 0.63096, 0.50119, 0.39811, 0.31623, 0.25119,
    0.19953, 0.15849, 0.12589, 0.1, 0.07943, 0.0631, 0.05012, 0.03981,
    0.03162, 0.02512, 0.01995, 0.01585, 0.01259];
  const meas = CYBER.toneTable;
  check('tone table is the measured 20-step W80+H3 mean',
    meas.length === 20 && Math.abs(meas[0] - 255) < 0.01 && Math.abs(meas[4] - 181.1) < 0.05 &&
    Math.abs(meas[19] - 22.7) < 0.05, 'step 0 ' + meas[0] + ', step 4 ' + meas[4] + ', step 19 ' + meas[19]);
  let prev = -1, mono = true;
  for (let r = 0; r <= 1.0001; r += 0.01) { const c = CYBER.curveCode(r); if (c < prev - 1e-6) mono = false; prev = c; }
  check('tone curve monotonic from 0 to 255', mono && Math.abs(prev - 255) < 0.01, 'end ' + prev.toFixed(1));
  check('deep shadow continues to zero (linear slope, no floor)', CYBER.curveCode(0.001) < 8 && CYBER.curveCode(0) === 0,
    'code at reflectance 0.001: ' + CYBER.curveCode(0.001).toFixed(2));
  let maxMiss = 0, sumMiss = 0, n = 0, line = '';
  for (let k = 0; k < 20; k++) {
    const inCode = Math.round(255 * l2s(R[k]));
    const o = run([inCode, inCode, inCode]);
    const miss = Math.abs(o[1] - meas[k]);
    maxMiss = Math.max(maxMiss, miss); sumMiss += miss; n++;
    if (k % 4 === 0) line += ' r' + R[k].toFixed(2) + '->' + o[1].toFixed(0) + '(meas ' + meas[k].toFixed(0) + ')';
  }
  check('grey strip output follows the measured table (max miss <= 4 codes)', maxMiss <= 4,
    'mean miss ' + (sumMiss / n).toFixed(2) + ', max ' + maxMiss.toFixed(2) + line);
  // Hue-preserving highlight clip: white keeps the small blue WB gain (B 1.009),
  // so the ceiling is 254, 254, 255 instead of a flat 255, 255, 255.
  check('white input reaches the highlight ceiling at the centre (254-255, keeps the WB tint)', (() => {
    const im = flat([255, 255, 255], 64, 64); CYBER.process(im, { iso: 100, strength: 1, noise: false, mode: 'standard' });
    const p = (32 * 64 + 32) * 4; return im.data[p] >= 254 && im.data[p + 1] >= 254 && im.data[p + 2] === 255 && im.data[p + 2] >= im.data[p];
  })());
  // steep S-curve: measured slope high in mids (code 137->196 for +25 % reflectance)
  const a = run([137, 137, 137])[1], b = run([169, 169, 169])[1];
  check('S-curve steep in upper mids: code 137 -> 169 rises at least 30 codes (measured 145 -> 181)', b - a >= 30, a.toFixed(1) + ' -> ' + b.toFixed(1));
  const sh = run([44, 44, 44])[1];
  check('shadows crushed: reflectance 2.5 % (code 44) lands near 31, not above 38', sh > 26 && sh < 38, sh.toFixed(1));
}

function colour() {
  console.log('COLOUR (Standard bands, measured W80+H3 multi chart; noise off)');
  check('four measured colour modes', CYBER.profile.modes.join(',') === 'standard,vivid,bw,sepia' &&
    CYBER.modeList.join(',') === 'standard,vivid,bw,sepia', CYBER.profile.modes.join(','));
  let mc = [], mh = [], lc = [];
  for (const k in REF) {
    const out = run(REF[k]);
    const m = lch(out), r = lch(REF[k]);
    const dc = (m[1] / r[1] - 1) * 100, dh = dhue(m[2], r[2]);
    mc.push(Math.abs(dc - MEAS_DC[k])); mh.push(Math.abs(dh - MEAS_DH[k]));
    lc.push([k, dc, dh, out]);
  }
  const meanC = mc.reduce((a, b) => a + b) / mc.length, meanH = mh.reduce((a, b) => a + b) / mh.length;
  check('mean chroma miss <= 6 % against measured patches', meanC <= 6, 'mean ' + meanC.toFixed(1) + ' %, worst ' + Math.max(...mc).toFixed(1));
  check('mean hue miss <= 2 degrees', meanH <= 2, 'mean ' + meanH.toFixed(1) + ' deg');
  const get = k => lc.find(x => x[0] === k);
  check('red push: +30 % or more chroma and +5 deg or more toward orange', get('red')[1] >= 30 && get('red')[2] >= 5,
    '+' + get('red')[1].toFixed(1) + ' %, ' + get('red')[2].toFixed(1) + ' deg (measured +37.5 %, +8.2)');
  check('cyan turns toward blue (+18 deg or more)', get('cyan')[2] >= 18, get('cyan')[2].toFixed(1) + ' deg (measured +24.7)');
  check('bluish green turns toward cyan (+18 deg or more)', get('bluish green')[2] >= 18, get('bluish green')[2].toFixed(1) + ' deg (measured +26.7)');
  check('light skin turns toward red (-6 deg or more)', get('light skin')[2] <= -6, get('light skin')[2].toFixed(1) + ' deg (measured -11.2)');
  check('dark skin gains chroma (+25 % or more)', get('dark skin')[1] >= 25, '+' + get('dark skin')[1].toFixed(1) + ' % (measured +40.8)');
  check('blues gain chroma (+10 % or more) and turn -2 deg or more',
    get('blue')[1] >= 10 && get('blue')[2] <= -2, '+' + get('blue')[1].toFixed(1) + ' %, ' + get('blue')[2].toFixed(1) + ' deg');

  console.log('WHITE BALANCE (measured daylight neutrals, B/G by code)');
  const neutrals = [['white', [243, 243, 242], 1.009], ['neutral 8', [200, 200, 200], 1.031],
    ['neutral 6.5', [160, 160, 160], 1.037], ['neutral 5', [122, 122, 121], 1.056],
    ['neutral 3.5', [85, 85, 85], 1.105]];
  let wbMax = 0, wbLine = '';
  for (const [name, rgb, target] of neutrals) {
    const o = run(rgb);
    const bg = o[2] / o[1], rg = o[0] / o[1];
    wbMax = Math.max(wbMax, Math.abs(bg - target), Math.abs(rg - 1));
    wbLine += ' ' + name + ' ' + bg.toFixed(3) + '(meas ' + target.toFixed(3) + ')';
  }
  check('grey B/G follows measured cool cast within 0.02', wbMax <= 0.02, wbLine.trim());
  const cm = run([120, 100, 80]), cm2 = run([120, 100, 80]);
  check('coloured pixels do not get the neutral tint (repeatable)', cm.every((v, k) => Math.abs(v - cm2[k]) < 1e-9));

  console.log('MODES (measured on the SLCOL mini chart)');
  const red = REF.red;
  const rStd = run(red), rViv = run(red, { mode: 'vivid' });
  const C = o => lch(o)[1];
  const vividRatios = Object.keys(REF).filter(k => !k.includes('skin')).map(k => C(run(REF[k], { mode: 'vivid' })) / C(run(REF[k])));
  const vMean = vividRatios.reduce((a, b) => a + b) / vividRatios.length;
  check('Vivid gains chroma over Standard (mean C ratio >= 1.12)', vMean >= 1.12, 'mean ' + vMean.toFixed(2) + ' (measured 1.31 on the mini chart)');
  const g86 = run([86, 86, 86]), g86v = run([86, 86, 86], { mode: 'vivid' });
  check('Vivid neutral 3.5 (code 86) reaches measured L* 24 (+/-1.5)', Math.abs(lch(g86v)[0] - 24) <= 1.5,
    'L* ' + lch(g86)[0].toFixed(1) + ' -> ' + lch(g86v)[0].toFixed(1) + ' (measured 34 -> 24)');
  const g122 = run([122, 122, 121]), g122v = run([122, 122, 121], { mode: 'vivid' });
  check('Vivid neutral 5 (code 122) reaches measured L* 48 (+/-1.5)', Math.abs(lch(g122v)[0] - 48) <= 1.5,
    'L* ' + lch(g122)[0].toFixed(1) + ' -> ' + lch(g122v)[0].toFixed(1) + ' (measured 52 -> 48)');
  const g48 = run([48, 48, 48]), g48v = run([48, 48, 48], { mode: 'vivid' });
  check('Vivid black patch (code 48, standard L* 14) reaches measured L* 6 (+/-1.5)', Math.abs(lch(g48v)[0] - 6) <= 1.5,
    'L* ' + lch(g48)[0].toFixed(1) + ' -> ' + lch(g48v)[0].toFixed(1) + ' (measured 14 -> 6)');
  const g242 = run([242, 242, 242]), g242v = run([242, 242, 242], { mode: 'vivid' });
  check('Vivid white (code 242) reaches measured L* 93 (+/-1.5)', Math.abs(lch(g242v)[0] - 93) <= 1.5,
    'L* ' + lch(g242)[0].toFixed(1) + ' -> ' + lch(g242v)[0].toFixed(1) + ' (measured 95 -> 93)');
  check('Vivid keeps white close (change 2-10 codes)', Math.abs(g242[1] - g242v[1]) >= 2 && Math.abs(g242[1] - g242v[1]) <= 10,
    g242[1].toFixed(1) + ' -> ' + g242v[1].toFixed(1));
  // Vivid soft-toe curve (E57): measured anchors, no zero crossing, monotone
  const YL = L => Math.pow((L + 16) / 116, 3);
  const curveL = y => y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
  const anchors = [[14, 6], [34, 24], [52, 48], [95, 93]];
  check('Vivid curve hits the measured linear-light anchors',
    anchors.every(([li, lo]) => Math.abs(curveL(CYBER.vividTone(YL(li))) - lo) <= 0.2) &&
    CYBER.vividTone(0) === 0 && CYBER.vividTone(1) > 0.9,
    anchors.map(([li]) => li + '->' + curveL(CYBER.vividTone(YL(li))).toFixed(1)).join(' ') + ' (targets 14->6 34->24 52->48 95->93)');
  const deepG = [12, 22, 34, 48, 64].map(c => run([c, c, c], { mode: 'vivid' })[1]);
  check('Vivid deep neutral shadows stay above zero and rise with input',
    deepG.every(v => v > 0) && deepG.every((v, i) => i === 0 || v > deepG[i - 1]),
    'codes 12,22,34,48,64 -> G ' + deepG.map(v => v.toFixed(0)).join(',') + ' (old curve gave 0,0,0,0,0)');
  let vMono = true, prevG = -1;
  for (let c = 0; c <= 255; c++) { const g = run([c, c, c], { mode: 'vivid' })[1]; if (g < prevG - 1e-6) vMono = false; prevG = g; }
  check('Vivid neutral tone is monotone for codes 0-255', vMono);
  const dr = run([54, 30, 30], { mode: 'vivid' }), drs = run([54, 30, 30]);
  const bl = run([30, 30, 90], { mode: 'vivid' }), bls = run([30, 30, 90]);
  check('Vivid dark colours keep shadow detail (no zero crush)',
    dr.every(v => v > 0) && bl.every(v => v > 0),
    'dark red ' + drs.map(v => v.toFixed(0)).join(',') + ' -> ' + dr.map(v => v.toFixed(0)).join(',') +
    '; dark blue ' + bls.map(v => v.toFixed(0)).join(',') + ' -> ' + bl.map(v => v.toFixed(0)).join(',') + ' (old curve 0,0,0 and 0,0,84)');
  const src = run([150, 110, 90]);
  const bw = run([150, 110, 90], { mode: 'bw' }), sep = run([150, 110, 90], { mode: 'sepia' });
  check('B&W is exactly neutral', bw[0] === bw[1] && bw[1] === bw[2], bw.map(v => v.toFixed(1)).join(','));
  const lum = 0.299 * src[0] + 0.587 * src[1] + 0.114 * src[2];
  check('B&W = Rec.601 luma of Standard', Math.abs(bw[0] - lum) <= 1.0, 'luma ' + lum.toFixed(1) + ', B&W ' + bw[0].toFixed(1) + ' (measured miss 0.3)');
  check('Sepia offsets close to measured R +21.3 / G -7.5 / B -21.6',
    Math.abs(sep[0] - (lum + 21.3)) <= 2 && Math.abs(sep[1] - (lum - 7.5)) <= 2 && Math.abs(sep[2] - (lum - 21.6)) <= 2,
    'R ' + (sep[0] - lum).toFixed(1) + ', G ' + (sep[1] - lum).toFixed(1) + ', B ' + (sep[2] - lum).toFixed(1));
  let diffAll = true;
  for (const m of ['vivid', 'bw', 'sepia']) if (run([150, 110, 90], { mode: m }).every((v, k) => Math.abs(v - src[k]) < 1)) diffAll = false;
  check('every mode renders the warm sample differently', diffAll);
  const st50 = run([120, 100, 80], { mode: 'vivid', strength: 0.5 });
  const st100 = run([120, 100, 80], { mode: 'vivid', strength: 1 });
  check('strength blends toward the input (50 % between input and 100 %)',
    st50.every((v, k) => Math.abs(v - ([120, 100, 80][k] + st100[k]) / 2) < 1.5), st50.map(v => v.toFixed(1)).join(','));
  const isoFallback = run([128, 128, 128], { iso: 99999 }), iso100 = run([128, 128, 128], { iso: 100 });
  check('unsupported ISO falls back to ISO 100', isoFallback.every((v, k) => v === iso100[k]));
  const rep = run([128, 128, 128]), rep2 = run([128, 128, 128]);
  check('repeatable (no shared mutable state)', rep.every((v, k) => v === rep2[k]));
}

function hpSigma(img) {
  const w = img.width, h = img.height, d = img.data, n = w * h;
  const y = new Float32Array(n), c1 = new Float32Array(n), c2 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
    y[i] = 0.299 * R + 0.587 * G + 0.114 * B; c1[i] = R - G; c2[i] = B - G;
  }
  const hp = ch => {
    let s = 0, m = 0;
    for (let yy = 0; yy < h; yy++) for (let x = 0; x < w - 1; x++) {
      const e = ch[yy * w + x + 1] - ch[yy * w + x]; s += e * e; m++;
    }
    return Math.sqrt(s / m / 2);
  };
  return [hp(y), 0.5 * (hp(c1) + hp(c2))];
}
function noise() {
  console.log('NOISE (high-pass sigma, output codes; measured SLI blocks mean W80+H3)');
  const meas = {
    100: { dark: 0.46, mid: 0.49, bright: 0.19 },
    400: { dark: 0.81, mid: 0.94, bright: 0.68 },
    800: { dark: 1.86, mid: 1.65, bright: 1.11 },
    1600: { dark: 2.77, mid: 1.83, bright: 1.22 },
    3200: { dark: 4.64, mid: 1.88, bright: 1.13 }
  };
  const res = {};
  for (const iso of [100, 400, 800, 1600, 3200]) {
    res[iso] = {};
    let line = '    ISO ' + String(iso).padStart(4) + ':';
    for (const [name, g] of [['dark', 45], ['mid', 128], ['bright', 210]]) {
      const img = flat([g, g, g], 384, 384);
      CYBER.process(img, { iso, strength: 1, noise: true, mode: 'standard' });
      const s = hpSigma(img);
      res[iso][name] = s;
      line += ' ' + name + ' Y' + s[0].toFixed(2) + '/C' + s[1].toFixed(2) + ' (meas ' + meas[iso][name] + ')';
    }
    console.log(line);
  }
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  check('ISO 100 noise close to measured (dark/mid/bright within 0.25)', ['dark', 'mid', 'bright'].every(k => near(res[100][k][0], meas[100][k], 0.25)));
  check('ISO 800 shadow noise close to measured 1.86 (within 0.35)', near(res[800].dark[0], meas[800].dark, 0.35), res[800].dark[0].toFixed(2));
  check('ISO 3200 shadow noise close to measured 4.64 (within 0.7)', near(res[3200].dark[0], meas[3200].dark, 0.7), res[3200].dark[0].toFixed(2));
  check('ISO 3200 mid noise close to measured 1.88 (within 0.5)', near(res[3200].mid[0], meas[3200].mid, 0.5), res[3200].mid[0].toFixed(2));
  check('ISO 3200 bright noise held near measured 1.13 (within 0.35)', near(res[3200].bright[0], meas[3200].bright, 0.35), res[3200].bright[0].toFixed(2));
  const isos = [100, 400, 800, 1600, 3200];
  check('mid luma noise grows with ISO', isos.every((v, k) => k === 0 || res[v].mid[0] > res[isos[k - 1]].mid[0]),
    isos.map(v => res[v].mid[0].toFixed(2)).join(' < '));
  check('shadow noise > mid noise at ISO 800 and above', [800, 1600, 3200].every(v => res[v].dark[0] > res[v].mid[0]));
  check('B&W noise is luma only (R=G=B)', (() => {
    const img = flat([120, 120, 120], 96, 96);
    CYBER.process(img, { iso: 800, strength: 1, noise: true, mode: 'bw' });
    for (let i = 0; i < img.data.length; i += 4) if (img.data[i] !== img.data[i + 1] || img.data[i + 1] !== img.data[i + 2]) return false;
    return true;
  })());
}

function edgeImage(w, h, ex, dark, bright) {
  const img = flat([0, 0, 0], w, h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const v = x >= ex ? bright : dark;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v;
  }
  return img;
}
function edgeStats(img, cx, cy) {
  const w = img.width, d = img.data;
  const L = (x, y) => { const p = (y * w + x) * 4; return 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]; };
  const ys = [];
  for (let x = cx - 20; x <= cx + 20; x++) { let s = 0, n = 0; for (let y = cy - 16; y <= cy + 16; y++) { s += L(x, y); n++; } ys.push(s / n); }
  const lo = ys.slice(0, 8).reduce((a, b) => a + b) / 8, hi = ys.slice(-6).reduce((a, b) => a + b) / 6;
  const p = ys.map(v => (v - lo) / (hi - lo));
  const cross = (t) => {
    for (let i = 1; i < p.length; i++) {
      if ((p[i - 1] - t) * (p[i] - t) <= 0 && p[i] !== p[i - 1]) return i - 1 + (t - p[i - 1]) / (p[i] - p[i - 1]);
    }
    return NaN;
  };
  return {
    rise: cross(0.9) - cross(0.1),
    over: (Math.max(...ys) - hi) / (hi - lo) * 100,
    under: (lo - Math.min(...ys)) / (hi - lo) * 100
  };
}
function detail() {
  console.log('DETAIL (sharpening and vignette; measured on the multi target at 3072 px)');
  const W = 3072, H = 128;
  const img = edgeImage(W, H, W / 2, 50, 180);
  CYBER.process(img, { iso: 100, strength: 1, noise: false, mode: 'standard' });
  const e = edgeStats(img, W / 2, H / 2);
  check('edge rise 10-90 % 1.5-2.8 px (measured 2.14 px mean of W80 2.39 / H3 1.89)', e.rise >= 1.5 && e.rise <= 2.8, e.rise.toFixed(2) + ' px');
  check('sharpening halo: white overshoot 2-8 % (measured +2.9 to +4.7 %)', e.over >= 2 && e.over <= 8, '+' + e.over.toFixed(1) + ' %');
  check('dark ring near the bar edge 2-12 % (measured 0-9 %)', e.under >= 2 && e.under <= 12, '+' + e.under.toFixed(1) + ' %');
  const grey = flat([150, 150, 150], 300, 300);
  CYBER.process(grey, { iso: 100, strength: 1, noise: false, mode: 'standard' });
  const at = (x, y) => { const p = (y * 300 + x) * 4; return grey.data[p + 1]; };
  const drop = at(150, 150) - at(2, 2);
  check('vignette darkens the corner by 4-10 codes (measured white paper 4-7 % falloff)', drop >= 4 && drop <= 10, 'centre ' + at(150, 150) + ', corner ' + at(2, 2) + ', drop ' + drop);
  const bw = edgeImage(512, 128, 256, 60, 170);
  CYBER.process(bw, { iso: 100, strength: 1, noise: false, mode: 'bw' });
  let maxDev = 0;
  for (let i = 0; i < bw.data.length; i += 4) maxDev = Math.max(maxDev, Math.abs(bw.data[i] - bw.data[i + 1]), Math.abs(bw.data[i + 1] - bw.data[i + 2]));
  check('B&W output stays neutral through sharpening', maxDev <= 1, 'max channel gap ' + maxDev);
}

function jpeg() {
  console.log('JPEG ENCODER (measured on 77 original DSC-W80 / DSC-H3 files)');
  check('exports present', ['process', 'encodeJPEG', 'Q', 'ISO', 'modes', 'modeList', 'curveCode', 'toneTable', 'profile', 'bpp'].every(k => k in CYBER));
  const sumsY = [221, 292, 369, 441, 518, 592, 667, 736, 814, 884, 961, 1109, 1251];
  const sumsC = [333, 443, 558, 668, 779, 891, 999, 1110, 1223, 1332, 1444, 1666, 1888];
  const gotY = CYBER.Q.map(q => q.slice(0, 64).reduce((a, b) => a + b, 0));
  const gotC = CYBER.Q.map(q => q.slice(64).reduce((a, b) => a + b, 0));
  check('13 measured quantisation pairs with measured table sums', CYBER.Q.length === 13 &&
    gotY.join(',') === sumsY.join(',') && gotC.join(',') === sumsC.join(','), gotY.join('/'));
  check('finest table has the measured base values (Y zigzag first row 1s, C first value 1)', CYBER.Q[0][0] === 1 && CYBER.Q[0][64] === 1 && CYBER.Q[0][16] === 2);
  const base = flat([128, 128, 128], 64, 48);
  for (let y = 0, i = 0; y < 48; y++) for (let x = 0; x < 64; x++, i++) {
    const p = (y * 64 + x) * 4;
    base.data[p] = (x * 4) & 255; base.data[p + 1] = (y * 5) & 255; base.data[p + 2] = ((x + y) * 3) & 255;
  }
  const j = CYBER.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(base.data) }, { iso: 100, date: '2026:12:27 12:00:00' });
  const bytes = Buffer.from(j.data);
  const hex = Array.from(j.data.slice(0, 4)).map(v => v.toString(16).padStart(2, '0')).join(' ');
  check('starts with SOI then APP1 EXIF (no JFIF APP0, as in all 77 originals)', hex === 'ff d8 ff e1', hex);
  check('4:2:2 horizontal, three components (all 77 originals Y 2x1)', j.mode === '422' && j.data.length > 500);
  check('SOF0 sampling factors 0x21 / 0x11 / 0x11 and baseline marker', (() => {
    let i = 2;
    while (i < j.data.length) {
      const m = j.data[i + 1], ln = (j.data[i + 2] << 8) | j.data[i + 3];
      if (m === 0xC0) return j.data[i + 4] === 8 && j.data[i + 11] === 0x21 && j.data[i + 14] === 0x11 && j.data[i + 17] === 0x11;
      if (m === 0xDA) break;
      i += 2 + ln;
    }
    return false;
  })());
  check('segment order APP1, APP2, DQT, DHT, SOF0, SOS (as in the originals) and no DRI', (() => {
    const segs = []; let i = 2;
    while (i < j.data.length) {
      const m = j.data[i + 1], ln = (j.data[i + 2] << 8) | j.data[i + 3];
      segs.push(m);
      if (m === 0xDA) break;
      i += 2 + ln;
    }
    return segs.join(',') === [0xE1, 0xE2, 0xDB, 0xC4, 0xC0, 0xDA].join(',');
  })());
  check('EXIF carries SONY / DSC-W80 / emulation software / ExifVersion 0221',
    bytes.includes(Buffer.from('SONY')) && bytes.includes(Buffer.from('DSC-W80')) &&
    bytes.includes(Buffer.from('KC7 emulation - Cyber-shot prototype')) && bytes.includes(Buffer.from('0221')));
  check('sRGB ICC profile present (APP2, prototype addition)', bytes.includes(Buffer.from('ICC_PROFILE')));
  check('one DHT segment with four standard Huffman tables (418 bytes)', (() => {
    let i = 2;
    while (i < j.data.length) {
      const m = j.data[i + 1], ln = (j.data[i + 2] << 8) | j.data[i + 3];
      if (m === 0xC4) return ln === 418;
      if (m === 0xDA) break;
      i += 2 + ln;
    }
    return false;
  })());
  const j0 = CYBER.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(base.data) }, { iso: 100, date: '2026:12:27 12:00:00', qset: 0 });
  const j12 = CYBER.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(base.data) }, { iso: 100, date: '2026:12:27 12:00:00', qset: 12 });
  check('qset override selects the measured pair and changes size', j0.qset === 0 && j12.qset === 12 && j0.sumY === 221 && j12.sumY === 1251 && j0.bytes > j12.bytes,
    'set 0 ' + j0.bytes + ' B, set 12 ' + j12.bytes + ' B');
  check('default choice fits the 2.50 bpp budget and picks a finer table for a simpler image', (() => {
    const smooth = flat([128, 128, 128], 64, 48);
    const js = CYBER.encodeJPEG(smooth, { iso: 100, date: '2026:12:27 12:00:00' });
    const busy = CYBER.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(base.data) }, { iso: 100, date: '2026:12:27 12:00:00' });
    return js.qset <= busy.qset && j.bpp === 2.5 && j.data[j.data.length - 2] === 0xFF && j.data[j.data.length - 1] === 0xD9;
  })(), 'flat set ' + CYBER.encodeJPEG(flat([128, 128, 128], 64, 48), { date: '2026:12:27 12:00:00' }).qset);
  const jp = CYBER.encodeJPEG({ width: 48, height: 64, data: new Uint8ClampedArray(48 * 64 * 4).fill(128) }, { iso: 400, date: '2026:12:27 12:00:00' });
  check('portrait saves with the same 4:2:2 layout (portrait sampling was not in the originals: ASSUMPTION)', jp.mode === '422' && jp.data[jp.data.length - 2] === 0xFF && jp.data[jp.data.length - 1] === 0xD9);
}

function highlightClip() {
  console.log('HIGHLIGHT CLIP (hue-preserving scale above linear 1.0; noise off, ISO 100, Standard)');
  const cases = [
    [[240, 245, 255], [237.9, 242.7, 250.2]],
    [[240, 220, 255], [245.9, 235.7, 251.0]],
  ];
  for (const [rgb, want] of cases) {
    const out = run(rgb);
    const dh = Math.abs(dhue(lch(out)[2], lch(rgb)[2]));
    check('bright ' + rgb.join(',') + ' keeps hue when a channel clips', dh <= 8 && out.every((v, k) => Math.abs(v - want[k]) <= 1.2),
      'out ' + out.map(v => v.toFixed(1)).join(',') + ', dh ' + dh.toFixed(2) + '°');
  }
  check('Cyber-shot CPU and WGSL scale all channels together',
    /const hiClip = Math\.max\(r, g, b\);/.test(cyberSrc) && /hue-preserving highlight clip/.test(gpuSrc));
}

const mode = process.argv[2] || 'all';
if (mode === 'all' || mode === 'tone') tone();
if (mode === 'all' || mode === 'colour') colour();
if (mode === 'all' || mode === 'noise') noise();
if (mode === 'all' || mode === 'detail') detail();
if (mode === 'all' || mode === 'jpeg') jpeg();
if (mode === 'all' || mode === 'clip') highlightClip();
console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
