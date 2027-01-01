/* Centralized Error Diagnostics for Big Brain Arcade.
 * Author: AMFI-Disable (diagnostic infrastructure, privacy scrubbing, and deduplication).
 * Captures runtime errors, unhandled promise rejections, console warnings/errors,
 * Developer Mode / AUTO Mode failures, and mobile context while scrubbing secrets.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'bb_diag_log_v1';
  var MAX_ENTRIES = 80;
  var ISSUE_REPO = 'https://github.com/BigBrainDevBros/BBArcade/issues/new';
  function getVersion() {
    return (root.__BB_VERSION__ && String(root.__BB_VERSION__)) || 'v1.2.0';
  }
  var VERSION = getVersion();

  function detectGame(pathname) {
    var p = String(pathname || (root.location && root.location.pathname) || '').toLowerCase();
    if (p.indexOf('/zhapiville') >= 0 || p.indexOf('/cozyville') >= 0) return 'zhapiville';
    if (p.indexOf('/faceoff') >= 0) return 'faceoff';
    if (p.indexOf('/bladeshadow') >= 0) return 'bladeshadow';
    if (p.indexOf('/changming') >= 0) return 'changming';
    return 'platform';
  }

  function scrub(input) {
    var s = String(input == null ? '' : input);
    // Strip JWTs
    s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g, '[redacted-jwt]');
    // Strip Bearer tokens
    s = s.replace(/Bearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi, 'Bearer [redacted]');
    // Strip emails
    s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]');
    // Strip sensitive query/header/key-value assignments
    s = s.replace(/\b(BB_DEV_KEY|api_?key|access_?token|auth_?token|token|password|passwd|secret|cookie|authorization)\s*([=:])\s*([^\s&'",;]+)/gi, '$1$2[redacted]');
    // Strip OS home paths
    s = s.replace(/(?:\/Users\/|\/home\/)[A-Za-z0-9._-]+/g, '/[user]');
    s = s.replace(/[A-Za-z]:\\Users\\[^\\/\s]+/g, 'C:\\[user]');
    if (s.length > 600) s = s.slice(0, 600) + '...';
    return s;
  }

  function fnv1aHex(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    var h2 = 2166136261 ^ str.length;
    for (var j = str.length - 1; j >= 0; j--) {
      h2 ^= str.charCodeAt(j);
      h2 = Math.imul(h2, 16777619) >>> 0;
    }
    return (h.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 10);
  }

  function firstStackFrame(stack) {
    if (!stack) return '';
    var lines = String(stack).split('\n');
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (l && l.indexOf('at ') === 0) return scrub(l.replace(/\d+:\d+/g, '#'));
    }
    return '';
  }

  function fingerprint(entry) {
    var e = entry || {};
    var normMsg = scrub(e.message || '').replace(/\d+/g, '#').toLowerCase().trim();
    var raw = [
      e.game || detectGame(),
      e.kind || 'error',
      e.component || 'runtime',
      normMsg.slice(0, 140),
      firstStackFrame(e.stack)
    ].join('|');
    return fnv1aHex(raw);
  }

  function getEnvContext(game) {
    var isMobile = false;
    var standalone = false;
    var vw = 0, vh = 0;
    var devMode = false;
    var autoMode = false;
    try {
      isMobile = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
      standalone = !!(
        (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) ||
        (root.navigator && root.navigator.standalone === true)
      );
      vw = root.innerWidth || 0;
      vh = root.innerHeight || 0;
      if (root.BB && root.BB.dev) {
        devMode = !!(typeof root.BB.dev.isAuthorized === 'function' ? root.BB.dev.isAuthorized() : (typeof root.BB.dev.isUnlocked === 'function' && root.BB.dev.isUnlocked()));
        autoMode = !!(typeof root.BB.dev.isAutoActive === 'function' && game !== 'platform' && root.BB.dev.isAutoActive(game));
      }
    } catch (e) {}
    return {
      version: VERSION,
      mobile: isMobile,
      standalone: standalone,
      viewport: vw && vh ? (vw + 'x' + vh) : 'unknown',
      devMode: devMode,
      autoMode: autoMode
    };
  }

  var memLog = [];

  function loadLog() {
    try {
      if (!root.localStorage) return memLog;
      var raw = root.localStorage.getItem(STORAGE_KEY);
      if (!raw) return memLog;
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : memLog;
    } catch (e) {
      return memLog;
    }
  }

  function saveLog(entries) {
    memLog = entries;
    try {
      if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch (e) {}
  }

  function report(input) {
    var info = input || {};
    var game = info.game || detectGame();
    var ctx = getEnvContext(game);
    var entry = {
      game: game,
      kind: info.kind || 'error',
      severity: info.severity || (info.kind === 'warn' ? 'low' : 'medium'),
      component: info.component || 'runtime',
      message: scrub(info.message || 'Unknown error'),
      stack: info.stack ? scrub(String(info.stack).split('\n').slice(0, 5).join('\n')) : '',
      context: {
        version: info.version || ctx.version,
        mobile: ctx.mobile,
        standalone: ctx.standalone,
        viewport: ctx.viewport,
        devMode: info.devMode != null ? !!info.devMode : ctx.devMode,
        autoMode: info.autoMode != null ? !!info.autoMode : ctx.autoMode
      }
    };
    entry.fingerprint = fingerprint(entry);
    var now = new Date().toISOString();
    var list = loadLog();
    var existing = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].fingerprint === entry.fingerprint) { existing = list[i]; break; }
    }
    if (existing) {
      existing.count = (existing.count || 1) + 1;
      existing.lastAt = now;
      existing.context = entry.context;
      saveLog(list);
      return existing;
    }
    entry.count = 1;
    entry.firstAt = now;
    entry.lastAt = now;
    list.unshift(entry);
    if (list.length > MAX_ENTRIES) list.length = MAX_ENTRIES;
    saveLog(list);
    sendCrashTelemetry(entry);
    return entry;
  }

  var sentFingerprints = {};
  var telemetrySid = Math.random().toString(36).slice(2, 12);
  function sendCrashTelemetry(entry) {
    try {
      if (!entry || entry.kind !== 'crash' || (entry.context && entry.context.devMode)) return;
      if (sentFingerprints[entry.fingerprint]) return;
      var api = root.__BB_FEEDBACK_API__ || (root.BB && root.BB.config && root.BB.config.feedbackApi) || '';
      if (!api || typeof root.fetch !== 'function') return;
      sentFingerprints[entry.fingerprint] = true;
      root.fetch(String(api).replace(/\/$/, '') + '/api/telemetry/error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          game: entry.game,
          severity: entry.severity,
          component: entry.component,
          version: entry.context && entry.context.version,
          fingerprint: entry.fingerprint,
          sessionId: telemetrySid,
          body: entry.message,
          diagnostics: exportMarkdown(entry.game, 3)
        })
      }).catch(function () {});
    } catch (e) {}
  }

  function list(filterGame) {
    var all = loadLog();
    if (!filterGame || filterGame === 'all') return all;
    return all.filter(function (e) { return e.game === filterGame; });
  }

  function clear() {
    saveLog([]);
  }

  function summary(filterGame) {
    var items = list(filterGame);
    var byKind = { error: 0, warn: 0, debug: 0, crash: 0, gameplay: 0 };
    var totalOccurrences = 0;
    for (var i = 0; i < items.length; i++) {
      var k = items[i].kind || 'error';
      byKind[k] = (byKind[k] || 0) + 1;
      totalOccurrences += items[i].count || 1;
    }
    return { unique: items.length, totalOccurrences: totalOccurrences, byKind: byKind, version: VERSION };
  }

  function exportMarkdown(filterGame, limit) {
    var items = list(filterGame).slice(0, limit || 5);
    if (!items.length) return 'No recent diagnostic entries recorded.';
    return items.map(function (e) {
      var c = e.context || {};
      return [
        '- **' + e.kind.toUpperCase() + '** (`' + e.game + '/' + e.component + '`) x' + (e.count || 1),
        '  - Fingerprint: `' + e.fingerprint + '`',
        '  - Message: `' + e.message.replace(/`/g, "'") + '`',
        '  - Env: ' + (c.version || VERSION) + ', mobile=' + !!c.mobile + ', standalone=' + !!c.standalone + ', viewport=' + (c.viewport || 'unknown') + ', devMode=' + !!c.devMode + ', autoMode=' + !!c.autoMode
      ].join('\n');
    }).join('\n');
  }

  function buildIssueUrl(opts) {
    var o = opts || {};
    var game = o.game || detectGame();
    var type = o.type || 'bug';
    var severity = o.severity || 'medium';
    var title = scrub(o.title || ('[' + game + '] Issue Report')).slice(0, 120);
    var attachDiag = o.attachDiagnostics !== false;
    var recent = attachDiag ? list(game).slice(0, 5) : [];
    var fp = o.fingerprint || (recent[0] && recent[0].fingerprint) || '';
    var meta = {
      game: game,
      type: type,
      severity: severity,
      component: o.component || 'general',
      version: VERSION,
      fingerprint: fp,
      count: (recent[0] && recent[0].count) || 1
    };
    var lines = [
      '<!-- bb-triage-meta ' + JSON.stringify(meta) + ' -->',
      '',
      '### Summary',
      scrub(o.body || 'No additional details provided.'),
      '',
      '### Metadata',
      '- Game: `' + game + '`',
      '- Type: `' + type + '`',
      '- Severity: `' + severity + '`',
      '- Version: `' + VERSION + '`'
    ];
    if (fp) lines.push('- Fingerprint: `' + fp + '`');
    if (attachDiag && recent.length) {
      lines.push('', '### Scrubbed Diagnostics', exportMarkdown(game, 5));
    }
    var params = new URLSearchParams();
    params.set('title', title);
    params.set('body', lines.join('\n'));
    params.set('labels', ['game:' + game, 'type:' + type, 'severity:' + severity].join(','));
    return ISSUE_REPO + '?' + params.toString();
  }

  var api = {
    version: VERSION,
    detectGame: detectGame,
    scrub: scrub,
    fingerprint: fingerprint,
    report: report,
    list: list,
    clear: clear,
    summary: summary,
    exportMarkdown: exportMarkdown,
    buildIssueUrl: buildIssueUrl
  };

  root.BB = root.BB || {};
  root.BB.diag = api;

  // Browser passive listeners (safe in Node / non-DOM environments)
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('error', function (ev) {
      report({
        kind: 'crash',
        severity: 'high',
        component: ev && ev.filename ? scrub(ev.filename).split('/').pop() : 'window',
        message: (ev && ev.message) || 'Uncaught error',
        stack: ev && ev.error && ev.error.stack
      });
    });
    root.addEventListener('unhandledrejection', function (ev) {
      var reason = ev && ev.reason;
      report({
        kind: 'crash',
        severity: 'high',
        component: 'promise',
        message: reason ? (reason.message || String(reason)) : 'Unhandled rejection',
        stack: reason && reason.stack
      });
    });
    root.addEventListener('bb:dev-error', function (ev) {
      var d = (ev && ev.detail) || {};
      report({ kind: 'error', severity: d.severity || 'medium', component: d.component || 'dev-mode', message: d.message || 'Developer Mode error', stack: d.stack, devMode: true });
    });
    root.addEventListener('bb:auto-error', function (ev) {
      var d = (ev && ev.detail) || {};
      report({ kind: 'gameplay', severity: d.severity || 'medium', component: d.component || 'auto-mode', message: d.message || 'AUTO Mode error', stack: d.stack, autoMode: true });
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
