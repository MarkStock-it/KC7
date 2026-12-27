#!/usr/bin/env node
/* Run the LS2 pipeline (LS2.process + LS2.encodeJPEG) on raw RGB.
 *   node tools/ls2_render.js <in.rgb> <w> <h> <out.jpg> [json opts]
 * opts: iso, strength, noise, mode, quality, date, qset, bpp
 * Prints one JSON line with encode info and timings.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LS2 = require(path.join(ROOT, 'prototype/ls2-core.js')).LS2;

const inp = process.argv[2], w = parseInt(process.argv[3], 10), h = parseInt(process.argv[4], 10), outp = process.argv[5];
const opts = process.argv[6] ? JSON.parse(process.argv[6]) : {};
const raw = fs.readFileSync(inp);
if (raw.length !== w * h * 3) throw new Error('raw size mismatch');
const data = new Uint8ClampedArray(w * h * 4);
for (let i = 0, p = 0, q = 0; i < w * h; i++, p += 3, q += 4) {
  data[q] = raw[p]; data[q + 1] = raw[p + 1]; data[q + 2] = raw[p + 2]; data[q + 3] = 255;
}
const img = { width: w, height: h, data: data };
const t0 = Date.now();
LS2.process(img, opts);
const t1 = Date.now();
const jpg = LS2.encodeJPEG(img, opts);
const t2 = Date.now();
fs.writeFileSync(outp, Buffer.from(jpg.data));
console.log(JSON.stringify({ qset: jpg.qset + 1, sets: jpg.sets, sumY: jpg.sumY, sumC: jpg.sumC,
  mode: jpg.mode, quality: jpg.quality, dri: jpg.dri, bytes: jpg.bytes,
  bpp: +(jpg.bytes * 8 / (w * h)).toFixed(2), msProcess: t1 - t0, msEncode: t2 - t1,
  modeUsed: opts.mode || 'standard', isoUsed: opts.iso || 80 }));
