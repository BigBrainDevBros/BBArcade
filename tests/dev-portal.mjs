import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');

const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
assert.match(gi, /site-kit\/bb-dev-local\.js/, '.gitignore must ignore site-kit/bb-dev-local.js');

const acct = fs.readFileSync(path.join(ROOT, 'site-kit/hub/bb-account.js'), 'utf8');
assert.doesNotMatch(acct, /Developer Portal/, 'bb-account.js must not expose Developer Portal button');

const devCode = fs.readFileSync(path.join(ROOT, 'site-kit/bb-dev.js'), 'utf8');
assert.doesNotMatch(devCode, /__BB_DEV_KEY_HASH__\s*=\s*['"][0-9a-f]{64}['"]/, 'no hardcoded key hash in bb-dev.js');

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m
  };
}

function makeEnv(hash, opts = {}) {
  const win = {
    __BB_DEV_KEY_HASH__: hash,
    addEventListener() {},
    dispatchEvent() {}
  };
  const sandbox = {
    window: win,
    navigator: { userAgent: opts.mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' : 'Mozilla/5.0 (Macintosh)' },
    localStorage: opts.localStorage || makeStorage(),
    sessionStorage: opts.sessionStorage || makeStorage(),
    location: { pathname: '/', search: '', hash: '' },
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    setTimeout: () => 0,
    console
  };
  vm.runInNewContext(devCode, sandbox);
  return win.BB.dev;
}

// 1. Keyless sandbox activation works without BB_DEV_KEY_HASH
const prodDev = makeEnv('');
assert.equal(prodDev.isAuthorized(), false);
assert.equal(prodDev.isPrivileged(), false);
const sbState = prodDev.activateSandbox();
assert.equal(sbState.authorized, true, 'keyless sandbox activation succeeds');
assert.equal(sbState.privileged, false, 'keyless mode is NOT privileged');
assert.equal(sbState.sandbox_isolated, true, 'keyless mode is always sandbox isolated');
assert.equal(prodDev.isAutoEnabled('changming'), true);
assert.equal(prodDev.isAutoEnabled('zhapiville'), true);
assert.equal(prodDev.isAutoEnabled('bladeshadow'), true);
assert.equal(prodDev.isAutoEnabled('faceoff'), true);

// 2. Privileged key verification is retained for BB_DEV_KEY
const prodKeyRes = await prodDev.verifyKey('any-test-key-1234');
assert.equal(prodKeyRes.privileged, false, 'production build without local hash rejects privileged unlock');

const testKey = 'ephemeral-' + crypto.randomBytes(12).toString('hex');
const testHash = crypto.createHash('sha256').update(testKey, 'utf8').digest('hex');

// 3. Desktop & mobile share unified five-tap/click activation with upstream storage isolation
const ds = makeStorage();
const desktopDev = makeEnv(testHash, { mobile: false, sessionStorage: ds });
for (let i = 0; i < 4; i++) assert.equal(desktopDev.recordAvatarTap(), false, '4 clicks must not activate yet');
assert.equal(desktopDev.recordAvatarTap(), true, '5th click activates sandbox on desktop');
assert.equal(makeEnv(testHash, { mobile: false, sessionStorage: ds }).isAuthorized(), true, 'desktop keeps sandbox within same tab session');
const privRes = await desktopDev.verifyKey(testKey);
assert.equal(privRes.privileged, true, 'valid BB_DEV_KEY unlocks privileged mode');
desktopDev.revoke();
assert.equal(makeEnv(testHash, { mobile: false, sessionStorage: ds }).isAuthorized(), false, 'revoke clears desktop session');

// 4. Mobile five-tap activation, persistence, speed scaling & key rotation
const ms = makeStorage();
const mobileDev = makeEnv(testHash, { mobile: true, localStorage: ms });
for (let i = 0; i < 4; i++) assert.equal(mobileDev.recordAvatarTap(), false);
assert.equal(mobileDev.recordAvatarTap(), true, '5th tap activates sandbox on mobile');
await mobileDev.verifyKey(testKey);
await mobileDev.updateSettings({ speed_multiplier: 500 });
assert.ok(!JSON.stringify([...ms._map.values()]).includes(testKey), 'raw key must never be persisted');
const mobileReloaded = makeEnv(testHash, { mobile: true, localStorage: ms });
assert.equal(mobileReloaded.isAuthorized(), true);
assert.equal(mobileReloaded.isPrivileged(), true);
assert.equal(mobileReloaded.speedMultiplier(), 500);
mobileReloaded.revoke();
assert.equal(makeEnv(testHash, { mobile: true, localStorage: ms }).isAuthorized(), false);

// bindAutoButton syncs hidden, aria-pressed, and active class
const autoClasses = new Set();
const attrs = {};
const autoListeners = {};
const mockBtn = {
  hidden: true,
  classList: { toggle: (c, on) => (on ? autoClasses.add(c) : autoClasses.delete(c)) },
  setAttribute: (k, v) => { attrs[k] = v; },
  addEventListener: (t, fn) => { autoListeners[t] = fn; },
  removeEventListener: (t) => { delete autoListeners[t]; }
};
const unbindAuto = desktopDev.bindAutoButton(mockBtn, 'changming');
assert.equal(mockBtn.hidden, false, 'AUTO button is available directly on real saves without requiring sandbox');
assert.equal(attrs['aria-pressed'], 'false');
autoListeners.click({ stopPropagation() {} });
assert.equal(attrs['aria-pressed'], 'true');
assert.ok(autoClasses.has('on'));
desktopDev.activateSandbox();
await desktopDev.updateSettings({ auto_mode_enabled: false });
assert.equal(mockBtn.hidden, true, 'disabling master auto_mode_enabled hides AUTO button');
await desktopDev.updateSettings({ auto_mode_enabled: true });
assert.equal(mockBtn.hidden, false);
unbindAuto();
desktopDev.revoke();

// Key rotation invalidates stored privileged session
await mobileDev.verifyKey(testKey);
const rotatedHash = crypto.createHash('sha256').update('rotated-key-999999', 'utf8').digest('hex');
assert.equal(makeEnv(rotatedHash, { mobile: true, localStorage: ms }).isAuthorized(), false);

// 5. ChangMing optimal play selection (mock AND real card schema)
const cmCode = fs.readFileSync(path.join(ROOT, 'games/changming/devauto.js'), 'utf8');
const cmBox = { globalThis: {} };
vm.runInNewContext(cmCode, cmBox);
const choose = cmBox.globalThis.CMDevAuto.chooseBestPlay;
const realMove = choose(
  {
    energy: 3,
    phase: 'player',
    player: { block: 0 },
    hand: [{ id: 'guard', uid: 1, up: 0 }, { id: 'strike', uid: 2, up: 0 }],
    enemies: [{ hp: 6, dead: false, intent: { dmg: 10 } }],
    alive() { return this.enemies; },
    canPlay() { return true; }
  },
  {
    guard: { type: 'skl', cost: 1, v: { b: 5 } },
    strike: { type: 'atk', cost: 1, t: 1, v: { d: 6 } }
  },
  () => 1
);
assert.equal(realMove.action, 'play');
assert.equal(realMove.card.id, 'strike');

console.log('dev-portal.mjs: ALL CHECKS PASSED');
