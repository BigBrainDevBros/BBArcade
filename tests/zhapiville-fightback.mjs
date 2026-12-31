#!/usr/bin/env node
/* 《扎啤小镇》砍树、挖矿的时候被怪围上，随时能还手（world/combat.js 的 foe / strike，world/chop.js 的让开和接着砍）。
   用法：node tests/zhapiville-fightback.mjs <游戏文件夹或者拼好的网站文件夹> <装了 @napi-rs/canvas 的 node_modules>
   不用 jsdom：真的世界开在 zhapiville-world.mjs 里，拿假键盘、假鼠标、假手指按。 */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import openWorld from './zhapiville-world.mjs';

if (!process.argv[3]) { console.error('用法：node tests/zhapiville-fightback.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]); if (!fs.existsSync(path.join(GAME, 'src')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src'))) GAME = path.join(GAME, 'zhapiville');
let pass = 0, fail = 0; const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } }, section = (t) => console.log(t);
const rules = await import(pathToFileURL(path.join(GAME, 'src/rules/index.js')).href), NOW = Date.UTC(2026, 11, 24, 3);

const save = rules.newState({ uid: 'me', name: '砍树的', town: 'T1', slot: 2, now: NOW - 9 * 864e5 }); Object.assign(save, { xp: 900, crafts: ['mine', 'hunt'], trial: null, coins: 500, story: { read: ['arrive'] } });
let peersCb = null; const sent = [];
const page = await openWorld({ GAME, modules: path.resolve(process.argv[3]), save, now: NOW, wire(game) { const p = game.backend.presence, up = p.update; p.onPeers = (cb) => { peersCb = cb; }; p.update = (v) => { sent.push(v); return up.call(p, v); }; } });
const { game, w, go, key, ptr, problems } = page, me = w.player, C = w.combat, S = () => game.state, R = () => w.outdoor.cur;
const acts = []; { const act = game.act; game.act = async (a) => { const r = await act.call(game, a); acts.push({ ...a, ok: r.ok, code: r.error && r.error.code }); return r; }; }
const heard = []; { const play = game.sfx.play; game.sfx.play = (n) => { heard.push(n); return play.call(game.sfx, n); }; }
const count = (n) => heard.filter((x) => x === n).length, gathers = () => acts.filter((a) => a.type === 'gather' && a.ok), kills = () => acts.filter((a) => a.type === 'hunt' && a.ok);
const move = (q) => ptr('pointermove', q, { buttons: 0 }), press = (q, o) => { move(q); ptr('pointerdown', q, o); }, release = (q, o) => ptr('pointerup', q, o);
const click = async (q) => { press(q); await go(50); release(q); }, touch = async (q) => { const t = { pointerType: 'touch' }; ptr('pointerdown', q, t); await go(50); release(q, t); };
const tapE = async (c = 'KeyE') => { key(c); await go(48); key(c, false); };
const OFF = { x: -900, y: -900 }, mid = (n) => ({ x: n.x, y: n.y - 8 });
w.goto('wild'); await go(800);
const used = new Set();
/** 站到一棵树（一块石头）左边，周围 90 像素都空着；怪全收走 */
async function stand(kind = 'tree') {
  for (const c of ['KeyE', 'Space', 'KeyA', 'KeyD']) key(c, false); release(OFF); move(OFF); game.setTool('hand');
  for (const m of C.debug().mine.mobs) Object.assign(m, { state: 'gone', backAt: Infinity, st: 0 });
  S().mobs = {}; S().hunt = null; await go(1500); C.healFull();
  const r = R(), clear = (n) => [[-20, 0], [-34, 0], [-48, 0], [-62, 0], [-20, -26], [-20, 26], [-34, -20], [-34, 20]].every(([x, y]) => !r.blocked(n.x + x - 8, n.y + y - 7, n.x + x + 8, n.y + y + 3));
  const find = () => r.map.nodes.find((n) => n.kind === kind && n.ready !== false && !used.has(n.id) && clear(n) && r.map.nodes.every((o) => o === n || Math.hypot(o.x - n.x, o.y - n.y) > 40));
  let n = find(); if (!n) { used.clear(); S().nodes = {}; await go(2600); n = find(); } if (!n) throw new Error('没有能站的 ' + kind); used.add(n.id);
  me.x = n.x - 20; me.y = n.y; me.dir = 'right'; me.lock = 0; await go(100); acts.length = heard.length = 0; return n;
}
/** 放一只怪在主角旁边 (dx, dy) 处 */
let pick = 0;
function put(dx, dy, kind = 'slime', more) {
  const l = C.debug().mine.mobs.filter((m) => m.state === 'gone' && m.kind === kind), m = l[pick++ % l.length], x = me.x + dx, y = me.y + dy;
  return Object.assign(m, { state: 'idle', x, y, hx: x, hy: y, gx: x, gy: y, hp: m.def.hp, mode: 'chase', stun: 0, rest: 0, cool: 0, kx: 0, ky: 0, flash: 0, fall: 0, gait: 0, backAt: 0, ...more });
}
const dead = (m) => m.state === 'gone' || m.state === 'dying';
const heart = () => C.hp().hp;

