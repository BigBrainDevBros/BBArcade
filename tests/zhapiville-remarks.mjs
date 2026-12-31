#!/usr/bin/env node
/* 《扎啤小镇》给别的玩家写备注（net/remarks.js、ui/remark.js、ui/social.js）。
   用法：node tests/zhapiville-remarks.mjs <游戏文件夹或网站文件夹>        不用装任何包
   前半：真的 local.js + town-live.js 在假 Supabase（fake-cz-db.js）上跑，两个玩家，查改名、换设备、合并账号、老存档，和“备注有没有漏给别人”。
   后半：一个很小的假 DOM（只有造节点、听事件），点笔、写、存、改、删、按 Esc。它不排版，画面长什么样这里看不出来。
   数据库那一段（cz_tags_moved、bb_merge_cz）在 tests/zhapiville-remarks.sql。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-remarks.mjs <游戏文件夹或网站文件夹>'); process.exit(2); }
const HERE = path.dirname(fileURLToPath(import.meta.url)), GIVEN = path.resolve(process.argv[2]);
/* 自动上线给的是整个网站的文件夹，自己跑常给游戏文件夹，两样都认 */
const GAME = !fs.existsSync(path.join(GIVEN, 'src')) && fs.existsSync(path.join(GIVEN, 'zhapiville/src')) ? path.join(GIVEN, 'zhapiville') : GIVEN, mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('unhandledRejection', (e) => ok(false, '没人接的错：' + (e && e.stack)));

const { cleanTag, goodTags, createRemarks, both, TAG_MAX, TAG_KEEP } = await mod('net/remarks.js');
console.log('一条备注');
ok(cleanTag('  同桌\n小王  ') === '同桌 小王' && cleanTag('a\u200b\u202eb\u0007') === 'a b', '换行、看不见的字、倒着写的符号都变成空格');
ok([...cleanTag('😀'.repeat(40))].length === TAG_MAX && cleanTag('一二三四五六七八九十一二三四') === '一二三四五六七八九十一二', '最多 ' + TAG_MAX + ' 个字，表情不会被切成半个');
ok([null, undefined, 3, {}, ['a'], '   '].every((v) => cleanTag(v) === ''), '不是字的、全是空格的：当没写');
ok(both('同桌', 'Ann') === '同桌（Ann）' && both('', 'Ann') === 'Ann', '备注（真名）；没写过就是真名');
{
  const bad = goodTags(JSON.parse('{"__proto__":{"t":"x"},"a b":{"t":"x"},"u1":{"t":"好"},"u2":{"t":""},"u3":null,"u4":{"t":5},"u5":"x"}'));
  ok(Object.keys(bad).join() === 'u1' && ({}).t === undefined && [null, [], 'x', 5].every((v) => !Object.keys(goodTags(v)).length), '坏的存档：留下好的那条，别的丢掉，不出错');
  let soc = {}, t = 0, saves = 0; const r = createRemarks({ soc: () => soc, save: () => saves++, now: () => ++t });
  for (let i = 0; i < TAG_KEEP + 5; i++) r.set('u' + i, '第' + i);
  ok(Object.keys(soc.tags).length === TAG_KEEP && r.of('u0') === '' && r.of('u5') === '第5' && r.of('u' + (TAG_KEEP + 4)) !== '', '最多给 ' + TAG_KEEP + ' 个人写，满了忘掉最早的');
  const n = saves; r.set('u9', '第9'); ok(saves === n, '没改字就不存');
  ok(r.set('__proto__', 'x') === '' && r.set('', 'x') === '' && r.set(null, 'x') === '' && r.of('constructor') === '' && r.of('toString') === '', '奇怪的号写不进去，也读不出东西');
}

