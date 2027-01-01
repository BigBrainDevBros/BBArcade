/* bbarcade.fun/faceoff：FaceOff 本体和老网址（bigbraindevbros.github.io/FaceOff/）上的一模一样，一个字不改；
   只多这一个文件，放在页面最前面，在游戏启动之前做两件事：

   1. 搬进度。浏览器的存档是按网址分开放的，老网址上玩出来的段位、僵尸纪录和设置，这边读不到。
      第一次来的时候，先试一下老网址通不通，通就过去一趟（老网址上的 carry.html），把数据带回来，一共不到一秒。
      老网址打不开就先正常玩，下次来再搬。老网址上的那一份不删不改。登录凭证从来不搬。
   2. 一个登录。首页和别的游戏登录后存在 bb.auth，FaceOff 自己存在 faceoff.auth.v1。这里让两边始终是同一个人：
      首页登录了，进 FaceOff 不用再登；FaceOff 里登录、退出、改名，首页也跟着变。
      换了人，前一个人还没交到云上的进度按人收好（faceoff.hub.left），等他回来再并进去，不会丢，也不会算到别人头上。

   这里只动浏览器里的存档，不碰游戏的变量（游戏的反作弊会把那当成外挂）。
   存档的样子跟着 FaceOff 的 src/meta/account.js、cloudsave.js、cloudacct.js；那边改了键名，这里要跟着改。
   测试：node tests/faceoff-link.mjs。 */
