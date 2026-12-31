#!/usr/bin/env node
/* 《扎啤小镇》玩家之间的交情（src/net/ties.js、local-v2.js 的 folk、src/world/ties.js）：
   一天一格、同一件事收到几遍都只算一次、一头热最多算熟人、两边记的一样；老存档带得进来，坏数据不炸，打招呼要两边都冒小心。
   前半是纯规则，后半是两个玩家接在内存里的假 Supabase 上（tests/fake-cz-db.js）真的浇水、留言、塞字条、敲钟。时间是假的，不连真的后台。
   画面（相册、合影、名字旁的小心）这里不看，要开真浏览器。

   用法：node tests/zhapiville-ties.mjs <游戏文件夹>（也可以给拼好的网站文件夹） */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-ties.mjs <游戏文件夹>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'net', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'ties.js'))) { console.error('这个文件夹里没有 src/net/ties.js：' + GAME); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const net = await mod('net/index.js');
const rules = await mod('rules/index.js');
const T = await mod('net/ties.js'), { KIND, TIE_AT } = T;
const { createTies } = await mod('world/ties.js');
const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js');

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(e); });

/* ------------------------------------------------------------------ 假的钟 */
const Real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, Date };
const DAY = 86400000;
const clock = { now: Date.UTC(2026, 11, 22, 2, 0, 0), seq: 0, timers: new Map(), errors: [] };   // 北京时间上午十点
function addTimer(fn, ms, args, every) {
  const t = { id: ++clock.seq, at: clock.now + Math.max(0, Number(ms) || 0), fn, args, every, held: true, unref() { t.held = false; return t; }, ref() { t.held = true; return t; }, hasRef() { return t.held; } };
  clock.timers.set(t.id, t);
  return t;
}
const Fake = {
  setTimeout: (fn, ms, ...a) => addTimer(fn, ms, a, 0),
  setInterval: (fn, ms, ...a) => addTimer(fn, ms, a, Math.max(1, Number(ms) || 0)),
  clearTimeout: (t) => { if (t && t.id) clock.timers.delete(t.id); },
  Date: class extends Real.Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } },
};
Fake.clearInterval = Fake.clearTimeout;
const useClock = (set) => { for (const k of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']) globalThis[k] = set[k]; };
useClock(Fake);

/* ------------------------------------------------------------------ 假后台（全体玩家共用一份） */
const S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => Real.setImmediate(fn) });
const turn = () => new Promise((r) => Real.setImmediate(r));
/** 等到发出去的请求都回来了、后面跟着的事也做完了 */
async function drain() { for (let quiet = 0, i = 0; quiet < 3 && i < 20000; i++) { await turn(); quiet = S.inflight === 0 ? quiet + 1 : 0; } }
/** 把钟往前拨 ms 毫秒：到点的定时器按先后一个个响，每响一个都等它引出来的事做完 */
async function run(ms = 0) {
  const end = clock.now + ms;
  await drain();
  for (;;) {
    let next = null;
    for (const t of clock.timers.values()) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
    if (!next) break;
    clock.now = Math.max(clock.now, next.at);
    if (next.every) next.at = clock.now + next.every; else clock.timers.delete(next.id);
    try { next.fn(...next.args); } catch (e) { clock.errors.push(e); }
    await drain();
  }
  clock.now = end;
  await drain();
}
/** 一下子跳过一大段（像电脑合上盖子又打开）：中间的定时器不一个个响，到点的之后各响一次 */
async function jump(ms) { clock.now += ms; for (const t of clock.timers.values()) if (t.every && t.at < clock.now) t.at = clock.now; await run(1); }

