/* 测试模式的边角：临时存档像不像真的 localStorage、哪些请求放行哪些拦下、开关怎么跟着标签页走。
   用法：node tests/dev-sandbox-edges.mjs <拼好的网站文件夹>
   “游戏里刷出来的进不进真存档”在 dev-sandbox.mjs 里，这里只管 site-kit/bb-dev.js 自己。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Server, Device, sleep, turnOn, turnOff } from './dev-sandbox-lib.mjs';

const SITE = path.resolve(process.argv[2] || '_site');
const SB = 'https://mvbqerbtkkzmgbphkpam.supabase.co', BS = 'https://renying.evengao6688.workers.dev';
const dev = async (p) => { p.run('bb/bb-dev.js'); };
const device = (opts) => { const s = new Server(), d = new Device(SITE, s, opts); d.ls.setItem('save', '真'); d.ls.setItem('old', '1'); return { s, d }; };
const real = (d) => JSON.stringify([...d.ls.m].filter(([k]) => !/^bb_dev/.test(k)).sort());

/* 1. 临时存档和 localStorage 一个用法 */
{
  const { d } = device(), before = real(d), t = d.tab('zhapiville', dev); await t.open(); const p = await turnOn(t), L = p.w.localStorage;
  assert.notEqual(L, p.realLs); assert.equal(L.getItem('save'), '真'); assert.equal(L.save, '真'); assert.equal(L.getItem('没有'), null); assert.equal(L['没有'], undefined);
  L.setItem('save', 5); L.dot = 'x'; L['old'] = '2'; assert.equal(L.getItem('save'), '5'); assert.equal(L.dot, 'x'); assert.equal(L.getItem('old'), '2');
  L.removeItem('old'); assert.equal(L.getItem('old'), null); assert.equal('old' in L, false); delete L.dot; assert.equal(L.getItem('dot'), null);
  L.setItem('空', ''); assert.equal(L.getItem('空'), ''); assert.ok(Object.keys(L).includes('空')); assert.ok(!Object.keys(L).includes('old'));
  const ks = Array.from({ length: L.length }, (_, i) => L.key(i)); assert.deepEqual([...ks].sort(), Object.keys(L).sort()); assert.equal(L.key(999), null);
  await t.reload(); assert.equal(t.page.w.localStorage.getItem('save'), '5', '刷新以后临时存档还在'); assert.equal(t.page.w.localStorage.getItem('old'), null, '删掉的刷新以后也还是删掉的');
  t.page.w.localStorage.clear(); assert.equal(t.page.w.localStorage.getItem('save'), null); assert.equal(real(d), before, '真的那份一直没动');
  /* 登录的人是谁，两边是同一份 */
  t.page.w.localStorage.setItem('bb.auth', '新的登录'); assert.equal(d.ls.getItem('bb.auth'), '新的登录'); t.page.w.localStorage.removeItem('bb.auth'); assert.equal(d.ls.getItem('bb.auth'), null);
  /* 退出：按下去到刷新完之间写的也不算 */
  const q = t.page; q.w.BB.dev.revoke(); q.w.localStorage.setItem('save', '晚了一步'); assert.equal(q.w.BB.dev.isSandbox(), true, '刷新之前仍然算测试页面');
  await assert.rejects(q.w.fetch(SB + '/rest/v1/cz_saves', { method: 'PATCH', body: '{}' }), /Failed to fetch/); await t.settle();
  assert.equal(t.page.w.localStorage.getItem('save'), '真'); assert.equal(real(d), before); assert.ok(![...t.ss.m.keys()].some((k) => /^bb_dev/.test(k)), '退出以后什么都不留');
}

/* 2. 放不下的留在内存里，不报错，也不写到真的那份里 */
{
  const { d } = device(), before = real(d), t = d.tab('changming', dev); await t.open(); const p = await turnOn(t);
  const set = t.ss.setItem.bind(t.ss); p.w.sessionStorage.setItem = (k, v) => { if (String(v).length > 1000) throw new Error('QuotaExceededError'); set(k, v); };
  p.w.localStorage.setItem('big', 'x'.repeat(5000)); assert.equal(p.w.localStorage.getItem('big').length, 5000); p.w.localStorage.setItem('big', 'small'); assert.equal(p.w.localStorage.getItem('big'), 'small'); assert.equal(real(d), before);
}

