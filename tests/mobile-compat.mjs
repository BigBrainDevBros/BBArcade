#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOS = path.resolve(ROOT, '..');

const read = (p) => fs.readFileSync(p, 'utf8');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

check('BBArcade site.webmanifest uses standalone display and theme_color', () => {
  const m = JSON.parse(read(path.join(ROOT, 'site-kit/icon/site.webmanifest')));
  assert.equal(m.display, 'standalone');
  assert.equal(m.theme_color, '#0b0c1a');
});

check('BBArcade build.mjs injects viewport-fit=cover and Apple PWA meta tags', () => {
  const s = read(path.join(ROOT, 'tools/build.mjs'));
  assert.ok(s.includes('viewport-fit=cover'));
  assert.ok(s.includes('apple-mobile-web-app-capable'));
  assert.ok(s.includes('apple-mobile-web-app-status-bar-style'));
});

check('BBArcade hub CSS uses safe-area-inset, dvh, and coarse-pointer targets', () => {
  for (const rel of ['site-kit/hub/bb-account.css', 'site-kit/hub/bb-eco-ui.css']) {
    const s = read(path.join(ROOT, rel));
    assert.ok(s.includes('env(safe-area-inset-'), `${rel} missing safe-area-inset`);
    assert.ok(s.includes('100dvh'), `${rel} missing 100dvh`);
    assert.ok(s.includes('pointer: coarse'), `${rel} missing pointer: coarse`);
  }
});

check('ZhapiVille has viewport-fit=cover, Apple PWA tags, safe-area-inset, dvh, and coarse-pointer targets', () => {
  const html = read(path.join(ROOT, 'games/zhapiville/index.html'));
  assert.ok(html.includes('viewport-fit=cover'));
  assert.ok(html.includes('apple-mobile-web-app-capable'));
  assert.ok(html.includes('apple-mobile-web-app-status-bar-style'));
  const style = read(path.join(ROOT, 'games/zhapiville/style.css'));
  assert.ok(style.includes('100dvh'));
  assert.ok(style.includes('env(safe-area-inset-'));
  const ui = read(path.join(ROOT, 'games/zhapiville/src/ui/ui.css'));
  assert.ok(ui.includes('env(safe-area-inset-'));
  assert.ok(ui.includes('pointer: coarse'));
  const gate = read(path.join(ROOT, 'site-kit/cozyville/gate.css'));
  assert.ok(gate.includes('100dvh'));
  assert.ok(gate.includes('env(safe-area-inset-'));
});

check('ChangMing has viewport-fit=cover, Apple PWA tags, safe-area-inset, dvh, and coarse-pointer targets', () => {
  const html = read(path.join(ROOT, 'games/changming/index.html'));
  assert.ok(html.includes('viewport-fit=cover'));
  assert.ok(html.includes('apple-mobile-web-app-capable'));
  assert.ok(html.includes('apple-mobile-web-app-status-bar-style'));
  const base = read(path.join(ROOT, 'games/changming/base.css'));
  assert.ok(base.includes('100dvh'));
  assert.ok(base.includes('env(safe-area-inset-'));
  assert.ok(base.includes('pointer: coarse'));
  const screens = read(path.join(ROOT, 'games/changming/screens.css'));
  assert.ok(screens.includes('env(safe-area-inset-'));
  const combat = read(path.join(ROOT, 'games/changming/combat.css'));
  assert.ok(combat.includes('env(safe-area-inset-'));
  const gate = read(path.join(ROOT, 'games/changming/gate.css'));
  assert.ok(gate.includes('env(safe-area-inset-'));
});