(function (root) {
  'use strict';
  var OLD = 'https://bigbraindevbros.github.io/FaceOff/carry.html';
  var HUB = 'bb.auth', AUTH = 'faceoff.auth.v1', META = 'faceoff.meta.v1', GUEST = 'faceoff.meta.guest', ACCT = 'faceoff.acct.v1',
    ADOPTED = 'faceoff.acct.adopted', BASE = 'faceoff.sync.base.v1', LEFT = 'faceoff.sync.left.v1', ZOWNER = 'faceoff.sync.zombie.v1', WALLET = 'faceoff.wallet.on';
  var ZKEYS = { rec: 'fo.zombie.records.v1', day: 'fo.zombie.daily.v1', run: 'fo.zombie.save.v1' };
  /* 自己用的三个键：搬过没有、本机这份进度是谁的、按人收好的进度 */
  var MOVED = 'faceoff.hub.moved', OWNER = 'faceoff.hub.owner', QUEUE = 'faceoff.hub.left';
  /* 跟着账号走的那些进度（account.js 的 SYNC），和其中归服务器管的钱包 */
  var SYNC = ['shells', 'earned', 'sign', 'paints', 'equip', 'tut', 'knives', 'knife', 'career', 'contracts', 'telemetry', 'loadouts', 'profiles', 'aimview', 'perf', 'combatux'];
  var PURSE = { shells: 1, earned: 1, sign: 1, paints: 1, knives: 1 };
  var L = null; try { L = root.localStorage; L.getItem(HUB); } catch (e) { L = null; }

  function get(k) { try { return L.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v == null) L.removeItem(k); else L.setItem(k, v); return true; } catch (e) { return false; } }
  function plain(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function parse(t) { try { var v = JSON.parse(t || 'null'); return plain(v) ? v : null; } catch (e) { return null; } }
  function read(k) { return parse(get(k)); }
  function write(k, o) { return set(k, o == null ? null : JSON.stringify(o)); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function canon(o) { if (Array.isArray(o)) return o.map(canon); if (!plain(o)) return o; var r = {}; Object.keys(o).sort().forEach(function (k) { r[k] = canon(o[k]); }); return r; }
  function same(a, b) { return JSON.stringify(canon(a)) === JSON.stringify(canon(b)); }

  /* ---- 段位存档（cloudacct.js 的 idFor，game.js 的校验码） ---- */
  function hash(s, h) { for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }
  function idFor(uid) { return 'l:c' + hash(String(uid), 2166136261) + hash(String(uid) + '~', 40389); }
  function sum(s) {
    var a = 3735928559 ^ 0, b = 1103547991 ^ 0;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
  }
  function goodSave(s) { return !!(plain(s) && plain(s.rank) && typeof s.rank.rp === 'number' && plain(s.stats) && Array.isArray(s.history)); }
  function pack(s) { /* 上传用的那种写法：没有进行中的一局，也不超长 */
    s = copy(s); s.pending = null; delete s.chk;
    while (s.history.length && JSON.stringify(s).length > 28000) { var e = s.history.shift(); s.rank.base.rp += e.d || 0; if (s.curve && s.curve.length > 60) s.curve.splice(0, s.curve.length - 60); }
    return s;
  }
  function putSave(id, s) {
    s = copy(s); s.id = id; delete s.chk; s.chk = sum(JSON.stringify(s) + 'fo-acct-v1:7f3a91c2');
    if (!write(ACCT + '.' + id, s)) return;
    var x = read(ACCT); if (!x || !Array.isArray(x.list)) x = { v: 1, current: id, list: [], legacy: {} };
    var row = { id: id, kind: s.kind || 'local', name: s.name || '', face: s.face || '', rp: s.rank.rp, games: s.rank.games, matches: s.stats.matches, updatedAt: s.updatedAt };
    var i = x.list.findIndex(function (r) { return r.id === id; });
    if (i >= 0) x.list[i] = Object.assign({}, x.list[i], row); else x.list.push(row);
    write(ACCT, x);
  }

  /* ---- 一个人的进度：从存档里取出来（at 是读哪一份：本机的，或者刚搬来的） ---- */
  function lift(at, uid) {
    var meta = parse(at(META)) || {}, mine = {}, id = uid ? idFor(uid) : (parse(at(ACCT)) || {}).current, s, z = {}, n = 0, k, own = at(ZOWNER) || '';
    SYNC.forEach(function (f) { if (meta[f] !== undefined) mine[f] = meta[f]; });
    s = id && parse(at(ACCT + '.' + id)); if (goodSave(s) && (uid || played(s))) mine.acct = pack(s);
    if (!own || own === uid) { for (k in ZKEYS) { var v = parse(at(ZKEYS[k])); if (v && Object.keys(v).length) { z[k] = v; n++; } } if (n) mine.zm = z; }
    var b = parse(at(BASE)); if (!(b && b.uid === uid && typeof b.stamp === 'string' && plain(b.data))) b = null;
    return { uid: uid, base: b, mine: mine };
  }
  function played(s) { return ((s.stats && s.stats.matches) | 0) + ((s.rank && s.rank.games) | 0); }
  function worth(p) { /* 里面有没有真的打出来的东西 */
    var m = p.mine, c = m.career || {}; return !!(m.zm || (m.acct && played(m.acct)) || (c.matches | 0) || (c.kills | 0) || Object.keys(m.tut || {}).length || (m.shells | 0));
  }
  /* 云上已经一样了（那就不用收） */
  function sent(p) {
    if (!p.base || p.base.sent) return false;
    var a = {}, b = {}, d = p.base.data;
    Object.keys(p.mine).forEach(function (k) { if (!PURSE[k]) { a[k] = p.mine[k]; b[k] = d[k]; } });
    [a, b].forEach(function (o) { if (o.acct) { o.acct = copy(o.acct); delete o.acct.updatedAt; delete o.acct.chk; } });
    return same(a, b);
  }
  /* 把本机那份进度清掉（设备上的设置留着）；guest：把登录之前的那份放回来，和游戏自己退出时一样 */
  function wipe(guest) {
    var m = read(META), g = guest ? read(GUEST) : null;
    if (m) { SYNC.forEach(function (f) { delete m[f]; if (g && g[f] !== undefined) m[f] = g[f]; }); write(META, m); }
    if (guest) set(GUEST, null);
    for (var k in ZKEYS) set(ZKEYS[k], null);
    set(ZOWNER, null); set(BASE, null); set(WALLET, null); set(OWNER, null);
  }
  /* 收好的那份放回本机，接着由游戏自己和云上的合并（它按 base 算差，不会算两遍） */
  function lay(p, uid) {
    var m = read(META) || {}, k, z = p.mine.zm || {};
    SYNC.forEach(function (f) { if (p.mine[f] !== undefined) m[f] = p.mine[f]; }); write(META, m);
    for (k in ZKEYS) set(ZKEYS[k], z[k] ? JSON.stringify(z[k]) : null);
    set(ZOWNER, uid);
    if (goodSave(p.mine.acct)) putSave(idFor(uid), p.mine.acct);
    write(BASE, p.base ? Object.assign({}, p.base, { uid: uid }) : null);
  }

  /* base 说云上有、本机却没有的那几样（段位存档、僵尸纪录）：补回来。
     不补的话，游戏会以为是这台电脑上清掉的，拿空的把云上的盖了 */
  function mend(uid) {
    var b = read(BASE), d = b && b.uid === uid && plain(b.data) ? b.data : null, id = idFor(uid), k, any = false; if (!d) return;
    if (!read(META)) { set(BASE, null); return; }
    if (goodSave(d.acct) && !goodSave(read(ACCT + '.' + id))) putSave(id, d.acct);
    for (k in ZKEYS) if (get(ZKEYS[k])) any = true;
    if (plain(d.zm) && !any) { for (k in ZKEYS) if (plain(d.zm[k])) write(ZKEYS[k], d.zm[k]); set(ZOWNER, uid); }
  }

  /* ---- 按人收好的那些 ---- */
  function queue() { try { var q = JSON.parse(get(QUEUE) || '[]'); return Array.isArray(q) ? q.filter(function (p) { return plain(p) && plain(p.mine); }) : []; } catch (e) { return []; } }
  function saveQueue(q) { set(QUEUE, q.length ? JSON.stringify(q.slice(-6)) : null); }
  function put(p) { if (!p || !worth(p) || sent(p)) return; var q = queue(); q.push(p); saveQueue(q); }
  function take(uid) { var q = queue(); for (var i = 0; i < q.length; i++) if (q[i].uid === uid) { var p = q.splice(i, 1)[0]; saveQueue(q); return p; } return null; }
  /* 游戏自己也有一格“没来得及上传的”（只有一格，只在它的登录页里用）：先收过来统一管 */
  function absorb() {
    var l = read(LEFT); if (!l || !l.uid || !plain(l.mine)) return;
    put({ uid: l.uid, base: plain(l.base) ? { uid: l.uid, stamp: '1970-01-01T00:00:00Z', data: l.base } : null, mine: l.mine }); set(LEFT, null);
  }

  /* ---- 两种登录凭证互换 ---- */
  function claims(t) { try { var s = String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(root.atob(s)))) || {}; } catch (e) { return {}; } }
  function hub() {
    var s = read(HUB); if (!s || !s.access_token || !s.refresh_token) return null;
    var c = claims(s.access_token), u = plain(s.user) ? s.user : {}, id = u.id || c.sub; if (!id) return null;
    var md = u.user_metadata || c.user_metadata || {};
    return { access: s.access_token, refresh: s.refresh_token, exp: (s.expires_at || c.exp || 0) * 1000, uid: id, name: md.username || '', dom: /@users\.noreply\.github\.com$/.test(u.email || c.email || '') ? 1 : 0 };
  }
  function toHub(f) {
    var c = claims(f.access), old = read(HUB), u = { id: f.uid, aud: c.aud || 'authenticated', role: c.role || 'authenticated', email: c.email || '', app_metadata: c.app_metadata || {}, user_metadata: Object.assign({ username: f.name || '' }, c.user_metadata || {}) };
    if (old && plain(old.user) && old.user.id === f.uid) u = Object.assign({}, old.user, { user_metadata: Object.assign({}, old.user.user_metadata || {}, u.user_metadata) });
    return { access_token: f.access, refresh_token: f.refresh, token_type: 'bearer', expires_in: Math.max(0, Math.round((f.exp - Date.now()) / 1000)), expires_at: Math.floor(f.exp / 1000), user: u };
  }

  /* ---- 启动之前：让本机的进度和登录的人对上 ---- */
  function settle() { sort(); var f = read(AUTH); if (f && f.uid) mend(f.uid); }
  function sort() {
    absorb();
    var h = hub(), f = read(AUTH), who = (f && f.uid) || get(OWNER) || '', p;
    if (h && who === h.uid) {
      write(AUTH, h); set(OWNER, h.uid);
      /* 还有这个人早先收好的一份，而现在这份云上都有了：换上来，让游戏并进去 */
      var q = queue(), at = q.findIndex(function (x) { return x.uid === h.uid; });
      if (at >= 0) { var now = lift(get, h.uid); q[at].n = (q[at].n | 0) + 1; if (sent(now) || q[at].n > 5) { p = q.splice(at, 1)[0]; saveQueue(q); put(now); wipe(false); lay(p, h.uid); set(OWNER, h.uid); } else saveQueue(q); }
      return;
    }
    if (who) { put(lift(get, who)); wipe(!h); set(AUTH, null); }
    if (h) {
      p = take(h.uid) || (who ? null : take(''));
      if (p) { if (!who) put(lift(get, '')); wipe(false); lay(p, h.uid); }
      else if (!who) guestPurse();
      write(AUTH, h); set(OWNER, h.uid);
      return;
    }
    /* 没登录：游戏会出登录页。它登录时只看自己那一格，把最近的一份放进去 */
    var all = queue(), i = all.length; while (i-- && !all[i].uid);
    if (i >= 0) { p = all.splice(i, 1)[0]; if (write(LEFT, { uid: p.uid, base: p.base ? p.base.data : null, mine: p.mine })) saveQueue(all); }
  }
  /* 从没登录过、但有弹壳的人：游戏在登录页里会把这些带给新账号，这里登录是现成的，替它带上（服务器只认新账号） */
  var purse = null;
  function guestPurse() { var m = read(META); if (m && m.shells > 0) purse = { shells: m.shells, paints: m.paints || [], knives: m.knives || [] }; }

  /* ---- 玩的时候：两边的登录一起变 ---- */
  function wire() {
    var me = (read(AUTH) || {}).uid || '', P = root.Storage && root.Storage.prototype; if (!P) return;
    var si = P.setItem, ri = P.removeItem;
    P.setItem = function (k, v) {
      si.apply(this, arguments);
      if (this !== L || k !== AUTH) return;
      try {
        var f = JSON.parse(v), h = hub(); if (!f || !f.uid || !f.access) return;
        var fresh = f.uid !== me; me = f.uid; si.call(L, OWNER, f.uid);
        /* 同一个人续期时，别的标签页要是已经退出或者换了人，就不把旧的写回去 */
        if (fresh ? !h || h.access !== f.access : h && h.uid === f.uid && h.access !== f.access) si.call(L, HUB, JSON.stringify(toHub(f)));
      } catch (e) { /* 首页那边下次再登 */ }
    };
    P.removeItem = function (k) {
      ri.apply(this, arguments);
      if (this !== L || k !== AUTH) return;
      try { var h = hub(); if (h && h.uid === me) ri.call(L, HUB); ri.call(L, OWNER); me = ''; } catch (e) { /* 同上 */ }
    };
    var real = root.fetch;
    root.fetch = function (url, opt) {
      var u = typeof url === 'string' ? url : '';
      if (opt && opt.method === 'POST' && /\/auth\/v1\/token\?grant_type=refresh_token$/.test(u)) return renew(real, u, opt);
      if (purse && opt && /\/rest\/v1\/rpc\/fo_wallet$/.test(u) && opt.body === '{"p_carry":null}') { opt = Object.assign({}, opt, { body: JSON.stringify({ p_carry: purse }) }); purse = null; }
      return real.call(root, url, opt);
    };
    /* 续期用的凭证用一次就换新的。首页可能已经换过了：用它的，不拿旧的去换（会被服务器当成失效，把人踢下线） */
    function renew(go, u, opt) {
      var had = ''; try { had = JSON.parse(opt.body).refresh_token; } catch (e) { return go.call(root, u, opt); }
      function other() { var h = hub(); return h && h.uid === me && h.refresh !== had ? h : null; }
      function reply(h) { return new root.Response(JSON.stringify({ access_token: h.access, refresh_token: h.refresh, expires_in: Math.round((h.exp - Date.now()) / 1000), user: { id: h.uid } }), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
      function run() {
        var h = other();
        if (h && h.exp - Date.now() > 60000) return Promise.resolve(reply(h));
        if (h) { had = h.refresh; opt = Object.assign({}, opt, { body: JSON.stringify({ refresh_token: had }) }); }
        return go.call(root, u, opt).then(function (r) { var n = r.ok ? null : other(); return n && n.exp - Date.now() > 60000 ? reply(n) : r; });
      }
      var lk = root.navigator && root.navigator.locks; /* 和首页的登录库同一把锁，不会两边同时换 */
      return lk && lk.request ? lk.request('lock:' + HUB, run) : run();
    }
    /* 别的标签页换了一个人登录：这一页重新开始，不拿前一个人的进度往下写。正打着就等打完（鼠标松开） */
    root.addEventListener('storage', function (e) {
      if (e.key !== HUB || !me) return;
      var h = hub(); if (!h || h.uid === me) return;
      var again = function () { h = hub(); if (h && h.uid !== me) root.location.reload(); };
      if (root.document.pointerLockElement) root.document.addEventListener('pointerlockchange', function off() { if (!root.document.pointerLockElement) { root.document.removeEventListener('pointerlockchange', off); again(); } }); else again();
    });
  }

  /* ---- 从老网址搬 ---- */
  var TRIP = 'faceoff.hub.trip';
  function trip() { try { return JSON.parse(root.sessionStorage.getItem(TRIP) || 'null'); } catch (e) { return null; } }
  function setTrip(v) { try { if (v) root.sessionStorage.setItem(TRIP, JSON.stringify(v)); else root.sessionStorage.removeItem(TRIP); return true; } catch (e) { return false; } }
  function unpack(tag, text) {
    if (tag === '0') return Promise.resolve({ keys: {} });
    if (tag !== 'z' && tag !== 'p') return Promise.reject(new Error('carry'));
    var bin = root.atob(text.replace(/-/g, '+').replace(/_/g, '/')), by = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) by[i] = bin.charCodeAt(i);
    var s = tag === 'p' ? new root.Response(by) : new root.Response(new root.Blob([by]).stream().pipeThrough(new root.DecompressionStream('deflate-raw')));
    return s.text().then(JSON.parse);
  }
  function movein(o) {
    var keys = {}, k, uid = typeof o.uid === 'string' ? o.uid.slice(0, 64) : '';
    for (k in o.keys || {}) if (/^(?:faceoff\.|fo\.|fo_)/.test(k) && k !== AUTH && k.indexOf('faceoff.hub.') !== 0 && typeof o.keys[k] === 'string') keys[k] = o.keys[k];
    var at = function (x) { return Object.prototype.hasOwnProperty.call(keys, x) ? keys[x] : null; };
    if (!Object.keys(keys).length) return true;
    if (!get(META) && !get(ACCT) && !get(AUTH) && !get(OWNER)) { /* 这边还是空的：原样放好，就像同一个浏览器 */
      for (k in keys) if (!set(k, keys[k])) return false;
      if (uid) set(OWNER, uid);
      return true;
    }
    /* 这边已经玩过了：设置补上没有的，进度按人收好，等游戏并 */
    var left = parse(at(LEFT)), p = lift(at, uid);
    if (!uid && get(ADOPTED)) delete p.mine.acct;
    put(p);
    if (left && left.uid && plain(left.mine)) put({ uid: left.uid, base: plain(left.base) ? { uid: left.uid, stamp: '1970-01-01T00:00:00Z', data: left.base } : null, mine: left.mine });
    var mine = {}; [META, GUEST, ACCT, ADOPTED, BASE, LEFT, ZOWNER, WALLET, ZKEYS.rec, ZKEYS.day, ZKEYS.run].forEach(function (x) { mine[x] = 1; });
    for (k in keys) if (!mine[k] && k.indexOf(ACCT + '.') !== 0 && get(k) == null) set(k, keys[k]);
    /* 同一个浏览器里别的人的段位存档 */
    var list = (parse(at(ACCT)) || {}).list; (Array.isArray(list) ? list : []).forEach(function (r) {
      var s = r && /^l:c[0-9a-f]{16}$/.test(r.id) && parse(at(ACCT + '.' + r.id)); if (goodSave(s) && !get(ACCT + '.' + r.id)) putSave(r.id, s);
    });
    return true;
  }
  /* 回来了：把数据收下，网址恢复成来的时候的样子 */
  function arrived() {
    var m = /^#fo=([A-Za-z0-9]+)\.([a-z0-9])([\w-]*)$/.exec(root.location.hash); if (!m) return null;
    var t = trip(); setTrip(null);
    try { root.history.replaceState(null, '', root.location.pathname + (t && t.n === m[1] ? t.q || '' : root.location.search)); } catch (e) { /* 留着也不碍事 */ }
    if (!t || t.n !== m[1]) return null; /* 不是自己要的，不收 */
    return unpack(m[2], m[3]).then(function (o) { if (movein(o || {})) set(MOVED, String(Date.now())); }, function () { giveUp(); });
  }
  function giveUp() { try { root.sessionStorage.setItem(TRIP + '.no', '1'); } catch (e) { /* 没有就算了 */ } }
  /* 要不要去一趟：没搬过，这次打开没试过，老网址通 */
  function depart() {
    var tried = '1'; try { tried = root.sessionStorage.getItem(TRIP + '.no') || ''; } catch (e) { /* 存不了就不去，免得来回转 */ }
    if (get(MOVED) || tried || !root.fetch || !/(^|\.)bbarcade\.fun$/i.test(root.location.hostname)) return null;
    var stop = root.AbortController ? new root.AbortController() : null, timer;
    giveUp(); /* 先记下：不管成不成，这次打开只试一回 */
    var slow = new Promise(function (r) { timer = setTimeout(function () { if (stop) stop.abort(); r(null); }, 3000); });
    return Promise.race([root.fetch(OLD, { method: 'HEAD', cache: 'no-store', credentials: 'omit', signal: stop ? stop.signal : undefined }), slow]).then(function (r) {
      clearTimeout(timer); if (!r || !r.ok) return null;
      var a = new Uint8Array(16), n = ''; root.crypto.getRandomValues(a); a.forEach(function (x) { n += (x + 256).toString(16).slice(1); });
      if (!setTrip({ n: n, q: root.location.search + root.location.hash })) return null;
      root.location.replace(OLD + '?n=' + n);
      return new Promise(function (r) { setTimeout(r, 8000); }); /* 正在过去；万一没走成，八秒后照常开始 */
    }, function () { clearTimeout(timer); return null; });
  }

  function syncFaceOffEco(reportPlay) {
    try {
      var eco = root.BB && root.BB.eco;
      if (!eco) return;
      if (reportPlay && typeof eco.report === 'function') eco.report('faceoff', 'play', 1);
      if (typeof eco.harvestLocalStats === 'function') eco.harvestLocalStats();
    } catch (e) {}
  }

  var ready = !L ? Promise.resolve() : Promise.resolve(arrived() || depart()).catch(function () {}).then(function () {
    try { settle(); } catch (e) { if (root.console) root.console.warn('[bbarcade] FaceOff', e); }
    try { wire(); } catch (e) { if (root.console) root.console.warn('[bbarcade] FaceOff', e); }
  });
  if (root.addEventListener) {
    root.addEventListener('pagehide', function () { syncFaceOffEco(false); });
  }
  if (root.document && root.document.addEventListener) {
    root.document.addEventListener('visibilitychange', function () {
      if (root.document.hidden) syncFaceOffEco(false);
    });
  }
  root.FOHUB = {
    ready: ready,
    /* 游戏的启动文件由这里来加载：等上面的事都做完，也等页面和素材包都到齐 */
    start: function (src) {
      var dom = new Promise(function (r) { if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', r); else r(); });
      return Promise.all([ready, dom]).then(function () {
        syncFaceOffEco(true);
        var s = root.document.createElement('script'); s.src = src; root.document.body.appendChild(s);
      });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
