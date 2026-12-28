/* ChangMing Developer Auto Mode (Full-Match Autonomous AI & Native Auto Button).
 * - Syncs the native #cm-dev-auto header button inside active match interfaces whenever Developer Mode is unlocked.
 * - Combat uses CM.tactics.suggest() (multi-step lookahead simulating draws, debuffs, buffs, and lethal lines).
 * - Automatically navigates rewards, rests, shops, events, chests, card pickers, and map nodes until run completion.
 * - Toggleable on or off at any time; stops cleanly when the run finishes (victory or defeat).
 */
(function (root) {
  'use strict';

  function getCardDef(card, cardsMap) {
    if (!card) return null;
    if (card.id && cardsMap && cardsMap[card.id]) return cardsMap[card.id];
    return card;
  }

  function getVals(card, def) {
    if (!card) return {};
    var base = (def && def.v) || {};
    var up = (card.up && def && def.u) || {};
    return Object.assign({}, card, base, up);
  }

  function getCost(card, costFn, vals) {
    if (!card) return 99;
    if (typeof costFn === 'function' && card.id) {
      var c = costFn(card);
      if (typeof c === 'number') return c;
    }
    if (typeof vals.cost === 'number') return vals.cost;
    if (typeof card.cost === 'number') return card.cost;
    return 1;
  }

  function cardDmg(card, def, vals) {
    if (typeof vals.d === 'number') return vals.d * (vals.hits || 1);
    if (typeof card.dmg === 'number') return card.dmg;
    if (typeof card.damage === 'number') return card.damage;
    return 0;
  }

  function cardBlock(card, def, vals) {
    if (typeof vals.b === 'number') return vals.b;
    if (typeof card.block === 'number') return card.block;
    if (typeof card.shield === 'number') return card.shield;
    return 0;
  }

  function incomingDamage(enemies) {
    if (!Array.isArray(enemies)) return 0;
    var sum = 0;
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (!e || e.dead || e.hp <= 0) continue;
      if (e.intent && typeof e.intent.dmg === 'number') {
        sum += e.intent.dmg * (e.intent.hits || 1);
      } else if (e.intent && typeof e.intent.d === 'number') {
        sum += e.intent.d * (e.intent.n || e.intent.hits || 1);
      } else if (e.intent && e.intent.type === 'attack' && typeof e.intent.val === 'number') {
        sum += e.intent.val * (e.intent.hits || 1);
      }
    }
    return sum;
  }

  /** Choose the optimal card & target for the current ChangMing combat state.
   *  Returns { action: 'play', index, card, target } or { action: 'endTurn' }.
   */
  function chooseBestPlay(c, cardsMap, costFn) {
    if (!c || !Array.isArray(c.hand)) return { action: 'endTurn' };
    var energy = typeof c.energy === 'number' ? c.energy : 0;
    var enemies = (typeof c.alive === 'function' ? c.alive() : (c.enemies || [])).filter(function (e) {
      return e && !e.dead && e.hp > 0;
    });
    if (!enemies.length) return { action: 'endTurn' };

    var playable = [];
    for (var i = 0; i < c.hand.length; i++) {
      var card = c.hand[i];
      if (!card || card.unplayable) continue;
      var def = getCardDef(card, cardsMap);
      var vals = getVals(card, def);
      var cost = getCost(card, costFn, vals);
      if (cost === -2) continue;
      if (typeof c.canPlay === 'function') {
        if (!c.canPlay(card, null)) continue;
      } else if (cost > energy) {
        continue;
      }
      playable.push({
        i: i,
        card: card,
        def: def,
        cost: cost === -1 ? Math.max(1, energy) : cost,
        needsTarget: !!(def && def.t),
        dmg: cardDmg(card, def, vals),
        block: cardBlock(card, def, vals),
        type: (def && def.type) || card.type || ''
      });
    }
    if (!playable.length) return { action: 'endTurn' };

    // 1. Lethal check
    for (var p = 0; p < playable.length; p++) {
      if (playable[p].dmg <= 0) continue;
      for (var j = 0; j < enemies.length; j++) {
        if (playable[p].dmg >= enemies[j].hp) {
          return { action: 'play', index: playable[p].i, card: playable[p].card, target: playable[p].needsTarget || !cardsMap ? enemies[j] : null };
        }
      }
    }

    // 2. Defense check
    var needBlock = incomingDamage(enemies) - ((c.player && c.player.block) || 0);
    if (needBlock > 0) {
      var bestBlk = null;
      for (var b = 0; b < playable.length; b++) {
        if (playable[b].block > 0 && (!bestBlk || playable[b].block > bestBlk.block)) bestBlk = playable[b];
      }
      if (bestBlk) return { action: 'play', index: bestBlk.i, card: bestBlk.card, target: bestBlk.needsTarget ? enemies[0] : null };
    }

    // 3. Powers / buffs / draw early
    for (var q = 0; q < playable.length; q++) {
      var t = playable[q].type;
      if (t === 'pow' || t === 'power' || t === 'buff' || (playable[q].card.draw && playable[q].card.draw > 0)) {
        return { action: 'play', index: playable[q].i, card: playable[q].card, target: playable[q].needsTarget ? enemies[0] : null };
      }
    }

    // 4. Highest damage-per-energy attack targeting lowest-HP living enemy
    var target = enemies.slice().sort(function (a, b) { return a.hp - b.hp; })[0];
    var bestAtk = null;
    var bestScore = -1;
    for (var k = 0; k < playable.length; k++) {
      var dpe = playable[k].dmg > 0 ? playable[k].dmg / Math.max(0.5, playable[k].cost) : (playable[k].block > 0 ? 0.4 : 0.2);
      if (dpe > bestScore) { bestScore = dpe; bestAtk = playable[k]; }
    }
    if (bestAtk) {
      var tgt = bestAtk.needsTarget ? target : (!cardsMap && bestAtk.dmg > 0 ? target : null);
      return { action: 'play', index: bestAtk.i, card: bestAtk.card, target: tgt };
    }

    return { action: 'endTurn' };
  }

  function syncNativeButton() {
    if (typeof document === 'undefined') return;
    var btn = document.getElementById('cm-dev-auto');
    if (!btn) return;
    var dev = root.BB && root.BB.dev;
    var allowed = !!(dev && typeof dev.isAutoEnabled === 'function' && dev.isAutoEnabled('changming'));
    var active = allowed && dev.isAutoActive('changming');
    btn.hidden = !allowed;
    btn.classList.toggle('on', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    var span = btn.querySelector('span');
    if (span) span.textContent = active ? 'Auto ON' : 'Auto';
  }

  function stepCombat(CM) {
    var cm = CM.G.combat;
    if (!cm || cm.over || cm.phase !== 'player' || CM.G.busy) return false;

    if (CM.tactics && typeof CM.tactics.suggest === 'function') {
      try {
        var plan = CM.tactics.suggest(cm, CM.G.run);
        if (Array.isArray(plan) && plan.length > 0) {
          var mv = plan[0];
          var card = cm.hand.find(function (k) { return k && k.uid === mv.uid; });
          var target = mv.target ? cm.enemies.find(function (e) { return e && e.uid === mv.target; }) : null;
          if (card && cm.canPlay(card, target) && CM.ui && typeof CM.ui.devPlay === 'function') {
            CM.ui.devPlay(card, target || null);
            return true;
          }
        } else if (CM.ui && typeof CM.ui.devEndTurn === 'function') {
          CM.ui.devEndTurn();
          return true;
        }
      } catch (e) { /* fall through to heuristic */ }
    }

    var move = chooseBestPlay(cm, CM.CARDS, CM.cardCost);
    if (move.action === 'play' && CM.ui && typeof CM.ui.devPlay === 'function') {
      CM.ui.devPlay(move.card, move.target || null);
    } else if (CM.ui && typeof CM.ui.devEndTurn === 'function') {
      CM.ui.devEndTurn();
    }
    return true;
  }

  function stepNonCombat(CM) {
    if (typeof document === 'undefined' || !CM || !CM.G || !CM.G.run) return;
    var run = CM.G.run;
    if (run.over) {
      if (root.BB && root.BB.dev) root.BB.dev.setAutoActive('changming', false);
      syncNativeButton();
      return;
    }

    var hpRatio = run.maxHp > 0 ? run.hp / run.maxHp : 1;
    var ov = document.getElementById('overlays');
    if (ov && ov.children.length > 0) {
      var confirmBtn = ov.querySelector('[data-act="ok"]:not([disabled]), [data-act="confirm"]:not([disabled])');
      if (confirmBtn) { confirmBtn.click(); return; }

      var brel = ov.querySelector('[data-act="brel"]');
      if (brel) { brel.click(); return; }

      var rcards = ov.querySelectorAll('[data-act="rcard"]');
      if (rcards.length) { rcards[0].click(); return; }

      var rnext = ov.querySelector('[data-act="rnext"]:not([disabled])');
      if (rnext) { rnext.click(); return; }

      var tea = ov.querySelector('[data-act="tea"]:not([disabled])');
      var hone = ov.querySelector('[data-act="hone"]:not([disabled])');
      if (tea || hone) {
        if (hpRatio < 0.72 && tea) tea.click();
        else if (hone) hone.click();
        else if (tea) tea.click();
        return;
      }

      var buyr = ov.querySelector('[data-act="buyr"]:not([aria-disabled="true"])');
      if (buyr) { buyr.click(); return; }
      var buyx = ov.querySelector('[data-act="buyx"]:not([aria-disabled="true"])');
      if (buyx) { buyx.click(); return; }

      var evo = ov.querySelector('[data-act="evo"]:not([disabled])');
      if (evo) { evo.click(); return; }

      var pickCard = ov.querySelector('.card:not(.no):not([aria-disabled="true"])');
      if (pickCard && ov.querySelector('.pick, .picker')) { pickCard.click(); return; }

      var go = ov.querySelector('[data-act="go"]:not([disabled])');
      if (go) { go.click(); return; }

      var rskip = ov.querySelector('[data-act="rskip"]:not([disabled])');
      if (rskip) { rskip.click(); return; }
      return;
    }

    var nodes = Array.prototype.slice.call(document.querySelectorAll('.mapv .node.open[data-act="node"]'));
    if (nodes.length) {
      var order = hpRatio < 0.6
        ? ['rest', 'chest', 'fight', 'event', 'shop', 'elite', 'boss']
        : (hpRatio >= 0.72
          ? ['chest', 'elite', 'fight', 'event', 'rest', 'shop', 'boss']
          : ['chest', 'fight', 'event', 'rest', 'shop', 'elite', 'boss']);
      for (var i = 0; i < order.length; i++) {
        var found = nodes.find(function (n) { return n.classList.contains(order[i]); });
        if (found) { found.click(); return; }
      }
      nodes[0].click();
    }
  }

  var timer = null;
  var mounted = false;

  function step() {
    syncNativeButton();
    var dev = root.BB && root.BB.dev;
    if (!dev || !dev.isAutoActive('changming')) return;
    var CM = root.CM;
    if (!CM || !CM.G || CM.G.busy) return;
    if (CM.G.combat) stepCombat(CM);
    else stepNonCombat(CM);
  }

  function sync(active) {
    syncNativeButton();
    if (active && !timer) timer = setInterval(step, 420);
    else if (!active && timer) { clearInterval(timer); timer = null; }
  }

  function wireUI() {
    var CM = root.CM;
    if (!CM || !CM.ui || !CM.ui.ACT) return;
    if (!CM.ui.ACT.devauto) {
      CM.ui.ACT.devauto = function () {
        var dev = root.BB && root.BB.dev;
        if (!dev || !dev.isAutoEnabled('changming')) return;
        var next = dev.setAutoActive('changming', !dev.isAutoActive('changming'));
        sync(next);
      };
    }
    if (typeof CM.ui.on === 'function' && !CM.ui._devAutoHooked) {
      CM.ui._devAutoHooked = true;
      CM.ui.on('combat', syncNativeButton);
      CM.ui.on('turn', syncNativeButton);
    }
  }

  function mountBtn() {
    wireUI();
    syncNativeButton();
    if (mounted) return;
    if (!(root.BB && root.BB.dev && typeof root.BB.dev.mountAutoButton === 'function')) return;
    mounted = true;
    root.BB.dev.mountAutoButton({
      game: 'changming',
      label: 'Auto',
      position: 'bottom-left',
      onToggle: sync
    });
    if (root.BB.dev.isAutoActive('changming')) sync(true);
    root.BB.dev.onChange(function () {
      syncNativeButton();
      sync(root.BB.dev.isAutoActive('changming'));
    });
  }

  root.CMDevAuto = { chooseBestPlay: chooseBestPlay, step: step, mount: mountBtn, syncButton: syncNativeButton };

  mountBtn();
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('bb:dev-ready', mountBtn);
    root.addEventListener('DOMContentLoaded', mountBtn);
  }
  if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
    var mo = new MutationObserver(syncNativeButton);
    var startObs = function () { if (document.getElementById('view')) mo.observe(document.getElementById('view'), { childList: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObs, { once: true });
    else startObs();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
