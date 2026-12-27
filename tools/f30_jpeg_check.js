#!/usr/bin/env node
/* Check the F30 JPEG encoder in prototype/f30-camera.html.
 *
 *   node tools/f30_jpeg_check.js sums
 *       print the library table sums (sanity of the embedded tables)
 *   node tools/f30_jpeg_check.js raw <in.rgb> <w> <h> <out.jpg> [qset|-] [stride|-] [bpp|-] [iso|-]
 *       read raw 8-bit RGB, encode with the page's own F30.encodeJPEG,
 *       write the JPEG, print one JSON line (chosen set, bytes, time)
 *
 * Decoding / structure checks that need Pillow: tools/f30_jpeg_verify.py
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

const mode = process.argv[2] || 'sums';

if (mode === 'sums') {
  const expY = [68, 72, 80, 83, 85, 89, 100, 115, 123, 127, 128, 134, 138, 141, 144, 172, 189, 267, 300, 446];
  const expC = [67, 67, 118, 118, 118, 118, 118, 170, 171, 172, 172, 172, 172, 223, 223, 277, 279, 389, 444, 668];
  let bad = 0;
  F30.Q.forEach((q, i) => {
    if (q.length !== 128) { console.log('set', i, 'length', q.length, 'BAD'); bad++; return; }
    let y = 0, c = 0;
    for (let k = 0; k < 64; k++) { y += q[k]; c += q[64 + k]; }
    const ok = y === expY[i] && c === expC[i];
    if (!ok) bad++;
    console.log('set ' + String(i + 1).padStart(2) + '  Y sum ' + y + ' (expect ' + expY[i] + ')  C sum ' + c + ' (expect ' + expC[i] + ')  ' + (ok ? 'OK' : 'MISMATCH'));
  });
  console.log(bad ? 'FAIL: ' + bad + ' sets differ' : 'OK: all ' + F30.Q.length + ' sets match the measured sums');
  process.exit(bad ? 1 : 0);
}

if (mode === 'raw') {
  const inp = process.argv[3], w = parseInt(process.argv[4], 10), h = parseInt(process.argv[5], 10), outp = process.argv[6];
  const qset = process.argv[7] === undefined || process.argv[7] === '-' ? undefined : parseInt(process.argv[7], 10);
  const stride = process.argv[8] === undefined || process.argv[8] === '-' ? undefined : parseInt(process.argv[8], 10);
  const bpp = process.argv[9] === undefined || process.argv[9] === '-' ? undefined : parseFloat(process.argv[9]);
  const iso = process.argv[10] === undefined || process.argv[10] === '-' ? undefined : parseInt(process.argv[10], 10);
  const raw = fs.readFileSync(inp);
  if (raw.length !== w * h * 3) throw new Error('raw size ' + raw.length + ' != ' + w * 'x' + h + 'x3');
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
  const t0 = Date.now();
  const jpg = F30.encodeJPEG(img, opt);
  const ms = Date.now() - t0;
  fs.writeFileSync(outp, Buffer.from(jpg.data));
  console.log(JSON.stringify({ w: w, h: h, qset: jpg.qset + 1, sumY: jpg.sumY, sumC: jpg.sumC, mode: jpg.mode,
    dri: jpg.dri, stride: jpg.stride, bytes: jpg.bytes, bpp: +(jpg.bytes * 8 / (w * h)).toFixed(2), ms: ms }));
  process.exit(0);
}

console.error('unknown mode: ' + mode);
process.exit(2);
