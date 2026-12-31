/* 只开《扎啤小镇》的世界，不开界面，也不用 jsdom：真的 game.js、world/index.js、input.js、combat.js、chop.js、rules，网页那一层是下面几十行假的。
   画布用 @napi-rs/canvas，显卡那一层换成空的，钟是假的，一帧一帧推着走。要看界面（提示条、面板）的测试用 zhapiville-page.mjs。
   const page = await openWorld({ GAME, modules, save, now, wire, scene });  一个进程只能开一个。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* ---- 假的网页：只有世界用得到的那几样 ---- */
class Target {
  constructor() { this.__l = new Map(); }
  addEventListener(n, f) { if (!this.__l.has(n)) this.__l.set(n, new Set()); this.__l.get(n).add(f); }
  removeEventListener(n, f) { const s = this.__l.get(n); if (s) s.delete(f); }
  dispatchEvent(e) { if (!e.target) e.target = this; for (const f of [...(this.__l.get(e.type) || [])]) f.call(this, e); if (e.bubbles && this.__up) this.__up.dispatchEvent(e); return true; }
}
class El extends Target {
  constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.style = { setProperty() {} }; this.dataset = {}; this.children = []; this.className = this.id = this.textContent = this.innerHTML = '';
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  setAttribute() {} removeAttribute() {} getAttribute() { return null; } remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; } append(...l) { for (const c of l) this.appendChild(c); }
  insertBefore(c) { return this.appendChild(c); } removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
  querySelector() { return null; } querySelectorAll() { return []; } getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 800, right: 1280, bottom: 800 }; }
}