/* 3. 请求：只看不改的放行，会改东西的一律当断网；没见过的新功能默认拦下 */
{
  const { s, d } = device(), t = d.tab('bladeshadow', dev); await t.open(); const p = await turnOn(t), f = p.w.fetch; s.log.length = 0;
  const go = [['GET', SB + '/rest/v1/cz_saves?user_id=eq.1'], ['POST', SB + '/rest/v1/rpc/cz_towns'], ['POST', SB + '/rest/v1/rpc/fo_wallet', '{"p_carry":null}'], ['POST', SB + '/auth/v1/token?grant_type=refresh_token'], ['POST', SB + '/auth/v1/logout'],
    ['GET', BS + '/api/profile'], ['POST', BS + '/api/refresh'], ['POST', 'https://bbarcade.fun/x']];
  const no = [['PATCH', SB + '/rest/v1/cz_saves?user_id=eq.1'], ['POST', SB + '/rest/v1/cm_board'], ['DELETE', SB + '/rest/v1/cz_players'], ['POST', SB + '/rest/v1/rpc/fo_earn', '{}'], ['POST', SB + '/rest/v1/rpc/fo_rank', '{}'], ['POST', SB + '/rest/v1/rpc/fo_rank_begin', '{}'], ['POST', SB + '/rest/v1/rpc/fo_rank_finish', '{}'], ['POST', SB + '/rest/v1/rpc/fo_wallet', '{"p_carry":{"shells":9}}'], ['POST', SB + '/rest/v1/rpc/cz_xmas_got'], ['POST', SB + '/rest/v1/rpc/even_new_thing'],
    ['PUT', SB + '/auth/v1/user'], ['POST', SB + '/functions/v1/town'], ['POST', BS + '/api/profile'], ['POST', BS + '/api/whatever'], ['POST', 'https://new-server.example/score']];
  for (const [method, url, body] of go) await f(url, { method, body });
  for (const [method, url, body] of no) await assert.rejects(f(url, { method, body }), { name: 'TypeError' }, method + ' ' + url + ' 应该拦下');
  await assert.rejects(f(new p.w.Request(SB + '/rest/v1/cz_saves', { method: 'POST', body: '{}' })), { name: 'TypeError' }, '用 Request 写的也要拦');
  assert.equal(p.w.navigator.sendBeacon(BS + '/api/stats', '{}'), false); assert.throws(() => new p.w.WebSocket('wss://renying.evengao6688.workers.dev/api/world/line/1')); assert.ok(new p.w.WebSocket(SB.replace('https', 'wss') + '/realtime/v1/websocket'));
  const r = await f(BS + '/api/register', { method: 'POST', body: '{}' }); assert.equal(r.status, 403, '注册要说清楚为什么不行，不然游戏会当断网，悄悄建一个本机账号'); assert.match((await r.json()).error, /测试模式/);
  await sleep(10); assert.deepEqual(s.writes().map((x) => x.path), []);
}

