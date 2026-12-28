#!/usr/bin/env node
/* 用假后台检查重做版《长明》（v5，多个存档位）的登录页和云存档。从 changming-v4-gate/test.mjs 改来。
   用法：node tests/changming/gate.mjs <拼好的网站文件夹> <装有 happy-dom 的 node_modules>
   不连真的 Supabase，不注册真账号。 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { opener } from './dom.mjs';

const SITE = path.resolve(process.argv[2]);
const require = createRequire(path.resolve(process.argv[3] || 'node_modules', 'x.js'));
const HERE = path.resolve(process.argv[4] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
/* 假 supabase 库：前面接上假数据库（《小城》“城里只有真人”那些 cz_ 表，见 fake-cz-db.js） */
const FAKE = Buffer.concat(['fake-cz-db.js', 'fake-supabase.js'].map((f) => Buffer.concat([fs.readFileSync(path.join(HERE, f)), Buffer.from('\n')])));

/* ---- 本机小服务器：把网站原样发出去，只把 supabase 库换成假的，去掉外链字体 ---- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/bb/vendor/supabase.js') { res.writeHead(200, { 'content-type': TYPES['.js'] }); return res.end(FAKE); }
  const f = path.join(SITE, p);
  if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  let body = fs.readFileSync(f);
  if (f.endsWith('.html')) body = Buffer.from(body.toString('utf8').replace(/<link[^>]+fonts\.g[^>]+>\n?/g, ''));
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  res.end(body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

/* ---- 假后台 ---- */
let idn = 0;
const backend = { users: {}, tables: { cm_saves: {}, cm_board: {} }, rooms: {}, calls: [], badDomains: [], offline: false,
  newId: () => '00000000-0000-4000-8000-' + String(++idn).padStart(12, '0') };
