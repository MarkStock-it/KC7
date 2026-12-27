#!/usr/bin/env node
/* WebGPU live preview, JPEG artifact shader, capture worker and fallbacks (E58).
 *
 *   node tools/preview_worker_check.js
 *
 * Headless Chromium checks with a fake camera stream:
 *   1. GPU preview runs for F30, LS2 and Cyber-shot (renderer webgpu, preview
 *      webgpu+jpegfx, no getImageData during GPU preview frames), capture
 *      encodes in the worker (encodePath worker), and the optional JPEG
 *      artifact shader changes the preview with 8-px block structure.
 *   2. Worker disabled: capture falls back to main-thread encoding
 *      (encodePath main) and the saved JPEG is still valid.
 *   3. Worker script blocked: worker error sets failed and capture falls back
 *      to main-thread encoding.
 *   4. No WebGPU: live preview falls back to the CPU core + camera JPEG path
 *      (renderer cpu, preview cpu+jpeg) and capture still works.
 * Exit code 0 = pass, 1 = fail.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const PROT = path.join(ROOT, 'prototype');

function loadPlaywright(){
  const candidates = [
    process.env.KC7_PLAYWRIGHT,
    '/tmp/pw161/node_modules/playwright-core',
    '/Users/markelysalinas/.npm/_npx/e41f203b7505f1fb/node_modules/playwright',
    'playwright-core'
  ].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch (e) {} }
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

/* Minimal PNG decoder for canvas toDataURL (8-bit RGB/RGBA, non-interlaced). */
function decodePng(buf){
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error('unsupported PNG: ' + bitDepth + ' bit, type ' + colorType + ', interlace ' + interlace);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = new Uint8Array(w * h * 3);
  let prev = new Uint8Array(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    const line = new Uint8Array(raw.subarray(p, p + stride)); p += stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = (v + ((pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c))) & 255;
      }
      line[x] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 3] = line[x * bpp];
      out[(y * w + x) * 3 + 1] = line[x * bpp + 1];
      out[(y * w + x) * 3 + 2] = line[x * bpp + 2];
    }
    prev = line;
  }
  return { width: w, height: h, data: out };
}
function imgMeanDiff(a, b){
  let s = 0, n = 0;
  for (let i = 0; i < a.data.length; i++) { s += Math.abs(a.data[i] - b.data[i]); n++; }
  return s / n;
}
/* Mean luma step across 8-px block boundaries divided by the step inside
   blocks (horizontal and vertical), on the interior of the frame. */
function blockRatios(img){
  const w = img.width, h = img.height, d = img.data;
  const L = (x, y) => { const i = (y * w + x) * 3; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  let hb = 0, hbn = 0, hi = 0, hin = 0, vb = 0, vbn = 0, vi = 0, vin = 0;
  for (let y = 0; y < h; y++) for (let x = 24; x < w - 25; x++) {
    const s = Math.abs(L(x + 1, y) - L(x, y));
    if ((x + 1) % 8 === 0) { hb += s; hbn++; } else { hi += s; hin++; }
  }
  for (let x = 0; x < w; x++) for (let y = 24; y < h - 25; y++) {
    const s = Math.abs(L(x, y + 1) - L(x, y));
    if ((y + 1) % 8 === 0) { vb += s; vbn++; } else { vi += s; vin++; }
  }
  return { h: (hb / hbn) / (hi / hin), v: (vb / vbn) / (vi / vin) };
}

/* Fake 30 fps camera stream: static test pattern with a 1-px repaint to keep
   frames flowing; counts getImageData calls; optional no-GPU / no-Worker. */
function fakeInit(o){
  o = o || {};
  if (o.noGpu) {
    try { Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: function(){ return undefined; } }); } catch (e) {}
    try { Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined }); } catch (e) {}
  }
  if (o.noWorker) { try { window.Worker = undefined; } catch (e) {} }
  window.__gid = 0;
  const OG = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function () {
    if (this.canvas && (this.canvas.id === 'view' || this.canvas.id === 'gpuView')) window.__gid++;
    return OG.apply(this, arguments);
  };
  const c = document.createElement('canvas'); c.width = 1280; c.height = 960;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1280, 960);
  g.addColorStop(0, '#203050'); g.addColorStop(0.5, '#c8a078'); g.addColorStop(1, '#f0e6d0');
  x.fillStyle = g; x.fillRect(0, 0, 1280, 960);
  x.fillStyle = '#e2543a'; x.fillRect(120, 120, 260, 200);
  x.fillStyle = '#2d4fa8'; x.fillRect(700, 500, 320, 240);
  x.fillStyle = '#111111'; for (let i = 0; i < 24; i++) x.fillRect(500 + i * 22, 180, 9, 260);
  setInterval(() => { x.fillStyle = 'rgba(0,0,0,0)'; x.fillRect(0, 0, 1, 1); }, 40);
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => c.captureStream(30);
}

