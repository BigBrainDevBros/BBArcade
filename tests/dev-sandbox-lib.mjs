/* 给 dev-sandbox.mjs 用的假世界：假账号、假后台、假设备、假标签页。只用 node 自带的东西，不联网。
   网页里跑的是拼好的网站里真正的那些脚本（真的 supabase 库、真的存档代码），只有浏览器和后台是假的。
   设备 = 一份 localStorage；标签页 = 一份 sessionStorage；页面 = 一次加载（刷新就是换一个新的页面）。
   时间走得比真的快 SPEED 倍（按住 3 秒、几秒后自动存、断网重试），不然要等好几分钟。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

export const SPEED = 25;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const game = (seconds) => sleep((seconds * 1000) / SPEED); /* 等“游戏里的”几秒 */
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

const T0 = Date.now();
class FastDate extends Date { constructor(...a) { if (a.length) super(...a); else super(FastDate.now()); } static now() { return Math.round(T0 + (Date.now() - T0) * SPEED); } }

/* ---------- 后台：一个 Supabase（表、函数、登录）+ 《刃影》自己的服务器 ---------- */
export class Server {
  constructor() {
    this.t = { profiles: [], cz_saves: [], cz_players: [], cm_saves: [], cm_board: [], bb_profiles: [], bb_activity: [], bb_friends: [], bb_community_weekly: [], bs_links: [] };
    this.pk = { profiles: 'id', cz_players: 'uid', bb_activity: 'id', bb_friends: 'id', bb_community_weekly: 'week_key' };
    this.wallets = {}; this.xp = {}; this.bs = {}; this.ranks = {}; this.matches = [];
    this.log = []; this.n = 0; this.gate = null;
  }
  stamp() { return new Date(Date.UTC(2026, 11, 25) + ++this.n * 1000).toISOString().replace('Z', '+00:00'); }
  /* 后台里现在是什么样。改动次数不算，只看内容 */
  snap() { return JSON.stringify([this.t, this.wallets, this.xp, this.bs, this.ranks, this.matches]); }
  writes() { return this.log.filter((x) => x.write); }
  handle(url, init) {
    const u = new URL(url), method = (init.method || 'GET').toUpperCase(), h = new Headers(init.headers || {});
    let body = null; try { body = init.body ? JSON.parse(init.body) : null; } catch { body = String(init.body); }
    const bearer = (h.get('authorization') || '').replace(/^Bearer /, '');
    const json = (status, b, type) => ({ status, body: b === undefined ? '' : JSON.stringify(b), type: type || 'application/json' });
    const note = (write) => this.log.push({ method, path: u.pathname, body: clone(body), write, uid: bearer });
    if (/github\.io$/.test(u.host)) return json(404);
    if (/workers\.dev$/.test(u.host)) return this.worker(u, method, body, bearer.replace(/^bs-/, ''), json, note);
    const uid = bearer.split('.')[1] ? JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url')).sub : null;
    if (u.pathname.startsWith('/auth/v1/')) { note(false); return json(200, {}); }
    if (u.pathname.startsWith('/rest/v1/rpc/')) return this.rpc(u.pathname.slice(13), body || {}, uid, json, note);
    const name = u.pathname.replace('/rest/v1/', ''), rows = this.t[name];
    if (!rows) return json(404, { code: 'PGRST205', message: 'no table ' + name });
    const pk = this.pk[name] || 'user_id', hit = (r) => [...u.searchParams].every(([k, v]) => !/^eq\./.test(v) || String(r[k]) === v.slice(3));
    const one = /pgrst\.object/.test(h.get('accept') || ''), want = method === 'GET' || /return=representation/.test(h.get('prefer') || '');
    let out = [];
    if (method === 'GET') out = rows.filter(hit);
    else {
      const own = (r) => r[pk] === uid || !['user_id', 'uid', 'id'].includes(pk);
      note(true);
      if (method === 'PATCH') {
        out = rows.filter((r) => hit(r) && own(r));
        out.forEach((r) => Object.assign(r, clone(body), name === 'cm_saves' ? { updated_at: this.stamp() } : {}));
      } else if (method === 'POST') {
        for (const x of [].concat(body)) {
          const was = rows.find((r) => r[pk] === x[pk]);
          if (was && !/merge-duplicates/.test(h.get('prefer') || '')) return json(409, { code: '23505', message: 'duplicate key' });
          const row = Object.assign(was || {}, clone(x), name === 'cm_saves' ? { updated_at: this.stamp() } : {});
          if (!was) rows.push(row); out.push(row);
        }
      } else if (method === 'DELETE') { out = rows.filter((r) => hit(r) && own(r)); this.t[name] = rows.filter((r) => !out.includes(r)); }
    }
    if (!want) return json(method === 'POST' ? 201 : 204);
    return json(method === 'POST' ? 201 : 200, one ? (out[0] || null) : clone(out));
  }
  rpc(fn, a, uid, json, note) {
    const reads = /^(cz_max_slot|cz_towns|cz_chat_list|cz_mayor_view|cz_mayor_ballot|cz_text_ok|cz_name_ok|cz_post_list|cz_post_sent|cz_town_view|bb_profile_card|bb_leaderboard|bb_merge_list|fo_gifts)$/.test(fn);
    note(!reads && !(fn === 'fo_wallet' && !a.p_carry));
    if (fn === 'bb_record_activity') { const x = (this.xp[uid] = this.xp[uid] || { xp: 0, level: 1 }); x.xp += 25 * (a.p_amount || 1); return json(200, clone(x)); }
    if (fn === 'fo_wallet') { const w = (this.wallets[uid] = this.wallets[uid] || { shells: 0, earned: 0, paints: [], knives: [] }); if (a.p_carry) w.shells += a.p_carry.shells || 0; return json(200, { ok: true, wallet: clone(w) }); }
    if (fn === 'fo_earn') { const w = this.wallets[uid]; w.shells += a.p_amount; w.earned += a.p_amount; return json(200, { ok: true, awarded: a.p_amount, wallet: clone(w) }); }
    /* FaceOff 的段位由服务器算（FaceOff 仓库 tools/rank.sql）。连 fo_rank 也会写：第一次问的时候，服务器照存档建一行 */
    if (/^fo_rank/.test(fn)) {
      const r = (this.ranks[uid] = this.ranks[uid] || { rp: 500, mmr: 1000, peak: 500, placed: 5, shield: 0, floorLosses: 0, games: 10, waiting: 0, last: [] });
      if (fn === 'fo_rank_begin') { const id = 'match-' + ++this.n; this.matches.push({ id, uid, state: 'open' }); return json(200, { ok: true, match: id }); }
      if (fn === 'fo_rank_finish') { const m = this.matches.find((x) => x.id === a.p_match && x.uid === uid), d = a.p_res === 'win' ? 20 : 0; if (!m) return json(200, { ok: false, error: 'match' }); if (m.state === 'open') { m.state = 'done'; r.rp += d; r.peak = Math.max(r.peak, r.rp); r.games++; } return json(200, { ok: true, state: 'done', d, rank: clone(r) }); }
      return json(200, { ok: true, rank: clone(r) });
    }
    return json(200, reads ? [] : { ok: true });
  }
  worker(u, method, body, uid, json, note) {
    const p = u.pathname;
    if (/^\/api\/(login|refresh|logout)$/.test(p)) { note(false); return json(200, { ok: true }); }
    if (method === 'GET') return p === '/api/profile' ? json(200, clone(this.bs[uid] || {})) : json(200, {});
    note(true);
    if (p === '/api/profile') { this.bs[uid] = { profile: clone(body.profile), updatedAt: ++this.n }; return json(200, { ok: true, updatedAt: this.n }); }
    if (p === '/api/register') { this.bs['new-' + ++this.n] = clone(body); return json(200, { uid: 'new-' + this.n, token: 'bs-new-' + this.n, name: body.name }); }
    (this.bs.other = this.bs.other || []).push([p, clone(body)]); return json(200, { ok: true });
  }
}

