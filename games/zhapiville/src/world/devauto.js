/* ZhapiVille Autonomous AUTO Mode (Real-Save Direct Operation & Intelligent Gameplay Loop).
 * - Operates directly on the active save (real save on normal pages; isolated copy only in Sandbox Mode).
 * - Uses real pathfinding (walkTo), bicycle riding for longer trips, valid rules/index.js actions,
 *   full 8x6 farm management, seasonal seed restocking, NPC-station surplus sales (never disrupts player market),
 *   outdoor resource gathering, fishing, cooking/eating buffs, egg/pet care, indoor exit & stuck/error recovery.
 */
export function createDevAuto(ctx) {
  const {
    game, player, cur, rules, plotOf, homeMap, view, out, use,
    walkTo, bike, combat, leaveHouse, switchScene, myHome, myPlot, inReach, waterAt,
    TILE = 16, PLOT_W = 8, PLOT_H = 6,
  } = ctx;

  let timer = null;
  let active = false;
  let busy = false;
  let busyAt = 0;
  let walkingUntil = 0;
  let walkGoal = null;
  let lastPos = null;
  let stuckTicks = 0;
  let consecutiveErrors = 0;
  let errorCooldownUntil = 0;
  let tickCount = 0;
  let lastWaterSpot = null;

  const devApi = () => (globalThis.BB && globalThis.BB.dev) || null;
  const devSpd = () => {
    const d = devApi();
    return d && typeof d.speedMultiplier === 'function' ? d.speedMultiplier() : 1;
  };
  const logDiag = (level, msg, data) => {
    try {
      const d = devApi();
      if (d && typeof d.recordDiag === 'function') d.recordDiag('zhapiville', level, msg, data || null);
    } catch (_) {}
  };

  function itemsMap() {
    return (game && game.content && game.content.ITEMS) || (rules && rules.CONTENT && rules.CONTENT.ITEMS) || {};
  }

  function recipesMap() {
    return (game && game.content && game.content.RECIPES) || (rules && rules.CONTENT && rules.CONTENT.RECIPES) || {};
  }

  function runAct(payload) {
    busy = true;
    busyAt = Date.now();
    return Promise.resolve()
      .then(() => game.act(payload))
      .then((res) => {
        if (res && res.ok === false && res.error) {
          consecutiveErrors++;
          logDiag('warn', 'AUTO action rejected: ' + payload.type + ' (' + (res.error.code || 'err') + ')', res.error);
          if (consecutiveErrors >= 4) {
            errorCooldownUntil = Date.now() + 2500;
            consecutiveErrors = 0;
          }
        } else {
          consecutiveErrors = 0;
        }
        return res;
      })
      .catch((err) => {
        consecutiveErrors++;
        logDiag('error', 'AUTO action error: ' + (err && err.message ? err.message : String(err)), { type: payload && payload.type });
        if (consecutiveErrors >= 3) {
          errorCooldownUntil = Date.now() + 2500;
          consecutiveErrors = 0;
        }
      })
      .finally(() => { busy = false; });
  }

  function runUse(target) {
    busy = true;
    busyAt = Date.now();
    return Promise.resolve()
      .then(() => use(target))
      .then(() => { consecutiveErrors = 0; })
      .catch((err) => {
        consecutiveErrors++;
        logDiag('error', 'AUTO use error: ' + (err && err.message ? err.message : String(err)), null);
      })
      .finally(() => { busy = false; });
  }

  function moveToward(wx, wy, thenTarget) {
    if (!player || typeof walkTo !== 'function') return false;
    const dist = Math.hypot(wx - player.x, wy - player.y);
    if (dist <= 26) {
      walkGoal = null;
      walkingUntil = 0;
      return false;
    }
    // Ride bicycle automatically for longer outdoor trips
    try {
      const c = cur && cur();
      if (bike && c && !c.map.indoor && dist > 120 && !bike.on() && typeof bike.summon === 'function') {
        bike.summon();
      }
    } catch (_) {}
    walkGoal = { x: wx, y: wy, startedAt: Date.now() };
    walkingUntil = Date.now() + Math.min(4500, Math.max(900, Math.round(dist * 18)));
    try {
      walkTo(wx, wy, thenTarget || null);
      return true;
    } catch (_) {
      walkGoal = null;
      walkingUntil = 0;
      return false;
    }
  }

  function checkWalking() {
    if (!player || !walkGoal) return false;
    const nowMs = Date.now();
    const dist = Math.hypot(walkGoal.x - player.x, walkGoal.y - player.y);
    if (dist <= 28) {
      walkGoal = null;
      walkingUntil = 0;
      stuckTicks = 0;
      lastPos = { x: player.x, y: player.y };
      return false;
    }
    if (lastPos) {
      const moved = Math.hypot(player.x - lastPos.x, player.y - lastPos.y);
      if (moved < 1.5) stuckTicks++;
      else stuckTicks = 0;
    }
    lastPos = { x: player.x, y: player.y };
    if (stuckTicks >= 4 || nowMs > walkingUntil) {
      // Stuck or timed out: clear current goal so next tick picks a fresh reachable task
      walkGoal = null;
      walkingUntil = 0;
      stuckTicks = 0;
      return false;
    }
    return true;
  }

  function dismissModals() {
    if (typeof document === 'undefined') return false;
    const selectors = [
      '.modal button.pri',
      '.modal [data-act="ok"]',
      '.modal [data-act="close"]',
      '#intro-ok',
      '.cz-notice .close',
      '.toast-close',
      '[data-modal-close]',
    ];
    for (const sel of selectors) {
      const btn = document.querySelector(sel);
      if (btn && btn.offsetParent !== null && !btn.disabled) {
        btn.click();
        return true;
      }
    }
    return false;
  }

  function pickSeasonalSeedToBuy(s, now) {
    const ITEMS = itemsMap();
    const coins = s.coins || 0;
    const candidates = [];
    for (const [id, it] of Object.entries(ITEMS)) {
      if (!it || it.cat !== 'seed' || !it.buy || it.buy > coins) continue;
      if (rules && typeof rules.plantable === 'function' && !rules.plantable(id, now, s)) continue;
      candidates.push({ id, buy: it.buy });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.buy - b.buy);
    return candidates[0];
  }

  function pickPlantableSeed(s, inv, now) {
    const ITEMS = itemsMap();
    const seeds = Object.keys(inv).filter((k) => {
      if (!(inv[k] > 0)) return false;
      const it = ITEMS[k];
      if (!it || it.cat !== 'seed') return false;
      if (rules && typeof rules.plantable === 'function') {
        try { return rules.plantable(k, now, s); } catch (_) { return false; }
      }
      return true;
    });
    return seeds.length ? seeds[0] : null;
  }

  function findNearbyWater(c) {
    if (!c || c.map.indoor || !player || typeof waterAt !== 'function') return null;
    const px = Math.floor(player.x / TILE);
    const py = Math.floor(player.y / TILE);
    for (let r = 1; r <= 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const wx = (px + dx) * TILE + 8;
          const wy = (py + dy) * TILE + 8;
          const w = waterAt(wx, wy);
          if (w) return { wx, wy, spot: w.spot || 'river' };
        }
      }
    }
    return null;
  }

  function step() {
    try {
      const dev = devApi();
      if (!dev || !dev.isAutoActive('zhapiville')) return;
      if (Date.now() < errorCooldownUntil) return;

      // 0. Always dismiss blocking modals/overlays even if game.paused is true
      if (dismissModals()) return;
      if (game.paused) return;

      if (busy && Date.now() - busyAt < 1400) return;
      busy = false;

      const s = game.state;
      if (!s) return;
      const now = typeof game.now === 'function' ? game.now() : Date.now();
      const inv = s.inv || {};
      const ITEMS = itemsMap();
      tickCount++;

      // 1. Handle active fishing first (never leave a cast hanging)
      if (s.fishing && s.fishing.token) {
        const f = s.fishing;
        const FISHING = (rules && rules.CONTENT && rules.CONTENT.FISHING) || { windowMs: 12000, minGameMs: 1500 };
        const spd = devSpd();
        const minMs = spd > 1 ? Math.max(60, Math.round((FISHING.minGameMs || 1500) / spd)) : (FISHING.minGameMs || 1500);
        if (now > f.biteAt + (FISHING.windowMs || 12000)) {
          return runAct({ type: 'fish_cancel' });
        }
        if (now >= f.biteAt + minMs) {
          return runAct({ type: 'fish_finish', token: f.token, quality: 0.78 });
        }
        return; // Wait for bite
      }

      // 2. If currently walking toward a target, let pathfinding finish unless stuck
      if (checkWalking()) return;

      // 3. Pet & Egg daily care (using valid rules/pet.js actions)
      if (tickCount % 6 === 0 && rules && typeof rules.petView === 'function') {
        try {
          const pv = rules.petView(s, now);
          if (pv.egg && pv.egg.ready) return runAct({ type: 'egg_hatch' });
          if (pv.canPat) return runAct({ type: 'egg_pat' });
          if (pv.gift) return runAct({ type: 'pet_gift' });
          if (pv.own && pv.own.length > 0 && !pv.fed && typeof rules.petFood === 'function' && rules.petFood(s)) {
            return runAct({ type: 'pet_feed' });
          }
        } catch (_) {}
      }

      // 4. Maintain food buff (eat valid food item or cook simple recipe if hungry)
      const isFull = rules && typeof rules.fullView === 'function' ? !!rules.fullView(s, now) : true;
      if (!isFull && tickCount % 5 === 0) {
        const foodKey = Object.keys(inv).find((k) => inv[k] > 0 && ITEMS[k] && ITEMS[k].cat === 'food' && ITEMS[k].fill);
        if (foodKey) return runAct({ type: 'eat', item: foodKey });
        // Try cooking a free/unlocked recipe if ingredients are available
        if (rules && typeof rules.canCook === 'function') {
          const RECIPES = recipesMap();
          for (const rid of Object.keys(RECIPES)) {
            if (ITEMS[rid] && ITEMS[rid].cat === 'food' && ITEMS[rid].fill && rules.canCook(s, rid, 1).ok) {
              return runAct({ type: 'cook', recipe: rid, n: 1 });
            }
          }
        }
      }

      // 5. Sell surplus crops/fish/forage to NPC station only (never touches player-to-player market)
      if (tickCount % 4 === 0) {
        const sellKey = Object.keys(inv).find((k) => {
          const n = inv[k] || 0;
          const it = ITEMS[k];
          if (!it || !it.sell || n < 12) return false;
          return it.cat === 'crop' || it.cat === 'fish' || it.cat === 'forage';
        });
        if (sellKey) {
          const sellN = Math.max(1, Math.floor(inv[sellKey] / 2));
          return runAct({ type: 'station_sell', item: sellKey, n: sellN });
        }
      }

      // 6. Scene awareness: if indoors, exit house to outdoors; if visiting another town, return home
      const c = cur && cur();
      if (!c || !c.map) return;
      if (c.map.indoor) {
        if (typeof leaveHouse === 'function') {
          busy = true;
          busyAt = Date.now();
          return Promise.resolve(leaveHouse()).catch(() => {}).finally(() => { busy = false; });
        }
        return;
      }
      if (view && view.visiting && typeof switchScene === 'function' && typeof myHome === 'function') {
        busy = true;
        busyAt = Date.now();
        return Promise.resolve(switchScene(myHome())).catch(() => {}).finally(() => { busy = false; });
      }

      // 7. Full 8x6 home farm management with real character movement
      const plot = typeof myPlot === 'function'
        ? myPlot()
        : (view && view.town && plotOf && homeMap ? plotOf(homeMap(view.town, s.slot), s.slot) : null);

      if (plot && plot.farm) {
        let seedKey = pickPlantableSeed(s, inv, now);
        if (!seedKey) {
          const buyPick = pickSeasonalSeedToBuy(s, now);
          if (buyPick) {
            const qty = Math.min(8, Math.max(1, Math.floor((s.coins || 0) / buyPick.buy)));
            return runAct({ type: 'shop_buy', item: buyPick.id, n: qty });
          }
        }

        // Find home region offset so coordinates match player's current world space
        let homeRegion = c;
        if (out && typeof out.near === 'function' && typeof myHome === 'function') {
          const hk = myHome();
          const found = out.near().find((r) => r && r.key === hk);
          if (found) homeRegion = found;
        }
        const ox = homeRegion ? (homeRegion.dx || 0) : 0;
        const oy = homeRegion ? (homeRegion.dy || 0) : 0;

        // Scan all PLOT_W x PLOT_H cells and pick highest-priority task (nearest first)
        let bestTask = null;
        for (let y = 0; y < PLOT_H; y++) {
          for (let x = 0; x < PLOT_W; x++) {
            let v;
            try { v = rules.cellView(s, x, y, now); } catch (_) { continue; }
            let action = null;
            let prio = 99;
            if (v.crop && v.crop.ripe) { action = { type: 'harvest', x, y }; prio = 1; }
            else if (v.tilled && v.crop && !v.wet) { action = { type: 'water', x, y }; prio = 2; }
            else if (v.tilled && !v.crop && seedKey) { action = { type: 'plant', x, y, seed: seedKey }; prio = 3; }
            else if (!v.tilled && seedKey) { action = { type: 'till', x, y }; prio = 4; }
            if (!action) continue;

            const wx = ox + (plot.farm.x + x) * TILE + 8;
            const wy = oy + (plot.farm.y + y) * TILE + 8;
            const dist = player ? Math.hypot(wx - player.x, wy - player.y) : 0;
            if (!bestTask || prio < bestTask.prio || (prio === bestTask.prio && dist < bestTask.dist)) {
              bestTask = { action, prio, dist, wx, wy };
            }
          }
        }

        if (bestTask) {
          if (player && bestTask.dist > 34 && typeof walkTo === 'function') {
            if (moveToward(bestTask.wx, bestTask.wy)) return;
          }
          if (bike && bike.on()) { try { bike.off(); } catch (_) {} }
          return runAct(bestTask.action);
        }
      }

      // 8. Combat self-defense if in wild with nearby hostile mob
      if (combat && typeof combat.mobAhead === 'function') {
        const mob = combat.mobAhead();
        if (mob && typeof combat.attack === 'function') {
          if (bike && bike.on()) { try { bike.off(); } catch (_) {} }
          try { combat.attack(mob); return; } catch (_) {}
        }
      }

      // 9. Gather nearest ready outdoor resource node (walk to it first!)
      if (out && typeof out.near === 'function' && typeof use === 'function') {
        let bestNode = null;
        for (const r of out.near()) {
          if (!r || !r.map || !Array.isArray(r.map.nodes)) continue;
          for (const n of r.map.nodes) {
            if (!n || !n.ready || n.gone) continue;
            const wx = (r.dx || 0) + n.x;
            const wy = (r.dy || 0) + n.y;
            const dist = player ? Math.hypot(wx - player.x, wy - player.y) : 0;
            if (!bestNode || dist < bestNode.dist) {
              bestNode = { node: n, region: r, wx, wy, dist };
            }
          }
        }
        if (bestNode) {
          const t = { type: 'reap', of: { node: bestNode.node, region: bestNode.region, wx: bestNode.wx, wy: bestNode.wy }, done: true, wx: bestNode.wx, wy: bestNode.wy };
          const reachable = typeof inReach === 'function' ? inReach(t) : bestNode.dist <= 34;
          if (!reachable && typeof walkTo === 'function') {
            if (moveToward(bestNode.wx, bestNode.wy + 6)) return;
          }
          if (bike && bike.on()) { try { bike.off(); } catch (_) {} }
          return runUse(t);
        }
      }

      // 10. Opportunistic fishing when near water and farm/nodes are idle
      const water = findNearbyWater(c) || lastWaterSpot;
      if (water) {
        lastWaterSpot = water;
        const dist = player ? Math.hypot(water.wx - player.x, water.wy - player.y) : 0;
        if (dist > 46 && typeof walkTo === 'function') {
          if (moveToward(water.wx, water.wy)) return;
        }
        if (bike && bike.on()) { try { bike.off(); } catch (_) {} }
        return runAct({ type: 'fish_start', spot: water.spot || 'river' });
      }
    } catch (err) {
      consecutiveErrors++;
      logDiag('error', 'AUTO loop error: ' + (err && err.message ? err.message : String(err)), null);
      if (consecutiveErrors >= 3) {
        errorCooldownUntil = Date.now() + 2500;
        consecutiveErrors = 0;
      }
    }
  }

  function schedule() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!active) return;
    const ms = Math.max(40, Math.round(420 / Math.min(12, devSpd())));
    timer = setInterval(step, ms);
  }

  function sync(next) {
    active = !!next;
    if (!active) {
      walkGoal = null;
      walkingUntil = 0;
      stuckTicks = 0;
      consecutiveErrors = 0;
    }
    schedule();
  }

  let wired = false;
  function init() {
    if (wired) return;
    const d = devApi();
    if (!d || typeof d.onChange !== 'function') return;
    wired = true;
    if (d.isAutoActive('zhapiville')) sync(true);
    d.onChange(() => sync(d.isAutoActive('zhapiville')));
  }
  init();
  if (typeof window !== 'undefined') window.addEventListener('bb:dev-ready', init);

  // Listen for local sandbox-only test grants (never applied on real saves)
  if (typeof window !== 'undefined') {
    window.addEventListener('bb:dev-grant', (ev) => {
      const g = ev && ev.detail;
      const d = devApi();
      if (!g || g.game !== 'zhapiville' || !d || !d.isSandbox()) return;
      const s = game.state;
      if (!s) return;
      if (g.kind === 'coins') s.coins = (s.coins || 0) + (g.amount || 0);
      else if (g.kind === 'xp') s.xp = (s.xp || 0) + (g.amount || 0);
      else if (g.kind === 'item' && g.item) {
        s.inv = s.inv || {};
        s.inv[g.item] = (s.inv[g.item] || 0) + (g.amount || 1);
      }
      if (typeof game.emit === 'function') game.emit('state', s);
    });
  }

  return { step, destroy: () => sync(false) };
}
