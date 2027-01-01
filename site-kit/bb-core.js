/* Shared Cross-Device Core Runtime for Big Brain Arcade.
 * Author: AMFI-Disable (unified desktop & mobile architecture).
 * Provides:
 *   - BB.env: reactive input modality, viewport tier, standalone PWA, reduced motion (no UA sniffing).
 *   - BB.prefs: shared cross-game preferences (lang, masterMute, reducedMotion, haptics, theme).
 *   - BB.gestures: unified multi-tap/click binding and haptic feedback helper.
 *   - BB.shell: unified Return-to-Arcade and #bb-portal-link contract.
 */
(function (root) {
  'use strict';

  var PREFS_KEY = 'bb.prefs.v1';
  var EXPLICIT_HUB_KEY = 'bb_explicit_hub';
  var DEFAULT_PREFS = {
    lang: 'zh',
    masterMute: false,
    reducedMotion: 'system',
    haptics: true,
    theme: 'arcade'
  };

  function getLS() {
    try { return root.localStorage || null; } catch (e) { return null; }
  }
  function getSS() {
    try { return root.sessionStorage || null; } catch (e) { return null; }
  }
  function queryParam(name) {
    try {
      var s = (root.location && root.location.search) || '';
      if (!s) return null;
      return new URLSearchParams(s).get(name);
    } catch (e) { return null; }
  }
  function mm(q) {
    try { return !!(root.matchMedia && root.matchMedia(q).matches); } catch (e) { return false; }
  }
  function docEl() {
    return (typeof document !== 'undefined' && document.documentElement) || null;
  }

  /* ------------------------------------------------------------ BB.prefs */
  var prefListeners = [];
  var prefs = loadPrefs();

  function loadPrefs() {
    var out = Object.assign({}, DEFAULT_PREFS);
    var ls = getLS();
    if (!ls) return out;
    try {
      var raw = ls.getItem(PREFS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.lang === 'en' || parsed.lang === 'zh') out.lang = parsed.lang;
          if (typeof parsed.masterMute === 'boolean') out.masterMute = parsed.masterMute;
          if (parsed.reducedMotion === 'system' || parsed.reducedMotion === 'on' || parsed.reducedMotion === 'off') out.reducedMotion = parsed.reducedMotion;
          if (typeof parsed.haptics === 'boolean') out.haptics = parsed.haptics;
          if (typeof parsed.theme === 'string' && parsed.theme) out.theme = parsed.theme;
        }
      } else {
        // Seed lang from existing game preference if already set
        var ry = ls.getItem('renying-lang');
        if (ry === 'en' || ry === 'zh') out.lang = ry;
        else {
          var fo = JSON.parse(ls.getItem('faceoff.settings.v1') || 'null');
          if (fo && (fo.lang === 'en' || fo.lang === 'zh')) out.lang = fo.lang;
        }
      }
    } catch (e) { /* ignore malformed storage */ }
    return out;
  }

  function mirrorLangToGames(lang) {
    var ls = getLS();
    if (!ls || (lang !== 'en' && lang !== 'zh')) return;
    try { ls.setItem('renying-lang', lang); } catch (e) {}
    try {
      var fo = JSON.parse(ls.getItem('faceoff.settings.v1') || '{}');
      if (!fo || typeof fo !== 'object') fo = {};
      fo.lang = lang;
      ls.setItem('faceoff.settings.v1', JSON.stringify(fo));
    } catch (e) {}
  }

  function savePrefs() {
    var ls = getLS();
    if (!ls) return;
    try { ls.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  function getPref(key) {
    return key == null ? Object.assign({}, prefs) : prefs[key];
  }

  function setPref(key, val) {
    if (!key || !(key in DEFAULT_PREFS)) return prefs[key];
    if (key === 'lang') {
      if (val !== 'en' && val !== 'zh') return prefs.lang;
      prefs.lang = val;
      mirrorLangToGames(val);
    } else if (key === 'reducedMotion') {
      if (val !== 'system' && val !== 'on' && val !== 'off') return prefs.reducedMotion;
      prefs.reducedMotion = val;
    } else if (key === 'masterMute' || key === 'haptics') {
      prefs[key] = !!val;
    } else if (key === 'theme') {
      prefs.theme = String(val || 'arcade');
    }
    savePrefs();
    syncAttrs();
    emitEnv();
    for (var i = 0; i < prefListeners.length; i++) {
      try { prefListeners[i](key, prefs[key], Object.assign({}, prefs)); } catch (e) {}
    }
    try {
      root.dispatchEvent(new CustomEvent('bb:prefs-change', { detail: { key: key, value: prefs[key], prefs: Object.assign({}, prefs) } }));
    } catch (e) {}
    return prefs[key];
  }

  function onPrefsChange(fn) {
    if (typeof fn === 'function') prefListeners.push(fn);
    return function () {
      var idx = prefListeners.indexOf(fn);
      if (idx >= 0) prefListeners.splice(idx, 1);
    };
  }

  /* ------------------------------------------------------------ BB.env */
  var envListeners = [];
  var touchOverride = queryParam('touch');
  var initialInput = touchOverride === '0' ? 'mouse' : (touchOverride !== null ? 'touch' : (mm('(pointer: coarse)') ? 'touch' : 'mouse'));
  var currentInput = initialInput;
  var currentViewport = computeViewport();

  function computeViewport() {
    var w = (typeof root.innerWidth === 'number' && root.innerWidth > 0) ? root.innerWidth : 1024;
    if (w <= 680) return 'compact';
    if (w <= 1024) return 'regular';
    return 'wide';
  }

  function isStandalone() {
    return !!(mm('(display-mode: standalone)') || (root.navigator && root.navigator.standalone === true));
  }

  function isReducedMotion() {
    if (prefs.reducedMotion === 'on') return true;
    if (prefs.reducedMotion === 'off') return false;
    return mm('(prefers-reduced-motion: reduce)');
  }

  function isTouch() {
    if (touchOverride === '0') return false;
    if (touchOverride !== null) return true;
    return currentInput === 'touch';
  }

  function getEnv() {
    return {
      input: currentInput,
      viewport: currentViewport,
      standalone: isStandalone(),
      reducedMotion: isReducedMotion(),
      touch: isTouch()
    };
  }

  function syncAttrs() {
    var el = docEl();
    if (!el || typeof el.setAttribute !== 'function') return;
    el.setAttribute('data-bb-input', currentInput);
    el.setAttribute('data-bb-viewport', currentViewport);
    el.setAttribute('data-bb-standalone', isStandalone() ? 'true' : 'false');
    el.setAttribute('data-bb-motion', isReducedMotion() ? 'reduce' : 'normal');
    if (prefs.theme && prefs.theme !== 'arcade') el.setAttribute('data-bb-theme', prefs.theme);
    else if (el.hasAttribute && el.hasAttribute('data-bb-theme')) el.removeAttribute('data-bb-theme');
  }

  function emitEnv() {
    var snap = getEnv();
    for (var i = 0; i < envListeners.length; i++) {
      try { envListeners[i](snap); } catch (e) {}
    }
    try {
      root.dispatchEvent(new CustomEvent('bb:env-change', { detail: snap }));
    } catch (e) {}
  }

  function setInput(next) {
    if (touchOverride === '0' && next === 'touch') return;
    if (touchOverride !== null && touchOverride !== '0' && next !== 'touch') return;
    if (next === currentInput) return;
    currentInput = next;
    syncAttrs();
    emitEnv();
  }

  function onEnvChange(fn) {
    if (typeof fn === 'function') envListeners.push(fn);
    return function () {
      var idx = envListeners.indexOf(fn);
      if (idx >= 0) envListeners.splice(idx, 1);
    };
  }

  try {
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('pointerdown', function (e) {
        if (!e || !e.pointerType) return;
        if (e.pointerType === 'touch') setInput('touch');
        else if (e.pointerType === 'mouse' || e.pointerType === 'pen') setInput('mouse');
      }, true);
      root.addEventListener('keydown', function (e) {
        if (!e || e.metaKey || e.ctrlKey || e.altKey) return;
        if (currentInput === 'touch' && e.key && e.key.length === 1) return;
        if (e.key === 'Tab' || /^Arrow/.test(e.key || '') || e.key === 'Escape') {
          setInput('keyboard');
        }
      }, true);
      root.addEventListener('resize', function () {
        var next = computeViewport();
        if (next !== currentViewport) {
          currentViewport = next;
          syncAttrs();
          emitEnv();
        }
      });
    }
  } catch (e) { /* non-browser test env */ }

  syncAttrs();

  /* ------------------------------------------------------------ BB.gestures */
  function bindMultiTap(target, opts) {
    if (typeof document === 'undefined' || !target) return function () {};
    var o = opts || {};
    var need = Math.max(1, parseInt(o.count, 10) || 5);
    var hits = 0;
    var handler = function (ev) {
      var t = ev && ev.target;
      var matched = false;
      if (typeof target === 'string') matched = !!(t && typeof t.closest === 'function' && t.closest(target));
      else matched = (t === target || (target.contains && target.contains(t)));
      if (!matched) return;
      if (typeof o.shouldCount === 'function' && !o.shouldCount(ev)) return;
      hits++;
      if (hits >= need) {
        hits = 0;
        if (typeof o.onTrigger === 'function') o.onTrigger(ev);
      }
    };
    document.addEventListener('click', handler);
    return function () { document.removeEventListener('click', handler); };
  }

  function haptic(ms) {
    if (!prefs.haptics) return;
    try {
      if (root.navigator && typeof root.navigator.vibrate === 'function') {
        root.navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  /* ------------------------------------------------------------ BB.shell */
  function isOnArcade() {
    var h = (root.location && root.location.hostname) || '';
    if (root.BB && root.BB.auth) return true;
    return /(^|\.)bbarcade\.fun$/i.test(h);
  }

  function returnToArcade(fallbackUrl) {
    var ss = getSS();
    try { if (ss) ss.setItem(EXPLICIT_HUB_KEY, '1'); } catch (e) {}
    var dest = isOnArcade() ? '../' : (fallbackUrl || 'https://bbarcade.fun/');
    try {
      if (root.location) root.location.href = dest;
    } catch (e) {}
    return dest;
  }

  function syncPortalLink(el, slug) {
    if (!el) return;
    try {
      if (root.location && root.location.protocol === 'file:') {
        el.style.display = 'none';
        return;
      }
    } catch (e) {}
    if (isOnArcade()) {
      el.href = '../';
      el.target = '_self';
      if (typeof el.removeAttribute === 'function') el.removeAttribute('rel');
      el.textContent = '\u2190 Big Brain Arcade';
      if (!el._bbHubWired && typeof el.addEventListener === 'function') {
        el._bbHubWired = true;
        el.addEventListener('click', function () {
          var ss = getSS();
          try { if (ss) ss.setItem(EXPLICIT_HUB_KEY, '1'); } catch (err) {}
        });
      }
    } else {
      el.href = 'https://bbarcade.fun/' + (slug ? String(slug).replace(/^\/+|\/+$/g, '') + '/' : '');
      el.target = '_blank';
      if (typeof el.setAttribute === 'function') el.setAttribute('rel', 'noopener');
      el.textContent = 'Big Brain Arcade';
    }
  }

  root.BB = root.BB || {};
  root.BB.env = {
    get: getEnv,
    isTouch: isTouch,
    isStandalone: isStandalone,
    isReducedMotion: isReducedMotion,
    onChange: onEnvChange
  };
  root.BB.prefs = {
    get: getPref,
    set: setPref,
    all: function () { return Object.assign({}, prefs); },
    onChange: onPrefsChange
  };
  root.BB.gestures = {
    bindMultiTap: bindMultiTap,
    haptic: haptic
  };
  root.BB.shell = {
    isOnArcade: isOnArcade,
    returnToArcade: returnToArcade,
    syncPortalLink: syncPortalLink
  };

  try {
    root.dispatchEvent(new CustomEvent('bb:core-ready'));
  } catch (e) {}
})(typeof globalThis !== 'undefined' ? globalThis : window);
