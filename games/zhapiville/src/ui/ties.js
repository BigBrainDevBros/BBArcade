/* 交情：一本相册，和谁来往过就有一张和谁的合影（面板 bonds，在“邻居”那一页里）。数字来自 game.backend.folk（net/ties.js）。
     合影    两个人现在的样子，站在这一级的地方：院门口 → 河边长椅 → 广场 → 夜里的码头，越熟站得越近
     心      左半是我，右半是 TA；谁动过手，谁那半就红
     小章    一天一枚，画着那天做了什么；金边 = 那天两个人都动了手；带小心的那格盖上就熟一级
   刚多了一枚：上面冒一条，章“啪”地盖上去。熟了一级：咔嚓一声弹出合影。都不是面板，自己走，不挡走路；
   一进来补上的旧账只弹最熟的那一张，别的在“交情”签上亮红点。 */
import { h, openPanel, avatar, useCss, uiIcon, tooltip, sfx, currentPanel, iconButton, uiRoot, emptyState } from './core.js';
import { sheet2d, reduceMotion } from './sheet2d.js';
import { visit } from './folk.js';
import { KIND, TIE_AT, TIE_NAME } from '../net/ties.js';

const SLOTS = TIE_AT[TIE_AT.length - 1], GAP = [0, 46, 38, 28, 21], FOOT = 63, W = 120, H = 72;
const BOOT_MS = 12000;                    /* 刚进来这么久以内：信箱、留言本在补账，先攒着 */
const WHAT = [['bell', '一起敲过钟', '', KIND.bell, KIND.bell], ['hello', '互相打了招呼', '', KIND.hello, KIND.hello], ['sign', 'TA 来留过言', '我去留过言', KIND.signIn, KIND.signOut], ['note', 'TA 塞来字条', '我塞了字条', KIND.noteIn, KIND.noteOut], ['water', 'TA 帮我浇水', '我帮 TA 浇水', KIND.waterIn, KIND.waterOut]];
const IN = KIND.waterIn | KIND.noteIn | KIND.signIn, OUT = KIND.waterOut | KIND.noteOut | KIND.signOut, TWO = KIND.bell | KIND.hello;

