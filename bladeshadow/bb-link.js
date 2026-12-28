/* BBArcade <-> BladeShadow (刃影) account link bridge.
   Syncs the active Cloudflare D1 BladeShadow account and a compact summary
   into public.bs_links (supabase/bladeshadow-link.sql) when both BB.auth and
   CloudSave are signed in. Non-invasive: never blocks or throws into gameplay. */
(function (root) {
  'use strict';
  var BB = (root.BB = root.BB || {});
  var lastKey = '';
  var lastError = '';
  var wiredBB = false;
  var wiredCS = false;

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function str(v, max) {
    return String(v == null ? '' : v).slice(0, max);
  }

  function readSummary(cs) {
    var p = null;
    try { p = typeof cs.loadProfile === 'function' ? cs.loadProfile() : null; } catch (e) { p = null; }
    if (!p || typeof p !== 'object') return {};
    var out = {};
    if (p.rank != null) out.rank = str(p.rank, 32);
    if (p.elo != null) out.elo = num(p.elo);
    if (p.wins != null) out.wins = num(p.wins);
    if (p.matches != null) out.matches = num(p.matches);
    if (p.ink != null) out.ink = num(p.ink);
    if (p.level != null) out.level = num(p.level);
    return out;
  }

  async function sync() {
    var auth = BB.auth;
    if (!auth || auth.status !== 'in' || !auth.client || !auth.user || !auth.user.id) {
      return { ok: false, reason: 'no_bb' };
    }
    var cs = root.CloudSave;
    if (!cs || typeof cs.getUser !== 'function') {
      return { ok: false, reason: 'no_bs' };
    }
    var u = null;
    try { u = cs.getUser(); } catch (e) { u = null; }
    if (!u || !u.uid) {
      return { ok: false, reason: 'no_bs_user' };
    }
    var summary = readSummary(cs);
    var userId = str(auth.user.id, 128);
    var bsUid = str(u.uid, 128);
    var bsName = str(u.name || '', 32);
    var key = userId + '|' + bsUid + '|' + bsName + '|' + JSON.stringify(summary);
    if (key === lastKey) {
      return { ok: true, skipped: true };
    }
    var payload = {
      user_id: userId,
      bs_uid: bsUid,
      bs_name: bsName,
      summary: summary,
      updated_at: new Date().toISOString(),
    };
    try {
      var res = await auth.client.from('bs_links').upsert(payload, { onConflict: 'user_id' });
      if (res && res.error) {
        lastError = res.error.message || String(res.error);
        return { ok: false, error: lastError };
      }
      lastKey = key;
      lastError = '';
      if (BB.eco && typeof BB.eco.report === 'function') {
        try { BB.eco.report('bladeshadow', 'play', 1); } catch (e) {}
      }
      return { ok: true, payload: payload };
    } catch (err) {
      lastError = (err && err.message) || String(err);
      return { ok: false, error: lastError };
    }
  }

  function wire() {
    if (!wiredBB && BB.auth && typeof BB.auth.on === 'function') {
      wiredBB = true;
      BB.auth.on(function () { sync(); });
    }
    var cs = root.CloudSave;
    if (!wiredCS && cs) {
      wiredCS = true;
      if (typeof cs.onAuthChange === 'function') cs.onAuthChange(function () { sync(); });
      if (typeof cs.onSyncChange === 'function') {
        cs.onSyncChange(function (s) { if (s && s.state === 'ok') sync(); });
      }
    }
  }

  BB.bladeshadow = {
    sync: sync,
    status: function () { return { linked: !!lastKey, lastKey: lastKey, lastError: lastError }; },
  };

  wire();
  if (!wiredCS && typeof root.setTimeout === 'function') {
    root.setTimeout(function () { wire(); sync(); }, 800);
  }
})(typeof window !== 'undefined' ? window : globalThis);
