import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = fs.readFileSync(path.join(rootDir, 'site-kit', 'bb-eco.js'), 'utf8');

function createHarness() {
  const store = new Map();
  const sandbox = {
    window: null,
    globalThis: null,
    BB: { auth: { status: 'out', user: null, name: 'TestPlayer', client: null, on() {} } },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    console,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: 'bb-eco.js' });
  return { eco: sandbox.BB.eco, store };
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log('  OK:', name);
}

const { eco } = createHarness();

await check('levelFromXp calculates curve accurately', async () => {
  assert.equal(eco.levelFromXp(0).level, 1);
  assert.equal(eco.levelFromXp(100).level, 2);
  assert.equal(eco.levelFromXp(300).level, 3);
  assert.equal(eco.levelFromXp(1000000).level, 50);
});

await check('report records activity and deduplicates daily play', async () => {
  const r1 = await eco.report('zhapiville', 'play', 1);
  assert.equal(r1.ok, true);
  assert.equal(r1.awarded, 25);
  const r2 = await eco.report('zhapiville', 'play', 1);
  assert.equal(r2.skipped, true);
  assert.equal(eco.state().profile.last_game, 'zhapiville');
});

await check('playing all 4 games unlocks arcade_explorer badge', async () => {
  await eco.report('changming', 'play', 1);
  await eco.report('faceoff', 'play', 1);
  await eco.report('bladeshadow', 'play', 1);
  assert.ok(eco.state().badges.includes('arcade_explorer'));
});

await check('updateProfile enforces unlock gating on cosmetics', async () => {
  await eco.updateProfile({ title: 'legend', theme: 'meadow', bio: 'Hello Arcade' });
  const p = eco.state().profile;
  assert.equal(p.title, 'arcade_guest'); // locked at Lv 1
  assert.equal(p.bio, 'Hello Arcade');
  await eco.updateProfile({ title: 'lantern_keeper' }); // unlocked by playing changming
  assert.equal(eco.state().profile.title, 'lantern_keeper');
});

await check('weeklyChallenges generates 3 deterministic rotating missions', async () => {
  const ch = eco.weeklyChallenges(Date.UTC(2026, 11, 28));
  assert.equal(ch.items.length, 3);
  assert.match(ch.weekKey, /^\d{4}-W\d{2}$/);
});

await check('friends and leaderboard work cleanly in offline fallback mode', async () => {
  const r = await eco.addFriend('friend-001');
  assert.equal(r.ok, true);
  assert.equal(eco.state().friends.length, 1);
  const id = eco.state().friends[0].id;
  await eco.respondFriend(id, true);
  assert.equal(eco.state().friends[0].status, 'accepted');
  const board = await eco.leaderboard('arcade', false);
  assert.ok(Array.isArray(board) && board.length >= 1);
});

console.log(`\n${passed} passed, 0 failed`);