/* ------------------------------------------------------------------ 玩家 */
let uidN = 0;
const newUid = () => 'c0ffee00-0000-4000-8000-' + String(++uidN).padStart(12, '0');
function device(init) {
  const m = new Map(Object.entries(init || {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, _m: m, json: (k) => (m.has(k) ? JSON.parse(m.get(k)) : null) };
}
/** 一份以前（没联网时）留下的存档：随机 uid、T1 第 0 户 */
function mkSave(name, patch = {}) {
  const s = rules.newState({ uid: 'u_' + name, name, town: 'T1', slot: 0, now: clock.now });
  const { inv, ...top } = patch;
  Object.assign(s, top); Object.assign(s.inv, inv || {});
  return s;
}
const all = [];
/** 开一页进城。opts: { uid, storage, name + patch（给一份现成的存档）, solo, invite, tickMs, wait（进城要等的假时间） } */
async function enter(opts = {}) {
  const uid = opts.uid || newUid();
  S.users[uid] = true;
  const storage = opts.storage || device();
  if (opts.name && !storage.getItem('town.save.v1')) storage.setItem('town.save.v1', JSON.stringify(mkSave(opts.name, opts.patch)));
  const client = FakeCz.client(S, () => uid);
  const log = { events: [], modes: [], errors: [], inviteUsed: 0 };
  const live = opts.solo ? undefined : { client, uid, invite: opts.invite || null, base: 'https://bbarcade.invalid/zhapiville/', onInviteUsed: () => { log.inviteUsed++; } };
  const made = net.createBackend({ mode: 'local', storage, auth: null, tickMs: opts.tickMs || 0, live });
  if (opts.wait) await run(opts.wait);
  const b = await made;
  b.on('events', (ev) => log.events.push(...ev));
  b.on('mode', (m) => log.modes.push(m));
  b.on('error', (e) => log.errors.push(e));
  await run(1);
  const p = { b, uid, storage, client, log, opts, get st() { return b.state; }, row: () => S.tables.cz_players.find((r) => r.uid === uid) || null, evs: (type) => log.events.filter((e) => e.type === type) };
  all.push(p);
  return p;
}
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');


const D0 = rules.dayIndex(clock.now), at = (d) => clock.now - d * DAY, J = JSON.stringify;

/* ================================================================== 规则 */
section('一天一格');
{
  const t = {}, now = clock.now;
  ok(T.tieOf(t, 'x').lv === 0 && T.tieOf(t, '__proto__').n === 0 && T.tieOf(t, 'constructor').n === 0, '没来往过：什么都没有');
  ok(T.tieAdd(t, 'x', KIND.waterOut, now, now) && !T.tieAdd(t, 'x', KIND.waterOut, now, now) && T.tieAdd(t, 'x', KIND.noteOut, now, now) && T.tieOf(t, 'x').n === 1, '同一天再浇一次不算，换一件事记在同一格里，还是一格');
  for (let d = 1; d < 40; d++) T.tieAdd(t, 'x', KIND.waterOut, at(d), now);
  let v = T.tieOf(t, 'x'); ok(v.lv === 2 && v.name === '熟人' && v.me && !v.ta && v.n <= 24, '一个人天天去：最多算熟人，存的格子有上限（' + v.n + '）');
  T.tieAdd(t, 'x', KIND.waterIn, now, now); v = T.tieOf(t, 'x'); ok(v.lv === 4 && v.name === '老友' && v.ta && v.next === null, 'TA 回了一次，就都算上了');
  const lv = TIE_AT.map((n) => { const q = {}; for (let d = 0; d < n; d++) T.tieAdd(q, 'y', KIND.bell, at(d), now); return T.tieOf(q, 'y'); });
  ok(J(lv.map((x) => x.name)) === J(['认识', '熟人', '朋友', '老友']) && lv[1].next === 6 && lv.every((x) => x.me && x.ta), '一起敲钟算两个人都动了手：第 ' + TIE_AT.join('、') + ' 天各熟一级');
  const f = {}; T.tieAdd(f, 'z', KIND.hello, now + 9 * DAY, now); ok(T.tieOf(f, 'z').days[0][0] === D0, '那边的钟快了：算今天，不记到以后去');
  ok(!T.tieAdd(f, '__proto__', 1, now, now) && !T.tieAdd(f, '', 1, now, now) && !T.tieAdd(f, 'z', 0, now, now) && !T.tieAdd(f, 'z', 1.5, now, now) && ({}).d === undefined, '乱来的账号号、乱来的事都不记');
  const many = {}; for (let i = 0; i < 200; i++) T.tieAdd(many, 'p' + i, 1, at(i % 9), now); for (let d = 0; d < 8; d++) T.tieAdd(many, 'best', 65, at(d), now); for (let i = 200; i < 400; i++) T.tieAdd(many, 'p' + i, 1, now, now);
  ok(Object.keys(many).length === 120 && T.tieOf(many, 'best').n === 8 && T.tieOf(many, 'p399').n === 1, '最多记 120 个人：先丢最生的，熟的留着');
}
section('存档');
{
  const old = T.oldTies({ a: { a: 3, b: 2, at: at(4) }, b: { a: 0, b: 1, at: at(1) } }, { b: D0 - 2, c: D0 - 5, d: 'x', e: D0 + 9 }, clock.now);
  ok(T.tieOf(old, 'a').me && T.tieOf(old, 'a').ta && T.tieOf(old, 'a').n === 1 && T.tieOf(old, 'b').n === 2 && T.tieOf(old, 'c').n === 1 && !old.d && !old.e, '以前浇过的水、签过的名带进来了，坏的不要');
  ok(J(T.goodTies(null)) === '{}' && J(T.goodTies([1])) === '{}' && J(T.goodTies({ a: 1, b: { d: [] }, c: { d: { 5: -1, x: 1, 7: 'q' } }, 'a b': { d: { 5: 1 } } })) === '{}', '坏掉的一栏：当没有');
  ok(J(T.goodTies(JSON.parse(J(old)))) === J(old), '存了再读，一个字不差');
}

/* ================================================================== 真的来往 */
const cells = () => { const c = {}; for (let y = 0; y < 2; y++) for (let x = 0; x < 6; x++) c[x + ',' + y] = { tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: clock.now, at: clock.now, grown: 0, harvests: 0 } }; return c; };
const tie = (p, q) => p.b.folk.tie(q.uid), soc = (p) => p.storage.json('town.social.v1');
const A = await enter({ name: '小麦', tickMs: 5000 }), B = await enter({ name: '阿满', tickMs: 5000 });
for (const p of [A, B]) { p.b.state.plot.cells = cells(); p.b.state.town = 'T1'; p.heard = []; p.b.folk.onChange((uid, e) => p.heard.push([uid, e])); if (p.row()) { p.row().town = 'T1'; p.row().plot = JSON.parse(J(p.b.state.plot)); } }
await run(8000);
section('两边记的一样');
{
  ok(!('ties' in (soc(A) || {})), '还没来往过：存档里没有这一栏（空的一栏，合并账号时会盖住另一个号的）');
  const kinds = (p, q) => tie(p, q).kinds;
  await A.b.town.members(); let r = await A.b.help.water(B.uid, 0, 0); ok(code(r) === 'ok' && kinds(A, B) === KIND.waterOut && A.heard.length === 1 && A.heard[0][1].day && A.heard[0][1].up, '我帮 TA 浇水：我这边马上多一格，刚认识（' + code(r) + '）');
  await A.b.help.water(B.uid, 1, 0); ok(tie(A, B).n === 1 && A.heard.length === 1, '再浇一格地：还是今天这一格，不再吱声');
  await run(12000); ok(kinds(B, A) === KIND.waterIn && B.heard.filter(([, e]) => e.day).length === 1, 'TA 那边收到了，也多一格');
  r = await B.b.home.sign(A.uid, '谢谢你帮我浇水'); await A.b.home.guestbook(); ok(code(r) === 'ok' && (kinds(B, A) & KIND.signOut) && (kinds(A, B) & KIND.signIn), 'TA 来我家留言：两边都记上（' + code(r) + '）');
  await A.b.home.guestbook(); await run(20000); ok(tie(A, B).n === 1 && tie(B, A).n === 1, '翻几遍留言本、等一会儿：不会多算');
  { r = await A.b.post.put(B.uid, 'T1', '明天一起钓鱼'); await run(180000); ok(code(r) === 'ok' && (kinds(A, B) & KIND.noteOut) && (kinds(B, A) & KIND.noteIn), '塞字条：两边都记上（' + code(r) + '）'); }
  ok(tie(A, B).me && tie(A, B).ta && tie(B, A).me && tie(B, A).ta, '有来有往：两个人的心都是满的');
}
section('一起敲钟');
{
  await run(DAY); for (const p of [A, B]) { p.fun = p.b.fun; p.fun.join('T1'); } await run(3000);
  A.fun.ring('star'); const seen = new Set();
  for (let t = 0; t < 130000 && !(A.fun.view().phase === 'after' && B.fun.view().phase === 'after'); t += 100) { await run(100); for (const [i, p] of [A, B].entries()) { p.fun.tick(); const v = p.fun.view(); for (let k = 0; k < 80; k++) if (k % 2 === i && !seen.has(k + ':' + i) && p.fun.claim(k)) seen.add(k + ':' + i); } }
  await run(1000); const b = (p, q) => tie(p, q).days.some((d) => d[1] & KIND.bell);
  ok(b(A, B) && b(B, A) && tie(A, B).n === 2, '两个人都捡到了星星：这一局算两个人的一格');
}
section('关了再开');
{
  const n = tie(A, B).n; ok(soc(A).ties[B.uid] && soc(A).ties[B.uid].d, '跟着存档一起存的');
  const st = JSON.parse(A.storage._m.get('town.social.v1')); A.b.destroy();
  const A2 = await enter({ uid: A.uid, storage: A.storage, tickMs: 5000 }); await run(8000); ok(tie(A2, B).n === n && tie(A2, B).lv === 1, '再开还在');
  const l = await A2.b.folk.list(); ok(l.length === 1 && l[0].uid === B.uid && l[0].name === '阿满' && l[0].n === n, '相册里有 TA，名字是现在的名字');
  ok(A2.b.folk.fresh().includes(B.uid) && (A2.b.folk.saw(B.uid), !A2.b.folk.fresh().includes(B.uid)), '看过合影，红点就没了'); A2.b.destroy();
  /* 没有这一栏的老存档 */
  delete st.ties; st.folk = { [B.uid]: { a: 5, b: 4, at: at(3) } }; const s2 = device({ 'town.save.v1': A.storage._m.get('town.save.v1'), 'town.social.v1': J(st) });
  const O = await enter({ uid: A.uid, storage: s2, tickMs: 5000 }); ok(tie(O, B).n >= 1 && tie(O, B).me && tie(O, B).ta && !O.b.folk.fresh().length, '更新以前的存档：来往过的人自己带进来，不弹一堆合影'); O.b.destroy();
  const s3 = device({ 'town.save.v1': A.storage._m.get('town.save.v1'), 'town.social.v1': J({ ...st, ties: 'boom' }) }), X = await enter({ uid: A.uid, storage: s3 }); ok(X.b.folk.tie(B.uid) && !X.log.errors.length, '这一栏坏了：照样进得来'); X.b.destroy();
}

/* ================================================================== 打招呼 */
section('互相打招呼：两边都冒了小心才算');
{
  let t = 100; const met = [], sparks = [], pl = { x: 0, y: 0, emote: '', emoteN: 0 }, far = { x: 300, y: 0 }, near = { x: 30, y: 0 }, peers = new Map([['n', { actor: near }], ['f', { actor: far }]]);
  const game = { backend: { folk: { met: (...a) => met.push(a), tie: (u) => (u === 'n' ? { lv: 3 } : { lv: 1 }) } }, sfx: { play() {} }, now: () => clock.now }, w = createTies({ game, player: pl, peers, time: () => t, spark: (...a) => sparks.push(a) });
  const me = (e = 'emote_heart') => { pl.emote = e; pl.emoteN++; w.update(); };
  me(); ok(!met.length && w.hop(pl) === 0, '只有我打了招呼：不算');
  w.said('n', 'emote_bell'); ok(!met.length, 'TA 冒的是别的：不算');
  t += 5; w.said('n', 'emote_heart'); ok(met.length === 1 && met[0][0] === 'n' && met[0][1] === KIND.hello && sparks.length === 3, 'TA 也回了：算一次，亮晶晶');
  t += 0.15; ok(w.hop(pl) > 0 && w.hop(pl) === w.hop(near), '两个人一起蹦'); t += 1; ok(w.hop(pl) === 0, '蹦完就站好');
  w.said('n', 'emote_heart'); me(); ok(met.length === 1, '马上再来一次：歇一会儿'); t += 30;
  w.said('n', 'emote_heart'); t += 25; me(); ok(met.length === 1, '隔了二十多秒才回：不算');
  w.said('f', 'emote_heart'); ok(met.length === 1, '离得太远：不算');
  w.said('n', 'emote_heart'); ok(met.length === 2, 'TA 先、我后，我先、TA 后，都行');
  ok(w.cls('n') === ' tie3' && w.cls('f') === '', '朋友的名字旁边有小心，刚认识的没有');
}

for (const p of all) try { p.b.destroy(); } catch (e) { /* 关过了 */ }
ok(!unhandled.length && !clock.errors.length, '没有漏掉的报错 ' + [...unhandled, ...clock.errors].map((e) => (e && e.stack) || e).join('\n').slice(0, 600));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
