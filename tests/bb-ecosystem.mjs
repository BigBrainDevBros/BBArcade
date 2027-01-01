import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = fs.readFileSync(path.join(rootDir, 'site-kit', 'bb-eco.js'), 'utf8');
const uiCode = fs.readFileSync(path.join(rootDir, 'site-kit', 'hub', 'bb-eco-ui.js'), 'utf8');

function createHarness(opts = {}) {
  const store = new Map(opts.initialStore || []);
  let sandboxMode = !!opts.sandbox;
  const sandbox = {
    window: null,
    globalThis: null,
    BB: {
      auth: { status: 'out', user: null, name: 'TestPlayer', client: null, on() {} },
      dev: { isSandbox: () => sandboxMode },
    },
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
  return { eco: sandbox.BB.eco, store, setSandbox: (v) => { sandboxMode = !!v; } };
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log('  OK:', name);
}

const { eco, setSandbox } = createHarness();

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

await check('syncGameStats tracks all four games and auto-unlocks gameplay achievements', async () => {
  eco.syncGameStats('changming', { runs: 12, wins: 3, best: 1850, bestFloor: 15, bestWon: 1, bestAsc: 2, dailyScore: 940, dailyDay: '2027-01-01' }, { silent: true });
  eco.syncGameStats('zhapiville', { xp: 1600, coins: 4200, harvested: 34, fished: 18, cooked: 9, gathered: 40, helps: 3, homeItems: 7 }, { silent: true });
  eco.syncGameStats('faceoff', { matches: 15, wins: 11, losses: 4, kills: 124, deaths: 62, headshots: 48, rp: 1450, zombieBestWave: 7, zombieRuns: 4, zombieKills: 180 }, { silent: true });
  eco.syncGameStats('bladeshadow', { rank: '凌云', elo: 1360, wins: 8, losses: 4, ink: 1200, heroes: 6, skins: 5, stageStars: 18, qfxBest: 320 }, { silent: true });

  const badges = eco.state().badges;
  for (const id of [
    'cm_clear', 'cm_daily', 'cm_vet', 'cm_asc',
    'zv_harvest', 'zv_angler', 'zv_social', 'zv_home',
    'fo_win', 'fo_streak', 'fo_zombie',
    'bs_win', 'bs_rank', 'bs_collector',
  ]) {
    assert.ok(badges.includes(id), `expected badge ${id} to be unlocked`);
  }

  const sum = eco.getSummary();
  assert.equal(sum.gamesPlayed, 4);
  assert.equal(sum.totalWins, 3 + 11 + 8);
  assert.equal(sum.records.length, 4);
  assert.equal(sum.milestones.length, 8);
  assert.ok(sum.streaks.total >= 1);
});

await check('harvestLocalStats passively ingests same-origin saves from all 4 games', async () => {
  const h = createHarness({
    initialStore: [
      ['cm.profile', JSON.stringify({ runs: 5, wins: 2, best: 1200, bestFloor: 12, bestWon: 1 })],
      ['town.save.v1', JSON.stringify({ xp: 800, coins: 900, stats: { harvested: 25, fished: 5, cooked: 2, gathered: 10 }, helps: { n: 2 }, home: { items: [{ id: 'a' }] } })],
      ['faceoff.meta.v1', JSON.stringify({ career: { matches: 6, wins: 4, losses: 2, kills: 40, deaths: 20, headshots: 12 }, shells: 300, paints: ['p1'] })],
      ['fo.zombie.records.v1', JSON.stringify({ best: { wave: 6, map: 'courtyard' }, runs: [{ wave: 6, kills: 80 }] })],
      ['renying-guest-profile', JSON.stringify({ rating: 1310, netWins: 4, netLosses: 1, ink: 700, owned: ['qingfeng', 'b'], skins: ['s1', 's2', 's3', 's4', 's5'], qfx: 150 })],
    ],
  });
  h.eco.harvestLocalStats();
  const s = h.eco.state();
  assert.equal(s.stats.changming.best, 1200);
  assert.equal(s.stats.zhapiville.harvested, 25);
  assert.equal(s.stats.faceoff.zombieBestWave, 6);
  assert.equal(s.stats.bladeshadow.elo, 1310);
  assert.ok(s.badges.includes('fo_zombie'));
  assert.ok(s.badges.includes('bs_rank'));
});

await check('syncGameStats respects dev sandbox isolation', async () => {
  const before = eco.state().stats.changming.best;
  setSandbox(true);
  const res = eco.syncGameStats('changming', { best: 999999, runs: 999 }, { silent: true });
  assert.equal(res.sandbox, true);
  assert.equal(eco.state().stats.changming.best, before);
  setSandbox(false);
});

await check('updateProfile enforces unlock gating on cosmetics', async () => {
  await eco.updateProfile({ title: 'legend', theme: 'meadow', bio: 'Hello Arcade' });
  const p = eco.state().profile;
  assert.equal(p.title, 'arcade_guest'); // locked below Lv 15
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

await check('homepage eco UI removes HUD bar and cabinet stat overlays', async () => {
  assert.equal(uiCode.includes('bb-resume'), false, 'bb-resume HUD bar must be removed');
  assert.equal(uiCode.includes('bb-eco-bar'), false, 'bb-eco-bar HUD bar must be removed');
  assert.equal(uiCode.includes('bb-cab-stat'), false, 'bb-cab-stat overlays must be removed');
  assert.equal(uiCode.includes('E.openStats = openStats'), true, 'openStats API must be exposed');
});

await check('clicking Stats button with saved localStorage data never recurses or crashes across all 5 tabs', async () => {
  const elementsById = new Map();
  const makeEl = (tag) => {
    const attrs = new Map();
    const listeners = new Map();
    let html = '';
    const el = {
      tagName: tag.toUpperCase(),
      _id: '',
      className: '',
      type: '',
      hidden: false,
      title: '',
      textContent: '',
      children: [],
      get id() { return this._id; },
      set id(v) { this._id = v; if (v) elementsById.set(v, this); },
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v);
        for (const m of html.matchAll(/id="([^"]+)"/g)) {
          if (!elementsById.has(m[1])) {
            const child = makeEl('div');
            child.id = m[1];
          }
        }
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      appendChild(child) { this.children.push(child); return child; },
      querySelector(sel) {
        if (sel === '.bb-eco-dlg') return makeEl('div');
        return null;
      },
      addEventListener(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      dispatchEvent(ev) {
        for (const fn of listeners.get(ev.type) || []) fn(ev);
      },
      click() { this.dispatchEvent({ type: 'click', target: this }); },
    };
    return el;
  };

  const doc = {
    documentElement: makeEl('html'),
    body: makeEl('body'),
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => elementsById.get(id) || null,
    addEventListener() {},
  };

  const store = new Map([
    ['cm.profile', JSON.stringify({ runs: 12, wins: 5, best: 4820, bestFloor: 15, bestAsc: 2 })],
    ['town.save.v1', JSON.stringify({ xp: 1800, coins: 950, stats: { harvested: 40, fished: 12, cooked: 8, sold: 25, gathered: 18 } })],
    ['faceoff.meta.v1', JSON.stringify({ career: { matches: 20, wins: 14, kills: 180, deaths: 90, headshots: 60 }, paints: ['a'], knives: ['k'] })],
    ['renying-guest-profile', JSON.stringify({ rating: 1420, wins: 11, losses: 5, ink: 300, owned: ['h1'], skins: ['s1'] })],
  ]);

  let lang = 'zh';
  const prefListeners = [];
  const sandbox = {
    window: null,
    globalThis: null,
    document: doc,
    BB: {
      auth: { status: 'out', user: null, name: 'TestPlayer', client: null, on() {} },
      dev: { isSandbox: () => false },
      prefs: {
        get: (k) => (k === 'lang' ? lang : null),
        set: () => {},
        onChange: (fn) => prefListeners.push(fn),
      },
    },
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
  let emitCount = 0;
  sandbox.BB.eco.on(() => { emitCount++; });
  vm.runInNewContext(uiCode, sandbox, { filename: 'bb-eco-ui.js' });

  const trigger = doc.getElementById('bb-eco-trigger');
  const modal = doc.getElementById('bb-eco-modal');
  const body = doc.getElementById('bb-eco-db');
  assert.ok(trigger, 'Stats trigger button must be mounted');
  assert.ok(modal, 'Stats modal must be mounted');
  assert.equal(modal.hidden, true);

  emitCount = 0;
  // Simulate clicking the homepage Stats trigger button (previously caused stack overflow)
  trigger.click();
  assert.equal(modal.hidden, false, 'Clicking Stats trigger must open the modal');
  assert.ok(emitCount <= 1, `Expected at most 1 emit on Stats open, got ${emitCount}`);
  assert.ok(body.innerHTML.includes('bb-st-kpis'), 'Overview KPIs must render');

  // Switch through all 5 tabs and verify no crash or recursive emits
  for (const tab of ['games', 'achievements', 'challenges', 'social', 'overview']) {
    emitCount = 0;
    sandbox.BB.eco.openStats(tab);
    assert.equal(emitCount, 0, `Re-opening tab "${tab}" with unchanged localStorage must not emit`);
    assert.ok(body.innerHTML.length > 50, `Tab "${tab}" must render non-empty content`);
  }

  // Verify English language toggle re-renders cleanly without crashing
  lang = 'en';
  for (const fn of prefListeners) fn('lang');
  assert.equal(doc.getElementById('bb-eco-title').textContent, 'Player Statistics');

  // Verify backdrop click closes modal cleanly
  modal.dispatchEvent({ type: 'click', target: modal });
  assert.equal(modal.hidden, true, 'Clicking backdrop must close Stats modal');
});

console.log(`\n${passed} passed, 0 failed`);