let pass = 0, fail = 0;
function check(name, cond, detail){
  if (cond) { pass++; console.log('  OK   ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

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

  async function openPage(initOpts, blockWorker){
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 844, height: 390 } });
    if (blockWorker) await ctx.route('**/encode-worker.js', r => r.abort());
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(String(e.message)));
    await page.addInitScript(fakeInit, initOpts || {});
    await page.goto(base + '/f30-camera.html?rev=p3check');
    await page.waitForTimeout(400);
    return { ctx, page, errs };
  }
  async function switchCam(page, id){
    await page.click('#btnCam'); await page.waitForTimeout(150);
    await page.click('.camopt[data-cam="' + id + '"]'); await page.waitForTimeout(150);
    await page.click('#camDone');
  }
  async function startCam(page){
    await page.click('#btnPower');
    await page.waitForFunction(() => F30Debug.variables().running === true, null, { timeout: 15000 });
  }
  async function capture(page){
    const prev = await page.evaluate(() => { const c = F30Debug.state().lastCapture; return c ? c.at + '|' + c.fileName : ''; });
    await page.click('#btnShutter');
    await page.waitForFunction((prev) => {
      const v = F30Debug.variables(), c = F30Debug.state().lastCapture;
      return !v.busy && c && (c.at + '|' + c.fileName) !== prev;
    }, prev, { timeout: 30000 });
    await page.waitForTimeout(150);
    const rec = await page.evaluate(() => F30Debug.state().lastCapture);
    await page.click('#rollClose').catch(() => {});
    await page.waitForTimeout(150);
    return rec;
  }
  const waitPreview = (page, cam, label) => page.waitForFunction(({ cam, label }) => {
    const v = F30Debug.variables(), lp = v.livePerf;
    return v.activeCamera === cam && v.running && lp && lp.renderer === 'webgpu' && lp.preview === label && lp.fps > 0;
  }, { cam, label }, { timeout: 25000 });

  try {
    /* ---------- 1. GPU preview + worker capture + artifact shader ---------- */
    console.log('1. WEBGPU PREVIEW, WORKER CAPTURE, ARTIFACT SHADER');
    {
      const { ctx, page, errs } = await openPage({});
      await startCam(page);
      await waitPreview(page, 'f30', 'webgpu+jpegfx');
      const v0 = await page.evaluate(() => {
        const v = F30Debug.variables(), el = F30Debug.state().elements;
        return { renderer: v.renderer, preview: v.preview, lp: v.livePerf, gpuViewHidden: document.getElementById('gpuView').hidden, viewHidden: document.getElementById('view').hidden, worker: v.worker, when: el.view.width + 'x' + el.view.height };
      });
      check('F30 preview runs on WebGPU with artifact shader', v0.renderer === 'webgpu' && v0.preview === 'webgpu+jpegfx', JSON.stringify({ fps: v0.lp && v0.lp.fps, renderMs: v0.lp && v0.lp.renderMs }));
      check('GPU canvas shown, 2D view hidden', v0.gpuViewHidden === false && v0.viewHidden === true);
      const g0 = await page.evaluate(() => window.__gid);
      await page.waitForTimeout(1000);
      const g1 = await page.evaluate(() => window.__gid);
      check('no getImageData on view canvases during GPU preview', g1 === g0, 'calls ' + (g1 - g0) + ' in 1000 ms');
      let rec = await capture(page);
      check('F30 capture: WebGPU process + worker encode', rec.settings.renderer === 'webgpu' && rec.settings.encodePath === 'worker' &&
        rec.fileCheck && rec.fileCheck.exif && rec.fileCheck.exif.Make === 'FUJIFILM', JSON.stringify({ renderer: rec.settings.renderer, encodePath: rec.settings.encodePath, bytes: rec.fileCheck && rec.fileCheck.bytes, timing: rec.timingMs }));
      check('F30 saved JPEG bytes valid with EXIF emulation label', rec.fileCheck.bytes > 2000 && rec.fileCheck.segments.length >= 5 &&
        rec.fileCheck.exif.Software === 'KC7 emulation - F30 prototype');
      const wk = await page.evaluate(() => F30Debug.variables().worker);
      check('worker reports ready and last path worker', wk.supported && wk.ready && !wk.failed && wk.lastPath === 'worker', JSON.stringify(wk));

      // LS2
      await switchCam(page, 'ls2');
      await waitPreview(page, 'ls2', 'webgpu+jpegfx');
      const g2 = await page.evaluate(() => window.__gid);
      await page.waitForTimeout(800);
      const g3 = await page.evaluate(() => window.__gid);
      check('LS2 GPU preview active without getImageData', g3 === g2, 'calls ' + (g3 - g2));
      rec = await capture(page);
      check('LS2 capture: WebGPU process + worker encode, EXIF Make Panasonic', rec.settings.renderer === 'webgpu' && rec.settings.encodePath === 'worker' &&
        rec.fileCheck && rec.fileCheck.exif && rec.fileCheck.exif.Make === 'Panasonic' && rec.fileCheck.exif.Software === 'KC7 emulation - LS2 prototype',
        JSON.stringify({ renderer: rec.settings.renderer, encodePath: rec.settings.encodePath, qset: rec.encode && rec.encode.qset, bytes: rec.encode && rec.encode.bytes }));

      // Cyber-shot
      await switchCam(page, 'cyber');
      await waitPreview(page, 'cyber', 'webgpu+jpegfx');
      const g4 = await page.evaluate(() => window.__gid);
      await page.waitForTimeout(800);
      const g5 = await page.evaluate(() => window.__gid);
      check('Cyber-shot GPU preview active without getImageData', g5 === g4, 'calls ' + (g5 - g4));
      rec = await capture(page);
      check('Cyber-shot capture: WebGPU process + worker encode, EXIF Make SONY', rec.settings.renderer === 'webgpu' && rec.settings.encodePath === 'worker' &&
        rec.fileCheck && rec.fileCheck.exif && rec.fileCheck.exif.Make === 'SONY' && rec.fileCheck.exif.Software === 'KC7 emulation - Cyber-shot prototype',
        JSON.stringify({ renderer: rec.settings.renderer, encodePath: rec.settings.encodePath, qset: rec.encode && rec.encode.qset, bytes: rec.encode && rec.encode.bytes }));

      // Artifact shader on/off on F30
      await switchCam(page, 'f30');
      await waitPreview(page, 'f30', 'webgpu+jpegfx');
      await page.waitForTimeout(250);
      const grab = () => page.evaluate(() => document.getElementById('gpuView').toDataURL('image/png'));
      const on1 = decodePng(Buffer.from((await grab()).split(',')[1], 'base64'));
      await page.evaluate(() => document.getElementById('pvFxToggle').click());
      await waitPreview(page, 'f30', 'webgpu');
      await page.waitForTimeout(350);
      const off = decodePng(Buffer.from((await grab()).split(',')[1], 'base64'));
      const artOff = await page.evaluate(() => F30Debug.variables().previewArtifacts);
      await page.evaluate(() => document.getElementById('pvFxToggle').click());
      await waitPreview(page, 'f30', 'webgpu+jpegfx');
      await page.waitForTimeout(350);
      const on2 = decodePng(Buffer.from((await grab()).split(',')[1], 'base64'));
      const artOn = await page.evaluate(() => F30Debug.variables().previewArtifacts);
      const rOn1 = blockRatios(on1), rOn2 = blockRatios(on2), rOff = blockRatios(off);
      const dOnOff = imgMeanDiff(on1, off), dOnOn = imgMeanDiff(on1, on2);
      check('preview artifact toggle flips state and preview mode', artOff === false && artOn === true, 'preview off = webgpu, on = webgpu+jpegfx');
      check('JPEG artifact shader changes the preview frame', dOnOff > 0.5 && dOnOff > dOnOn * 1.15,
        'mean diff on/off ' + dOnOff.toFixed(2) + ' vs on/on (noise only) ' + dOnOn.toFixed(2));
      check('artifact shader adds 8-px block structure (horizontal + vertical luma steps)',
        rOn1.h > rOff.h + 0.05 && rOn2.h > rOff.h + 0.05 && rOn1.v > rOff.v + 0.1 && rOn2.v > rOff.v + 0.1,
        'h on ' + rOn1.h.toFixed(3) + '/' + rOn2.h.toFixed(3) + ' vs off ' + rOff.h.toFixed(3) +
        '; v on ' + rOn1.v.toFixed(3) + '/' + rOn2.v.toFixed(3) + ' vs off ' + rOff.v.toFixed(3));
      check('no page errors in GPU preview flow', errs.length === 0, errs.join(' | '));
      await ctx.close();
    }

    /* ---------- 2. worker disabled: main-thread CPU encode fallback ---------- */
    console.log('2. WORKER DISABLED FALLBACK');
    {
      const { ctx, page, errs } = await openPage({ noWorker: true });
      await startCam(page);
      await waitPreview(page, 'f30', 'webgpu+jpegfx');
      const rec = await capture(page);
      const v = await page.evaluate(() => F30Debug.variables().worker);
      check('capture falls back to main-thread encode when Worker is missing', rec.settings.encodePath === 'main' && v.supported === false && !v.failed,
        'encodePath ' + rec.settings.encodePath + ', worker.supported ' + v.supported);
      check('fallback JPEG is valid with EXIF', rec.fileCheck && rec.fileCheck.bytes > 2000 && rec.fileCheck.exif && rec.fileCheck.exif.Make === 'FUJIFILM',
        'bytes ' + (rec.fileCheck && rec.fileCheck.bytes));
      check('no page errors in worker-disabled flow', errs.length === 0, errs.join(' | '));
      await ctx.close();
    }

    /* ---------- 3. worker script blocked: worker error fallback ---------- */
    console.log('3. WORKER ERROR FALLBACK');
    {
      const { ctx, page, errs } = await openPage({}, true);
      await startCam(page);
      await waitPreview(page, 'f30', 'webgpu+jpegfx');
      const rec = await capture(page);
      await page.waitForFunction(() => F30Debug.variables().worker.failed === true, null, { timeout: 5000 }).catch(() => {});
      const v = await page.evaluate(() => F30Debug.variables().worker);
      check('blocked worker script is marked failed and capture falls back to main', v.failed === true && rec.settings.encodePath === 'main',
        'failed ' + v.failed + ', encodePath ' + rec.settings.encodePath + ', error ' + (v.error || ''));
      check('fallback JPEG after worker error is valid', rec.fileCheck && rec.fileCheck.bytes > 2000 && rec.fileCheck.exif && rec.fileCheck.exif.Make === 'FUJIFILM',
        'bytes ' + (rec.fileCheck && rec.fileCheck.bytes));
      check('no page errors in worker-error flow', errs.length === 0, errs.join(' | '));
      await ctx.close();
    }

    /* ---------- 4. no WebGPU: CPU preview fallback ---------- */
    console.log('4. NO WEBGPU: CPU PREVIEW FALLBACK');
    {
      const { ctx, page, errs } = await openPage({ noGpu: true });
      await startCam(page);
      await page.waitForFunction(() => {
        const v = F30Debug.variables(), lp = v.livePerf;
        return v.running && lp && lp.renderer === 'cpu' && lp.preview === 'cpu+jpeg' && lp.fps > 0;
      }, null, { timeout: 20000 });
      const v = await page.evaluate(() => {
        const x = F30Debug.variables();
        return { renderer: x.renderer, preview: x.preview, fps: x.livePerf && x.livePerf.fps, gpu: x.gpu, gpuViewHidden: document.getElementById('gpuView').hidden, viewHidden: document.getElementById('view').hidden };
      });
      check('no WebGPU: CPU preview with camera JPEG path runs', v.renderer === 'cpu' && v.preview === 'cpu+jpeg' && v.fps > 0 && v.gpu && v.gpu.supported === false && v.gpu.ready === false,
        JSON.stringify({ renderer: v.renderer, preview: v.preview, fps: v.fps }));
      check('CPU fallback shows the 2D view and hides the GPU canvas', v.gpuViewHidden === true && v.viewHidden === false);
      const rec = await capture(page);
      check('capture works without WebGPU (CPU process, worker encode)', rec.settings.renderer === 'cpu' && rec.settings.encodePath === 'worker' &&
        rec.fileCheck && rec.fileCheck.bytes > 2000 && rec.fileCheck.exif && rec.fileCheck.exif.Make === 'FUJIFILM',
        'renderer ' + rec.settings.renderer + ', encodePath ' + rec.settings.encodePath + ', bytes ' + (rec.fileCheck && rec.fileCheck.bytes));
      check('no page errors in no-WebGPU flow', errs.length === 0, errs.join(' | '));
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log('\nPREVIEW/WORKER RESULT: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => {
  console.error('FAIL', e);
  try { server.close(); } catch (e2) {}
  process.exit(1);
});
