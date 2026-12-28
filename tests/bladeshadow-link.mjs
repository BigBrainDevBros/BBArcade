import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = fs.readFileSync(path.join(rootDir, 'site-kit', 'bladeshadow', 'bb-link.js'), 'utf8');

function createHarness() {
  const upserts = [];
  const bbListeners = [];
  const csAuthListeners = [];
  const csSyncListeners = [];
  let bbState = { status: 'out', user: null };
  let csUser = null;
  let csProfile = { rank: '青锋', elo: 1200, wins: 5, matches: 8, ink: 340, level: 4 };
  let failNext = null;

  const client = {
    from(table) {
      assert.equal(table, 'bs_links');
      return {
        async upsert(payload, opts) {
          if (failNext) { const err = failNext; failNext = null; return { error: err }; }
          upserts.push({ payload, opts });
          return { error: null };
        },
      };
    },
  };

  const sandbox = {
    window: null,
    globalThis: null,
    BB: {
      auth: {
        get status() { return bbState.status; },
        get user() { return bbState.user; },
        client,
        on(fn) { bbListeners.push(fn); },
      },
    },
    CloudSave: {
      getUser: () => csUser,
      loadProfile: () => csProfile,
      onAuthChange: (fn) => csAuthListeners.push(fn),
      onSyncChange: (fn) => csSyncListeners.push(fn),
    },
    setTimeout: () => 0,
    console,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: 'bb-link.js' });

  return {
    api: sandbox.BB.bladeshadow,
    upserts,
    setBB(s) { bbState = s; },
    setCS(u, p) { csUser = u; if (p !== undefined) csProfile = p; },
    setFail(err) { failNext = err; },
    fireBB() { bbListeners.forEach((fn) => fn()); },
    fireCSAuth() { csAuthListeners.forEach((fn) => fn()); },
    fireCSSync(state) { csSyncListeners.forEach((fn) => fn({ state })); },
  };
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log('  OK:', name);
}

const h = createHarness();

await check('skips when BB is signed out', async () => {
  const r = await h.api.sync();
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_bb');
  assert.equal(h.upserts.length, 0);
});

await check('skips when BladeShadow is signed out', async () => {
  h.setBB({ status: 'in', user: { id: 'bb-123' } });
  const r = await h.api.sync();
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_bs_user');
  assert.equal(h.upserts.length, 0);
});

await check('upserts bs_links payload when both are signed in', async () => {
  h.setCS({ uid: 'bs-456', name: '剑客' });
  const r = await h.api.sync();
  assert.equal(r.ok, true);
  assert.equal(h.upserts.length, 1);
  assert.equal(h.upserts[0].opts.onConflict, 'user_id');
  assert.equal(h.upserts[0].payload.user_id, 'bb-123');
  assert.equal(h.upserts[0].payload.bs_uid, 'bs-456');
  assert.equal(h.upserts[0].payload.bs_name, '剑客');
  assert.equal(h.upserts[0].payload.summary.elo, 1200);
  assert.equal(h.upserts[0].payload.summary.ink, 340);
});

await check('deduplicates identical syncs', async () => {
  const r = await h.api.sync();
  assert.equal(r.ok, true);
  assert.equal(r.skipped, true);
  assert.equal(h.upserts.length, 1);
});

await check('re-syncs when profile changes', async () => {
  h.setCS({ uid: 'bs-456', name: '剑客' }, { rank: '凌云', elo: 1450, wins: 9, matches: 12, ink: 520, level: 6 });
  const r = await h.api.sync();
  assert.equal(r.ok, true);
  assert.equal(h.upserts.length, 2);
  assert.equal(h.upserts[1].payload.summary.elo, 1450);
  assert.equal(h.upserts[1].payload.summary.rank, '凌云');
});

await check('handles Supabase error gracefully without throwing', async () => {
  h.setCS({ uid: 'bs-456', name: '剑客2' });
  h.setFail(new Error('network down'));
  const r = await h.api.sync();
  assert.equal(r.ok, false);
  assert.equal(r.error, 'network down');
  assert.equal(h.api.status().lastError, 'network down');
});

console.log(`\n${passed} passed, 0 failed`);
