// Static host for the F30 prototype camera (PWA) + private debug upload store.
// Files live in prototype/ and are served by the Workers assets binding.
// The root path "/" sends the browser to the camera page.
// Debug store: D1 table debug_shots + R2 bucket FILES. The /api/debug/* routes
// are open (no key) so the assistant can read the stored photos and EXIF.
// Preview test path only; clear the store after testing.

const MAX_UPLOAD = 12 * 1024 * 1024;

function jsonResp(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS debug_shots (' +
    'id TEXT PRIMARY KEY, created_at TEXT NOT NULL, camera TEXT, mode TEXT, quality TEXT, ' +
    'iso INTEGER, name TEXT, bytes INTEGER, r2_key TEXT NOT NULL, meta_json TEXT NOT NULL)'
  ).run();
  schemaReady = true;
}

function safeName(raw) {
  return String(raw || 'shot.jpg').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) || 'shot.jpg';
}

async function handleDebugApi(request, env, url) {
  const path = url.pathname;
  if (!env || !env.DB || !env.FILES) return jsonResp({ ok: false, error: 'debug store is not attached' }, 503);
  await ensureSchema(env);

  if (path === '/api/debug/upload' && request.method === 'POST') {
    const len = Number(request.headers.get('content-length') || 0);
    if (len > MAX_UPLOAD + 262144) return jsonResp({ ok: false, error: 'too large' }, 413);
    let form;
    try { form = await request.formData(); } catch (e) { return jsonResp({ ok: false, error: 'expected form data' }, 400); }
    const file = form.get('file');
    const metaRaw = form.get('meta');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function' || typeof metaRaw !== 'string') {
      return jsonResp({ ok: false, error: 'file and meta are required' }, 400);
    }
    if (file.size < 4 || file.size > MAX_UPLOAD) return jsonResp({ ok: false, error: 'bad file size' }, 400);
    const bytes = await file.arrayBuffer();
    const head = new Uint8Array(bytes, 0, 2);
    if (head[0] !== 0xFF || head[1] !== 0xD8) return jsonResp({ ok: false, error: 'not a JPEG' }, 400);
    let meta;
    try { meta = JSON.parse(metaRaw); } catch (e) { return jsonResp({ ok: false, error: 'meta is not JSON' }, 400); }
    const s = (meta && meta.lastCapture && meta.lastCapture.settings) || {};
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const stamp = now.replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '_');
    const name = safeName(meta && meta.fileName);
    const r2Key = 'shots/' + stamp + '_' + id.slice(0, 8) + '_' + name;
    await env.FILES.put(r2Key, bytes, {
      httpMetadata: { contentType: 'image/jpeg', cacheControl: 'private, max-age=0' },
      customMetadata: { shotId: id }
    });
    try {
      await env.DB.prepare(
        'INSERT INTO debug_shots (id, created_at, camera, mode, quality, iso, name, bytes, r2_key, meta_json) VALUES (?,?,?,?,?,?,?,?,?,?)'
      ).bind(
        id, now, String(s.camera || ''), String(s.mode || ''), String(s.quality || ''),
        Number(s.iso) || 0, name, bytes.byteLength, r2Key, metaRaw
      ).run();
    } catch (e) {
      await env.FILES.delete(r2Key);
      return jsonResp({ ok: false, error: 'db insert failed' }, 500);
    }
    return jsonResp({ ok: true, id, name, bytes: bytes.byteLength, r2Key });
  }

  if (path === '/api/debug/list' && request.method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT id, created_at, camera, mode, quality, iso, name, bytes, r2_key FROM debug_shots ORDER BY created_at'
    ).all();
    const shots = (rows.results || []).map(r => ({
      id: r.id, createdAt: r.created_at, camera: r.camera, mode: r.mode, quality: r.quality,
      iso: r.iso, name: r.name, bytes: r.bytes, r2Key: r.r2_key
    }));
    return jsonResp({ ok: true, count: shots.length, shots });
  }

  if (path === '/api/debug/meta' && request.method === 'GET') {
    const id = url.searchParams.get('id') || '';
    const row = await env.DB.prepare('SELECT meta_json FROM debug_shots WHERE id = ?').bind(id).first();
    if (!row) return jsonResp({ ok: false, error: 'not found' }, 404);
    let meta = null;
    try { meta = JSON.parse(row.meta_json); } catch (e) { meta = row.meta_json; }
    return jsonResp({ ok: true, id, meta });
  }

  if (path === '/api/debug/file' && request.method === 'GET') {
    const id = url.searchParams.get('id') || '';
    const row = await env.DB.prepare('SELECT name, r2_key, bytes FROM debug_shots WHERE id = ?').bind(id).first();
    if (!row) return jsonResp({ ok: false, error: 'not found' }, 404);
    const obj = await env.FILES.get(row.r2_key);
    if (!obj) return jsonResp({ ok: false, error: 'file missing from store' }, 404);
    return new Response(obj.body, {
      status: 200,
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(obj.size),
        'Content-Disposition': 'inline; filename="' + safeName(row.name) + '"',
        'Cache-Control': 'no-store'
      }
    });
  }

  if (path === '/api/debug/clear' && request.method === 'POST') {
    let deleted = 0;
    let cursor;
    do {
      const list = await env.FILES.list({ prefix: 'shots/', cursor: cursor });
      cursor = list.truncated ? list.cursor : undefined;
      if (list.objects && list.objects.length) {
        await env.FILES.delete(list.objects.map(o => o.key));
        deleted += list.objects.length;
      }
    } while (cursor);
    const res = await env.DB.prepare('DELETE FROM debug_shots').run();
    return jsonResp({ ok: true, deletedFiles: deleted, deletedRows: (res.meta && res.meta.changes) || 0 });
  }

  return jsonResp({ ok: false, error: 'unknown debug route' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/debug' || url.pathname.startsWith('/api/debug/')) {
      try { return await handleDebugApi(request, env, url); }
      catch (e) { return jsonResp({ ok: false, error: 'debug store error' }, 500); }
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return Response.redirect(new URL('/f30-camera.html', url).toString(), 302);
    }
    if (env && env.ASSETS) {
      const res = await env.ASSETS.fetch(request);
      if (url.pathname === '/sw.js') {
        const headers = new Headers(res.headers);
        headers.set('Cache-Control', 'no-cache');
        headers.set('Service-Worker-Allowed', '/');
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
      }
      if (url.pathname === '/manifest.webmanifest') {
        const headers = new Headers(res.headers);
        headers.set('Content-Type', 'application/manifest+json');
        headers.set('Cache-Control', 'no-cache');
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
      }
      if (url.pathname === '/f30-camera.html' || url.pathname === '/f30-camera') {
        const headers = new Headers(res.headers);
        headers.set('Cache-Control', 'no-cache');
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
      }
      return res;
    }
    return new Response('Not found', { status: 404 });
  },
};
