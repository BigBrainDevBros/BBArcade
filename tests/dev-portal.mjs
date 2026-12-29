import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');

// 1. Verify .gitignore excludes local developer key config
const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
assert.match(gi, /site-kit\/bb-dev-local\.js/, '.gitignore must ignore site-kit/bb-dev-local.js');

// 2. Verify bb-account.js does NOT show Developer Portal button before activation
const acct = fs.readFileSync(path.join(ROOT, 'site-kit/hub/bb-account.js'), 'utf8');
assert.doesNotMatch(acct, /Developer Portal/, 'bb-account.js must not expose Developer Portal button');

// 3. Verify NO hardcoded access key hash in bb-dev.js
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
    localStorage: opts.storage || makeStorage(),
    location: { pathname: '/', search: '', hash: '' },
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    setTimeout: () => 0,
    console
  };
  vm.runInNewContext(devCode, sandbox);
  return win.BB.dev;
}

// 4. Production build without hash rejects unlock
const prodDev = makeEnv('');
assert.equal(prodDev.isAuthorized(), false);
const prodRes = await prodDev.verifyKey('any-test-key-1234');
assert.equal(prodRes.authorized, false);
assert.equal(prodRes.error, 'local_dev_config_missing');

// 5. Desktop remains strictly in-memory session-only (refresh revokes)
const testKey = 'ephemeral-' + crypto.randomBytes(12).toString('hex');
const testHash = crypto.createHash('sha256').update(testKey, 'utf8').digest('hex');
const desktopStorage = makeStorage();
const desktopDev = makeEnv(testHash, { mobile: false, storage: desktopStorage });
assert.equal((await desktopDev.verifyKey(testKey)).authorized, true);
await desktopDev.updateSettings({ speed_multiplier: 500 });
assert.equal(desktopDev.speedMultiplier(), 500);
assert.equal(desktopDev.bagMultiplier(), 50);
assert.equal(desktopStorage._map.size, 0, 'desktop must not persist developer access');
assert.equal(makeEnv(testHash, { mobile: false, storage: desktopStorage }).isAuthorized(), false, 'desktop refresh revokes access');

// 6. Mobile persists hash-matched access across reloads & clears on Revoke / key rotation
const mobileStorage = makeStorage();
const mobileDev = makeEnv(testHash, { mobile: true, storage: mobileStorage });
assert.equal((await mobileDev.verifyKey(testKey)).authorized, true);
await mobileDev.updateSettings({ speed_multiplier: 500 });
assert.ok(!JSON.stringify([...mobileStorage._map.values()]).includes(testKey), 'raw key must never be persisted');
const mobileReloaded = makeEnv(testHash, { mobile: true, storage: mobileStorage });
assert.equal(mobileReloaded.isAuthorized(), true, 'mobile persists access across reload');
assert.equal(mobileReloaded.speedMultiplier(), 500, 'mobile persists speed setting');
mobileReloaded.revoke();
assert.equal(mobileReloaded.isAuthorized(), false, 'manual revoke immediately clears access');
assert.equal(makeEnv(testHash, { mobile: true, storage: mobileStorage }).isAuthorized(), false, 'revoked mobile stays locked on reload');

// Key rotation invalidates stored mobile session
await mobileDev.verifyKey(testKey);
const rotatedHash = crypto.createHash('sha256').update('rotated-key-999999', 'utf8').digest('hex');
assert.equal(makeEnv(rotatedHash, { mobile: true, storage: mobileStorage }).isAuthorized(), false, 'rotating key invalidates persisted mobile session');

// 7. Verify ChangMing optimal play selection (mock AND real card schema)
const cmCode = fs.readFileSync(path.join(ROOT, 'games/changming/devauto.js'), 'utf8');
const cmBox = { globalThis: {} };
vm.runInNewContext(cmCode, cmBox);
const choose = cmBox.globalThis.CMDevAuto.chooseBestPlay;
assert.equal(choose({
  energy: 3,
  player: { block: 0 },
  hand: [{ cost: 1, dmg: 6 }, { cost: 1, block: 5 }],
  enemies: [{ hp: 5, intent: { dmg: 10 } }]
}).index, 0, 'mock lethal attack selected first');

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
assert.equal(realMove.card.id, 'strike', 'real ChangMing card schema picks lethal strike');

console.log('dev-portal.mjs: ALL CHECKS PASSED');