/* ---------- 浏览器里的存储：和真的一样，只存字符串 ---------- */
class Store {
  constructor(from) { this.m = from ? from.m : new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(String(k)) ? this.m.get(String(k)) : null; }
  setItem(k, v) { this.m.set(String(k), String(v)); }
  removeItem(k) { this.m.delete(String(k)); }
  clear() { this.m.clear(); }
}

/* ---------- 一点点 DOM：够用来画开关面板、点按钮 ---------- */
class El {
  constructor(tag, doc) { this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc; this.childNodes = []; this.parentNode = null; this.attrs = {}; this.style = { setProperty() {}, removeProperty() {} }; this.dataset = {}; this.on = {}; this._t = ''; this.value = ''; this.hidden = false;
    const el = this; this.classList = { contains: (c) => el.className.split(/\s+/).includes(c), add: (...c) => { el.className = [...new Set(el.className.split(/\s+/).concat(c))].join(' ').trim(); }, remove: (...c) => { el.className = el.className.split(/\s+/).filter((x) => !c.includes(x)).join(' '); }, toggle: (c, on) => { const want = on === undefined ? !el.classList.contains(c) : !!on; el.classList[want ? 'add' : 'remove'](c); return want; } }; }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = String(v); }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
  get children() { return this.childNodes; } get firstChild() { return this.childNodes[0] || null; }
  get nextElementSibling() { const a = this.parentNode ? this.parentNode.childNodes : []; return a[a.indexOf(this) + 1] || null; } get nextSibling() { return this.nextElementSibling; }
  get isConnected() { let e = this; while (e.parentNode) e = e.parentNode; return e === this.ownerDocument.documentElement; }
  get textContent() { return this._t + this.childNodes.map((c) => c.textContent).join(''); } set textContent(v) { this.childNodes = []; this._t = String(v); }
  get innerHTML() { return this._t; }
  set innerHTML(html) {
    this.childNodes = []; this._t = ''; let at = this;
    for (const m of String(html).matchAll(/<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/gi)) {
      if (m[1]) { if (at !== this) at = at.parentNode; } else if (m[4]) at._t += m[4].replace(/&amp;/g, '&');
      else { const e = this.ownerDocument.createElement(m[2]); for (const a of m[3].matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) e.setAttribute(a[1], a[2] || ''); at.appendChild(e); if (!/^(input|br|img|path|rect|circle)$/i.test(m[2])) at = e; }
    }
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (/^data-/.test(k)) this.dataset[k.slice(5)] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } removeAttribute(k) { delete this.attrs[k]; } hasAttribute(k) { return k in this.attrs; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); const i = this.childNodes.indexOf(ref); c.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, c); return c; }
  removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; } remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  is(sel) { return sel.split(',').some((s) => { const m = /^([a-z0-9]+)?((?:[#.][\w-]+|\[[\w-]+(?:="[^"]*")?\])*)$/i.exec(s.trim().split(/\s+/).pop()); if (!m || !s.trim()) return false; if (m[1] && m[1].toUpperCase() !== this.tagName) return false; return [...m[2].matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)].every((x) => (x[1] ? this.id === x[1] : x[2] ? this.classList.contains(x[2]) : x[4] === undefined ? x[3] in this.attrs : this.attrs[x[3]] === x[4])); }); }
  matches(s) { return this.is(s); } closest(s) { let e = this; while (e) { if (e.is(s)) return e; e = e.parentNode; } return null; }
  all(out = []) { for (const c of this.childNodes) { out.push(c); c.all(out); } return out; }
  querySelectorAll(s) { return this.all().filter((e) => e.is(s)); } querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); } removeEventListener(t, f) { this.on[t] = (this.on[t] || []).filter((x) => x !== f); }
  fire(type, more) { let e = this, stop = false; const ev = Object.assign({ type, target: this, preventDefault() {}, stopPropagation() { stop = true; } }, more); while (e && !stop) { (e.on[type] || []).slice().forEach((f) => f(ev)); e = e.parentNode; } return ev; }
  click() { this.fire('click'); } focus() {} animate() { return { finished: Promise.resolve(), cancel() {}, onfinish: null }; } getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }
}

/* ---------- 设备、标签页、页面 ---------- */
export class Device {
  constructor(site, server, opts = {}) { this.site = site; this.server = server; this.ls = new Store(); this.mobile = !!opts.mobile; this.offline = false; this.tabs = []; }
  tab(kind, setup) { const t = new Tab(this, kind, setup); this.tabs.push(t); return t; }
}
export class Tab {
  constructor(device, kind, setup) { this.device = device; this.kind = kind; this.setup = setup; this.ss = new Store(); this.page = null; this.loads = 0; }
  async open(search) { this.page = new Page(this, search || ''); this.loads++; await this.page.boot(); return this.page; }
  async reload() { const p = this.page; p.leave(); await sleep(5); return this.open(p.search); }
  async close() { this.page.leave(); this.ss = new Store(); await sleep(8); }
  /* 页面自己要求刷新的话，等它刷新完，返回现在的页面 */
  async settle() { for (let i = 0; i < 40; i++) { await sleep(5); if (this.page.wantReload) { await this.reload(); i = 0; } } return this.page; }
}
const scripts = new Map();
const compile = (file, code) => { const k = file + '\n' + code.length; if (!scripts.has(k)) scripts.set(k, new vm.Script(code, { filename: file })); return scripts.get(k); };

export class Page {
  constructor(tab, search) {
    const self = this, dev = tab.device; Object.assign(this, { tab, dev, search, dead: false, wantReload: false, timers: new Set(), on: {}, errors: [] });
    const track = (make, stop) => (f, ms, ...a) => { if (self.dead) return 0; const id = make(() => { if (!self.dead) f(...a); }, Math.max(0, (ms || 0) / SPEED)); self.timers.add([stop, id]); if (id && typeof id === 'object') { id.n = ++Page.ids; self.byId = self.byId || new Map(); self.byId.set(id.n, [stop, id]); return id.n; } return id; };
    const clear = (n) => { const x = self.byId && self.byId.get(n); if (x) x[0](x[1]); };
    const w = {
      setTimeout: track(setTimeout, clearTimeout), setInterval: track(setInterval, clearInterval), clearTimeout: clear, clearInterval: clear,
      Date: FastDate, queueMicrotask, URL, URLSearchParams, Headers, Request, Response, AbortController, AbortSignal, TextEncoder, TextDecoder, Blob, crypto: crypto.webcrypto, performance, atob, btoa, structuredClone,
      Event: class { constructor(t, o) { this.type = t; Object.assign(this, o); } }, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
      WebSocket: class { constructor(url) { self.dev.server.log.push({ method: 'WS', path: new URL(url).pathname, write: /\/api\/world/.test(url) }); this.readyState = 0; } send() {} close() {} addEventListener() {} removeEventListener() {} },
      MutationObserver: class { observe() {} disconnect() {} },
      navigator: { userAgent: dev.mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' : 'Mozilla/5.0 (Macintosh)', language: 'zh-CN', get onLine() { return !dev.offline; }, sendBeacon: (url, b) => { b && b.text ? b.text().then((t) => self.net(String(url), { method: 'POST', body: t, keepalive: true }).catch(() => {})) : self.net(String(url), { method: 'POST', body: b, keepalive: true }).catch(() => {}); return true; } },
      location: { href: 'https://bbarcade.fun/' + tab.kind + '/' + search, origin: 'https://bbarcade.fun', protocol: 'https:', hostname: 'bbarcade.fun', host: 'bbarcade.fun', pathname: '/' + tab.kind + '/', search, hash: '', reload() { self.wantReload = true; }, replace() {}, assign() {} },
      matchMedia: (q) => ({ matches: dev.mobile && /coarse/.test(q), addEventListener() {}, addListener() {} }), requestAnimationFrame: (f) => w.setTimeout(f, 16), innerWidth: 1280, innerHeight: 800, getComputedStyle: () => ({ getPropertyValue: () => '' }),
      addEventListener: (t, f) => { (self.on[t] = self.on[t] || []).push(f); }, removeEventListener: (t, f) => { self.on[t] = (self.on[t] || []).filter((x) => x !== f); }, dispatchEvent: (ev) => { self.fire(ev.type, ev); return true; },
      console: { log() {}, info() {}, debug() {}, warn() {}, error: (...a) => self.errors.push(a.map((x) => (x && x.stack) || String(x)).join(' ')) },
      fetch: (input, init) => self.net(typeof input === 'string' ? input : input.url || String(input), init || {}),
    };
    /* 存储和真浏览器一样是 window 上可以重新定义的属性；每个页面有自己的 Storage（hub-link.js 会改它的 prototype） */
    class Storage extends Store { getItem(k) { return super.getItem(k); } setItem(k, v) { super.setItem(k, v); } removeItem(k) { super.removeItem(k); } }
    const ls = (this.realLs = new Storage(dev.ls)), ss = new Storage(tab.ss); w.Storage = Storage;
    Object.defineProperty(w, 'localStorage', { configurable: true, enumerable: true, get: () => ls });
    Object.defineProperty(w, 'sessionStorage', { configurable: true, enumerable: true, get: () => ss });
    const doc = { readyState: 'complete', hidden: false, visibilityState: 'visible', title: '', activeElement: null, cookie: '', on: {}, addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }, removeEventListener() {}, dispatchEvent() {}, createElement: (t) => new El(t, doc), createElementNS: (n, t) => new El(t, doc), createTextNode: (t) => { const e = new El('#text', doc); e._t = t; return e; }, getElementById: (id) => doc.documentElement.querySelector('#' + id), querySelector: (s) => doc.documentElement.querySelector(s), querySelectorAll: (s) => doc.documentElement.querySelectorAll(s) };
    doc.documentElement = new El('html', doc); doc.head = doc.documentElement.appendChild(new El('head', doc)); doc.body = doc.documentElement.appendChild(new El('body', doc)); doc.documentElement.lang = 'zh-Hans';
    if (tab.kind === '') { const b = new El('i', doc); b.id = 'mark-brain'; doc.body.appendChild(b); }
    w.document = doc; w.window = w.self = w.globalThis = w; w.parent = w.top = w;
    this.w = vm.createContext(w); this.doc = doc;
  }
  /* 请求：断网就失败；页面关掉以后，没带 keepalive 的请求当作没发出去 */
  async net(url, init) {
    const full = new URL(url, 'https://bbarcade.fun/').href;
    if (init.signal && init.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    if (this.dev.offline) { await sleep(1); throw new TypeError('Failed to fetch'); }
    await sleep(1); if (this.dead && !init.keepalive) return new Promise(() => {});
    const gate = this.dev.server.gate; if (gate) await gate(full, init, this);
    const r = new URL(full).host === 'bbarcade.fun' ? { status: 200, body: '{}', type: 'application/json' } : this.dev.server.handle(full, init);
    await sleep(1); if (this.dead) return new Promise(() => {});
    return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: { 'content-type': r.type } });
  }
  run(rel, code) { compile(rel, code === undefined ? fs.readFileSync(path.join(this.dev.site, rel), 'utf8') : code).runInContext(this.w); }
  async boot() { await this.tab.setup(this); }
  fire(type, ev) { ev = Object.assign(ev || {}, { type }); (this.on[type] || []).slice().forEach((f) => { try { f(ev); } catch (e) { this.errors.push(e.stack); } }); }
  hide(on) { this.doc.hidden = on; this.doc.visibilityState = on ? 'hidden' : 'visible'; (this.doc.on.visibilitychange || []).forEach((f) => f({ type: 'visibilitychange' })); this.fire('visibilitychange'); }
  leave() { if (this.dead) return; this.hide(true); this.fire('pagehide', { persisted: false }); this.dead = true; for (const [stop, id] of this.timers) stop(id); }
  /* 按住左上角（主站是大脑图标）3 秒 */
  async hold() { const brain = this.doc.getElementById('mark-brain'); const at = { target: brain || this.doc.body, clientX: 20, clientY: 20, preventDefault() {} }; this.fire('pointerdown', Object.assign({}, at)); await sleep(3000 / SPEED + 30); this.fire('pointerup', Object.assign({}, at)); }
  button(sel) { return this.doc.querySelector(sel); }
}
Page.ids = 0;

/* 打开 / 关掉测试模式，像玩家那样做：按住 3 秒，跳出面板就点里面的按钮 */
export async function turnOn(tab) {
  await tab.page.hold(); const b = tab.page.button('[data-act="sandbox"]'); if (b) b.click();
  const p = await tab.settle(); if (!p.w.BB.dev.isAuthorized()) throw new Error('测试模式没打开'); return p;
}
export async function turnOff(tab) { tab.page.w.BB.dev.revoke(); const p = await tab.settle(); if (p.w.BB.dev.isAuthorized()) throw new Error('测试模式没关掉'); return p; }

/* ---------- 账号 ---------- */
export const user = (n) => { const id = '00000000-0000-4000-8000-00000000000' + n, exp = Math.floor(Date.now() / 1000) + 360000, name = '玩家' + n; const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); return { id, name, session: { access_token: b({ alg: 'none' }) + '.' + b({ sub: id, exp }) + '.x', refresh_token: 'r' + n, token_type: 'bearer', expires_in: 360000, expires_at: exp, user: { id, aud: 'authenticated', email: 'p' + n + '@x', user_metadata: { username: name } } } }; };
export function signIn(device, u) { device.ls.setItem('bb.auth', JSON.stringify(u.session)); }

