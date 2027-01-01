/* 测试模式（site-kit/bb-dev.js）里刷出来的东西，一点都不能进玩家的真存档。
   用法：node tests/dev-sandbox.mjs <拼好的网站文件夹>
   四个游戏加主站的经验值，各跑一遍真的存档代码，账号和后台是假的（dev-sandbox-lib.mjs）。
   每一条都在问同三件事：后台的数据变没变、有没有往外写过、这台设备上的真存档是不是一个字都没动。 */
import path from 'node:path';
import { Server, Device, sleep, game, turnOn, turnOff, user, signIn, faceoffFiles, bladeCloud, order } from './dev-sandbox-lib.mjs';

const SITE = path.resolve(process.argv[2] || '_site'), only = process.argv[3] || '';
let pass = 0; const bad = [];
const ok = (c, m) => { if (c) pass++; else { bad.push(m); console.log('  ✗ ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + '（得到 ' + JSON.stringify(a) + '，应该是 ' + JSON.stringify(b) + '）');
const until = async (f, what) => { for (let i = 0; i < 400; i++) { if (f()) return; await sleep(3); } throw new Error('等不到：' + what); };
const BB = (p, ...files) => files.forEach((f) => p.run('bb/' + f));
const FO = faceoffFiles(SITE), CS = bladeCloud(SITE), ME = user(1);
const DAY = Date.UTC(2026, 11, 20);

/* 每个游戏：怎么加载、怎么玩出 n 点进度、手上现在有多少、后台里存着多少。开始时都是 100 点。
   settle = 平时要等游戏里几秒才会自动存上去 */
const GAMES = {
  zhapiville: {
    name: '扎啤小镇', settle: 4,
    seed(s) { s.t.cz_saves.push({ user_id: ME.id, save: { 'town.save.v1': '{"coins":100,"note":"老存档 v1"}', 'town.letter.v1': '["旧信"]' }, saved_at: DAY, device: 'old.page' }); s.t.cz_players.push({ uid: ME.id, name: ME.name, scene: 'home' }); },
    async load(p) { BB(p, 'vendor/supabase.js', 'bb-config.js', 'bb-auth.js', 'bb-eco.js', 'bb-dev.js'); p.run('zhapiville/cloud-save.js'); await until(() => p.w.BB.auth.status !== 'wait', '登录'); await p.w.CZ.open(); },
    play(p, n) { const s = p.w.CZ.storage, t = JSON.parse(s.getItem('town.save.v1')); t.coins += n; s.setItem('town.save.v1', JSON.stringify(t)); p.w.localStorage.setItem('town.letter.v1', JSON.stringify(['第 ' + t.coins + ' 封信'])); },
    read: (p) => JSON.parse(p.w.CZ.storage.getItem('town.save.v1')).coins,
    extra(p) { eq(p.w.localStorage.getItem('town.letter.v1'), '["旧信"]', '扎啤小镇：信箱还是原来的'); },
    saved: (s) => JSON.parse(s.t.cz_saves[0].save['town.save.v1']).coins,
  },
  changming: {
    name: '长明', settle: 8,
    seed(s) { const at = DAY; s.t.cm_saves.push({ user_id: ME.id, profile: { name: ME.name, sigil: '灯', runs: 100, wins: 3, best: 200, bestFloor: 12, bestWon: 0, asc: 1, bestAsc: 0, at, ed: 5 }, run: null, run_at: 0, updated_at: '2026-12-20T00:00:00+00:00' }); s.t.cm_board.push({ user_id: ME.id, name: ME.name, best: 200, runs: 100 }); },
    async load(p) {
      ['data.js', 'stages.js', 'engine.js'].forEach((f) => p.run('changming/' + f)); BB(p, 'vendor/supabase.js', 'bb-config.js', 'bb-auth.js', 'bb-eco.js', 'bb-dev.js');
      ['cloud-bb.js', 'net.js', 'net-bb.js', 'saves.js'].forEach((f) => p.run('changming/' + f)); await p.w.CM.net.init(); await game(1); await p.w.CM.net.settled(); /* 登录认出来以后它会再读一遍云端 */
    },
    play(p, n) { const CM = p.w.CM; for (let i = 0; i < n; i++) { const r = CM.newRun({ seed: 's' + i, len: 5 }); r.floor = 90; r.over = 'won'; CM.net.recordRun(r); } if (!p.my) p.my = CM.newRun({ seed: 'keep' + n, len: 5 }); p.my.floor++; CM.saves.put(p.my, true); },
    read: (p) => p.w.CM.net.profile.runs,
    extra(p) { eq(p.w.CM.saves.list().filter((x) => x.run).length, 0, '长明：没有多出一局没演完的'); eq(p.w.CM.net.profile.best, 200, '长明：最高分还是原来的'); },
    saved: (s) => s.t.cm_saves[0].profile.runs,
  },
  faceoff: {
    name: 'FaceOff', settle: 8,
    seed(s, d) { this.account(d); s.t.profiles.push({ id: ME.id, username: ME.name, is_dev: false, data: { career: { matches: 10, kills: 100, weapons: { ak: 100 } }, equip: {}, tut: { move: 1 } }, updated_at: '2026-12-20T00:00:00+00:00' }); s.wallets[ME.id] = { shells: 500, earned: 900, paints: [], knives: [] }; },
    account(d) { if (!d.mobile) d.ls.setItem('faceoff.hub.moved', '1'); },
    async load(p) {
      /* 以前从老网址搬过进度的，hub-link 马上就好；没搬过的要先去问一趟，那时候 bb-dev 已经跑完了。两种先后都要对 */
      p.run('faceoff/hub-link.js'); if (p.realLs.getItem('faceoff.hub.moved')) await p.w.FOHUB.ready; BB(p, 'bb-eco.js', 'bb-dev.js'); await p.w.FOHUB.ready;
      const reg = [], w = p.w, KEY = 'faceoff.acct.v1', ls = () => w.localStorage;
      const blank = (id, name) => ({ v: 1, id, kind: 'local', name, updatedAt: 1, rank: { rp: 0, mmr: 1000, peak: 0, games: 0, base: { rp: 0, seq: 0 } }, stats: { matches: 0, wins: 0, losses: 0, kills: 0 }, history: [] });
      const idx = () => JSON.parse(ls().getItem(KEY) || '{"current":null,"list":[]}'), db = { index: idx, load: (id) => ({ save: JSON.parse(ls().getItem(KEY + '.' + id)) }), write(x) { ls().setItem(KEY + '.' + x.id, JSON.stringify(x)); const i = idx(); if (!i.list.some((r) => r.id === x.id)) i.list.push({ id: x.id, name: x.name }); if (!i.current) i.current = x.id; ls().setItem(KEY, JSON.stringify(i)); return x; }, create: ({ id, name }) => db.write(blank(id || 'l:g', name)), markMerged() {} };
      let cur = idx().current ? db.load(idx().current).save : db.create({ id: 'l:guest', name: 'guest' });
      const A = { store: db, inMatch: false, me: () => cur, save: () => cur, on() {}, 
        beginMatch(o) { cur.pending = { mode: o.mode, key: '', difficulty: o.difficulty, unscored: o.unscored }; db.write(cur); },
        finishMatch() { const scored = !cur.pending.unscored, e = { t: Date.now(), mode: cur.pending.mode, res: 'win', score: [5, 2], d: scored ? 20 : 0, rp: cur.rank.rp + 20 }; delete cur.pending; if (scored) { cur.rank.rp += 20; cur.history.push(e); } db.write(cur); return { scored, entry: e }; },
        applyCloud(x) { cur = x; db.write(cur); }, rename(n) { cur.name = n; db.write(cur); }, switchTo(id) { cur = db.load(id).save; const i = idx(); i.current = id; ls().setItem(KEY, JSON.stringify(i)); return cur; } };
      const M = (w._foM = { T: (zh) => zh, fmt: (s) => s, esc: (s) => s, css() {}, register: (m) => reg.push(m), sfx() {}, toast() {}, today: () => '2026-12-31', modal: () => ({ box: p.doc.createElement('div'), veil: p.doc.createElement('div'), close() {} }), ctx: { game: { inMatch: false }, account: A },
        data: { shells: 0, earned: 0, sign: { last: '', streak: 0, total: 0 }, paints: ['stock'], equip: {}, tut: {}, knives: [], knife: 'stock', loadouts: { a: 1, b: 1 }, career: { matches: 0, kills: 0, weapons: {} } }, save() { ls().setItem('faceoff.meta.v1', JSON.stringify(M.data)); } });
      const had = ls().getItem('faceoff.meta.v1'); if (had) M.data = JSON.parse(had);
      for (const f of ['cloudsave', 'account', 'cloudacct', 'wallet', 'rank']) if (f !== 'rank' || FO.rank) p.run('faceoff/' + f, FO[f]);
      reg.forEach((m) => m.install()); await until(() => M.account.state.base && !M.account.state.pushing, '进度');
    },
    play(p, n) { const M = p.w._foM; M.data.career.kills += n; M.data.career.matches++; M.data.career.weapons.ak += n; M.save(); M.wallet.add(n * 10, '胜利', 'match', 'm' + M.data.career.matches); p.w.localStorage.setItem('fo.zombie.records.v1', JSON.stringify({ best: { wave: n }, runs: [{ wave: n, kills: n, date: '2026-12-31T0' + (n % 10) }] })); },
    read: (p) => p.w._foM.data.career.kills,
    extra(p, s) { eq(s.wallets[ME.id].shells, 500, 'FaceOff：弹壳还是原来的'); },
    saved: (s) => s.t.profiles[0].data.career.kills,
  },
  bladeshadow: {
    name: '刃影', settle: 3,
    seed(s, d) { const prof = { name: ME.name, ink: 100, updatedAt: DAY, wins: 5 }; s.bs['b1'] = { profile: prof, updatedAt: 1 }; if (d) this.account(d); },
    account(d) { d.ls.setItem('renying-local-current', JSON.stringify({ uid: 'b1', name: ME.name, isCloud: true })); d.ls.setItem('renying-cloud-token', 'bs-b1'); },
    async load(p) {
      /* 照这一页真正的先后来：测试模式要是排在游戏后面，游戏开机时读写的就是真存档 */
      const [dev, save] = order(SITE, 'bladeshadow/index.html', ['bb/bb-dev.js"', 'window.CloudSave = {']);
      const steps = [[dev, () => p.run('bb/bb-dev.js')], [save, () => { p.run('bladeshadow/cloudsave', CS); p.first = p.w.CloudSave.loadProfile(); }]].sort((a, b) => a[0] - b[0]);
      steps.forEach((x) => x[1]()); BB(p, 'vendor/supabase.js', 'bb-config.js', 'bb-auth.js', 'bb-eco.js'); p.run('bladeshadow/bb-link.js');
      p.prof = (await p.first) || { ink: 0 }; await until(() => p.w.BB.auth.status !== 'wait', '登录');
    },
    play(p, n) { p.prof.ink += n; p.prof.wins = (p.prof.wins || 0) + n; p.w.CloudSave.saveProfile(p.prof); },
    read: (p) => p.prof.ink,
    saved: (s) => s.bs['b1'].profile.ink,
  },
  '': {
    name: '主站经验', settle: 1,
    seed(s) { s.xp[ME.id] = { xp: 100, level: 1 }; },
    async load(p) { BB(p, 'vendor/supabase.js', 'bb-config.js', 'bb-auth.js', 'bb-eco.js', 'bb-dev.js'); await until(() => p.w.BB.auth.status !== 'wait', '登录'); },
    play(p, n) { p.w.BB.eco.report('zhapiville', 'play', 1); p.w.BB.eco.updateProfile({ bio: '测试 ' + n }); },
    read: (p) => JSON.stringify([p.w.BB.eco.state && p.w.BB.eco.state.profile, p.realLs.getItem('bb_eco_v1')]), start: null,
    saved: (s) => s.xp[ME.id].xp,
  },
};

/* 真存档 = localStorage 里除了测试模式自己的开关以外的全部 */
const disk = (d) => JSON.stringify([...d.ls.m].filter(([k]) => !/^bb_dev/.test(k)).sort());
const world = async (g, opts) => { const s = new Server(), d = new Device(SITE, s, opts); signIn(d, ME); GAMES[g].seed(s, d); const t = d.tab(g, GAMES[g].load); return { s, d, t }; };
/* 先当普通玩家开一次再正常关掉，等该交的都交完：后面拿它当“原来的样子” */
async function warm(g, w) { await w.t.open(); await game(GAMES[g].settle + 8); await w.t.close(); await sleep(10); mark(w); }
/* 从这一刻起什么都不许动。进游戏的那一下是正常打开的，该记的照记，所以测试模式一打开就重新记一次 */
function mark(w) { w.server = w.s.snap(); w.disk = disk(w.d); w.s.log.length = 0; }
async function same(G, w, how, g) {
  eq(G.saved(w.s), 100, G.name + ' · ' + how + '：后台存的进度没变');
  ok(w.s.snap() === w.server, G.name + ' · ' + how + '：后台整个没变');
  const wr = w.s.writes().map((x) => x.method + ' ' + x.path); eq([...new Set(wr)], [], G.name + ' · ' + how + '：没有往外写过');
  ok(disk(w.d) === w.disk, G.name + ' · ' + how + '：这台设备上的真存档一个字没动');
}
async function normalAgain(G, g, w, how) {
  const t = w.d.tab(g, G.load), p = await t.open(); await game(G.settle + 8);
  if (g) { eq(G.read(p), 100, G.name + ' · ' + how + '：正常再打开，看到的是原来的进度'); if (G.extra) G.extra(p, w.s); }
  eq(G.saved(w.s), 100, G.name + ' · ' + how + '：正常再打开以后，后台还是原来的'); await t.close();
}

const CASES = {
  async '测试模式里玩，等它自动存，再关页面'(G, g) { for (const mobile of [false, true]) {
    const how = (mobile ? '手机' : '电脑') + '，关页面', w = await world(g, { mobile }); await warm(g, w); await w.t.open(); await turnOn(w.t); mark(w);
    G.play(w.t.page, 7); await game(G.settle + 3); if (g) ok(G.read(w.t.page) === 107, G.name + ' · ' + how + '：测试模式里能照常玩'); G.play(w.t.page, 7); await w.t.close(); await same(G, w, how);
    if (mobile) { await w.t.open(); ok(w.t.page.w.BB.dev.isAuthorized(), G.name + '：手机上关掉再开，测试模式还在'); await turnOff(w.t); await w.t.close(); }
    await normalAgain(G, g, w, how); } },
  async '切到后台再回来'(G, g) { const w = await world(g); await warm(g, w); await w.t.open(); const p = await turnOn(w.t); mark(w); G.play(p, 7); p.hide(true); await game(3); p.hide(false); await game(G.settle + 6); G.play(p, 7); p.hide(true); await game(20); await same(G, w, '切后台'); await w.t.close(); await normalAgain(G, g, w, '切后台'); },
  async '刷新：测试进度还在，真存档不动'(G, g) { const w = await world(g); await warm(g, w); await w.t.open(); await turnOn(w.t); mark(w); G.play(w.t.page, 7); await game(1); await w.t.reload(); await game(G.settle + 8);
    ok(w.t.page.w.BB.dev.isAuthorized(), G.name + '：刷新以后还在测试模式'); await same(G, w, '刷新'); G.play(w.t.page, 7); await w.t.reload(); await game(3); await w.t.close(); await same(G, w, '刷新两次'); await normalAgain(G, g, w, '刷新'); },
  async '断网，再连上'(G, g) { const w = await world(g); await warm(g, w); await w.t.open(); const p = await turnOn(w.t); mark(w); w.d.offline = true; p.fire('offline'); G.play(p, 7); await game(G.settle + 6); w.d.offline = false; p.fire('online'); await game(40); await same(G, w, '断网重连'); w.d.offline = true; G.play(p, 7); await w.t.close(); w.d.offline = false; await same(G, w, '断网时关页面'); await normalAgain(G, g, w, '断网'); },
  async '玩到一半打开，再关掉：真进度一点不少，测试进度一点不多'(G, g) { for (const mobile of [false, true]) {
    const how = (mobile ? '手机' : '电脑') + '，中途开关', w = await world(g, { mobile }); await warm(g, w); await w.t.open(); const real = g ? 1 : 0;
    if (real) G.play(w.t.page, 1); /* 真的，还没来得及存 */ await turnOn(w.t); G.play(w.t.page, 50); await game(G.settle + 2); G.play(w.t.page, 50); await turnOff(w.t); await game(G.settle + 8);
    if (real) { eq(G.read(w.t.page), 101, G.name + ' · ' + how + '：关掉以后看到的是真进度'); G.play(w.t.page, 1); await game(G.settle + 6); } eq(G.saved(w.s), real ? 102 : 100, G.name + ' · ' + how + '：后台只有真的那几步');
    await turnOn(w.t); G.play(w.t.page, 50); await game(1); await turnOff(w.t); await turnOn(w.t); if (real) eq(G.read(w.t.page), 102, G.name + ' · ' + how + '：再打开一次，从真进度重新开始'); await w.t.close(); await sleep(10); eq(G.saved(w.s), real ? 102 : 100, G.name + ' · ' + how + '：来回开关几次以后也一样'); } },
  async '两个标签页，一个测试一个正常'(G, g) { if (!g) return; const w = await world(g); await warm(g, w); const a = w.t, b = w.d.tab(g, G.load); await a.open(); await turnOn(a); await b.open(); ok(!b.page.w.BB.dev.isAuthorized(), G.name + '：另一个标签页没有跟着变成测试模式');
    G.play(a.page, 50); G.play(b.page, 1); await game(G.settle + 6); G.play(a.page, 50); a.page.hide(true); await game(2); a.page.hide(false); G.play(b.page, 1); await game(G.settle + 8); await a.close(); await b.close(); await sleep(10);
    eq(G.saved(w.s), 102, G.name + ' · 两个标签页：后台只有正常那一页玩的'); const c = w.d.tab(g, G.load); await c.open(); await game(G.settle + 6); eq(G.read(c.page), 102, G.name + ' · 两个标签页：再打开也是'); await c.close(); },
  async '换一台设备'(G, g) { if (!g) return; const w = await world(g); await warm(g, w); await w.t.open(); await turnOn(w.t); G.play(w.t.page, 50); await game(G.settle + 6); await w.t.close();
    const d2 = new Device(SITE, w.s, { mobile: true }); signIn(d2, ME); if (G.account) G.account(d2); const t2 = d2.tab(g, G.load); await t2.open(); ok(!t2.page.w.BB.dev.isAuthorized(), G.name + '：别的设备不会变成测试模式'); eq(G.read(t2.page), 100, G.name + ' · 换设备：看到的是原来的进度'); G.play(t2.page, 1); await game(G.settle + 6); await t2.close(); await sleep(10); eq(G.saved(w.s), 101, G.name + ' · 换设备：接着玩能存上');
    await w.t.open(); await game(G.settle + 6); eq(G.read(w.t.page), 101, G.name + ' · 换设备：回到第一台，也是那台接着玩的'); await w.t.close(); },
  async '从没碰过测试模式的玩家'(G, g) { const w = await world(g); await warm(g, w); const saves = () => JSON.stringify([w.s.t.cz_saves, w.s.t.cm_saves, w.s.t.cm_board, w.s.t.profiles, w.s.bs, w.s.wallets]), before = saves(); const p = await w.t.open(); await game(G.settle + 8); ok(saves() === before, G.name + ' · 正常玩家：打开看看就走，老存档一字不差');
    ok(p.w.localStorage === p.realLs, G.name + ' · 正常玩家：用的就是浏览器自己的存储'); ok(![...w.d.ls.m.keys(), ...w.t.ss.m.keys()].some((k) => /^bb_dev/.test(k)), G.name + ' · 正常玩家：没有留下测试模式的东西');
    if (g) { G.play(p, 1); await game(G.settle + 6); eq(G.saved(w.s), 101, G.name + ' · 正常玩家：自动存能存上'); G.play(p, 1); await w.t.close(); await sleep(15); const t = w.d.tab(g, G.load); await t.open(); await game(G.settle + 6); eq(G.read(t.page), 102, G.name + ' · 正常玩家：刚玩完就关页面也不丢'); eq(G.saved(w.s), 102, G.name + ' · 正常玩家：后台也有'); await t.close(); }
    eq(p.errors, [], G.name + ' · 正常玩家：没有报错'); },
};

/* FaceOff 的段位由服务器算：测试模式里打的排位，开局、结算、连问一声都不能到服务器 */
if (FO.rank) CASES['服务器段位'] = async function (G, g) {
  if (g !== 'faceoff') return;
  const fight = async (p) => { const A = p.w._foM.ctx.account; A.beginMatch({ mode: 'bot', difficulty: 'mid' }); await game(2); A.finishMatch(); await game(6); };
  const rank = (w) => [w.s.ranks[ME.id] && w.s.ranks[ME.id].rp, w.s.matches.length], asked = (w) => w.s.log.filter((x) => /fo_rank/.test(x.path)).length, shown = (p) => p.w._foM.ctx.account.save().rank.rp;
  for (const mobile of [false, true]) {
    const how = (mobile ? '手机' : '电脑') + '，服务器段位', w = await world(g, { mobile }); await warm(g, w); await w.t.open(); await game(6);
    await fight(w.t.page); eq(rank(w), [520, 1], 'FaceOff · ' + how + '：正常打一局排位，服务器照样计分'); eq(shown(w.t.page), 520, 'FaceOff · ' + how + '：看到的也是服务器的分');
    await turnOn(w.t); await game(6); mark(w); await fight(w.t.page); await fight(w.t.page); await w.t.reload(); await game(6); await fight(w.t.page); await game(130);
    eq(rank(w), [520, 1], 'FaceOff · ' + how + '：测试模式里打三局，服务器的段位和对局记录都没动'); eq(asked(w), 0, 'FaceOff · ' + how + '：测试模式里没有一条段位请求到过服务器'); ok(disk(w.d) === w.disk, 'FaceOff · ' + how + '：真存档一个字没动');
    await turnOff(w.t); await game(130); eq(rank(w), [520, 1], 'FaceOff · ' + how + '：退出以后，也没有把测试里的排位补报上去'); eq(shown(w.t.page), 520, 'FaceOff · ' + how + '：退出以后看到的还是真段位');
    await fight(w.t.page); eq(rank(w), [540, 2], 'FaceOff · ' + how + '：退出以后再打，照常计分'); await w.t.close();
  }
  /* 第一次登录就开着测试模式：服务器不能照测试存档建段位 */
  const w = await world(g); await w.t.open(); await turnOn(w.t); delete w.s.ranks[ME.id]; w.s.log.length = 0; w.t.page.w._foM.rank.sync(true); await game(8); await fight(w.t.page); eq([rank(w), asked(w)], [[null, 0], 0], 'FaceOff · 服务器段位：还没有段位的号，测试模式里不会建出来'); await w.t.close();
};

const jobs = []; const seen = {};
for (const g of Object.keys(GAMES)) { if (only && g !== only && GAMES[g].name !== only) continue; for (const c of Object.keys(CASES)) jobs.push([g, c]); }
/* 各跑各的（各有各的假后台），一起跑省时间 */
await Promise.all(Array.from({ length: 8 }, async () => { for (let j; (j = jobs.shift());) { const G = GAMES[j[0]], n = bad.length, at = bad.length + pass; try { await CASES[j[1]](G, j[0]); } catch (e) { ok(false, G.name + ' · ' + j[1] + '：' + (e.stack || e).split('\n').slice(0, 3).join(' ')); } (seen[G.name] = seen[G.name] || []); } }));
const by = {}; bad.forEach((m) => { const k = m.split(/ · |：/)[0]; by[k] = (by[k] || 0) + 1; });
if (bad.length) { console.log('\n没过：' + Object.entries(by).map(([k, n]) => k + ' ' + n).join('，') + '（过了 ' + pass + '）'); process.exit(1); }
console.log('测试模式碰不到真存档：' + pass + ' 条都过'); process.exit(0);
