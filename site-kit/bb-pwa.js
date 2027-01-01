/* Shared Native iOS PWA Runtime for Big Brain Arcade.
 * - Detects Standalone Home Screen mode and requests persistent storage.
 * - Guards left-edge swipe back gestures during active gameplay.
 * - Persists last game route for native-like session resume on the Hub.
 * - Provides smooth cross-page fade curtain, app lifecycle events,
 *   dynamic theme-color updates, and non-intrusive SW update banner.
 */
(function (root) {
  'use strict';

  var ROUTE_KEY = 'bb_last_route_v1';
  var EXPLICIT_HUB_KEY = 'bb_explicit_hub';
  var RESUME_WINDOW_MS = 30 * 60 * 1000;
  var GAMES = [
    { prefix: '/changming/', label: '长明 · ChangMing' },
    { prefix: '/zhapiville/', label: '扎啤小镇 · ZhapiVille' },
    { prefix: '/faceoff/', label: '对枪 · FaceOff' },
    { prefix: '/bladeshadow/', label: '刃影 · BladeShadow' }
  ];

  function isStandalone() {
    try {
      return !!(
        (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) ||
        (root.navigator && root.navigator.standalone === true)
      );
    } catch (e) {
      return false;
    }
  }

  function matchGame(pathname) {
    var p = String(pathname || '');
    for (var i = 0; i < GAMES.length; i++) {
      if (p.indexOf(GAMES[i].prefix) === 0 || p === GAMES[i].prefix.slice(0, -1)) {
        return GAMES[i];
      }
    }
    return null;
  }

  function isHub(pathname) {
    var p = String(pathname || '');
    return p === '/' || p === '/index.html';
  }

  function saveLastRoute(game) {
    if (!game) return;
    try {
      root.localStorage.setItem(ROUTE_KEY, JSON.stringify({
        path: game.prefix,
        label: game.label,
        at: Date.now()
      }));
      root.sessionStorage.removeItem(EXPLICIT_HUB_KEY);
    } catch (e) { /* storage unavailable */ }
  }

  function loadLastRoute() {
    try {
      var raw = root.localStorage.getItem(ROUTE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.path || !data.at) return null;
      if (Date.now() - data.at > RESUME_WINDOW_MS) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function clearLastRoute() {
    try { root.localStorage.removeItem(ROUTE_KEY); } catch (e) {}
  }

  function setThemeColor(color) {
    if (typeof document === 'undefined' || !color) return;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', color);
  }

  // Mark standalone mode & request durable storage
  var standalone = isStandalone();
  if (typeof document !== 'undefined' && document.documentElement) {
    if (standalone) document.documentElement.classList.add('bb-standalone');
  }
  if (standalone && root.navigator && root.navigator.storage && typeof root.navigator.storage.persist === 'function') {
    root.navigator.storage.persist().catch(function () {});
  }

  var pathname = (root.location && root.location.pathname) || '/';
  var activeGame = matchGame(pathname);

  if (activeGame) {
    saveLastRoute(activeGame);
    root.addEventListener('pagehide', function () { saveLastRoute(activeGame); });

    // Edge-swipe back guard during gameplay (avoid accidental iOS back navigation)
    document.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      var x = e.touches[0].clientX;
      if (x > 22) return;
      var t = e.target;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (t && t.closest && t.closest('a, button, .ov, .sheet, .bb-panel')) return;
      e.preventDefault();
    }, { passive: false });
  }

  // Mark explicit return to Hub so we don't nag with "Continue" immediately
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (a.id === 'bb-portal-link' || href === '../' || href === '/' || href === '../index.html') {
      try { root.sessionStorage.setItem(EXPLICIT_HUB_KEY, '1'); } catch (err) {}
    }
  }, true);

  // Lifecycle pause / resume events for games & Web Audio
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (activeGame) saveLastRoute(activeGame);
      root.dispatchEvent(new CustomEvent('bb:app-pause'));
    } else {
      root.dispatchEvent(new CustomEvent('bb:app-resume'));
    }
  });

  // Smooth cross-page fade curtain
  var curtain = null;
  function getCurtain() {
    if (curtain) return curtain;
    curtain = document.createElement('div');
    curtain.className = 'bb-pwa-curtain';
    curtain.setAttribute('aria-hidden', 'true');
    if (document.body) document.body.appendChild(curtain);
    return curtain;
  }
  root.addEventListener('pageshow', function () {
    if (curtain) curtain.classList.remove('on');
  });
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    if (a.hasAttribute('download')) return;
    var target = a.getAttribute('target');
    if (target && target !== '_self') return;
    var raw = a.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(raw)) return;
    var url;
    try { url = new URL(a.href, root.location.href); } catch (err) { return; }
    if (url.origin !== root.location.origin) return;
    if (url.pathname === root.location.pathname && url.search === root.location.search) return;
    e.preventDefault();
    var c = getCurtain();
    c.classList.add('on');
    setTimeout(function () { root.location.href = url.href; }, 110);
  });

  // Hub-only: Resume pill + SW update banner
  function mountHubFeatures() {
    if (!isHub(pathname) || !document.body) return;

    var explicit = false;
    try { explicit = root.sessionStorage.getItem(EXPLICIT_HUB_KEY) === '1'; } catch (e) {}
    var ecoResume = document.querySelector('.bb-resume');
    var signedIn = !!(root.BB && root.BB.auth && root.BB.auth.status === 'in');
    var ecoVisible = !!(ecoResume && !ecoResume.hidden) || signedIn;
    var last = (!explicit && !ecoVisible) ? loadLastRoute() : null;
    if (last && !document.querySelector('.bb-pwa-resume')) {
      var pill = document.createElement('div');
      pill.className = 'bb-pwa-resume';
      pill.setAttribute('role', 'status');
      var go = document.createElement('button');
      go.type = 'button';
      go.className = 'bb-pwa-resume-go';
      var isEn = root.BB && root.BB.prefs && root.BB.prefs.get('lang') === 'en';
      go.textContent = (isEn ? 'Continue ' : '继续 ') + last.label;
      go.addEventListener('click', function () {
        getCurtain().classList.add('on');
        setTimeout(function () { root.location.href = last.path; }, 90);
      });
      var close = document.createElement('button');
      close.type = 'button';
      close.className = 'bb-pwa-resume-x';
      close.setAttribute('aria-label', isEn ? 'Close' : '关闭');
      close.textContent = '×';
      close.addEventListener('click', function () {
        clearLastRoute();
        pill.remove();
      });
      pill.appendChild(go);
      pill.appendChild(close);
      document.body.appendChild(pill);
    }
    if (root.BB && root.BB.auth && typeof root.BB.auth.on === 'function') {
      root.BB.auth.on(function () {
        if (root.BB.auth.status === 'in') {
          var existing = document.querySelector('.bb-pwa-resume');
          if (existing) existing.remove();
        }
      });
    }

    if (root.navigator && 'serviceWorker' in root.navigator) {
      root.navigator.serviceWorker.getRegistration().then(function (reg) {
        if (!reg) return;
        function showUpdate() {
          if (document.querySelector('.bb-pwa-update')) return;
          var bar = document.createElement('div');
          bar.className = 'bb-pwa-update';
          bar.setAttribute('role', 'status');
          var isEn = root.BB && root.BB.prefs && root.BB.prefs.get('lang') === 'en';
          var txt = document.createElement('span');
          txt.textContent = isEn ? 'Update available' : '有新版本可用';
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'bb-pwa-update-go';
          btn.textContent = isEn ? 'Reload' : '更新';
          btn.addEventListener('click', function () { root.location.reload(); });
          bar.appendChild(txt);
          bar.appendChild(btn);
          document.body.appendChild(bar);
        }
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && root.navigator.serviceWorker.controller) showUpdate();
          });
        });
      }).catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountHubFeatures, { once: true });
  else mountHubFeatures();

  // Shared swipe-down-to-dismiss for modals/sheets when scrolled to top
  var swipeStart = null;
  document.addEventListener('touchstart', function (e) {
    if (!e.touches || e.touches.length !== 1) { swipeStart = null; return; }
    var panel = e.target && e.target.closest && e.target.closest('[data-bb-dismissible], .sheet, .tn-panel, .bb-panel, .fm-box, .bb-upd-card, .bb-fb-card, .bb-dev-modal, .bb-eco-dlg');
    if (!panel || panel.scrollTop > 2) { swipeStart = null; return; }
    var t = e.touches[0];
    swipeStart = { panel: panel, x: t.clientX, y: t.clientY, at: Date.now() };
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!swipeStart || !e.changedTouches || !e.changedTouches.length) { swipeStart = null; return; }
    var t = e.changedTouches[0];
    var dx = t.clientX - swipeStart.x;
    var dy = t.clientY - swipeStart.y;
    var dt = Date.now() - swipeStart.at;
    var panel = swipeStart.panel;
    swipeStart = null;
    if (dt < 500 && dy > 75 && Math.abs(dy) > Math.abs(dx) * 1.6 && panel.scrollTop <= 2) {
      var closeBtn = panel.querySelector('[data-bb-close], .x, .tn-close, .bb-fb-x, .bb-upd-x, .bb-dev-close, .bb-eco-x, [data-close], [aria-label*="关闭"], [aria-label*="Close"]');
      if (closeBtn && typeof closeBtn.click === 'function') closeBtn.click();
    }
  }, { passive: true });

  root.BB = root.BB || {};
  root.BB.pwa = {
    isStandalone: isStandalone,
    setThemeColor: setThemeColor,
    lastRoute: loadLastRoute,
    clearLastRoute: clearLastRoute
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