/* 从拼好的《对枪》资源包里取出原来的脚本 */
export function faceoffFiles(site) {
  const w = { __FO_B: [] }, dir = path.join(site, 'faceoff/assets'), out = {};
  for (const f of fs.readdirSync(dir).filter((x) => /^pack-.*\.js$/.test(x)).sort()) new Function('window', fs.readFileSync(path.join(dir, f), 'utf8'))(w);
  for (const [file, , zip, , b64] of w.__FO_B) if (/^assets\/meta\/.*\.js$/.test(file)) { const b = Buffer.from(b64, 'base64'); out[path.basename(file, '.js')] = (zip ? zlib.inflateRawSync(b) : b).toString('utf8'); }
  return out;
}
/* 《刃影》整个游戏都在一页里，云存档是其中单独的一段 */
export function bladeCloud(site) {
  const h = fs.readFileSync(path.join(site, 'bladeshadow/index.html'), 'utf8'), at = h.indexOf('window.CloudSave = {'), from = h.lastIndexOf('<script>', at) + 8;
  if (at < 0) throw new Error('bladeshadow/index.html 里找不到云存档'); return h.slice(from, h.indexOf('</script>', at));
}
/* 页面里那些 <script> 按什么顺序跑：返回某几个脚本在页面里的先后 */
export function order(site, rel, marks) { const h = fs.readFileSync(path.join(site, rel), 'utf8'); return marks.map((m) => h.indexOf(m)); }
