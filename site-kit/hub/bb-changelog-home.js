/* Homepage Footer Version Sync & Dismissible Update Pop-up for Big Brain Arcade.
 * Fetches fresh changelog/changelog.json on every page load/refresh.
 * Author: AMFI-Disable (changelog infrastructure).
 */
(function (root) {
  'use strict';

  var SEEN_KEY = 'bb.seen.version';
  var SEEN_BUILD_KEY = 'bb.seen.build';
  var loadedBuildId = '';
  var toastEl = null;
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
    if (loadedBuildId) {
      try { root.localStorage.setItem(SEEN_BUILD_KEY, loadedBuildId); } catch (e) {}
    }
  }

  function showUpdateToast(newVer) {
    if (toastEl) return;
    var el = document.createElement('div');
    el.className = 'bb-upd-toast';
    el.setAttribute('role', 'status');
    var en = currentLang() === 'en';
    el.innerHTML =
      '<span class="bb-upd-toast-txt">' + esc(en ? 'Update available' : '发现新版本') + (newVer ? ' <b>' + esc(formatVer(newVer)) + '</b>' : '') + '</span>' +
      '<button type="button" class="bb-upd-toast-go">' + esc(en ? 'Refresh' : '刷新更新') + '</button>' +
      '<button type="button" class="bb-upd-toast-x" aria-label="Close">&times;</button>';
    el.querySelector('.bb-upd-toast-go').addEventListener('click', function () {
      var done = function () { root.location.reload(); };
      if (root.navigator && root.navigator.serviceWorker && typeof root.navigator.serviceWorker.getRegistrations === 'function') {
        root.navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.update().catch(function () {}); }));
        }).then(done, done);
      } else {
        done();
      }
    });
    el.querySelector('.bb-upd-toast-x').addEventListener('click', function () {
      if (el.parentNode) el.parentNode.removeChild(el);
      toastEl = null;
    });
    document.body.appendChild(el);
    toastEl = el;
  }

  var checkingBuild = false;
  function checkBuildUpdate(isInitial) {
    if (checkingBuild) return;
    checkingBuild = true;
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (info) {
        if (!info || !info.buildId) return;
        if (isInitial || !loadedBuildId) {
          loadedBuildId = String(info.buildId);
          return;
        }
        if (String(info.buildId) !== loadedBuildId) {
          showUpdateToast(info.version);
        }
      })
      .catch(function () {})
      .then(function () { checkingBuild = false; });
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
      '<div class="bb-upd-card" data-bb-dismissible="1">' +
        '<div class="bb-upd-head">' +
          '<div class="bb-upd-head-txt">' +
            '<h2 id="bb-upd-title" class="bb-upd-title">Big Brain Arcade v1.1.0</h2>' +
            '<time class="bb-upd-date" id="bb-upd-date"></time>' +
          '</div>' +
          '<button type="button" class="bb-upd-x" id="bb-upd-x" aria-label="Close">&times;</button>' +
        '</div>' +
        '<div class="bb-upd-body" id="bb-upd-body"></div>' +
        '<div class="bb-upd-foot">' +
          '<a class="bb-upd-history" id="bb-upd-history" href="changelog/#history">Changelog History</a>' +
          '<button type="button" class="bb-upd-ok" id="bb-upd-ok">Got It</button>' +
        '</div>' +
      '</div>';

    var cardEl = el.querySelector('.bb-upd-card');
    if (root.BB && root.BB.ui && typeof root.BB.ui.wireDismiss === 'function') {
      root.BB.ui.wireDismiss(el, cardEl, closeModal);
    } else {
      el.addEventListener('click', function (ev) {
        if (ev.target === el) closeModal();
      });
      el.querySelector('#bb-upd-x').addEventListener('click', closeModal);
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && modalEl && !modalEl.hidden) closeModal();
      });
    }
    el.querySelector('#bb-upd-ok').addEventListener('click', closeModal);
    document.body.appendChild(el);
    modalEl = el;
    return el;
  }

  function currentLang() {
    return (root.BB && root.BB.prefs && root.BB.prefs.get('lang') === 'en') ? 'en' : 'zh';
  }

  function applyLang() {
    var en = currentLang() === 'en';
    var ft = document.getElementById('bb-site-footer');
    if (ft) {
      var hGames = ft.querySelector('[data-i18n="games"]');
      var hRel = ft.querySelector('[data-i18n="releases"]');
      var hCom = ft.querySelector('[data-i18n="community"]');
      var aRel = ft.querySelector('[data-i18n="rel_link"]');
      var aHis = ft.querySelector('[data-i18n="history_link"]');
      var bWnLbl = ft.querySelector('[data-i18n="whatsnew"]');
      var bWn = document.getElementById('bb-ft-whatsnew');
      var bSt = document.getElementById('bb-ft-stats');
      var bFb = document.getElementById('bb-ft-feedback');
      var bLang = document.getElementById('bb-ft-lang');
      if (hGames) hGames.textContent = en ? 'Games' : '游戏';
      if (hRel) hRel.textContent = en ? 'Releases' : '版本';
      if (hCom) hCom.textContent = en ? 'Community' : '社区';
      if (aRel) aRel.textContent = en ? 'Releases' : '版本发布';
      if (aHis) aHis.textContent = en ? 'Changelog History' : '更新日志';
      if (bWnLbl) bWnLbl.textContent = en ? "What's New" : '本次更新';
      else if (bWn) bWn.textContent = en ? "What's New" : '本次更新';
      if (bSt) bSt.textContent = en ? 'Player Stats' : '玩家统计';
      if (bFb) bFb.textContent = en ? 'Feedback' : '反馈';
      if (bLang) bLang.textContent = en ? '中文' : 'EN';
    }
    if (modalEl) {
      var hLink = modalEl.querySelector('#bb-upd-history');
      var okBtn = modalEl.querySelector('#bb-upd-ok');
      if (hLink) hLink.textContent = en ? 'Changelog History' : '查看更新日志';
      if (okBtn) okBtn.textContent = en ? 'Got It' : '知道了';
    }
  }

  function openModal() {
    if (!latestRelease || !latestData) return;
    var el = ensureModal();
    var ver = formatVer(latestRelease.version);
    el.querySelector('#bb-upd-title').textContent = 'Big Brain Arcade ' + ver;
    el.querySelector('#bb-upd-date').textContent = latestRelease.date || '';

    // Merge all unseen releases (up to latest) without duplicate entries
    var seenVer = readSeen();
    var unseen = [];
    var allRels = (latestData && Array.isArray(latestData.releases)) ? latestData.releases : [latestRelease];
    for (var ri = 0; ri < allRels.length; ri++) {
      var rItem = allRels[ri];
      if (!rItem) continue;
      if (seenVer && rItem.version === seenVer && unseen.length > 0) break;
      unseen.push(rItem);
      if (!seenVer || rItem.version === seenVer) break;
    }
    var seenText = {};
    var items = [];
    unseen.forEach(function (rObj) {
      Object.keys(CAT_LABELS).forEach(function (cat) {
        ((rObj.sections && rObj.sections[cat]) || []).forEach(function (it) {
          var key = String(it.text || '').trim();
          if (!key || seenText[key]) return;
          seenText[key] = true;
          items.push({ cat: cat, game: it.game || rObj.game || 'platform', text: it.text, contributors: it.contributors || [] });
        });
      });
    });

    var highlights = items.slice(0, 10).map(function (it) {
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
    applyLang();
    el.hidden = false;
  }

  function wireFooter() {
    var stBtn = document.getElementById('bb-ft-stats');
    if (stBtn && !stBtn._bbWired) {
      stBtn._bbWired = true;
      stBtn.addEventListener('click', function () {
        var ft = document.getElementById('bb-site-footer');
        if (ft && ft.open) ft.open = false;
        if (root.BB && root.BB.eco && typeof root.BB.eco.openStats === 'function') {
          root.BB.eco.openStats('overview');
        }
      });
    }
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
    var langBtn = document.getElementById('bb-ft-lang');
    if (langBtn && !langBtn._bbWired) {
      langBtn._bbWired = true;
      langBtn.addEventListener('click', function () {
        var next = currentLang() === 'en' ? 'zh' : 'en';
        if (root.BB && root.BB.prefs && typeof root.BB.prefs.set === 'function') {
          root.BB.prefs.set('lang', next);
        }
        applyLang();
      });
    }
    applyLang();
    if (root.BB && root.BB.prefs && typeof root.BB.prefs.onChange === 'function') {
      root.BB.prefs.onChange(function (k) { if (k === 'lang') applyLang(); });
    }
  }

  function init() {
    wireFooter();
    if (!document.getElementById('bb-site-footer')) return;

    checkBuildUpdate(true);
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') checkBuildUpdate(false);
      });
    }

    fetch('changelog/changelog.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var rel = data && data.releases && data.releases[0];
        if (!rel) return;
        latestData = data;
        latestRelease = rel;
        var ver = formatVer(rel.version);
        var verEl = document.getElementById('bb-ft-ver');
        if (verEl) {
          verEl.textContent = ver;
          verEl.setAttribute('aria-label', 'Big Brain Arcade ' + ver);
        }
        if (readSeen() !== rel.version) {
          openModal();
        }
      })
      .catch(function () {});
  }

  root.BB = root.BB || {};
  root.BB.changelog = { openLatest: openModal, checkUpdate: function () { checkBuildUpdate(false); } };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
