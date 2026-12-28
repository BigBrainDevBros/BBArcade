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

// 3. Verify NO hardcoded access keys in site-kit/
const devCode = fs.readFileSync(path.join(ROOT, 'site-kit/bb-dev.js'), 'utf8');
assert.doesNotMatch(devCode, /__BB_DEV_KEY_HASH__\s*=\s*['"][0-9a-f]{64}['"]/, 'no hardcoded key hash in bb-dev.js');
assert.doesNotMatch(devCode, /localStorage|sessionStorage/, 'bb-dev.js must be strictly in-memory (no storage persistence)');

// 4. Test production mode (no __BB_DEV_KEY_HASH__)
function makeEnv(hash) {
  const win = {
    __BB_DEV_KEY_HASH__: hash,
    addEventListener() {},
    dispatchEvent() {}
  };
  const sandbox = {
    window: win,
    location: { pathname: '/', search: '', hash: '' },
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    setTimeout: () => 0,
    console
  };
  vm.runInNewContext(devCode, sandbox);
  return win.BB.dev;
}

const prodDev = makeEnv('');
assert.equal(prodDev.isAuthorized(), false);
assert.equal(prodDev.speedMultiplier(), 1);
assert.equal(prodDev.bagMultiplier(), 1);
assert.equal(prodDev.reachMultiplier(), 1);
assert.equal(prodDev.moveMultiplier(), 1);
const prodRes = await prodDev.verifyKey('any-test-key-1234');
assert.equal(prodRes.authorized, false, 'production build without local hash must reject');
assert.equal(prodRes.error, 'local_dev_config_missing');

// 5. Test local dev session-only activation, 500x speed multipliers, and revoke/refresh
const testKey = 'ephemeral-' + crypto.randomBytes(12).toString('hex');
const testHash = crypto.createHash('sha256').update(testKey, 'utf8').digest('hex');
const localDev = makeEnv(testHash);
assert.equal((await localDev.verifyKey('wrong-key')).authorized, false);
const okRes = await localDev.verifyKey(testKey);
assert.equal(okRes.authorized, true, 'valid local key unlocks current page session');
assert.equal(localDev.isSandbox(), true);

await localDev.updateSettings({ speed_multiplier: 500 });
assert.equal(localDev.speedMultiplier(), 500, 'supports 500x gameplay speed');
assert.equal(localDev.bagMultiplier(), 50, '50x backpack capacity when accelerated');
assert.ok(localDev.reachMultiplier() > 5, 'interaction reach scaled');
assert.ok(localDev.moveMultiplier() > 5, 'movement speed scaled');

localDev.revoke();
assert.equal(localDev.isAuthorized(), false, 'revoke immediately removes access');
assert.equal(localDev.speedMultiplier(), 1, 'revoke resets speed to 1x');
assert.equal(localDev.bagMultiplier(), 1, 'revoke resets bag capacity to 1x');

// Simulate page refresh (fresh VM context)
const refreshedDev = makeEnv(testHash);
assert.equal(refreshedDev.isAuthorized(), false, 'refresh revokes access automatically');

// 6. Verify ChangMing optimal play selection
const cmCode = fs.readFileSync(path.join(ROOT, 'games/changming/devauto.js'), 'utf8');
const cmBox = { globalThis: {} };
vm.runInNewContext(cmCode, cmBox);
const choose = cmBox.globalThis.CMDevAuto.chooseBestPlay;
assert.equal(choose({
  energy: 3,
  player: { block: 0 },
  hand: [{ cost: 1, dmg: 6 }, { cost: 1, block: 5 }],
  enemies: [{ hp: 5, intent: { dmg: 10 } }]
}).index, 0, 'picks lethal attack first');

console.log('dev-portal.mjs: ALL CHECKS PASSED');
