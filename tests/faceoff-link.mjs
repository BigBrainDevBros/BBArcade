/* FaceOff 搬到 bbarcade.fun/faceoff 以后，老玩家的东西丢不丢、登录通不通。真浏览器，两个网址，假的账号服务器。
   用法：node tests/faceoff-link.mjs <装好的网站> <FaceOff 源码> <node_modules> [rules|play [第几个]]
   node_modules 里要有 playwright-core 和 @sparticuz/chromium。
   rules：规矩（不装游戏本体，快）；play：装上整个游戏从头走一遍。不写就都跑。 */
import { browser, server, computer, ls, OLD, NEW, HUB } from './faceoff-lib.mjs';
const [, , SITE, GAME, MODS, ONLY] = process.argv;
if (!MODS) { console.error('用法：node tests/faceoff-link.mjs <装好的网站> <FaceOff 源码> <node_modules> [rules|play]'); process.exit(2); }
let good = 0, bad = 0;
const ok = (c, name, more) => { if (c) { good++; console.log('  ok  ' + name); } else { bad++; console.log('FAIL  ' + name + (more === undefined ? '' : '  ' + JSON.stringify(more).slice(0, 400))); } };
const until = async (f, ms = 40000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { try { v = await f(); } catch { v = null; } if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };
const J = (t) => { try { return JSON.parse(t); } catch { return null; } };

/* ---- 数据 ---- */
const hash = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); };
const idFor = (uid) => 'l:c' + hash(uid, 2166136261) + hash(uid + '~', 40389);
const T0 = Date.now() - 864e5 * 3;
function rank(id, name, n, each = 30) { /* 打过 n 局的段位存档 */
  const net = { matches: n, wins: n, losses: 0, draws: 0 };
  return { v: 1, id, kind: 'local', name, face: '', bili: null, sk: 'a'.repeat(32), createdAt: T0, updatedAt: T0 + n * 1000, rank: { rp: n * each, mmr: 1000 + n * 5, peak: n * each, placed: Math.min(5, n), shield: 0, floorLosses: 0, games: n, base: { rp: 0, seq: 0 } },
    stats: { matches: n, wins: n, losses: 0, draws: 0, kills: n * 9, deaths: n, weapons: {}, net, bot: { matches: 0, wins: 0, losses: 0, draws: 0 }, streak: n, bestStreak: n },
    history: Array.from({ length: n }, (_, i) => ({ seq: i + 1, t: T0 + i * 1000, mode: 'net', tag: 'ranked', res: 'win', d: each, dm: 5, map: 'dust', score: [9, 1], opp: 'x' })), curve: [], pending: null };
}
const zrec = (w) => ({ runs: [{ date: '2026-12-20T10:00:0' + (w % 10) + '.000Z', wave: w, kills: w * 10 }], best: { wave: w, kills: w * 10 } });
const meta = (o) => ({ v: 1, shells: 0, earned: 0, sign: { last: '', streak: 0, total: 0 }, paints: ['stock'], equip: {}, tut: {}, seen: {}, touchSens: 1, knives: [], knife: 'stock', gfx: 'real', ink: 'full', career: { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, headshots: 0, damage: 0, byMap: {} }, ...o });
const fo = (s, u) => JSON.stringify({ access: s.access_token, refresh: s.refresh_token, exp: s.expires_at * 1000, uid: u.uid, name: u.name, dom: 0 });
/* 在某个网址上放好存档再打开它（用一个不跑任何脚本的地址） */
async function fill(C, at, keys) { const p = await C.tab(at + 'no-such-page'); await p.evaluate((k) => { for (const x in k) localStorage.setItem(x, typeof k[x] === 'string' ? k[x] : JSON.stringify(k[x])); }, keys); await p.close(); }
async function peek(C, at) { const p = await C.tab(at + 'no-such-page'), o = await ls(p); await p.close(); return o; }
const started = (p) => until(() => p.evaluate(() => location.pathname === '/faceoff/' && window.__started), 15000);