// ------------------------------------------------------------------ 两个玩家
const U = (n) => 'c0ffee00-0000-4000-8000-' + String(n).padStart(12, '0');
const box = (from) => { const m = new Map(from || []); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] || null, get length() { return m.size; }, all: () => [...m] }; };
const { createLocal } = await mod('net/local.js');
const S = FakeCz.createState({ users: {}, meter: {} });
let moved = null; const sent = [];                       /* moved：cz_tags_moved 回什么；null = 库里还没有这个函数 */
/** 登录进来。盯着这个人往外发的每一样东西：写表、调函数、广播、在场 */
async function login(uid, name, storage) {
  S.users[uid] = true;
  const real = FakeCz.client(S, () => uid), spy = (o, tag) => new Proxy(o, { get(t, k) { const v = t[k]; if (typeof v !== 'function') return v; return (...a) => { if (['insert', 'upsert', 'update', 'send', 'track', 'rpc', 'eq', 'in', 'ilike'].includes(k)) { try { sent.push(uid + ' ' + k + ' ' + JSON.stringify(a)); } catch (e) { /* 传的是函数 */ } } const r = v.apply(t, a); return r && typeof r === 'object' && !(r instanceof Promise) && typeof r.then !== 'function' ? spy(r) : r && typeof r.then === 'function' && !(r instanceof Promise) ? spy(r) : r === t ? spy(t) : r; }; } });
  const client = { from: (t) => spy(real.from(t)), channel: (...a) => spy(real.channel(...a)), removeChannel: (c) => real.removeChannel(c),
    rpc: (fn, a) => { sent.push(uid + ' rpc ' + fn + ' ' + JSON.stringify(a)); return fn === 'cz_tags_moved' ? Promise.resolve(moved ? { data: moved, error: null } : { data: null, error: { code: 'PGRST202', message: 'no function' } }) : real.rpc(fn, a); } };
  const b = createLocal({ storage, tickMs: 0, live: { client, uid } });
  await b.ready; await b._settle(); await nap(40);
  if (b.state.name !== name) await b.act({ type: 'set_name', name });
  await b._settle(); await nap(40);
  return b;
}
console.log('两个玩家，真的存档');
const boxA = box(), boxB = box(), SECRET = '备注暗号甲';
const A = await login(U(1), '阿甲', boxA), B = await login(U(2), '阿乙', boxB);
const socOf = (s) => JSON.parse(s.getItem('town.social.v1') || '{}');
ok(!('tags' in socOf(boxA)) && A.remarks.of(U(2)) === '', '没写过：存档里不多一栏');
let told = 0; A.remarks.onChange(() => told++);
ok(A.remarks.set(U(2), SECRET) === SECRET && socOf(boxA).tags[U(2)].t === SECRET && told === 1, '写一条：马上进自己的存档');
await A.act({ type: 'set_name', name: '阿甲甲' }); await A._settle();
if (A.chat && A.chat.send) { try { await A.chat.send('town', '大家好'); } catch (e) { /* 冷却 */ } }
if (A.notes && A.notes.post) { try { await A.notes.post('今天天气不错'); } catch (e) { /* 冷却 */ } }
if (A.presence) { try { A.presence.join('town:T1', { name: '阿甲', look: {} }); A.presence.update({ x: 1, y: 1, dir: 'down', anim: 'idle' }); } catch (e) { /* 没有 */ } }
S.tables.cz_players.find((p) => p.uid === U(2)).name = '阿乙'; ok((await A.friends.add('阿乙')).ok && sent.some((x) => x.includes('cz_chat_send')), '（说了话、贴了条、走了路、加了好友）');
await nap(300);
ok(sent.length > 5, '（这段时间一共往外发了 ' + sent.length + ' 样东西）');
ok(!sent.some((x) => x.includes(SECRET)) && !JSON.stringify(S.tables).includes(SECRET) && !JSON.stringify(Object.values(S.rooms || {}).map((r) => r.presence)).includes(SECRET), '哪一样里都没有备注的字：写表、函数、广播、在场');
ok(B.remarks.of(U(1)) === '' && B.remarks.of(U(2)) === '' && !JSON.stringify(boxB.all()).includes(SECRET), '对方那边什么也没有');

console.log('改名、换设备、合并账号');
S.tables.cz_players.find((p) => p.uid === U(2)).name = '改了名的乙';
const row = (await A.town.members()).find((m) => m.uid === U(2));
ok(row && row.name === '改了名的乙' && A.remarks.of(row.uid) === SECRET, '对方改了名：备注还在 TA 身上');
const A2 = await login(U(1), '阿甲', box(boxA.all()));
ok(A2.remarks.of(U(2)) === SECRET, '同一份云存档在另一台设备上打开：备注在');
const asks = () => sent.filter((x) => x.includes('cz_tags_moved')).length;
const n0 = asks(); await A2.remarks.ask(); ok(asks() === n0 + 1 && A2.remarks.of(U(2)) === SECRET, '库里还没有那个函数：备注照旧，不出错');
moved = { [U(2)]: U(3) }; await A2.remarks.ask();
ok(A2.remarks.of(U(3)) === SECRET, '乙并进了丙：备注跟到丙身上');
A2.remarks.set(U(3), '新的叫法'); ok(A2.remarks.of(U(3)) === '新的叫法', '再改一次，听新写的');
A2.remarks.set(U(3), ''); ok(A2.remarks.of(U(3)) === '' && A2.remarks.of(U(2)) === '', '删掉以后，老号上的那条不会冒出来');
moved = { [U(2)]: U(3) }; await A.remarks.ask(); moved = {}; await A.remarks.ask();
ok(A.remarks.of(U(2)) === SECRET && A.remarks.of(U(3)) === '', '对方把合并退回去：备注也回到原来的号');
const nB = asks(); await B.remarks.ask(); ok(asks() === nB, '一条都没写过的人不去问库');
{
  const old = boxB.all().map(([k, v]) => (k === 'town.social.v1' ? [k, JSON.stringify({ friends: [U(1)], tags: [1, 2] })] : [k, v]));
  const B2 = await login(U(2), '改了名的乙', box(old)); ok(B2.remarks.of(U(1)) === '' && B2.remarks.set(U(1), '老甲') === '老甲', '老存档、坏的一栏：进得来，也写得了');
}

