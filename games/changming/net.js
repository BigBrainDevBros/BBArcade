/* 《长明》的账号、名帖、云端和英雄榜（联机在 race.js）。
   账号 = 打开这页的 Claude 登录身份：戏牌、云存档、榜都记在这个身份下。
   平台不给写权限时（比如只读访客），一切退回本机存档，页面照常能玩。 */
(function (root) {
  'use strict';
  const CM = (root.CM = root.CM || {});

  /* ---------- 本机存档 ---------- */
  const mem = {};
  CM.store = {
    get(k) { try { const v = root.localStorage.getItem('cm.' + k); if (v != null) return JSON.parse(v); } catch (e) { /* 用内存里的 */ } return k in mem ? mem[k] : null; },
    set(k, v) { mem[k] = v; try { root.localStorage.setItem('cm.' + k, JSON.stringify(v)); } catch (e) { /* 存不了就只留内存 */ } },
    del(k) { delete mem[k]; try { root.localStorage.removeItem('cm.' + k); } catch (e) { /* 同上 */ } },
  };

  const N = (CM.net = {
    status: 'wait',      // wait 连接中 / cloud 云端可读写 / readonly 认得出你但不能写 / local 只有本机
    uid: null, db: null, user: null, cloudRead: false, cloudRun: null, profile: null,
  });
  const subs = [];
  N.on = fn => { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
  const emit = () => subs.slice().forEach(fn => { try { fn('net'); } catch (e) { console.error(e); } });

  const SIGILS = ['影', '灯', '丝', '刀', '袖', '锣', '面', '火'];
  N.SIGILS = SIGILS;
  const defProfile = () => ({ name: '', sigil: '影', runs: 0, wins: 0, best: 0, bestFloor: 0, bestWon: 0, asc: 0, bestAsc: -1, daily: null, tactics: null, at: 0, ed: 5, old: null });
  const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 24);
  const cleanSigil = s => (SIGILS.indexOf(s) >= 0 ? s : '影');
  const num = (x, lo, hi) => { x = Number(x); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : lo; };
  const cleanDaily = d => (d && typeof d === 'object' && /^\d{8}$/.test(String(d.day)) ? { day: String(d.day), score: num(d.score, 0, 99999), floor: num(d.floor, 0, 99), won: d.won ? 1 : 0 } : null);
  /* 自己写的战术跟着名帖走：最多 12 套、8 KB；里面写了什么由 tactics.js 自己把关 */
  const cleanTactics = t => { if (!Array.isArray(t)) return null; const a = t.filter(x => x && typeof x === 'object').slice(0, 12); while (a.length && JSON.stringify(a).length > 8192) a.pop(); return a; };
  const cleanProfile = p => {
    if (root.BB && root.BB.cloud) p = root.BB.cloud.upgrade(p);   // 旧版的戏牌先换成新的
    const o = defProfile(); if (!p || typeof p !== 'object') return o;
    o.name = cleanName(p.name); o.sigil = cleanSigil(p.sigil);
    o.runs = num(p.runs, 0, 1e6); o.wins = num(p.wins, 0, 1e6); o.best = num(p.best, 0, 99999); o.bestFloor = num(p.bestFloor, 0, 99); o.bestWon = p.bestWon ? 1 : 0;
    o.asc = num(p.asc, 0, 10); o.bestAsc = p.bestAsc == null ? -1 : num(p.bestAsc, -1, 10);
    o.daily = cleanDaily(p.daily); if (root.BB && root.BB.cloud) o.old = root.BB.cloud.elder(p.old, null); o.tactics = cleanTactics(p.tactics); o.at = num(p.at, 0, 9e15);
    return o;
  };
  N.cleanName = cleanName;
  N.profile = cleanProfile(CM.store.get('profile'));
  N.displayName = () => N.profile.name || '无名氏';
  N.today = () => { const d = new Date(); return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };

  const timeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
  const P = name => 'data/users/' + N.uid + '/' + name;

  /* 同一份文档一次只写一笔；写的过程中又有新内容，就只留最新的那份 */
  const queues = {};
  const RETRY = [1500, 4000, 10000];
  function put(path, data) {
    const q = queues[path] || (queues[path] = { busy: false, next: null });
    q.next = data; if (q.busy) return;
    q.busy = true;
    (async () => {
      for (let miss = 0; q.next;) {
        const d = q.next; q.next = null;
        try { await N.db.doc(path).set(d); miss = 0; }
        catch (e) {   // 网络抖一下就再试几回；真不让写，才当成只读
          if (/permission|denied|forbidden|readonly/i.test(String((e && (e.code || e.message)) || '')) || miss >= RETRY.length) { q.next = null; if (N.status === 'cloud') { N.status = 'readonly'; emit(); } break; }
          await new Promise(r => setTimeout(r, RETRY[miss++])); if (!q.next) q.next = d;
        }
      }
      q.busy = false;
    })();
  }
  N.canCloud = () => N.status === 'cloud' && N.cloudRead && !!N.db && !!N.uid;

  N.init = async () => {
    N.profile = cleanProfile(CM.store.get('profile'));
    const cl = (root.BB && root.BB.cloud) || root.claude;
    if (!cl || typeof cl.use !== 'function') { N.status = 'local'; emit(); return; }
    let user = null, db = null;
    try { [user, db] = await Promise.all([cl.use('user'), cl.use('db')]); } catch (e) { /* 当作没有 */ }
    N.user = user; N.db = db;
    if (!user || !db) { N.status = 'local'; emit(); return; }
    try { N.uid = await user.id(); } catch (e) { N.uid = null; }
    if (!N.uid || !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(N.uid)) { N.uid = null; N.status = 'local'; emit(); return; }
    let canWrite = null;
    try { canWrite = await user.can('data.write'); } catch (e) { /* 没说就当不知道 */ }
    try {
      const [ps, rs] = await timeout(Promise.all([db.doc(P('profile')).get(), db.doc(P('run')).get()]), 10000);
      N.cloudRead = !(ps.metadata && ps.metadata.fromCache);
      if (ps.exists) {
        const c = cleanProfile(ps.data()), l = N.profile;
        const m = c.at >= l.at ? Object.assign({}, c) : Object.assign({}, l);
        m.runs = Math.max(c.runs, l.runs); m.wins = Math.max(c.wins, l.wins); m.asc = Math.max(c.asc, l.asc); m.bestAsc = Math.max(c.bestAsc, l.bestAsc);
        if (c.best > l.best) { m.best = c.best; m.bestFloor = c.bestFloor; m.bestWon = c.bestWon; } else { m.best = l.best; m.bestFloor = l.bestFloor; m.bestWon = l.bestWon; }
        m.daily = [c.daily, l.daily].filter(Boolean).sort((a, b) => (b.day + String(b.score).padStart(6, '0')).localeCompare(a.day + String(a.score).padStart(6, '0')))[0] || null;
        m.tactics = CM.tactics && CM.tactics.join ? CM.tactics.join(c.tactics, l.tactics) : c.tactics || l.tactics;
        if (root.BB && root.BB.cloud) m.old = root.BB.cloud.elder(c.old, l.old);
        N.profile = m; CM.store.set('profile', m);
      }
      if (rs.exists) { const d = rs.data(); if (d && typeof d.json === 'string' && d.json) { try { N.cloudRun = { run: JSON.parse(d.json), at: num(d.at, 0, 9e15) }; } catch (e) { N.cloudRun = null; } } }
      N.status = canWrite === false ? 'readonly' : 'cloud';
    } catch (e) { N.status = 'local'; }
    emit();
  };

  N.saveProfile = () => {
    N.profile.at = Date.now();
    CM.store.set('profile', N.profile);
    if (N.canCloud()) put(P('profile'), Object.assign({}, N.profile));
    emit();
  };
  /* 没演完的局归 saves.js 管 */

  /* 一局结束：记进戏牌，够格就上榜 */
  /* 总榜只记整本戏；每日一战有自己的一栏，对台戏只跟同班的人比 */
  N.recordRun = (run, score) => {
    const p = N.profile, won = run.over === 'won' ? 1 : 0, solo = run.mode === 'solo'; let better = false;
    if (score == null) score = CM.score(run);
    p.runs++; if (won && solo) p.wins++;
    if (solo && score > p.best) { p.best = score; p.bestFloor = run.floor; p.bestWon = won; better = true; }
    if (run.mode === 'daily') {
      const day = String(run.seed).slice(1);
      if (!p.daily || p.daily.day !== day || score > p.daily.score) { p.daily = { day, score, floor: run.floor, won }; better = true; }
    }
    /* 进阶：整本戏（五折）打赢当前解锁到的最高一级，才开下一级 */
    let ascUp = 0;
    if (won && solo && run.len >= 5) {
      const a = run.asc || 0;
      if (a > p.bestAsc) p.bestAsc = a;
      if (a >= p.asc && p.asc < 10) { p.asc = Math.min(10, a + 1); ascUp = p.asc; }
    }
    N.saveProfile();
    if (N.canCloud()) put('board/' + N.uid, { name: N.displayName(), sigil: p.sigil, best: p.best, bestFloor: p.bestFloor, bestWon: p.bestWon, wins: p.wins, runs: p.runs, asc: p.bestAsc, daily: p.daily, at: Date.now() });
    return { score, better, ascUp };
  };
  N.fetchBoard = async () => {
    if (!N.db) return null;
    try {
      const s = await timeout(N.db.collection('board').limit(200).get(), 10000);
      return s.docs.map(d => { const x = d.data() || {}; return { id: d.id, name: cleanName(x.name) || '无名氏', sigil: cleanSigil(x.sigil), best: num(x.best, 0, 99999), bestFloor: num(x.bestFloor, 0, 99), bestWon: x.bestWon ? 1 : 0, wins: num(x.wins, 0, 1e6), runs: num(x.runs, 0, 1e6), was: !!x.was, asc: x.asc == null ? -1 : num(x.asc, -1, 10), daily: cleanDaily(x.daily) }; });
    } catch (e) { return null; }
  };

})(typeof window !== 'undefined' ? window : globalThis);