/* ---- 规矩（游戏本体换成一个空文件） ---- */
const rules = {
  async '没登录过的老玩家：原样搬来，只去一趟'(br) {
    const S = server(), C = await computer(br, S, SITE, GAME, { light: true });
    const keys = { 'faceoff.meta.v1': meta({ shells: 90, gfx: 'cel' }), 'faceoff.settings.v1': { sens: 1.7 }, 'fo.zombie.records.v1': zrec(12), fo_radar: '3', 'faceoff.acct.v1': { v: 1, current: 'l:me', list: [{ id: 'l:me' }], legacy: {} }, 'faceoff.acct.v1.l:me': rank('l:me', '老玩家', 4), 'bb.auth': 'not ours', 'cm.save': '1' };
    await fill(C, OLD, keys);
    const p = await C.tab(NEW + '?x=1#room'); ok(await started(p), '游戏启动了');
    const o = await ls(p);
    ok(['faceoff.meta.v1', 'faceoff.settings.v1', 'fo.zombie.records.v1', 'fo_radar', 'faceoff.acct.v1', 'faceoff.acct.v1.l:me'].every((k) => o[k] === (typeof keys[k] === 'string' ? keys[k] : JSON.stringify(keys[k]))), '每一项一字不差', Object.keys(o));
    ok(!('cm.save' in o) && o['bb.auth'] === undefined, '不是 FaceOff 的不搬');
    ok(p.url() === NEW + '?x=1#room', '网址恢复成来的时候的样子', p.url());
    ok(C.visits.filter((v) => /carry/.test(v)).length === 1, '去了一趟');
    ok((await p.evaluate(() => window.__started)) === 1, '游戏只启动一次');
    await p.reload(); await started(p); const p2 = await C.tab(NEW); await started(p2);
    ok(C.visits.filter((v) => /carry/.test(v)).length === 1, '以后不再去');
    const was = await peek(C, OLD); ok(JSON.stringify(was) === JSON.stringify(Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]).sort((a, b) => Object.keys(was).indexOf(a[0]) - Object.keys(was).indexOf(b[0])))), '老网址上的一份没动');
    ok(!C.errors.length, '没有报错', C.errors); await C.close();
  },
  async '登录凭证从来不搬'(br) {
    const S = server(), u = S.add('Ann', {}), C = await computer(br, S, SITE, GAME, { light: true });
    await fill(C, OLD, { 'faceoff.auth.v1': fo(S.issue(u), u), 'faceoff.meta.v1': meta({ tut: { a: 1 } }), 'faceoff.sync.zombie.v1': u.uid, 'fo.zombie.records.v1': zrec(5) });
    let hash = ''; const p = await C.ctx.newPage(); p.on('framenavigated', (f) => { if (/#fo=/.test(f.url())) hash = f.url(); });
    await p.goto(NEW, { waitUntil: 'commit' }); ok(await started(p), '启动'); const o = await ls(p);
    ok(!o['faceoff.auth.v1'] && !o['bb.auth'], '这边没有登录');
    ok(!/rt\d/.test(JSON.stringify(o)), '哪里都没有凭证');
    ok(J(o['faceoff.sync.left.v1'])?.uid === u.uid && J(o['faceoff.sync.left.v1']).mine.zm.rec.best.wave === 5, '进度按人收好，等他登录', o['faceoff.sync.left.v1']);
    ok(!o['fo.zombie.records.v1'], '没登录的人看不到别人的纪录'); await C.close();
  },
  async '老网址打不开、没有那一页、很慢：照常玩，下次再搬'(br) {
    await Promise.all([[false, '打不开'], [404, '没有那一页'], ['slow', '一直不回']].map(async ([how, name]) => {
      const S = server(), C = await computer(br, S, SITE, GAME, { light: true }); await fill(C, OLD, { fo_radar: '2', 'faceoff.meta.v1': meta({ gfx: 'cel' }) });
      C.old = how; let p = await C.tab(NEW); const t = Date.now(); ok(await started(p), name + '：游戏照常启动'); ok(Date.now() - t < 6000, name + '：没让人久等', Date.now() - t);
      ok(!(await ls(p))['faceoff.hub.moved'], name + '：记着还没搬'); await p.close(); C.old = true;
      p = await C.tab(NEW); await started(p); ok((await ls(p)).fo_radar === '2', name + '：下次来搬好了'); await C.close();
    }));
  },
  async '别人造的搬家链接不收'(br) {
    const S = server(), C = await computer(br, S, SITE, GAME, { light: true }); C.old = false;
    const evil = Buffer.from(JSON.stringify({ v: 1, uid: '', keys: { fo_radar: '9', 'faceoff.meta.v1': '{"shells":999999}' } })).toString('base64url');
    const p = await C.tab(NEW + '#fo=aaaaaaaaaaaaaaaa.p' + evil); await started(p); const o = await ls(p);
    ok(!o.fo_radar && !o['faceoff.meta.v1'], '一个字没收'); ok(!/#fo=/.test(p.url()), '网址里的也清掉了', p.url());
    C.old = true; const q = await C.tab(OLD + 'carry.html'); await until(() => q.url() === NEW); ok(q.url() === NEW, '自己打开 carry.html：直接到新网址', q.url()); await C.close();
  },
  async '首页登录了：进来就是同一个人'(br) {
    const S = server(), u = S.add('Bob'), C = await computer(br, S, SITE, GAME, { light: true }), s = S.issue(u); C.old = false;
    await fill(C, NEW, { 'bb.auth': s }); const p = await C.tab(NEW); await started(p); const f = J((await ls(p))['faceoff.auth.v1']);
    ok(f && f.uid === u.uid && f.access === s.access_token && f.refresh === s.refresh_token && f.name === 'Bob' && f.exp === s.expires_at * 1000 && f.dom === 0, '登录带进来了', f);
    /* 游戏里退出 */
    await p.evaluate(() => localStorage.removeItem('faceoff.auth.v1')); ok(!(await ls(p))['bb.auth'], '游戏里退出，首页也退出');
    /* 游戏里换个人登录 */
    const v = S.add('Cid'), t = S.issue(v); await p.evaluate((x) => localStorage.setItem('faceoff.auth.v1', x), fo(t, v)); const h = J((await ls(p))['bb.auth']);
    ok(h && h.user.id === v.uid && h.user.user_metadata.username === 'Cid' && h.refresh_token === t.refresh_token && h.expires_at === t.expires_at, '游戏里登录，首页也登录', h);
    /* 首页退出 */
    await p.close(); await fill(C, NEW, {}); const q = await C.tab(HUB + 'no-such-page'); await q.evaluate(() => localStorage.removeItem('bb.auth')); await q.close();
    const r = await C.tab(NEW); await started(r); ok(!(await ls(r))['faceoff.auth.v1'], '首页退出，进来也是退出的'); await C.close();
  },
  async '首页换了人：各是各的'(br) {
    const S = server(), a = S.add('Ann', { career: { matches: 1 } }), b = S.add('Bob'), C = await computer(br, S, SITE, GAME, { light: true }); C.old = false;
    const m = meta({ career: { matches: 7, wins: 7, kills: 50 }, tut: { x: 1 }, gfx: 'cel' });
    await fill(C, NEW, { 'faceoff.auth.v1': fo(S.issue(a), a), 'faceoff.hub.owner': a.uid, 'faceoff.meta.v1': m, 'faceoff.sync.zombie.v1': a.uid, 'fo.zombie.records.v1': zrec(9), 'faceoff.acct.v1': { v: 1, current: idFor(a.uid), list: [{ id: idFor(a.uid) }], legacy: {} }, ['faceoff.acct.v1.' + idFor(a.uid)]: rank(idFor(a.uid), 'Ann', 6), 'faceoff.sync.base.v1': { uid: a.uid, stamp: a.at, data: a.data }, 'bb.auth': S.issue(b) });
    let p = await C.tab(NEW); await started(p); let o = await ls(p);
    ok(J(o['faceoff.auth.v1']).uid === b.uid, '现在是 Bob'); ok(!o['fo.zombie.records.v1'] && !(J(o['faceoff.meta.v1']).career || {}).kills, 'Ann 的成绩不会算给 Bob');
    ok(J(o['faceoff.meta.v1']).gfx === 'cel', '设备上的设置留着');
    const q = J(o['faceoff.hub.left']); ok(q && q.length === 1 && q[0].uid === a.uid && q[0].mine.career.kills === 50 && q[0].mine.zm.rec.best.wave === 9 && q[0].mine.acct.rank.games === 6 && q[0].base.stamp === a.at, 'Ann 没交上去的收好了', q);
    await p.close(); await fill(C, NEW, { 'bb.auth': S.issue(a) }); p = await C.tab(NEW); await started(p); o = await ls(p);
    ok(J(o['faceoff.meta.v1']).career.kills === 50 && J(o['fo.zombie.records.v1']).best.wave === 9 && J(o['faceoff.sync.base.v1']).uid === a.uid && o['faceoff.sync.zombie.v1'] === a.uid, 'Ann 回来，都还在');
    ok(!J(o['faceoff.hub.left'])?.some((x) => x.uid === a.uid), '收好的那份取走了'); await C.close();
  },
  async '两边都玩过：两份都在'(br) {
    const S = server(), a = S.add('Ann'), C = await computer(br, S, SITE, GAME, { light: true });
    await fill(C, OLD, { 'faceoff.auth.v1': fo(S.issue(a), a), 'faceoff.meta.v1': meta({ career: { matches: 2, kills: 20 } }), 'faceoff.sync.zombie.v1': a.uid, 'fo.zombie.records.v1': zrec(8), 'faceoff.settings.v1': { sens: 2 }, fo_radar: '3' });
    await fill(C, NEW, { 'faceoff.auth.v1': fo(S.issue(a), a), 'bb.auth': S.issue(a), 'faceoff.hub.owner': a.uid, 'faceoff.meta.v1': meta({ career: { matches: 1, kills: 5 } }), 'faceoff.sync.zombie.v1': a.uid, 'fo.zombie.records.v1': zrec(3), fo_radar: '1' });
    const p = await C.tab(NEW); await started(p); const o = await ls(p), q = J(o['faceoff.hub.left']);
    ok(J(o['fo.zombie.records.v1']).best.wave === 3 && q?.[0].mine.zm.rec.best.wave === 8 && q[0].mine.career.kills === 20, '现在的继续用，搬来的排着队', q);
    ok(o.fo_radar === '1' && J(o['faceoff.settings.v1']).sens === 2, '设置只补没有的');
    /* 现在这份交到云上以后，再来一次就轮到搬来的 */
    await p.evaluate(([uid]) => { const m = JSON.parse(localStorage['faceoff.meta.v1']), d = {}; for (const k in m) if (!['v', 'seen', 'touchSens', 'gfx', 'ink'].includes(k)) d[k] = m[k]; d.zm = { rec: JSON.parse(localStorage['fo.zombie.records.v1']) }; localStorage.setItem('faceoff.sync.base.v1', JSON.stringify({ uid, stamp: 'x', data: d })); }, [a.uid]);
    await p.reload(); await started(p); const n = await ls(p); ok(J(n['fo.zombie.records.v1']).best.wave === 8 && J(n['faceoff.meta.v1']).career.kills === 20 && !n['faceoff.hub.left'], '交上去以后就换上来合并', n['faceoff.hub.left']); await C.close();
  },
  async '本机缺了段位或僵尸纪录：不会拿空的盖掉云上的'(br) {
    const S = server(), a = S.add('Ann', { career: { matches: 3 }, acct: rank(idFor('u1000000-0000-4000-8000-000000000000'), 'Ann', 3), zm: { rec: zrec(9) } }), C = await computer(br, S, SITE, GAME, { light: true }); C.old = false;
    await fill(C, NEW, { 'bb.auth': S.issue(a), 'faceoff.auth.v1': fo(S.issue(a), a), 'faceoff.meta.v1': meta(), 'faceoff.sync.base.v1': { uid: a.uid, stamp: a.at, data: a.data } });
    const p = await C.tab(NEW); await started(p); const o = await ls(p);
    ok(J(o['faceoff.acct.v1.' + idFor(a.uid)])?.rank.rp === 90 && J(o['faceoff.acct.v1'])?.list[0].id === idFor(a.uid) && J(o['fo.zombie.records.v1'])?.best.wave === 9, '补回来了', Object.keys(o)); await C.close();
  },
  async '续期：两边不抢同一张凭证'(br) {
    const S = server(), u = S.add('Bob'), C = await computer(br, S, SITE, GAME, { light: true }); C.old = false;
    const s = S.issue(u, 30); await fill(C, NEW, { 'bb.auth': s }); const p = await C.tab(NEW); await started(p);
    const go = (rt) => p.evaluate(async (rt) => { const r = await fetch('https://mvbqerbtkkzmgbphkpam.supabase.co/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: {}, body: JSON.stringify({ refresh_token: rt }) }); return [r.status, await r.json()]; }, rt);
    const n = S.issue(u); await p.evaluate((x) => localStorage.setItem('bb.auth', JSON.stringify(x)), n); const before = S.log.length;
    let [st, b] = await go(s.refresh_token); ok(st === 200 && b.refresh_token === n.refresh_token && b.user.id === u.uid, '首页刚换过：用首页的', b); ok(S.log.length === before, '没有拿旧的去问服务器');
    [st, b] = await go(n.refresh_token); ok(st === 200 && b.refresh_token !== n.refresh_token, '首页没换：自己去换');
    await p.evaluate((x) => localStorage.setItem('faceoff.auth.v1', JSON.stringify(x)), { access: b.access_token, refresh: b.refresh_token, exp: b.expires_at * 1000, uid: u.uid, name: 'Bob' });
    ok(J((await ls(p))['bb.auth']).refresh_token === b.refresh_token, '换来的也给首页');
    await p.evaluate(() => localStorage.removeItem('bb.auth')); [st, b] = await go(b.refresh_token); await p.evaluate((x) => localStorage.setItem('faceoff.auth.v1', JSON.stringify(x)), { access: b.access_token, refresh: b.refresh_token, exp: b.expires_at * 1000, uid: u.uid, name: 'Bob' });
    ok(!(await ls(p))['bb.auth'], '首页已经退出：续期不会把它又登回去'); await C.close();
  },
  async '没登录攒的弹壳，带给新账号'(br) {
    const S = server(); S.wallet = true; const u = S.add('New'), C = await computer(br, S, SITE, GAME, { light: true }); C.old = false;
    await fill(C, NEW, { 'faceoff.meta.v1': meta({ shells: 120, paints: ['stock', 'p1'] }), 'bb.auth': S.issue(u) }); const p = await C.tab(NEW); await started(p);
    const ask = () => p.evaluate(() => fetch('https://mvbqerbtkkzmgbphkpam.supabase.co/rest/v1/rpc/fo_wallet', { method: 'POST', headers: { Authorization: 'Bearer ' + JSON.parse(localStorage['faceoff.auth.v1']).access }, body: '{"p_carry":null}' }).then((r) => r.json()));
    const w = await ask(); ok(w.wallet.shells === 120 && w.wallet.paints.includes('p1'), '带上了', w); await ask(); ok(S.log.filter((x) => /fo_wallet/.test(x[1]) && x[2].p_carry).length === 1, '只带一次'); await C.close();
  },
};

/* ---- 整个游戏从头走一遍 ---- */
const menu = (p) => until(() => p.evaluate(() => { const b = document.getElementById('boot'); return (!b || getComputedStyle(b).display === 'none' || +getComputedStyle(b).opacity === 0) && !!document.querySelector('.fo-menu'); }), 60000);
const gate = (p, ms) => until(() => p.evaluate(() => !!document.querySelector('.fm-gate input[data-f=name]')), ms || 60000);
async function signin(p, name, pass, reg) { if (reg) await p.click('.fm-gate [data-a=tab-reg]'); await p.fill('.fm-gate [data-f=name]', name); await p.fill('.fm-gate [data-f=pass]', pass); if (await p.locator('.fm-gate [data-f=pass2]').count()) await p.fill('.fm-gate [data-f=pass2]', pass); await p.click('.fm-gate [data-a=go]'); }
const play = {
  async '老玩家从首页的机器进来，什么都在'(br) {
    const S = server(), id = (u) => idFor(u), a = S.add('Ann'); a.data = { career: { matches: 6, wins: 6, losses: 0, draws: 0, kills: 54, deaths: 6, headshots: 0, damage: 0, byMap: {} }, tut: {}, acct: rank(id(a.uid), 'Ann', 6), zm: { rec: zrec(4) } };
    const C = await computer(br, S, SITE, GAME); let p = await C.tab(OLD); ok(await gate(p), '老网址：登录页'); await signin(p, 'Ann', 'secret1');
    await until(async () => { const o = await ls(p); return J(o['faceoff.acct.v1.' + id(a.uid)])?.rank.games === 6; }); await until(() => a.data.sync, 15000);
    /* 断网以后又打出来的：只在这台电脑上 */
    S.down = true; await p.evaluate((z) => { localStorage.setItem('fo.zombie.records.v1', JSON.stringify(z)); const s = JSON.parse(localStorage['faceoff.settings.v1'] || '{}'); s.testmark = 7; localStorage.setItem('faceoff.settings.v1', JSON.stringify(s)); }, { runs: [zrec(17).runs[0], zrec(4).runs[0]], best: zrec(17).best });
    await p.goto('about:blank'); await p.close(); const old = await peek(C, OLD); S.down = false;
    ok(a.data.zm.rec.best.wave === 4, '云上还是旧的一份');
    p = await C.tab(HUB); await p.evaluate((s) => localStorage.setItem('bb.auth', JSON.stringify(s)), S.issue(a)); await p.reload(); await p.waitForTimeout(500);
    await p.click('.machine[data-id=faceoff] .cab-start'); ok(await until(() => p.url() === NEW, 20000), '点机器到了 /faceoff/', p.url());
    ok(await menu(p), '游戏开了'); ok(!(await p.evaluate(() => !!document.querySelector('.fm-gate'))), '不用再登录');
    ok(await until(() => a.data.zm.rec.best.wave === 17, 30000), '断网时打的僵尸纪录进了账号', a.data.zm);
    const o = await ls(p), s = J(o['faceoff.acct.v1.' + id(a.uid)]);
    ok(s && s.rank.rp === 180 && s.rank.games === 6 && s.history.length === 6, '段位还在', s && s.rank); ok(a.data.acct.rank.rp === 180 && a.data.career.kills === 54, '账号里的段位和战绩没变', a.data.acct.rank);
    ok(J(o['faceoff.settings.v1'])?.testmark === 7 || J(old['faceoff.settings.v1'])?.testmark === 7 && Object.keys(J(old['faceoff.settings.v1'])).every((k) => k === 'testmark' || JSON.stringify(J(o['faceoff.settings.v1'])[k]) === JSON.stringify(J(old['faceoff.settings.v1'])[k])), '设置还在', o['faceoff.settings.v1']);
    ok(!Object.keys(o).some((k) => /\.bad$/.test(k)), '游戏没说存档坏了');
    await p.screenshot({ path: '/tmp/e2e/old-player.png', timeout: 30000 }).catch(() => {});
    ok(!C.errors.length, '没有报错', C.errors); await C.close();
  },
  async '新玩家在游戏里注册，首页也登录了；退出也一样'(br) {
    const S = server(), C = await computer(br, S, SITE, GAME); C.old = 404; const p = await C.tab(NEW); ok(await gate(p), '登录页'); await signin(p, 'Newbie', 'secret1', true);
    ok(await until(() => Object.values(S.users).length === 1 && p.evaluate(() => !document.querySelector('.fm-gate')), 30000), '注册成功'); const u = Object.values(S.users)[0];
    ok(J((await ls(p))['bb.auth'])?.user.id === u?.uid, '首页也是这个人'); ok(await until(() => u.data.sync, 20000), '进度开始进账号');
    const h = await C.tab(HUB); await h.waitForTimeout(1500); ok(/Newbie/.test(await h.evaluate(() => document.body.innerText + [...document.querySelectorAll('[aria-label],[title]')].map((x) => x.getAttribute('aria-label') + x.title).join(' '))), '首页认得出名字'); ok(J((await ls(h))['bb.auth'])?.user.id === u?.uid, '首页没把登录弄丢');
    await p.reload(); ok(await menu(p), '刷新后直接进'); ok(!(await p.evaluate(() => !!document.querySelector('.fm-gate'))), '刷新不用再登录');
    ok(!C.errors.length, '没有报错', C.errors); await C.close();
  },
  async '凭证快到期时进来：换新的，两边都还登录着'(br) {
    const S = server(), u = S.add('Bob', { career: { matches: 3, kills: 9 } }), C = await computer(br, S, SITE, GAME); C.old = false; await fill(C, NEW, { 'bb.auth': S.issue(u, 20) });
    const p = await C.tab(NEW); ok(await menu(p), '游戏开了'); ok(await until(() => u.data.sync, 30000), '进度同步了'); const o = await ls(p);
    ok(J(o['bb.auth']).refresh_token === J(o['faceoff.auth.v1']).refresh && S.live[J(o['bb.auth']).refresh_token] === u.uid, '两边是同一张新凭证，还有效'); ok(u.data.career.kills === 9, '战绩没变');
    ok(!C.errors.length, '没有报错', C.errors); await C.close();
  },
  async '老数据是 Ann 的，首页登的是 Bob'(br) {
    const S = server(), a = S.add('Ann'), b = S.add('Bob', { career: { matches: 2, kills: 11 }, zm: { rec: zrec(2) } }), C = await computer(br, S, SITE, GAME); a.data = { career: { matches: 1, kills: 1 }, acct: rank(idFor(a.uid), 'Ann', 2) };
    await fill(C, OLD, { 'faceoff.auth.v1': fo(S.issue(a), a), 'faceoff.meta.v1': meta({ career: { matches: 5, wins: 5, kills: 40 } }), 'faceoff.sync.zombie.v1': a.uid, 'fo.zombie.records.v1': zrec(21), 'faceoff.sync.base.v1': { uid: a.uid, stamp: a.at, data: a.data }, 'faceoff.acct.v1': { v: 1, current: idFor(a.uid), list: [{ id: idFor(a.uid) }], legacy: {} } });
    await fill(C, NEW, { 'bb.auth': S.issue(b) }); let p = await C.tab(NEW); ok(await menu(p), 'Bob 进来了'); await until(() => b.data.sync, 30000);
    ok(b.data.career.kills === 11 && b.data.zm.rec.best.wave === 2, 'Bob 的还是 Bob 的', b.data.zm); await p.close();
    await fill(C, NEW, { 'bb.auth': S.issue(a) }); p = await C.tab(NEW); ok(await menu(p), 'Ann 进来了'); ok(await until(() => a.data.zm?.rec.best.wave === 21, 30000), 'Ann 没交的纪录进了 Ann 的账号', a.data.zm);
    ok(a.data.career.kills === 40 && a.data.acct.rank.games === 2, 'Ann 的战绩和段位对', [a.data.career, a.data.acct?.rank]); ok(b.data.zm.rec.best.wave === 2, 'Bob 的没被碰'); ok(!C.errors.length, '没有报错', C.errors); await C.close();
  },
};
const br = await browser(MODS);
const pick = process.argv[6]; /* play 里只跑第几个（分开跑用） */
const run = (set) => Promise.all(Object.entries(set).filter((x, i) => !pick || set !== play || String(i) === pick).map(async ([n, f]) => { try { await f(br); } catch (e) { bad++; console.log('FAIL  ' + n + '：' + String(e.stack || e).slice(0, 600)); } }));
if (ONLY !== 'play') await run(rules);
if (ONLY !== 'rules') await run(play);
await br.close(); console.log(`${good} 过，${bad} 没过`); process.exit(bad ? 1 : 0);