// ------------------------------------------------------------------ 很小的假 DOM
class Ev { constructor(type, o) { Object.assign(this, { type, bubbles: true, defaultPrevented: false }, o); } preventDefault() { this.defaultPrevented = true; } stopPropagation() { this.stopped = true; } stopImmediatePropagation() { this.stopped = true; } }
class Node_ { constructor() { this.childNodes = []; this.parentNode = null; this.l = {}; } addEventListener(t, f, c) { (this.l[t] = this.l[t] || []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  dispatchEvent(e) { e.target = e.target || this; for (let n = this; n; n = n.parentNode) { for (const f of [...(n.l[e.type] || [])]) f.call(n, e); if (e.stopped || !e.bubbles) break; } return !e.defaultPrevented; }
  appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); return c; } append(...a) { for (const c of a) this.appendChild(c instanceof Node_ ? c : new Text_(c)); } prepend(...a) { for (const c of a.reverse()) { this.appendChild(c); this.childNodes.unshift(this.childNodes.pop()); } } insertBefore(c, r) { this.appendChild(c); if (r) { this.childNodes.pop(); this.childNodes.splice(this.childNodes.indexOf(r), 0, c); } return c; }
  remove() { if (this.parentNode) { const a = this.parentNode.childNodes; a.splice(a.indexOf(this), 1); this.parentNode = null; } } removeChild(c) { c.remove(); } contains(x) { for (; x; x = x.parentNode) if (x === this) return true; return false; }
  get children() { return this.childNodes.filter((c) => c instanceof El); } get firstChild() { return this.childNodes[0] || null; } get isConnected() { return document.contains(this); }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); } set textContent(v) { for (const c of [...this.childNodes]) c.parentNode = null; this.childNodes = []; if (v !== '' && v != null) this.appendChild(new Text_(v)); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); } querySelectorAll(s) { return this.all().filter((e) => e.matches(s)); } querySelector(s) { return this.querySelectorAll(s)[0] || null; } }