section('那位玩家遇到的：砍树砍到一半，史莱姆从背后来');
for (const [name, code] of [['E', 'KeyE'], ['空格', 'Space']]) {
  const n = await stand(); await tapE(code); await go(450); const cut = count('chop'), m = put(-30, 0); let hp0 = heart();
  for (let i = 0; i < 40 && !dead(m); i++) { await tapE(code); await go(120); }
  ok(cut >= 1 && dead(m) && kills().length === 1, name + '：一直按，把背后的史莱姆打倒了（掉了 ' + (hp0 - heart()) + ' 点心）'); ok(hp0 - heart() <= 1, '　　没被一直撞');
  await go(3000); ok(gathers().length === 1 && gathers()[0].node === n.id && count('chop') === 2, '　　打完自己接着把树砍完，砍过的算数（一共 ' + (count('chop') + count('fell')) + ' 下）');
}
{ const n = await stand(), q = mid(n); await click(q); await go(450); const m = put(-30, 0); for (let i = 0; i < 40 && !dead(m); i++) { await click(q); await go(120); }
  ok(dead(m) && !gathers().length, '鼠标一下一下点着树：打的是背后的史莱姆，不是树'); await go(500); await click(q); await go(500); await click(q); await go(800); ok(gathers().length === 1 && count('chop') === 2, '　　再点树：接着砍'); }
{ const n = await stand(), q = mid(n); await touch(q); await go(450); const m = put(-30, 0); for (let i = 0; i < 40 && !dead(m); i++) { await touch(q); await go(120); }
  ok(dead(m), '手指点着树：也是先打史莱姆'); await go(3000); ok(gathers().length === 1, '　　打完接着砍完'); }

section('按住不放');
{ const n = await stand(), q = mid(n); press(q); await go(450); const m = put(-32, 0), h = heart(); await go(4000, 16, () => dead(m)); ok(dead(m) && !gathers().length, '左键按着树：史莱姆一到就转身打它（掉了 ' + (h - heart()) + ' 点心）');
  await go(3000); release(q); ok(gathers().length === 1 && count('chop') === 2, '　　还按着：打完接着把树砍完'); }
{ const n = await stand(); key('KeyE'); await go(450); const m = put(-32, 0); await go(4000, 16, () => dead(m)); ok(dead(m), '按着 E：也是'); await go(3000); key('KeyE', false); ok(gathers().length === 1, '　　打完接着砍完'); }
{ const n = await stand('rock'), q = { x: n.x, y: n.y - 5 }; press(q); await go(200); const m = put(-32, 0); await go(4000, 16, () => dead(m)); ok(dead(m), '敲石头时也一样'); await go(2000); release(q); ok(gathers().length === 1, '　　石头接着敲完'); }
{ const n = await stand(), q = mid(n); press(q); await go(3000, 33, () => gathers().length); release(q); ok(gathers().length === 1 && !count('squish'), '一秒 30 帧、没有怪：按住照旧砍完'); void n; }
{ const n = await stand(); key('KeyE'); await go(450, 50); const m = put(-32, 0); await go(5000, 50, () => dead(m)); key('KeyE', false); ok(dead(m), '一秒 20 帧，按着 E：转得过身来'); void n; }

