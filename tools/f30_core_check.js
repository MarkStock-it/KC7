#!/usr/bin/env node
/* Check the rendering core of prototype/f30-camera.html against measured
 * F30 targets. Runs in Node on the same core code the page uses.
 *
 *   node tools/f30_core_check.js            all checks
 *   node tools/f30_core_check.js colour     colour only
 *   node tools/f30_core_check.js noise      noise only
 *   node tools/f30_core_check.js shadow     shadow tint only
 *   node tools/f30_core_check.js ramp       grey ramp only
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'prototype/f30-camera.html'), 'utf8');
const start = html.indexOf("'use strict';", html.indexOf('<script>'));
const f30line = html.indexOf('window.F30 = {', start);
const end = html.indexOf('\n', f30line);
if (start < 0 || f30line < 0) throw new Error('core not found in prototype');
const core = 'function f30Crop(){return null;}\n' + html.slice(start, end) + '\nreturn window.F30;';
const win = {};
const F30 = new Function('window', core)(win);

/* ---------- colour helpers (same maths as tools/chart_measure.py) ---------- */
function srgbToLab(rgb) {
  const a = rgb.map(v => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  const X = (0.4124564 * a[0] + 0.3575761 * a[1] + 0.1804375 * a[2]) / 0.95047;
  const Y = 0.2126729 * a[0] + 0.7151522 * a[1] + 0.0721750 * a[2];
  const Z = (0.0193339 * a[0] + 0.1191920 * a[1] + 0.9503041 * a[2]) / 1.08883;
  const f = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function lch(lab) {
  const C = Math.hypot(lab[1], lab[2]);
  let h = Math.atan2(lab[2], lab[1]) * 180 / Math.PI;
  if (h < 0) h += 360;
  return { L: lab[0], C, h };
}
function dhue(a, b) { let d = a - b; while (d > 180) d -= 360; while (d < -180) d += 360; return d; }

const CC_REF = {
  'dark skin': [115, 82, 68], 'light skin': [194, 150, 130],
  'blue sky': [98, 122, 157], 'foliage': [87, 108, 67],
  'blue flower': [133, 128, 177], 'bluish green': [103, 189, 170],
  'orange': [214, 126, 44], 'purplish blue': [80, 91, 166],
  'moderate red': [193, 90, 99], 'purple': [94, 60, 108],
  'yellow green': [157, 188, 64], 'orange yellow': [224, 163, 46],
  'blue': [56, 61, 150], 'green': [70, 148, 73], 'red': [175, 54, 60],
  'yellow': [231, 199, 31], 'magenta': [187, 86, 149], 'cyan': [8, 133, 161],
  'white': [243, 243, 242], 'neutral 8': [200, 200, 200],
  'neutral 6.5': [160, 160, 160], 'neutral 5': [122, 122, 121],
  'neutral 3.5': [85, 85, 85], 'black': [52, 52, 52],
};
const ORDER = Object.keys(CC_REF);

function parseChart(file) {
  const out = {};
  const txt = fs.readFileSync(path.join(ROOT, 'experiments', file), 'utf8');
  for (const line of txt.split('\n')) {
    const m = line.match(/^  ([a-z][a-z0-9 .]*?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+([\d.]+)\s*$/);
    if (!m) continue;
    const name = m[1].trim();
    if (!(name in CC_REF)) continue;
    out[name] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}

function flat(rgb, w, h) {
  w = w || 16; h = h || 16;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data: d };
}
function run(rgb, opts, w, h) {
  const img = flat(rgb, w, h);
  F30.process(img, Object.assign({ iso: 100, strength: 1, noise: false }, opts || {}));
  const d = img.data, n = img.width * img.height;
  let R = 0, G = 0, B = 0;
  for (let i = 0; i < n; i++) { R += d[i * 4]; G += d[i * 4 + 1]; B += d[i * 4 + 2]; }
  return [R / n, G / n, B / n];
}
const f1 = v => v.toFixed(1), sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);

function colour() {
  const multi = parseChart('chart_measure_multi.txt');
  const sli = parseChart('chart_measure_sli.txt');
  console.log('COLOUR: prototype output vs input (published ColorChecker sRGB) and vs F30 charts');
  console.log('  measured target = F30 patch (multi | sli) minus published reference, Lab LCh');
  console.log('  patch         ref C/h      target dC      target dh      target L*     proto dC  dh    L* out RGB      dCmiss  dhmiss');
  const sum = { dC: 0, dh: 0, absC: 0, absH: 0 };
  for (const name of ORDER) {
    const ref = srgbToLab(CC_REF[name]), rc = lch(ref);
    const tM = lch(srgbToLab(multi[name])), tS = lch(srgbToLab(sli[name]));
    const tC = [tM.C - rc.C, tS.C - rc.C], tH = [dhue(tM.h, rc.h), dhue(tS.h, rc.h)];
    const tc = (tC[0] + tC[1]) / 2, th = (tH[0] + tH[1]) / 2;
    const out = run(CC_REF[name], { noise: false, iso: 100 });
    const oc = lch(srgbToLab(out));
    const dC = oc.C - rc.C, dh = dhue(oc.h, rc.h);
    const eC = dC - tc, eH = dh - th;
    if ((name !== 'white' && !name.startsWith('neutral') && name !== 'black')) {
      sum.absC += Math.abs(eC); sum.absH += Math.abs(eH);
      if (eC > 0) sum.dC += eC; else sum.dC += 0;
    }
    console.log('  ' + name.padEnd(14) + (' ' + f1(rc.C) + '/' + f1(rc.h)).padEnd(13) +
      (' ' + sgn(tC[0]) + '/' + sgn(tC[1])).padEnd(15) +
      (' ' + sgn(tH[0]) + '/' + sgn(tH[1])).padEnd(15) +
      (' ' + f1(tM.L) + '/' + f1(tS.L)).padEnd(14) +
      (' ' + sgn(dC) + ' ' + sgn(dh)).padEnd(17) +
      (' ' + f1(oc.L)).padEnd(7) +
      (' ' + out.map(v => Math.round(v)).join(',')).padEnd(15) +
      (' ' + sgn(eC)).padEnd(9) + ' ' + sgn(eH));
  }
  console.log('  mean abs miss (14 colour patches): dC ' + (sum.absC / 14).toFixed(2) + '  dh ' + (sum.absH / 14).toFixed(2));
}

function ramp() {
  console.log('GREY RAMP (flat field, ISO 100, noise off)');
  const xs = [0, 20, 40, 60, 80, 100, 128, 150, 180, 200, 220, 240, 250, 255];
  console.log('  ' + xs.map(v => ('in ' + v).padStart(8)).join(''));
  console.log('  ' + xs.map(v => ('-> ' + run([v, v, v]).map(x => Math.round(x)).join(',')).padStart(8)).join(''));
  // measured Kodak targets with anchor 255
  let maxe = 0;
  for (let i = 0; i < 20; i++) {
    const r = F30.curveCode ? null : null;
    void r;
  }
  console.log('  (Kodak table check is done in experiments/prototype_validation.txt, section 1)');
}

function shadow() {
  console.log('SHADOW TINT (flat fields, ISO 100, noise off)');
  console.log('  input RGB        -> output RGB       R/G   B/G   target B/G (F30)');
  const cases = [
    [[20, 20, 20], '1.14-1.21'], [[28, 28, 28], '1.14-1.21'], [[40, 40, 40], '1.10-1.14'],
    [[60, 60, 60], '1.05'], [[80, 80, 80], '1.00-1.02'], [[120, 120, 120], '1.00-1.02'],
    [[23, 21, 20], '1.14-1.21'], [[39, 38, 37], '1.10-1.14'], [[67, 66, 66], '~1.05'],
    [[20, 21, 25], '1.14-1.21'], [[79, 57, 48], 'coloured (keep hue)'],
  ];
  for (const [inp, tg] of cases) {
    const o = run(inp, { noise: false, iso: 100 });
    const R = o[0], G = o[1], B = o[2];
    console.log('  ' + inp.join(',').padEnd(15) + ' -> ' + o.map(v => v.toFixed(1)).join(',').padEnd(23) +
      ' ' + (R / G).toFixed(3) + '  ' + (B / G).toFixed(3) + '   ' + tg);
  }
}

/* measured mini-chart neutral patch noise, F30 SLI series (sigma in code) */
const NOISE_TARGET = {
  codes: [37, 80, 131, 182, 220, 249],
  y: {
    100: [0.98, 1.02, 1.40, 1.14, 1.40, 1.22],
    200: [1.02, 1.23, 1.47, 1.15, 1.29, 1.18],
    400: [1.37, 1.61, 1.42, 1.24, 1.12, 1.48],
    800: [2.05, 1.91, 1.77, 1.45, 0.97, 1.34],
    1600: [2.73, 2.65, 2.70, 1.73, 1.25, 1.51],
    3200: [4.54, 4.43, 2.50, 2.14, 1.39, 1.15],
  },
  c: {
    100: [0.77, 0.70, 1.09, 1.06, 1.09, 1.26],
    200: [0.28, 1.03, 1.21, 1.27, 1.29, 1.23],
    400: [1.39, 1.61, 1.98, 1.54, 1.37, 1.20],
    800: [1.64, 1.79, 2.24, 1.80, 1.61, 1.43],
    1600: [1.44, 1.48, 1.34, 1.08, 2.31, 2.36],
    3200: [2.63, 3.15, 1.39, 1.61, 1.85, 2.09],
  },
};

// find the input grey code that gives a wanted output code (noise off)
function inputForCode(want) {
  let best = 0, bd = 1e9;
  for (let g = 0; g < 256; g++) {
    const o = run([g, g, g], { noise: false, iso: 100 }, 4, 4);
    const d = Math.abs(o[1] - want);
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}
function noise() {
  console.log('NOISE (96x96 flat fields, noise on, sigma in code, mean of 2 runs)');
  console.log('  output code target -> actual mean; proto sigmaY/sigmaC vs F30 target sigmaY/sigmaC');
  const inputs = NOISE_TARGET.codes.map(inputForCode);
  console.log('  inputs used: ' + inputs.map((v, i) => NOISE_TARGET.codes[i] + '<-' + v).join('  '));
  for (const iso of [100, 200, 400, 800, 1600, 3200]) {
    let eY = 0, eC = 0;
    console.log('  ISO ' + iso);
    for (let i = 0; i < NOISE_TARGET.codes.length; i++) {
      const g = inputs[i];
      let mY = 0, sY = 0, sC = 0;
      const reps = 2;
      for (let r = 0; r < reps; r++) {
        const img = flat([g, g, g], 96, 96);
        F30.process(img, { iso, strength: 1, noise: true });
        const d = img.data, n = 96 * 96;
        let code = 0, y1 = 0, y2 = 0, c1 = 0, c2 = 0, rg = 0, rg2 = 0;
        for (let j = 0; j < n; j++) {
          const R = d[j * 4], G = d[j * 4 + 1], B = d[j * 4 + 2];
          const y = 0.299 * R + 0.587 * G + 0.114 * B;
          code += y; y1 += y; y2 += y * y;
          const cg = R - G; c1 += cg; c2 += cg * cg;
          const bg = B - G; rg += bg; rg2 += bg * bg;
        }
        mY += code / n;
        sY += Math.sqrt(Math.max(0, y2 / n - (y1 / n) * (y1 / n)));
        sC += 0.5 * (Math.sqrt(Math.max(0, c2 / n - (c1 / n) * (c1 / n))) +
                     Math.sqrt(Math.max(0, rg2 / n - (rg / n) * (rg / n))));
      }
      mY /= reps; sY /= reps; sC /= reps;
      const ty = NOISE_TARGET.y[iso][i], tc = NOISE_TARGET.c[iso][i];
      eY += Math.abs(sY - ty); eC += Math.abs(sC - tc);
      console.log('    code ' + String(NOISE_TARGET.codes[i]).padStart(3) + ' -> ' + mY.toFixed(1).padStart(5) +
        '  Y ' + sY.toFixed(2) + '/' + ty.toFixed(2) + ' (' + sgn(sY - ty) + ')' +
        '  C ' + sC.toFixed(2) + '/' + tc.toFixed(2) + ' (' + sgn(sC - tc) + ')');
    }
    console.log('    mean abs miss: Y ' + (eY / 6).toFixed(2) + '  C ' + (eC / 6).toFixed(2));
  }
}

/* ---------- pass/fail checks (Phase 2) ---------- */
const test = { pass: 0, fail: 0 };
function check(name, cond, detail) {
  if (cond) { test.pass++; console.log('  OK   ' + name + (detail ? ' — ' + detail : '')); }
  else { test.fail++; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

function toneGate() {
  console.log('TONE CURVE GATE (saturated colours use the full tone curve; noise off, ISO 100)');
  const lstar = rgb => srgbToLab(rgb)[0];
  const cases = [
    ['dark skin', [115, 82, 68], 30.9, 32.0],
    ['red', [175, 54, 60], 35.6, 36.5],
    ['foliage', [87, 108, 67], 37.6, 38.5],
    ['blue sky', [98, 122, 157], 47.0, 48.0],
    ['light skin', [194, 150, 130], 65.8, 66.5],
  ];
  for (const [name, rgb, want, lim] of cases) {
    const out = run(rgb, { noise: false, iso: 100 });
    const L = lstar(out);
    check(name + ' uses the tone curve: L* ' + lstar(rgb).toFixed(1) + ' -> ' + L.toFixed(1), Math.abs(L - want) <= 0.6 && L <= lim,
      'out ' + out.map(v => Math.round(v)).join(','));
  }
  check('neutral grey is unchanged by the gate removal', Math.abs(run([122, 122, 121])[1] - 113) < 0.6);
  check('F30 core and WGSL have no saturation gate',
    !/sat\s*>\s*0\.2/.test(html) && /r \*= kT; g \*= kT; b \*= kT;/.test(html) && /r = r \* kT; g = g \* kT; b = b \* kT;/.test(html));
  check('Info sheet describes the tone curve for all colours',
    html.includes('The table applies in full to all colours, saturated ones included') && !html.includes('Saturated colours keep their input lightness'));
}

function toneGain() {
  console.log('TONE GAIN (measured Kodak table x GAIN 255 / 221.6; noise off, ISO 100)');
  const g123 = run([123, 123, 123])[1], g208 = run([208, 208, 208])[1];
  check('measured white step maps to 255 (GAIN 255 / 221.6)',
    /const GAIN = 255 \/ 221\.6;/.test(html) && Math.abs(run([255, 255, 255])[1] - 255) < 0.01);
  check('grey step r=0.19953 (input 123): measured 100.0 -> 115.0', Math.abs(g123 - 115.0) <= 0.6, g123.toFixed(1));
  check('grey step r=0.63096 (input 208): measured 185.4 -> 213.0', Math.abs(g208 - 213.0) <= 0.6, g208.toFixed(1));
  check('Info sheet says white step -> 255, not table used directly',
    html.includes('with the white step mapped to 255 (gain 255 / 221.6)') && !html.includes('uses that table directly as its tone curve'));
}

function highlightClip() {
  console.log('HIGHLIGHT CLIP (hue-preserving scale above linear 1.0; noise off, ISO 100)');
  const cases = [
    [[230, 245, 254], [231, 246, 255]],
    [[230, 247, 254], [231, 248, 255]],
  ];
  for (const [rgb, want] of cases) {
    const out = run(rgb, { noise: false, iso: 100 });
    const dh = dhue(lch(srgbToLab(out)).h, lch(srgbToLab(rgb)).h);
    check('bright ' + rgb.join(',') + ' keeps hue when B clips', Math.abs(dh) <= 0.5 && out.every((v, k) => Math.abs(v - want[k]) <= 1.0),
      'out ' + out.map(v => Math.round(v)).join(',') + ', dh ' + dh.toFixed(2) + '°');
  }
  check('F30 CPU and WGSL scale all channels together',
    /hue-preserving highlight clip/.test(html) && /if \(hiClip > 1\)/.test(html) && /if \(hiClip > 1\.0\)/.test(html));
}

const what = process.argv[2] || 'all';
if (what === 'all' || what === 'ramp') ramp();
if (what === 'all' || what === 'colour') colour();
if (what === 'all' || what === 'shadow') shadow();
if (what === 'all' || what === 'noise') noise();
if (what === 'all' || what === 'gate') toneGate();
if (what === 'all' || what === 'gain') toneGain();
if (what === 'all' || what === 'clip') highlightClip();
if (test.pass + test.fail > 0) {
  console.log('\nF30 CORE RESULT: ' + test.pass + ' passed, ' + test.fail + ' failed');
  process.exit(test.fail ? 1 : 0);
}
