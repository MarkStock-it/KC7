#!/usr/bin/env node
/* Run the prototype's own rendering core on a raw RGB image and write a
 * JPEG with its F30 encoder, or print the grey input map for target codes.
 *
 *   node tools/f30_render.js in.rgb W H out.jpg [optsJSON] [rawOut.rgb]
 *       optsJSON: { "iso": 100, "strength": 1, "noise": true, "bpp": 4.2, "qset": 0 }
 *       rawOut: optional path for the processed RGB before JPEG encoding
 *   node tools/f30_render.js map
 *       prints JSON: input grey code -> output grey code (ISO 100, noise off)
 *   node tools/f30_render.js blurprobe W H ISO
 *       prints the blur sigma the core uses for an image size
 *
 * The core is extracted from prototype/f30-camera.html between 'use strict'
 * and the window.F30 export line, exactly like tools/f30_core_check.js.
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
const F30 = new Function('window', core)({});

const cmd = process.argv[2];
if (cmd === 'map') {
  const map = {};
  for (let g = 0; g < 256; g++) {
    const d = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) { d[i * 4] = g; d[i * 4 + 1] = g; d[i * 4 + 2] = g; d[i * 4 + 3] = 255; }
    const img = { width: 4, height: 4, data: d };
    F30.process(img, { iso: 100, strength: 1, noise: false });
    map[g] = +(0.2126 * img.data[0] + 0.7152 * img.data[1] + 0.0722 * img.data[2]).toFixed(1);
  }
  console.log(JSON.stringify(map));
} else if (cmd === 'blurprobe') {
  const w = +process.argv[3], h = +process.argv[4], iso = +process.argv[5];
  const model = F30.ISO[iso] || F30.ISO[100];
  console.log(JSON.stringify({ w, h, iso, base: model.blur, sigma: model.blur * Math.max(w, h) / 2048 }));
} else {
  const inp = process.argv[2], w = +process.argv[3], h = +process.argv[4], outp = process.argv[5];
  const opts = process.argv[6] ? JSON.parse(process.argv[6]) : {};
  const rawOut = process.argv[7];
  if (!inp || !w || !h || !outp) throw new Error('usage: f30_render.js in.rgb W H out.jpg [optsJSON] [rawOut.rgb]');
  const raw = fs.readFileSync(inp);
  if (raw.length !== w * h * 3) throw new Error('input size ' + raw.length + ' != ' + (w * h * 3));
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, p = 0, q = 0; i < w * h; i++, p += 3, q += 4) { d[q] = raw[p]; d[q + 1] = raw[p + 1]; d[q + 2] = raw[p + 2]; d[q + 3] = 255; }
  const img = { width: w, height: h, data: d };
  const t0 = Date.now();
  F30.process(img, { iso: opts.iso || 100, strength: opts.strength === undefined ? 1 : opts.strength, noise: opts.noise !== false });
  const msProcess = Date.now() - t0;
  if (rawOut) {
    const o = Buffer.alloc(w * h * 3);
    for (let i = 0, p = 0, q = 0; i < w * h; i++, p += 3, q += 4) { o[p] = img.data[q]; o[p + 1] = img.data[q + 1]; o[p + 2] = img.data[q + 2]; }
    fs.writeFileSync(rawOut, o);
  }
  const jopts = {};
  if (opts.bpp !== undefined) jopts.bpp = opts.bpp;
  if (opts.qset !== undefined) jopts.qset = opts.qset;
  jopts.iso = opts.iso || 100;
  const t1 = Date.now();
  const jpg = F30.encodeJPEG(img, jopts);
  const msEncode = Date.now() - t1;
  fs.writeFileSync(outp, Buffer.from(jpg.data));
  console.log(JSON.stringify({
    w, h, qset: jpg.qset + 1, sets: jpg.sets, sumY: jpg.sumY, sumC: jpg.sumC, mode: jpg.mode,
    dri: jpg.dri, bytes: jpg.bytes, bpp: +(jpg.bytes * 8 / (w * h)).toFixed(2), msProcess, msEncode
  }));
}
