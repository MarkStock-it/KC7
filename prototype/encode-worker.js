/* KC7 capture encoder worker (E58): JPEG Huffman encoding off the main
   thread. The LS2 and Cyber-shot cores load with importScripts; the F30
   core lives inline in f30-camera.html, so the page sends its source text
   on the first F30 request. Each request carries either precomputed FDCT
   coefficients (WebGPU capture path) or processed RGBA pixels (CPU path).
   The page falls back to the CPU core on any worker error. */
'use strict';

let cores = {};
let scriptsLoaded = false;

function loadCore(camera, source){
  if (cores[camera]) return cores[camera];
  try {
    if (camera === 'ls2' || camera === 'cyber') {
      if (!scriptsLoaded && typeof importScripts === 'function') {
        importScripts('./ls2-core.js', './cybershot-core.js');
        scriptsLoaded = true;
      }
      const c = camera === 'ls2' ? self.LS2 : self.CYBER;
      if (c) cores[camera] = c;
      return c || null;
    }
    if (camera === 'f30') {
      if (!source) return null;
      const core = new Function('window', 'function f30Crop(){return null;}\n' + source + '\nreturn window.F30;')({});
      if (core) cores[camera] = core;
      return core || null;
    }
  } catch (e) {
    self.postMessage({ type: 'log', camera: camera, message: String((e && e.message) || e) });
  }
  return null;
}

self.onmessage = function(ev){
  const m = ev.data || {};
  if (m.type !== 'encode') return;
  const id = m.id;
  try {
    const core = loadCore(m.camera, m.coreSource);
    if (!core) throw new Error('core not loaded: ' + m.camera);
    const img = { width: m.width, height: m.height };
    const opts = Object.assign({}, m.opts || {});
    if (m.dct && m.dct.Yc) {
      opts.dct = {
        Yc: m.dct.Yc instanceof Float32Array ? m.dct.Yc : new Float32Array(m.dct.Yc),
        Cbc: m.dct.Cbc instanceof Float32Array ? m.dct.Cbc : new Float32Array(m.dct.Cbc),
        Crc: m.dct.Crc instanceof Float32Array ? m.dct.Crc : new Float32Array(m.dct.Crc),
        ybw: m.dct.ybw, ybh: m.dct.ybh, cbw: m.dct.cbw, cbh: m.dct.cbh
      };
    } else {
      img.data = new Uint8ClampedArray(m.pixels);
    }
    const jpg = core.encodeJPEG(img, opts);
    const out = jpg.data && jpg.data.buffer ? jpg.data : new Uint8Array(0);
    self.postMessage({
      type: 'done', id: id,
      jpeg: {
        buf: out.buffer, byteOffset: out.byteOffset, byteLength: out.byteLength,
        qset: jpg.qset, sets: jpg.sets, sumY: jpg.sumY, sumC: jpg.sumC,
        mode: jpg.mode, dri: jpg.dri, stride: jpg.stride, bytes: jpg.bytes
      }
    }, [out.buffer]);
  } catch (e) {
    self.postMessage({ type: 'error', id: id, message: String((e && e.message) || e) });
  }
};
