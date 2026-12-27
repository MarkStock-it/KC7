#!/usr/bin/env node
/* Check the LS2 JPEG encoder in prototype/ls2-core.js.
 *
 *   node tools/ls2_jpeg_check.js sums
 *       print the library table sums (sanity of the embedded tables)
 *   node tools/ls2_jpeg_check.js raw <in.rgb> <w> <h> <out.jpg> [qset|-] [stride|-] [bpp|-] [iso|-] [quality|-] [date|-]
 *       read raw 8-bit RGB, encode with LS2.encodeJPEG, write the JPEG,
 *       print one JSON line (chosen set, bytes, mode, time)
 *
 * Structure / decode checks that need Pillow: tools/ls2_jpeg_verify.py
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LS2 = require(path.join(ROOT, 'prototype/ls2-core.js')).LS2;
const EXP_Y = [261, 261, 304, 316, 332, 375, 375, 400, 451, 501, 518, 532, 567, 577, 577, 596, 620, 632, 716, 1896];
const EXP_C = [392, 392, 448, 499, 550, 606, 606, 615, 722, 775, 830, 830, 891, 891, 891, 944, 947, 998, 1114, 2994];

const mode = process.argv[2] || 'sums';
if (mode === 'sums') {
  let bad = 0;
  LS2.Q.forEach((q, i) => {
    if (q.length !== 128) { console.log('set', i, 'length', q.length, 'BAD'); bad++; return; }
    let y = 0, c = 0;
    for (let k = 0; k < 64; k++) { y += q[k]; c += q[64 + k]; }
    const ok = y === EXP_Y[i] && c === EXP_C[i];
    if (!ok) bad++;
    console.log('set ' + String(i + 1).padStart(2) + '  Y sum ' + y + ' (expect ' + EXP_Y[i] + ')  C sum ' + c + ' (expect ' + EXP_C[i] + ')  ' + (ok ? 'OK' : 'MISMATCH'));
  });
  console.log(bad ? 'FAIL: ' + bad + ' sets differ' : 'OK: all ' + LS2.Q.length + ' sets match the measured sums');
  process.exit(bad ? 1 : 0);
}

if (mode === 'raw') {
  const arg = (i) => (process.argv[i] === undefined || process.argv[i] === '-') ? undefined : process.argv[i];
  const inp = process.argv[3], w = parseInt(process.argv[4], 10), h = parseInt(process.argv[5], 10), outp = process.argv[6];
  const qset = arg(7) === undefined ? undefined : parseInt(arg(7), 10);
  const stride = arg(8) === undefined ? undefined : parseInt(arg(8), 10);
  const bpp = arg(9) === undefined ? undefined : parseFloat(arg(9));
  const iso = arg(10) === undefined ? undefined : parseInt(arg(10), 10);
  const quality = arg(11);
  const date = arg(12);
  const raw = fs.readFileSync(inp);
  if (raw.length !== w * h * 3) throw new Error('raw size ' + raw.length + ' != ' + w + 'x' + h + 'x3');
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, p = 0, q = 0; i < w * h; i++, p += 3, q += 4) {
    data[q] = raw[p]; data[q + 1] = raw[p + 1]; data[q + 2] = raw[p + 2]; data[q + 3] = 255;
  }
  const img = { width: w, height: h, data: data };
  const opt = {};
  if (qset !== undefined) opt.qset = qset;
  if (stride !== undefined) opt.stride = stride;
  if (bpp !== undefined) opt.bpp = bpp;
  if (iso !== undefined) opt.iso = iso;
  if (quality !== undefined) opt.quality = quality;
  if (date !== undefined) opt.date = date;
  const t0 = Date.now();
  const jpg = LS2.encodeJPEG(img, opt);
  const ms = Date.now() - t0;
  fs.writeFileSync(outp, Buffer.from(jpg.data));
  console.log(JSON.stringify({ w: w, h: h, qset: jpg.qset + 1, sets: jpg.sets, sumY: jpg.sumY, sumC: jpg.sumC,
    mode: jpg.mode, quality: jpg.quality, dri: jpg.dri, stride: jpg.stride, bytes: jpg.bytes,
    bpp: +(jpg.bytes * 8 / (w * h)).toFixed(2), ms: ms }));
  process.exit(0);
}

console.error('unknown mode: ' + mode);
process.exit(2);
