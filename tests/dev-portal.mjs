import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');

// 1. Verify Supabase SQL security invariants
const sql = fs.readFileSync(path.join(ROOT, 'supabase/bb-dev-portal.sql'), 'utf8');
assert.match(sql, /create extension if not exists pgcrypto;/i, 'pgcrypto must be enabled');
assert.match(sql, /alter table public\.bb_dev_config enable row level security;/i, 'bb_dev_config RLS must be enabled');
assert.match(sql, /alter table public\.bb_developers enable row level security;/i, 'bb_developers RLS must be enabled');
assert.match(sql, /alter table public\.bb_dev_audit_logs enable row level security;/i, 'bb_dev_audit_logs RLS must be enabled');
assert.match(sql, /revoke all on function public\.bb_dev_set_access_key\(text\) from public, anon, authenticated;/i, 'bb_dev_set_access_key must be revoked from clients');
assert.match(sql, /crypt\(p_key,\s*gen_salt\('bf'/i, 'access key must be bcrypt hashed');
assert.match(sql, /sandbox_isolated\s*=\s*true/i, 'leaderboard must exclude sandbox_isolated developer accounts');

// 2. Verify NO hardcoded access keys in site-kit/ or supabase/
for (const rel of ['site-kit/bb-dev.js', 'site-kit/hub/bb-dev-ui.js', 'supabase/bb-dev-portal.sql']) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert.doesNotMatch(txt, /bb_dev_set_access_key\('[A-Za-z0-9+/=]{16,}'\)/, `No hardcoded key in ${rel}`);
  assert.doesNotMatch(txt, /ACCESS_KEY\s*=\s*['"][^'"]+['"]/, `No hardcoded ACCESS_KEY in ${rel}`);
}

// 3. Verify BB.dev runtime SDK gating
const devCode = fs.readFileSync(path.join(ROOT, 'site-kit/bb-dev.js'), 'utf8');
const sandbox = {
  window: { addEventListener() {}, dispatchEvent() {} },
  location: { pathname: '/' },
  sessionStorage: {
    _m: new Map(),
    getItem(k) { return this._m.get(k) || null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); }
  },
  CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  setTimeout: () => 0,
  console
};
vm.runInNewContext(devCode, sandbox);
const dev = sandbox.window.BB.dev;
assert.equal(dev.isAuthorized(), false, 'unauthorized by default');
assert.equal(dev.isAutoEnabled('zhapiville'), false, 'auto disabled when unauthorized');
assert.equal(dev.xpMultiplier(), 1, 'xp multiplier locked to 1x when unauthorized');
dev.recordDiag('test', 'warn', 'sample warning', { code: 1 });
assert.equal(dev.getDiagLogs().length, 1, 'diagnostics ring buffer records entries');
dev.clearDiagLogs();
assert.equal(dev.getDiagLogs().length, 0, 'diagnostics ring buffer clears');

// 4. Verify ChangMing optimal play selection (lethal -> block -> power -> attack)
const cmCode = fs.readFileSync(path.join(ROOT, 'games/changming/devauto.js'), 'utf8');
const cmBox = { globalThis: {} };
vm.runInNewContext(cmCode, cmBox);
const choose = cmBox.globalThis.CMDevAuto.chooseBestPlay;

const lethalMove = choose({
  energy: 3,
  player: { block: 0 },
  hand: [{ cost: 1, dmg: 6 }, { cost: 1, block: 5 }],
  enemies: [{ hp: 5, intent: { dmg: 10 } }]
});
assert.equal(lethalMove.action, 'play');
assert.equal(lethalMove.index, 0, 'picks lethal attack first');

const blockMove = choose({
  energy: 3,
  player: { block: 0 },
  hand: [{ cost: 1, dmg: 6 }, { cost: 1, block: 8 }],
  enemies: [{ hp: 40, intent: { dmg: 12 } }]
});
assert.equal(blockMove.action, 'play');
assert.equal(blockMove.index, 1, 'blocks incoming lethal/heavy damage');

console.log('dev-portal.mjs: ALL CHECKS PASSED');
