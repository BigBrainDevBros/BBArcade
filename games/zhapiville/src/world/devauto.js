/* ZhapiVille Developer Auto Mode (Internal QA & 500x Gameplay Testing).
 * Visible and active ONLY when local developer access is active for the current page session.
 */
export function createDevAuto(ctx) {
  const { game, player, cur, rules, plotOf, homeMap, view, out, use } = ctx;
  let timer = null;
  let active = false;

  const devSpd = () => (globalThis.BB && globalThis.BB.dev && typeof globalThis.BB.dev.speedMultiplier === 'function' ? globalThis.BB.dev.speedMultiplier() : 1);

  function step() {
    const dev = globalThis.BB && globalThis.BB.dev;
    if (!dev || !dev.isAutoActive('zhapiville') || game.paused) return;
    const s = game.state;
    if (!s) return;

    // 1. Scan player's home farm plot cells: harvest -> water -> plant -> till
    const c = cur();
    if (c && !c.map.indoor && view && view.town) {
      const plot = plotOf(homeMap(view.town, s.slot), s.slot);
      if (plot && plot.farm) {
        const inv = s.inv || {};
        const seeds = Object.keys(inv).filter((k) => k.startsWith('seed_') && inv[k] > 0);
        for (let y = 0; y < 6; y++) {
          for (let x = 0; x < 6; x++) {
            let v;
            try { v = rules.cellView(s, x, y, game.now()); } catch (e) { continue; }
            if (v.crop && v.crop.ripe) {
              return game.act({ type: 'harvest', x, y }).catch(() => {});
            }
            if (v.tilled && v.crop && !v.wet) {
              return game.act({ type: 'water', x, y }).catch(() => {});
            }
            if (v.tilled && !v.crop && seeds.length) {
              return game.act({ type: 'plant', x, y, seed: seeds[0] }).catch(() => {});
            }
            if (!v.tilled) {
              return game.act({ type: 'till', x, y }).catch(() => {});
            }
          }
        }
      }

      // 2. Gather nearby ready outdoor resource nodes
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

  let mounted = false;
  function mountBtn() {
    if (mounted) return;
    if (!(globalThis.BB && globalThis.BB.dev && typeof globalThis.BB.dev.mountAutoButton === 'function')) return;
    mounted = true;
    globalThis.BB.dev.mountAutoButton({
      game: 'zhapiville',
      label: 'Auto',
      position: 'bottom-left',
      onToggle: sync
    });
    if (globalThis.BB.dev.isAutoActive('zhapiville')) sync(true);
    globalThis.BB.dev.onChange(() => sync(globalThis.BB.dev.isAutoActive('zhapiville')));
  }
  mountBtn();
  if (typeof window !== 'undefined') window.addEventListener('bb:dev-ready', mountBtn);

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
