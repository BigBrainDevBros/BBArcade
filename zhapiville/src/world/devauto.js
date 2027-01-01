/* ZhapiVille Developer Auto Mode (Continuous Autonomous Loop & 500x Gameplay Testing).
 * Driven by the native topbar/menu AUTO button; no floating developer overlay is mounted.
 */
export function createDevAuto(ctx) {
  const { game, cur, rules, plotOf, homeMap, view, out, use } = ctx;
  let timer = null;
  let active = false;
  let petTick = 0;
  let busy = false;
  let busyAt = 0;

  const devSpd = () => (globalThis.BB && globalThis.BB.dev && typeof globalThis.BB.dev.speedMultiplier === 'function' ? globalThis.BB.dev.speedMultiplier() : 1);

  function runAct(payload) {
    busy = true;
    busyAt = Date.now();
    return Promise.resolve(game.act(payload)).catch(() => {}).finally(() => { busy = false; });
  }

  function step() {
    const dev = globalThis.BB && globalThis.BB.dev;
    if (!dev || !dev.isAutoActive('zhapiville') || game.paused) return;
    if (busy && Date.now() - busyAt < 1200) return;
    busy = false;
    const s = game.state;
    if (!s) return;

    const inv = s.inv || {};

    // 0. Dismiss blocking tutorial/notice/level-up overlays automatically.
    if (typeof document !== 'undefined') {
      const dismiss = document.querySelector('.modal button.pri, .modal [data-act="ok"], .modal [data-act="close"], #intro-ok, .cz-notice .close');
      if (dismiss && dismiss.offsetParent !== null) {
        dismiss.click();
        return;
      }
    }

    // 0b. Restore stamina automatically by eating food when critically low.
    if (typeof s.stamina === 'number' && typeof s.maxStamina === 'number' && s.maxStamina > 0 && s.stamina / s.maxStamina < 0.15) {
      const foodKey = Object.keys(inv).find((k) => (k.startsWith('food_') || k.startsWith('dish_')) && inv[k] > 0);
      if (foodKey) return runAct({ type: 'eat', item: foodKey });
    }

    // 1. Auto-sell surplus harvested crops (keep loop flowing)
    const cropKeys = Object.keys(inv).filter((k) => k.startsWith('crop_') && inv[k] >= 10);
    if (cropKeys.length) {
      const ck = cropKeys[0];
      return runAct({ type: 'sell', item: ck, n: Math.floor(inv[ck] / 2) });
    }

    // 2. Scan player's home farm plot cells: harvest -> water -> plant -> till
    const c = cur();
    if (c && !c.map.indoor && view && view.town) {
      const plot = plotOf(homeMap(view.town, s.slot), s.slot);
      if (plot && plot.farm) {
        const seeds = Object.keys(inv).filter((k) => k.startsWith('seed_') && inv[k] > 0);
        // Auto-restock basic seeds when empty
        if (!seeds.length && (s.coins || 0) >= 10) {
          return runAct({ type: 'buy', item: 'seed_turnip', n: 5 });
        }
        for (let y = 0; y < 6; y++) {
          for (let x = 0; x < 6; x++) {
            let v;
            try { v = rules.cellView(s, x, y, game.now()); } catch (e) { continue; }
            if (v.crop && v.crop.ripe) {
              return runAct({ type: 'harvest', x, y });
            }
            if (v.tilled && v.crop && !v.wet) {
              return runAct({ type: 'water', x, y });
            }
            if (v.tilled && !v.crop && seeds.length) {
              return runAct({ type: 'plant', x, y, seed: seeds[0] });
            }
            if (!v.tilled) {
              return runAct({ type: 'till', x, y });
            }
          }
        }
      }

      // 3. Gather nearby ready outdoor resource nodes
      if (out && typeof out.near === 'function') {
        for (const r of out.near()) {
          if (!r || !r.map || !r.map.nodes) continue;
          const ready = r.map.nodes.find((n) => n.ready && !n.gone);
          if (ready && typeof use === 'function') {
            return use({ type: 'reap', of: { node: ready, region: r, wx: r.dx + ready.x, wy: r.dy + ready.y }, done: true, wx: r.dx + ready.x, wy: r.dy + ready.y });
          }
        }
      }
    }

    // 4. Periodic pet care rotating across all owned pets
    petTick++;
    if (petTick % 12 === 0 && Array.isArray(s.pets) && s.pets.length > 0) {
      const idx = Math.floor(petTick / 12) % s.pets.length;
      return runAct({ type: 'pet_pat', i: idx });
    }
  }

  function schedule() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!active) return;
    const ms = Math.max(40, Math.round(450 / Math.min(12, devSpd())));
    timer = setInterval(step, ms);
  }

  function sync(next) {
    active = !!next;
    schedule();
  }

  let wired = false;
  function init() {
    if (wired) return;
    if (!(globalThis.BB && globalThis.BB.dev && typeof globalThis.BB.dev.onChange === 'function')) return;
    wired = true;
    if (globalThis.BB.dev.isAutoActive('zhapiville')) sync(true);
    globalThis.BB.dev.onChange(() => sync(globalThis.BB.dev.isAutoActive('zhapiville')));
  }
  init();
  if (typeof window !== 'undefined') window.addEventListener('bb:dev-ready', init);

  // Listen for local sandbox-only test grants
  if (typeof window !== 'undefined') {
    window.addEventListener('bb:dev-grant', (ev) => {
      const g = ev && ev.detail;
      if (!g || g.game !== 'zhapiville' || !globalThis.BB || !globalThis.BB.dev || !globalThis.BB.dev.isSandbox()) return;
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