const addUser = (email, pass, username) => { const u = { id: backend.newId(), email, pass, meta: { username } }; backend.users[email] = u; return u; };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await sleep(10); } throw new Error('等不到：' + what); };
const pageErrors = [];
const open = opener(path.resolve(process.argv[3]), BASE, backend, pageErrors);
const dump = w => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
const gate = w => { const g = w.document.querySelector('.gate:not(.out)'); return g ? (g.querySelector('#g-paper').className.match(/is-(\w+)/) || [])[1] : ''; };
const inGame = w => !gate(w) && !!w.document.querySelector('#view .menu');
/* 打开《长明》，等到登录页稳定下来，或者已经开场 */
const game = async (storage, setup) => { const w = await open('/changming/', storage, setup); await until(() => ['sign', 'stop', 'pick'].includes(gate(w)) || inGame(w), '登录页或开场'); return w; };
const sign = (w, tab, name, pw, again) => {
  const d = w.document, t = d.querySelector(`.gate [data-t="${tab}"]`); if (t.getAttribute('aria-selected') !== 'true') t.click();
  d.querySelector('#g-name').value = name; d.querySelector('#g-pass').value = pw; if (tab === 'up') d.querySelector('#g-again').value = again === undefined ? pw : again;
  d.querySelector('#g-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
};
const err = w => w.document.querySelector('#g-err').textContent;
/* 登录页背后有没有能点能按的东西 */
const sealed = w => { const d = w.document, before = d.body.innerHTML.length;
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return !d.querySelector('#view').children.length && !d.querySelector('#overlays').children.length && !d.querySelector('[data-act]') && !w.CM.G.run && (!w.CM.net.room || w.BB.auth.status === 'in') && !!gate(w) && d.body.innerHTML.length === before; };
const mkRun = (w, seed, steps, at) => { const r = w.CM.newRun({ seed, mode: 'solo', len: 3 }); r.floor = steps; for (let i = 0; i < steps; i++) r.path.push(i + '-0'); r.savedAt = at; return r; };
/* 折子里有哪些局：吃 JSON 或对象，新旧格式都认 */
const runsOf = x => { const b = typeof x === 'string' ? JSON.parse(x || 'null') : x; return !b ? [] : b.runs || [b]; };
const seeds = x => runsOf(x).map(r => r.seed).sort(), one = (x, seed) => runsOf(x).find(r => r.seed === seed);
const J = JSON.stringify, clone = x => JSON.parse(J(x));
const click = (w, sel, root) => { const el = (root || w.document).querySelector(sel); if (!el) throw new Error('页面上找不到 ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); return el; };
const chip = w => w.document.querySelector('#chipbox').textContent;

let pass = 0; const fails = [];
const ok = (cond, name) => { if (cond) pass++; else fails.push(name); console.log((cond ? '  ✓ ' : '  ✗ ') + name); };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name + (JSON.stringify(a) === JSON.stringify(b) ? '' : `（得到 ${JSON.stringify(a)}，应为 ${JSON.stringify(b)}）`));

try {
  /* 2 没登录：只有登录页 */
  console.log('没登录');
  backend.badDomains = ['bigbraindevbros.github.io']; /* 模拟服务器不收第一个域名：应该自动换第二个 */
  let w = await game();
  let N = w.CM.net, A = w.BB.auth;
  eq([A.status, N.backend, gate(w)], ['out', 'bb', 'sign'], '没登录：整屏登录页');
  ok(sealed(w), '登录页背后没有开场、没有按钮，按键也没反应');
  ok(!/游客|先玩|跳过|不登录/.test(w.document.querySelector('.gate').textContent), '登录页上没有不登录就玩的口子');
  ok(!w.document.querySelector('.g-carry') && w.document.querySelector('[data-t="in"]').getAttribute('aria-selected') === 'true', '没有旧进度：不提进度，先给登录');
  ok(!!w.document.querySelector('.gate a[href="../"]'), '登录页上能回游戏厅');
  eq(await w.BB.cloud.use('room'), null, '没登录：云端不给房间');
  sign(w, 'in', '', ''); eq(err(w), '先填用户名', '没填用户名有提示');
  sign(w, 'in', '路飞', ''); eq(err(w), '密码还没填', '没填密码有提示');
  sign(w, 'up', '路'.repeat(25), 'secret1'); ok(/^用户名最多 24 个字/.test(err(w)), '注册：用户名太长有提示');
  sign(w, 'up', '路飞', '123'); eq(err(w), '密码至少 6 位', '注册：密码太短有提示');
  sign(w, 'up', '路飞', 'secret1', 'secret2'); eq(err(w), '两次输入的密码不一样', '注册：两次密码不一样有提示');
  eq([Object.keys(backend.users).length, gate(w)], [0, 'sign'], '填错的时候什么也没提交，还在登录页');
  sign(w, 'in', '路飞', 'secret1'); await until(() => err(w), '登录失败提示');
  eq([err(w), sealed(w)], ['用户名或密码不对', true], '没注册过的名字登录：提示不对，进不去');
  w.close();

  /* 3 以前没登录时玩出来的进度 → 注册 → 并进账号 */
  console.log('注册，旧进度并进账号');
  const tmp = await game(); const guestRun = clone(mkRun(tmp, 'GUESTRUN', 4, 1000)); tmp.close();
  const old = { 'cm.profile': J({ ed: 5, name: '小偶', sigil: '灯', runs: 2, wins: 1, best: 120, bestFloor: 7, bestWon: 0, daily: null, at: 900 }), 'cm.run': J(guestRun) };
  w = await game(old); N = w.CM.net; A = w.BB.auth;
  ok(/一起带进账号/.test(w.document.querySelector('.g-carry').textContent) && /没演完的一局/.test(w.document.querySelector('.g-carry').textContent) && /120/.test(w.document.querySelector('.g-carry').textContent), '登录页写明这台设备上的进度会一起带进账号');
  ok(sealed(w), '有旧进度也一样要先登录');
  eq(w.document.querySelector('[data-t="up"]').getAttribute('aria-selected'), 'true', '有旧进度：先给注册');
  eq(Object.keys(backend.tables.cm_saves).length, 0, '登录之前没有往云端写');
  sign(w, 'up', '路飞', 'secret1');
  await until(() => inGame(w), '注册后开场');
  const u1 = backend.users['p-_8def_98de@users.noreply.github.com'];
  ok(!!u1 && u1.meta.username === '路飞', '第一个域名被拒后自动用第二个，用户名写进了账号资料');
  ok(/云端存档已连上/.test(chip(w)) && /小偶/.test(chip(w)), '开场小牌写着“云端存档已连上”');
  ok(!!w.document.querySelector('[data-act="continue"]'), '开场有「续戏」：没演完的那局跟过来了');
  await until(() => backend.tables.cm_saves[u1.id] && backend.tables.cm_saves[u1.id].run, '那一局存到云端');
  eq([backend.tables.cm_saves[u1.id].profile.best, backend.tables.cm_saves[u1.id].profile.runs, seeds(backend.tables.cm_saves[u1.id].run)], [120, 2, ['GUESTRUN']], '戏牌和没演完的那局都存到了账号里');
  eq(backend.tables.cm_board[u1.id] && [backend.tables.cm_board[u1.id].best, backend.tables.cm_board[u1.id].name], [120, '小偶'], '成绩上了英雄榜');
  eq([w.CM.store.get('guest'), w.CM.store.get('owner')], [null, u1.id], '云端收下以后，这台设备上不再另留一份');
  click(w, '[data-act="continue"]');
  ok(w.CM.G.run && w.CM.G.run.seed === 'GUESTRUN' && w.CM.G.run.path.length === 4, '点「续戏」接着演的就是那一局');
  await sleep(600); ok(!w.document.querySelector('.gate'), '登录页收走了');
  const signedIn = dump(w);
  w.close();

  /* 4 已经登录：直接进 */
  console.log('已经登录、退出');
  const seen = []; let sawSign = false;
  w = await game(signedIn, x => { const t = setInterval(() => { try { const g = gate(x); if (g) seen.push(g); if (g === 'sign') sawSign = true; } catch (e) { clearInterval(t); } }, 2); });
  ok(inGame(w) && !sawSign, '已经登录：不出现登录页，直接开场');
  N = w.CM.net; A = w.BB.auth;
  click(w, '[data-act="profile"]');
  ok(/路飞/.test(w.document.querySelector('#overlays .ov').textContent) && !w.document.querySelector('[data-act="pf-in"]'), '戏牌里是自己的账号和退出');
  { const r = clone(w.CM.saves.last()); r.floor = 5; w.CM.saves.put(r, false); } /* 刚走了一步，还没轮到写云端 */
  click(w, '[data-act="pf-out"]'); await sleep(20); click(w, '[data-act="yes"]');
  await until(() => w.__reloads, '退出后刷新');
  eq([A.status, !!gate(w), one(backend.tables.cm_saves[u1.id].run, 'GUESTRUN').floor], ['out', true, 5], '退出：先把最新的一局交给云端，再盖上登录页');
  let left = dump(w); w.close();
  eq(['cm.profile', 'cm.run', 'cm.run.one', 'cm.sync', 'cm.owner', 'cm.guest', 'bb.auth'].filter(k => left[k]), [], '退出后这台设备上不留这个人的进度');
  w = await game(left);
  ok(gate(w) === 'sign' && sealed(w) && !w.document.querySelector('.g-carry'), '退出后再打开：回到登录页');

  /* 5 另一个老账号（FaceOff 那边注册的，第一个域名）登录 */
  backend.badDomains = [];
  const zoro = addUser('p-zoro@bigbraindevbros.github.io', 'swords3', 'Zoro');
  const zoroRun = clone(mkRun(w, 'ZORORUN', 9, 500));
  backend.tables.cm_saves[zoro.id] = { user_id: zoro.id, profile: { ed: 5, name: '', sigil: '刀', runs: 9, wins: 1, best: 300, bestFloor: 12, bestWon: 0, daily: null, at: 5 }, run: null, run_at: 0 };
  N = w.CM.net; A = w.BB.auth;
  sign(w, 'in', 'zoro', 'wrong-pass'); await until(() => err(w), '密码不对的提示');
  eq([err(w), gate(w), sealed(w)], ['用户名或密码不对', 'sign', true], '密码不对：有提示，进不去');
  sign(w, 'in', 'ZORO', 'swords3'); await until(() => inGame(w), '登录后开场');
  eq([A.name, N.status, N.profile.best, N.profile.sigil, N.displayName()], ['Zoro', 'cloud', 300, '刀', 'Zoro'], '老账号登录成功，不分大小写，拿到自己的云端戏牌');
  const board = await N.fetchBoard();
  eq(board.map(b => b.best), [300, 120], '英雄榜读得到别人的成绩，自己那一行进门就补上');
  let denied = false; try { await N.db.doc('board/' + u1.id).set({ name: 'x', best: 99999 }); } catch (e) { denied = true; }
  ok(denied && backend.tables.cm_board[u1.id].best === 120, '改不了别人的榜');
  denied = false; try { await N.db.doc('data/users/' + u1.id + '/profile').get(); } catch (e) { denied = true; }
  ok(denied, '读不了别人的存档');

  /* 6 演到一半，在别的页面退出了 */
  console.log('在别处退出');
  click(w, '[data-act="start"]'); await until(() => w.CM.G.run, '开了一局');
  const seedZ = w.CM.G.run.seed; w.CM.G.run.gold = 77;
  await w.BB.auth.client.auth.signOut();
  await until(() => gate(w), '盖上登录页');
  ok(!w.document.querySelector('#overlays .ov'), '开着的浮层都收了');
  await until(() => w.__reloads, '刷新');
  w.CM.store.set('run', { x: 1 }); /* 页面关掉前的最后一次自动存档 */
  left = dump(w); w.close();
  ok(!left['cm.run'] && !left['cm.owner'] && one(JSON.parse(left['cm.stashes'])[zoro.id].run, seedZ).gold === 77, '演到一半的那局替这个账号收了起来，没有变成没主人的进度');
  w = await game(left);
  ok(sealed(w) && !w.document.querySelector('.g-carry'), '回到登录页，不露出上一个人的进度');
  sign(w, 'in', '路飞', 'secret1'); await until(() => inGame(w), '换一个人登录');
  eq([w.CM.net.profile.best, seeds(w.CM.store.get('run'))], [120, ['GUESTRUN']], '换一个账号登录：拿到的是自己的，不带上一个人的');
  /* 这个标签页没收到通知，只是登录信息被清掉了（按后退回来时会这样） */
  w.localStorage.removeItem('bb.auth'); w.dispatchEvent(new w.StorageEvent('storage', { key: 'bb.auth', newValue: null }));
  await until(() => w.__reloads, '登录信息没了也回登录页'); ok(!!gate(w), '登录信息被清掉：盖上登录页');
  left = dump(w); w.close();
  w = await game(left); sign(w, 'in', 'Zoro', 'swords3'); await until(() => inGame(w), '第一个人回来');
  eq([seeds(w.CM.store.get('run')), w.CM.saves.last().gold, w.CM.net.profile.best], [[seedZ], 77, 300], '第一个账号再登录：演到一半的那局原样回来');
  w.close();

  /* 7 两边都有进度 */
  console.log('两边都有进度');
  backend.tables.cm_saves[zoro.id].run = J(zoroRun); backend.tables.cm_saves[zoro.id].run_at = 500;
  backend.tables.cm_saves[zoro.id].profile = { ed: 5, name: '三刀', sigil: '刀', runs: 9, wins: 1, best: 300, bestFloor: 12, bestWon: 0, daily: { day: '20261220', score: 50, floor: 3, won: 0 }, at: 5 };
  const before = clone(backend.tables.cm_saves[zoro.id]);
  const old2 = { 'cm.profile': J({ ed: 5, name: '小偶', sigil: '灯', runs: 2, wins: 1, best: 120, bestFloor: 7, bestWon: 0, daily: { day: '20261224', score: 80, floor: 4, won: 0 }, at: 900 }), 'cm.run': J(guestRun) };
  w = await game(old2); sign(w, 'in', 'zoro', 'swords3'); await until(() => inGame(w), '登录后开场');
  await until(() => runsOf(backend.tables.cm_saves[zoro.id].run).length >= 2, '两局都上云');
  const p2 = backend.tables.cm_saves[zoro.id].profile;
  eq([p2.name, p2.sigil, p2.runs, p2.wins, p2.best, p2.daily.score], ['三刀', '刀', 11, 2, 300, 80], '戏牌加到一起：局数和胜场相加，最高分取高的，艺名印记以账号的为先');
  eq(seeds(backend.tables.cm_saves[zoro.id].run), ['GUESTRUN', 'ZORORUN'], '两局都没演完：不用挑，都收进账号');
  click(w, '[data-act="start"]'); eq([w.document.querySelectorAll('.sv-on').length, w.document.querySelectorAll('.sv-none').length, w.CM.store.get('guest')], [2, 1, null], '点「开始」：两幅挂轴，还空一个位子');
  const slot = seed => w.CM.saves.list().find(x => x.run && x.run.seed === seed).slot;
  click(w, `[data-act="sv-go"][data-n="${slot('ZORORUN')}"]`); eq([w.CM.G.run.seed, w.CM.G.run.floor], ['ZORORUN', 9], '挑账号里的那局：接着演');
  click(w, '[data-act="home"]'); click(w, '[data-act="start"]'); click(w, `[data-act="sv-go"][data-n="${slot('GUESTRUN')}"]`); eq([w.CM.G.run.seed, w.CM.G.run.floor], ['GUESTRUN', 4], '回开场再挑这台设备带来的那局：也接得上');
  click(w, '[data-act="home"]'); await sleep(500);
  const keep = dump(w); w.close();
  /* 云端那份写不进去就关了页面 */
  backend.tables.cm_saves[zoro.id] = clone(before);
  w = await game(old2, x => { x.__noRun = 1; }); { const S = w.CM.saves, f = S.flush; S.flush = () => Promise.resolve(false); sign(w, 'in', 'zoro', 'swords3'); await until(() => inGame(w), '登录后开场'); S.flush = f; }
  const mid = dump(w); w.close(); w = await game(mid); await until(() => runsOf(backend.tables.cm_saves[zoro.id].run).length === 2, '下次补交'); eq([seeds(backend.tables.cm_saves[zoro.id].run), w.CM.net.profile.runs], [['GUESTRUN', 'ZORORUN'], 11], '还没交上去就关了页面：下次进门补交，局数不会重复加'); w.close();

  /* 7b 两台设备轮着玩、同时玩 */
  console.log('两台设备换着玩');
  {
    const cat = addUser('p-cat@bigbraindevbros.github.io', 'meowmeow', 'Cat'), row = () => backend.tables.cm_saves[cat.id], prof = () => row().profile;
    const into = async (st) => { const x = await game(st); if (gate(x) === 'sign') sign(x, 'in', 'cat', 'meowmeow'); await until(() => inGame(x) || gate(x) === 'pick', '进门'); await sleep(30); return x; };
    const win = (x, n = 1) => { for (let i = 0; i < n; i++) x.CM.net.profile.runs++; x.CM.net.saveProfile(); };
    const put = (x, r) => { x.CM.G.run = r; x.CM.ui.save(true); };
    let a = await into(), b = await into();
    win(a, 2); await until(() => row() && prof().runs === 2, '甲存上'); win(b, 3); await until(() => prof().runs === 5, '乙存上');
    eq([prof().runs, b.CM.net.profile.runs], [5, 5], '两台都开着，各演完几局：局数加到一起，不会互相盖掉');
    a.CM.net.profile.best = 700; a.CM.net.saveProfile(); await sleep(60); b.CM.net.profile.name = '猫老板'; b.CM.net.saveProfile(); await sleep(60);
    eq([prof().best, prof().name, prof().runs], [700, '猫老板', 5], '一台破了纪录，一台改了艺名：两样都在');
    backend.loseReply = true; win(a); await until(() => prof().runs === 6, '回信丢了'); await sleep(200);
    eq(prof().runs, 6, '写成了但回信丢了：补存时不会多算一局');
    /* 断网各玩各的 */
    let sa = dump(a), sb = dump(b); a.close(); b.close(); a = await into(sa); b = await into(sb); await sleep(40);
    backend.offline = true; win(a, 4); await until(() => a.CM.net.status === 'readonly', '甲断网'); sa = dump(a); a.close(); backend.offline = false;
    win(b, 2); await until(() => prof().runs === 8, '乙存上'); a = await into(sa); await until(() => prof().runs === 12, '补上');
    eq([prof().runs, a.CM.net.profile.runs], [12, 12], '断网时演完的几局，连上以后补进账号，关过页面也不丢');
    /* 没演完的一局：换设备接着演 */
    const r1 = clone(mkRun(a, 'CATRUN', 3, 10)); put(a, clone(r1)); await until(() => one(row() && row().run, 'CATRUN'), '那局存上');
    const b0 = dump(b); b.close(); b = await into(b0); click(b, '[data-act="continue"]'); eq([b.CM.G.run.seed, b.CM.G.run.floor], ['CATRUN', 3], '换一台设备：接着演同一局');
    const fl = seed => { const r = one(row().run, seed); return r && r.floor; }, step = (x, n) => { const r = x.CM.G.run; for (let i = 0; i < n; i++) { r.floor++; r.path.push(r.floor + '-0'); } x.CM.ui.save(true); };
    step(b, 3); await until(() => fl('CATRUN') === 6, '往前演了');
    step(a, 1); await until(() => /那边演到前面去了/.test(a.document.querySelector('#overlays').textContent), '甲那页停下');
    eq([fl('CATRUN'), a.CM.saves.last().floor, a.__reloads || 0], [6, 6, 0], '旧的那页还开着：不会盖回去，当场说一声，不用刷新');
    click(a, '[data-act="sv-ok"]'); eq(a.CM.G.run.floor, 6, '点一下就从那边演到的地方接着');
    /* 两台各开了一局 */
    a.CM.ui.showTitle(); put(a, clone(mkRun(a, 'AAAA', 4, 20))); step(b, 1); await until(() => fl('AAAA') && fl('CATRUN') === 7, '两局都在云端'); ok(!gate(a) && !gate(b), '两台各演各的一局：都在云端，谁也不打断谁');
    await until(() => seeds(b.CM.store.get('run')).length === 2 || (step(b, 1), 0), '乙也看得到'); ok(true, '两台都看得到两局');
    b.CM.ui.showTitle(); await sleep(500); backend.offline = true; put(b, clone(mkRun(b, 'BBBB', 2, 30))); await sleep(700); ok(b.CM.saves.late && !!b.CM.saves.last(), '断网时开的局先存在这台'); backend.offline = false; sb = dump(b); b.close();
    b = await into(sb); await until(() => fl('BBBB'), '连上补交'); eq(seeds(row().run), ['AAAA', 'BBBB', 'CATRUN'], '断网时开的那局，再进门时自己补上，三局都在');
    click(b, '[data-act="start"]'); eq([b.document.querySelectorAll('.sv-on').length, !!b.document.querySelector('[data-act="sv-new"]')], [3, false], '三个位子都满：不会不声不响盖掉哪一局');
    /* 一台演完了，另一台还留着旧的 */
    sb = dump(b); b.close(); a.CM.G.run.over = 'dead'; a.CM.ui.finishRun(); await until(() => !fl('AAAA'), '演完了'); b = await into(sb);
    await sleep(100); eq(seeds(b.CM.store.get('run')).filter(x => x === 'AAAA'), [], '那一局在别处演完了：这台不会再接着演一遍');
    /* 一台只写局、另一台刚改过戏牌 */
    const n0 = prof().runs; win(a, 1); await until(() => prof().runs === n0 + 1, '甲记了一局'); b.CM.ui.resumeRun(b.CM.saves.last()); step(b, 1); await sleep(700); win(b, 1); await until(() => prof().runs === n0 + 2, '乙再记一局').catch(() => {});
    eq(prof().runs, n0 + 2, '先存了局、再记戏牌：别的设备刚记的那局不会被盖掉');
    a.close(); b.close();
  }

  /* 8 断网 */
  console.log('连不上的时候');
  backend.offline = true;
  w = await game(); sign(w, 'in', 'zoro', 'swords3'); await until(() => err(w), '断网提示');
  eq([err(w), sealed(w)], ['连不上账号服务器，看看网络再试', true], '断网时登录：说连不上，不说密码错，也不说可以先不登录');
  w.close();
  const keepG = Object.assign({}, keep, { 'cm.guest': J({ profile: { ed: 5, name: '', sigil: '影', runs: 3, wins: 0, best: 999, bestFloor: 1, bestWon: 0, daily: null, at: 1 }, run: null }) });
  w = await game(keepG);
  eq([w.BB.auth.status, gate(w), sealed(w)], ['in', 'stop', true], '登录着但云端取不到：停在「再试一次」，不放进去');
  ok(!!JSON.parse(dump(w)['cm.guest']).profile, '还没并进去的进度留着');
  const cloudRun = backend.tables.cm_saves[zoro.id].run;
  w.document.querySelector('[data-g="yes"]').click(); await sleep(40); await until(() => gate(w) === 'stop', '还是连不上'); ok(true, '再试一次还是连不上：还停在这里');
  backend.offline = false;
  w.dispatchEvent(new w.Event('online')); await until(() => inGame(w), '网络回来');
  eq([w.CM.net.status, w.CM.net.profile.best, backend.tables.cm_saves[zoro.id].profile.best, J(seeds(backend.tables.cm_saves[zoro.id].run)) === J(seeds(cloudRun))], ['cloud', 999, 999, true], '网络回来：自己进去了，进度并上了，云端那局没被动过');
  N = w.CM.net;
  /* 进门以后断网：照常演，连上再补 */
  backend.offline = true;
  N.profile.best = 1234; N.saveProfile(); await until(() => N.status === 'readonly', '写不上去');
  ok(!gate(w) && /云端暂时连不上/.test(chip(w)), '演到一半断网：不赶出去，小牌写着云端暂时连不上');
  let r = await N.signOut(); eq([r.ok, r.unsynced, w.BB.auth.status], [false, true, 'in'], '云端连不上时退出：先不退，交给界面问一句');
  backend.offline = false; await N.init(); await until(() => backend.tables.cm_saves[zoro.id].profile.best === 1234, '补存');
  eq(N.status, 'cloud', '网络回来后把断网时的成绩补存到云端');
  const keepZ = dump(w); w.close();
  /* 账号文件没加载出来 */
  w = await open('/changming/', keep, x => { Object.defineProperty(x, 'supabase', { get() { return undefined; }, set() {} }); });
  await until(() => gate(w) === 'stop', '账号没连上'); ok(sealed(w), '账号文件没加载出来：不放进去');
  w.close();

  /* 登录页自己没加载出来 */
  w = await open('/changming/', keep, x => { Object.defineProperty(x.CM, 'gate', { get() { return undefined; }, set() {} }); });
  await until(() => /登录页没加载出来/.test(w.document.body.textContent), '登录页没加载出来'); ok(!w.document.querySelector('#view .menu') && !w.CM.G.run, '登录页文件没加载出来：不开场');
  w.close();

  /* 重做版才有的：进阶，和旧版没演完的局 */
  console.log('进阶和旧版的局');
  const nami = addUser('p-nami@bigbraindevbros.github.io', 'tangerine', 'Nami');
  backend.tables.cm_saves[nami.id] = { user_id: nami.id, profile: { ed: 5, name: '', sigil: '灯', runs: 4, wins: 2, best: 500, bestFloor: 20, bestWon: 1, asc: 2, bestAsc: 1, daily: null, at: 5 }, run: J({ v: 2, deck: [], path: [], savedAt: 3 }), run_at: 3 };
  w = await game({ 'cm.profile': J({ ed: 5, name: '小偶', sigil: '影', runs: 1, wins: 1, best: 90, bestFloor: 5, bestWon: 0, asc: 4, bestAsc: 3, daily: null, at: 9 }), 'cm.run': J({ v: 2, deck: [{ id: 'x' }], path: [], savedAt: 7 }) });
  ok(!/没演完的一局/.test(w.document.querySelector('.g-carry').textContent), '旧版没演完的局演不下去：登录页不说会带进去');
  sign(w, 'in', 'nami', 'tangerine'); await until(() => inGame(w), '登录');
  eq([w.CM.net.profile.asc, w.CM.net.profile.bestAsc, backend.tables.cm_saves[nami.id].profile.asc, w.CM.net.profile.runs], [4, 3, 4, 5], '两边的进阶取高的，存回账号');
  eq([w.CM.store.get('run.old').v, seeds(w.CM.store.get('run')).length, !!w.document.querySelector('.sv-old'), !!w.document.querySelector('[data-act="continue"]')], [2, 0, true, false], '旧版那局收到一边没有删，开场照原来的说法讲一声');
  click(w, '[data-act="profile"]'); const nm = w.document.querySelector('#pf-name'); nm.value = '橘子'; click(w, '[data-act="sig"][data-g="火"]');
  eq(w.document.querySelector('#pf-name').value, '橘子', '名帖里换印记，写到一半的艺名还在');
  click(w, '[data-act="pf-save"]'); eq([w.CM.net.profile.name, w.CM.net.profile.sigil], ['橘子', '火'], '名帖记下了');
  w.close();

  /* ---- 换新版：旧成绩、新旧两张榜、战术、换过来 ---- */
  console.log('旧成绩和旧版榜');
  {
    const T = backend.tables, prof = u => (T.cm_saves[u.id] || {}).profile, tac = u => JSON.parse((prof(u) || {}).tactics || 'null') || [];
    const mk = (n, p, b) => { const u = addUser('p-' + n + '@bigbraindevbros.github.io', 'secret1', n); if (p) T.cm_saves[u.id] = { user_id: u.id, profile: p, run: null, run_at: 0 }; if (b) T.cm_board[u.id] = Object.assign({ user_id: u.id, daily_day: null }, b); return u; };
    const row = (name, best, x) => Object.assign({ name, sigil: '灯', best, best_floor: 27, best_won: true, wins: 1, runs: 5 }, x);
    const oa = mk('olda', { name: '老戏骨', sigil: '灯', runs: 22, wins: 5, best: 1069, bestFloor: 27, bestWon: 1, daily: { day: '20261220', score: 9, floor: 1, won: 0 }, at: 5 }, row('老戏骨', 1069, { runs: 22, wins: 5 }));
    const ob = mk('oldb', null, row('没回来的人', 743)), oc = mk('oldc', null, row('抄完又涨了', 650));
    const today = w0 => w0.CM.net.today();
    const snap = [[oa.id, 1069, 27, 1, 5, 22], [oc.id, 603, 27, 0, 0, 1], ['11111111-0000-4000-8000-000000000001', 470, 16, 0, 0, 1]];
    const withSnap = x => { let v; Object.defineProperty(x, 'BB', { configurable: true, get: () => v, set(n) { v = n; Object.defineProperty(n, 'oldBoard', { configurable: true, get: () => snap, set() {} }); } }); };
    const into = async (name, st, set) => { const x = await game(st, set || withSnap); if (gate(x) === 'sign') sign(x, 'in', name, 'secret1'); await until(() => inGame(x), name + ' 进门'); await x.CM.net.settled(); await sleep(30); return x; };
    let w = await into('olda'), N = w.CM.net;
    eq([N.profile.name, N.profile.sigil, N.profile.best, N.profile.runs, N.profile.wins, N.profile.daily, N.profile.ed, N.profile.old], ['老戏骨', '灯', 0, 0, 0, null, 5, { best: 1069, bestFloor: 27, bestWon: 1, wins: 5, runs: 22 }], '旧账号进新版：艺名印记照旧，旧成绩收进一边，新的从零开始');
    let rows = await N.fetchBoard();
    const olds = N.oldRows(rows);
    eq(olds.slice(0, 5).map(r => [r.name, r.best]), [['老戏骨', 1069], ['没回来的人', 743], ['抄完又涨了', 650], ['已并进别的账号', 470]].slice(0, 5), '旧版榜：四种人都对，谁高用谁');
    eq(rows.filter(r => !r.was).some(r => ['老戏骨', '没回来的人', '抄完又涨了'].includes(r.name)), false, '旧成绩不混进新的总榜');
    click(w, '[data-act="board"]'); await until(() => w.document.querySelector('.ov table'), '榜打开'); 
    ok(!/老戏骨/.test(w.document.querySelector('.ov').textContent), '总榜上没有旧成绩');
    click(w, '.ov [data-act="tab"][data-t="old"]'); const txt = w.document.querySelector('.ov').textContent; ok(/老戏骨/.test(txt) && /1069/.test(txt) && /没回来的人/.test(txt) && w.document.querySelector('.ov tr.me'), '点「旧版」：旧成绩都在，自己那一行标出来');
    /* 演完一局新的 */
    N.recordRun ? N.recordRun(Object.assign(mkRun(w, 'NEWRUN', 6, 1), { mode: 'solo', over: 'dead' }), 210) : 0; 
    if (!N.profile.best) { N.profile.best = 210; N.profile.bestAsc = 3; N.profile.runs = 1; N.saveProfile(); }
    w.close();
    prof(oa).best = 210; prof(oa).runs = 1; prof(oa).bestAsc = 3; prof(oa).ed = 5; prof(oa).old = { best: 1069, bestFloor: 27, bestWon: 1, wins: 5, runs: 22 };
    w = await into('olda'); N = w.CM.net; await sleep(30);
    eq([T.cm_board[oa.id].sigil, T.cm_board[oa.id].best], ['灯e', 210], '新成绩上榜：印记后面带上新版和进阶的记号，不超过两个字');
    rows = await N.fetchBoard(); const me = rows.find(r => r.id === oa.id);
    eq([me.sigil, me.asc, me.was, me.best], ['灯', 3, false, 210], '读回来：印记还是一个字，进阶也在');
    eq(N.oldRows(rows)[0].best, 1069, '有了新成绩，旧版榜上还是原来的分');
    /* 发布时还开着的旧网页写回来 */
    const keepOld = clone(prof(oa)); w.close();
    T.cm_saves[oa.id].profile = Object.assign(clone(keepOld), { best: 1069, bestFloor: 27, bestWon: 1, runs: 23, wins: 5 }); T.cm_saves[oa.id].updated_at = null;
    w = await into('olda'); N = w.CM.net; ok(N.profile.best < 1069 && N.profile.runs === 1 && N.profile.old.best === 1069, '没关的旧网页把旧最高分写回来：认得出，不会混进新成绩'); w.close();
    /* 合并账号退回 */
    T.cm_saves[oa.id].profile = Object.assign(clone(keepOld), { best: 150, runs: 1 }); w = await into('olda'); const st = dump(w); w.close();
    T.cm_saves[oa.id].profile = Object.assign(clone(keepOld), { best: 80, runs: 1, undo: 7 }); T.cm_saves[oa.id].updated_at = null;
    w = await into('olda', st); N = w.CM.net; eq([N.profile.best, N.profile.undo], [80, 7], '合并账号退回以后：云端那份说了算，这台不把合并后的加回去');
    const st2 = dump(w); w.close(); w = await into('olda', st2); w.CM.net.profile.runs++; w.CM.net.saveProfile(); await sleep(80); eq([prof(oa).best, prof(oa).undo, prof(oa).runs], [80, 7, 2], '退回以后接着玩，记号留着，照常存'); w.close();

    console.log('线上现在的榜');
    { const keepB = T.cm_board; T.cm_board = {};
      const R = [['e0b65b23-c99a-45f4-a5b0-802943671254','甲',0,0,false,0,2,'影a'],['5812d035-a37a-4f8f-a297-8a916edc554e','庚',0,0,false,0,1,'影a'],['12d25d3b-a473-4016-9109-f4f791dea94a','丙',603,27,false,0,1,'影'],['546c71f5-a592-49b5-bae6-007463a18c0c','乙',743,27,false,1,4,'影'],['db599c26-aae8-4d12-b055-d4242d23a525','丁',470,16,false,0,1,'影'],['a0c9d308-ba39-4817-8b60-cdb31675b2cc','己',22,1,false,0,1,'影'],['0a92d36b-e1ab-4b53-8e97-87ecd5a5cc02','戊',395,18,false,0,2,'影']];
      const put = (r) => { T.cm_board[r[0]] = { user_id: r[0], name: r[1], best: r[2], best_floor: r[3], best_won: r[4], wins: r[5], runs: r[6], sigil: r[7], daily_day: null }; };
      R.forEach(put); mk('viewer', null, null);
      let x = await into('viewer', {}, () => {}); const show = async () => x.CM.net.oldRows(await x.CM.net.fetchBoard()).map(r => r.name + r.best).join(' ');
      const want = '甲1069 乙743 丙603 丁470 戊395 己22';
      eq(await show(), want, '别人打开旧版榜：榜首换成新行以后 1069 还在');
      click(x, '[data-act="board"]'); await until(() => x.document.querySelector('.ov .tabs') && !/正在翻榜/.test(x.document.querySelector('.ov').textContent), '榜打开');
      console.log('    总榜：' + x.document.querySelector('.ov').textContent.replace(/\s+/g, ' ').slice(0, 80));
      click(x, '.ov [data-act="tab"][data-t="old"]'); console.log('    旧版：' + [...x.document.querySelectorAll('.ov tbody tr')].map(t => t.textContent.replace(/\s+/g, ' ')).join(' | '));
      R.forEach(r => put([r[0], r[1], 0, 0, false, 0, 1, '影a'])); eq(await show(), want, '六个老玩家全都换成新行：旧分一个不少');
      x.close(); T.cm_board = keepB; }
    console.log('战术跟着账号');
    const mkT = (x, i, n) => ({ id: 't' + String(i).padStart(6, 'a'), name: n || '我的打法', rules: [], rest: true, at: 100 + i });
    w = await game({}, withSnap); w.CM.store.set('tactics', { v: 1, on: true, use: 'b_auto', list: [mkT(w, 1, '没登录写的')], gone: {} }); w.CM.store.set('profile', { ed: 5, name: '', sigil: '影', runs: 0, wins: 0, best: 0, tactics: [mkT(w, 1, '没登录写的')], at: 1 }); const g0 = dump(w); w.close();
    const ta = mk('taca'), tb = mk('tacb');
    w = await into('taca', g0); eq([w.CM.tactics.list().map(t => t.name)], [['没登录写的']], '没登录时写的战术跟进账号');
    w.CM.net.profile.runs++; w.CM.net.saveProfile(); await until(() => tac(ta).length, '战术上云');
    eq(tac(ta).length, 1, '战术存到了账号里');
    await w.CM.net.signOut(); const g1 = dump(w); ok(!g1['cm.tactics'], '退出后这台设备上不留战术'); w.close();
    w = await into('tacb', g1); eq(w.CM.tactics.list().length, 0, '换一个人登录：看不到上一个人的战术'); w.close();
    w = await into('taca', {}); eq(w.CM.tactics.list().map(t => t.name), ['没登录写的'], '换一台设备登录：战术跟过来');
    /* 塞满 */
    const TT = w.CM.tactics, when = Object.keys(TT.WHEN).sort((a, b) => b.length - a.length)[0], full = [];
    for (let i = 0; i < 10; i++) full.push({ id: 't' + 'z'.repeat(12) + (i % 10), name: '一二三四五六七八九十', rest: true, at: 1766800000000 + i, rules: Array.from({ length: 8 }, () => ({ w: when, p: 'c:rummage', t: 'fierce', n: 3, h: 1 })) });
    w.CM.net.profile.tactics = full; w.CM.net.profile.name = '名'.repeat(24); w.CM.net.saveProfile(); await sleep(80);
    globalThis.BIG = { size: w.BB.cloud.size(w.CM.net.profile), sent: tac(ta).length, p: clone(w.CM.net.profile), stored: clone(prof(ta)), max: TT.MAX.bytes };
    eq([w.CM.net.status, tac(ta).length], ['cloud', 10], '战术塞满十套、每套八条：都存得上'); w.close();

    console.log('联机、改名、换过来');
    w = await into('tacb', {}, x => { withSnap(x); x.fetch = async () => ({ ok: true, text: async () => x.__next }); });
    eq([!!w.CM.race, !!w.document.querySelector('.gate:not(.out)'), [...w.document.querySelectorAll('script')].map(x => x.getAttribute('src')).filter(x => /race/.test(x)).length], [true, false, 3], '联机文件在'); eq(w.document.title, '长明', '标题去掉「试玩版」');
    click(w, '[data-act="profile"]'); ok(/改名/.test(w.document.querySelector('#overlays .ov').textContent), '名帖里能改用户名'); 
    const now = Date.now; const flip = async h => { Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => h }); w.document.dispatchEvent(new w.Event('visibilitychange')); await sleep(20); };
    const same = w.document.documentElement.innerHTML; w.__next = same + '<script src="main.js?v=ffffffff"></scr' + 'ipt>';
    w.Date.now = () => now() + 120000; await flip(true); await flip(false); eq(w.__reloads || 0, 0, '开着名帖时有新版：先不动'); 
    w.CM.ui.closeOv ? w.CM.ui.closeOv() : 0; w.document.querySelector('#overlays').innerHTML = ''; w.Date.now = () => now() + 240000; await flip(true); await flip(false);
    eq([w.__reloads || 0, !!w.document.querySelector('#view .title')], [1, true], '在开场那一屏：切回来就换成新版'); w.close();
  }

  eq(pageErrors, [], '页面脚本没有报错');
} catch (e) {
  fails.push('测试中断：' + (e && e.stack || e));
  console.log('  ✗ 测试中断：' + (e && e.stack || e));
}
server.close(); if (globalThis.BIG) fs.writeFileSync('/home/user/work/big.json', J(BIG));
console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (pageErrors.length) console.log(pageErrors.join('\n'));
process.exit(fails.length ? 1 : 0);