section('四面八方');
for (const [name, dx, dy, dir] of [['背后', -24, 0, 'left'], ['上面', 0, -24, 'up'], ['下面', 0, 22, 'down'], ['斜后方', -18, -16, null]]) for (const how of ['E', '鼠标']) {
  const n = await stand(), m = put(dx, dy, 'slime', { rest: 5 }); await go(32); if (how === 'E') await tapE(); else await click(mid(n)); await go(150);
  ok(m.hp < m.def.hp && (!dir || me.dir === dir) && count('swing') === 1, how + '，怪在' + name + '：一下就打到，人转过去了');
}
{ const n = await stand(), a = put(-26, 0, 'slime', { rest: 9 }), b = put(8, 20, 'slime', { rest: 9 }); await go(32); await click({ x: a.x, y: a.y - 5 }); await go(150); ok(a.hp < a.def.hp, '点着哪只打哪只'); void b; void n; }
{ await stand(); const a = put(0, -26, 'slime', { rest: 9 }), b = put(-16, 0, 'slime', { rest: 9 }); await go(32); await click({ x: me.x, y: me.y - 40 }); await go(150); ok(a.hp < a.def.hp && b.hp === b.def.hp, '鼠标指着的那边有怪：打那边的，不抢方向'); }
{ await stand(); const m = put(-60, 0, 'slime', { rest: 9 }); await tapE(); await go(1800); ok(gathers().length === 1 && m.hp === m.def.hp, '怪还远着：照常砍树'); }
{ await stand(); const m = put(-24, 0, 'slime', { fall: 3 }); await tapE(); await go(1800); ok(gathers().length === 1 && m.hp === m.def.hp, '还在天上往下掉的（史莱姆雨）：不算贴身'); }

section('被撞开');
{ const n = await stand(); await tapE(); await go(400); const cut = count('chop'), m = put(-9, 0), x0 = me.x, h = heart(); await go(700, 16, () => count('hurt')); await go(260); ok(count('hurt') === 1 && heart() === h - 1 && count('chop') === cut, '砍到一半被撞：手上的活停下来'); void x0;
  await tapE(); await go(200); ok(m.hp < m.def.hp, '　　撞开了，第一下就还得上手'); for (let i = 0; i < 40 && !dead(m); i++) { await tapE(); await go(120); } await go(3500); ok(dead(m) && gathers().length === 1 && gathers()[0].node === n.id, '　　打完走回去把树砍完'); }
{ await stand(); await tapE(); await go(400); put(-9, 0); await go(700, 16, () => count('hurt')); key('KeyA'); await go(700); key('KeyA', false); for (const m of C.list()) m.state = 'gone'; const x = me.x; await go(3000); ok(!gathers().length && Math.abs(me.x - x) < 2, '自己走开了：不会再把人拉回去砍树'); }

{ await stand(); put(-26, 0, 'slime', { rest: 9 }); await go(32); const x = me.x; await click({ x: me.x - 110, y: me.y }); await go(700); ok(!count('swing') && me.x < x - 25, '怪贴着身，点远处：走得掉，不会被拉住打架'); }
{ await stand(); const m = put(-26, 0, 'slime', { rest: 9 }); await go(32); const x = me.x; await touch({ x: me.x - 110, y: me.y }); await go(700); ok(m.hp === m.def.hp && me.x < x - 25, '　　手指点远处也是'); }
{ const { yields } = await import(pathToFileURL(path.join(GAME, 'src/world/chop.js')).href); ok(yields && yields({ type: 'node' }) && yields(null) && !['spot', 'party', 'bike'].some((type) => yields({ type })), '门、亭子、自行车、大史莱姆不抢'); }

