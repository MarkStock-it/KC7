#!/usr/bin/env node
/* Golden-image checks for the three rendering cores (noise off, ISO base).
 *
 *   node tools/golden_image_check.js            compare against tools/golden_images.json
 *   node tools/golden_image_check.js --update   rebuild the golden file (use only for approved changes)
 *
 * Four fixed synthetic images: grey ramp, colour chart, skin, foliage.
 * F30 core runs with ISO 100, LS2 with ISO 80 Standard, Cyber-shot with ISO 100 Standard.
 * All noise off, look strength 1. Raw RGB output is compared byte for byte.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const GOLDEN = path.join(__dirname, 'golden_images.json');
const TOLERANCE = 0;

const html = fs.readFileSync(path.join(ROOT, 'prototype/f30-camera.html'), 'utf8');
const start = html.indexOf("'use strict';", html.indexOf('<script>'));
const f30line = html.indexOf('window.F30 = {', start);
const f30end = html.indexOf('\n', f30line);
if (start < 0 || f30line < 0) throw new Error('F30 core not found');
const F30 = new Function('window', 'function f30Crop(){return null;}\n' + html.slice(start, f30end) + '\nreturn window.F30;')({});
const LS2 = require(path.join(ROOT, 'prototype/ls2-core.js')).LS2;
const CYBER = require(path.join(ROOT, 'prototype/cybershot-core.js')).CYBER;

const CORES = {
  f30: { core: F30, opts: { iso: 100, strength: 1, noise: false } },
  ls2: { core: LS2, opts: { iso: 80, strength: 1, noise: false, mode: 'standard' } },
  cyber: { core: CYBER, opts: { iso: 100, strength: 1, noise: false, mode: 'standard' } },
};

/* ColorChecker sRGB values in the usual 6 x 4 order */
const CC = [
  [115, 82, 68], [194, 150, 130], [98, 122, 157], [87, 108, 67], [133, 128, 177], [103, 189, 170],
  [214, 126, 44], [80, 91, 166], [193, 90, 99], [94, 60, 108], [157, 188, 64], [224, 163, 46],
  [56, 61, 150], [70, 148, 73], [175, 54, 60], [231, 199, 31], [187, 86, 149], [8, 133, 161],
  [243, 243, 242], [200, 200, 200], [160, 160, 160], [122, 122, 121], [85, 85, 85], [52, 52, 52],
];

function makeImage(w, h, fn) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4, c = fn(x, y);
    d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
  }
  return { width: w, height: h, data: d };
}
const mix = (a, b, t) => [0, 1, 2].map(k => Math.round(a[k] + (b[k] - a[k]) * t));
const DARK_SKIN = [115, 82, 68], LIGHT_SKIN = [194, 150, 130];
const FOLIAGE = [87, 108, 67], GREEN = [70, 148, 73];

function makeImages() {
  return {
    grey_ramp: makeImage(256, 8, (x) => [x, x, x]),
    color_chart: makeImage(144, 96, (x, y) => CC[Math.floor(y / 24) * 6 + Math.floor(x / 24)]),
    skin: makeImage(96, 64, (x) => {
      if (x < 32) return DARK_SKIN;
      if (x < 64) return mix(DARK_SKIN, LIGHT_SKIN, (x - 32) / 31);
      return LIGHT_SKIN;
    }),
    foliage: makeImage(96, 64, (x) => {
      if (x < 32) return FOLIAGE;
      if (x < 64) return mix(FOLIAGE, GREEN, (x - 32) / 31);
      return GREEN;
    }),
  };
}

function runCore(core, opts, img) {
  const im = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
  core.process(im, opts);
  const out = Buffer.alloc(img.width * img.height * 3);
  for (let i = 0, j = 0; i < out.length; i += 3, j += 4) { out[i] = im.data[j]; out[i + 1] = im.data[j + 1]; out[i + 2] = im.data[j + 2]; }
  return out;
}

const images = makeImages();

if (process.argv.includes('--update')) {
  const doc = {
    schema: 'kc7-golden-images/1',
    date: '2026-12-27',
    tolerance: TOLERANCE,
    note: 'Raw RGB, noise off, look strength 1. Rebuild only for approved rendering changes: node tools/golden_image_check.js --update',
    cases: {},
  };
  for (const id of Object.keys(CORES)) {
    const { core, opts } = CORES[id];
    doc.cases[id] = { opts, images: {} };
    for (const name of Object.keys(images)) {
      const rgb = runCore(core, opts, images[name]);
      doc.cases[id].images[name] = {
        width: images[name].width, height: images[name].height,
        data_gzip_base64: zlib.gzipSync(rgb, { level: 9 }).toString('base64'),
      };
    }
  }
  fs.writeFileSync(GOLDEN, JSON.stringify(doc, null, 1) + '\n');
  console.log('Golden images updated: ' + GOLDEN + ' (' + fs.statSync(GOLDEN).size + ' B)');
  process.exit(0);
}

if (!fs.existsSync(GOLDEN)) { console.error('Missing ' + GOLDEN + '; run with --update first.'); process.exit(2); }
const doc = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
let pass = 0, fail = 0;
console.log('GOLDEN IMAGES (noise off, ' + doc.cases.f30.opts.iso + ' / ' + doc.cases.ls2.opts.iso + ' / ' + doc.cases.cyber.opts.iso + ' ISO, tolerance ' + TOLERANCE + ' code)');
for (const id of Object.keys(CORES)) {
  const { core, opts } = CORES[id];
  for (const name of Object.keys(images)) {
    const want = doc.cases[id].images[name];
    if (!want) { fail++; console.log('  FAIL ' + id + ' ' + name + ': missing in golden file'); continue; }
    const got = runCore(core, opts, images[name]);
    const ref = zlib.gunzipSync(Buffer.from(want.data_gzip_base64, 'base64'));
    if (ref.length !== got.length) { fail++; console.log('  FAIL ' + id + ' ' + name + ': size ' + got.length + ' vs ' + ref.length); continue; }
    let diffs = 0, maxDiff = 0, first = -1, sum = 0;
    for (let i = 0; i < got.length; i++) {
      const d = Math.abs(got[i] - ref[i]);
      if (d) { diffs++; sum += d; if (d > maxDiff) maxDiff = d; if (first < 0) first = i; }
    }
    const ok = maxDiff <= TOLERANCE;
    if (ok) pass++; else fail++;
    const px = first >= 0 ? Math.floor(first / 3) : 0;
    console.log('  ' + (ok ? 'OK  ' : 'FAIL') + ' ' + id.padEnd(5) + ' ' + name.padEnd(11) + ' ' + (images[name].width + 'x' + images[name].height).padEnd(8) +
      ' changed values ' + String(diffs).padStart(5) + '  max diff ' + maxDiff +
      (ok ? '' : '  first at (' + (px % images[name].width) + ',' + Math.floor(px / images[name].width) + ') got ' +
        [0, 1, 2].map(k => got[first - (first % 3) + k]).join(',') + ' want ' + [0, 1, 2].map(k => ref[first - (first % 3) + k]).join(',')));
  }
}
console.log('\nGOLDEN RESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