export default async function openWorld({ GAME, modules, save, now, wire, scene = 'town' }) {
  const nc = createRequire(path.join(modules, 'x.js'))('@napi-rs/canvas');
  const problems = [], later = setImmediate, flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => later(r)); };
  globalThis.__NoGL = class { constructor() { this.info = {}; } setPixelRatio() {} setClearColor() {} setSize() {} render() {} };
  const gfxUrl = pathToFileURL(path.join(GAME, 'src', 'engine', 'gfx.js')).href;
  registerHooks({ load(url, ctx, next) { if (url !== gfxUrl) return next(url, ctx); return { format: 'module', shortCircuit: true, source: fs.readFileSync(fileURLToPath(url), 'utf8').replace('new THREE.WebGLRenderer(', 'new globalThis.__NoGL(') }; } });

  let T = now, tid = 1; const t0 = T, timers = new Map(), rafs = new Map(), byId = new Map();
  const canvas = () => { const c = nc.createCanvas(16, 16), t = new El('canvas'); for (const k of ['style', 'dataset', 'classList', 'children', '__l']) c[k] = t[k]; for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent', 'setAttribute', 'appendChild', 'remove', 'getBoundingClientRect']) c[k] = El.prototype[k]; c.className = c.id = ''; c.tagName = 'CANVAS';
    const get = c.getContext.bind(c); c.getContext = (kind, o) => { if (kind !== '2d') return null; const g = get('2d', o); if (!g.__w) { g.__w = 1; const d = g.drawImage.bind(g); g.drawImage = (im, ...a) => d(im.__n || im, ...a); } return g; }; return c; };
  const win = new Target(), doc = new Target(), make = (tag) => (tag === 'canvas' ? canvas() : new El(tag));
  doc.hidden = false; doc.createElement = make; doc.body = new El('body'); doc.body.__up = win; doc.activeElement = doc.body; doc.head = new El('head'); doc.documentElement = new El('html');
  doc.getElementById = (id) => byId.get(id) || null; doc.querySelector = () => null; doc.querySelectorAll = () => [];
  for (const id of ['game', 'labels', 'signs', 'snow', 'glow', 'fade', 'tint']) { const e = make(id === 'game' || id === 'snow' ? 'canvas' : 'div'); e.id = id; byId.set(id, e); doc.body.appendChild(e); }
  byId.get('game').__up = win;
  const mem = new Map([['town.save.v1', JSON.stringify(save)]]), storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
  const fileOf = (u) => (u.startsWith('file:') ? fileURLToPath(u.split('?')[0]) : path.join(GAME, u));
  class Img { set src(u) { this._s = u; nc.loadImage(fs.readFileSync(fileOf(u))).then((n) => { this.__n = n; this.width = this.naturalWidth = n.width; this.height = this.naturalHeight = n.height; this.complete = true; if (this.onload) this.onload(); }, (e) => { problems.push('图 ' + u); if (this.onerror) this.onerror(e); }); } get src() { return this._s; } decode() { return Promise.resolve(); } }
  class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }
  const every = (fn, ms, a, loop) => { const id = tid++; ms = Math.max(loop ? 1 : 0, +ms || 0); timers.set(id, { id, at: T + ms, every: loop ? ms : 0, fn, a }); return id; };
  const give = {
    window: win, document: doc, self: win, location: { href: 'https://bbarcade.invalid/zhapiville/', search: '', hash: '', pathname: '/zhapiville/' }, navigator: { language: 'zh-CN', userAgent: 'node', maxTouchPoints: 0 }, localStorage: storage, Image: Img, ImageData: nc.ImageData, Date: FDate, performance: { now: () => T - t0 },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    setTimeout: (fn, ms, ...a) => every(fn, ms, a), setInterval: (fn, ms, ...a) => every(fn, ms, a, true), clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => { const id = tid++; rafs.set(id, fn); return id; }, cancelAnimationFrame: (id) => rafs.delete(id), matchMedia: (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }),
    fetch: async (u) => { const f = fileOf(String(u)); return fs.existsSync(f) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) } : { ok: false, status: 404, json: async () => null }; },
  };
  for (const [k, v] of Object.entries(give)) { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); if (k !== 'window') win[k] = v; }
  console.error = (...a) => problems.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 400));
  { const warn = console.warn; console.warn = (...a) => { if (/出错|没开/.test(String(a[0]))) problems.push(String(a[0])); else warn(...a); }; }
  new Function('window', fs.readFileSync(path.join(GAME, 'town-config.js'), 'utf8'))(win);

  /** 推着走 ms 毫秒，一帧 dt 毫秒；each 每一帧之后叫一次，回 true 就停 */
  async function go(ms, dt = 16, each) {
    for (const end = T + ms; T < end;) {
      T = Math.min(end, T + dt);
      for (const t of [...timers.values()].filter((x) => x.at <= T).sort((a, b) => a.at - b.at || a.id - b.id)) { if (!timers.has(t.id)) continue; if (t.every) t.at = T + t.every; else timers.delete(t.id); try { t.fn(...t.a); } catch (e) { problems.push(e.stack); } }
      const l = [...rafs.values()]; rafs.clear(); for (const f of l) try { f(T - t0); } catch (e) { problems.push(e.stack); }
      await new Promise((r) => later(r));
      if (each && each()) break;
    }
    await flush(2);
  }
  const key = (code, down = true) => { const e = { type: down ? 'keydown' : 'keyup', code, key: code.replace(/^Key/, '').toLowerCase(), shiftKey: false, bubbles: true, preventDefault() {}, target: null }; doc.body.dispatchEvent(e); };
  const ptr = (type, q, o = {}) => byId.get('game').dispatchEvent({ type, bubbles: true, clientX: q.x, clientY: q.y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, preventDefault() {}, target: null, ...o });

  const toasts = [], ui = new Proxy({ isOpen: () => false, toast: (t) => { toasts.push(t); }, floatText() {} }, { get: (o, k) => (k in o ? o[k] : undefined) });
  const src = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
  const { createGame } = await src('game.js'), { createWorld } = await src('world/index.js');
  const game = await createGame({ mode: 'local', storage }); game.ui = ui; if (wire) wire(game);
  let w = null; createWorld(game, { canvas: byId.get('game'), scene }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16); }
  if (!w) throw new Error('镇子开不起来：' + problems.join(' | '));
  game.world = w; w.start(); game.emit('ready'); await go(1500);
  w.gfx.toWorld = (x, y) => ({ x, y });          /* 鼠标坐标直接当世界坐标 */
  return { game, w, go, key, ptr, flush, problems, toasts, src, time: () => T };
}
