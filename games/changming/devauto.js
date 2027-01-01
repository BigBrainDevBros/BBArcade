/* ChangMing Autonomous AUTO Mode (Real-Save Direct Operation, Tactical AI & Error Recovery).
 * - Operates directly on the active save (real save on normal pages; isolated copy only in Sandbox Mode).
 * - Syncs all native AUTO buttons (header #cm-dev-auto, title, finish, settings) on desktop and mobile.
 * - Uses CM.tactics.suggest() for combat (with heuristic fallback & smart potion usage) and scoreCard() for picks.
 * - Automatically proceeds through title, slots, ascension, intro, map, rewards, rests, shops, events, and finish
 *   screens with error recovery and stuck-overlay watchdog, while remaining strictly excluded from competitive Race mode.
 */
(function (root) {
  'use strict';

  function logDiag(level, msg) {
    try {
      var dev = root.BB && root.BB.dev;
      if (dev && typeof dev.recordDiag === 'function') dev.recordDiag('changming', level, msg, null);
    } catch (_) {}
  }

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

  /** Score a card for deck-building decisions (reward picking, replacement, upgrading). */
  function scoreCard(card, cardsMap) {
    if (!card) return -100;
    var def = getCardDef(card, cardsMap);
    var type = (def && def.type) || card.type || '';
    if (type === 'curse' || (root.CM && typeof root.CM.isCurse === 'function' && root.CM.isCurse(card))) {
      return -100;
    }
    var rar = (def && def.rar) || card.rar || 'c';
    var rarScore = rar === 'r' ? 45 : rar === 'u' ? 28 : rar === 's' ? 4 : 16;
    var vals = getVals(card, def);
    var cost = typeof vals.cost === 'number' ? vals.cost : (typeof card.cost === 'number' ? card.cost : 1);
    if (cost < 0) cost = 1;
    var dmg = cardDmg(card, def, vals);
    var blk = cardBlock(card, def, vals);
    var score = rarScore;
    if (card.up) score += 12;
    if (type === 'pow' || type === 'power') score += 14;
    if (vals.draw && vals.draw > 0) score += vals.draw * 8;
    else if (card.draw && card.draw > 0) score += card.draw * 8;
    score += ((dmg + blk * 1.05) / Math.max(0.5, cost)) * 1.5;
    return Math.round(score * 10) / 10;
  }

  function intentDmgOf(c, e) {
    if (!e || e.dead || e.hp <= 0) return 0;
    var it = (c && typeof c.intent === 'function') ? c.intent(e) : e.intent;
    if (!it) return 0;
    if (typeof it.dmg === 'number') return it.dmg * (it.hits || 1);
    if (typeof it.d === 'number') return it.d * (it.n || it.hits || 1);
    if (it.type === 'attack' && typeof it.val === 'number') return it.val * (it.hits || 1);
    return 0;
  }

  function incomingDamage(c, enemies) {
    if (!Array.isArray(enemies)) return 0;
    var sum = 0;
    for (var i = 0; i < enemies.length; i++) sum += intentDmgOf(c, enemies[i]);
    return sum;
  }

  /** Choose the optimal card & target for the current ChangMing combat state. */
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
        type: (def && def.type) || card.type || '',
        draw: (vals.draw || card.draw || 0)
      });
    }
    if (!playable.length) return { action: 'endTurn' };

    // 1. Free 0-cost draw / buff / power cards first
    for (var z = 0; z < playable.length; z++) {
      if (playable[z].cost === 0 && (playable[z].draw > 0 || playable[z].type === 'pow' || playable[z].type === 'power' || playable[z].type === 'buff')) {
        return { action: 'play', index: playable[z].i, card: playable[z].card, target: playable[z].needsTarget ? enemies[0] : null };
      }
    }

    // 2. Lethal check: prioritize killing highest incoming-damage enemy first
    var threats = enemies.slice().sort(function (a, b) { return intentDmgOf(c, b) - intentDmgOf(c, a) || a.hp - b.hp; });
    for (var j = 0; j < threats.length; j++) {
      for (var p = 0; p < playable.length; p++) {
        if (playable[p].dmg >= threats[j].hp) {
          return { action: 'play', index: playable[p].i, card: playable[p].card, target: playable[p].needsTarget || !cardsMap ? threats[j] : null };
        }
      }
    }

    // 3. Defense check using live enemy intent
    var needBlock = incomingDamage(c, enemies) - ((c.player && c.player.block) || 0);
    if (needBlock > 0) {
      var bestBlk = null;
      for (var b = 0; b < playable.length; b++) {
        var blk = playable[b].block;
        if (blk <= 0) continue;
        if (!bestBlk) { bestBlk = playable[b]; continue; }
        var curGap = Math.abs(bestBlk.block - needBlock);
        var nextGap = Math.abs(blk - needBlock);
        if ((blk >= needBlock && bestBlk.block < needBlock) || (blk >= needBlock && bestBlk.block >= needBlock && nextGap < curGap) || (blk < needBlock && blk > bestBlk.block)) {
          bestBlk = playable[b];
        }
      }
      if (bestBlk) return { action: 'play', index: bestBlk.i, card: bestBlk.card, target: bestBlk.needsTarget ? threats[0] : null };
    }

    // 4. Powers / buffs / draw early
    for (var q = 0; q < playable.length; q++) {
      var t = playable[q].type;
      if (t === 'pow' || t === 'power' || t === 'buff' || playable[q].draw > 0) {
        return { action: 'play', index: playable[q].i, card: playable[q].card, target: playable[q].needsTarget ? threats[0] : null };
      }
    }

    // 5. Highest damage-per-energy attack (with AoE multiplier) targeting highest-threat / lowest-HP enemy
    var target = threats[0];
    var bestAtk = null;
    var bestScore = -1;
    for (var k = 0; k < playable.length; k++) {
      var mult = (!playable[k].needsTarget && playable[k].dmg > 0 && enemies.length >= 2) ? enemies.length : 1;
      var dpe = playable[k].dmg > 0 ? (playable[k].dmg * mult) / Math.max(0.5, playable[k].cost) : (playable[k].block > 0 ? 0.4 : 0.2);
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
    var dev = root.BB && root.BB.dev;
    var allowed = !!(dev && typeof dev.isAutoEnabled === 'function' && dev.isAutoEnabled('changming'));
    var active = allowed && dev.isAutoActive('changming');
    var btns = document.querySelectorAll('#cm-dev-auto, [data-cm-auto]');
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      btn.hidden = !allowed;
      if (btn.classList.contains('btn')) btn.classList.toggle('pale', !active);
      else btn.classList.toggle('on', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      var span = btn.querySelector('span');
      if (span) span.textContent = 'AUTO';
    }
  }

  function tryUsePotion(CM, cm) {
    if (typeof document === 'undefined' || !CM || !CM.G || !CM.G.run) return false;
    var run = CM.G.run;
    var hpRatio = run.maxHp > 0 ? run.hp / run.maxHp : 1;
    var enemies = typeof cm.alive === 'function' ? cm.alive() : (cm.enemies || []);
    var incoming = incomingDamage(cm, enemies);
    var danger = hpRatio < 0.35 || (incoming > ((cm.player && cm.player.block) || 0) + run.hp * 0.45);
    if (!danger) return false;
    var potBtn = document.querySelector('[data-act="pot"]:not([disabled])');
    if (potBtn) {
      potBtn.click();
      return true;
    }
    return false;
  }

  function stepCombat(CM) {
    try {
      var cm = CM.G.combat;
      if (!cm || cm.over || cm.phase !== 'player' || CM.G.busy) return false;
      if (CM.G.run && CM.G.run.mode === 'race') return false;

      if (tryUsePotion(CM, cm)) return true;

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
      } else if (typeof document !== 'undefined') {
        var endBtn = document.querySelector('[data-act="end"]:not([disabled])');
        if (endBtn) endBtn.click();
      }
      return true;
    } catch (err) {
      logDiag('error', 'AUTO combat error: ' + (err && err.message ? err.message : String(err)));
      try {
        if (CM && CM.ui && typeof CM.ui.devEndTurn === 'function') CM.ui.devEndTurn();
      } catch (_) {}
      return false;
    }
  }

  function handlePickerOverlay(ov, CM) {
    try {
      var pk = ov._pick;
      if (!pk || !Array.isArray(pk.cells) || !pk.cells.length) return false;
      var o = pk.o || {};
      var cells = pk.cells;
      var okay = typeof pk.okay === 'function' ? pk.okay : function () { return true; };
      var cardsMap = CM.CARDS;
      var eligible = [];
      for (var i = 0; i < cells.length; i++) {
        var k = cells[i] && cells[i].k;
        if (k && okay(k)) eligible.push({ i: i, k: k, score: scoreCard(k, cardsMap) });
      }
      if (!eligible.length) {
        var skipBtn = ov.querySelector('[data-act="skip"]:not([disabled])');
        if (skipBtn) { skipBtn.click(); return true; }
        return false;
      }

      var title = o.title || '';
      var chosen = null;
      if (o.incoming) {
        eligible.sort(function (a, b) { return a.score - b.score; });
        var worst = eligible[0];
        var inScore = scoreCard(o.incoming, cardsMap);
        if (o.skip && inScore <= worst.score + 2) {
          var sk = ov.querySelector('[data-act="skip"]:not([disabled])');
          if (sk) { sk.click(); return true; }
        }
        chosen = worst;
      } else if (o.upgrade) {
        eligible.sort(function (a, b) { return b.score - a.score; });
        chosen = eligible[0];
      } else if (title.indexOf('解') >= 0 || title.indexOf('拿掉') >= 0) {
        eligible.sort(function (a, b) { return a.score - b.score; });
        chosen = eligible[0];
      } else {
        eligible.sort(function (a, b) { return b.score - a.score; });
        chosen = eligible[0];
      }

      var cardBtn = ov.querySelector('[data-act="pk"][data-i="' + chosen.i + '"]');
      var okBtn = ov.querySelector('[data-act="ok"]:not([disabled])');
      if (okBtn && cardBtn && cardBtn.classList.contains('sel')) {
        okBtn.click();
        return true;
      }
      if (cardBtn && !cardBtn.classList.contains('sel')) {
        cardBtn.click();
        return true;
      }
      if (okBtn) { okBtn.click(); return true; }
      return false;
    } catch (err) {
      logDiag('error', 'AUTO picker error: ' + (err && err.message ? err.message : String(err)));
      return false;
    }
  }

  function weakestDeckScore(run, cardsMap) {
    if (!run || !Array.isArray(run.deck) || !run.deck.length) return 0;
    var min = Infinity;
    for (var i = 0; i < run.deck.length; i++) {
      var s = scoreCard(run.deck[i], cardsMap);
      if (s < min) min = s;
    }
    return min;
  }

  var finishTicks = 0;
  var lastOverlayEl = null;
  var overlayStuckTicks = 0;

  function stepNonCombat(CM) {
    try {
      if (typeof document === 'undefined' || !CM || !CM.G) return;
      var run = CM.G.run;
      if (run && run.mode === 'race') return;

      // 1. Handle post-match finish screen: keep AUTO active and start the next match automatically.
      var fin = document.querySelector('.fin');
      if (fin || (run && run.over)) {
        overlayStuckTicks = 0;
        lastOverlayEl = null;
        finishTicks++;
        if (finishTicks < 3) return;
        finishTicks = 0;
        var nextMatch = document.querySelector('[data-act="ascgo"], [data-act="again"]');
        if (nextMatch) { nextMatch.click(); return; }
        var homeBtn = document.querySelector('[data-act="home"]');
        if (homeBtn) { homeBtn.click(); return; }
        return;
      }
      finishTicks = 0;

      // 2. Handle overlays (slots, ascension, act intro, picker, rewards, rest, shop, events, chest).
      var ov = document.getElementById('overlays');
      if (ov && ov.children.length > 0) {
        var topOv = ov.lastElementChild;
        if (topOv === lastOverlayEl) overlayStuckTicks++;
        else { lastOverlayEl = topOv; overlayStuckTicks = 0; }

        // Watchdog recovery if an unknown or stubborn overlay stalls for > 8 ticks
        if (overlayStuckTicks >= 8) {
          overlayStuckTicks = 0;
          var fallbackBtn = topOv.querySelector('[data-act="leave"]:not([disabled]), [data-act="close"]:not([disabled]), [data-act="skip"]:not([disabled]), [data-act="rskip"]:not([disabled]), button:not([disabled])');
          if (fallbackBtn) { fallbackBtn.click(); return; }
        }

        // Card picker with metadata
        if (topOv && topOv._pick) {
          if (handlePickerOverlay(topOv, CM)) return;
        }

        // Slots overlay
        if (ov.querySelector('.sv')) {
          var svGo = ov.querySelector('[data-act="sv-go"]');
          if (svGo) { svGo.click(); return; }
          var svNew = ov.querySelector('[data-act="sv-new"]');
          if (svNew) { svNew.click(); return; }
          return;
        }

        // Ascension picker
        if (ov.querySelector('.asc')) {
          var ascGo = ov.querySelector('[data-act="asc-go"]:not([disabled])');
          if (ascGo) { ascGo.click(); return; }
        }

        // Act intro
        if (ov.querySelector('.sheet.intro')) {
          var introGo = ov.querySelector('[data-act="close"]');
          if (introGo) { introGo.click(); return; }
        }

        var confirmBtn = ov.querySelector('[data-act="ok"]:not([disabled]), [data-act="confirm"]:not([disabled])');
        if (confirmBtn) { confirmBtn.click(); return; }

        var brel = ov.querySelector('[data-act="brel"]');
        if (brel) { brel.click(); return; }

        // Post-combat card rewards: score all options and pick best if better than weakest deck card
        var rcards = ov.querySelectorAll('[data-act="rcard"]');
        if (rcards.length) {
          var rwCards = (run && run.node && run.node.rw && run.node.rw.r && run.node.rw.r.cards) || null;
          if (Array.isArray(rwCards) && rwCards.length) {
            var bestIdx = 0;
            var bestSc = -Infinity;
            for (var i = 0; i < rwCards.length; i++) {
              var sc = scoreCard(rwCards[i], CM.CARDS);
              if (sc > bestSc) { bestSc = sc; bestIdx = i; }
            }
            var weakSc = weakestDeckScore(run, CM.CARDS);
            if (bestSc > weakSc + 2 || weakSc <= 6) {
              var pickBtn = ov.querySelector('[data-act="rcard"][data-i="' + bestIdx + '"]') || rcards[bestIdx] || rcards[0];
              if (pickBtn) { pickBtn.click(); return; }
            } else {
              var rskipBtn = ov.querySelector('[data-act="rskip"]:not([disabled])');
              if (rskipBtn) { rskipBtn.click(); return; }
            }
          }
          rcards[0].click();
          return;
        }

        var rnext = ov.querySelector('[data-act="rnext"]:not([disabled])');
        if (rnext) { rnext.click(); return; }

        var hpRatio = run && run.maxHp > 0 ? run.hp / run.maxHp : 1;
        var tea = ov.querySelector('[data-act="tea"]:not([disabled])');
        var hone = ov.querySelector('[data-act="hone"]:not([disabled])');
        if (tea || hone) {
          if (hpRatio < 0.72 && tea) tea.click();
          else if (hone) hone.click();
          else if (tea) tea.click();
          return;
        }

        // Shop: remove curse -> buy relic -> buy high-value card -> leave
        var buyx = ov.querySelector('[data-act="buyx"]:not([aria-disabled="true"])');
        if (buyx) { buyx.click(); return; }
        var buyr = ov.querySelector('[data-act="buyr"]:not([aria-disabled="true"])');
        if (buyr) { buyr.click(); return; }
        if (ov.querySelector('.shop') && run && run.node && run.node.shop && Array.isArray(run.node.shop.cards)) {
          var shopCards = run.node.shop.cards;
          var bestBuy = -1;
          var bestBuyScore = 28;
          for (var s = 0; s < shopCards.length; s++) {
            var bBtn = ov.querySelector('[data-act="buyc"][data-i="' + s + '"]:not([aria-disabled="true"])');
            if (!bBtn) continue;
            var bSc = scoreCard(shopCards[s], CM.CARDS);
            if (bSc >= bestBuyScore) { bestBuyScore = bSc; bestBuy = s; }
          }
          if (bestBuy >= 0) {
            var bb = ov.querySelector('[data-act="buyc"][data-i="' + bestBuy + '"]');
            if (bb) { bb.click(); return; }
          }
        }

        var evo = ov.querySelector('[data-act="evo"]:not([disabled])');
        if (evo) { evo.click(); return; }

        var go = ov.querySelector('[data-act="go"]:not([disabled])');
        if (go) { go.click(); return; }

        var rskip = ov.querySelector('[data-act="rskip"]:not([disabled])');
        if (rskip) { rskip.click(); return; }

        var evBtn = ov.querySelector('[data-act="ev"]:not([disabled]), [data-act="pick"]:not([disabled])');
        if (evBtn) { evBtn.click(); return; }

        var leaveBtn = ov.querySelector('[data-act="leave"]:not([disabled]), [data-act="close"]:not([disabled]), [data-act="skip"]:not([disabled])');
        if (leaveBtn) { leaveBtn.click(); return; }
        return;
      }
      lastOverlayEl = null;
      overlayStuckTicks = 0;

      // 3. Title screen: continue or start a new run automatically.
      if (!run && document.querySelector('.title')) {
        var cont = document.querySelector('[data-act="continue"]');
        if (cont) { cont.click(); return; }
        var start = document.querySelector('[data-act="start"]');
        if (start) { start.click(); return; }
        return;
      }

      // 4. Map navigation.
      if (!run) return;
      var mapHpRatio = run.maxHp > 0 ? run.hp / run.maxHp : 1;
      var nodes = Array.prototype.slice.call(document.querySelectorAll('.mapv .node.open[data-act="node"]'));
      if (nodes.length) {
        var order = mapHpRatio < 0.6
          ? ['rest', 'chest', 'fight', 'event', 'shop', 'elite', 'boss']
          : (mapHpRatio >= 0.72
            ? ['chest', 'elite', 'fight', 'event', 'rest', 'shop', 'boss']
            : ['chest', 'fight', 'event', 'rest', 'shop', 'elite', 'boss']);
        for (var n = 0; n < order.length; n++) {
          var found = nodes.find(function (el) { return el.classList.contains(order[n]); });
          if (found) { found.click(); return; }
        }
        nodes[0].click();
      }
    } catch (err) {
      logDiag('error', 'AUTO non-combat error: ' + (err && err.message ? err.message : String(err)));
    }
  }

  var timer = null;
  var wired = false;
  var busySince = 0;

  function step() {
    try {
      syncNativeButton();
      var dev = root.BB && root.BB.dev;
      if (!dev || !dev.isAutoActive('changming')) return;
      var CM = root.CM;
      if (!CM || !CM.G) return;
      if (CM.G.run && CM.G.run.mode === 'race') return;
      if (CM.G.busy) {
        if (!busySince) busySince = Date.now();
        if (Date.now() - busySince < 3200) return;
        CM.G.busy = false;
        busySince = 0;
      } else {
        busySince = 0;
      }
      if (CM.G.combat) stepCombat(CM);
      else stepNonCombat(CM);
    } catch (err) {
      logDiag('error', 'AUTO step error: ' + (err && err.message ? err.message : String(err)));
    }
  }

  function sync(active) {
    syncNativeButton();
    if (active && !timer) timer = setInterval(step, 420);
    else if (!active && timer) { clearInterval(timer); timer = null; lastOverlayEl = null; overlayStuckTicks = 0; }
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
      CM.ui.on('title', syncNativeButton);
      CM.ui.on('finish', syncNativeButton);
    }
  }

  function init() {
    wireUI();
    syncNativeButton();
    if (wired) return;
    if (!(root.BB && root.BB.dev && typeof root.BB.dev.onChange === 'function')) return;
    wired = true;
    if (root.BB.dev.isAutoActive('changming')) sync(true);
    root.BB.dev.onChange(function () {
      syncNativeButton();
      sync(root.BB.dev.isAutoActive('changming'));
    });
  }

  root.CMDevAuto = { chooseBestPlay: chooseBestPlay, scoreCard: scoreCard, step: step, mount: init, syncButton: syncNativeButton };

  init();
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('bb:dev-ready', init);
    root.addEventListener('DOMContentLoaded', init);
  }
  if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
    var mo = new MutationObserver(syncNativeButton);
    var startObs = function () { if (document.getElementById('view')) mo.observe(document.getElementById('view'), { childList: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObs, { once: true });
    else startObs();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
