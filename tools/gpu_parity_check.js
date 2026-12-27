#!/usr/bin/env node
/* Stated CPU/GPU tolerance test, noise off (E58).
 *
 *   node tools/gpu_parity_check.js
 *
 * Runs the three WebGPU engines (F30GPU, LS2GPU, CYBERGPU) in headless
 * Chromium and compares them with their CPU cores on synthetic busy images
 * with noise off:
 *   - process output: mean absolute code difference <= 0.001, max <= 2 codes
 *   - JPEG path: GPU FDCT + core.encodeJPEG(img, { dct }) vs CPU
 *     process + encodeJPEG: same quantisation set
 * Covers landscape and portrait images, every camera mode family, ISO and
 * look-strength values, and the 720x540 preview size (the live preview
 * process size). Requires a local Chromium with WebGPU (see
 * docs/handover-prompt.md). Exit code 0 = pass, 1 = fail.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const PROT = path.join(ROOT, 'prototype');
const TOL = { meanAbs: 0.001, maxCode: 2 };
const FIXED_DATE = '2026:12:27 12:00:00';

function loadPlaywright(){
  const candidates = [
    process.env.KC7_PLAYWRIGHT,
    '/tmp/pw161/node_modules/playwright-core',
    '/Users/markelysalinas/.npm/_npx/e41f203b7505f1fb/node_modules/playwright',
    'playwright-core'
  ].filter(Boolean);
  for (const c of candidates) {
    try { return require(c); } catch (e) {}
  }
  throw new Error('Playwright not found; set KC7_PLAYWRIGHT to a playwright module');
}
function findChrome(chromium){
  const candidates = [
    process.env.CHROME_EXE,
    '/Users/markelysalinas/Library/Caches/ms-playwright/chromium-1260/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    '/Users/markelysalinas/Library/Caches/ms-playwright/chromium-1254/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    '/Users/markelysalinas/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  try { const p = chromium.executablePath(); if (p && fs.existsSync(p)) return p; } catch (e) {}
  return undefined;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json'
};
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const file = path.normalize(path.join(PROT, u.pathname));
  if (!file.startsWith(PROT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const CASES = [
  { cam: 'f30', w: 256, h: 192, proc: { iso: 100, strength: 1 } },
  { cam: 'f30', w: 256, h: 192, proc: { iso: 400, strength: 0.6 } },
  { cam: 'f30', w: 256, h: 192, proc: { iso: 1600, strength: 1 } },
  { cam: 'f30', w: 192, h: 256, proc: { iso: 100, strength: 1 } },
  { cam: 'ls2', w: 256, h: 192, proc: { iso: 80, strength: 1, mode: 'natural' }, enc: { iso: 80, quality: 'fine' } },
  { cam: 'ls2', w: 256, h: 192, proc: { iso: 400, strength: 1, mode: 'vivid' }, enc: { iso: 400, quality: 'fine' } },
  { cam: 'ls2', w: 256, h: 192, proc: { iso: 200, strength: 0.5, mode: 'bw' }, enc: { iso: 200, quality: 'normal' } },
  { cam: 'ls2', w: 192, h: 256, proc: { iso: 100, strength: 1, mode: 'warm' }, enc: { iso: 100, quality: 'fine' } },
  { cam: 'cyber', w: 256, h: 192, proc: { iso: 100, strength: 1, mode: 'standard' } },
  { cam: 'cyber', w: 256, h: 192, proc: { iso: 400, strength: 1, mode: 'vivid' } },
  { cam: 'cyber', w: 256, h: 192, proc: { iso: 800, strength: 0.5, mode: 'bw' } },
  { cam: 'cyber', w: 192, h: 256, proc: { iso: 200, strength: 1, mode: 'sepia' } },
  { cam: 'f30', w: 720, h: 540, proc: { iso: 100, strength: 1 }, tag: 'preview-size' },
  { cam: 'ls2', w: 720, h: 540, proc: { iso: 80, strength: 1, mode: 'standard' }, enc: { iso: 80, quality: 'fine' }, tag: 'preview-size' },
  { cam: 'cyber', w: 720, h: 540, proc: { iso: 100, strength: 1, mode: 'standard' }, tag: 'preview-size' }
];

(async () => {
  const pw = loadPlaywright();
  const chromium = pw.chromium;
  const exe = findChrome(chromium);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({
    executablePath: exe, headless: true,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist']
  });
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e.message)));
  await page.goto(base + '/f30-camera.html?rev=gpu-parity');
  await page.waitForTimeout(400);

  const results = await page.evaluate(async ({ cases, tol, fixedDate }) => {
    function makeBusy(w, h, seed) {
      const d = new Uint8ClampedArray(w * h * 4);
      let s = (seed >>> 0) || 1;
      const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s >>> 24; };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const nx = x / (w - 1), ny = y / (h - 1);
        let r, g, b;
        if (ny < 0.30) {                       // smooth colour ramp
          r = 28 + 205 * nx; g = 35 + 170 * ny / 0.30; b = 70 + 150 * (nx + ny) / 1.3;
        } else if (ny < 0.55) {                // colour patches + edges
          const cx = Math.min(5, Math.floor(nx * 6));
          const pal = [[210, 60, 45], [40, 150, 70], [50, 70, 200], [230, 200, 70], [150, 90, 60], [200, 120, 150]];
          r = pal[cx][0]; g = pal[cx][1]; b = pal[cx][2];
          if (x % 11 < 3) { r *= 0.55; g *= 0.55; b *= 0.55; }
        } else if (ny < 0.75) {                // dark to mid grey ramp with fine detail
          const v = 8 + 180 * nx;
          r = v; g = v; b = v;
          if (((x >> 2) + (y >> 2)) % 2 === 0) { r *= 0.82; g *= 0.82; b *= 0.82; }
        } else {                               // bright colours and noise-like texture
          const tt = ((x * 7 + y * 13) % 97) / 97;
          r = 120 + 130 * tt; g = 60 + 180 * nx; b = 90 + 150 * (1 - ny / 0.75);
        }
        const j = (rnd() % 5) - 2;             // small deterministic texture
        d[i] = Math.max(0, Math.min(255, Math.round(r + j)));
        d[i + 1] = Math.max(0, Math.min(255, Math.round(g - j)));
        d[i + 2] = Math.max(0, Math.min(255, Math.round(b + (rnd() % 3) - 1)));
        d[i + 3] = 255;
      }
      return { width: w, height: h, data: d };
    }
    function cmp(gpuPx, cpuPx, w, h) {
      let sum = 0, n = 0, max = 0, over2 = 0;
      for (let i = 0; i < w * h * 4; i += 4) {
        let m = 0;
        for (let k = 0; k < 3; k++) {
          const dd = Math.abs(gpuPx[i + k] - cpuPx[i + k]);
          sum += dd; n++;
          if (dd > m) m = dd;
        }
        if (m > max) max = m;
        if (m > tol.maxCode) over2++;
      }
      return { meanAbs: +(sum / n).toFixed(6), max: max, overTol: over2 };
    }
    const out = { tolerance: tol, adapter: null, rows: [], ok: true };
    const engines = { f30: 'F30GPU', ls2: 'LS2GPU', cyber: 'CYBERGPU' };
    for (const [id, key] of Object.entries(engines)) {
      const g = window[key];
      if (!g) { out.ok = false; out.rows.push({ cam: id, error: key + ' missing' }); continue; }
      const ok = await g.init();
      if (!ok) { out.ok = false; out.rows.push({ cam: id, error: 'init failed: ' + JSON.stringify(g.describe()) }); continue; }
      if (!out.adapter) out.adapter = g.describe().adapter;
    }
    let idx = 0;
    for (const c of cases) {
      idx++;
      const row = { n: idx, cam: c.cam, size: c.w + 'x' + c.h, tag: c.tag || '', proc: c.proc };
      try {
        const cam = CAMERAS.get(c.cam), core = cam.core, gpu = cam.gpu;
        if (!gpu || !gpu.ok()) { row.error = 'engine not ready'; out.ok = false; out.rows.push(row); continue; }
        const img = makeBusy(c.w, c.h, 1000 + idx * 37);
        const procOpts = Object.assign({ noise: false }, c.proc);
        // GPU process output: capture fills outBuf (8-bit frame) and returns FDCT copies
        const cap = await gpu.capture(img, procOpts);
        if (!cap) { row.error = 'capture returned null: ' + JSON.stringify(gpu.describe()); out.ok = false; out.rows.push(row); continue; }
        const gpuPx = await gpu._readPixels(c.w, c.h);
        const dct = cap.dct;
        if (cap.release) cap.release();
        // CPU process
        const cpuImg = { width: c.w, height: c.h, data: new Uint8ClampedArray(img.data) };
        core.process(cpuImg, Object.assign({}, procOpts));
        const diff = cmp(gpuPx, cpuImg.data, c.w, c.h);
        row.meanAbs = diff.meanAbs; row.max = diff.max; row.overTol = diff.overTol;
        row.processPass = diff.meanAbs <= tol.meanAbs && diff.max <= tol.maxCode;
        // JPEG path: GPU FDCT + core encoder (dimensions only) vs CPU encoder
        if (dct) {
          const encOpts = Object.assign({ date: fixedDate }, c.enc || { iso: c.proc.iso });
          const jg = core.encodeJPEG({ width: c.w, height: c.h }, Object.assign({}, encOpts, { dct: dct }));
          const jc = core.encodeJPEG(cpuImg, Object.assign({}, encOpts));
          row.qset = [jg.qset, jc.qset];
          row.qsetPass = jg.qset === jc.qset;
          row.bytes = [jg.bytes, jc.bytes];
          row.byteDiff = Math.abs(jg.bytes - jc.bytes);
          row.soiEoi = jg.data[0] === 0xFF && jg.data[1] === 0xD8 && jg.data[jg.bytes - 2] === 0xFF && jg.data[jg.bytes - 1] === 0xD9;
        } else { row.qsetPass = false; row.dct = false; }
        row.pass = !!(row.processPass && row.qsetPass && row.soiEoi);
        if (!row.pass) out.ok = false;
        out.rows.push(row);
      } catch (e) {
        row.error = String((e && e.message) || e);
        out.ok = false;
        out.rows.push(row);
      }
    }
    return out;
  }, { cases: CASES, tol: TOL, fixedDate: FIXED_DATE });

  console.log('CPU/GPU TOLERANCE TEST (noise off)');
  console.log('adapter: ' + JSON.stringify(results.adapter));
  console.log('tolerance: mean abs code diff <= ' + TOL.meanAbs + ', max <= ' + TOL.maxCode + ' codes; same quantisation set');
  for (const r of results.rows) {
    if (r.error) { console.log('  FAIL #' + r.n + ' ' + r.cam + ' ' + r.size + ' — ' + r.error); continue; }
    console.log((r.pass ? '  OK   ' : '  FAIL ') + '#' + String(r.n).padStart(2, ' ') + ' ' + r.cam.padEnd(5) + ' ' + r.size.padEnd(7) + (r.tag ? ' [' + r.tag + '] ' : ' ') +
      'meanAbs ' + r.meanAbs + ' max ' + r.max +
      ' | qset ' + r.qset[0] + (r.qsetPass ? '=' : '!=') + r.qset[1] +
      ' bytes ' + r.bytes[0] + '/' + r.bytes[1] + (r.byteDiff ? ' (diff ' + r.byteDiff + ')' : ' (equal)'));
  }
  const passed = results.rows.filter(r => r.pass).length;
  console.log('page errors: ' + JSON.stringify(pageErrors));
  const ok = results.ok && results.rows.length === CASES.length && passed === CASES.length && pageErrors.length === 0;
  console.log('\nGPU PARITY RESULT: ' + passed + ' passed, ' + (results.rows.length - passed) + ' failed' + (pageErrors.length ? ', ' + pageErrors.length + ' page errors' : ''));
  await browser.close();
  server.close();
  process.exit(ok ? 0 : 1);
})().catch(e => {
  console.error('FAIL', e);
  try { server.close(); } catch (e2) {}
  process.exit(1);
});
