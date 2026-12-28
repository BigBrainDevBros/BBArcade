/* ChangMing Developer Auto Mode (Optimal Card Selection & Sequencing).
 * Visible and active ONLY when authorized server-side via BBArcade Developer Portal.
 */
(function () {
  'use strict';

  function cardCost(card) {
    if (!card) return 99;
    return typeof card.cost === 'number' ? card.cost : 1;
  }

  function cardDmg(card) {
    if (!card) return 0;
    if (typeof card.dmg === 'number') return card.dmg;
    if (typeof card.damage === 'number') return card.damage;
    return 0;
  }

  function cardBlock(card) {
    if (!card) return 0;
    if (typeof card.block === 'number') return card.block;
    if (typeof card.shield === 'number') return card.shield;
    return 0;
  }

  function incomingDamage(enemies) {
    if (!Array.isArray(enemies)) return 0;
    var sum = 0;
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (!e || e.hp <= 0) continue;
      if (e.intent && typeof e.intent.dmg === 'number') {
        sum += e.intent.dmg * (e.intent.hits || 1);
      } else if (e.intent && e.intent.type === 'attack' && typeof e.intent.val === 'number') {
        sum += e.intent.val * (e.intent.hits || 1);
      }
    }
    return sum;
  }

  /** Choose the optimal card index & target enemy for the current ChangMing combat state.
   *  Returns { action: 'play', index, target } or { action: 'endTurn' }.
   */
  function chooseBestPlay(c) {
    if (!c || !Array.isArray(c.hand)) return { action: 'endTurn' };
    var energy = typeof c.energy === 'number' ? c.energy : 0;
    var enemies = (c.enemies || []).filter(function (e) { return e && e.hp > 0; });
    if (!enemies.length) return { action: 'endTurn' };

    var playable = [];
    for (var i = 0; i < c.hand.length; i++) {
      var card = c.hand[i];
      if (!card) continue;
      if (card.unplayable) continue;
      if (cardCost(card) <= energy) playable.push({ i: i, card: card });
    }
    if (!playable.length) return { action: 'endTurn' };

    // 1. Lethal check: kill a living enemy immediately if possible
    for (var p = 0; p < playable.length; p++) {
      var d = cardDmg(playable[p].card);
      if (d <= 0) continue;
      for (var j = 0; j < enemies.length; j++) {
        if (d >= enemies[j].hp) {
          return { action: 'play', index: playable[p].i, target: enemies[j] };
        }
      }
    }

    // 2. Defense check: play highest-value block card when incoming damage exceeds current block
    var needBlock = incomingDamage(enemies) - ((c.player && c.player.block) || 0);
    if (needBlock > 0) {
      var bestBlk = null;
      for (var b = 0; b < playable.length; b++) {
        var bv = cardBlock(playable[b].card);
        if (bv > 0 && (!bestBlk || bv > cardBlock(bestBlk.card))) bestBlk = playable[b];
      }
      if (bestBlk) return { action: 'play', index: bestBlk.i, target: null };
    }

    // 3. Powers / buffs / draw early for optimal turn sequencing
    for (var q = 0; q < playable.length; q++) {
      var t = playable[q].card.type || '';
      if (t === 'power' || t === 'buff' || (playable[q].card.draw && playable[q].card.draw > 0)) {
        return { action: 'play', index: playable[q].i, target: null };
      }
    }

    // 4. Highest damage-per-energy attack targeting lowest-HP enemy
    var target = enemies.slice().sort(function (a, b) { return a.hp - b.hp; })[0];
    var bestAtk = null;
    var bestScore = -1;
    for (var k = 0; k < playable.length; k++) {
      var dmg = cardDmg(playable[k].card);
      var cost = Math.max(0.5, cardCost(playable[k].card));
      var score = dmg > 0 ? dmg / cost : 0.1;
      if (score > bestScore) { bestScore = score; bestAtk = playable[k]; }
    }
    if (bestAtk) {
      return { action: 'play', index: bestAtk.i, target: cardDmg(bestAtk.card) > 0 ? target : null };
    }

    return { action: 'endTurn' };
  }

  var timer = null;
  function step() {
    var dev = globalThis.BB && globalThis.BB.dev;
    if (!dev || !dev.isAutoActive('changming')) return;
    var cm = globalThis.G && globalThis.G.combat;
    if (!cm || cm.over || cm.turn !== 'player') return;
    var move = chooseBestPlay(cm);
    if (move.action === 'play' && typeof cm.play === 'function') {
      cm.play(move.index, move.target);
    } else if (typeof cm.endTurn === 'function') {
      cm.endTurn();
    }
  }

  function sync(active) {
    if (active && !timer) timer = setInterval(step, 420);
    else if (!active && timer) { clearInterval(timer); timer = null; }
  }

  globalThis.CMDevAuto = { chooseBestPlay: chooseBestPlay, step: step };

  if (globalThis.BB && globalThis.BB.dev && typeof globalThis.BB.dev.mountAutoButton === 'function') {
    globalThis.BB.dev.mountAutoButton({
      game: 'changming',
      label: 'Auto',
      position: 'bottom-left',
      onToggle: sync
    });
    if (globalThis.BB.dev.isAutoActive('changming')) sync(true);
    globalThis.BB.dev.onChange(function () { sync(globalThis.BB.dev.isAutoActive('changming')); });
  }
})();
