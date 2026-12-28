// 《长明》数值测试用的自动玩家：会算账的打牌 + 会挑牌的跑图。只在本机跑，不随页面发布。
// 用法：const B = require('./bot.cjs')(dir, opts)
const path = require('path');

module.exports = function load(dir, opts = {}) {
  delete globalThis.CM;
  for (const f of ['data.js', 'stages.js', 'engine.js', 'tactics.js']) { delete require.cache[require.resolve(path.join(dir, f))]; require(path.join(dir, f)); }
  const CM = globalThis.CM, CARDS = CM.CARDS;
  if (opts.patch) opts.patch(CM);
  if (process.env.TUNE) CM.TUNE = JSON.parse(process.env.TUNE);
  const W = opts.beam || +(process.env.BEAM || 6), DEPTH = 24;
  const HPS = +(process.env.HPS || 2.6), KB = +(process.env.KB || 18), PWS = +(process.env.PWS || 0.5);

  /* ---------- 战斗状态的拷贝 ---------- */
  const NOFX = { push() {}, length: 0 };
  function clone(c, run) {
    const n = Object.create(CM.Combat.prototype);
    for (const k in c) n[k] = c[k];
    n.run = run; n.rng = new CM.Rng(c.rng.s); n.fx = NOFX;
    const p = c.player; n.player = { isPlayer: true, hp: p.hp, maxHp: p.maxHp, block: p.block, st: Object.assign({}, p.st) };
    n.enemies = c.enemies.map(e => Object.assign({}, e, { st: Object.assign({}, e.st) }));
    const cp = k => ({ id: k.id, up: k.up, uid: k.uid, known: k.known, pt: k.pt, grow: k.grow });
    n.drawPile = c.drawPile.map(cp); n.hand = c.hand.map(cp); n.exh = c.exh.map(cp);
    return n;
  }

  /* ---------- 局面打分：假设现在就结束回合 ---------- */
  let T0 = 3;   // 估计这场还要打几回合：每次想牌前按台上剩的血定一次，想的过程中不变（否则会为了留着功牌的「价值」不肯打人）
  const horizon = c => Math.max(1, Math.min(8, c.alive().reduce((a, e) => a + e.hp + (e.def.phase2 && !e.p2 ? e.maxHp * 0.8 : 0), 0) / DPT[c.run.act]));
  const DPT = [16, 26, 34, 42, 50];
  function evalState(c) {
    const p = c.player, s = p.st;
    if (c.over === 'win') return 1e6 + p.hp * 100;
    if (c.over === 'lose') return -1e6;
    const al = c.alive();
    let blockEnd = p.block + (s.anchor || 0);
    if (c.has('sleeve') && blockEnd === 0) blockEnd = 4;
    let inc = 0, thorn = 0;
    const expAdj = s.expose === 1 ? 1 / 1.5 : 1;
    let hitsIn = 0;
    for (const e of al) { const it = c.intent(e); if (it.dmg) { inc += Math.floor(it.dmg * expAdj) * it.hits; hitsIn += it.hits; } }
    let loss = Math.max(0, inc - blockEnd);
    const left = Math.max(0, blockEnd - inc);
    for (const k of c.hand) if (k.id === 'boo') loss += 2;
    if (c.has('crown')) loss += c.hand.length ? 1 : 0;
    if (c.firstHpLoss && c.has('whitemask') && loss > 1) loss = 1;
    loss += Math.max(0, (s.burn || 0) - (c.has('shade') ? 2 : 0)) + Math.floor((s.burn || 0) / 2) * 0.6;
    const hp = p.hp - loss;
    if (hp <= 0) return -1e5 + hp * 10;
    const T = T0;
    let sc = 0;
    const frac = hp / p.maxHp;
    sc += HPS * (hp * (frac > 0.5 ? 1.7 : frac > 0.25 ? 2.3 : 3.2) - (frac <= 0.5 ? (0.5 - frac) * p.maxHp * 0.6 : 0));
    for (const e of al) {
      let work = e.hp;
      const b = e.st.burn || 0;
      if (b) { let bd = 0, x = b, n = 0; while (x > 0 && n < T + 1) { bd += x + (s.wildfire || 0); x = Math.floor(x / 2); n++; } work -= Math.min(e.hp, bd) * 0.85; }
      const te = Math.max(1, Math.min(4, e.hp / 14));
      if (e.st.thread) work -= Math.min(e.hp * 0.6, e.st.thread * 1.3 * te);
      if (e.st.expose > 1) work -= Math.min(e.hp * 0.4, (e.st.expose - 1) * 6);
      if (e.st.weary > 1) sc += Math.min(e.st.weary - 1, 2) * 3;
      if (e.st.might) sc -= e.st.might * 2 * te;
      sc -= work + KB;
    }
    sc += (s.thorns || 0) * Math.min(hitsIn, 4) * 0.9 + (s.hold || s.fortress ? Math.min(left * (s.hold ? 1 : 0.5), 16) * 0.7 : 0);
    sc += PWS * ((s.fortress || 0) * 5 * T + (s.prompter || 0) * 6 * T + ((s.thorns || 0) - (s.thornsOff || 0)) * 1.5 * T + (s.wildfire || 0) * 1.2 * T * al.length + (s.might || 0) * 2.5 * T + (s.poise || 0) * 1.6 * T + (s.anchor || 0) * 0.8 * T + (s.everlamp || 0) * 7 * T
      + (s.nextEnergy || 0) * 6 + (s.double || 0) * 0.9 * T + (s.rhythm ? (s.rhythm < 4 ? 8 : 6) : 0) * T + (s.snuff || 0) * 2.2 * T * al.length
      + (s.cinder || 0) * 0.3 * T + (s.weaver || 0) * 5 * T + (s.muddle || 0) * 0.5 * T);
    for (const k of c.hand) if (RETV[k.id]) sc += RETV[k.id];
    sc -= (s.drain || 0) * 7 + Math.max(0, (s.weary || 0) - 1) * 4 + Math.max(0, (s.fright || 0) - 1) * 3 + Math.max(0, (s.expose || 0) - 1) * 5;
    return sc;
  }
  const potential = c => c.energy * 5 + (c.player.st.mightTemp || 0) * 3;
  const RETV = { finale: 9, glow: 4, parry: 5 };
  const sig = c => c.hand.map(k => k.id + k.up).sort().join(',') + '|' + c.energy + '|' + c.player.block + '|' + c.player.hp + '|' +
    c.enemies.map(e => e.hp + ':' + (e.st.burn || 0) + ':' + (e.st.thread || 0) + ':' + (e.st.expose || 0) + ':' + (e.st.weary || 0) + ':' + (e.st.stun || 0)).join(',') + '|' +
    (c.player.st.might || 0) + ':' + (c.player.st.mightTemp || 0) + ':' + c.attacksThisTurn + ':' + c.cardsThisTurn + ':' + (c.player.st.thorns || 0) + ':' + (c.player.st.hold || 0) + ':' + c.drawPile.length + ':' + c.exh.length;

  /* ---------- 一回合的出牌计划 ----------
     先束搜索出几种不同的收尾，再各往前多演一回合（对手出招 + 我再打一手），挑平均下来最好的 */
  const LOOK = opts.look !== undefined ? opts.look : +(process.env.LOOK || 0), SAMP = opts.samp || +(process.env.SAMP || 2);
  /* 不偷看：没见过位置的牌在想象里重新洗一遍 */
  function reshuffle(c, prng) {
    const idx = [], unk = [];
    c.drawPile.forEach((k, i) => { if (!k.known) { idx.push(i); unk.push(k); } });
    prng.shuffle(unk); idx.forEach((i, j) => { c.drawPile[i] = unk[j]; });
  }
  function search(root, run, W, keepN) {
    const first = { sc: evalState(root), seq: [], c: root };
    const ends = [first]; let beam = [first];
    const seen = new Set([sig(root)]);
    for (let depth = 0; depth < DEPTH && beam.length; depth++) {
      const next = [];
      for (const st of beam) {
        const cc = st.c, tried = new Set();
        for (let i = 0; i < cc.hand.length; i++) {
          const k = cc.hand[i], def = CARDS[k.id];
          if (CM.cardCost(k) === -2) continue;
          const tg = def.t ? cc.alive() : [null];
          for (const t of tg) {
            const key = k.id + k.up + (k.grow || '') + (t ? t.uid : '');
            if (tried.has(key)) continue; tried.add(key);
            if (!cc.canPlay(k, t)) continue;
            const n = clone(cc, run);
            const nt = t ? n.enemies.find(e => e.uid === t.uid) : null;
            if (!n.play(i, nt)) continue;
            const sg = sig(n); if (seen.has(sg)) continue; seen.add(sg);
            const sc = evalState(n), o = { c: n, seq: st.seq.concat([{ uid: k.uid, t: t ? t.uid : 0 }]), sc, rk: sc + potential(n) };
            ends.push(o); if (!n.over) next.push(o);
          }
        }
      }
      next.sort((a, b) => b.rk - a.rk);
      beam = next.slice(0, W);
    }
    ends.sort((a, b) => b.sc - a.sc);
    return ends.slice(0, keepN || 1);
  }
  function plan(c, prng) {
    const run = Object.assign({}, c.run, { stats: Object.assign({}, c.run.stats) });
    const root = clone(c, run); reshuffle(root, prng); T0 = horizon(c);
    const ends = search(root, run, W, LOOK || 1);
    if (!LOOK || ends.length < 2 || ends[0].c.over) return ends[0].seq;
    const seeds = []; for (let s = 0; s < SAMP; s++) seeds.push(prng.int(1e9));
    let best = null;
    for (const e of ends) {
      if (e.sc < ends[0].sc - 40) continue;
      let v = 0;
      for (const s of seeds) {
        const n = clone(e.c, run), r = new CM.Rng(s); n.rng = new CM.Rng(s + 7); reshuffle(n, r);
        n.endTurn(); for (const x of n.enemies.slice()) n.enemyStep(x); n.startTurn();
        v += n.over ? evalState(n) : search(n, run, 2, 1)[0].sc;
      }
      v = v / SAMP + e.sc * 0.15;
      if (!best || v > best.v) best = { v, seq: e.seq };
    }
    return best.seq;
  }

  /* 每打一张都重新问一次 policy(c, prng) → {uid, target} | null（收手） */
  function byPolicy(c, prng) {
    let g = 0;
    while (!c.over && g++ < 150) {
      for (let n = 0; n < 60 && !c.over; n++) {
        const m = opts.policy(c, prng); if (!m) break;
        const i = c.hand.findIndex(k => k.uid === m.uid), t = m.target ? c.enemies.find(e => e.uid === m.target) : null;
        c.fx.length = 0;
        if (i < 0 || !c.play(i, t)) throw new Error('policy gave an illegal play ' + JSON.stringify(m));
      }
      if (c.over) break;
      c.endTurn(); for (const e of c.enemies.slice()) c.enemyStep(e); c.startTurn();
    }
    if (!c.over) { c.over = 'lose'; }
  }

  /* ---------- 打一场 ---------- */
  function playFight(c, prng, rec) {
    c.start();
    if (opts.policy) return byPolicy(c, prng);
    let guard = 0;
    while (!c.over && guard++ < 150) {
      let steps = 0, turnDmg = 0;
      while (!c.over && steps < 60) {
        const seq = plan(c, prng);
        if (!seq.length) break;
        let replan = false;
        for (const a of seq) {
          const i = c.hand.findIndex(k => k.uid === a.uid); if (i < 0) { replan = true; break; }
          const t = a.t ? c.enemies.find(e => e.uid === a.t) : null;
          if (a.t && (!t || t.dead)) { replan = true; break; }
          const k = c.hand[i], hl = c.hand.length, al0 = c.alive().length;
          const e0 = c.enemies.reduce((x, e) => x + e.hp + e.block, 0), b0 = c.player.block, h0 = c.player.hp, en0 = c.energy;
          c.fx.length = 0;
          if (!c.play(i, t)) { replan = true; break; }
          steps++;
          if (rec && rec.hist) { let sum = 0; for (const f of c.fx) if ((f.t === 'dmg' || f.t === 'burn') && !f.who.isPlayer) { const n = f.n + (f.blocked || 0); sum += n; if (n) rec.hist('hit', n); } if (sum) rec.hist('play', sum); }
          const dmg = e0 - c.enemies.reduce((x, e) => x + e.hp + e.block, 0);
          turnDmg += Math.max(0, dmg);
          if (rec) rec.card(k, { e: Math.max(0, en0 - c.energy), dmg: Math.max(0, dmg), blk: Math.max(0, c.player.block - b0), heal: Math.max(0, c.player.hp - h0), draw: Math.max(0, c.hand.length - (hl - 1)) }, c);
          if (c.over) break;
          if (c.hand.length !== hl - 1 || c.alive().length !== al0) { replan = true; break; }
        }
        if (!replan) break;
      }
      if (rec) { rec.turn(c, turnDmg); if (rec.hist) { rec.hist('turn', turnDmg); rec.hist('cards', c.cardsThisTurn); } }
      if (c.over) break;
      c.endTurn();
      for (const e of c.enemies.slice()) c.enemyStep(e);
      c.startTurn();
    }
    if (!c.over) throw new Error('combat did not end: ' + c.enemies.map(e => e.key));
  }

  /* ---------- 跑图的取舍 ---------- */
  const RAR = { s: 0, c: 2, u: 4, r: 6, x: -9 };
  const rate = opts.rate || (k => RAR[CARDS[k.id].rar] + (k.up ? 1 : 0));
  /* 搭配分：牌组里同一路的牌越多，这一路的牌越值钱；同名的牌拿多了掉价；还有几对点名的搭配 */
  const SYN = opts.syn !== undefined ? opts.syn : +(process.env.SYN || 0.12), DUP = +(process.env.DUP || 0.25);
  const FORCE = process.env.FORCE || opts.force;   // 逼着走某一路，用来比五种打法
  const PAIR = { weaver: 'line', skynet: 'line', reel: 'line', yank: 'line', cutloose: 'line', tug: 'line', slack: 'line', puppet: 'line', wildfire: 'fire', oilfire: 'fire', swallow: 'fire', kindle: 'fire',
    borrow: 'guard', armor: 'guard', fortress: 'guard', edge: 'guard', canter: 'tempo', ovation: 'tempo', rhythm: 'tempo', quick: 'tempo', stride: 'tempo', muddle: 'deck', cinder: 'deck', serial: 'deck' };
  const FW = +(process.env.FW || 1.5);
  let base0 = null;
  function shape(run) {
    if (!base0) { base0 = {}; CM.newRun({ seed: 'x' }).deck.forEach(k => (base0[k.id] = (base0[k.id] || 0) + 1)); }
    const own = Object.assign({}, base0), g = {}, n = {};
    run.deck.forEach(k => { n[k.id] = (n[k.id] || 0) + 1; if (own[k.id] > 0) { own[k.id]--; return; } const x = CARDS[k.id].g; g[x] = (g[x] || 0) + 1; });
    return { g, n };
  }
  function rk(k, run, sh) {
    if (CM.isCurse(k)) return -99;
    if (opts.pick && opts.pick !== 'any') { const c = CARDS[k.id], f = opts.pick; sh = sh || shape(run); let v = c.rar === 's' ? ((k.id === 'strike') !== /g/.test(f) ? 0 : 0.5) : 1 + (CM.hash(run.seed + '|' + k.id + '|' + run.act) % 1000) / 1000 * 0.5;
      if (f !== 'any2' && c.rar !== 's') { if (/z/.test(f) && CM.cardCost({ id: k.id, up: k.up }) === 0) v += 1; if (/b/.test(f) && CM.tactics._.tagged(k, 'block')) v += 1; if (/r/.test(f) && c.g !== 'free') v += Math.min(8, sh.g[c.g] || 0) * 0.3; if (/d/.test(f)) v -= 0.5 * ((sh.n[k.id] || 0) - (run.deck.indexOf(k) >= 0 ? 1 : 0)); }
      return v + (k.up ? 0.4 : 0); }
    if (opts.pick === 'any') return CARDS[k.id].rar === 's' ? 0 : 1 + (CM.hash(run.seed + '|' + k.id + '|' + run.act) % 1000) / 1000; const c = CARDS[k.id]; sh = sh || shape(run); let r = rate(k, sh);
    if (c.rar === 's') return r;
    if (c.g !== 'free') r += SYN * Math.min(8, sh.g[c.g] || 0) * (PAIR[k.id] ? 1.6 : 1);
    if (FORCE && c.g === FORCE) r += FW;
    const n = (sh.n[k.id] || 0) - (run.deck.indexOf(k) >= 0 ? 1 : 0);
    return r - DUP * n * (c.type === 'pow' || c.rar === 'r' ? 1.6 : 1);
  }
  const by = (list, run, dir) => { const sh = shape(run); return list.map(k => [k, rk(k, run, sh)]).sort((a, b) => dir * (a[1] - b[1])).map(x => x[0]); };
  const worst = run => by(run.deck.filter(k => !CM.isCurse(k)), run, 1)[0];
  const bestSpare = run => by(run.spare.filter(k => !CM.isCurse(k)), run, -1)[0];
  function swapIn(run, k) { const out = worst(run); if (out && rk(out, run) < rk(k, run)) { CM.swapCards(run, k, out); return true; } return false; }
  function gain(run, id, up) { return swapIn(run, CM.addCard(run, id, up)); }
  function upgradeBest(run) {
    const u = run.deck.filter(CM.canUpgrade); if (!u.length) return null;
    const gainOf = k => rate({ id: k.id, up: 1 }) - rate(k) + rate(k) * 0.01;
    const k = u.sort((a, b) => gainOf(b) - gainOf(a))[0]; k.up = 1; return k;
  }
  function check(run) { if (run.deck.length !== 30) throw new Error('deck size ' + run.deck.length); if (run.spare.some(CM.isCurse)) throw new Error('curse in spare'); }

  function chooseEvent(run, ev) {
    const miss = run.maxHp - run.hp, ok = ev.opts.filter(o => !o.need || o.need(run));
    const byT = t => ok.find(o => o.t === t);
    const want = {
      leak: () => (miss >= 18 ? '喝一口' : '接满一壶'),
      masks: () => (run.gold >= 60 ? '买一张' : run.hp > 40 ? '抢了就跑' : '摇摇头'),
      trunk: () => (run.hp > 30 ? '伸手去摸' : '盖上箱盖'),
      other: () => (run.maxHp > 40 ? '请它教一招' : '收下它的盘缠'),
      curtain: () => (run.hp < 35 ? '剪下自己的一角' : '用血补上颜色'),
      crowd: () => (run.hp > 40 ? '拼命演一段' : '细细磨一出'),
      tea: () => (miss >= 18 ? '喝碗粗茶' : '喝碗参茶'),
      thread: () => (miss >= 40 ? '系上试试' : '一把扯断'),
    }[ev.id];
    return (want && byT(want())) || ok[ok.length - 1];
  }

  function runOne(seed, len = 5, hooks = {}, asc = 0) {
    const run = CM.newRun({ seed, len, asc });
    if (opts.startDeck) run.deck = opts.startDeck.map(id => ({ id, up: 0 }));
    const ai = new CM.Rng(CM.hash(seed + 'ai'));
    const heal = { glow: 0, wick: 0, rest: 0, event: 0, act: 0 };
    const log = { heal, fights: [], picks: [], seen: [] };
    for (let step = 0; step < 200 && !run.over; step++) {
      const map = CM.genMap(run.seed, run.act);
      const opt = CM.reachable(run, map);
      if (!opt.length) throw new Error('no reachable node');
      const hpPct = run.hp / run.maxHp;
      const val = n => ({ fight: 3, event: 3.2, chest: 5, boss: 0, shop: run.gold >= 140 ? 4.5 : 1.5,
        elite: hpPct > 0.7 ? 5 : hpPct > 0.5 ? 1.5 : -5, rest: hpPct < 0.5 ? 8 : hpPct < 0.7 ? 4 : 2.5 }[n.type]) + ai.next() * 0.5;
      const pick = opt.slice().sort((a, b) => val(b) - val(a))[0];
      CM.enterNode(run, pick);
      const t = run.node.type;
      if (t === 'fight' || t === 'elite' || t === 'boss') {
        const enc = CM.encounterFor(run);
        if (hooks.snap) hooks.snap(run, enc);
        const c = CM.newCombat(run, enc, CM.rngFor(run, 'cmb|' + run.act + '|' + pick.r + '|' + pick.c));
        const hp0 = run.hp;
        const fr = { act: run.act, type: t, enc: enc.join('+'), hp0, turns: 0, maxTurn: 0, maxHit: 0, maxBlock: 0, maxBurn: 0, maxThread: 0, glow: 0 };
        const rec = { hist: hooks.hist ? (k, n) => hooks.hist(k, n, run.act) : null,
          card(k, d, cc) { if (k.id === 'glow') { fr.glow += d.heal; heal.glow += d.heal; } if (d.dmg > fr.maxHit) fr.maxHit = d.dmg; if (hooks.card) hooks.card(k, d, cc, run); },
          turn(cc, td) { fr.turns++; if (td > fr.maxTurn) fr.maxTurn = td; if (cc.player.block > fr.maxBlock) fr.maxBlock = cc.player.block;
            for (const e of cc.enemies) { if ((e.st.burn || 0) > fr.maxBurn) fr.maxBurn = e.st.burn; if ((e.st.thread || 0) > fr.maxThread) fr.maxThread = e.st.thread; } },
        };
        playFight(c, ai, rec);
        const before = c.player.hp;
        CM.finishCombat(run, c);
        fr.hp1 = run.over ? 0 : before; fr.win = c.over === 'win' ? 1 : 0;
        if (!run.over) heal.wick += run.hp - before;
        log.fights.push(fr);
        if (run.over) break;
        const rw = CM.rewardFor(run);
        run.gold += rw.gold;
        if (rw.relic) CM.gainRelic(run, rw.relic);
        if (rw.cards.length) {
          rw.cards.forEach(k => log.seen.push(k.id));
          const k = by(rw.cards, run, -1)[0];
          if (gain(run, k.id, k.up)) log.picks.push(k.id);
        }
        if (rw.bossRelics && rw.bossRelics.length) { const pref = ['lampstand', 'patched', 'mask', 'soul', 'seal', 'goldthread', 'crown']; CM.gainRelic(run, rw.bossRelics.slice().sort((a, b) => pref.indexOf(a) - pref.indexOf(b))[0]); }
        if (t === 'boss') { const h = run.hp; if (CM.afterBoss(run)) heal.act += run.hp - h; }
      } else if (t === 'rest') {
        if (hpPct < 0.6 && !CM.has(run, 'mask')) heal.rest += CM.heal(run, CM.restHeal(run));
        else upgradeBest(run);
      } else if (t === 'chest') { const rw = CM.rewardFor(run); run.gold += rw.gold; if (rw.relic) CM.gainRelic(run, rw.relic); }
      else if (t === 'shop') {
        const sh = CM.shopFor(run);
        const rc = CM.price(run, run.removeCost), cur = run.deck.find(CM.isCurse);
        if (cur && run.gold >= rc) { CM.dropCard(run, cur, bestSpare(run)); run.gold -= rc; run.removeCost += 25; }
        for (const r of sh.relics) { const p = CM.price(run, r.price); if (run.gold >= p) { run.gold -= p; CM.gainRelic(run, r.id); } }
        const cs = by(sh.cards, run, -1);
        for (const k of cs) { const p = CM.price(run, k.price), w = worst(run); if (run.gold >= p && w && rk(k, run) - rk(w, run) >= (opts.shopGap || 3)) { run.gold -= p; if (gain(run, k.id, k.up)) log.picks.push(k.id); } }
      } else if (t === 'event') {
        const ev = CM.eventFor(run); run.evSeen.push(ev.id);
        const o = chooseEvent(run, ev), h = run.hp;
        const res = CM.runOps(run, o.ops, CM.rngFor(run, 'evr|' + run.act + '|' + pick.r + '|' + pick.c));
        if (run.hp > h && o.ops.some(x => x[0] === 'heal')) heal.event += run.hp - h;
        res.pending.forEach(p => {
          if (p.k === 'remove') { const cur = run.deck.find(CM.isCurse); if (cur) CM.dropCard(run, cur, bestSpare(run)); }
          if (p.k === 'gain') { if (p.forced) CM.forceIn(run, p.card, worst(run)); else if (swapIn(run, p.card)) log.picks.push(p.card.id); }
          if (p.k === 'upgrade') upgradeBest(run);
          if (p.k === 'rare') { const k = by(p.cards, run, -1)[0]; if (gain(run, k.id)) log.picks.push(k.id); }
        });
      }
      run.phase = 'map'; check(run);
    }
    if (!run.over) throw new Error('run did not end');
    return { run, log };
  }

  return { CM, clone, evalState, plan, playFight, runOne, worst, rate };
};
