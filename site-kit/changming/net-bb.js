/* 重做版《长明》（v5，多个存档位）接上 bbarcade 账号后多出来的那一层。从 changming-v4-gate/net-bb.js 改来：
   没演完的局全部交给 saves.js 管（怎么合、什么时候写云端、断网补交），这里只管账号、名帖，和“这些局是谁的”。
   旧版没演完的局挪到 cm.run.old，不删；合并进度时带上进阶（asc、bestAsc 取高的）；写榜时带上进阶。
   加载顺序：… cloud-bb.js → net.js → net-bb.js → saves.js …（saves.js 要在后面：它看 N.backend 是不是 'bb'）
   net.js 本身只改一行（有 BB.cloud 就用它，没有才用 Claude 页面的服务），其余逻辑不动；
   这里补上有了“登录 / 退出”之后才需要的事：
   - 登录状态一变就重新认人、重新取云端存档（一次只跑一遍，不会互相打架）
   - 必须登录才能玩（见 gate.js）。以前没登录时留在这台设备上的进度，登录或注册时并进账号，云端收下了才算数
   - 记住这台设备上的存档是谁的：换了别的账号登录，不会把上一个人的进度带过去，也不会把它弄丢
   - 主动退出时先把最新进度交给云端，再清掉这台设备上的那一份
   - 艺名没填时，用账号的用户名
   不在 bbarcade 上（没有 BB.cloud）时，这个文件什么也不做。 */
