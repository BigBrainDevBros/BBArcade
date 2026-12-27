/* 《长明》对台戏：同一张戏单，各演各的，看谁走得远。这里只管联机，不碰画面。

   每个人手里有一张“牌子”（card），写着自己的全部现状：名字、演到第几步、多少分、喝了几声倒彩，
   还有这个戏班的单子（谁是班主、演几折、哪一场）。有变化就整张再发一遍，没变化也每 10 秒发一遍。
   牌子带版本号，只认最新的，所以丢了、重复了、先后颠倒了都不要紧：收到最后一张就全对了。
   断线的时候照样演，连回来把最新一张补发出去就接上了。

   消息怎么送由下面的“通道”管，可以换：CM.race.use({ ready, join, send, on, leave })。
   试玩版用 claude.use('room')，写在本文件末尾；bbarcade 用 race-bb.js。
   别人发来的一律当作不可信的数据来清洗。 */
(function (root) {
  'use strict';
  const CM = (root.CM = root.CM || {}), store = CM.store, N = CM.net;
  const PV = 1;   // 牌子格式的版本。格式改了就加一
  const T = { beat: 10000, lost: 28000, settle: 120000, heir: 45000, probe: 3000, slow: 8000, gap: 400, keep: 6 * 3600e3 };
  const MAX = 8, BOOS = 3;

  /* ---------- 暗号：四个字加一个校验字，抄错一个字当场就知道 ---------- */
  const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';   // 没有 0 1 i l o，念起来不会混
  const tail = s => { let h = 7; for (const ch of s) h = (h * 33 + ABC.indexOf(ch) * 5 + 3) % 31; return ABC[h]; };
  const pick = n => { let s = ''; const c = root.crypto; const r = c && c.getRandomValues ? c.getRandomValues(new Uint32Array(n)) : null; for (let i = 0; i < n; i++) s += ABC[(r ? r[i] : Math.floor(Math.random() * 1e9)) % ABC.length]; return s; };
  const newCode = () => { const s = pick(4); return s + tail(s); };
  /* 返回 { code } 或 { err }：empty 没填 / short 字数不对 / odd 有暗号里不会出现的字 / typo 有一个字不对 */
  function readCode(x) {
    const s = String(x == null ? '' : x).replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toLowerCase().replace(/[\s\u3000\-_.,，。、·「」"'“”]/g, '');
    if (!s) return { err: 'empty' };
    if ([...s].some(ch => ABC.indexOf(ch) < 0)) return { err: 'odd' };
    if (s.length !== 5) return { err: 'short' };
    return s[4] === tail(s.slice(0, 4)) ? { code: s } : { err: 'typo' };
  }

  /* ---------- 规矩的指纹：两边的牌、对手、地图只要有一处不一样，同一张戏单演出来就不是同一场 ---------- */
  const fnv = s => { let a = 2166136261, b = 0x9e3779b9; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) + a | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
  let print = null;
  function rules() {
    if (print) return print;
    const out = [], seen = new Set(), walk = (x, d) => {
      if (typeof x === 'function') { out.push(Function.prototype.toString.call(x)); if (x.prototype) Object.getOwnPropertyNames(x.prototype).forEach(k => { const g = Object.getOwnPropertyDescriptor(x.prototype, k); if (k !== 'constructor' && typeof g.value === 'function') out.push(k + g.value); }); return; }
      if (!x || typeof x !== 'object') { out.push(String(x)); return; }
      if (seen.has(x) || d > 9) return; seen.add(x);
      Object.keys(x).sort().forEach(k => { out.push(k); walk(x[k], d + 1); });
    };
    ['CARDS', 'RELICS', 'ENEMIES', 'MV', 'ACTS', 'EVENTS', 'STATUS', 'START_DECK', 'DECK_SIZE', 'RUSH', 'ASC', 'MAP', 'POOL', 'Rng', 'hash', 'newRun', 'score', 'genMap', 'reachable', 'enterNode', 'encounterFor', 'addCard', 'swapCards', 'weakest', 'forceIn', 'dropCard', 'gainRelic', 'relicPool', 'randomRelic', 'restHeal', 'mainGroup', 'rewardFor', 'shopFor', 'price', 'eventFor', 'runOps', 'Combat', 'finishCombat', 'afterBoss'].forEach(k => { out.push('#' + k); walk(CM[k], 0); });
    /* 再真的走一遍图：写在函数外头的小工具改了，也看得出来 */
    try { for (let i = 0; i < 3; i++) out.push(JSON.stringify(CM.genMap('FINGERPRINT', i))); } catch (e) { out.push('nomap'); }
    return (print = PV + '.' + fnv(out.join('\u0001')));
  }

  /* ---------- 清洗 ---------- */
  const num = (x, lo, hi) => { x = Number(x); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : lo; };
  const id = (x, n) => (typeof x === 'string' && new RegExp('^[a-z0-9]{1,' + (n || 24) + '}$').test(x) ? x : '');
  const STATES = ['play', 'won', 'dead', 'quit'];
  const cleanRoom = r => { if (!r || typeof r !== 'object' || !id(r.host) || !id(r.by)) return null; const m = id(r.m, 12), seed = /^[A-Z0-9]{4,12}$/.test(String(r.seed || '')) ? String(r.seed) : ''; return { rev: num(r.rev, 1, 1e6), by: r.by, host: r.host, len: r.len === 3 ? 3 : 1, m: m && seed ? m : '', seed: m && seed ? seed : '' }; };
  const cleanSt = s => (s && typeof s === 'object' && id(s.m, 12) ? { m: s.m, floor: num(s.floor, 0, 99), act: num(s.act, 0, 4), hp: num(s.hp, 0, 999), maxHp: num(s.maxHp, 1, 999), score: num(s.score, 0, 99999), state: STATES.indexOf(s.state) >= 0 ? s.state : 'play' } : null);
  const sigil = g => (N.SIGILS && N.SIGILS.indexOf(g) >= 0 ? g : '影');
  function cleanCard(c) {
    if (!c || typeof c !== 'object' || c.k !== 'c' || !id(c.s) || !id(c.t) || typeof c.r !== 'string') return null;
    const same = c.v === PV && c.r === rules();
    return { k: 'c', v: num(c.v, 0, 999), r: c.r.slice(0, 40), same, s: c.s, t: c.t, e: num(c.e, 0, 9e15), n: num(c.n, 0, 1e9), nm: N.cleanName(c.nm) || '无名氏', g: sigil(c.g),
      rm: same ? cleanRoom(c.rm) : null, st: same ? cleanSt(c.st) : null, boo: same && c.boo && id(c.boo.m, 12) ? { m: c.boo.m, n: num(c.boo.n, 0, BOOS) } : null, bye: c.bye === 1 || c.bye === 2 ? c.bye : 0 };
  }

  /* ---------- 对外 ---------- */
  const subs = [];
  const emit = (type, data) => subs.slice().forEach(fn => { try { fn(type, data); } catch (e) { console.error(e); } });
  const on = fn => { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
  let link = null, cur = null, ticker = 0;
  const now = () => Date.now();

  /* 座位跟着账号走：刷新、换设备回来还是同一个人。发出去的是搅过的，不是账号本身 */
  function seatFor(code) {
    let u = (link && link.uid && link.uid()) || N.uid;
    if (!u) { u = store.get('race.me'); if (!id(u)) { u = pick(12); store.set('race.me', u); } }
    return 'p' + fnv(code + '|' + u);
  }
  const mkCur = (code, host) => ({ code, seat: seatFor(code), tab: pick(10) /* 这一次入座的号，刷新、重进都换新的 */, e: now(), n: 0, phase: 'joining', slow: false, link: 'retry', flag: null, err: null, at: now(), downAt: now(), knew: false,
    rm: null, st: null, boo: null, cast: [], peers: {}, want: !!host, probeAt: 0, lastSend: 0, dirty: false, timer: 0, here: null });
  /* 牌子谁新：先看第几次入座，再看是哪一页，再看第几张 */
  const fresher = (a, b) => a.e - b.e || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0) || a.n - b.n;

  function myCard(bye) { const c = cur; return { k: 'c', v: PV, r: rules(), s: c.seat, t: c.tab, e: c.e, n: ++c.n, nm: N.displayName(), g: N.profile.sigil, rm: c.rm, st: c.st, boo: c.boo, bye: bye || 0 }; }
  const mute = c => c.phase !== 'in' || c.flag === 'moved' || c.flag === 'elsewhere' || c.flag === 'full';
  function flush() { const c = cur; if (!c) return; c.timer = 0; if (mute(c) || c.link !== 'up') return; c.lastSend = now(); c.dirty = false; link.send(myCard()); }
  /* 有变化就发，挨得太近的合成一张 */
  function send() { const c = cur; if (!c) return; c.dirty = true; if (c.timer) return; c.timer = setTimeout(flush, Math.max(0, T.gap - (now() - c.lastSend))); }
  const hello = () => { if (cur && cur.link === 'up') link.send({ k: 'h', s: cur.seat, t: cur.tab }); };

  /* ---------- 本机记一份：刷新、手机切走被清掉，都还能接着演 ---------- */
  function keep(run) {
    const c = cur; if (!c || c.flag === 'elsewhere' || c.flag === 'moved') return;
    if (run !== undefined) c.run = run;
    if (!c.rm || !c.rm.m) { store.set('race', { v: PV, r: rules(), code: c.code, seat: c.seat, at: now(), host: !!(c.rm && c.rm.host === c.seat), rm: c.rm }); return; }
    store.set('race', { v: PV, r: rules(), code: c.code, seat: c.seat, at: now(), host: c.rm.host === c.seat, rm: c.rm, st: c.st, boo: c.boo, cast: c.cast, run: c.run || null, peers: Object.values(c.peers).map(p => p.c) });
  }
  const drop = () => store.del('race');
  function saved() {
    const s = store.get('race'); if (!s || typeof s !== 'object') return null;
    if (s.r !== rules() || !(now() - num(s.at, 0, 9e15) < T.keep) || readCode(s.code).err || s.seat !== seatFor(s.code)) return null;
    return { code: s.code, host: !!s.host, rm: cleanRoom(s.rm), st: cleanSt(s.st), boo: s.boo || null, cast: Array.isArray(s.cast) ? s.cast.filter(x => id(x)) : [], run: s.run && s.run.mode === 'race' && !s.run.over ? s.run : null, peers: Array.isArray(s.peers) ? s.peers : [], at: s.at };
  }

  /* ---------- 收 ---------- */
  const seen = p => { p.at = now(); p.away = 0; };
  function take(raw, live) {
    const c = cur, k = cleanCard(raw); if (!c || !k) return;
    if (k.s === c.seat) { if (k.t !== c.tab) twin(k, live); return; }
    let p = c.peers[k.s]; let f = p ? fresher(k, p.c) : 1;
    if (p && f < 0 && live && k.t !== p.c.t && !here(p)) f = 1;   // 原来那一页早没声了，这是他换的新页，只是那台机器的钟慢
    if (f <= 0) { if (live && p.c.t === k.t) { if (f === 0) seen(p); } else if (live && f < 0) link.send({ k: 'm', c: [p.c] }); return; }   // 他换了一页，可入座的次数比我记得的旧：告诉他
    if (!p) { if (Object.keys(c.peers).length >= 24) return; p = c.peers[k.s] = { at: 0, away: 0, first: now() }; }
    const was = p.c; p.c = k; if (live) seen(p); if (k.bye) { p.away = p.away || now(); p.at = Math.min(p.at, now() - T.lost - 1); }
    if (k.rm) mergeRoom(k.rm);
    if (!was || was.same !== k.same || JSON.stringify([was.st, was.boo, was.nm, was.g, was.bye]) !== JSON.stringify([k.st, k.boo, k.nm, k.g, k.bye])) { if (k.st && c.rm && k.st.m === c.rm.m) keep(); }
    if (live && c.phase === 'joining') c.heard = c.heard || now();
    emit('change');
  }
  /* 同一个账号的另一页 */
  function twin(k, live) {
    const c = cur, mine = { e: c.e, t: c.tab, n: c.n }, newer = k.e > c.e || (k.e === c.e && k.t > c.tab);
    if (k.rm) mergeRoom(k.rm);
    if (c.flag === 'elsewhere') { if (!live) return; c.twin = k; c.twinAt = now(); if (k.bye) { c.flag = null; c.e = k.e + 1; adopt(k); if (c.phase === 'in') send(); emit('change'); } return; }
    if (c.phase !== 'in' || !live || k.bye) {   // 刚进来，或者是别人替那一页转述的：我坐下，号往后排
      if (!c.twin || fresher(k, c.twin) > 0) c.twin = k; if (live && !k.bye) c.twinAt = now();
      if (newer) { c.e = k.e + 1; if (c.phase === 'in') send(); }
      return;
    }
    if (newer) { c.flag = 'moved'; emit('change'); }   // 那一页后来坐下的，这一页让位
    else if (fresher(mine, k) > 0) send();
  }
  const rmNewer = (a, b) => !b || a.rev > b.rev || (a.rev === b.rev && a.by < b.by);
  function mergeRoom(rm) {
    const c = cur; if (!rmNewer(rm, c.rm)) return;
    const m0 = c.rm ? c.rm.m : ''; c.rm = rm; keepRoom();
    if (rm.m && rm.m !== m0) newMatch();
  }
  const keepRoom = () => { if (cur && cur.phase === 'in') keep(); };
  /* 锣响了。早就在班里的直接上台；刚进来的由玩家自己挑，追还是等 */
  function newMatch() {
    const c = cur; c.st = null; c.boo = { m: c.rm.m, n: 0 }; c.run = null;
    c.cast = c.phase === 'in' ? Object.values(c.peers).filter(p => here(p) && p.c.same).map(p => p.c.s) : [];   // 开锣时在场的都算上，哪怕他一张牌子都没来得及报
    if (c.phase === 'in' && !c.flag) begin(); else c.late = true;
  }
  function begin() { const c = cur, r = c.rm; c.late = false; keep(null); emit('start', { seed: r.seed, len: r.len, m: r.m }); }

  function onLink(ev, data, how) {
    const c = cur; if (!c) return;
    if (ev === 'msg') {
      if (!data || typeof data !== 'object') return;
      if (data.k === 'c') { take(data, true); return; }
      if (data.k === 'h' && id(data.t) && data.t !== c.tab) {   // 有人刚来，打听班里有谁
        if (c.phase === 'in') { setTimeout(() => { if (cur === c) { c.lastSend = 0; send(); } }, Math.random() * 150); if (eldest()) { const l = Object.values(c.peers).filter(p => p.c.s !== data.s ? !here(p) : p.c.t !== data.t).map(p => p.c); if (l.length) link.send({ k: 'm', c: l.slice(0, MAX) }); } }
        return;
      }
      if (data.k === 'm' && Array.isArray(data.c)) data.c.slice(0, MAX).forEach(x => take(x, false));
      return;
    }
    if (ev === 'here') { c.here = data; Object.values(c.peers).forEach(p => { const h = data.indexOf(p.c.t) >= 0 && !p.c.bye; if (h) seen(p); else if (!p.away) p.away = now(); }); emit('change'); return; }
    if (ev === 'up') {
      if (c.link !== 'up') { c.link = 'up'; Object.values(c.peers).forEach(p => { if (!p.c.bye && c.downAt) p.at += now() - Math.max(c.downAt, p.at); }); c.downAt = 0; }
      c.path = how || c.path;
      if (c.phase === 'joining') { if (!c.probeAt) { c.probeAt = now(); hello(); setTimeout(() => cur === c && c.phase === 'joining' && hello(), 700); setTimeout(() => cur === c && c.phase === 'joining' && hello(), 1700); } }
      else { hello(); c.lastSend = 0; send(); }
      emit('change'); return;
    }
    if (ev === 'path') { c.path = data; emit('change'); return; }
    if (ev === 'down') { if (c.link !== 'retry') { c.link = 'retry'; c.downAt = now(); } emit('change'); return; }
    if (ev === 'fail') { c.err = data || 'error'; emit('change'); }   // 再试也没用的：没登录
  }

  /* ---------- 谁在、谁是班主 ---------- */
  const here = p => (p.c.bye || p.away ? false : cur.here ? cur.here.indexOf(p.c.t) >= 0 : cur.link !== 'up' || now() - p.at < T.lost);
  const goneFor = p => (here(p) ? 0 : cur.link !== 'up' && !p.c.bye ? 0 : now() - (p.away || p.at + T.lost));
  const eldest = () => !Object.values(cur.peers).some(p => here(p) && p.c.same && p.c.s < cur.seat);
  /* 这一场我已经在别的页面演过：成绩照旧，不能拿同一张戏单重来 */
  function adopt(k) { const c = cur; if (c.st || !k.st || !c.rm || k.st.m !== c.rm.m) return; c.st = Object.assign({}, k.st, k.st.state === 'play' ? { state: 'quit' } : {}); if (k.boo && k.boo.m === c.rm.m) c.boo = k.boo; c.late = false; }
  function settleIn() {   // 打听完了，坐下
    const c = cur, sv = c.back;
    c.phase = 'in';
    const others = Object.values(c.peers).filter(here);
    if (others.length >= MAX && !(c.twin && c.twin.st)) { c.flag = 'full'; emit('change'); return; }
    const r = c.rm, tw = c.twin;
    if (r && r.m) {
      if (sv && sv.rm && sv.rm.m === r.m && sv.st) { c.st = sv.st; c.boo = sv.boo && sv.boo.m === r.m ? { m: r.m, n: num(sv.boo.n, 0, BOOS) } : { m: r.m, n: 0 }; c.run = sv.run; c.cast = sv.cast; c.late = false; }
      if (tw && tw.st && tw.st.m === r.m && !c.run) {   // 这一场我在别的页面上演着，或者演过了
        if (tw.st.state === 'play' && c.twinAt && now() - c.twinAt < T.lost) { c.flag = 'elsewhere'; emit('change'); return; }
        adopt(tw);
      }
    }
    if (!r && c.want) c.rm = { rev: 1, by: c.seat, host: c.seat, len: 1, m: '', seed: '' };
    if (c.run && !(sv && sv.run === c.run)) c.run = null;
    keep(); send(); emit('change');
    if (c.run && sv) emit('resume', c.run);
  }
  function tick() {
    const c = cur; if (!c) return; const t = now();
    if (c.phase === 'joining') {
      if (c.probeAt && (c.want && !c.back ? t - c.probeAt > 500 : (c.heard && t - c.heard > 500) || t - c.probeAt > T.probe)) settleIn();
      else if (!c.slow && t - c.at > T.slow && !c.probeAt) { c.slow = true; emit('change'); }
      /* 有本机记着的一局：连不上也先演着，连上了再报 */
      if (c.back && c.back.run && !c.probeAt && c.phase === 'joining') settleIn();
      return;
    }
    if (mute(c)) { if (c.flag === 'elsewhere' && t - c.twinAt > T.lost && c.link === 'up') { c.flag = null; c.e = Math.max(c.e, c.twin.e + 1); adopt(c.twin); send(); emit('change'); } return; }
    if (c.link === 'up' && !c.here && t - c.lastSend > T.beat) flush();
    const sig = JSON.stringify(Object.values(c.peers).map(p => [p.c.s, here(p), goneFor(p) > T.settle]).concat([[c.link === 'up' || t - c.downAt < 1500]]));
    if (sig !== c.sig) { c.sig = sig; emit('change'); }
    /* 班主不在了：在场的人里排最前的那个接过来 */
    if (c.link === 'up' && c.rm && c.rm.host !== c.seat) {
      const h = c.peers[c.rm.host]; if (h) c.noHost = 0; else c.noHost = c.noHost || t;
      const gone = h ? (h.c.bye === 1 ? true : goneFor(h) > T.heir) : t - c.noHost > T.heir;
      if (gone && eldest()) { c.rm = Object.assign({}, c.rm, { rev: c.rm.rev + 1, by: c.seat, host: c.seat }); keep(); send(); emit('change'); }
    }
  }

  /* ---------- 动作 ---------- */
  function enter(code, host, back) {
    if (!link || link.ready() !== 'ok') return false;
    if (cur && cur.code === code && !cur.flag && !cur.err && !back) return true;   // 连点两下、重复进同一个班：还是这一次
    if (cur) shut(cur.flag ? 0 : 1);
    cur = mkCur(code, host); cur.back = back || null;
    if (back) { cur.rm = back.rm; back.peers.forEach(x => take(x, false)); cur.late = !!(back.rm && back.rm.m && !back.st); }
    link.join(code); clearInterval(ticker); ticker = setInterval(tick, 250); emit('change');
    return true;
  }
  function shut(bye) {
    const c = cur; if (!c) return; clearTimeout(c.timer); clearInterval(ticker);
    if (bye && c.phase === 'in' && !mute(c)) link.send(myCard(bye));
    cur = null; link.leave();
  }
  const API = CM.race = {
    T, on, rules, readCode, saved, drop, MAX, BOOS,
    use(x) { if (cur) shut(1); link = x; x.on(onLink); emit('change'); },
    ready: () => (link ? link.ready() : 'off'),
    get cur() { return cur; },
    open: () => enter(newCode(), true),
    join(text) { const r = readCode(text); if (r.err) return r; return enter(r.code, false) ? r : { err: 'off' }; },
    /* 接回上次没散的班：刷新、关了页面再来 */
    back() { const s = saved(); return s ? enter(s.code, false, s) : false; },
    leave() {
      const c = cur; if (!c) return;
      if (!mute(c) && c.st && c.st.state === 'play') c.st = Object.assign({}, c.st, { state: 'quit' });
      const other = c.flag === 'moved' || c.flag === 'elsewhere'; shut(1); if (!other) drop(); emit('change');
    },
    isHost: () => !!(cur && cur.phase === 'in' && !cur.flag && cur.rm && cur.rm.host === cur.seat),
    canStart: () => API.isHost() && cur.link === 'up',
    setLen(n) { if (!API.isHost()) return; const r = cur.rm; cur.rm = Object.assign({}, r, { rev: r.rev + 1, by: cur.seat, len: n === 3 ? 3 : 1 }); keep(); send(); emit('change'); },
    start() { if (!API.canStart()) return false; const c = cur; c.rm = Object.assign({}, c.rm, { rev: c.rm.rev + 1, by: c.seat, m: pick(8), seed: CM.randomSeed() }); c.lastSend = 0; newMatch(); send(); return true; },
    /* 晚到的人：用同一张戏单从头追 */
    chase() { const c = cur; if (c && c.late && !c.flag && c.rm && c.rm.m) begin(); },
    /* 在两页之间换手 */
    here() { const c = cur; if (!c || c.flag !== 'moved') return; const s = saved(); shut(0); if (s) enter(s.code, false, s); else enter(c.code, false); },
    push(run) {
      const c = cur; if (!c || c.flag || !run || run.mode !== 'race' || !c.rm || run.raceM !== c.rm.m) return;
      c.st = { m: c.rm.m, floor: run.floor, act: run.act, hp: Math.max(0, run.hp), maxHp: run.maxHp, score: CM.score(run), state: run.over === 'won' ? 'won' : run.over ? 'dead' : 'play' };
      const s = JSON.stringify(c.st); keep(run.over ? null : run); if (s === c.said) return; c.said = s; send(); emit('change');
    },
    boo() { const c = cur; if (!c || mute(c) || !c.rm || !c.rm.m || c.link !== 'up') return false; if (!c.boo || c.boo.m !== c.rm.m) c.boo = { m: c.rm.m, n: 0 }; if (c.boo.n >= BOOS) return false; c.boo = { m: c.boo.m, n: c.boo.n + 1 }; keep(); send(); emit('change'); return true; },
    left: () => (cur && cur.boo && cur.rm && cur.boo.m === cur.rm.m ? BOOS - cur.boo.n : BOOS),
    boos: () => (cur && cur.rm && cur.rm.m ? Object.values(cur.peers).reduce((a, p) => a + (p.c.boo && p.c.boo.m === cur.rm.m ? p.c.boo.n : 0), 0) : 0),
    busy: () => !!(cur && cur.st && cur.st.state === 'play' && cur.rm && cur.st.m === cur.rm.m),
    /* 班里的人：自己在最前 */
    people() {
      const c = cur; if (!c) return [];
      const me = { me: true, s: c.seat, name: N.displayName(), sigil: N.profile.sigil, on: true, same: true, host: !!(c.rm && c.rm.host === c.seat) };
      return [me].concat(Object.values(c.peers).filter(p => here(p) || (!p.c.bye && goneFor(p) < T.settle)).sort((a, b) => a.first - b.first).map(p => ({ s: p.c.s, name: p.c.nm, sigil: p.c.g, on: here(p), same: p.c.same, host: !!(c.rm && c.rm.host === p.c.s), st: c.rm && c.rm.m && p.c.st && p.c.st.m === c.rm.m ? p.c.st : null })));
    },
    /* 这一场的名次。gone：掉线了；out：掉线太久，按最后报来的成绩算 */
    table() {
      const c = cur; if (!c || !c.rm || !c.rm.m) return [];
      const rows = []; if (c.st && c.st.m === c.rm.m) rows.push({ me: true, s: c.seat, name: N.displayName(), sigil: N.profile.sigil, st: c.st, gone: false, out: false });
      Object.values(c.peers).forEach(p => {
        let st = p.c.st && p.c.st.m === c.rm.m ? p.c.st : null;
        if (!st && c.cast.includes(p.c.s) && p.c.bye !== 1) st = { m: c.rm.m, floor: 0, act: 0, hp: 1, maxHp: 1, score: 0, state: 'play', none: true };   // 一开锣就断了线，还没报过
        if (st) { const g = st.state === 'play' && !here(p); rows.push({ s: p.c.s, name: p.c.nm, sigil: p.c.g, st, gone: g, out: g && goneFor(p) > T.settle }); }
      });
      return rows.sort((a, b) => (b.st.state === 'won') - (a.st.state === 'won') || b.st.score - a.st.score || (a.s < b.s ? -1 : 1));
    },
    settled: () => API.table().every(r => r.st.state !== 'play' || r.out),
    code: () => (cur ? cur.code : ''),
    steps: () => (cur && cur.rm ? cur.rm.len : 1) * ((CM.MAP ? CM.MAP.ROWS : 7) + 1),
  };
  /* 关页面、切走：说一声“我暂时不在”，回来就接上 */
  if (root.addEventListener) {
    root.addEventListener('pagehide', () => { if (cur && !mute(cur) && cur.link === 'up') link.send(myCard(2)); }, true);   // 抢在前面：supabase-js 自己也听这个，一听到就把线关了
    root.addEventListener('pageshow', e => { if (e.persisted && cur) { cur.lastSend = 0; send(); if (link.poke) link.poke(); } });
  }
  if (N && N.on) N.on(type => { if (type === 'net' && cur) send(); emit('net'); });

  /* ---------- 试玩版的通道：claude.use('room') 的在场状态 ----------
     这里只有“每个人的现状”，没有历史；谁在谁不在由平台说了算。 */
  function claudeLink(cl) {
    let room, state = 'wait', fn = () => {}, g = 0, r = null, off = null, last = null, wait = 0, tries = 0, name = '';
    cl.use('room').then(x => { room = x; state = x ? 'ok' : 'off'; emit('net'); }, () => { state = 'off'; emit('net'); });
    const off1 = () => { const x = r, o = off; r = null; off = null; clearTimeout(wait); try { if (o) o(); } catch (e) { /* 已经断了 */ } if (x) Promise.resolve().then(() => x.leave()).catch(() => {}); };
    const again = me => { if (me !== g) return; off1(); fn('down'); wait = setTimeout(() => dial(me), Math.min(15000, 800 * 2 ** tries++) * (0.7 + Math.random() * 0.6)); };
    const put = () => { const me = g; if (r && last) Promise.resolve(r.presence({ c: last })).catch(() => { if (me === g && r) again(me); }); };
    function dial(me) {
      let late = false; const t = setTimeout(() => { late = true; again(me); }, 12000);
      room.join('r-' + name).then(x => {
        clearTimeout(t); if (me !== g || late || r) { x.leave(); return; }
        r = x; tries = 0;
        const read = list => { const l = list.filter(p => !p.sameTab && p.kind !== 'agent' && p.presence && p.presence.c); fn('here', l.map(p => String(p.presence.c.t))); l.forEach(p => fn('msg', p.presence.c)); };
        off = x.onPeers(ch => { if (me === g && r === x) read(ch.peers); }, () => { if (me === g && r === x) again(me); });
        fn('up'); put(); read(x.peers());
      }, () => { clearTimeout(t); if (!late) again(me); });
    }
    return {
      kind: 'claude', ready: () => state, on(f) { fn = f; }, uid: () => N.uid,
      join(code) { g++; off1(); last = null; tries = 0; name = code; dial(g); },
      send(m) { if (m.k === 'c') { last = m; put(); } },
      leave() { g++; const x = r; r = null; if (off) try { off(); } catch (e) { /* 没事 */ } off = null; clearTimeout(wait); if (x) setTimeout(() => { Promise.resolve().then(() => x.leave()).catch(() => {}); }, last && last.bye ? 300 : 0); },
    };
  }
  if (root.claude && typeof root.claude.use === 'function') API.use(claudeLink(root.claude));
})(typeof window !== 'undefined' ? window : globalThis);