class Text_ extends Node_ { constructor(t) { super(); this.t = String(t); } get textContent() { return this.t; } set textContent(v) { this.t = String(v); } }
const style = () => new Proxy({ setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; }, getPropertyValue(k) { return this[k] || ''; } }, {});
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
class El extends Node_ {
  constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.attrs = {}; this.dataset = {}; this.style = style(); this.value = ''; this.cls = new Set(); const c = this.cls; this.classList = { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), contains: (x) => c.has(x), toggle: (x, f) => { const on = f === undefined ? !c.has(x) : !!f; if (on) c.add(x); else c.delete(x); return on; } }; this.offsetWidth = 120; this.offsetHeight = 30; }
  get className() { return [...this.cls].join(' '); } set className(v) { this.cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => this.cls.add(x)); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'value') this.value = String(v); if (k === 'hidden') this.hidden = true; if (k === 'disabled') this.disabled = true; } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } removeAttribute(k) { delete this.attrs[k]; } hasAttribute(k) { return k in this.attrs; }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = v; }
  matches(s) { return s.split(',').some((q) => { q = q.trim(); if (/[ >]/.test(q) || /:(hover|focus)/.test(q)) return false; return (q.match(/^[a-z]+|\.[\w-]+|#[\w-]+|\[[^\]]+\]/g) || ['?']).every((p) => (p[0] === '.' ? this.cls.has(p.slice(1)) : p[0] === '#' ? this.id === p.slice(1) : p[0] === '[' ? ((m) => (m[1].startsWith('data-') ? this.dataset[m[1].slice(5)] === m[2] : this.attrs[m[1]] !== undefined && (m[2] === undefined || this.attrs[m[1]] === m[2])))(p.match(/\[([\w-]+)(?:="([^"]*)")?\]/)) : this.tagName === p.toUpperCase())); }); }
  closest(s) { for (let n = this; n instanceof El; n = n.parentNode) if (n.matches(s)) return n; return null; }
  focus() { document.activeElement = this; } blur() { if (document.activeElement === this) document.activeElement = document.body; } setSelectionRange() {} getBoundingClientRect() { return { left: 0, top: 0, width: 120, height: 30, right: 120, bottom: 30 }; } animate() { return { finished: Promise.resolve(), cancel() {} }; } getContext() { return ctx2d(); } scrollIntoView() {} click() { if (!this.disabled) this.dispatchEvent(new Ev('click')); }
}
const document = new Node_(); Object.assign(document, { documentElement: new El('html'), head: new El('head'), body: new El('body'), hidden: false, createElement: (t) => new El(t), createElementNS: (n, t) => new El(t), createTextNode: (t) => new Text_(t), createDocumentFragment: () => new El('frag'), getElementById: (id) => document.querySelector('#' + id) });
document.appendChild(document.documentElement); document.documentElement.append(document.head, document.body); document.activeElement = document.body;
let frames = []; const wl = new Node_();
Object.assign(globalThis, { document, Node: Node_, HTMLElement: El, Image: class { set src(v) { /* 不读图 */ } }, getComputedStyle: () => ({ getPropertyValue: () => '3' }), requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame: () => { frames = []; }, innerWidth: 1280, innerHeight: 720, addEventListener: (...a) => wl.addEventListener(...a), removeEventListener: (...a) => wl.removeEventListener(...a), matchMedia: () => ({ matches: false, addEventListener() {} }), location: { href: 'http://x/', search: '', hash: '', origin: 'http://x' } });
globalThis.window = globalThis; globalThis.CSS = { escape: (s) => s };
console.log('界面：名片和邻居那一页');
const core = await mod('ui/core.js'), remark = await mod('ui/remark.js'), social = await mod('ui/social.js');
const said = [], actor = { x: 100, y: 100, look: { hair: 1 } }, state = { ...A.state, uid: U(1) };
const game = { backend: A, state, content: (await mod('rules/index.js')).CONTENT, sfx: { play() {} }, on() {}, world: { members: [], peers: new Map([[U(2), { actor }]]), gfx: { toScreen: (x, y) => ({ x: x * 3, y: y * 3 }) } } };
const ui = { core, toast: (t) => said.push(t), registerPanel: core.registerPanel, open: (n, p) => core.openByName ? core.openByName(n, p) : null };
core.setGame(game); game.ui = ui;
A.remarks.set(U(2), '');
remark.default(ui, game);
const card = document.querySelector('.tn-who'), key = (el, k, o) => el.dispatchEvent(new Ev('keydown', { key: k, ...o })), type = (el, v) => { el.value = v; el.dispatchEvent(new Ev('input')); };
const btn = (box_, title) => box_.querySelectorAll('button').find((b) => b.getAttribute('title') === title || b.getAttribute('aria-label') === title);
const self = ui.who.show(U(1), { name: '阿甲', look: {} }); ok(card.hidden && self === false, '自己身上不弹');
const shown = ui.who.show(U(2), { name: '<b>乙</b>', look: {} });
ok(!card.hidden && card.textContent === '<b>乙</b>' && btn(card, '写备注'), '跟人打招呼：弹出名片，名字只当文字，有一支笔');
btn(card, '写备注').click();
let inp = card.querySelector('[data-key="tag"]');
ok(inp && document.activeElement === inp && inp.value === '' && !btn(card, '删掉备注') && btn(card, '算了'), '点笔：出来输入框，光标在里面；还没写过就没有删的按钮');
type(inp, '同桌'); key(inp, 'Enter', { isComposing: true }); ok(A.remarks.of(U(2)) === '', '拼音还在选字的回车不算存');
key(inp, 'Enter'); ok(A.remarks.of(U(2)) === '同桌' && card.textContent === '同桌<b>乙</b>' && btn(card, '改备注'), '回车存下：备注在上，真名也在');
btn(card, '改备注').click(); inp = card.querySelector('[data-key="tag"]'); type(inp, '写错了'); key(inp, 'Escape');
ok(A.remarks.of(U(2)) === '同桌', 'Esc：不改');
btn(card, '改备注').click(); btn(card, '删掉备注').click(); ok(A.remarks.of(U(2)) === '' && card.textContent === '<b>乙</b>', '小桶：删掉，回到真名');
ok(ui.who.over(U(2), 100, 69) && !ui.who.over(U(3), 1, 1), '名片开着：TA 头上那块名字让开，别人的不动');
const seat = card.style.transform; actor.x = 160; ui.who.over(U(2), 160, 69); frames.splice(0).forEach((f) => f()); ok(card.style.transform !== seat, '人走开：名片跟着走');
game.world.peers.clear(); frames.splice(0).forEach((f) => f()); ok(card.hidden && !ui.who.over(U(2), 1, 1), '人不在了：名片收起来，名字回来');

{ /* 打招呼：名片弹出来了，就不再出那条会盖住名片的提示；弹不出来才出（把 world 里的 wave 原样拿出来跑） */
  const src = fs.readFileSync(path.join(GAME, 'src/world/index.js'), 'utf8'), at = src.indexOf('  function wave(t) {'), body = src.slice(at, src.indexOf('\n  }\n', at) + 5);
  const run = (who) => { const out = [], hi = [], p = { actor: actor }; new Function('peers', 'game', 'peerName', 'call', 'player', 't', "let time = 9, waveT = 0, presenceT = 0; const WAVE_GAP = 1.8, WAVE_EMOTE = 'e';" + body + 'wave(t);')(new Map([[U(2), p]]), { ui: { who, toast: (x) => out.push(x) }, sfx: { play() {} } }, () => '乙', (o) => o.name, { say: (e) => hi.push(e) }, { uid: U(2), peer: p }); return [out, hi]; };
  const [a, b, c] = [run({ show: () => true }), run({ show: () => false }), run(null)];
  ok(shown === true && !a[0].length && a[1].length === 1 && b[0].length === 1 && c[0].length === 1, '名片开着：不出「打了招呼」的提示，招呼照打；名片没弹出来才出');
  const sheet = fs.readFileSync(path.join(GAME, 'src/ui/panels-remark.css'), 'utf8'), num = (re, t) => +(t.match(re) || [])[1], edge = num(/^\.tn-card \{ border-width: calc\((\d+) \*/m, fs.readFileSync(path.join(GAME, 'src/ui/ui.css'), 'utf8')), tall = num(/\.tn-who::after \{[^}]*?[; ]height: calc\((\d+) \*/, sheet);
  ok(edge > 0 && tall > 0 && num(/\.tn-who::after \{[^}]*?bottom: calc\(-(\d+) \*/, sheet) === edge + tall && num(/\.tn-who\.below::after \{[^}]*?top: calc\(-(\d+) \*/, sheet) === edge + tall, '名片下面的小尖角露在边框外面，不缩在框里');
}
for (const f of Object.values(social)) if (typeof f === 'function' && f === social.default) f(ui, game);
A.remarks.set(U(2), '同桌');
S.tables.cz_players.find((p) => p.uid === U(2)).name = '改了名的乙';      /* 上面 B2 又把自己存档里的名字报了一遍 */
core.openByName('friends');
await nap(400);
const panel = core.currentPanel(), body = panel && panel.body, line = () => body.querySelectorAll('.tn-v-friend').find((e) => e.dataset.key.endsWith(U(2)));
ok(body && line() && line().querySelector('.tn-rk-t').textContent === '同桌' && line().querySelector('.tn-rk-n').textContent === '改了名的乙', '邻居那一页：备注在前，真名（改过的）跟在后面');
if (body && line()) {
  btn(line(), '改备注').click(); type(line().querySelector('[data-key="tag"]'), '打了一半'); panel.rerender();
  ok(line().querySelector('[data-key="tag"]').value === '打了一半', '名单刷新：打了一半的字还在');
  btn(line(), '存下').click(); ok(A.remarks.of(U(2)) === '打了一半' && line().querySelector('.tn-rk-t').textContent === '打了一半', '对勾存下，那一行当场换');
  btn(line(), '改备注').click(); btn(line(), '删掉备注').click(); ok(A.remarks.of(U(2)) === '' && !line().querySelector('.tn-rk') && line().textContent.includes('改了名的乙'), '删掉，回到真名');
}
console.log('两份 SQL 对得上');
{
  const cut = (f) => { const s = fs.readFileSync(path.join(HERE, '..', 'supabase', f), 'utf8'), i = s.indexOf('create or replace function public.bb_merge_cz('); return s.slice(i, s.indexOf('end; $$;', i)); };
  ok(cut('bb-merge.sql').length > 500 && cut('bb-merge.sql') === cut('zhapiville-remarks.sql'), 'zhapiville-remarks.sql 里的 bb_merge_cz 和 bb-merge.sql 一字不差');
}
console.log(pass + ' 项通过，' + fail + ' 项没过'); process.exit(fail ? 1 : 0);