(function (root) {
  'use strict';
  const CM = root.CM, N = CM && CM.net, BB = root.BB, A = BB && BB.auth;
  if (!N || !A || !BB.cloud) return;
  const store = CM.store;
  N.backend = 'bb';
  N.account = A;

  const timeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
  const path = (uid, name) => 'data/users/' + uid + '/' + name;

  /* ---------- 两台设备轮着玩 ----------
     cloud-bb.js 写存档前发现别的设备写过，会先来这里问一声。戏牌在这里合；没演完的局交给 saves.js 合，谁也不盖掉谁，所以不用再让玩家挑。 */
  const cloud = BB.cloud, doc = root.document;
  /* 云端合好的戏牌：这台在等回信的时候可能又多演了一局，再并一次 */
  cloud.onProfile = (sent, merged) => { N.profile = cloud.merge(sent, N.profile, merged); store.set('profile', N.profile); };
  cloud.onRun = (mine, theirs) => CM.saves.meet(theirs);
  /* 进门时：这台上次留下的戏牌（l、base）和云端现在的（row）对一对。没演完的局，saves.js 听到 'net' 时已经合好 */
  function reconcile(uid, l, base) {
    const row = cloud.row(), b = base && base.uid === uid ? base : null;
    if (!row) return;
    if (b && l.profile && row.profile && Object.keys(row.profile).length) {
      const m = cloud.merge(cloud.landed(b, row) ? row.profile : b.profile, l.profile, row.profile);
      N.profile = Object.assign({}, N.profile, m); store.set('profile', N.profile);
      if (['runs', 'wins', 'best', 'name', 'sigil'].some(k => m[k] !== row.profile[k])) store.set('behind', 1);
    }
  }

  N.displayName = () => N.profile.name || N.cleanName(A.name) || '无名氏';

  /* ---------- 这台设备上的存档归谁 ----------
     cm.owner   现在这份 cm.profile / cm.run 是哪个账号的；没记 = 以前没登录时留下的（游客的）
     cm.guest   等着并进账号的游客进度 { profile, run }：云端确实收下了才删，中间断网、关页都不会丢
     cm.stashes 每个账号一份“收起来的进度”：在别处退出、或者换了账号时放进来，同一个账号再登录时放回去 */
  const blank = p => !p || (!p.name && !p.runs && !p.best && !p.daily && !p.asc && !p.old && !(p.tactics && p.tactics.length));
  const runs = x => (x ? CM.saves.book(x).runs : []);      /* 折子、以前只有一局的格式都认；旧版的局不算 */
  const both = (a, b) => (runs(a).length || runs(b).length ? CM.saves.join(a, b) : null);
  const int = (x, hi) => { x = Math.round(Number(x)); return isFinite(x) ? Math.max(0, Math.min(hi, x)) : 0; };
  const newerDaily = (a, b) => [a, b].filter(Boolean).sort((x, y) => (String(y.day) + String(y.score).padStart(6, '0')).localeCompare(String(x.day) + String(x.score).padStart(6, '0')))[0] || null;
  /* 游客的戏牌加到账号的戏牌上：局数和胜场相加，最高分取高的那个，艺名和印记以账号的为先 */
  function addProfile(p, g) {
    p = cloud.upgrade(p); g = cloud.upgrade(g);
    const m = Object.assign({}, p), fresh = blank(p);
    m.runs = int(p.runs + int(g.runs, 1e6), 1e6); m.wins = int(p.wins + int(g.wins, 1e6), 1e6);
    if (int(g.best, 99999) > p.best) { m.best = int(g.best, 99999); m.bestFloor = int(g.bestFloor, 99); m.bestWon = g.bestWon ? 1 : 0; }
    m.daily = newerDaily(p.daily, g.daily);
    m.asc = Math.max(int(p.asc, 10), int(g.asc, 10)); m.bestAsc = Math.max(p.bestAsc == null ? -1 : p.bestAsc, g.bestAsc == null ? -1 : int(g.bestAsc + 1, 11) - 1);
    /* 旧版的成绩也一样并：局数相加，最高分取高的 */
    if (p.old && g.old) { m.old = cloud.elder(p.old, g.old); m.old.runs = int(p.old.runs + g.old.runs, 1e6); m.old.wins = int(p.old.wins + g.old.wins, 1e6); } else m.old = p.old || g.old || null;
    m.tactics = cloud.tactics(p.tactics, g.tactics);
    if (!m.name) m.name = N.cleanName(g.name);
    if (fresh && N.SIGILS.indexOf(g.sigil) >= 0) m.sigil = g.sigil;
    m.at = Date.now();
    return m;
  }

  function stashes() {
    const all = store.get('stashes') || {}, old = store.get('stash'); /* 旧版只记得住一份 */
    if (old) { if (old.owner && !all[old.owner]) all[old.owner] = { profile: old.profile, run: old.run, at: Date.now() }; store.set('stashes', all); store.del('stash'); }
    return all;
  }
  function putStash(uid, one) {
    const all = stashes();
    if (one) all[uid] = one; else delete all[uid];
    const ids = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
    ids.slice(6).forEach(k => delete all[k]);
    if (ids.length) store.set('stashes', all); else store.del('stashes');
  }
  function settleOwner(uid) {
    const was = store.get('run'); if (was && was.v !== 4) { store.set('run.old', was); store.del('run'); CM.saves.old = true; }
    const owner = store.get('owner');
    if (owner && owner !== uid) {
      putStash(owner, { profile: store.get('profile'), run: store.get('run'), base: store.get('base'), at: Date.now() });
      store.del('profile'); store.del('run'); store.del('run.one'); store.del('sync'); store.del('owner'); store.del('tactics');
    }
    if (!uid || owner === uid) return;
    if (!owner) {
      const p = store.get('profile'), r = store.get('run'), g = store.get('guest') || {};
      if (!blank(p) || runs(r).length) store.set('guest', { profile: blank(p) ? g.profile || null : blank(g.profile) ? p : addProfile(p, g.profile), run: both(r, g.run) });
      store.del('profile'); store.del('run');
    }
    const st = stashes()[uid];
    if (st) { if (st.profile) store.set('profile', st.profile); if (runs(st.run).length) store.set('run', st.run); if (st.base) store.set('base', st.base); store.set('behind', 1); putStash(uid, null); }
    store.set('owner', uid);
  }
  /* 这台设备上有没有还没并进账号的进度：登录页用它告诉玩家“这些会一起带进去” → { best, runs, open } 或 null，open 是没演完的有几局 */
  N.guestProgress = () => {
    const g = store.get('guest') || {}, mine = store.get('owner') ? {} : { profile: store.get('profile'), run: store.get('run') };
    const p = [g.profile, mine.profile].filter(x => !blank(x)), open = runs(both(g.run, mine.run)).length;
    if (!p.length && !open) return null;
    return { best: Math.max(0, ...p.map(x => int(x.best, 99999))), runs: p.reduce((a, x) => a + int(x.runs, 1e6), 0), open };
  };
  const boardData = () => { const p = N.profile; return { name: N.displayName(), sigil: p.sigil, best: p.best, bestFloor: p.bestFloor, bestWon: p.bestWon, wins: p.wins, runs: p.runs, asc: p.bestAsc, daily: p.daily, at: Date.now() }; };

  /* 云端存档取到以后，把游客的进度并进来。戏牌：云端没收下就抛错，cm.guest 原样留着，下次再并。
     没演完的局：并进这个账号在这台设备上的折子就算数，交没交到云端由 saves.js 记着（cm.sync） */
  async function absorb(uid) {
    const g = store.get('guest'); if (!g) return;
    if (!blank(g.profile)) {
      const m = addProfile(N.profile, g.profile);
      await timeout(N.db.doc(path(uid, 'profile')).set(Object.assign({}, m)), 10000);
      N.profile = m; store.set('profile', m);
      g.profile = null; store.set('guest', g);
    }
    if (g.run) CM.saves.take(g.run);
    store.del('guest');
  }

  /* 「旧版」榜：换新版那天抄下来的（old-board.js，只有账号号码和分数），名字现查；还没进过新版的人，看榜上他自己那一行，谁高用谁 */
  N.oldRows = rows => {
    const m = {}, who = {}; (rows || []).forEach(r => { who[r.id] = r; });
    const add = r => { const x = m[r.id]; if (!x || r.best > x.best) m[r.id] = Object.assign({}, r, x ? { runs: Math.max(x.runs, r.runs), wins: Math.max(x.wins, r.wins) } : null); };
    (BB.oldBoard || []).forEach(a => add({ id: a[0], best: a[1], bestFloor: a[2], bestWon: a[3], wins: a[4], runs: a[5] }));
    (rows || []).filter(r => r.was).forEach(add);
    if (N.uid && N.profile.old) add(Object.assign({ id: N.uid }, N.profile.old));
    return Object.keys(m).map(id => { const w = who[id]; return Object.assign({}, m[id], { name: w ? w.name : id === N.uid ? N.displayName() : '已并进别的账号', sigil: w ? w.sigil : id === N.uid ? N.profile.sigil : '影' }); }).filter(r => r.best > 0).sort((a, b) => b.best - a.best);
  };

  const init0 = N.init;
  /* 账号可能认得很快，后面的脚本还没读完：等整页读完再动手 */
  const loaded = !doc || doc.readyState !== 'loading' ? Promise.resolve() : new Promise(r => doc.addEventListener('DOMContentLoaded', r));
  let chain = loaded, lastUid, lastTry = 0;
  N.init = () => (N.begun = true, chain = chain.then(async () => {
    await A.ready;
    const uid = A.user ? A.user.id : null;
    N.uid = null; N.user = null; N.cloudRead = false; N.cloudRun = null; N.status = 'wait';
    settleOwner(uid);
    lastUid = uid; lastTry = Date.now();
    const l = { profile: store.get('profile') }, base = store.get('base');
    await init0();
    if (CM.tactics) CM.tactics.reload(); /* 换了人，战术也跟着换 */
    if (!uid || !N.canCloud()) return;
    try {
      reconcile(uid, l, base);
      await absorb(uid);
      /* 上次断网时没写上去的，现在补上 */
      if (store.get('behind')) {
        await timeout(N.db.doc(path(uid, 'profile')).set(Object.assign({}, N.profile)), 10000);
        store.del('behind');
      }
      if (CM.tactics) CM.tactics.pull();
      /* 榜上那一行每次进门都对一遍：别的设备、合并账号都可能改过戏牌 */
      if (N.profile.best > 0 || N.profile.daily) {
        N.db.doc('board/' + uid).set(boardData()).then(() => {
          if (root.BB && root.BB.eco && typeof root.BB.eco.report === 'function') {
            try { root.BB.eco.report('changming', N.profile.daily ? 'daily' : 'run', 1); } catch (e) {}
          }
        }).catch(() => {});
      }
      if (root.BB && root.BB.eco && typeof root.BB.eco.syncGameStats === 'function') {
        try {
          const p = N.profile || {};
          root.BB.eco.syncGameStats('changming', {
            runs: p.runs, wins: p.wins, best: p.best, bestFloor: p.bestFloor,
            bestWon: p.bestWon, asc: p.asc, bestAsc: p.bestAsc,
            dailyScore: p.daily && p.daily.score, dailyDay: p.daily && p.daily.day,
            tactics: Array.isArray(p.tactics) ? p.tactics.length : 0,
          }, { silent: true });
        } catch (e) {}
      }
    } catch (e) { N.status = 'local'; }
  }).catch(e => { if (root.console) root.console.error(e); }));
  N.settled = () => chain;
  N.on(() => { if (A.user && N.status === 'readonly') store.set('behind', 1); });

  A.on(() => { if ((A.user ? A.user.id : null) !== lastUid) N.init(); });

  /* 登录了却没连上云端（断网、写入失败）：网络回来或切回这一页时再试，最多半分钟一次 */
  const retry = () => { if (A.user && N.status !== 'cloud' && N.status !== 'wait' && Date.now() - lastTry > 30000) N.init(); };
  if (root.addEventListener) root.addEventListener('online', retry);
  if (root.document && root.document.addEventListener) root.document.addEventListener('visibilitychange', () => { if (!root.document.hidden) retry(); });

  N.signIn = async (name, pass) => { const r = await A.signIn(name, pass); if (r.ok) await chain; return r; };
  N.signUp = async (name, pass) => { const r = await A.signUp(name, pass); if (r.ok) await chain; return r; };
  /* 退出。先把最新进度交给云端；交不上去时不退出，返回 { ok:false, unsynced:true }，
     由界面问玩家要不要照样退出（force = true：照样退出，这台设备上没存上去的进度就不要了）。 */
  N.signOut = async force => {
    await chain;
    const uid = A.user ? A.user.id : null;
    if (uid) {
      let synced = false;
      if (N.canCloud()) {
        try {
          const runsIn = CM.saves.flush().then(ok => { if (!ok) throw new Error('runs'); });
          await timeout(Promise.all([N.db.doc(path(uid, 'profile')).set(Object.assign({}, N.profile)), runsIn]), 8000);
          synced = true;
        } catch (e) { synced = false; }
      }
      if (!synced && !force) return { ok: false, unsynced: true };
    }
    if (CM.race && CM.race.cur) { try { await CM.race.leave(); } catch (e) { /* 已经断了 */ } }
    N.leaving = true; /* 登录页那边看到这个，就不再把手上这一局存回这台设备 */
    ['profile', 'run', 'run.one', 'sync', 'owner', 'behind', 'tactics'].forEach(k => store.del(k));
    await A.signOut();
    await chain;
    if (lastUid !== null) await N.init();
    return { ok: true };
  };
})(typeof window !== 'undefined' ? window : globalThis);
