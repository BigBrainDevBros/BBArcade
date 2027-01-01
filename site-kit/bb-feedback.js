/* Community Feedback UI for Big Brain Arcade.
 * Author: AMFI-Disable (community feedback submission & diagnostic attachment flow).
 * Exposes window.BB.feedback.open() and mounts subtle links on the Hub only.
 */
(function (root) {
  'use strict';

  var backdrop = null;

  function diag() { return (root.BB && root.BB.diag) || null; }

  function buildModal() {
    if (backdrop) return backdrop;
    backdrop = document.createElement('div');
    backdrop.className = 'bb-fb-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = [
      '<div class="bb-fb-card bb-panel" data-bb-dismissible="1" role="dialog" aria-modal="true" aria-labelledby="bb-fb-title">',
      '  <div class="bb-fb-head">',
      '    <h2 id="bb-fb-title">Feedback & Bug Report</h2>',
      '    <button type="button" class="bb-fb-x x" aria-label="Close">×</button>',
      '  </div>',
      '  <div class="bb-fb-grid">',
      '    <div class="bb-fb-field"><label for="bb-fb-game">Game</label>',
      '      <select id="bb-fb-game">',
      '        <option value="platform">BBArcade Platform</option>',
      '        <option value="zhapiville">ZhapiVille</option>',
      '        <option value="faceoff">FaceOff</option>',
      '        <option value="bladeshadow">BladeShadow</option>',
      '        <option value="changming">ChangMing</option>',
      '      </select>',
      '    </div>',
      '    <div class="bb-fb-field"><label for="bb-fb-type">Type</label>',
      '      <select id="bb-fb-type">',
      '        <option value="bug">Bug Report</option>',
      '        <option value="feedback">Gameplay Feedback</option>',
      '        <option value="feature">Feature Suggestion</option>',
      '        <option value="improvement">Improvement Request</option>',
      '      </select>',
      '    </div>',
      '  </div>',
      '  <div class="bb-fb-field"><label for="bb-fb-sev">Severity</label>',
      '    <select id="bb-fb-sev">',
      '      <option value="low">Low</option>',
      '      <option value="medium" selected>Medium</option>',
      '      <option value="high">High</option>',
      '      <option value="critical">Critical</option>',
      '    </select>',
      '  </div>',
      '  <div class="bb-fb-field"><label for="bb-fb-sum">Short Title</label>',
      '    <input id="bb-fb-sum" type="text" maxlength="100" placeholder="Describe the issue or idea" />',
      '  </div>',
      '  <div class="bb-fb-field"><label for="bb-fb-body">Details / Steps to Reproduce</label>',
      '    <textarea id="bb-fb-body" maxlength="1600" placeholder="What happened, what did you expect, and which device were you using?"></textarea>',
      '  </div>',
      '  <label class="bb-fb-check"><input id="bb-fb-diag" type="checkbox" checked /> Attach recent scrubbed diagnostics (no secrets)</label>',
      '  <input id="bb-fb-hp" name="website" type="text" tabindex="-1" autocomplete="off" style="display:none" aria-hidden="true" />',
      '  <div class="bb-fb-actions">',
      '    <button type="button" class="bb-fb-btn pri" id="bb-fb-submit">Submit Report</button>',
      '    <button type="button" class="bb-fb-btn" id="bb-fb-copy">Copy</button>',
      '  </div>',
      '  <p class="bb-fb-msg" id="bb-fb-msg" role="status"></p>',
      '</div>'
    ].join('\n');

    var cardEl = backdrop.querySelector('.bb-fb-card');
    if (root.BB && root.BB.ui && typeof root.BB.ui.wireDismiss === 'function') {
      root.BB.ui.wireDismiss(backdrop, cardEl, close);
    } else {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) close();
      });
      backdrop.querySelector('.bb-fb-x').addEventListener('click', close);
    }

    function collect() {
      var game = backdrop.querySelector('#bb-fb-game').value;
      var type = backdrop.querySelector('#bb-fb-type').value;
      var severity = backdrop.querySelector('#bb-fb-sev').value;
      var title = backdrop.querySelector('#bb-fb-sum').value.trim();
      var body = backdrop.querySelector('#bb-fb-body').value.trim();
      var attachDiagnostics = backdrop.querySelector('#bb-fb-diag').checked;
      return { game: game, type: type, severity: severity, title: title || ('[' + game + '] ' + type), body: body, attachDiagnostics: attachDiagnostics };
    }

    backdrop.querySelector('#bb-fb-submit').addEventListener('click', function () {
      var d = diag();
      var data = collect();
      var hp = backdrop.querySelector('#bb-fb-hp');
      var msg = backdrop.querySelector('#bb-fb-msg');
      var api = root.__BB_FEEDBACK_API__ || (root.BB && root.BB.config && root.BB.config.feedbackApi) || '';
      var openFallback = function () {
        var url = d ? d.buildIssueUrl(data) : 'https://github.com/BigBrainDevBros/BBArcade/issues/new';
        try { root.open(url, '_blank', 'noopener'); } catch (e) { root.location.href = url; }
        msg.textContent = 'Opened pre-filled GitHub issue form.';
      };
      if (api && typeof root.fetch === 'function') {
        msg.textContent = 'Submitting...';
        var recent = data.attachDiagnostics && d ? d.list(data.game).slice(0, 5) : [];
        root.fetch(String(api).replace(/\/$/, '') + '/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            game: data.game,
            type: data.type,
            severity: data.severity,
            title: data.title,
            body: data.body,
            version: d && d.version,
            fingerprint: (recent[0] && recent[0].fingerprint) || '',
            count: (recent[0] && recent[0].count) || 1,
            diagnostics: data.attachDiagnostics && d ? d.exportMarkdown(data.game, 5) : '',
            website: hp ? hp.value : ''
          })
        }).then(function (res) { return res.json().then(function (j) { return { ok: res.ok, body: j }; }); })
          .then(function (r) {
            if (r.ok && r.body && r.body.number) {
              msg.textContent = 'Submitted as issue #' + r.body.number + '.';
            } else {
              openFallback();
            }
          }).catch(openFallback);
        return;
      }
      openFallback();
    });

    backdrop.querySelector('#bb-fb-copy').addEventListener('click', function () {
      var d = diag();
      var data = collect();
      var md = '# ' + data.title + '\n\n' + data.body + (data.attachDiagnostics && d ? '\n\n### Diagnostics\n' + d.exportMarkdown(data.game, 5) : '');
      var msg = backdrop.querySelector('#bb-fb-msg');
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
        root.navigator.clipboard.writeText(md).then(function () { msg.textContent = 'Copied report to clipboard.'; }).catch(function () { msg.textContent = 'Copy failed.'; });
      } else {
        msg.textContent = 'Clipboard unavailable.';
      }
    });

    document.body.appendChild(backdrop);
    return backdrop;
  }

  function open(opts) {
    var b = buildModal();
    var d = diag();
    var game = (opts && opts.game) || (d && d.detectGame()) || 'platform';
    b.querySelector('#bb-fb-game').value = game;
    if (opts && opts.type) b.querySelector('#bb-fb-type').value = opts.type;
    b.querySelector('#bb-fb-msg').textContent = '';
    b.hidden = false;
  }

  function close() {
    if (backdrop) backdrop.hidden = true;
  }

  function mountHubLinks() {
    if (typeof document === 'undefined' || !document.body) return;
    var p = (root.location && root.location.pathname) || '/';
    if (p !== '/' && p !== '/index.html') return;
    var credit = document.querySelector('.bb-credit');
    if (!credit || document.getElementById('bb-site-footer') || document.querySelector('.bb-fb-fab-row')) return;
    var row = document.createElement('div');
    row.className = 'bb-fb-fab-row';
    var fbBtn = document.createElement('button');
    fbBtn.type = 'button';
    fbBtn.className = 'bb-fb-link';
    fbBtn.textContent = 'Feedback';
    fbBtn.addEventListener('click', function () { open({ game: 'platform' }); });
    var clLink = document.createElement('a');
    clLink.className = 'bb-fb-link';
    clLink.href = 'changelog/';
    clLink.textContent = 'Changelog';
    row.appendChild(fbBtn);
    row.appendChild(clLink);
    credit.parentNode.insertBefore(row, credit);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountHubLinks, { once: true });
    else mountHubLinks();
  }

  root.BB = root.BB || {};
  root.BB.feedback = { open: open, close: close };
})(typeof globalThis !== 'undefined' ? globalThis : window);