/* 4. 开关：主站当场打开，再进游戏就是测试模式；游戏里先问一句再刷新；手机上一个标签页退出，别的跟着退出 */
{
  const { d } = device(), before = real(d), t = d.tab('', dev), hub = await t.open(); await turnOn(t); assert.equal(t.page, hub, '主站不用刷新'); assert.ok(hub.button('.bb-dev-note'), '有一条提示');
  hub.leave(); const g = d.tab('faceoff', dev); g.ss = t.ss; await g.open(); assert.ok(g.page.w.BB.dev.isAuthorized()); g.page.w.localStorage.setItem('save', '测'); g.page.button('.bb-dev-note').querySelector('button').click(); await g.settle();
  assert.ok(!g.page.w.BB.dev.isAuthorized(), '提示上的“退出”能退出'); assert.equal(real(d), before); assert.ok(!g.page.button('.bb-dev-note'), '正常模式没有提示');
  const page = g.page; await page.hold(); assert.ok(!page.wantReload && !page.w.BB.dev.isAuthorized(), '在游戏里碰到左上角，不会自己打开'); assert.ok(page.button('[data-act="sandbox"]')); page.button('[data-act="cancel"]').click();
  page.doc.pointerLockElement = page.doc.body; await page.hold(); assert.ok(!page.button('[data-act="sandbox"]'), '瞄准的时候按住不放，不弹面板');
}
{
  const { d } = device({ mobile: true }), a = d.tab('zhapiville', dev), b = d.tab('changming', dev), c = d.tab('faceoff', dev); await c.open(); await a.open(); await turnOn(a); await b.open(); assert.ok(b.page.w.BB.dev.isAuthorized());
  a.page.w.localStorage.setItem('save', 'a'); assert.equal(b.page.w.localStorage.getItem('save'), '真', '两个标签页的临时存档互不相干');
  a.page.w.BB.dev.updateSettings({ speed_multiplier: 50 }); b.page.fire('storage', { key: 'bb_dev_mobile_v1' }); assert.ok(!b.page.wantReload, '别处换个倍数，不打断这一页');
  await turnOff(a); b.page.fire('storage', { key: 'bb_dev_mobile_v1' }); c.page.fire('storage', { key: 'bb_dev_mobile_v1' }); assert.ok(b.page.wantReload); assert.ok(!c.page.wantReload, '正常的那一页不受打扰'); await b.settle(); assert.ok(!b.page.w.BB.dev.isAuthorized());
}
/* 按“后退”回到浏览器留着的旧页面：和开关对不上就刷新 */
{
  const { d } = device(), t = d.tab('changming', dev), p = await t.open(); p.fire('pageshow', { persisted: true }); assert.ok(!p.wantReload); t.ss.setItem('bb_dev_session_v1', JSON.stringify({ mode: 'sandbox', sid: 'x' })); p.fire('pageshow', { persisted: true }); assert.ok(p.wantReload);
}
/* 5. 上线以前就开着测试模式的人：开关还认，存档从真的那份重新开始 */
{
  const { d } = device({ mobile: true }); d.ls.setItem('bb_dev_mobile_v1', JSON.stringify({ mode: 'sandbox', hash: '', speed_multiplier: 100 })); const t = d.tab('changming', dev); await t.open(); assert.equal(t.page.w.BB.dev.speedMultiplier(), 100); assert.notEqual(t.page.w.localStorage, t.page.realLs);
  t.page.w.localStorage.setItem('save', '测'); await t.reload(); assert.equal(t.page.w.localStorage.getItem('save'), '测'); await t.close(); await t.open(); assert.equal(t.page.w.localStorage.getItem('save'), '真');
}
/* 6. 换不上临时存档的浏览器：宁可不开测试模式 */
{
  const { d } = device(), before = real(d), t = d.tab('zhapiville', async (p) => { Object.defineProperty(p.w, 'localStorage', { configurable: false, value: p.realLs }); await dev(p); }); await t.open(); await assert.rejects(turnOn(t), /没打开/); assert.equal(real(d), before); assert.equal(t.page.w.localStorage, t.page.realLs);
}
/* 7. 每个页面都把 bb-dev.js 放在读存档的脚本前面；《刃影》框里的青锋行也跟着 */
{
  const html = (f) => fs.readFileSync(path.join(SITE, f), 'utf8'), first = (f, dev2, save) => { const h = html(f), a = h.indexOf(dev2), b = h.indexOf(save); assert.ok(a > 0 && b > 0 && a < b, f + '：' + dev2 + ' 要在 ' + save + ' 前面'); };
  first('zhapiville/index.html', 'bb/bb-dev.js', 'cloud-save.js'); first('changming/index.html', 'bb/bb-dev.js', 'cloud-bb.js'); first('faceoff/index.html', 'bb/bb-dev.js', 'assets/pack-'); first('bladeshadow/index.html', 'bb/bb-dev.js', "localStorage.getItem('renying-lang')"); first('bladeshadow/assets/qingfengxing.html', 'BB.dev.isolate(window)', 'localStorage');
  const { d } = device(), before = real(d), t = d.tab('bladeshadow', dev); await t.open(); const p = await turnOn(t), frame = d.tab('bladeshadow', async () => {}); await frame.open(); const code = /<script>(try \{ if \(parent.*?)<\/script>/.exec(html('bladeshadow/assets/qingfengxing.html'))[1];
  frame.page.w.parent = p.w; frame.page.run('qfx-head', code); frame.page.w.localStorage.setItem('qfx2', '刷的'); assert.equal(real(d), before); assert.equal(p.w.localStorage.getItem('qfx2'), '刷的');
}
console.log('dev-sandbox-edges.mjs: 全过'); process.exit(0);
