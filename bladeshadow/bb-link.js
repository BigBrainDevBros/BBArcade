/* BBArcade <-> BladeShadow (刃影) account link & stats bridge.
   Syncs the active Cloudflare D1 BladeShadow account and a compact summary
   into public.bs_links (supabase/bladeshadow-link.sql) when both BB.auth and
   CloudSave are signed in, and syncs gameplay stats into BB.eco.
   Non-invasive: never blocks or throws into gameplay. */
(function (root) {
  'use strict';
  var BB = (root.BB = root.BB || {});
  var lastKey = '';
  var lastError = '';
  var wiredBB = false;
  var wiredCS = false;

  function num(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function str(v, max) {
    return String(v == null ? '' : v).slice(0, max);
  }

  function readJson(k) {
    try {
      var v = JSON.parse(root.localStorage.getItem(k) || 'null');
      return v && typeof v === 'object' ? v : null;
    } catch (e) { return null; }
  }

  function extractSummary(p) {
    if (!p || typeof p !== 'object') return {};
    var stages = p.stageStars || readJson('renying-stage') || {};
    var totalStars = Object.keys(stages).reduce(function (acc, k) { return acc + num(stages[k]); }, 0);
    var wins = num(p.netWins != null ? p.netWins : p.wins);
    var losses = num(p.netLosses != null ? p.netLosses : p.losses);
    var matches = Math.max(num(p.matches), wins + losses);
    var elo = num(p.rating != null ? p.rating : p.elo);
    var out = {};
    if (p.rank != null || (p.rk && p.rk.tier)) out.rank = str(p.rank || (p.rk && p.rk.tier), 32);
    if (elo > 0) out.elo = elo;
    out.wins = wins;
    out.losses = losses;
    out.matches = matches;
    if (p.ink != null) out.ink = num(p.ink);
    if (p.level != null) out.level = num(p.level);
    out.heroes = Array.isArray(p.owned) ? p.owned.length : num(p.heroes);
    out.skins = Array.isArray(p.skins) ? p.skins.length : num(p.skins);
    out.stageStars = totalStars;
    if (p.qfx != null) out.qfxBest = num(p.qfx);
    return out;
  }

  function readLocalProfile(u) {
    if (u && u.uid) {
      var p = readJson('renying-prof-' + u.uid);
      if (p) return p;
    }
    return readJson('renying-guest-profile');
  }

  async function readSummary(cs, u) {
    var local = readLocalProfile(u);
    if (local) return extractSummary(local);
    try {
      if (cs && typeof cs.loadProfile === 'function') {
        var loaded = await Promise.resolve(cs.loadProfile());
        if (loaded && typeof loaded === 'object') return extractSummary(loaded);
      }
    } catch (e) {}
    return {};
  }

  async function sync() {
    var cs = root.CloudSave;
    var u = null;
    try { u = cs && typeof cs.getUser === 'function' ? cs.getUser() : null; } catch (e) { u = null; }
    var summary = await readSummary(cs, u);
    if (BB.eco && typeof BB.eco.syncGameStats === 'function' && Object.keys(summary).length) {
      try { BB.eco.syncGameStats('bladeshadow', summary, { silent: true }); } catch (e) {}
    }

    var auth = BB.auth;
    if (!auth || auth.status !== 'in' || !auth.client || !auth.user || !auth.user.id) {
      return { ok: false, reason: 'no_bb' };
    }
    if (!cs || !u || !u.uid) {
      return { ok: false, reason: !cs ? 'no_bs' : 'no_bs_user' };
    }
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
