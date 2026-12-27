#!/usr/bin/env node
/* Multi-camera profile checks: F30 and LS2 stay separate and both work.
 *
 *   node tools/camera_profiles_check.js
 *
 * Checks the registry metadata, the two cores, option isolation (an LS2
 * mode option must not change F30 output, and vice versa), framing, and the
 * static wiring of the page (script tag, registry use, no stray F30 calls in
 * the shared UI path, service worker shell).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'prototype/f30-camera.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'prototype/sw.js'), 'utf8');
const start = html.indexOf("'use strict';", html.indexOf('<script>'));
const f30line = html.indexOf('window.F30 = {', start);
const f30end = html.indexOf('\n', f30line);
if (start < 0 || f30line < 0) throw new Error('F30 core not found');
const F30 = new Function('window', 'function f30Crop(){return null;}\n' + html.slice(start, f30end) + '\nreturn window.F30;')({});
const LS2 = require(path.join(ROOT, 'prototype/ls2-core.js')).LS2;
const CYBER = require(path.join(ROOT, 'prototype/cybershot-core.js')).CYBER;
const P = LS2.profile;

let pass = 0, fail = 0;
function check(name, cond, detail){
  if (cond) { pass++; console.log('  OK   ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

console.log('CAMERA PROFILES');
check('three independent cores loaded', !!(F30 && LS2 && CYBER) && Object.keys(F30).length >= 5 && Object.keys(LS2).length >= 5 && Object.keys(CYBER).length >= 5);

console.log('PROFILE METADATA');
check('F30 has no picture modes / quality (unchanged camera)', !('modes' in F30) && !('hasModes' in F30));
check('LS2 ISO list 80/100/200/400', P.isoValues.join(',') === '80,100,200,400');
check('LS2 seven measured modes',
  P.modes.join(',') === 'natural,standard,vivid,cool,warm,bw,sepia' &&
  P.modeInfo.natural.kind === 'picture' && P.modeInfo.vivid.kind === 'picture' &&
  P.modeInfo.cool.kind === 'effect' && P.modeInfo.warm.kind === 'effect' &&
  P.modeInfo.bw.kind === 'effect' && P.modeInfo.sepia.kind === 'effect',
  P.modes.join(','));
check('LS2 quality options Fine/Normal', P.qualityValues.join(',') === 'fine,normal');
check('LS2 profile carries its own display metadata',
  P.mark === 'Lumix DMC-LS2' && /rendering prototype$/.test(P.title || '') && P.cropScale === 24 / 35 &&
  !!(P.qualityInfo && P.qualityInfo.normal.chip === 'Standard JPEG'),
  P.mark + ' / ' + P.title);
const CP = CYBER.profile;
check('Cyber-shot profile metadata', CP.id === 'cyber' && CP.make === 'SONY' && CP.model === 'DSC-W80' && CP.filePrefix === 'cyber_proto' &&
  CP.isoValues.join(',') === '100,200,400,800,1600,3200' && CP.defaultMode === 'standard' &&
  CP.modes.join(',') === 'standard,vivid,bw,sepia' && CP.modeInfo.vivid.kind === 'color' && CP.modeInfo.bw.kind === 'effect' &&
  CP.cropScale === 24 / 35 && CP.version === 'cybershot-core-2.0',
  CP.mark + ' / ' + CP.modes.length + ' measured modes');
check('Cyber-shot has its own quantisation library', JSON.stringify(CYBER.Q) !== JSON.stringify(LS2.Q) && JSON.stringify(CYBER.Q) !== JSON.stringify(F30.Q),
  CYBER.Q.length + ' measured sets, finest Y sum ' + CYBER.Q[0].slice(0, 64).reduce((a, b) => a + b, 0));
check('camera identity', P.make === 'Panasonic' && P.model === 'DMC-LS2' && P.filePrefix === 'ls2_proto');
check('F30 camera identity unchanged', html.includes("window.F30 = { process: process, encodeJPEG: encodeJPEG, Q: F30_Q, ISO: ISO, curveCode: curveCode, crop: f30Crop };"));
const EXIF_SOFT = { f30: 'KC7 emulation - F30 prototype', ls2: 'KC7 emulation - LS2 prototype', cyber: 'KC7 emulation - Cyber-shot prototype' };
check('profiles carry the emulation Software label',
  P.software === EXIF_SOFT.ls2 && CP.software === EXIF_SOFT.cyber && html.includes("software: '" + EXIF_SOFT.f30 + "'"),
  P.software + ' / ' + CP.software);
const exifAscii = (core, opts) => Buffer.from(core.encodeJPEG({ width: 64, height: 48, data: new Uint8ClampedArray(64 * 48 * 4).fill(128) }, opts).data).toString('latin1');
const f30ex = exifAscii(F30, { iso: 100, date: '2026:12:27 12:00:00' });
const ls2ex = exifAscii(LS2, { iso: 80, quality: 'fine', date: '2026:12:27 12:00:00' });
const cybex = exifAscii(CYBER, { iso: 100, date: '2026:12:27 12:00:00' });
check('all three encoders write an emulation label in EXIF Software',
  f30ex.includes(EXIF_SOFT.f30) && ls2ex.includes(EXIF_SOFT.ls2) && cybex.includes(EXIF_SOFT.cyber) &&
  /emulat/i.test(f30ex) && /emulat/i.test(ls2ex) && /emulat/i.test(cybex) &&
  f30ex.includes('FUJIFILM') && f30ex.includes('FinePix F30') && ls2ex.includes('Panasonic') && ls2ex.includes('DMC-LS2') &&
  cybex.includes('SONY') && cybex.includes('DSC-W80'));

console.log('SEPARATE PARAMETERS');
check('quantisation libraries differ',
  JSON.stringify(F30.Q) !== JSON.stringify(LS2.Q),
  'F30 ' + F30.Q.length + ' sets, LS2 ' + LS2.Q.length + ' sets');
check('ISO tables differ (LS2 80-400 only, F30 100-3200)',
  Object.keys(F30.ISO).join('/') === '100/200/400/800/1600/3200' && Object.keys(LS2.ISO).join('/') === '80/100/200/400',
  'F30 ' + Object.keys(F30.ISO).join('/') + ' vs LS2 ' + Object.keys(LS2.ISO).join('/'));

function makeImg(w, h){
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    d[i * 4] = 30 + Math.round(200 * x / (w - 1));
    d[i * 4 + 1] = 40 + Math.round(170 * y / (h - 1));
    d[i * 4 + 2] = 60 + Math.round(140 * ((x + y) / (w + h - 2)));
    d[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data: d };
}
function cloneImg(img){ return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) }; }
function meanAbsDiff(a, b){
  let s = 0;
  for (let i = 0; i < a.data.length; i += 4) s += Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
  return s / (a.width * a.height * 3);
}

console.log('FUNCTIONAL ISOLATION (same 32x24 gradient input, noise off)');
const input = makeImg(32, 24);
const f30img = cloneImg(input); F30.process(f30img, { iso: 100, strength: 1, noise: false });
const ls2img = cloneImg(input); LS2.process(ls2img, { iso: 80, strength: 1, mode: 'standard', noise: false });
const dFL = meanAbsDiff(f30img, ls2img);
check('F30 and LS2 render the same input differently', dFL > 4, 'mean abs code difference ' + dFL.toFixed(1));
const cybimg = cloneImg(input); CYBER.process(cybimg, { iso: 100, strength: 1, mode: 'standard', noise: false });
check('Cyber-shot renders the same input differently from F30 and LS2',
  meanAbsDiff(cybimg, f30img) > 3 && meanAbsDiff(cybimg, ls2img) > 3,
  'vs F30 ' + meanAbsDiff(cybimg, f30img).toFixed(1) + ', vs LS2 ' + meanAbsDiff(cybimg, ls2img).toFixed(1));
const cybb = cloneImg(input); CYBER.process(cybb, { iso: 100, strength: 1, mode: 'standard', noise: false, warm: true, bpp: 1.0 });
check('Cyber-shot ignores LS2/F30-only options', meanAbsDiff(cybimg, cybb) === 0);
const ls2after = cloneImg(input); LS2.process(ls2after, { iso: 80, strength: 1, mode: 'standard', noise: false });
check('LS2 output unchanged by Cyber-shot core use', meanAbsDiff(ls2img, ls2after) === 0);
const f30b = cloneImg(input); F30.process(f30b, { iso: 100, strength: 1, noise: false, mode: 'sepia', quality: 'normal', bpp: 1.0 });
check('LS2 options (mode sepia, quality normal, bpp 1.0) do not change F30 output', meanAbsDiff(f30img, f30b) === 0);
const ls2s = cloneImg(input); LS2.process(ls2s, { iso: 80, strength: 1, mode: 'standard', noise: false });
const ls2w = cloneImg(input); LS2.process(ls2w, { iso: 80, strength: 1, mode: 'warm', noise: false });
check('LS2 mode option changes LS2 output', meanAbsDiff(ls2s, ls2w) > 1, 'warm vs standard diff ' + meanAbsDiff(ls2s, ls2w).toFixed(2));
const ls2isoFallback = cloneImg(input); LS2.process(ls2isoFallback, { iso: 3200, strength: 1, mode: 'standard', noise: false });
const ls2iso80 = cloneImg(input); LS2.process(ls2iso80, { iso: 80, strength: 1, mode: 'standard', noise: false });
check('unsupported LS2 ISO falls back to ISO 80 (no F30 ISO leak)', meanAbsDiff(ls2isoFallback, ls2iso80) === 0);
const f30rep = cloneImg(input); F30.process(f30rep, { iso: 100, strength: 1, noise: false });
check('F30 output repeatable (no shared mutable state)', meanAbsDiff(f30img, f30rep) === 0);
// mutate the LS2 library copy: F30 result must not change
const savedQ = LS2.Q[0][0]; LS2.Q[0][0] = 99;
const f30after = cloneImg(input); F30.process(f30after, { iso: 100, strength: 1, noise: false });
LS2.Q[0][0] = savedQ;
check('editing LS2 quant tables does not alter F30', meanAbsDiff(f30img, f30after) === 0);
// LS2 encoder option isolation: F30 encoder ignores quality/mode
const jF1 = F30.encodeJPEG(cloneImg(input), { iso: 100 });
const jF2 = F30.encodeJPEG(cloneImg(input), { iso: 100, mode: 'warm', quality: 'normal', bpp: 0.5 });
check('F30 encoder ignores LS2-only options',
  jF1.qset === jF2.qset && jF1.sumY === jF2.sumY && jF1.sumC === jF2.sumC && jF1.mode === jF2.mode && jF1.bytes === jF2.bytes,
  jF1.bytes + ' B, qset ' + (jF1.qset + 1) + ' (same as with LS2 options)');

console.log('FRAMING');
// evaluate the inline crop helpers from the page UI script
const cropSrc = html.match(/function cameraCrop[\s\S]*?function f30Crop\(vw, vh\)\{[^\n]*\n/);
if (!cropSrc) { check('crop helpers found in page', false); }
else {
  const crops = new Function('window', cropSrc[0] + '\nreturn { f30Crop: f30Crop, cameraCrop: cameraCrop };')({});
  const L = crops.f30Crop(4000, 3000), S = crops.cameraCrop(4000, 3000, P.cropScale);
  check('F30 crop = 2/3 of 4:3 (2667x2000 centred)', L.sw === 2667 && L.sh === 2000 && L.sx === 667 && L.sy === 500, JSON.stringify(L));
  check('LS2 crop = 24/35 of the frame (2743x2057 centred, wider than F30)',
    S.sw === 2743 && S.sh === 2057 && S.sx === 629 && S.sy === 472 && S.sw > L.sw, JSON.stringify(S));
  const LP = crops.f30Crop(3000, 4000), SP = crops.cameraCrop(3000, 4000, P.cropScale);
  check('portrait crops keep 3:4 shape (F30 2000x2667, LS2 2057x2743)', LP.sw === 2000 && LP.sh === 2667 && SP.sw === 2057 && SP.sh === 2743,
    JSON.stringify(SP));
}

console.log('PAGE WIRING');
check('page loads separate core modules', html.includes('<script src="./ls2-core.js"></script>') && html.includes('<script src="./cybershot-core.js"></script>'));
check('page loads the shared GPU capture module', html.includes('<script src="./compact-gpu.js"></script>'));
check('service worker caches ls2-core.js, cybershot-core.js and compact-gpu.js', /ls2-core\.js/.test(sw) && /cybershot-core\.js/.test(sw) && /compact-gpu\.js/.test(sw) && /CACHE = 'f30-camera-v\d+'/.test(sw));
const gpuJs = fs.readFileSync(path.join(ROOT, 'prototype/compact-gpu.js'), 'utf8');
check('CPU cores and WGSL shaders use the hue-preserving highlight clip',
  (html.match(/hue-preserving highlight clip/g) || []).length >= 2 &&
  (gpuJs.match(/hue-preserving highlight clip/g) || []).length >= 2 &&
  /if \(hiClip > 1\)/.test(fs.readFileSync(path.join(ROOT, 'prototype/ls2-core.js'), 'utf8')) &&
  /if \(hiClip > 1\)/.test(fs.readFileSync(path.join(ROOT, 'prototype/cybershot-core.js'), 'utf8')));
const cyberJs = fs.readFileSync(path.join(ROOT, 'prototype/cybershot-core.js'), 'utf8');
const coreCurve = (cyberJs.match(/function cyberVividTone[\s\S]*?\n\}/) || [''])[0];
const gpuCurve = (gpuJs.match(/fn vividTone[\s\S]*?\n\}/) || [''])[0];
const curveNums = s => (s.match(/\d+\.\d+/g) || []).join(',');
const paramsA = (gpuJs.match(/struct ParamsA \{[\s\S]*?\};/) || [''])[0];
check('Cyber-shot Vivid tone curve is the same in CPU and WGSL (soft toe, no zero crossing)',
  coreCurve.length > 0 && gpuCurve.length > 0 && curveNums(coreCurve) === curveNums(gpuCurve) &&
  /if \(vivid !== 1\) \{\s*r = cyberVividTone\(r\)/.test(cyberJs) &&
  /if \(P\.vivid != 1\.0\) \{\s*r = vividTone\(r\)/.test(gpuJs) &&
  !/contrast: 1\.09|P\.pivot|\(r - pivot\)/.test(cyberJs + gpuJs) &&
  paramsA.length > 0 && !/contrast|gain|pivot/.test(paramsA));
check('LS2 and Cyber-shot cores export GPU tables (same measured arrays)',
  !!(LS2.gpuTables && LS2.gpuTables.TONE && LS2.gpuTables.HDCT && LS2.gpuTables.LIN && LS2.gpuTables.ENC && LS2.gpuTables.CF && LS2.gpuTables.HD) &&
  !!(CYBER.gpuTables && CYBER.gpuTables.TONE && CYBER.gpuTables.HDCT && CYBER.gpuTables.LIN && CYBER.gpuTables.ENC && CYBER.gpuTables.CF && CYBER.gpuTables.HD && CYBER.gpuTables.DL));
check('encoders accept precomputed FDCT coefficients (opts.dct)',
  /opts\.dct && opts\.dct\.Yc/.test(fs.readFileSync(path.join(ROOT, 'prototype/ls2-core.js'), 'utf8')) &&
  /opts\.dct && opts\.dct\.Yc/.test(fs.readFileSync(path.join(ROOT, 'prototype/cybershot-core.js'), 'utf8')) &&
  /opts\.dct && opts\.dct\.Yc/.test(html));
check('GPU engines cover LS2 and Cyber-shot (process + FDCT + fallback)',
  /root\.LS2GPU = createEngine/.test(gpuJs) && /root\.CYBERGPU = createEngine/.test(gpuJs) &&
  /stages: 1/.test(gpuJs) && /stages: 2/.test(gpuJs) && /fn mainDct/.test(gpuJs) &&
  /opts\.dct && opts\.dct\.Yc/.test(html));
const ui = html.slice(f30end);
const workerJs = fs.readFileSync(path.join(ROOT, 'prototype/encode-worker.js'), 'utf8');
check('encoders accept dimensions-only images with opts.dct (worker path)',
  /const hasDct = !!\(opts\.dct && opts\.dct\.Yc\)/.test(html) &&
  /const hasDct = !!\(opts\.dct && opts\.dct\.Yc\)/.test(fs.readFileSync(path.join(ROOT, 'prototype/ls2-core.js'), 'utf8')) &&
  /const hasDct = !!\(opts\.dct && opts\.dct\.Yc\)/.test(cyberJs));
check('GPU preview: video crop -> texture -> resample -> process -> canvas, no getImageData',
  /copyExternalImageToTexture\(\{ source: videoEl, origin: \{ x: sx, y: sy \} \}/.test(gpuJs) &&
  /fn mainResample/.test(gpuJs) && /fn mainPreview\(/.test(gpuJs) && /fn mainPreviewB\(/.test(gpuJs) &&
  /g\.preview\(video, \{/.test(ui) && /'webgpu\+jpegfx'/.test(ui) &&
  /attachPreviewCanvas: attachPreviewCanvas/.test(gpuJs) && /window\.KC7GPUPreview\.createPreview/.test(html));
const f30PvBlock = (html.match(/function preview\(videoEl, opts\)\{[\s\S]*?\n  \}\n  async function runProcess/) || [''])[0];
const loopGpuBlock = (ui.match(/if \(gpuTry\) \{[\s\S]*?const tC = performance\.now\(\);/) || [''])[0];
check('no getImageData in the GPU preview shader path or the GPU preview loop block',
  f30PvBlock.length > 0 && !/getImageData/.test(f30PvBlock) &&
  loopGpuBlock.length > 0 && !/getImageData/.test(loopGpuBlock));
check('optional JPEG artifact shader (8x8 DCT, core Q set, IDCT) and preview toggle',
  /function fxWgsl\(hdctO\)/.test(gpuJs) && /fn mainFx/.test(gpuJs) && /const ZIGZAG_PV/.test(gpuJs) &&
  /function previewQTable\(Q\)/.test(gpuJs) && /qTable: root\.KC7GPUPreview\.previewQTable\(opt\.core\.Q\)/.test(gpuJs) &&
  /qTable: window\.KC7GPUPreview\.previewQTable\(F30_Q\)/.test(html) &&
  /artifacts: pvFxOn/.test(ui) && /pvFxToggle/.test(html) && /let pvFxOn = true/.test(ui));
check('capture Huffman encode runs in a worker with main-thread fallback',
  /importScripts\('\.\/ls2-core\.js', '\.\/cybershot-core\.js'\)/.test(workerJs) &&
  /new Function\('window'/.test(workerJs) && /self\.onmessage/.test(workerJs) &&
  /new Worker\('\.\/encode-worker\.js'\)/.test(ui) && /function f30CoreSource\(\)/.test(ui) &&
  /encodePathUsed = encLastPath/.test(ui) && /encodePath: encodePathUsed/.test(ui) &&
  /dctOkMain \? Object\.assign\(\{\}, encOpts, \{ dct: dct \}\) : encOpts/.test(ui));
check('debug state reports preview mode, artifact toggle and worker path',
  /preview: \(livePerf && livePerf\.preview\) \|\| 'cpu\+jpeg'/.test(ui) && /previewArtifacts: pvFxOn/.test(ui) &&
  /worker: \{ supported: typeof Worker/.test(ui));
check('service worker caches encode-worker.js (cache v26)',
  /encode-worker\.js/.test(sw) && /CACHE = 'f30-camera-v26'/.test(sw));
check('preview canvas follows camera switch and camera switch warms the GPU',
  /function warmGpu\(cam\)\{[\s\S]*?g\.init\(\)\.then/.test(ui) &&
  /if \(running\) warmGpu\(activeCam\(\)\);/.test(ui));
check('shared UI uses active camera core, not hardcoded F30.process', !/F30\.process\(/.test(ui) && /cam\.core\.process\(/.test(ui));
check('shared UI uses active camera encoder', /cam\.core\.encodeJPEG\(/.test(ui));
check('preview JPEG path uses the active camera process and encode options (ISO, look, mode, quality)',
  /cam\.core\.process\(img, cam\.processOpts\(iso, strengthV, true\)\)/.test(ui) &&
  /cam\.core\.encodeJPEG\(jctx\.getImageData\(0, 0, w, h\), cam\.encodeOpts\(iso\)\)/.test(ui));
check('Cyber-shot profile registered in the camera registry', /window\.CYBER \? \{ meta: window\.CYBER\.profile, core: window\.CYBER, gpu: window\.CYBERGPU \} : null/.test(html));
check('LS2 and Cyber-shot GPU engines attached in the registry',
  /window\.LS2 \? \{ meta: window\.LS2\.profile, core: window\.LS2, gpu: window\.LS2GPU \} : null/.test(html));
check('camera selector key and mode key exist', html.includes('id="btnCam"') && html.includes('id="btnMode"') && html.includes('id="modeChips"'));
check('per-camera settings store built from profile defaults',
  /const camState = \{\};/.test(ui) && /CAM_REG\.list\.forEach/.test(ui) &&
  /c\.defaultMode/.test(ui) && /c\.defaultQuality/.test(ui) && /c\.defaultIso/.test(ui));
check('LS2 and Cyber-shot info sheets present', html.includes('id="infoLs2"') && html.includes('id="infoF30"') && html.includes('id="infoCyber"') && html.includes('data-info="cyber"'));
check('F30 core text in page unchanged region markers', html.indexOf("window.F30 = {", start) === f30line);
check('shared mode key text is camera-neutral', !/Lumix mode|Lumix picture mode/.test(html));
check('camera options read the camera\u2019s own state',
  /processOpts[\s\S]*?const s = camState\[this\.id\]/.test(ui) &&
  /encodeOpts[\s\S]*?const s = camState\[this\.id\]/.test(ui) &&
  !/o\.mode\s*=\s*modeId/.test(ui) && !/o\.quality\s*=\s*qualityId/.test(ui));
check('info sheet blocks driven by data-info',
  /data-info="f30"/.test(html) && /data-info="ls2"/.test(html) && !/infoF30\.hidden = c\.id/.test(ui));
check('camera chooser hides option rows before the no-modes return',
  /camOpts\.hidden = !c\.hasModes;[\s\S]{0,80}if \(!c\.hasModes\) return;/.test(ui));
check('capture uses the camera snapshot from shutter time',
  /finishCapture\(cam, ctx, w, h, src\)/.test(ui) && /function finishCapture\(cam, ctx, w, h, src\)/.test(ui));
check('LS2 info sheet softness matches the core',
  html.includes('1.05 px at ISO 80/100') && html.includes('1.40 at ISO 200') && html.includes('1.75 at ISO 400') &&
  !html.includes('0.45 px at ISO 80/100'));

console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
