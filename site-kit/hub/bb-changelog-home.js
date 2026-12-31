/* Homepage Footer Version Sync & Dismissible Update Pop-up for Big Brain Arcade.
 * Fetches fresh changelog/changelog.json on every page load/refresh.
 * Author: AMFI-Disable (changelog infrastructure).
 */
(function (root) {
  'use strict';

  var SEEN_KEY = 'bb.seen.version';
  var CAT_LABELS = {
    features: 'New Features',
    improvements: 'Improvements',
    fixes: 'Bug Fixes',
    technical: 'Technical'
  };

  var latestRelease = null;
  var latestData = null;
  var modalEl = null;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function formatVer(v) {
    var s = String(v || 'v1.0.0').trim();
    if (!s) return 'v1.0.0';
    return 'v' + s.replace(/^[vV]+/, '');
  }

  function gameLabel(games, id) {
    for (var i = 0; i < (games || []).length; i++) {
      if (games[i].id === id) return games[i].label;
    }
    return id || 'Platform';
  }

  function contribChips(contributors, names) {
    return (names || []).map(function (name) {
      var info = (contributors && contributors[name]) || { color: '#cbd5e1' };
      return '<span class="bb-upd-chip" style="color:' + esc(info.color) + '">' + esc(name) + '</span>';
    }).join('');
  }

  function readSeen() {
    try { return root.localStorage.getItem(SEEN_KEY) || ''; } catch (e) { return ''; }
  }

  function writeSeen(ver) {
    try { root.localStorage.setItem(SEEN_KEY, ver); } catch (e) {}
  }

  function closeModal() {
    if (modalEl) modalEl.hidden = true;
    if (latestRelease && latestRelease.version) {
      writeSeen(latestRelease.version);
    }
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    var el = document.createElement('div');
    el.id = 'bb-update-modal';
    el.className = 'bb-upd-backdrop';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'bb-upd-title');
    el.innerHTML =
      '<div class="bb-upd-card">' +
        '<div class="bb-upd-head">' +
          '<div class="bb-upd-head-txt">' +
            '<h2 id="bb-upd-title" class="bb-upd-title">Big Brain Arcade v1.0.0</h2>' +
            '<time class="bb-upd-date" id="bb-upd-date"></time>' +
          '</div>' +
          '<button type="button" class="bb-upd-x" id="bb-upd-x" aria-label="Close">&times;</button>' +
        '</div>' +
        '<div class="bb-upd-body" id="bb-upd-body"></div>' +
        '<div class="bb-upd-foot">' +
          '<a class="bb-upd-history" href="changelog/#history">Changelog History</a>' +
          '<button type="button" class="bb-upd-ok" id="bb-upd-ok">Got It</button>' +
        '</div>' +
      '</div>';

    el.addEventListener('click', function (ev) {
      if (ev.target === el) closeModal();
    });
    el.querySelector('#bb-upd-x').addEventListener('click', closeModal);
    el.querySelector('#bb-upd-ok').addEventListener('click', closeModal);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && modalEl && !modalEl.hidden) closeModal();
    });
    document.body.appendChild(el);
    modalEl = el;
    return el;
  }

  function openModal() {
    if (!latestRelease || !latestData) return;
    var el = ensureModal();
    var ver = formatVer(latestRelease.version);
    el.querySelector('#bb-upd-title').textContent = 'Big Brain Arcade ' + ver;
    el.querySelector('#bb-upd-date').textContent = latestRelease.date || '';

    var items = [];
    Object.keys(CAT_LABELS).forEach(function (cat) {
      ((latestRelease.sections && latestRelease.sections[cat]) || []).forEach(function (it) {
        items.push({ cat: cat, game: it.game || latestRelease.game || 'platform', text: it.text, contributors: it.contributors || [] });
      });
    });

    var highlights = items.slice(0, 6).map(function (it) {
      return '<li class="bb-upd-item">' +
        '<div class="bb-upd-item-meta">' +
          '<span class="bb-upd-tag">' + esc(gameLabel(latestData.games, it.game)) + '</span>' +
          '<span class="bb-upd-cat ' + esc(it.cat) + '">' + esc(CAT_LABELS[it.cat]) + '</span>' +
        '</div>' +
        '<p class="bb-upd-item-text">' + esc(it.text) + '</p>' +
        (it.contributors.length ? '<div class="bb-upd-contribs">' + contribChips(latestData.contributors, it.contributors) + '</div>' : '') +
      '</li>';
    }).join('');

    var body = '';
    if (latestRelease.summary) {
      body += '<p class="bb-upd-summary">' + esc(latestRelease.summary) + '</p>';
    }
    if (highlights) {
      body += '<ul class="bb-upd-list">' + highlights + '</ul>';
    }
    el.querySelector('#bb-upd-body').innerHTML = body;
    el.hidden = false;
  }

  function wireFooter() {
    var fbBtn = document.getElementById('bb-ft-feedback');
    if (fbBtn && !fbBtn._bbWired) {
      fbBtn._bbWired = true;
      fbBtn.addEventListener('click', function () {
        if (root.BB && root.BB.feedback && typeof root.BB.feedback.open === 'function') {
          root.BB.feedback.open({ game: 'platform' });
        }
      });
    }
    var wnBtn = document.getElementById('bb-ft-whatsnew');
    if (wnBtn && !wnBtn._bbWired) {
      wnBtn._bbWired = true;
      wnBtn.addEventListener('click', function () {
        if (latestRelease) openModal();
        else root.location.href = 'changelog/';
      });
    }
  }

  function init() {
    wireFooter();
    if (!document.getElementById('bb-site-footer')) return;

    fetch('changelog/changelog.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var rel = data && data.releases && data.releases[0];
        if (!rel) return;
        latestData = data;
        latestRelease = rel;
        var ver = formatVer(rel.version);
        var verEl = document.getElementById('bb-ft-ver');
        if (verEl) verEl.textContent = 'Big Brain Arcade ' + ver;
        if (readSeen() !== rel.version) {
          openModal();
        }
      })
      .catch(function () {});
  }

  root.BB = root.BB || {};
  root.BB.changelog = { openLatest: openModal };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