export default function register(ui, game) {
  useCss('tn-ties-css', new URL('./panels-ties.css', import.meta.url).href);
  const F = () => game.backend.folk, art = () => sheet2d('ties'), u = (n) => 'calc(' + n + ' * var(--u))';

  /** 叫 TA 什么：写过备注的用备注（备注那一块还没上的时候就是真名） */
  const nameOf = (m) => { const R = game.backend.remarks, t = R && R.of ? R.of(m.uid) : ''; return t || m.name; };

  /** 图集里的一帧；名字可以以后换（el.set） */
  function cel(name, w, ht, cls) {
    const cv = h('canvas', { class: ['tn-ti-c', cls], width: w, height: ht, 'aria-hidden': 'true', style: { width: u(w), height: u(ht) } }), g = cv.getContext('2d');
    cv.set = (n) => { cv.dataset.f = n; art().then((S) => { if (cv.dataset.f !== n) return; g.clearRect(0, 0, w, ht); S.draw(g, n, 0, 0); }); return cv; };
    return cv.set(name);
  }
  /** 合影：背景 + 两个人。lv 是第几级 */
  function photo(m, lv) {
    const cv = h('canvas', { class: 'tn-ti-photo', width: W, height: H, role: 'img', 'aria-label': '我和' + m.name + '的合影' }), g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    const man = (look, x, frame, flip) => {
      let sp = null; try { sp = look && game.world && game.world.charSprite ? game.world.charSprite(look, frame) : null; } catch (e) { sp = null; }
      if (!sp) return;
      g.fillStyle = 'rgba(30,22,40,.28)'; g.fillRect(x - 7, FOOT - 1, 14, 2); g.fillRect(x - 5, FOOT - 2, 10, 4);
      if (flip) { g.save(); g.translate(x, 0); g.scale(-1, 1); g.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, -Math.floor(sp.w / 2), FOOT + 1 - sp.h, sp.w, sp.h); g.restore(); }
      else g.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, x - Math.floor(sp.w / 2), FOOT + 1 - sp.h, sp.w, sp.h);
    };
    art().then((S) => {
      S.draw(g, 'scene_' + lv, 0, 0);
      const d = GAP[lv] / 2, side = lv === 1;                    /* 刚认识：侧着身互相看；熟了一起看镜头 */
      man((game.state || {}).look, W / 2 - d, side ? 'idle_side_0' : 'idle_down_0'); man(m.look, W / 2 + d, side ? 'idle_side_0' : 'idle_down_0', side);
    });
    return cv;
  }
  const main = (b) => WHAT.find((w) => b & (w[3] | w[4]));
  const both = (b) => !!(b & TWO) || !!(b & IN && b & OUT);
  const told = (b) => WHAT.flatMap((w) => (w[2] ? [b & w[3] ? w[1] : '', b & w[4] ? w[2] : ''] : [b & w[3] ? w[1] : ''])).filter(Boolean).join('，');
  /** 一排十二格。满了以后只摆最近的十二天 */
  function row(t, tips) {
    const days = t.days.slice(-SLOTS), el = h('div', { class: 'tn-ti-row', role: 'img', 'aria-label': '来往过 ' + t.n + ' 天' });
    for (let i = 0; i < SLOTS; i++) {
      const d = days[i], c = d ? cel((both(d[1]) ? 'seal2_' : 'seal_') + main(d[1])[0], 9, 9, 'on') : cel(TIE_AT.includes(i + 1) ? 'hole_up' : 'hole', 9, 9);
      if (tips && d) tooltip(c, told(d[1])); else if (tips && TIE_AT.includes(i + 1)) tooltip(c, TIE_NAME[TIE_AT.indexOf(i + 1) + 1]);
      el.appendChild(c);
    }
    return el;
  }
  const love = (t) => { const c = cel('love_' + (t.me ? 1 : 0) + (t.ta ? 1 : 0), 15, 14, 'tn-ti-love'); return c; };
  /** 一张相纸 */
  function card(m, o = {}) {
    const lv = Math.max(1, m.lv), pic = photo(m, lv), lo = love(m);
    if (o.tips) tooltip(lo, m.me && m.ta ? '有来有往' : m.me ? '还没等到 TA 的' : '还没回 TA');
    const el = h('article', { class: ['tn-ti-card', 'lv' + lv, o.tips && m.lv > m.seen && 'new'] }, cel('frame', 130, 117, 'tn-ti-bg'), o.go ? h('button', { type: 'button', class: 'tn-ti-pic', 'aria-label': '去' + m.name + '家', dataset: { key: 'tie:' + m.uid }, onClick: o.go }, pic, h('span', { class: 'tn-ti-go' }, uiIcon('door'))) : h('div', { class: 'tn-ti-pic' }, pic),
      h('span', { class: 'tn-ti-tape' }, cel('tape', 26, 8), h('b', null, TIE_NAME[lv])),
      h('div', { class: 'tn-ti-cap' }, h('span', { class: ['tn-ti-dot', m.online && 'on'] }), h('b', { class: 'tn-ti-name' }, nameOf(m))), lo, o.side || null, row(m, o.tips));
    return el;
  }

  // ---------------------------------------------------------------- 相册
  let list = null, asking = 0;
  async function load() {
    const n = ++asking; let l = null;
    try { l = await F().list(); } catch (e) { l = null; }
    if (n !== asking) return; list = l || list || [];
    const p = currentPanel(); if (p && p.name === 'bonds') p.rerender();
  }
  function render(body) {
    if (!list) { body.appendChild(h('div', { class: 'tn-ti-wait', 'aria-label': '在翻相册' }, cel('frame', 130, 117))); return; }
    if (!list.length) {
      const how = h('div', { class: 'tn-ti-how' }, WHAT.map((w) => { const c = h('span', null, cel('seal_' + w[0], 9, 9)); tooltip(c, { bell: '一起敲钟', hello: '走近互相打个招呼', sign: '去 TA 家留言', note: '往 TA 信箱塞字条', water: '帮 TA 浇水' }[w[0]]); return c; }));
      body.appendChild(h('div', { class: 'tn-ti-none' }, h('div', { class: 'tn-ti-blank' }, cel('frame', 130, 117), h('div', { class: 'tn-ti-pic' }, cel('scene_1', W, H, 'dim')), h('b', null, '?')), how)); return;
    }
    const grid = h('div', { class: 'tn-ti-grid' });
    for (const m of list) {
      const t = { ...F().tie(m.uid), ...m };
      const pen = iconButton({ icon: 'pix:letter', title: '塞字条', class: 'tn-ti-pen', onClick: () => { ui.close(); ui.post.write(m, m.town || game.state.town); } });
      grid.appendChild(card(t, { tips: true, go: () => visit(game, m), side: ui.post && game.backend.post && game.backend.post.on ? pen : null }));
    }
    body.appendChild(grid);
  }
  ui.registerPanel('bonds', () => {
    const p = openPanel({ name: 'bonds', title: '交情', icon: 'heart', width: 296, cls: 'tn-v-ties', render, onClose: () => { for (const id of F().fresh()) F().saw(id); } });
    load(); return p;
  });
  if (ui.book) ui.book.sub('near', { panel: 'bonds', label: '交情', icon: 'heart', order: 20, need: () => { const f = F(); return !!(f && f.fresh && f.fresh().length); } });

  /* 邻居那一页每一行后面：几级就是什么样的小心 */
  if (ui.people) ui.people.extra((m) => {
    const t = F().tie(m.uid); if (!t.lv) return null;
    const e = h('span', { class: 'tn-ti-mark', role: 'img', 'aria-label': t.name }, cel('heart_' + (t.me ? 1 : 0) + (t.ta ? 1 : 0), 9, 9), h('b', { class: 'tn-num' }, t.name)); return e;
  });

  // ---------------------------------------------------------------- 冒出来的那两样
  const born = Date.now();
  let q = [], box = null, busy = false, hold = 0, booted = false;
  /* 封面、剧情、守家门的时候都不冒（那两样各自在 html 上挂着自己的牌子） */
  const taken = () => /\btn-(title|story|rush)-on\b/.test(document.documentElement.className) || (ui.story && ui.story.playing && ui.story.playing()) || (ui.rush && ui.rush.playing && ui.rush.playing());
  const quiet = () => busy || Date.now() < hold || currentPanel() || !game.world || document.hidden || uiRoot().classList.contains('tn-fresh') || taken();
  const push = (uid, kind) => { q = q.filter((x) => x.uid !== uid || (x.kind === 'photo' && kind === 'stamp')); if (!q.some((x) => x.uid === uid)) q.push({ uid, kind }); if (q.length > 6) q.shift(); };
  function heard(uid, e = {}) {
    if (booted) { if (e.up) push(uid, 'photo'); else if (e.day && F().tie(uid).n <= SLOTS) push(uid, 'stamp'); }
    const p = currentPanel(); if (p && p.name === 'bonds') load();
  }
  function boot() {
    booted = true;
    const f = F().fresh().map((uid) => ({ uid, ...F().tie(uid) })).sort((a, b) => b.lv - a.lv || b.n - a.n);
    if (f.length) push(f[0].uid, 'photo');
  }
  async function next() {
    if (!booted && Date.now() - born > BOOT_MS && game.state) boot();
    if (!q.length || quiet()) return;
    busy = true; const job = q.shift();
    try {
      const m = ((await F().list()) || []).find((x) => x.uid === job.uid);
      if (m && !currentPanel()) await (job.kind === 'photo' ? showPhoto(m) : showStamp(m));
    } catch (e) { /* 没连上：这一次就不弹了，相册里有 */ } finally { busy = false; }
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function put(el, ms) {
    if (box) box.remove(); box = el; uiRoot().appendChild(el);
    await wait(ms); el.classList.add('out'); await wait(220); el.remove(); if (box === el) box = null;
  }
  function showPhoto(m) {
    const el = h('button', { type: 'button', class: ['tn-ti-pop', 'lv' + m.lv, reduceMotion() && 'calm'], 'aria-label': '和' + m.name + '：' + m.name + TIE_NAME[m.lv] }, card(m), h('i', { class: 'tn-ti-flash' }));
    el.addEventListener('click', () => { el.remove(); ui.open('bonds'); });
    sfx('shutter'); F().saw(m.uid);
    return put(el, 4200);
  }
  function showStamp(m) {
    const el = h('div', { class: ['tn-ti-strip', reduceMotion() && 'calm'], role: 'status', 'aria-label': '和' + m.name + '来往 ' + m.n + ' 天' }, avatar(m.look, { w: 18, h: 16 }), h('div', null, h('b', null, nameOf(m)), row(m)));
    const on = el.querySelectorAll('.tn-ti-c.on'); if (on.length) on[on.length - 1].classList.add('thunk');
    setTimeout(() => sfx('stamp'), 260);
    return put(el, 2600);
  }
  if (F() && F().onChange) {
    F().onChange(heard);
    game.on('party', (e) => { if (e.type === 'end') hold = Date.now() + 9000; else if (e.type === 'ring') hold = Date.now() + 100000; });   /* 敲钟的时候、领奖台上，先别抢 */
    setInterval(next, 700);
  }
  ui.ties = { next, boot, heard };
}
