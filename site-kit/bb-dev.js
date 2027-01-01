/* BBArcade Developer Runtime SDK (Keyless Sandbox Testing + Retained BB_DEV_KEY Privileged Mode).
 * - 3-second long press on the brain icon activates keyless isolated Developer Mode silently (no popup).
 * - A subtle DEV tag appears next to the player's name on the homepage and inside all four games.
 * - Retains BB_DEV_KEY / BB_DEV_KEY_HASH verification (verifyKey / isPrivileged) for future privileged features.
 * - Keyless mode only enables isolated testing features (never affects live economy or multiplayer rankings).
 *
 * How the isolation works (everything below "Isolation"):
 * - A page is either a normal page or a test page for its whole life. Switching inside a game reloads the page, so real
 *   progress is saved first and test progress is never in memory next to it. The hub switches in place.
 * - On a test page window.localStorage is a temporary copy: reads start from the real save, writes stay in this tab.
 * - On a test page every request that could change something on a server fails as if offline, unless it is listed in
 *   allowed(). New online features are therefore blocked in test mode by default. Add read-only RPCs to READ_RPC.
 * - Load this file before any script that opens a save. Files that captured localStorage or fetch earlier are not covered.
 */
(function () {
  'use strict';

  var MAX_DIAG = 100;
  var MAX_AUDIT = 100;
  var MOBILE_KEY = 'bb_dev_mobile_v1';
  var SESSION_KEY = 'bb_dev_session_v1';
  var COPY_PREFIX = 'bb_dev_sb_v1:';
  var COPY_OWNER = 'bb_dev_sb_owner_v1';
  var GAMES = ['zhapiville', 'bladeshadow', 'faceoff', 'changming'];

  function isMobileDevice() {
    try {
      if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '')) return true;
      if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return true;
    } catch (e) { /* non-browser test env */ }
    return false;
  }

  /* The real storages, captured before the test copy can take their place. */
  var realLocal = null, realSession = null;
  try { if (typeof localStorage !== 'undefined' && localStorage) realLocal = localStorage; } catch (e) {}
  try { if (typeof sessionStorage !== 'undefined' && sessionStorage) realSession = sessionStorage; } catch (e) {}
  function getMobileStorage() { return realLocal; }
  function getSessionStorage() { return realSession; }

  var state = {
    checked: true,
    authorized: false,
    privileged: false,
    role: null,
    enabled: false,
    auto_mode_enabled: true,
    auto_games: { zhapiville: true, bladeshadow: true, faceoff: true, changming: true },
    speed_multiplier: 1,
    sandbox_isolated: true,
    updated_at: null
  };

  var autoActive = {};
  var diagLog = [];
  var auditLog = [];
  var listeners = [];
  var gateEl = null;

  function emit() {
    syncDevTags();
    var snap = getState();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](snap); } catch (e) { /* isolate listener errors */ }
    }
    try {
      window.dispatchEvent(new CustomEvent('bb:dev-change', { detail: snap }));
    } catch (e) { /* ignore */ }
  }

  function recordDiag(source, level, message, data) {
    var entry = {
      t: new Date().toISOString(),
      source: String(source || 'app').slice(0, 32),
      level: String(level || 'info').slice(0, 12),
      message: String(message || '').slice(0, 400),
      data: data == null ? null : data
    };
    diagLog.push(entry);
    if (diagLog.length > MAX_DIAG) diagLog = diagLog.slice(-MAX_DIAG);
    return entry;
  }

  function logEvent(action, game, detail) {
    if (!isAuthorized()) return;
    auditLog.push({
      id: auditLog.length + 1,
      actor_name: state.privileged ? 'privileged-dev' : 'sandbox-dev',
      action: String(action || 'event').slice(0, 64),
      game: String(game || 'hub').slice(0, 32),
      detail: detail || {},
      created_at: new Date().toISOString()
    });
    if (auditLog.length > MAX_AUDIT) auditLog = auditLog.slice(-MAX_AUDIT);
  }

  try {
    window.addEventListener('error', function (ev) {
      recordDiag(location.pathname || 'window', 'error', ev.message || 'Script error', {
        file: ev.filename || '',
        line: ev.lineno || 0,
        col: ev.colno || 0
      });
    });
    window.addEventListener('unhandledrejection', function (ev) {
      var reason = ev.reason;
      recordDiag(location.pathname || 'promise', 'error',
        (reason && (reason.message || String(reason))) || 'Unhandled rejection', null);
    });
  } catch (e) { /* non-browser test env */ }

  function sha256Fallback(ascii) {
    function rightRotate(v, amt) { return (v >>> amt) | (v << (32 - amt)); }
    var maxWord = Math.pow(2, 32), i, j, result = '';
    var words = [], asciiBitLength = ascii.length * 8;
    var hash = [], k = [], primeCounter = 0, isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while ((ascii.length % 64) - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), oldHash = hash.slice(0);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ (~e & hash[6])) + k[i]
          + (w[i] = i < 16 ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  async function sha256Hex(text) {
    var s = String(text || '');
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      var bytes = new Uint8Array(buf), hex = '';
      for (var i = 0; i < bytes.length; i++) hex += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
      return hex;
    }
    return sha256Fallback(unescape(encodeURIComponent(s)));
  }

  function constTimeEq(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  function getConfiguredHash() {
    var h = (typeof window !== 'undefined' ? window.__BB_DEV_KEY_HASH__ : '') || '';
    h = String(h).trim().toLowerCase();
    return /^[0-9a-f]{64}$/.test(h) ? h : '';
  }

  function saveState() {
    if (!state.authorized) return;
    if (!sessionId) sessionId = newSessionId();
    var payload = {
      sid: sessionId,
      mode: state.privileged ? 'privileged' : 'sandbox',
      hash: state.privileged ? getConfiguredHash() : '',
      auto_mode_enabled: state.auto_mode_enabled,
      auto_games: Object.assign({}, state.auto_games),
      speed_multiplier: state.speed_multiplier,
      ts: Date.now()
    };
    var json = JSON.stringify(payload);
    var store = isMobileDevice() ? getMobileStorage() : getSessionStorage();
    var key = isMobileDevice() ? MOBILE_KEY : SESSION_KEY;
    if (!store) return;
    try { store.setItem(key, json); } catch (e) { /* ignore storage errors */ }
  }

  function clearStoredState() {
    var ls = getMobileStorage();
    var ss = getSessionStorage();
    try { if (ls) ls.removeItem(MOBILE_KEY); } catch (e) {}
    try { if (ss) ss.removeItem(SESSION_KEY); } catch (e) {}
  }

  function applySaved(saved) {
    var expected = getConfiguredHash();
    var isPriv = saved.mode === 'privileged';
    if (isPriv) {
      if (!expected || typeof saved.hash !== 'string' || !constTimeEq(saved.hash.toLowerCase(), expected)) {
        clearStoredState();
        return false;
      }
    }
    state.authorized = true;
    state.privileged = isPriv;
    state.role = isPriv ? 'local-owner' : 'sandbox';
    state.enabled = true;
    state.auto_mode_enabled = saved.auto_mode_enabled !== false;
    if (saved.auto_games && typeof saved.auto_games === 'object') {
      state.auto_games = {
        zhapiville: saved.auto_games.zhapiville !== false,
        bladeshadow: saved.auto_games.bladeshadow !== false,
        faceoff: saved.auto_games.faceoff !== false,
        changming: saved.auto_games.changming !== false
      };
    }
    var mult = parseInt(saved.speed_multiplier, 10);
    state.speed_multiplier = isFinite(mult) ? Math.max(1, Math.min(500, mult)) : 1;
    state.sandbox_isolated = true;
    state.updated_at = new Date().toISOString();
    sessionId = typeof saved.sid === 'string' ? saved.sid : '';
    return true;
  }

  function readFlag() {
    var store = isMobileDevice() ? getMobileStorage() : getSessionStorage();
    try {
      var saved = JSON.parse((store && store.getItem(isMobileDevice() ? MOBILE_KEY : SESSION_KEY)) || 'null');
      return saved && typeof saved === 'object' ? saved : null;
    } catch (e) { clearStoredState(); return null; }
  }

  function restoreState() {
    var saved = readFlag();
    if (!saved) { dropCopy(); return; }
    if (!applySaved(saved)) { dropCopy(); return; }
    if (!sessionId) saveState();
    if (hasPage && !isolatePage()) { switchOff(); dropCopy(); clearStoredState(); }
  }

  function switchOn(privileged) {
    state.authorized = true;
    state.privileged = privileged;
    state.role = privileged ? 'local-owner' : 'sandbox';
    state.enabled = true;
    state.auto_mode_enabled = true;
    state.auto_games = { zhapiville: true, bladeshadow: true, faceoff: true, changming: true };
    state.sandbox_isolated = true;
    state.updated_at = new Date().toISOString();
  }

  function switchOff() {
    state.authorized = false;
    state.privileged = false;
    state.role = null;
    state.enabled = false;
    state.speed_multiplier = 1;
    state.updated_at = new Date().toISOString();
    autoActive = {};
  }

  /* ---------- Isolation ---------- */
  var hasPage = typeof window !== 'undefined' && typeof document !== 'undefined'
    && typeof location !== 'undefined' && typeof location.reload === 'function';
  var sessionId = '';      /* one per activation: a copy left by an earlier session is never picked up */
  var isolated = false;    /* this page is a test page, and stays one until it reloads */
  var leaving = false;     /* a reload is on its way */
  var copy = null;
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  function newSessionId() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }

  /* Who is signed in, and the switch itself: always the real thing. */
  function isShared(k) {
    return k === MOBILE_KEY || k === SESSION_KEY || k === 'faceoff.auth.v1' || k === 'renying-local-current'
      || /^bb\.auth/.test(k) || /^renying-cloud-(token|refresh|exp)$/.test(k);
  }

  function keysOf(store) {
    var out = [];
    try { for (var i = 0; i < store.length; i++) { var k = store.key(i); if (typeof k === 'string') out.push(k); } } catch (e) {}
    return out;
  }

  function dropCopy() {
    keysOf(realSession).forEach(function (k) {
      if (k === COPY_OWNER || k.indexOf(COPY_PREFIX) === 0) { try { realSession.removeItem(k); } catch (e) {} }
    });
  }

  /* The temporary save. Values are kept as '=' + value, a removed key as '-'. What does not fit stays in memory. */
  function makeCopy() {
    var mem = {}, sealed = false;
    try {
      if (realSession.getItem(COPY_OWNER) !== sessionId) { dropCopy(); realSession.setItem(COPY_OWNER, sessionId); }
    } catch (e) { /* memory only */ }
    function read(k) {
      if (has(mem, k)) return mem[k];
      if (sealed) return null;
      try { return realSession.getItem(COPY_PREFIX + k); } catch (e) { return null; }
    }
    function write(k, v) {
      if (!sealed) {
        try { realSession.setItem(COPY_PREFIX + k, v); delete mem[k]; return; }
        catch (e) { try { realSession.removeItem(COPY_PREFIX + k); } catch (e2) {} }
      }
      mem[k] = v;
    }
    function keys() {
      var seen = {};
      keysOf(realLocal).forEach(function (k) { seen[k] = 1; });
      if (!sealed) keysOf(realSession).forEach(function (k) { if (k.indexOf(COPY_PREFIX) === 0) seen[k.slice(COPY_PREFIX.length)] = 1; });
      Object.keys(mem).forEach(function (k) { seen[k] = 1; });
      return Object.keys(seen).filter(function (k) { return api.getItem(k) !== null; });
    }
    var api = {
      getItem: function (k) {
        k = String(k);
        var v = isShared(k) ? null : read(k);
        if (v) return v.charAt(0) === '=' ? v.slice(1) : null;
        try { return realLocal.getItem(k); } catch (e) { return null; }
      },
      setItem: function (k, v) {
        k = String(k); v = String(v);
        if (isShared(k)) realLocal.setItem(k, v); else write(k, '=' + v);
      },
      removeItem: function (k) {
        k = String(k);
        if (isShared(k)) realLocal.removeItem(k); else write(k, '-');
      },
      clear: function () { keys().forEach(function (k) { if (!isShared(k)) api.removeItem(k); }); },
      key: function (i) { var k = keys()[i]; return k === undefined ? null : k; }
    };
    var face = new Proxy({}, {
      get: function (t, p) {
        if (typeof p !== 'string') return t[p];
        if (has(api, p)) return api[p];
        if (p === 'length') return keys().length;
        var v = api.getItem(p);
        return v === null ? t[p] : v;
      },
      set: function (t, p, v) { if (typeof p === 'string') api.setItem(p, v); return true; },
      deleteProperty: function (t, p) { if (typeof p === 'string') api.removeItem(p); return true; },
      has: function (t, p) { return p in t || (typeof p === 'string' && (has(api, p) || p === 'length' || api.getItem(p) !== null)); },
      ownKeys: function () { return keys(); },
      getOwnPropertyDescriptor: function (t, p) {
        var v = typeof p === 'string' ? api.getItem(p) : null;
        return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true };
      },
      defineProperty: function (t, p, d) { if (d && 'value' in d) api.setItem(String(p), d.value); return true; }
    });
    return { face: face, seal: function () { sealed = true; mem = {}; } };
  }

  /* Database functions that only look. Everything else that is not a plain read is refused, new features included. */
  var READ_RPC = ['cz_max_slot', 'cz_towns', 'cz_chat_list', 'cz_mayor_view', 'cz_mayor_ballot', 'cz_text_ok', 'cz_name_ok',
    'cz_post_list', 'cz_post_sent', 'cz_town_view', 'bb_profile_card', 'bb_leaderboard', 'bb_merge_list', 'fo_gifts',
    'fo_ticket_check', 'fo_ticket'];
  function allowed(url, method, body) {
    if (/^(GET|HEAD|OPTIONS)$/.test(method)) return true;
    var u; try { u = new URL(String(url), location.href); } catch (e) { return true; }
    if (!/^https?:$/.test(u.protocol) || u.host === location.host) return true;
    var path = u.pathname, rpc = /\/rest\/v1\/rpc\/([^/]+)$/.exec(path);
    if (rpc) {
      if (READ_RPC.indexOf(rpc[1]) >= 0) return true;
      if (rpc[1] !== 'fo_wallet') return false;
      /* the balance: a plain look carries nothing over */
      try { var b = JSON.parse(body); return Object.keys(b).every(function (k) { return b[k] === null; }); } catch (e) { return false; }
    }
    if (/\/auth\/v1\//.test(path)) return !(method === 'PUT' && /\/user$/.test(path));
    if (/\/realtime\/v1\//.test(path)) return true;
    return /^\/api\/(login|refresh|logout)$/.test(path);
  }

  function zh() {
    var l = '';
    try { l = document.documentElement.lang || navigator.language || ''; } catch (e) {}
    return !l || /^zh/i.test(l);
  }

  function guard(win) {
    var face = copy.face, realFetch = win.fetch;
    Object.defineProperty(win, 'localStorage', { configurable: true, enumerable: true, get: function () { return face; } });
    if (win.localStorage !== face) throw new Error('storage_not_isolated');
    if (typeof realFetch === 'function') {
      win.fetch = function (input, init) {
        var url = input && typeof input === 'object' && 'url' in input ? input.url : input;
        var method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
        if (allowed(url, method, init && init.body)) return realFetch.apply(win, arguments);
        recordDiag('bb-dev', 'info', 'Blocked in test mode: ' + method + ' ' + String(url).split('?')[0], null);
        if (/\/api\/register$/.test(String(url).split('?')[0]) && typeof win.Response === 'function') {
          /* the one place where "offline" would quietly make a local account instead */
          return Promise.resolve(new win.Response(JSON.stringify({ error: zh() ? '测试模式里不能注册账号，先退出测试模式' : 'Leave test mode before creating an account' }),
            { status: 403, headers: { 'Content-Type': 'application/json' } }));
        }
        return Promise.reject(new TypeError('Failed to fetch'));
      };
    }
    var nav = win.navigator, realBeacon = nav && nav.sendBeacon;
    if (typeof realBeacon === 'function') {
      nav.sendBeacon = function (url, data) { return allowed(url, 'POST', data) ? realBeacon.call(nav, url, data) : false; };
    }
    if (typeof win.WebSocket === 'function') {
      win.WebSocket = new Proxy(win.WebSocket, {
        construct: function (T, a) {
          if (/\/api\/world(\/|$|\?)/.test(String(a[0]))) throw new Error('Blocked in test mode');
          return Reflect.construct(T, a);
        }
      });
    }
  }

  function isolatePage() {
    if (isolated) return true;
    var before = Object.getOwnPropertyDescriptor(window, 'localStorage');
    try {
      copy = makeCopy();
      guard(window);
      isolated = true;
    } catch (e) {
      try { recordDiag('bb-dev', 'error', 'Test mode not started: ' + (e && e.message), null); } catch (e2) {}
      try { if (before) Object.defineProperty(window, 'localStorage', before); else delete window.localStorage; } catch (e3) {}
      return false;
    }
    onReady(showNotice);
    return true;
  }

  /** For a game inside a frame of a test page: same temporary save, same network rules. Call it first in the frame. */
  function isolate(win) {
    if (!isolated || !win || win === window) return isolated;
    guard(win);
    return true;
  }

  function isHub() { return !!document.getElementById('mark-brain'); }

  function reloadPage() {
    leaving = true;
    try {
      /* ?dev=1 opens the panel on every load: it has done its job */
      var u = new URL(location.href);
      if (u.searchParams.has('dev') || u.hash === '#dev') {
        u.searchParams.delete('dev');
        if (u.hash === '#dev') u.hash = '';
        history.replaceState(history.state, '', u.href);
      }
    } catch (e) { /* keep the address */ }
    location.reload();
  }

  /* After switchOn(): true when test mode runs right here, false when the page reloads into it (or it can't be isolated). */
  function enter() {
    if (!hasPage || isolated) { saveState(); return true; }
    sessionId = newSessionId();
    dropCopy();
    if (isHub()) {
      if (isolatePage()) { saveState(); return true; }
      switchOff();
      return false;
    }
    saveState();
    switchOff();
    reloadPage();
    return false;
  }

  function onReady(fn) {
    if (document.body) fn();
    else document.addEventListener('DOMContentLoaded', fn, { once: true });
  }

  var noticeEl = null;
  function showNotice() {
    if (noticeEl || !isolated || leaving || !document.body) return;
    try {
      injectAutoButtonStyle();
      var n = document.createElement('div');
      n.className = 'bb-dev-note';
      n.setAttribute('role', 'status');
      n.innerHTML = '<i class="bb-dev-note-dot" aria-hidden="true"></i><span class="bb-dev-note-txt"><b></b><span></span></span><button type="button"></button>';
      n.querySelector('b').textContent = zh() ? '测试模式' : 'Test mode';
      n.querySelector('.bb-dev-note-txt span').textContent = zh() ? '这里的进度不算数，退出后回到原来的存档' : 'Nothing here counts. Your real save is untouched';
      var out = n.querySelector('button');
      out.textContent = zh() ? '退出' : 'Exit';
      out.addEventListener('click', function (ev) { ev.stopPropagation(); revoke(); });
      noticeEl = n;
      document.body.appendChild(n);
      setTimeout(function () {
        n.classList.add('bye');
        setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 600);
      }, 7000);
    } catch (e) { /* the DEV tag still shows */ }
  }

  function getState() {
    return {
      checked: true,
      authorized: state.authorized,
      privileged: state.privileged,
      role: state.role,
      enabled: state.enabled,
      auto_mode_enabled: state.auto_mode_enabled,
      auto_games: Object.assign({}, state.auto_games),
      speed_multiplier: state.speed_multiplier,
      xp_multiplier: state.speed_multiplier,
      bag_multiplier: bagMultiplier(),
      reach_multiplier: reachMultiplier(),
      move_multiplier: moveMultiplier(),
      unlock_all_active: isAuthorized(),
      sandbox_isolated: true,
      persistent_mobile: isMobileDevice(),
      has_key_configured: !!getConfiguredHash(),
      updated_at: state.updated_at
    };
  }

  /** Keyless activation for isolated sandbox testing. Inside a game the page reloads into test mode. */
  function activateSandbox() {
    if (leaving) return getState();
    switchOn(false);
    if (!enter()) return getState();
    logEvent('activate_sandbox', 'session', { mode: isMobileDevice() ? 'mobile_persistent' : 'desktop_session' });
    recordDiag('bb-dev', 'info', 'Keyless sandbox Developer Mode activated', null);
    emit();
    return getState();
  }

  /** Retained BB_DEV_KEY verification for future privileged features. */
  async function verifyKey(rawKey) {
    var key = String(rawKey || '').trim();
    if (!key) return { authorized: false, privileged: false, error: 'key_required' };
    var expected = getConfiguredHash();
    if (!expected) {
      return { authorized: state.authorized, privileged: false, error: 'local_dev_config_missing' };
    }
    var actual = await sha256Hex(key);
    if (!constTimeEq(actual, expected)) {
      recordDiag('bb-dev', 'warn', 'Privileged key verification failed', null);
      return { authorized: state.authorized, privileged: false, error: 'invalid_key' };
    }
    if (leaving) return getState();
    switchOn(true);
    if (!enter()) return Object.assign(getState(), leaving ? { authorized: true, privileged: true } : { error: 'not_isolated' });
    logEvent('verify_key', 'session', { mode: 'privileged' });
    emit();
    return getState();
  }

  function revoke() {
    switchOff();
    avatarTaps = 0;
    clearStoredState();
    if (isolated) leaveTest();
    emit();
    if (isolated) reloadPage();
    return getState();
  }

  /* Throw the temporary save away. The page stays cut off from the real one until it is gone. */
  function leaveTest() { copy.seal(); dropCopy(); }

  function isAuthorized() { return !!(state.authorized && state.enabled); }
  function isPrivileged() { return !!(state.authorized && state.enabled && state.privileged); }
  function isSandbox() { return isolated || isAuthorized(); }
  function isUnlockAllActive() { return isAuthorized(); }

  function isAutoEnabled(game) {
    if (!state.auto_mode_enabled) return false;
    if (!game) return true;
    return !!(state.auto_games && state.auto_games[game]);
  }

  function isAutoActive(game) {
    return isAutoEnabled(game) && !!autoActive[game];
  }

  function setAutoActive(game, on) {
    if (!game || GAMES.indexOf(game) === -1) return false;
    var next = isAutoEnabled(game) ? !!on : false;
    autoActive[game] = next;
    recordDiag(game, 'info', 'Auto Mode ' + (next ? 'enabled' : 'disabled'), {
      speed: speedMultiplier(),
      sandbox: isolated
    });
    if (isAuthorized()) {
      logEvent('auto_mode_toggle', game, { active: next, speed: speedMultiplier(), sandbox: isolated });
    }
    emit();
    return next;
  }

  function speedMultiplier() {
    if (!isAuthorized()) return 1;
    return Math.max(1, Math.min(500, state.speed_multiplier || 1));
  }

  function bagMultiplier() { return isAuthorized() && state.speed_multiplier > 1 ? 50 : 1; }

  function reachMultiplier() {
    var m = speedMultiplier();
    return m > 1 ? Math.min(12, Math.round((1 + Math.sqrt(m - 1) * 0.5) * 100) / 100) : 1;
  }

  function moveMultiplier() {
    var m = speedMultiplier();
    return m > 1 ? Math.min(12, Math.round((1 + Math.sqrt(m - 1) * 0.5) * 100) / 100) : 1;
  }

  async function updateSettings(patch) {
    if (!isAuthorized()) throw new Error('developer_required');
    var p = patch || {};
    if (typeof p.auto_mode_enabled === 'boolean') state.auto_mode_enabled = p.auto_mode_enabled;
    if (p.auto_games && typeof p.auto_games === 'object') {
      state.auto_games = {
        zhapiville: !!p.auto_games.zhapiville,
        bladeshadow: !!p.auto_games.bladeshadow,
        faceoff: !!p.auto_games.faceoff,
        changming: !!p.auto_games.changming
      };
    }
    var mult = typeof p.speed_multiplier === 'number' ? p.speed_multiplier
      : (typeof p.xp_multiplier === 'number' ? p.xp_multiplier : null);
    if (mult !== null && isFinite(mult)) {
      state.speed_multiplier = Math.max(1, Math.min(500, Math.round(mult)));
    }
    state.sandbox_isolated = true;
    state.updated_at = new Date().toISOString();
    saveState();
    logEvent('update_settings', 'session', {
      auto_mode_enabled: state.auto_mode_enabled,
      auto_games: state.auto_games,
      speed_multiplier: state.speed_multiplier
    });
    emit();
    return getState();
  }

  async function grant(payload) {
    if (!isAuthorized()) throw new Error('developer_required');
    var p = payload || {};
    var g = {
      target_label: 'local-sandbox',
      game: String(p.game || 'zhapiville'),
      kind: String(p.kind || 'xp'),
      amount: Math.max(1, Math.min(10000000, parseInt(p.amount, 10) || 1)),
      item: String(p.item || '').trim() || null,
      sandbox_isolated: true,
      granted_at: new Date().toISOString()
    };
    logEvent('test_grant', g.game, g);
    recordDiag(g.game, 'info', 'Sandbox grant: ' + g.kind + ' x' + g.amount, g);
    try {
      window.dispatchEvent(new CustomEvent('bb:dev-grant', { detail: g }));
    } catch (e) { /* ignore */ }
    return { ok: true, grant: g };
  }

  function injectAutoButtonStyle() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('bb-dev-auto-style')) return;
    var s = document.createElement('style');
    s.id = 'bb-dev-auto-style';
    s.textContent = [
      '.bb-dev-name-tag{display:inline-flex;align-items:center;margin-left:5px;padding:2px 5px;border-radius:4px;font:700 10px/1 system-ui,-apple-system,sans-serif;letter-spacing:.06em;color:#ffd27d;background:rgba(36,28,14,.86);border:1px solid rgba(245,180,65,.48);vertical-align:middle;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;}',
      '.bb-dev-auto-wrap{position:fixed;left:calc(12px + env(safe-area-inset-left,0px));bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:9990;display:inline-flex;align-items:center;gap:6px;}',
      '.bb-dev-auto-wrap[hidden]{display:none;}',
      '.bb-dev-auto-btn,.bb-dev-mini-btn{display:inline-flex;align-items:center;gap:6px;min-height:44px;min-width:44px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(18,22,28,.88);color:#e6edf3;font:600 12px/1 system-ui,-apple-system,sans-serif;letter-spacing:.04em;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;box-shadow:0 4px 14px rgba(0,0,0,.35);}',
      '.bb-dev-mini-btn{padding:0 11px;font-weight:700;letter-spacing:.06em;color:#ffd27d;border-color:rgba(245,180,65,.45);}',
      '.bb-dev-auto-btn .bb-dev-dot{width:7px;height:7px;border-radius:50%;background:#6e7681;flex:none;}',
      '.bb-dev-auto-btn.on{border-color:rgba(245,180,65,.75);color:#ffd27d;background:rgba(36,28,14,.92);}',
      '.bb-dev-auto-btn.on .bb-dev-dot{background:#f5b441;}',
      '.bb-dev-gate{position:fixed;inset:0;z-index:9998;background:rgba(8,10,14,.74);display:flex;align-items:center;justify-content:center;padding:16px;}',
      '.bb-dev-gate-card{width:min(360px,100%);background:#12161c;color:#e6edf3;border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:16px;font:13px/1.4 system-ui,-apple-system,sans-serif;}',
      '.bb-dev-gate-card input{width:100%;box-sizing:border-box;min-height:44px;padding:0 12px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#0d1117;color:#e6edf3;margin:10px 0;font-size:16px;}',
      '.bb-dev-gate-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;}',
      '.bb-dev-gate-btn{min-height:42px;padding:0 14px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#e6edf3;font:600 13px system-ui,-apple-system,sans-serif;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none;}',
      '.bb-dev-gate-btn.pri{border-color:rgba(245,180,65,.7);background:rgba(245,180,65,.18);color:#ffd27d;}',
      '.bb-dev-note{position:fixed;z-index:9991;left:50%;top:calc(14px + env(safe-area-inset-top,0px));max-width:calc(100vw - 24px);box-sizing:border-box;transform:translate(-50%,0);display:flex;align-items:center;gap:11px;padding:6px 6px 6px 16px;border-radius:999px;color:#f3e3c3;background:linear-gradient(180deg,rgba(46,36,19,.95),rgba(27,21,11,.95));border:1px solid rgba(245,180,65,.42);box-shadow:0 10px 30px rgba(0,0,0,.42),inset 0 1px 0 rgba(255,226,160,.14);font:500 13px/1.35 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;pointer-events:none;-webkit-user-select:none;user-select:none;animation:bb-dev-note-in .5s cubic-bezier(.2,.8,.25,1) both;transition:opacity .5s ease,transform .5s ease;}',
      '.bb-dev-note.bye{opacity:0;transform:translate(-50%,-10px);animation:none;}',
      '.bb-dev-note-dot{flex:none;width:7px;height:7px;border-radius:50%;background:#f5b441;box-shadow:0 0 0 4px rgba(245,180,65,.16);}',
      '.bb-dev-note-txt{min-width:0;}',
      '.bb-dev-note b{margin-right:9px;font-weight:700;letter-spacing:.04em;color:#ffd27d;}',
      '.bb-dev-note button{flex:none;min-height:44px;margin:0;padding:0 17px;border:0;border-radius:999px;background:rgba(245,180,65,.17);color:#ffd27d;font-size:13px;font-weight:600;line-height:1;font-family:inherit;cursor:pointer;pointer-events:auto;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background .15s ease;}',
      '.bb-dev-note button:hover{background:rgba(245,180,65,.3);}',
      '.bb-dev-note button:focus-visible{outline:2px solid #ffd27d;outline-offset:-4px;}',
      '@keyframes bb-dev-note-in{from{opacity:0;transform:translate(-50%,-14px);}}',
      '@media (max-width:520px){.bb-dev-note{width:max-content;border-radius:18px;}.bb-dev-note b{display:block;margin:0 0 1px;}}',
      '@media (prefers-reduced-motion:reduce){.bb-dev-note{animation:none;transition:opacity .2s linear;}.bb-dev-note.bye{transform:translate(-50%,0);}}'
    ].join('');
    document.head.appendChild(s);
  }

  var NAME_SELECTORS = '#bb-acct, .bb-who b, .bb-eco-name, #chipbox .chip b, #u-p .nm, .tn-acct-name, #hud-name, .fm-acct-name, #acct-name, #p1Name, .p1-name, #userName';
  function syncDevTags() {
    if (typeof document === 'undefined' || !document.body) return;
    injectAutoButtonStyle();
    var on = isAuthorized();
    var existing = document.querySelectorAll('.bb-dev-name-tag');
    if (!on) {
      for (var i = 0; i < existing.length; i++) {
        if (existing[i].parentNode) existing[i].parentNode.removeChild(existing[i]);
      }
      return;
    }
    var targets = document.querySelectorAll(NAME_SELECTORS);
    for (var j = 0; j < targets.length; j++) {
      var el = targets[j];
      var next = el.nextElementSibling;
      if (next && next.classList && next.classList.contains('bb-dev-name-tag')) continue;
      if (el.querySelector && el.querySelector('.bb-dev-name-tag')) continue;
      var tag = document.createElement('span');
      tag.className = 'bb-dev-name-tag';
      tag.textContent = 'DEV';
      tag.setAttribute('role', 'button');
      tag.setAttribute('aria-label', 'Developer Mode Active');
      tag.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (window.BB && window.BB.devUI && typeof window.BB.devUI.open === 'function') window.BB.devUI.open();
        else openUnlock();
      });
      if (el.id === 'bb-acct' || el.tagName === 'BUTTON') {
        if (el.parentNode) el.parentNode.insertBefore(tag, el.nextSibling);
      } else {
        el.appendChild(tag);
      }
    }
  }

  function closeGate() {
    if (gateEl && gateEl.parentNode) gateEl.parentNode.removeChild(gateEl);
    gateEl = null;
  }

  function openUnlock() {
    if (typeof document === 'undefined' || leaving) return;
    if (window.BB && window.BB.devUI && typeof window.BB.devUI.open === 'function' && isAuthorized()) {
      window.BB.devUI.open();
      return;
    }
    injectAutoButtonStyle();
    closeGate();
    gateEl = document.createElement('div');
    gateEl.className = 'bb-dev-gate';
    var card = document.createElement('div');
    card.className = 'bb-dev-gate-card';
    card.setAttribute('data-bb-dismissible', '1');
    if (!isAuthorized()) {
      card.innerHTML = '<strong>Developer Mode</strong>'
        + '<div style="font-size:11px;color:#8b949e;margin:4px 0 12px;">Activate isolated sandbox testing, or enter BB_DEV_KEY for privileged access.</div>'
        + '<div class="bb-dev-gate-row" style="justify-content:flex-start;margin-bottom:10px;">'
        + '<button type="button" class="bb-dev-gate-btn pri" data-act="sandbox">Enable Sandbox</button>'
        + '</div>'
        + '<input type="password" autocomplete="off" placeholder="Optional: BB_DEV_KEY">'
        + '<div class="bb-dev-gate-msg" style="font-size:12px;color:#8b949e;min-height:16px;margin-bottom:8px;"></div>'
        + '<div class="bb-dev-gate-row">'
        + '<button type="button" class="bb-dev-gate-btn" data-act="cancel">Cancel</button>'
        + '<button type="button" class="bb-dev-gate-btn" data-act="ok">Unlock Key</button>'
        + '</div>';
      var inp = card.querySelector('input');
      var msg = card.querySelector('.bb-dev-gate-msg');
      card.querySelector('[data-act="sandbox"]').addEventListener('click', function () {
        activateSandbox();
        closeGate();
      });
      var submit = async function () {
        var r = await verifyKey(inp.value);
        inp.value = '';
        if (r && r.privileged) {
          closeGate();
          if (window.BB && window.BB.devUI && typeof window.BB.devUI.open === 'function') window.BB.devUI.open();
          else openUnlock();
        } else {
          msg.style.color = '#ff7b72';
          msg.textContent = r && r.error === 'local_dev_config_missing'
            ? 'BB_DEV_KEY is not configured for this build.'
            : 'Invalid developer key.';
        }
      };
      card.querySelector('[data-act="cancel"]').addEventListener('click', closeGate);
      card.querySelector('[data-act="ok"]').addEventListener('click', submit);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); if (e.key === 'Escape') closeGate(); });
    } else {
      card.innerHTML = '<strong>Session Speed & Auto Mode</strong>'
        + '<div style="font-size:11px;color:#8b949e;margin:4px 0 10px;">Mode: ' + (state.privileged ? 'Privileged' : 'Sandbox') + ' · Speed: ' + speedMultiplier() + 'x · Bag: ' + bagMultiplier() + 'x</div>'
        + '<div class="bb-dev-gate-row" style="justify-content:flex-start;margin-bottom:10px;">'
        + [1, 10, 50, 100, 500].map(function (v) {
          return '<button type="button" class="bb-dev-gate-btn' + (speedMultiplier() === v ? ' pri' : '') + '" data-spd="' + v + '">' + v + 'x</button>';
        }).join('')
        + '</div>'
        + '<div class="bb-dev-gate-row">'
        + '<button type="button" class="bb-dev-gate-btn" data-act="revoke">Revoke</button>'
        + '<button type="button" class="bb-dev-gate-btn pri" data-act="cancel">Done</button>'
        + '</div>';
      card.querySelectorAll('[data-spd]').forEach(function (b) {
        b.addEventListener('click', function () {
          updateSettings({ speed_multiplier: parseInt(b.getAttribute('data-spd'), 10) || 1 });
          openUnlock();
        });
      });
      card.querySelector('[data-act="revoke"]').addEventListener('click', function () { revoke(); closeGate(); });
      card.querySelector('[data-act="cancel"]').addEventListener('click', closeGate);
    }
    gateEl.appendChild(card);
    if (window.BB && window.BB.ui && typeof window.BB.ui.wireDismiss === 'function') {
      window.BB.ui.wireDismiss(gateEl, card, closeGate);
    } else {
      gateEl.addEventListener('click', function (ev) { if (ev.target === gateEl) closeGate(); });
    }
    document.body.appendChild(gateEl);
  }

  function mountAutoButton(opts) {
    if (typeof document === 'undefined' || !opts || !opts.game) return { destroy: function () {} };
    injectAutoButtonStyle();
    var game = opts.game;
    var existing = document.querySelector('.bb-dev-auto-wrap[data-game="' + game + '"]');
    if (existing) existing.parentNode.removeChild(existing);

    var wrap = document.createElement('div');
    wrap.className = 'bb-dev-auto-wrap';
    wrap.dataset.game = game;
    wrap.hidden = true;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bb-dev-auto-btn';
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<span class="bb-dev-dot" aria-hidden="true"></span><span class="bb-dev-lbl"></span>';
    var lbl = btn.querySelector('.bb-dev-lbl');

    var mini = document.createElement('button');
    mini.type = 'button';
    mini.className = 'bb-dev-mini-btn';
    mini.textContent = 'DEV';
    mini.setAttribute('aria-label', 'Developer Controls');
    mini.addEventListener('click', function (ev) { ev.stopPropagation(); openUnlock(); });

    wrap.appendChild(btn);
    wrap.appendChild(mini);

    function sync() {
      var allowed = isAutoEnabled(game);
      wrap.hidden = !allowed;
      var active = allowed && isAutoActive(game);
      btn.classList.toggle('on', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      var base = opts.label || 'Auto';
      var spd = speedMultiplier();
      var extra = active && spd > 1 ? ' ' + spd + 'x' : '';
      lbl.textContent = base + (active ? ' ON' + extra : '');
    }

    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var next = setAutoActive(game, !isAutoActive(game));
      if (typeof opts.onToggle === 'function') {
        try { opts.onToggle(next); } catch (e) { recordDiag(game, 'error', 'onToggle: ' + e.message, null); }
      }
      sync();
    });

    function mount() {
      if (!wrap.parentNode && document.body) document.body.appendChild(wrap);
      sync();
    }
    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount, { once: true });

    listeners.push(sync);
    return {
      el: btn,
      wrap: wrap,
      sync: sync,
      destroy: function () {
        var idx = listeners.indexOf(sync);
        if (idx >= 0) listeners.splice(idx, 1);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }
    };
  }

  function bindAutoButton(btn, game, opts) {
    if (!btn || !game) return function () {};
    var o = opts || {};
    var activeCls = o.activeClass || 'on';
    var sync = function () {
      var allowed = isAutoEnabled(game);
      if (typeof o.isAllowed === 'function') allowed = allowed && !!o.isAllowed();
      var active = allowed && isAutoActive(game);
      btn.hidden = !allowed;
      if (btn.classList) btn.classList.toggle(activeCls, active);
      if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (typeof o.onSync === 'function') o.onSync(allowed, active);
    };
    var onClick = function (ev) {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      if (!isAutoEnabled(game)) return;
      var next = setAutoActive(game, !isAutoActive(game));
      if (typeof o.onToggle === 'function') {
        try { o.onToggle(next); } catch (e) { recordDiag(game, 'error', 'onToggle: ' + e.message, null); }
      }
      sync();
    };
    if (!btn._bbAutoBound) {
      btn._bbAutoBound = true;
      if (typeof btn.addEventListener === 'function') btn.addEventListener('click', onClick);
    }
    sync();
    var off = onChange(sync);
    return function () {
      off();
      if (typeof btn.removeEventListener === 'function') btn.removeEventListener('click', onClick);
      btn._bbAutoBound = false;
    };
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
    return function () {
      var idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }

  var avatarTaps = 0;
  function recordAvatarTap() {
    if (isAuthorized()) return false;
    avatarTaps++;
    if (avatarTaps >= 5) {
      avatarTaps = 0;
      activateSandbox();
      return true;
    }
    return false;
  }

  try {
    window.addEventListener('keydown', function (ev) {
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && String(ev.key).toLowerCase() === 'd') {
        ev.preventDefault();
        openUnlock();
      }
    });
    var holdTimer = null, startX = 0, startY = 0;
    var clearHold = function () { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    var isUnlockTarget = function (ev) {
      var t = ev && ev.target;
      if (t && typeof t.closest === 'function' && (t.closest('#mark-brain') || t.closest('.mark-brain') || t.closest('.mark'))) return true;
      var hasBrain = typeof document !== 'undefined' && !!document.getElementById('mark-brain');
      return !hasBrain && ev && ev.clientX <= 80 && ev.clientY <= 80;
    };
    window.addEventListener('pointerdown', function (ev) {
      if (!isUnlockTarget(ev)) return;
      clearHold();
      startX = ev.clientX || 0;
      startY = ev.clientY || 0;
      holdTimer = setTimeout(function () {
        holdTimer = null;
        if (document.pointerLockElement) return;      /* aiming, not pressing a corner */
        /* On the brain it is on purpose. A corner of a running game may not be, and switching reloads: ask there. */
        if (!isAuthorized() && isHub()) activateSandbox();
        else openUnlock();
      }, 3000);
    });
    window.addEventListener('pointermove', function (ev) {
      if (!holdTimer) return;
      if (Math.hypot((ev.clientX || 0) - startX, (ev.clientY || 0) - startY) > 14) clearHold();
    });
    window.addEventListener('pointerup', clearHold);
    window.addEventListener('pointercancel', clearHold);
    window.addEventListener('pointerleave', clearHold);

    var bindBrainGuards = function () {
      if (typeof document === 'undefined') return;
      if (!window._bbAvatarTapBound) {
        window._bbAvatarTapBound = true;
        if (window.BB && window.BB.gestures && typeof window.BB.gestures.bindMultiTap === 'function') {
          window.BB.gestures.bindMultiTap('#bb-acct-btn', {
            count: 5,
            shouldCount: function () { return !isAuthorized(); },
            onTrigger: function () { activateSandbox(); }
          });
        } else if (typeof document.addEventListener === 'function') {
          document.addEventListener('click', function (ev) {
            var t = ev && ev.target;
            if (t && typeof t.closest === 'function' && t.closest('#bb-acct-btn')) {
              recordAvatarTap();
            }
          });
        }
      }
      var targets = document.querySelectorAll('#mark-brain, .mark-brain, .mark, #bb-acct-btn');
      for (var i = 0; i < targets.length; i++) {
        var el = targets[i];
        if (el._bbDevGuarded) continue;
        el._bbDevGuarded = true;
        var stop = function (ev) { ev.preventDefault(); };
        el.addEventListener('contextmenu', stop);
        el.addEventListener('selectstart', stop);
        el.addEventListener('dblclick', stop);
        var lastTapAt = 0;
        el.addEventListener('touchend', function (ev) {
          var now = Date.now();
          if (now - lastTapAt < 400) ev.preventDefault();
          lastTapAt = now;
        }, { passive: false });
      }
      syncDevTags();
    };
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindBrainGuards, { once: true });
      else bindBrainGuards();
      if (typeof MutationObserver === 'function') {
        var tagObs = new MutationObserver(function () { if (isAuthorized()) syncDevTags(); });
        var startObs = function () { if (document.body) tagObs.observe(document.body, { childList: true, subtree: true }); };
        if (document.body) startObs();
        else document.addEventListener('DOMContentLoaded', startObs, { once: true });
      }
    }
    if (typeof location !== 'undefined' && (/(?:^|[?&])dev=1(?:&|$)/.test(location.search || '') || location.hash === '#dev')) {
      setTimeout(openUnlock, 150);
    }
    if (hasPage) {
      /* Another tab ended test mode, or the browser brought back an old page: follow the switch, with a fresh page. */
      var stale = function () {
        if (leaving) return;
        var flag = readFlag();
        if (isolated ? (!flag || flag.sid !== sessionId) : !!flag) { if (isolated) copy.seal(); reloadPage(); }
      };
      window.addEventListener('pageshow', function (ev) { if (ev && ev.persisted) stale(); });
      window.addEventListener('storage', function (ev) { if (isolated && isMobileDevice() && ev && (ev.key === MOBILE_KEY || ev.key === null)) stale(); });
    }
  } catch (e) { /* non-browser test env */ }

  restoreState();

  window.BB = window.BB || {};
  window.BB.dev = {
    GAMES: GAMES,
    getState: getState,
    refresh: function () { return Promise.resolve(getState()); },
    activateSandbox: activateSandbox,
    verifyKey: verifyKey,
    revoke: revoke,
    openUnlock: openUnlock,
    recordAvatarTap: recordAvatarTap,
    isAuthorized: isAuthorized,
    isPrivileged: isPrivileged,
    isSandbox: isSandbox,
    isUnlockAllActive: isUnlockAllActive,
    isolate: isolate,
    isAutoEnabled: isAutoEnabled,
    isAutoActive: isAutoActive,
    setAutoActive: setAutoActive,
    speedMultiplier: speedMultiplier,
    xpMultiplier: speedMultiplier,
    bagMultiplier: bagMultiplier,
    reachMultiplier: reachMultiplier,
    moveMultiplier: moveMultiplier,
    updateSettings: updateSettings,
    grant: grant,
    syncDevTags: syncDevTags,
    listDevelopers: function () { return Promise.resolve(isAuthorized() ? [{ username: state.privileged ? 'privileged-dev' : 'sandbox-dev', role: state.role, enabled: true, auto_mode_enabled: state.auto_mode_enabled, speed_multiplier: state.speed_multiplier, sandbox_isolated: true }] : []); },
    setDeveloper: function () { return Promise.reject(new Error('local_single_key_mode')); },
    logEvent: logEvent,
    listAuditLogs: function (limit) { return Promise.resolve(isAuthorized() ? auditLog.slice(-(limit || 50)).reverse() : []); },
    recordDiag: recordDiag,
    getDiagLogs: function () { return diagLog.slice(); },
    clearDiagLogs: function () { diagLog = []; },
    mountAutoButton: mountAutoButton,
    bindAutoButton: bindAutoButton,
    onChange: onChange
  };

  try {
    window.dispatchEvent(new CustomEvent('bb:dev-ready'));
  } catch (e) { /* ignore */ }
})();
