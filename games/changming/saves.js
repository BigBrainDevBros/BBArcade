/* 《长明》存档：几个位子，每走一步自己存，能上云就上云。不碰画面。
   本机和云端是同一种“戏折子”，本机放在 cm.run，云端放在 data/users/{uid}/run 的 json 里：
     { v: 4, k: 'slots', savedAt, runs: [ 一局, … ], gone: [ [sid, 时间], … ] }
   每一局多带几样：sid（是哪一局）、slot（几号位，从 1 数；0 = 不占位子的玩法，-1 = 这一版认不得里面的牌，先收着）、
   rev 和 cut（动过几次、演到哪儿的指纹）、dev（上次在哪台设备）。
   两份折子碰到一起（换设备、断网以后、并进账号）只会合起来，不用谁盖掉谁：
     同一局      留演得更远的那份
     不同的局    都留；位子撞了就挪到空位，没有空位就多挂出来一格
     收场的、撕掉的  记在 gone 里，别的设备上那份旧的不会再冒出来 */
(function (root) {
  'use strict';
  const CM = root.CM, store = CM.store, N = CM.net, doc = root.document;
  const V = CM.VER, SLOTS = 3, KEY = 'run', SOON = 400, LATER = 6000;
  const parse = j => { try { return j ? JSON.parse(j) : null; } catch (e) { return null; } };
  const copy = x => (x ? JSON.parse(JSON.stringify(x)) : x);
  const tag = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);   // 只用来认是哪一局，不进戏里的随机
  const solo = r => r.mode === 'solo' || !r.mode;
  const blank = () => ({ v: V, k: 'slots', savedAt: 0, runs: [], gone: [] });

  /* ---------- 认格式 ---------- */
  const whole = r => !!r && typeof r === 'object' && r.v === V && Array.isArray(r.deck) && !r.over && r.mode !== 'race';
  /* 这一版演得下去：牌和行头都还认得（engine.js 的 CM.okRun） */
  const playable = r => whole(r) && CM.okRun(r);
  const isBook = b => !!b && b.k === 'slots' && Array.isArray(b.runs);
  /* 什么都收：折子原样，以前“只有一局”的格式变成一格，认不得的当空的 */
  function book(x) {
    if (isBook(x)) return tidy({ v: V, k: 'slots', savedAt: x.savedAt || 0, runs: x.runs.filter(r => whole(r) && r.sid), gone: Array.isArray(x.gone) ? x.gone.filter(Array.isArray) : [] });
    if (!whole(x)) return blank();
    return tidy({ v: V, k: 'slots', savedAt: x.savedAt || 0, gone: [], runs: [Object.assign({}, x, { sid: x.sid || ['o', x.mode, x.seed].join('-'), slot: solo(x) ? x.slot || 1 : 0, rev: x.rev || 1 })] });
  }

  /* ---------- 合两份折子 ---------- */
  /* 谁演得更远：先看走了几步，再看动过几次 */
  const ahead = (a, b) => (a.floor || 0) - (b.floor || 0) || (a.rev || 0) - (b.rev || 0) || (a.savedAt || 0) - (b.savedAt || 0) || (a.cut || 0) - (b.cut || 0);
  const latest = (a, b) => (b.savedAt || 0) - (a.savedAt || 0) || (a.sid < b.sid ? -1 : 1);
  function tidy(b) {
    const gone = {}; b.gone.forEach(g => { gone[g[0]] = Math.max(gone[g[0]] || 0, +g[1] || 0); });
    const by = {}; b.runs.forEach(r => { if (!gone[r.sid] && (!by[r.sid] || ahead(r, by[r.sid]) > 0)) by[r.sid] = r; });
    const all = Object.keys(by).map(k => by[k]), aside = {}, used = {}, out = [];
    all.filter(r => !solo(r)).sort(latest).forEach(r => { if (!aside[r.mode]) { aside[r.mode] = 1; r.slot = 0; out.push(r); } });
    /* 位子撞了，先开的那局坐着，后来的挪开；两台设备算出来是一样的 */
    const wait = []; all.filter(r => solo(r) && !playable(r)).forEach(r => { r.slot = -1; out.push(r); });
    all.filter(r => solo(r) && playable(r)).sort((a, c) => (a.sid < c.sid ? -1 : 1)).forEach(r => { if (r.slot > 0 && !used[r.slot]) { used[r.slot] = 1; out.push(r); } else wait.push(r); });
    wait.forEach(r => { let n = 1; while (used[n]) n++; used[n] = 1; r.slot = n; out.push(r); });
    b.runs = out.sort((a, c) => a.slot - c.slot);
    b.gone = Object.keys(gone).map(k => [k, gone[k]]).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 80);
    b.savedAt = b.runs.reduce((m, r) => Math.max(m, r.savedAt || 0), 0);
    return b;
  }
  const join = (a, b) => { a = book(a); b = book(b); return tidy({ v: V, k: 'slots', savedAt: 0, runs: a.runs.concat(b.runs).map(r => Object.assign({}, r)), gone: a.gone.concat(b.gone) }); };
  /* 折子的指纹：有没有哪一局动过、换过位子、收过场 */
  const mark = b => CM.hash(b.runs.map(r => [r.sid, r.slot, r.floor, r.rev, r.cut].join(':')).join('|') + '#' + b.gone.map(g => g[0]).sort().join(',')).toString(36) + b.runs.length;

  /* ---------- 本机 ---------- */
  const S = (CM.saves = { SLOTS, KEY, book, join, late: false, old: false });
  const dev = () => { let d = store.get('dev'); if (!d) store.set('dev', d = tag()); return d; };
  function read() {
    const raw = copy(store.get(KEY)); if (isBook(raw)) return book(raw);
    if (!raw) return blank();
    if (whole(raw)) { const b = book(raw); store.set('run.one', raw); store.set(KEY, b); return b; }   // 以前只有一局的存档：搬进一号位，原样另留一份
    if (raw.v && raw.v !== V) { store.set('run.old', raw); S.old = true; }                              // 旧版的局演不下去，收着
    store.del(KEY); return blank();
  }
  const write = b => { store.set(KEY, tidy(b)); return b; };
  const subs = []; S.on = fn => { subs.push(fn); };
  const tell = (type, d) => subs.slice().forEach(f => { try { f(type, d); } catch (e) { if (root.console) root.console.error(e); } });

  S.aside = mode => read().runs.find(r => r.mode === mode && !solo(r) && playable(r)) || null;
  S.list = () => {
    const rs = read().runs.filter(r => solo(r) && playable(r)), me = dev(), out = [];
    const top = rs.reduce((m, r) => Math.max(m, r.slot), SLOTS);
    for (let i = 1; i <= top; i++) { const r = rs.find(x => x.slot === i) || null; if (r || i <= SLOTS) out.push({ slot: i, run: r, at: r ? r.savedAt || 0 : 0, from: r && r.dev && r.dev !== me ? 'cloud' : 'local' }); }
    return out;
  };
  S.last = () => read().runs.filter(playable).sort(latest)[0] || null;
  S.find = sid => read().runs.find(r => r.sid === sid) || null;
  /* 手上这一局是不是落在存着的后头了（别的标签页、别的设备演过） */
  S.behind = run => { if (!run || !run.sid || run.mode === 'race') return false; const b = read(), r = b.runs.find(x => x.sid === run.sid); return r ? (r.rev !== run.rev || r.cut !== run.cut) && ahead(r, run) > 0 : b.gone.some(g => g[0] === run.sid); };
  S.free = () => { const used = {}; read().runs.forEach(r => { used[r.slot] = 1; }); for (let i = 1; i <= SLOTS; i++) if (!used[i]) return i; return 0; };

  /* 自动存。每一步都先落在这台设备上；cloud = 走到一个节点了，云端马上跟上，不然过几秒再跟 */
  S.put = (run, cloud) => {
    if (!run || run.over || run.mode === 'race') return false;
    const b = read(); if (!run.sid) run.sid = tag();
    if (b.gone.some(g => g[0] === run.sid)) { tell('moved', { sid: run.sid, run: null }); return false; }     // 在别处已经收场
    const was = b.runs.find(r => r.sid === run.sid), sum = r => { const c = Object.assign({}, r); delete c.savedAt; delete c.ms; delete c.rev; delete c.cut; delete c.dev; return JSON.stringify(c); };
    if (!was) { if (solo(run)) { const u = {}; b.runs.forEach(r => { u[r.slot] = 1; }); if (!run.slot || u[run.slot] || run.slot > SLOTS) { let n = 1; while (u[n]) n++; run.slot = n; } } else run.slot = 0; run.rev = 1; run.cut = CM.hash(sum(run)); }
    else {
      run.slot = was.slot;                                                                                  // 合折子时挪过位子，跟着挪
      const mine = was.rev === run.rev && was.cut === run.cut, step = sum(was) !== sum(run); if (step) { run.rev = (run.rev || 0) + 1; run.cut = CM.hash(sum(run)); }
      /* 存着的不是我上次存的那份：别处动过 */
      if (!mine) { if (ahead(was, run) > 0) { tell('moved', { sid: run.sid, run: was }); return false; } run.rev = Math.max(run.rev, was.rev + 1); }
    }
    run.savedAt = Date.now(); run.dev = dev();
    if (!solo(run)) b.runs.filter(r => r.mode === run.mode && r.sid !== run.sid).forEach(r => b.gone.push([r.sid, Date.now()]));
    b.runs = b.runs.filter(r => r.sid !== run.sid).concat(copy(run)); write(b); plan(cloud ? SOON : LATER);
    return true;
  };
  /* 演完、弃演、撕掉：位子空出来 */
  S.drop = run => {
    if (!run || !run.sid) return; const b = read();
    b.gone.push([run.sid, Date.now()]); b.runs = b.runs.filter(r => r.sid !== run.sid); write(b); plan(0);
  };

  /* ---------- 云端 ----------
     cm.sync 记着上次和哪个账号对齐时的指纹：断网、关页以后还知道有没有欠着没交的。 */
  let timer = null, due = 0, busy = null, again = false, tries = 0, okUid = null, seen = null;
  const canSync = () => { if (N.canCloud()) okUid = N.uid; return !!N.db && !!N.uid && okUid === N.uid && (N.status === 'cloud' || N.status === 'readonly'); };   // 这次连上过就一直试，不因为一笔没写成就不写了
  const owes = () => { const s = store.get('sync'); return !s || s.uid !== N.uid || s.mark !== mark(read()); };
  function plan(ms) { const t = Date.now() + ms; if (timer && due <= t) return; clearTimeout(timer); due = t; timer = setTimeout(() => { timer = null; S.flush(); }, ms); }
  /* 把别处来的一份合进本机。返回：合完是不是比那一份多出什么 */
  function absorb(theirs) {
    const x = theirs && !isBook(theirs) && theirs.v && theirs.v !== V ? theirs : null;
    if (x) { if (!store.get('run.old')) store.set('run.old', x); S.old = true; }
    const mine = read(), t = book(theirs), m = join(mine, t);
    if (mark(m) !== mark(mine)) { write(m); tell('change'); }
    return mark(m) !== mark(t) || !isBook(theirs);
  }
  /* cloud-bb.js 发现别的设备写过时来问：合完没有多出别的，就照写；多了，就先别写，换成合好的再来一遍 */
  /* 手里另有一份要并进来（没登录时玩的局）：并进折子，欠云端的随后补交 */
  S.take = x => { absorb(x); if (canSync() && owes()) plan(0); };
  let kept = false;
  S.meet = json => { const before = mark(read()); absorb(parse(json)); kept = mark(read()) !== before; if (kept) again = true; return kept ? 'keep' : 'write'; };
  async function push(uid) {
    const path = 'data/users/' + uid + '/run';
    for (let i = 0; i < 6; i++) {
      if (N.uid !== uid) return false;
      if (N.backend !== 'bb') { const s = await N.db.doc(path).get(); if (N.uid !== uid) return false; if (s.exists) absorb(parse((s.data() || {}).json)); }   // 先看一眼再写，不盲写
      const b = read(), m = mark(b); if (!b.runs.length && !b.gone.length) { store.set('sync', { uid, mark: m }); return true; }
      kept = false; await N.db.doc(path).set({ json: JSON.stringify(b), at: Date.now() });
      if (N.uid !== uid) return false;
      if (!kept) { store.set('sync', { uid, mark: m }); return true; }
    }
    return false;
  }
  /* 现在就交。返回 true = 云端和这台一样了 */
  S.flush = () => {
    if (!canSync()) return Promise.resolve(false);
    if (busy) { again = true; return busy; }
    if (!owes()) return Promise.resolve(true);
    clearTimeout(timer); timer = null; const uid = N.uid;
    return (busy = (async () => {
      let ok = false;
      try { do { again = false; ok = await push(uid); } while (again && N.uid === uid); tries = 0; if (ok && N.status === 'readonly') N.status = 'cloud'; } catch (e) { ok = false; }
      busy = null; const late = !ok && N.uid === uid;
      if (late) plan(Math.min(60000, 4000 * Math.pow(2, tries++)));
      if (late !== S.late) { S.late = late; tell('late', late); }
      if (ok && owes()) plan(LATER);
      return ok;
    })());
  };
  /* 认到人、取到云端那份以后，合进来；这台有多的就交上去 */
  N.on(type => {
    if (type !== 'net' || !N.canCloud()) return; const c = N.cloudRun; okUid = N.uid;
    if (c && c !== seen) { seen = c; if (!absorb(c.run)) store.set('sync', { uid: N.uid, mark: mark(read()) }); }
    if (owes()) plan(SOON);
  });
  /* 切回来时看看别的设备有没有往下演（只有 Claude 那边要自己看；bbarcade 写的时候会对版本） */
  async function peek() {
    if (N.backend === 'bb' || !canSync() || busy) return; const uid = N.uid;
    try { const s = await N.db.doc('data/users/' + uid + '/run').get(); if (N.uid === uid && s.exists) { absorb(parse((s.data() || {}).json)); if (owes()) plan(SOON); } } catch (e) { /* 下次再看 */ }
  }
  if (root.addEventListener) {
    root.addEventListener('pagehide', () => S.flush());
    root.addEventListener('online', () => { tries = 0; S.flush(); });
    root.addEventListener('storage', ev => { if (ev.key === 'cm.' + KEY) tell('change'); });    // 别的标签页存了
  }
  if (doc) doc.addEventListener('visibilitychange', () => { if (doc.hidden) S.flush(); else peek(); });
  /* 上次在账号里挑剩的那局，也放回来 */
  const other = N.backend === 'bb' ? null : store.get('run.other'); if (whole(other)) { write(join(read(), other)); store.del('run.other'); }
  read();
})(typeof window !== 'undefined' ? window : globalThis);
