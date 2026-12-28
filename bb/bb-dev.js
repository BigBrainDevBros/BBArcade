/* BBArcade Developer Runtime SDK (Internal QA, Diagnostics & Auto Mode).
 * Authorization is ALWAYS enforced server-side via Supabase SECURITY DEFINER RPCs.
 * No access key is ever stored in frontend code, localStorage, or public logs.
 */
(function () {
  'use strict';

  var DIAG_KEY = 'bb_dev_diag_v1';
  var ACTIVE_KEY = 'bb_dev_auto_active_v1';
  var MAX_DIAG = 100;
  var GAMES = ['zhapiville', 'bladeshadow', 'faceoff', 'changming'];

  var state = {
    checked: false,
    authorized: false,
    role: null,
    enabled: false,
    auto_mode_enabled: false,
    auto_games: { zhapiville: false, bladeshadow: false, faceoff: false, changming: false },
    xp_multiplier: 1,
    sandbox_isolated: true,
    has_key_configured: false,
    updated_at: null
  };

  var autoActive = {};
  try {
    var savedActive = sessionStorage.getItem(ACTIVE_KEY);
    if (savedActive) autoActive = JSON.parse(savedActive) || {};
  } catch (e) { /* ignore storage errors */ }

  var diagLog = [];
  try {
    var savedDiag = sessionStorage.getItem(DIAG_KEY);
    if (savedDiag) diagLog = JSON.parse(savedDiag) || [];
  } catch (e) { /* ignore storage errors */ }

  var listeners = [];

  function emit() {
    var snap = getState();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](snap); } catch (e) { /* isolate listener errors */ }
    }
    try {
      window.dispatchEvent(new CustomEvent('bb:dev-change', { detail: snap }));
    } catch (e) { /* ignore */ }
  }

  function saveDiag() {
    try {
      if (diagLog.length > MAX_DIAG) diagLog = diagLog.slice(-MAX_DIAG);
      sessionStorage.setItem(DIAG_KEY, JSON.stringify(diagLog));
    } catch (e) { /* ignore storage errors */ }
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
    saveDiag();
    return entry;
  }

  // Capture unhandled runtime errors & rejections into diagnostic ring buffer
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

  function getClient() {
    var bb = window.BB;
    if (bb && bb.auth && bb.auth.client) {
      try { return typeof bb.auth.client === 'function' ? bb.auth.client() : bb.auth.client; } catch (e) { return null; }
    }
    return null;
  }

  function applyServerState(data) {
    if (!data || typeof data !== 'object') {
      state.checked = true;
      state.authorized = false;
      emit();
      return getState();
    }
    state.checked = true;
    state.authorized = !!data.authorized;
    state.role = data.authorized ? (data.role || 'developer') : null;
    state.enabled = !!(data.authorized && data.enabled !== false);
    state.auto_mode_enabled = !!(data.authorized && data.auto_mode_enabled);
    var g = data.auto_games || {};
    state.auto_games = {
      zhapiville: !!g.zhapiville,
      bladeshadow: !!g.bladeshadow,
      faceoff: !!g.faceoff,
      changming: !!g.changming
    };
    var mult = parseInt(data.xp_multiplier, 10);
    state.xp_multiplier = isFinite(mult) ? Math.max(1, Math.min(500, mult)) : 1;
    state.sandbox_isolated = data.authorized ? (data.sandbox_isolated !== false) : true;
    if (typeof data.has_key_configured === 'boolean') {
      state.has_key_configured = data.has_key_configured;
    }
    state.updated_at = data.updated_at || null;
    if (!state.authorized) {
      autoActive = {};
      try { sessionStorage.removeItem(ACTIVE_KEY); } catch (e) { /* ignore */ }
    }
    emit();
    return getState();
  }

  function getState() {
    return {
      checked: state.checked,
      authorized: state.authorized,
      role: state.role,
      enabled: state.enabled,
      auto_mode_enabled: state.auto_mode_enabled,
      auto_games: Object.assign({}, state.auto_games),
      xp_multiplier: state.xp_multiplier,
      sandbox_isolated: state.sandbox_isolated,
      has_key_configured: state.has_key_configured,
      updated_at: state.updated_at
    };
  }

  async function refresh() {
    var sb = getClient();
    if (!sb) {
      state.checked = true;
      state.authorized = false;
      emit();
      return getState();
    }
    try {
      var res = await sb.rpc('bb_dev_status');
      if (res && res.error) {
        recordDiag('bb-dev', 'warn', 'bb_dev_status: ' + (res.error.message || 'error'), null);
        return applyServerState({ authorized: false });
      }
      return applyServerState(res && res.data);
    } catch (e) {
      recordDiag('bb-dev', 'warn', 'bb_dev_status failed: ' + (e && e.message), null);
      return applyServerState({ authorized: false });
    }
  }

  async function verifyKey(rawKey) {
    var key = String(rawKey || '').trim();
    if (!key) return { authorized: false, error: 'key_required' };
    var sb = getClient();
    if (!sb) return { authorized: false, error: 'auth_unavailable' };
    try {
      var res = await sb.rpc('bb_dev_verify_key', { p_key: key });
      if (res && res.error) {
        return { authorized: false, error: res.error.message || 'verify_failed' };
      }
      var data = (res && res.data) || { authorized: false };
      applyServerState(data);
      return data;
    } catch (e) {
      return { authorized: false, error: (e && e.message) || 'verify_failed' };
    }
  }

  function isAuthorized() {
    return !!(state.authorized && state.enabled);
  }

  function isSandbox() {
    return isAuthorized() && (state.sandbox_isolated || state.auto_mode_enabled || state.xp_multiplier > 1);
  }

  function isAutoEnabled(game) {
    if (!isAuthorized() || !state.auto_mode_enabled) return false;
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
    try { sessionStorage.setItem(ACTIVE_KEY, JSON.stringify(autoActive)); } catch (e) { /* ignore */ }
    recordDiag(game, 'info', 'Auto Mode ' + (next ? 'enabled' : 'disabled'), null);
    if (isAuthorized()) logEvent('auto_mode_toggle', game, { active: next });
    emit();
    return next;
  }

  function xpMultiplier() {
    if (!isAuthorized() || !isAutoActive('zhapiville')) return 1;
    return Math.max(1, Math.min(500, state.xp_multiplier || 1));
  }

  async function updateSettings(patch) {
    var sb = getClient();
    if (!sb) throw new Error('auth_unavailable');
    var p = patch || {};
    var res = await sb.rpc('bb_dev_update_settings', {
      p_auto_mode: typeof p.auto_mode_enabled === 'boolean' ? p.auto_mode_enabled : null,
      p_auto_games: p.auto_games || null,
      p_xp_multiplier: typeof p.xp_multiplier === 'number' ? Math.max(1, Math.min(500, Math.round(p.xp_multiplier))) : null,
      p_sandbox_isolated: typeof p.sandbox_isolated === 'boolean' ? p.sandbox_isolated : null
    });
    if (res && res.error) throw new Error(res.error.message || 'update_failed');
    return applyServerState(res && res.data);
  }

  async function grant(payload) {
    var sb = getClient();
    if (!sb) throw new Error('auth_unavailable');
    var p = payload || {};
    var res = await sb.rpc('bb_dev_grant', {
      p_target_username: p.target_username || '',
      p_game: p.game || 'hub',
      p_kind: p.kind || 'xp',
      p_amount: Math.max(1, parseInt(p.amount, 10) || 1),
      p_item: p.item || null
    });
    if (res && res.error) throw new Error(res.error.message || 'grant_failed');
    var out = res && res.data;
    if (out && out.ok && out.grant) {
      recordDiag(out.grant.game, 'info', 'Sandbox grant: ' + out.grant.kind + ' x' + out.grant.amount, out.grant);
      try {
        window.dispatchEvent(new CustomEvent('bb:dev-grant', { detail: out.grant }));
      } catch (e) { /* ignore */ }
    }
    return out;
  }

  async function listDevelopers() {
    var sb = getClient();
    if (!sb) return [];
    var res = await sb.rpc('bb_dev_list_developers');
    if (res && res.error) throw new Error(res.error.message || 'list_failed');
    return (res && res.data) || [];
  }

  async function setDeveloper(username, role, enabled) {
    var sb = getClient();
    if (!sb) throw new Error('auth_unavailable');
    var res = await sb.rpc('bb_dev_set_developer', {
      p_username: username,
      p_role: role || 'developer',
      p_enabled: enabled !== false
    });
    if (res && res.error) throw new Error(res.error.message || 'set_dev_failed');
    return res && res.data;
  }

  async function logEvent(action, game, detail) {
    var sb = getClient();
    if (!sb || !isAuthorized()) return;
    try {
      await sb.rpc('bb_dev_log_event', {
        p_action: String(action || 'event'),
        p_game: String(game || 'hub'),
        p_detail: detail || {}
      });
    } catch (e) { /* non-blocking audit log */ }
  }

  async function listAuditLogs(limit) {
    var sb = getClient();
    if (!sb) return [];
    var res = await sb.rpc('bb_dev_audit_list', { p_limit: Math.max(1, Math.min(100, limit || 50)) });
    if (res && res.error) throw new Error(res.error.message || 'audit_failed');
    return (res && res.data) || [];
  }

  function injectAutoButtonStyle() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('bb-dev-auto-style')) return;
    var s = document.createElement('style');
    s.id = 'bb-dev-auto-style';
    s.textContent = [
      '.bb-dev-auto-btn{',
      'position:fixed;right:calc(12px + env(safe-area-inset-right,0px));',
      'bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:9990;',
      'display:inline-flex;align-items:center;gap:6px;min-height:44px;min-width:44px;',
      'padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.22);',
      'background:rgba(18,22,28,.82);color:#e6edf3;font:600 12px/1 system-ui,-apple-system,sans-serif;',
      'letter-spacing:.04em;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;',
      'box-shadow:0 4px 14px rgba(0,0,0,.35);}',
      '.bb-dev-auto-btn[hidden]{display:none;}',
      '.bb-dev-auto-btn .bb-dev-dot{width:7px;height:7px;border-radius:50%;background:#6e7681;flex:none;}',
      '.bb-dev-auto-btn.on{border-color:rgba(245,180,65,.75);color:#ffd27d;background:rgba(36,28,14,.9);}',
      '.bb-dev-auto-btn.on .bb-dev-dot{background:#f5b441;}',
      '.bb-dev-auto-btn[data-pos="top-left"]{top:calc(58px + env(safe-area-inset-top,0px));left:calc(12px + env(safe-area-inset-left,0px));right:auto;bottom:auto;}',
      '.bb-dev-auto-btn[data-pos="bottom-left"]{left:calc(12px + env(safe-area-inset-left,0px));right:auto;}'
    ].join('');
    document.head.appendChild(s);
  }

  function mountAutoButton(opts) {
    if (typeof document === 'undefined' || !opts || !opts.game) return { destroy: function () {} };
    injectAutoButtonStyle();
    var game = opts.game;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bb-dev-auto-btn';
    btn.dataset.game = game;
    if (opts.position) btn.dataset.pos = opts.position;
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<span class="bb-dev-dot" aria-hidden="true"></span><span class="bb-dev-lbl"></span>';
    var lbl = btn.querySelector('.bb-dev-lbl');

    function sync() {
      var allowed = isAutoEnabled(game);
      btn.hidden = !allowed;
      var active = allowed && isAutoActive(game);
      btn.classList.toggle('on', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      var base = opts.label || 'Auto';
      var extra = active && game === 'zhapiville' && xpMultiplier() > 1 ? ' ' + xpMultiplier() + 'x' : '';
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
      if (!btn.parentNode && document.body) document.body.appendChild(btn);
      sync();
    }
    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount, { once: true });

    listeners.push(sync);
    return {
      el: btn,
      sync: sync,
      destroy: function () {
        var idx = listeners.indexOf(sync);
        if (idx >= 0) listeners.splice(idx, 1);
        if (btn.parentNode) btn.parentNode.removeChild(btn);
      }
    };
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
    return function () {
      var idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }

  window.BB = window.BB || {};
  window.BB.dev = {
    GAMES: GAMES,
    getState: getState,
    refresh: refresh,
    verifyKey: verifyKey,
    isAuthorized: isAuthorized,
    isSandbox: isSandbox,
    isAutoEnabled: isAutoEnabled,
    isAutoActive: isAutoActive,
    setAutoActive: setAutoActive,
    xpMultiplier: xpMultiplier,
    updateSettings: updateSettings,
    grant: grant,
    listDevelopers: listDevelopers,
    setDeveloper: setDeveloper,
    logEvent: logEvent,
    listAuditLogs: listAuditLogs,
    recordDiag: recordDiag,
    getDiagLogs: function () { return diagLog.slice(); },
    clearDiagLogs: function () { diagLog = []; saveDiag(); },
    mountAutoButton: mountAutoButton,
    onChange: onChange
  };

  // Auto-refresh when auth initializes or changes
  if (window.BB && window.BB.auth) {
    if (typeof window.BB.auth.on === 'function') window.BB.auth.on(function () { refresh(); });
    else if (typeof window.BB.auth.onChange === 'function') window.BB.auth.onChange(function () { refresh(); });
    if (window.BB.auth.ready && typeof window.BB.auth.ready.then === 'function') {
      window.BB.auth.ready.then(function () { refresh(); });
    }
  }
  setTimeout(refresh, 0);
})();
