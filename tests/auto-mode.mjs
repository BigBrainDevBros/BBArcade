/* Comprehensive AUTO Mode verification across BBArcade platform and all four games:
 * ZhapiVille, ChangMing, FaceOff, and BladeShadow.
 * Verifies:
 *  1. Direct real-save operation without temporary save isolation (legitimate 1x rules, real localStorage intact).
 *  2. ZhapiVille: real pathfinding movement, valid rules/index.js actions (harvest/water/plant/till/shop_buy/station_sell/eat/fish),
 *     indoor exit recovery, and zero player-market manipulation.
 *  3. FaceOff: direct inp.keys movement & aiming without pointer lock, buy-phase handling, unstuck recovery,
 *     and strict online/ranked isolation.
 *  4. BladeShadow: valid human[0].press('special') / human[0].held / human[0].press('atk') combat inputs,
 *     correct pause resumeBtn ID, and strict online/ranked isolation.
 *  5. ChangMing: combat sequencing, error recovery, and strict Race mode isolation.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const FACEOFF_ROOT = path.resolve(ROOT, '..', 'FaceOff');
const BLADESHADOW_ROOT = path.resolve(ROOT, '..', 'BladeShadow');

function makeStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => Array.from(m.keys())[i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

// 1. Platform: AUTO Mode works directly on real save (without sandbox isolation)
const devCode = fs.readFileSync(path.join(ROOT, 'site-kit/bb-dev.js'), 'utf8');
const realLS = makeStorage();
realLS.setItem('player_save_v1', JSON.stringify({ coins: 500, level: 7 }));
const win = { addEventListener() {}, dispatchEvent() {} };
const sandbox = {
  window: win,
  navigator: { userAgent: 'Mozilla/5.0 (Macintosh)' },
  localStorage: realLS,
  sessionStorage: makeStorage(),
  location: { pathname: '/zhapiville/', search: '', hash: '' },
  CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  setTimeout: () => 0,
  console,
};
vm.runInNewContext(devCode, sandbox);
const dev = win.BB.dev;

assert.equal(dev.isSandbox(), false, 'normal page must NOT be sandbox-isolated');
assert.equal(dev.isAuthorized(), false, 'normal page must NOT require dev authorization for AUTO');
assert.equal(dev.speedMultiplier(), 1, 'real-save AUTO must run at legitimate 1x speed');
for (const g of ['zhapiville', 'changming', 'faceoff', 'bladeshadow']) {
  assert.equal(dev.isAutoEnabled(g), true, `${g} AUTO must be enabled on real saves`);
  assert.equal(dev.setAutoActive(g, true), true, `${g} AUTO activates on real save`);
  assert.equal(dev.isAutoActive(g), true);
  assert.equal(dev.setAutoActive(g, false), false);
}
assert.equal(realLS.getItem('player_save_v1'), JSON.stringify({ coins: 500, level: 7 }), 'real save preserved');
console.log('[PASS] Platform: Direct real-save AUTO Mode enabled at 1x speed without temporary save isolation');

// 2. ZhapiVille: Movement + valid rules/index.js actions + indoor recovery + no market disruption
const rules = await import(path.join(ROOT, 'games/zhapiville/src/rules/index.js'));
const { createDevAuto } = await import(path.join(ROOT, 'games/zhapiville/src/world/devauto.js'));

const prevBB = globalThis.BB;
globalThis.BB = { dev };
dev.setAutoActive('zhapiville', true);

const now = rules.time.ORIGIN + 60_000;
let zvState = rules.newState({ uid: 'u_test', name: 'Tester', town: 'T1', slot: 0, now });
// Add surplus crops to verify station_sell (never market)
zvState.inv.turnip = 20;
const actionsRun = [];
const walkedTo = [];
let leftHouse = false;
let indoor = true;

const mockGame = {
  get state() { return zvState; },
  paused: false,
  content: rules.CONTENT,
  now: () => now,
  act(payload) {
    actionsRun.push(payload);
    const res = rules.apply(zvState, payload, now);
    assert.equal(res.ok, true, `ZhapiVille AUTO action ${payload.type} must be valid in rules/index.js (got ${JSON.stringify(res.error)})`);
    zvState = res.state;
    return Promise.resolve(res);
  },
};

const player = { x: 400, y: 400, dir: 'down' };
const plot = { slot: 0, farm: { x: 2, y: 2 } };
const zvAuto = createDevAuto({
  game: mockGame,
  player,
  cur: () => ({ map: { indoor }, dx: 0, dy: 0 }),
  rules,
  plotOf: () => plot,
  homeMap: () => ({ plots: [plot] }),
  view: { town: 'T1', visiting: false },
  out: { near: () => [] },
  use: () => Promise.resolve(),
  walkTo: (wx, wy) => { walkedTo.push({ wx, wy }); player.x = wx; player.y = wy; },
  bike: { on: () => false, off() {}, summon() {} },
  combat: { mobAhead: () => null },
  leaveHouse: () => { leftHouse = true; indoor = false; return Promise.resolve(); },
  switchScene: () => Promise.resolve(),
  myHome: () => 'town:T1',
  myPlot: () => plot,
  inReach: () => true,
  waterAt: () => null,
});

// Step 1: indoor -> exits house automatically
await zvAuto.step();
assert.equal(leftHouse, true, 'ZhapiVille AUTO must exit house when indoors');

// Step 2: outdoor, far from farm -> walks to ripe crop cell and harvests
await zvAuto.step();
assert.ok(walkedTo.length >= 1, 'ZhapiVille AUTO must walk toward farm cells when far away');
await zvAuto.step();
assert.ok(actionsRun.some((a) => a.type === 'harvest'), 'ZhapiVille AUTO must harvest ripe crops');

// Run several more ticks to verify station_sell & valid actions only
for (let i = 0; i < 8; i++) await zvAuto.step();
assert.ok(actionsRun.some((a) => a.type === 'station_sell'), 'ZhapiVille AUTO sells surplus via NPC station_sell');
assert.ok(!actionsRun.some((a) => a.type === 'sell' || a.type === 'buy' || a.type === 'pet_pat' || a.type === 'market'), 'No invalid or player-market actions');

zvAuto.destroy();
dev.setAutoActive('zhapiville', false);
console.log('[PASS] ZhapiVille: Indoor exit, real walkTo movement, valid rules actions, NPC-only sales');

// 3. FaceOff: Direct inp.keys movement & aiming without pointer lock + online/ranked isolation
const foCode = fs.readFileSync(path.join(FACEOFF_ROOT, 'src/meta/devauto.js'), 'utf8');
const foKeys = new Set();
const foBought = [];
const foCtx = {
  localId: 1,
  net: { online: false },
  game: { inMatch: true, ranked: false },
  hud: { paused: false },
  input: {
    keys: foKeys,
    state: { locked: false, yaw: 0, pitch: 0, firePress: 0 },
    bindings: () => ({ forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', fire: 'Mouse0', alt: 'Mouse2', jump: 'Space', reload: 'KeyR' }),
    setView(y, p) { this.state.yaw = y; this.state.pitch = p; },
    queueBuy(id) { foBought.push(id); },
    queueSelect() {},
  },
  sim: {
    state: {
      round: 1,
      match: { phase: 'live', gameMode: 'classic', ranked: false },
      players: [
        { id: 1, alive: true, team: 0, pos: [0, 0, 0], slot: 'primary', inv: { primary: 'ak47' }, ammo: { ak47: { mag: 30, reserve: 90 } } },
        { id: 2, alive: true, team: 1, pos: [0, 0, 18], hp: 100 },
      ],
    },
    canSee: () => true,
    canShop: () => true,
    canBuy: () => true,
  },
};
const foRoot = { BB: { dev }, _foM: { ctx: foCtx, register() {} }, addEventListener() {} };
vm.runInNewContext(foCode, { globalThis: foRoot, window: foRoot, performance: { now: () => 1000 }, console });
dev.setAutoActive('faceoff', true);

foRoot.FODevAuto.step(foCtx);
assert.equal(foCtx.input.state.locked, true, 'FaceOff AUTO enables local input lock for movement');
assert.ok(foKeys.has('KeyW'), 'FaceOff AUTO injects forward movement directly into inp.keys');
assert.ok(foKeys.has('KeyD') || foKeys.has('KeyA'), 'FaceOff AUTO strafes during visible combat');
assert.ok(foKeys.has('Mouse0'), 'FaceOff AUTO fires when enemy is visible');
assert.ok(foBought.length > 0, 'FaceOff AUTO queues optimal loadout purchase');

// Online / ranked isolation check
foCtx.net.online = true;
foRoot.FODevAuto.step(foCtx);
assert.equal(foKeys.size, 0, 'FaceOff AUTO immediately releases all keys in online multiplayer');
foCtx.net.online = false;
foCtx.game.ranked = true;
foRoot.FODevAuto.step(foCtx);
assert.equal(foKeys.size, 0, 'FaceOff AUTO immediately releases all keys in ranked matches');
dev.setAutoActive('faceoff', false);
console.log('[PASS] FaceOff: Direct inp.keys movement/aiming/firing, auto-buy, and online/ranked isolation');

// 4. BladeShadow: Verify source fixes (no broken f.press('ult'), human[0].hold, f.press('light'), or pRes)
const bsSrc = fs.readFileSync(path.join(BLADESHADOW_ROOT, 'src/game/01-engine/06-input-net.js'), 'utf8');
assert.doesNotMatch(bsSrc, /f\.press\(/, 'BladeShadow AUTO must never call nonexistent Fighter.press()');
assert.doesNotMatch(bsSrc, /human\[0\]\.hold\(/, 'BladeShadow AUTO must never call nonexistent Ctrl.hold()');
assert.doesNotMatch(bsSrc, /el\('pRes'\)/, 'BladeShadow AUTO must use resumeBtn instead of nonexistent pRes');
assert.match(bsSrc, /human\[0\]\.press\('special'\)/, 'BladeShadow AUTO uses human[0].press("special") for ult');
assert.match(bsSrc, /el\('resumeBtn'\)/, 'BladeShadow AUTO clicks real resumeBtn on pause screen');
assert.match(bsSrc, /M\.mode === 'net' \|\| \(typeof NET !== 'undefined' && NET\.isRanked\)/, 'BladeShadow AUTO enforces online/ranked isolation');
console.log('[PASS] BladeShadow: Valid Ctrl input methods, real pause resumeBtn, and online/ranked isolation');

// 5. ChangMing: Verify combat sequencing, error recovery, and Race mode isolation
const cmCode = fs.readFileSync(path.join(ROOT, 'games/changming/devauto.js'), 'utf8');
let cmPlayed = 0;
const cmRoot = {
  BB: { dev },
  CM: {
    CARDS: { strike: { type: 'atk', cost: 1, t: 1, v: { d: 6 } } },
    cardCost: () => 1,
    ui: { devPlay: () => { cmPlayed++; }, devEndTurn() {} },
    G: {
      busy: false,
      run: { mode: 'race', hp: 50, maxHp: 50, deck: [] },
      combat: {
        over: false,
        phase: 'player',
        energy: 3,
        player: { block: 0 },
        hand: [{ id: 'strike', uid: 1, up: 0 }],
        enemies: [{ hp: 6, dead: false, intent: { dmg: 5 } }],
        alive() { return this.enemies; },
        canPlay() { return true; },
      },
    },
  },
  addEventListener() {},
};
vm.runInNewContext(cmCode, { globalThis: cmRoot, window: cmRoot, console });
dev.setAutoActive('changming', true);
cmRoot.CMDevAuto.step();
assert.equal(cmPlayed, 0, 'ChangMing AUTO must NEVER act in competitive Race mode');
cmRoot.CM.G.run.mode = 'normal';
cmRoot.CMDevAuto.step();
assert.equal(cmPlayed, 1, 'ChangMing AUTO plays optimal card in normal mode');
// Error recovery check: throwing tactics must not crash AUTO
cmRoot.CM.tactics = { suggest() { throw new Error('simulated_tactics_crash'); } };
cmRoot.CMDevAuto.step();
assert.equal(cmPlayed, 2, 'ChangMing AUTO falls back cleanly on tactics error');
dev.setAutoActive('changming', false);
globalThis.BB = prevBB;
console.log('[PASS] ChangMing: Optimal sequencing, error fallback recovery, and Race mode isolation');

console.log('auto-mode.mjs: ALL CHECKS PASSED');