section('几只一起围上来');
for (const [name, start, stop] of [['按住 E', () => key('KeyE'), () => key('KeyE', false)], ['按住左键（指着树）', (n) => press(mid(n)), (n) => release(mid(n))]]) {
  const n = await stand(); start(n); await go(300); const l = [put(-34, 0), put(-24, 30), put(-24, -30), put(-44, 10)], h = heart(); await go(9000, 16, () => l.every(dead)); 
  ok(l.every(dead) && heart() > 0, name + '：四只全打倒了，掉了 ' + (h - heart()) + ' / ' + h + ' 点心'); await go(6000); stop(n);
  ok(kills().length === 4 && !acts.some((a) => a.type === 'hunt' && a.code && a.code !== 'too_fast_hunt'), '　　四只都记上了' + (acts.some((a) => a.code === 'too_fast_hunt') ? '（有一次报早了，重报就认）' : '，没有一次说太快')); ok(gathers().length === 1, '　　最后树也砍完了');
}
{ /* 拿最好的剑，挨个打：规则那边的限速不该拦 */
  S().inv.sword_gold = 1; await stand(); const l = []; key('KeyE'); let made = 0; await go(30000, 16, () => { if (made < 8 && C.list().length < 2) { made++; S().mobs = {}; l.push(put(made % 2 ? -26 : 0, made % 2 ? 0 : 24)); } return made === 8 && kills().length + 1 >= 8 && !C.list().length; }); await go(5000); key('KeyE', false);
  const early = acts.filter((a) => a.code === 'too_fast_hunt').length; ok(kills().length === 8, '金剑连打八只，八只都认' + (early ? '（报早了 ' + early + ' 次，重报就认）' : '')); delete S().inv.sword_gold; }
{ await stand(); const t0 = page.time(), k0 = count('swing'); const m = put(-26, 0, 'slime', { hp: 999 }), n0 = count('swing'); key('KeyE'); await go(6000, 16, () => { Object.assign(m, { x: me.x - 26, y: me.y, kx: 0, ky: 0, rest: 9, hp: 999 }); return false; }); key('KeyE', false); const per = (page.time() - t0) / (count('swing') - k0); ok(per >= 299 && per < 420 && count('swing') - n0 > 12, '挥得不比从前快：平均 ' + Math.round(per) + ' 毫秒一下（规则要 300）'); }

section('没有怪的时候跟从前一样');
{ const n = await stand(); await tapE(); await go(1600); ok(gathers().length === 1 && gathers()[0].node === n.id && count('chop') === 2 && count('fell') === 1, '按一下 E：三下砍完'); }
{ const n = await stand(), q = mid(n); await click(q); await go(900); ok(!gathers().length && count('chop') === 1, '鼠标点一下：只砍一下'); await click(q); await go(500); await click(q); await go(900); ok(gathers().length === 1, '点三下砍完'); }
{ const n = await stand(); await tapE(); await go(450); key('KeyA'); await go(500); key('KeyA', false); await go(1500); ok(!gathers().length && me.x < n.x - 30, '砍一半走得开，不会自己回去'); }
{ await stand(); me.dir = 'left'; await click({ x: me.x - 30, y: me.y - 9 }); await go(300); ok(count('swing') === 1 && me.dir === 'left' && !count('chop'), '点空地：朝那边挥一下'); }

section('提示和别的玩家');
{ const n = await stand(); move(mid(n)); await go(100); const a = w.hint(); const m = put(-26, 0, 'slime', { rest: 9 }); await go(48); const b = w.hint(); ok(a.text === '砍柴' && /^打史莱姆/.test(b.text) && w.target.mob === m, '怪一贴身，提示从「' + a.text + '」换成「' + b.text + '」'); }
{ await stand(); const m = put(-26, 0, 'slime', { rest: 9 }), s0 = sent.length; await go(300); await tapE(); await go(300); const l = sent.slice(s0), i = l.findIndex((v, k) => k && v.s !== l[k - 1].s); ok(i > 0 && l[i].dir === 'left' && l[i].w === 1, '报出去的那一下：朝左、拿木棍'); void m;
  /* 换一双眼睛看：把刚报的原样当成别的玩家送回来 */
  const at = w.place, as = (v) => peersCb(new Map([['11111111-0000-4000-8000-000000000001', { ...v, name: '别人', at, look: S().look }]])); as({ ...l[i - 1], x: l[i].x + 40 }); as({ ...l[i], x: l[i].x + 40 }); const p = [...w.peers.values()][0]; ok(p && p.swing && p.swing.dir === 'left', '别的玩家看到的挥剑也朝左'); peersCb(new Map()); }

ok(!problems.length, '没报错' + (problems.length ? '：' + problems.slice(0, 2).join(' | ') : ''));
console.log(pass + ' 项通过，' + fail + ' 项没过'); process.exit(fail ? 1 : 0);