check('FaceOff Classic & Next have viewport-fit=cover, Apple PWA tags, safe-area-inset, dvh, and touch controls', () => {
  for (const rel of ['FaceOff/index.html', 'FaceOff/next/index.html', 'FaceOff/next/tools/template.html']) {
    const html = read(path.join(REPOS, rel));
    assert.ok(html.includes('viewport-fit=cover'), `${rel} missing viewport-fit=cover`);
    assert.ok(html.includes('apple-mobile-web-app-capable'), `${rel} missing apple-mobile-web-app-capable`);
    assert.ok(html.includes('apple-mobile-web-app-status-bar-style'), `${rel} missing status bar style`);
    assert.ok(html.includes('100dvh'), `${rel} missing 100dvh`);
  }
  assert.ok(read(path.join(REPOS, 'FaceOff/src/meta/touch.js')).includes('env(safe-area-inset-'));
  assert.ok(read(path.join(REPOS, 'FaceOff/src/meta/layout.js')).includes('pointer:coarse'));
  assert.ok(read(path.join(REPOS, 'FaceOff/next/src/client/touch.js')).includes('env(safe-area-inset-'));
  assert.ok(read(path.join(REPOS, 'FaceOff/next/src/menu/styles.js')).includes('env(safe-area-inset-'));
  assert.ok(read(path.join(REPOS, 'FaceOff/next/src/ui/theme.css.js')).includes('pointer:coarse'));
});

check('ChangMing combat uses dynamic --vh variable', () => {
  assert.ok(read(path.join(ROOT, 'games/changming/base.css')).includes('--vh: 1dvh'));
  assert.ok(read(path.join(ROOT, 'games/changming/combat.css')).includes('var(--vh)'));
});

check('BladeShadow has viewport-fit=cover, Apple PWA tags, safe-area-inset, dvh, and allows zoom', () => {
  const html = read(path.join(REPOS, 'BladeShadow/src/page.html'));
  assert.ok(html.includes('viewport-fit=cover'));
  assert.ok(!html.includes('user-scalable=no'));
  assert.ok(html.includes('apple-mobile-web-app-capable'));
  assert.ok(html.includes('apple-mobile-web-app-status-bar-style'));
  assert.ok(html.includes('env(safe-area-inset-'));
  const style = read(path.join(REPOS, 'BladeShadow/src/style.css'));
  assert.ok(style.includes('100dvh'));
  assert.ok(style.includes('env(safe-area-inset-'));
  const a11y = read(path.join(REPOS, 'BladeShadow/src/styles/86-accessibility-and-audio-captions.css'));
  assert.ok(a11y.includes('env(safe-area-inset-'));
  assert.ok(a11y.includes('touch-action: manipulation'));
});

check('BBArcade includes lightweight PWA Service Worker and BB.eco toast helpers', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'site-kit/sw.js')));
  const eco = read(path.join(ROOT, 'site-kit/bb-eco.js'));
  assert.ok(eco.includes('showToast'));
  assert.ok(eco.includes('getTitleLabel'));
  const build = read(path.join(ROOT, 'tools/build.mjs'));
  assert.ok(build.includes("done: 'apple-mobile-web-app-capable'"));
  assert.ok(build.includes("done: 'serviceWorker'"));
});

check('iOS Safari crash-prevention guards are present across hub and all games', () => {
  const build = read(path.join(ROOT, 'tools/build.mjs'));
  assert.ok(build.includes('bb-ios-safe-defs'));
  assert.ok(build.includes('bb-ios-safe-tex'));
  assert.ok(read(path.join(ROOT, 'site-kit/hub/bb-account.css')).includes('-webkit-touch-callout: none'));
  const zvGfx = read(path.join(ROOT, 'games/zhapiville/src/engine/gfx.js'));
  assert.ok(zvGfx.includes('Math.min(2, window.devicePixelRatio'));
  assert.ok(zvGfx.includes('webglcontextlost'));
  assert.ok(read(path.join(ROOT, 'games/zhapiville/src/ui/map.js')).includes('Math.min(2, window.devicePixelRatio'));
  assert.ok(!read(path.join(ROOT, 'games/changming/assets.js')).includes('got[u] = im'));
  const foRen = read(path.join(REPOS, 'FaceOff/next/src/render/renderer.js'));
  assert.ok(foRen.includes('antialias: !mobile'));
  assert.ok(read(path.join(REPOS, 'FaceOff/next/src/viewmodel/icons.js')).includes('setTimeout(releaseIconRenderer'));
  assert.ok(read(path.join(REPOS, 'BladeShadow/src/style.css')).includes('-webkit-touch-callout: none'));
});

console.log(`mobile-compat: ${passed}/${passed} passed`);
