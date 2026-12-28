/* 给 tests/faceoff-link.mjs 用：一个真浏览器、两个网址（老的和新的）、一个假的账号服务器，全在本机，不碰真网站和真数据。 */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
const T = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', svg: 'image/svg+xml', wasm: 'application/wasm', webmanifest: 'application/json', ico: 'image/x-icon', mp3: 'audio/mpeg' };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

export async function browser(mods) {
  const rq = createRequire(path.join(path.resolve(mods), 'x.js'));
  const pw = (await import(pathToFileURL(rq.resolve('playwright-core')).href)).default;
  const chromium = (await import(pathToFileURL(rq.resolve('@sparticuz/chromium')).href)).default;
  const exe = await chromium.executablePath();
  process.env.LD_LIBRARY_PATH = [process.env.LD_LIBRARY_PATH, '/tmp/al2023/lib', '/tmp/al2/lib'].filter(Boolean).join(':');
  return pw.chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--headless=shell'] });
}

/* 假的账号服务器：只有 FaceOff 用到的那几个接口。续期的凭证用一次就作废，和真的一样 */
export function server() {
  const S = { users: {}, log: [], down: false, wallet: false, live: {}, n: 0 };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  S.issue = (u, secs = 3600) => {
    const exp = Math.floor(Date.now() / 1000) + secs, rt = 'rt' + (++S.n); S.live[rt] = u.uid;
    const user = { id: u.uid, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: { username: u.name } };
    const at = b64({ alg: 'HS256' }) + '.' + b64({ sub: u.uid, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: { username: u.name }, exp, n: S.n }) + '.x';
    return { access_token: at, refresh_token: rt, token_type: 'bearer', expires_in: secs, expires_at: exp, user };
  };
  S.add = (name, data = {}, wallet = null) => { const uid = 'u' + (Object.keys(S.users).length + 1) + '000000-0000-4000-8000-000000000000'; return (S.users[uid] = { uid, name, pass: 'secret1', email: 'p-' + name.toLowerCase() + '@bigbraindevbros.github.io', data, at: new Date(Date.now() - 1e6).toISOString(), wallet }); };
  const who = (h) => { try { const c = JSON.parse(Buffer.from(h.authorization.split('.')[1], 'base64url')); return c.exp * 1000 > Date.now() ? S.users[c.sub] : null; } catch { return null; } };
  S.answer = (m, url, h, body) => {
    const p = url.pathname, q = url.searchParams, b = body ? JSON.parse(body) : {}, u = who(h), j = (status, o) => ({ status, o });
    S.log.push([m, p + url.search, b]);
    if (p === '/auth/v1/token' && q.get('grant_type') === 'refresh_token') { const id = S.live[b.refresh_token]; delete S.live[b.refresh_token]; return id ? j(200, S.issue(S.users[id])) : j(400, { error_code: 'refresh_token_not_found' }); }
    if (p === '/auth/v1/token') { const x = Object.values(S.users).find((y) => y.email === b.email && y.pass === b.password); return x ? j(200, S.issue(x)) : j(400, { error_code: 'invalid_credentials' }); }
    if (p === '/auth/v1/signup') { const nm = b.data.username; if (Object.values(S.users).some((y) => y.email === b.email)) return j(422, { error_code: 'user_already_exists' }); const x = S.add(nm); x.email = b.email; x.pass = b.password; return j(200, S.issue(x)); }
    if (p === '/auth/v1/logout') return j(204, null);
    if (p === '/auth/v1/user') return u ? j(200, { id: u.uid, email: u.email, user_metadata: { username: u.name } }) : j(401, {});
    if (p === '/rest/v1/profiles') {
      if (!u) return j(401, { code: 'PGRST301' });
      if (m === 'GET') return j(200, [{ username: u.name, is_dev: false, data: u.data, updated_at: u.at }]);
      if (m === 'PATCH') { if (q.get('updated_at') !== 'eq.' + u.at) return j(200, []); u.data = b.data; u.at = b.updated_at; return j(200, [{ updated_at: u.at }]); }
    }
    if (S.wallet && u && p === '/rest/v1/rpc/fo_wallet') {
      if (!u.wallet) { const c = b.p_carry || {}; u.wallet = { shells: Math.min(500, c.shells || 0), earned: 0, paints: ['stock', ...(c.paints || []).filter((x) => x !== 'stock')], knives: c.knives || [], sign: {}, gifts: [], today: new Date().toISOString().slice(0, 10) }; }
      return j(200, { ok: true, wallet: u.wallet });
    }
    return j(404, { code: 'PGRST202', message: 'missing' });
  };
  return S;
}

export const OLD = 'https://bigbraindevbros.github.io/FaceOff/', NEW = 'https://bbarcade.fun/faceoff/', HUB = 'https://bbarcade.fun/';
/* 一台新电脑上的浏览器。opt.light：不装游戏本体，只装前面那一段（测规矩用，快） */
export async function computer(br, S, site, game, opt = {}) {
  const c = await br.newContext({ viewport: { width: 1280, height: 720 } }), C = { ctx: c, errors: [], old: true, visits: [] };
  await c.route('**/*', async (r) => {
    const q = r.request(), u = new URL(q.url()), m = q.method();
    if (u.hostname.endsWith('.supabase.co')) {
      if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      if (S.down) return r.abort();
      const a = S.answer(m, u, q.headers(), q.postData()); return r.fulfill({ status: a.status, headers: { ...CORS, 'content-type': 'application/json' }, body: a.o == null ? '' : JSON.stringify(a.o) }).catch(() => {});
    }
    let f = null;
    if (u.hostname === 'bbarcade.fun') f = path.join(site, u.pathname);
    else if (u.href.startsWith(OLD)) { if (C.old === false) return r.abort(); if (C.old === 'slow') return; f = path.join(game, u.pathname.slice('/FaceOff'.length)); }
    if (!f) return r.abort();
    if (f.endsWith('/')) f += 'index.html';
    if (q.isNavigationRequest()) C.visits.push(u.href);
    if (C.old === 404 && u.pathname.endsWith('/carry.html')) return r.fulfill({ status: 404, headers: CORS, body: '' });
    if (opt.light && /\/assets\//.test(f)) return r.fulfill({ status: 200, headers: { ...CORS, 'content-type': T.js }, body: /boot\.js/.test(f) ? 'window.__started=(window.__started||0)+1;' : '' });
    fs.readFile(f, (e, d) => r.fulfill(e ? { status: 404, headers: CORS, body: '' } : { status: 200, headers: { ...CORS, 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }, body: d }).catch(() => {}));
  });
  await c.routeWebSocket(/.*/, (w) => w.close()); /* 联机不在这里测 */
  C.tab = async (url) => { const p = await c.newPage(); p.on('pageerror', (e) => C.errors.push(String(e).slice(0, 300))); if (url) await p.goto(url, { waitUntil: 'commit' }); return p; };
  C.close = () => c.close();
  return C;
}
export const ls = (p) => p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
