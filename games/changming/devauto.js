/* ChangMing Developer Auto Mode (Optimal Card Selection & Sequencing).
 * Drives the real ChangMing combat engine (CM.G.combat, CM.CARDS, CM.ui.devPlay / devEndTurn).
 * Also remains unit-testable with mock combat states via CMDevAuto.chooseBestPlay().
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

    // 1. Lethal check: kill a living enemy immediately if possible
    for (var p = 0; p < playable.length; p++) {
      if (playable[p].dmg <= 0) continue;
      for (var j = 0; j < enemies.length; j++) {
        if (playable[p].dmg >= enemies[j].hp) {
          return { action: 'play', index: playable[p].i, card: playable[p].card, target: playable[p].needsTarget || !cardsMap ? enemies[j] : null };
        }
      }
    }

    // 2. Defense check: play highest-value block card when incoming damage exceeds current block
    var needBlock = incomingDamage(enemies) - ((c.player && c.player.block) || 0);
    if (needBlock > 0) {
      var bestBlk = null;
      for (var b = 0; b < playable.length; b++) {
        if (playable[b].block > 0 && (!bestBlk || playable[b].block > bestBlk.block)) bestBlk = playable[b];
      }
      if (bestBlk) return { action: 'play', index: bestBlk.i, card: bestBlk.card, target: bestBlk.needsTarget ? enemies[0] : null };
    }

    // 3. Powers / buffs / draw early for optimal turn sequencing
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

  var timer = null;
  var mounted = false;

  function step() {
    var dev = root.BB && root.BB.dev;
    if (!dev || !dev.isAutoActive('changming')) return;
    var CM = root.CM;
    if (!CM || !CM.G || CM.G.busy) return;
    var cm = CM.G.combat;
    if (!cm || cm.over || cm.phase !== 'player') return;
    var move = chooseBestPlay(cm, CM.CARDS, CM.cardCost);
    if (move.action === 'play' && CM.ui && typeof CM.ui.devPlay === 'function') {
      CM.ui.devPlay(move.card, move.target || null);
    } else if (CM.ui && typeof CM.ui.devEndTurn === 'function') {
      CM.ui.devEndTurn();
    }
  }

  function sync(active) {
    if (active && !timer) timer = setInterval(step, 380);
    else if (!active && timer) { clearInterval(timer); timer = null; }
  }

  function mountBtn() {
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
    root.BB.dev.onChange(function () { sync(root.BB.dev.isAutoActive('changming')); });
  }

  root.CMDevAuto = { chooseBestPlay: chooseBestPlay, step: step, mount: mountBtn };

  mountBtn();
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('bb:dev-ready', mountBtn);
    root.addEventListener('DOMContentLoaded', mountBtn);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
