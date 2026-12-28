/* 《长明》规则引擎：随机数、地图、战斗、奖励。不碰 DOM，可在 node 里跑。
   一切都由种子和玩家的操作决定：同一局、同一串出牌，重放出来必须一模一样（中途退出靠它接着打）。
   所以这里不许用 Math.random（只有 randomSeed 例外）和时间。 */
(function (root) {
  'use strict';
  const CM = (root.CM = root.CM || {});
  const { CARDS, RELICS, ENEMIES } = CM;
  /* 加新牌、新对手（每日一战用）。格式和 data.js / stages.js 一样；rar 是 'x' 的牌不进平常的奖励 */
  CM.addCards = o => Object.keys(o).forEach(id => { CARDS[id] = Object.assign({ rar: 'x', g: 'free' }, o[id], { id }); });
  CM.addEnemies = o => Object.assign(ENEMIES, o);
  /* 这一局的数据齐不齐、这一版还认不认得。存档读出来先过这一关 */
  CM.VER = 4;
  const okCard = k => !!k && !!CARDS[k.id];
  CM.okRun = r => !!r && typeof r === 'object' && (r.mode !== 'daily' || !!r.duel) && r.v === CM.VER && !r.over && typeof r.seed === 'string' && !!r.stats && Array.isArray(r.path) && Array.isArray(r.evSeen) &&
    Array.isArray(r.deck) && r.deck.length > 0 && r.deck.every(okCard) && (!r.spare || r.spare.every(okCard)) && Array.isArray(r.relics) && r.relics.every(id => RELICS[id]) && CM.ACTS[r.act] !== undefined;

  /* 进阶第 n 级的规矩此刻生不生效（一级叠一级） */
  const rule = (run, n) => !!run && (run.asc || 0) >= n;

  /* ---------- 随机数（可由种子复现） ---------- */
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  class Rng {
    constructor(seed) { this.s = seed >>> 0; }
    next() { let a = (this.s = (this.s + 0x6d2b79f5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    int(n) { return Math.floor(this.next() * n); }
    range(a, b) { return a + this.int(b - a + 1); }
    pick(a) { return a[this.int(a.length)]; }
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  }
  CM.Rng = Rng; CM.hash = hash;
  CM.rngFor = (run, tag) => new Rng(hash(run.seed + '|' + tag));
  CM.randomSeed = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };

  /* ---------- 一局 ---------- */
  /* 进阶只在整本戏（solo）里算；每日一战、对台戏一律按普通难度。 */
  CM.newRun = ({ seed, mode = 'solo', len = 5, asc = 0 }) => {
    asc = mode === 'solo' ? Math.max(0, Math.min(10, asc | 0)) : 0;
    const hp = 70;
    const deck = CM.START_DECK.map(id => ({ id, up: 0 }));
    if (rule({ asc }, 4)) deck[deck.map(k => k.id).lastIndexOf('strike')] = { id: 'tangle', up: 0 };   // 进阶四：开局就缠着线头
    return {
      v: 4, seed, mode, len, asc, hp, maxHp: hp, gold: 60,
      deck, spare: [], relics: ['wick'],
      act: 0, pos: null, path: [], floor: 0, phase: 'map', node: null,
      stats: { kills: 0, elites: 0, bosses: 0, turns: 0, fights: 0 },
      removeCost: 75, evSeen: [], over: null, boosTaken: 0, ms: 0,
    };
  };
  CM.has = (run, id) => run.relics.indexOf(id) >= 0;
  CM.score = run => run.floor * 10 + run.stats.elites * 40 + run.stats.bosses * 120 + Math.floor(run.gold / 5) + (run.over === 'won' ? 300 + run.hp * 2 : 0) + (run.over === 'won' ? (run.asc || 0) * 100 : 0);

  /* ---------- 地图 ---------- */
  const ROWS = 7, COLS = 4;
  CM.MAP = { ROWS, COLS };
  CM.genMap = (seed, act) => {
    const rng = new Rng(hash(seed + '|map|' + act));
    const g = []; for (let r = 0; r < ROWS; r++) g.push(new Array(COLS).fill(null));
    const node = (r, c) => g[r][c] || (g[r][c] = { r, c, type: 'fight', next: [] });
    let first = -1;
    for (let p = 0; p < 5; p++) {
      let c = rng.int(COLS);
      if (p === 1) while (c === first) c = rng.int(COLS);
      if (p === 0) first = c;
      for (let r = 0; r < ROWS; r++) {
        const n = node(r, c);
        if (r === ROWS - 1) break;
        let opts = [c - 1, c, c + 1].filter(x => x >= 0 && x < COLS);
        opts = opts.filter(x => {
          if (x === c + 1 && g[r][c + 1] && g[r][c + 1].next.indexOf(c) >= 0) return false;
          if (x === c - 1 && g[r][c - 1] && g[r][c - 1].next.indexOf(c) >= 0) return false;
          return true;
        });
        const nc = opts.length ? rng.pick(opts) : c;
        if (n.next.indexOf(nc) < 0) n.next.push(nc);
        c = nc;
      }
    }
    const all = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const n = g[r][c]; if (!n) continue; n.next.sort(); all.push(n);
      if (r === 0) n.type = 'fight';
      else if (r === ROWS - 1) n.type = 'rest';
      else if (r === 3) n.type = 'chest';
      else {
        const w = [['fight', 48], ['event', 24]];
        if (r >= 2) w.push(['elite', 11]);
        if (r >= 2 && r <= 4) w.push(['rest', 8]);
        if (r >= 1) w.push(['shop', 9]);
        let tot = 0; w.forEach(x => (tot += x[1])); let x = rng.next() * tot;
        for (const [t, k] of w) { if ((x -= k) < 0) { n.type = t; break; } }
      }
    }
    const ensure = type => {
      if (all.some(n => n.type === type)) return;
      const cand = all.filter(n => n.type === 'fight' && n.r >= 2 && n.r <= 6 && n.r !== 4);
      if (cand.length) rng.pick(cand).type = type;
    };
    ensure('shop'); ensure('elite');
    return { rows: g, boss: { r: ROWS, c: -1, type: 'boss', next: [] } };
  };
  /* 现在能走到哪些节点 */
  CM.reachable = (run, map) => {
    if (!run.pos) return map.rows[0].filter(Boolean);
    if (run.pos.r === ROWS) return [];
    if (run.pos.r === ROWS - 1) return [map.boss];
    const cur = map.rows[run.pos.r][run.pos.c];
    return cur.next.map(c => map.rows[run.pos.r + 1][c]);
  };
  CM.enterNode = (run, n) => {
    run.pos = { r: n.r, c: n.c }; run.path.push(n.r + '-' + n.c); run.floor++;
    run.phase = 'node'; run.node = { type: n.type, r: n.r, c: n.c };
  };
  const tag = (run, what) => what + '|' + run.act + '|' + run.node.r + '|' + run.node.c;

  CM.encounterFor = run => {
    const A = CM.ACTS[run.act], rng = CM.rngFor(run, tag(run, 'enc')), t = run.node.type;
    if (t === 'boss') return A.boss.slice();
    if (t === 'elite') return rng.pick(A.elite).slice();
    return rng.pick(run.node.r < 2 ? A.easy : A.norm).slice();
  };

  /* ---------- 牌、行头的增减 ---------- */
  /* 牌组永远是 30 张上台的牌；新得到的牌先进箱底（run.spare），要上台就得换下一张。 */
  CM.DECK_SIZE = 30;
  CM.isCurse = k => CARDS[k.id].type === 'cur';
  CM.addCard = (run, id, up = 0) => { const k = { id, up }; run.spare.push(k); return k; };
  /* 箱底的 a 上台，牌组里的 b 下去。咒牌换不下去。 */
  CM.swapCards = (run, a, b) => {
    const i = run.spare.indexOf(a), j = run.deck.indexOf(b);
    if (i < 0 || j < 0 || CM.isCurse(b)) return false;
    run.spare[i] = b; run.deck[j] = a; return true;
  };
  /* 咒牌不进箱底，直接缠进牌组：挤掉 out（没指定就挤掉第一张最普通的牌）。 */
  CM.weakest = run => {
    const rank = k => (CM.isCurse(k) ? 99 : 0) + ({ s: 0, c: 2, u: 4, r: 6 }[CARDS[k.id].rar] || 0) + (k.up ? 1 : 0);
    return run.deck.slice().sort((a, b) => rank(a) - rank(b))[0];
  };
  CM.forceIn = (run, k, out) => {
    const i = run.spare.indexOf(k); if (i < 0) return false;
    if (!out || run.deck.indexOf(out) < 0 || CM.isCurse(out)) out = CM.weakest(run);
    run.spare[i] = out; run.deck[run.deck.indexOf(out)] = k; return true;
  };
  /* 解咒：拿掉牌组里的 k，空位用箱底的 fill 补；箱底没有能补的就补一张一刀。 */
  CM.dropCard = (run, k, fill) => {
    const j = run.deck.indexOf(k); if (j < 0) return false;
    const i = fill ? run.spare.indexOf(fill) : -1;
    if (i >= 0) { run.deck[j] = fill; run.spare.splice(i, 1); } else run.deck[j] = { id: 'strike', up: 0 };
    return true;
  };
  /* 中途断掉的局：把牌组补齐、裁齐到 30 张，箱底里不留咒牌。自带牌组的玩法（每日一战）不动它的张数。 */
  CM.fixRun = run => {
    if (!run.spare) run.spare = [];
    if (run.mode !== 'solo' && run.mode !== 'race') return run;
    while (run.deck.length > CM.DECK_SIZE) { let i = run.deck.length - 1; while (i > 0 && CM.isCurse(run.deck[i])) i--; run.spare.push(run.deck.splice(i, 1)[0]); }
    while (run.deck.length < CM.DECK_SIZE) {
      const i = run.spare.findIndex(k => !CM.isCurse(k));
      if (i >= 0) run.deck.push(run.spare.splice(i, 1)[0]); else run.deck.push({ id: run.deck.length % 2 ? 'guard' : 'strike', up: 0 });
    }
    run.spare.filter(CM.isCurse).forEach(k => CM.forceIn(run, k));
    return run;
  };
  CM.gainRelic = (run, id) => {
    if (CM.has(run, id)) return;
    run.relics.push(id);
    if (id === 'ginseng' || id === 'patched') { run.maxHp += 8; run.hp += 8; }
  };
  CM.heal = (run, n) => { const b = run.hp; run.hp = Math.min(run.maxHp, run.hp + n); return run.hp - b; };
  CM.relicPool = (run, rar) => Object.keys(RELICS).filter(id => RELICS[id].rar === rar && !CM.has(run, id));
  CM.randomRelic = (run, rng) => { const p = CM.relicPool(run, 'c'); return p.length ? rng.pick(p) : null; };
  CM.restHeal = run => Math.ceil(run.maxHp * (rule(run, 3) ? 0.2 : 0.3)) + (CM.has(run, 'teapot') ? 10 : 0);

  const poolBy = rar => Object.keys(CARDS).filter(id => CARDS[id].rar === rar);
  const POOL = { c: poolBy('c'), u: poolBy('u'), r: poolBy('r') };
  CM.POOL = POOL;
  /* 你眼下走的是哪一路：看牌组里自己挑来的牌（开局那 30 张不算）哪一组最多；不到两张算还没定 */
  CM.mainGroup = run => {
    const own = {}, n = {};
    CM.START_DECK.forEach(id => (own[id] = (own[id] || 0) + 1));
    run.deck.forEach(k => { if (own[k.id] > 0) { own[k.id]--; return; } const g = CARDS[k.id].g; if (g !== 'free') n[g] = (n[g] || 0) + 1; });
    const g = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    return g && n[g] >= 2 ? g : null;
  };
  /* 摆出 n 张不重样的牌。第一张有六成机会来自你正在走的那一路，免得打法迟迟凑不成 */
  function rollCards(run, rng, n, odds) {
    const out = [], lean = rng.next() < 0.6 ? CM.mainGroup(run) : null;
    let guard = 0;
    while (out.length < n && guard++ < 200) {
      const x = rng.next(); const rar = x < odds[0] ? 'c' : x < odds[0] + odds[1] ? 'u' : 'r';
      const id = rng.pick(!out.length && lean && POOL[rar].some(i => CARDS[i].g === lean) ? POOL[rar].filter(i => CARDS[i].g === lean) : POOL[rar]);
      if (out.some(k => k.id === id)) continue;
      const up = CARDS[id].u && rng.next() < ([0, 0.1, 0.2, 0.3, 0.4][run.act] || 0) ? 1 : 0;
      out.push({ id, up });
    }
    return out;
  }
  CM.rewardFor = run => {
    const rng = CM.rngFor(run, tag(run, 'rew')), t = run.node.type;
    const rw = { gold: 0, cards: [], relic: null, bossRelics: null };
    if (t === 'chest') { rw.gold = rng.range(25, 40); rw.relic = CM.randomRelic(run, rng); return rw; }
    rw.gold = t === 'boss' ? rng.range(90, 100) : t === 'elite' ? rng.range(30, 40) : rng.range(12, 20);
    if (CM.has(run, 'coins')) rw.gold = Math.round(rw.gold * 1.3);
    rw.cards = rollCards(run, rng, (t === 'fight' && rule(run, 6) ? 2 : 3) + (CM.has(run, 'seal') ? 1 : 0), t === 'boss' ? [0, 0, 1] : t === 'elite' ? [0.45, 0.4, 0.15] : [0.6, 0.33, 0.07]);
    if (t === 'elite') rw.relic = CM.randomRelic(run, rng);
    if (t === 'boss' && run.act < run.len - 1) rw.bossRelics = rng.shuffle(CM.relicPool(run, 'b').filter(id => !(CM.RELICS[id].fire && run.relics.some(r => CM.RELICS[r].fire)))).slice(0, 3);   // 加火的行头一局只给一件
    return rw;
  };
  CM.shopFor = run => {
    const rng = CM.rngFor(run, tag(run, 'shop'));
    const cards = rollCards(run, rng, 5, [0.5, 0.37, 0.13]).map(k => {
      const r = CARDS[k.id].rar; const base = r === 'c' ? rng.range(45, 55) : r === 'u' ? rng.range(70, 85) : rng.range(130, 150);
      return { id: k.id, up: k.up, price: base + (k.up ? 20 : 0) };
    });
    const pool = rng.shuffle(CM.relicPool(run, 'c')).slice(0, 2);
    return { cards, relics: pool.map(id => ({ id, price: rng.range(140, 170) })) };
  };
  CM.price = (run, p) => (CM.has(run, 'ledger') ? Math.round(p * 0.8) : p);
  CM.eventFor = run => {
    const rng = CM.rngFor(run, tag(run, 'ev'));
    const EV = CM.EVENTS.filter(e => !e.acts || e.acts.indexOf(run.act) >= 0);
    let pool = EV.filter(e => run.evSeen.indexOf(e.id) < 0);
    if (!pool.length) pool = EV.length ? EV : CM.EVENTS;
    return rng.pick(pool);
  };
  /* 执行奇遇的结果。能立刻结算的直接改 run，需要玩家挑牌的放进 pending 交给界面。 */
  CM.runOps = (run, ops, rng) => {
    const log = [], pending = [];
    const go = list => list.forEach(([k, a]) => {
      if (k === 'heal') log.push('回复 ' + CM.heal(run, a) + ' 点生命');
      else if (k === 'hp') { run.hp = Math.max(1, run.hp + a); log.push('失去 ' + -a + ' 点生命'); }
      else if (k === 'maxhp') { run.maxHp = Math.max(1, run.maxHp + a); if (a > 0) run.hp += a; run.hp = Math.min(run.hp, run.maxHp); log.push('最大生命 ' + (a > 0 ? '+' : '') + a); }
      else if (k === 'gold') { run.gold = Math.max(0, run.gold + a); log.push((a > 0 ? '得到 ' : '花掉 ') + Math.abs(a) + ' 铜钱'); }
      else if (k === 'relic') { const id = CM.randomRelic(run, rng); if (id) { CM.gainRelic(run, id); log.push('得到行头「' + RELICS[id].name + '」'); } else { run.gold += 50; log.push('得到 50 铜钱'); } }
      else if (k === 'card') { const nk = CM.addCard(run, a), cur = CM.isCurse(nk); pending.push({ k: 'gain', card: nk, forced: cur }); log.push(cur ? '「' + CARDS[a].name + '」缠进了牌组' : '得到「' + CARDS[a].name + '」'); }
      else if (k === 'upRandom') { for (let i = 0; i < a; i++) { const c = run.deck.filter(CM.canUpgrade); if (!c.length) break; const k2 = rng.pick(c); k2.up = 1; log.push('「' + CARDS[k2.id].name + '」升级了'); } }
      else if (k === 'gamble') { if (rng.next() < a.p) go(a.win); else go(a.lose); }
      else if (k === 'remove' || k === 'upgrade') pending.push(a ? { k, only: 1 } : { k });
      else if (k === 'rare') pending.push({ k, cards: rng.shuffle(POOL.r.slice()).slice(0, 3).map(id => ({ id, up: 0 })) });
    });
    go(ops);
    return { log, pending };
  };

  /* ---------- 战斗 ---------- */
  const THREAD_CAP = 6, HAND_MAX = 10;
  class Combat {
    constructor(run, keys, rng) {
      this.run = run; this.rng = rng; this.turn = 0; this.over = null; this.fx = []; this.uid = 1;
      this.player = { isPlayer: true, hp: run.hp, maxHp: run.maxHp, block: 0, st: {} };
      this.enemies = []; keys.forEach(k => this.spawn(k));
      this.drawPile = rng.shuffle(run.deck.map(k => ({ id: k.id, up: k.up, uid: this.uid++ })));
      this.hand = []; this.exh = [];
      this.maxEnergy = 3 + (CM.has(run, 'lampstand') ? 1 : 0) + (CM.has(run, 'mask') ? 1 : 0);
      this.energy = 0; this.cardsThisTurn = 0; this.attacksThisTurn = 0; this.atkCount = 0; this.lastPlays = 0;
      this.playSeq = 0; this.firstHpLoss = true; this.zeroPlayed = false; this.doubleUsed = false; this.censerUsed = false; this.phase = 'player';
      this.big = !!(run.node && run.node.type !== 'fight');   // 硬茬和头目的场子（进阶七只管小战）
      this.soulLeft = CM.has(run, 'soul') && !run.soulUsed; this.soulSpent = false;
    }
    has(id) { return CM.has(this.run, id); }
    alive() { return this.enemies.filter(e => !e.dead); }
    threadCap() { return Math.min(10, THREAD_CAP + (this.player.st.weaver || 0) * 2 + (this.has('thimble') ? 2 : 0) + (this.has('goldthread') ? 1 : 0)); }
    movesOf(e) { return e.moves || e.def.moves; }
    aiOf(e) { return e.ai || e.def.ai; }
    spawn(key) {
      const def = ENEMIES[key], run = this.run;
      let hp = this.rng.range(def.hp[0], def.hp[1]);
      if (def.elite && rule(run, 1)) hp = Math.round(hp * 1.1);
      if (def.boss && rule(run, 8)) hp = Math.round(hp * 1.05);
      const e = { uid: this.uid++, key, def, name: def.name, art: def.art, hp, maxHp: hp, block: 0, st: {}, turn: 0, off: def.boss || def.elite ? 0 : this.rng.int(6), dead: false, rev: 0 };
      if (def.init) def.init(e, this);
      if (def.elite && rule(run, 1)) e.st.might = (e.st.might || 0) + 1;
      e.move = def.ai(e, this);
      this.enemies.push(e);
      return e;
    }
    summon(key) { const e = this.spawn(key); this.fx.push({ t: 'summon', who: e }); return e; }
    start() {
      const p = this.player;
      if (this.has('mirror')) p.block += 8;
      if (this.has('tassel')) p.st.might = (p.st.might || 0) + 1;
      if (this.has('cape')) p.st.poise = (p.st.poise || 0) + 1;
      if (this.has('crown')) { p.st.might = (p.st.might || 0) + 1; p.st.poise = (p.st.poise || 0) + 1; }
      if (this.has('knife')) this.applyAll('thread', 2);
      if (this.has('goldthread')) this.applyAll('thread', 3);
      if (this.has('flint')) { this.applyAll('burn', 4); this.censerUsed = false; }
      if (this.has('fan')) this.applyAll('weary', 1);
      if (this.has('needle')) this.applyAll('expose', 2);
      if (this.has('thimble')) this.applyAll('thread', 1);
      if (this.has('lampstand')) { this.addCard('ash', 'draw'); this.addCard('ash', 'draw'); }
      if (this.has('playbill')) for (let i = 0; i < 2; i++) { const c = this.drawPile.filter(k => CM.canUpgrade(k)); if (c.length) this.rng.pick(c).up = 1; }
      if (rule(this.run, 5)) this.addCard('husk', 'draw');
      /* 开场：带这个词的牌挪到最上面，第一手就抽到 */
      const inn = this.drawPile.filter(k => CM.cardHas(k, 'inn'));
      if (inn.length) this.drawPile = this.drawPile.filter(k => inn.indexOf(k) < 0).concat(inn);
      this.fx.length = 0;
      this.startTurn();
    }
    startTurn() {
      if (this.over) return;
      const p = this.player, s = p.st;
      /* 灼：等对手这一回合全演完才烧，烧完层数减半。先烧敌人身上的，下面再烧你身上的 */
      if (this.turn > 0) for (const e of this.enemies.slice()) {
        if (e.dead || !(e.st.burn > 0)) continue;
        this.burnTick(e, Math.floor(e.st.burn / 2));
        if (this.over) return;
      }
      this.turn++; this.run.stats.turns++; this.phase = 'player'; this.ending = false;
      if (this.turn > 1) {
        if (s.hold > 0) { s.hold = 0; this.fx.push({ t: 'st', who: p, key: 'hold', n: -1 }); }
        else { let keep = s.fortress ? Math.floor(p.block / 2) : 0; if (this.has('stilts')) keep = Math.max(keep, Math.min(p.block, 3)); p.block = keep; }
      }
      if (s.thornsOff > 0) { s.thorns = Math.max(0, (s.thorns || 0) - s.thornsOff); this.fx.push({ t: 'st', who: p, key: 'thorns', n: -s.thornsOff }); s.thornsOff = 0; }
      const rush = CM.RUSH;
      if (this.turn >= (rule(this.run, 2) ? rush.asc : rush.at)) { this.fx.push({ t: 'note', text: '催场' }); this.alive().forEach(e => this.eBuff(e, 'might', rush.n)); }
      this.energy = Math.max(0, this.maxEnergy + (this.turn === 1 && this.has('oilpot') ? 1 : 0) + (this.turn === 2 && this.has('huqin') ? 1 : 0) + (s.everlamp || 0) + (s.nextEnergy || 0) - (s.drain || 0));
      if (s.drain) this.fx.push({ t: 'note', text: '灯暗了，少 ' + s.drain + ' 点火' });
      s.nextEnergy = 0; s.drain = 0;
      this.cardsThisTurn = 0; this.attacksThisTurn = 0; this.doubleUsed = false; this.zeroPlayed = false; this.censerUsed = false;
      this.fx.push({ t: 'turn', n: this.turn, block: p.block });
      if (s.burn > 0) {
        const n = Math.max(0, s.burn - (this.has('shade') ? 2 : 0)); s.burn = Math.floor(s.burn / 2);
        this.fx.push({ t: 'burn', who: p, n, left: s.burn }); if (n > 0) this.loseHp(p, n); if (this.over) return;
      }
      if (s.snuff) this.applyAll('burn', s.snuff);
      const wake = this.turn === 3 && this.has('gavel');
      if (wake) { this.fx.push({ t: 'note', text: '醒木' }); this.shuffleDeck(); }
      this.draw(5 - (this.turn === 1 && rule(this.run, 9) ? 1 : 0) + (this.turn === 1 && this.has('gong') ? 2 : 0) + (this.has('patched') ? 1 : 0) + (this.has('crown') ? 1 : 0) + (s.prompter || 0) + (wake ? 2 : 0));
    }
    /* —— 玩家动作 —— */
    canPlay(k, t) {
      if (this.over || this.phase !== 'player') return false;
      const def = CARDS[k.id], cost = CM.cardCost(k), v = CM.cardVals(k);
      if (cost === -2) return false;
      if (cost > this.energy) return false;
      if (def.canAny && !def.canAny(this, v)) return false;
      if (t && def.can && !def.can(this, t, v)) return false;
      return true;
    }
    play(i, t) {
      const k = this.hand[i]; if (!k) return false;
      const def = CARDS[k.id];
      if (def.t && (!t || t.dead)) return false;
      if (!this.canPlay(k, def.t ? t : null)) return false;
      const cost = CM.cardCost(k), v = CM.cardVals(k);
      let x = 0; if (cost === -1) { x = this.energy; this.energy = 0; } else this.energy -= cost;
      this.hand.splice(i, 1);
      this.fx.push({ t: 'play', card: k, target: t || null });
      const firstAtk = def.type === 'atk' && this.attacksThisTurn === 0;
      this.playSeq++;   // 牵丝对同一个敌人，一张牌只加一次
      def.fx(this, t, v, k, x);
      if (def.type === 'atk') {
        this.attacksThisTurn++; this.atkCount++;
        if (this.has('clapper') && this.atkCount % 3 === 0) this.block(4, { raw: 1 });
        /* 影分身：每回合第一张招式之后，影子对同一个敌人补一下（没有目标或目标倒了，就随便找一个） */
        if (firstAtk && this.player.st.double && !this.doubleUsed && !this.over) {
          this.doubleUsed = true;
          let t2 = def.t ? t : null;
          if (!t2 || t2.dead) t2 = this.alive().length ? this.rng.pick(this.alive()) : null;
          if (t2) { this.fx.push({ t: 'note', text: '影分身' }); this.hit(t2, this.player.st.double); }
        }
      }
      this.cardsThisTurn++;
      if (cost === 0 && this.has('whistle') && !this.zeroPlayed) { this.zeroPlayed = true; this.draw(1); }
      if (this.cardsThisTurn === this.player.st.rhythm) { this.fx.push({ t: 'note', text: '锣鼓经' }); this.gainEnergy(1); }
      if (this.cardsThisTurn === 5 && this.has('drumstick')) this.block(6, { raw: 1 });
      if (def.type === 'pow') { /* 功：留在场上，不回牌库 */ }
      else if (CM.cardHas(k, 'exh')) this.exhaust(k);
      else if (CM.cardHas(k, 'enc')) this.toTop(k);
      else { k.pt = this.turn; this.toBottom(k); }   // pt：这张牌是哪个回合打出去的
      return true;
    }
    endTurn() {
      if (this.over || this.phase !== 'player') return;
      const p = this.player, s = p.st;
      this.ending = true; this.lastPlays = this.cardsThisTurn;
      if (s.anchor) this.block(s.anchor, { raw: 1 });
      if (this.has('sleeve') && p.block === 0) this.block(7, { raw: 1 });
      if (this.has('crown') && this.hand.length) { this.fx.push({ t: 'note', text: '凤冠' }); this.loseHp(p, 1); this.fx.push({ t: 'dmg', who: p, n: 1, blocked: 0 }); if (this.over) return; }
      const hand = this.hand, keep = []; this.hand = [];
      for (const k of hand) {
        if (k.id === 'boo') { this.fx.push({ t: 'note', text: '倒彩' }); this.loseHp(p, 2); this.fx.push({ t: 'dmg', who: p, n: 2, blocked: 0 }); }
        if (CM.cardHas(k, 'eth')) this.exhaust(k); else if (CM.cardHas(k, 'ret')) keep.push(k); else this.toBottom(k);
        if (this.over) return;
      }
      this.hand = keep.concat(this.hand);
      s.mightTemp = 0;
      ['expose', 'weary', 'fright'].forEach(key => { if (s[key] > 0) s[key]--; });
      this.phase = 'enemy';
    }
    /* —— 敌人回合：界面一个一个调用，好插动画 —— */
    enemyStep(e) {
      if (e.dead || this.over) return;
      if (!e.def.keep) e.block = 0;   // keep：蜡壳，格挡不会自己消失
      const rev = e.rev;
      if (e.st.stun > 0) { e.st.stun = 0; this.fx.push({ t: 'note', who: e, text: '眩晕' }); }
      else { const m = this.movesOf(e)[e.move]; this.fx.push({ t: 'move', who: e, name: m.name, it: m.it }); m.fn(this, e); }
      if (this.over || e.dead) return;
      if (e.rev !== rev) return;   // 这一下里它倒下又站起来了：下一招已经排好，不再往后拨
      ['expose', 'weary'].forEach(key => { if (e.st[key] > 0) e.st[key]--; });
      e.turn++; e.move = this.aiOf(e)(e, this);
    }
    intent(e) {
      if (e.st.stun > 0) return { it: 'stun', name: '眩晕' };
      const m = this.movesOf(e)[e.move];
      const o = { it: m.it, name: m.name, mix: m.mix || 0 };
      if (m.d) { o.dmg = this.calcAtk(e, this.player, m.d + (m.dx ? m.dx(this, e) : 0), {}); o.hits = m.h || 1; }
      return o;
    }
    /* 牌面上该写的数：把你身上的气势、乏力、身段、怯场算进去；台上只剩一个对手时，连它身上的牵丝、破绽也算。
       只改显示，不动结算。返回 { v 牌面数值, diff 每个数比原来高(1)还是低(-1), now }。
       now = { d, h, total }：招式此刻打出去，第一下多少、几下、对一个敌人总共多少（花光火的牌按现有的火算；不含影分身） */
    liveVals(k, tgt) {
      const def = CARDS[k.id], v = Object.assign({}, CM.cardVals(k)), s = this.player.st, out = { v, diff: {}, now: null };
      const al = this.alive(), t = tgt || (al.length === 1 ? al[0] : null), dummy = t || { st: {} };
      const put = (key, n) => { if (n !== v[key]) { out.diff[key] = n > v[key] ? 1 : -1; v[key] = n; } };
      let blk = v.b;
      if (typeof blk === 'number') { blk += s.poise || 0; if (s.fright > 0) blk = Math.floor(blk * 0.75); blk = Math.max(0, blk); }
      if (def.type === 'atk' && typeof v.d === 'number') {
        const [base, h, opt] = def.now ? def.now(this, dummy, v, k) : [v.d, v.h || 1];
        const first = this.calcAtk(this.player, dummy, base, opt), rest = this.calcAtk(this.player, dummy, base, Object.assign({}, opt, { noThread: 1 }));
        out.now = { d: first, h, total: h > 0 ? first + rest * (h - 1) : 0 };
        /* 牌面上的「N 点伤害」只写基础那一份，后面「再加」的部分不并进来；返场的长进要并进来 */
        put('d', this.calcAtk(this.player, dummy, v.d + (k.grow || 0), Object.assign({}, opt, h > 1 ? { noThread: 1 } : {})));
      } else if (def.type === 'atk') {   // 借势、硬靠：照格挡打
        const d = this.calcAtk(this.player, dummy, Math.min(v.m, Math.min(99, this.player.block + blk)));
        out.now = { d, h: 1, total: d };
      }
      if (typeof v.b === 'number') put('b', blk);
      return out;
    }
    /* —— 伤害与状态 —— */
    calcAtk(src, tgt, base, opt) {
      const mul = (opt && opt.mightMul) || 1;
      let d = base + ((src.st.might || 0) + (src.st.mightTemp || 0)) * mul;
      if (src.isPlayer) { if (this.has('redmask') && src.hp <= src.maxHp / 2) d += 2; if (!(opt && opt.noThread)) d += tgt.st.thread || 0; }
      else if (rule(this.run, 7) && !this.big) d = Math.round(d * 1.1);
      if (src.st.weary > 0) d = Math.floor(d * 0.75);
      if (tgt.st.expose > 0) d = Math.floor(d * 1.5);
      return Math.max(0, d);
    }
    hit(t, base, hits = 1, opt) {
      const rev = t ? t.rev : 0;
      for (let i = 0; i < hits; i++) {
        if (!t || t.dead || this.over || t.rev !== rev) break;
        /* 牵丝：一张牌对同一个敌人只加一次（多段牌只有第一下吃到） */
        const again = t.thrAt === this.playSeq; t.thrAt = this.playSeq;
        this.dealDamage(t, this.calcAtk(this.player, t, base, again ? Object.assign({}, opt, { noThread: 1 }) : opt), { atk: 1, src: this.player });
      }
    }
    hitAll(base, hits = 1) { this.alive().forEach(e => this.hit(e, base, hits)); }
    dealDamage(tgt, n, opt = {}) {
      const blocked = opt.pierce ? 0 : Math.min(tgt.block, n); tgt.block -= blocked;
      let loss = n - blocked;
      if (loss > 0) loss = this.loseHp(tgt, loss);
      this.fx.push({ t: 'dmg', who: tgt, n: loss, blocked });
      if (opt.atk && tgt.st.thorns > 0 && opt.src && !opt.src.dead && !this.over) this.dealDamage(opt.src, tgt.st.thorns, {});
    }
    loseHp(tgt, n) {
      if (tgt.isPlayer) { if (this.firstHpLoss && this.has('whitemask') && n > 1) { n = 1; this.fx.push({ t: 'note', text: '白脸谱' }); } this.firstHpLoss = false; }
      tgt.hp -= n;
      if (tgt.hp <= 0) { tgt.hp = 0; this.die(tgt); }
      return n;
    }
    die(e) {
      if (e.isPlayer) {
        if (this.soulLeft) { this.soulLeft = false; this.soulSpent = true; e.hp = Math.min(e.maxHp, 20); this.fx.push({ t: 'note', text: '戏魂' }); this.fx.push({ t: 'heal', who: e, n: e.hp }); return; }
        this.over = 'lose'; return;
      }
      if (e.dead) return;
      /* 两段式头目：第一次被打倒不死，换一套招 */
      const p2 = e.def.phase2;
      if (p2 && !e.p2) { e.p2 = true; this.standUp(e, p2.hp || 0.5, p2, p2.text || ''); return; }
      /* 进阶十：最后一折的头目彻底倒下后，再站起来一次 */
      const run = this.run;
      if (e.def.boss && !e.again && rule(run, 10) && run.act === run.len - 1 && run.node && run.node.type === 'boss') { e.again = true; this.standUp(e, 0.12, null, '灯不肯灭'); return; }
      e.dead = true; e.block = 0; this.run.stats.kills++;
      this.fx.push({ t: 'die', who: e });
      if (e.def.boss) this.enemies.forEach(x => { if (!x.dead) { x.dead = true; x.hp = 0; this.fx.push({ t: 'die', who: x }); } });
      if (!this.alive().length) { this.over = 'win'; return; }
      if (e.def.onDie) e.def.onDie(this, e);
      if (this.has('spool')) { this.draw(1); this.fireBack(1); }
    }
    /* 倒下又站起来：回一部分血，清掉身上的减益，（两段式的）换名字、换招 */
    standUp(e, frac, p2, text) {
      e.rev = (e.rev || 0) + 1;
      e.hp = Math.max(1, Math.round(e.maxHp * frac)); e.block = 0;
      ['burn', 'thread', 'expose', 'weary', 'stun'].forEach(k => { if (e.st[k]) e.st[k] = 0; });
      if (p2) {
        if (p2.name) e.name = p2.name;
        if (p2.moves) e.moves = p2.moves;
        if (p2.ai) e.ai = p2.ai;
        if (p2.art) e.art = p2.art;
        e.turn = 0;
        if (p2.init) p2.init(e, this);
      }
      e.move = this.aiOf(e)(e, this);
      this.fx.push({ t: 'phase', who: e, text: text || '', name: e.name, art: e.art, hp: e.hp, st: Object.assign({}, e.st) });
    }
    block(n, opt = {}) {
      const s = this.player.st;
      if (!opt.raw) { n += s.poise || 0; if (s.fright > 0) n = Math.floor(n * 0.75); }
      n = Math.max(0, Math.min(n, 99 - this.player.block)); this.player.block += n;
      if (n > 0) this.fx.push({ t: 'block', who: this.player, n });
    }
    apply(t, key, n) {
      if (!t || t.dead || n <= 0) return;
      if (key === 'thread') {
        if (this.player.st.weaver) n += this.player.st.weaver;
        n = Math.min(n, this.threadCap() - (t.st.thread || 0));
        if (n <= 0) return;
      }
      if (key === 'burn' && !this.censerUsed && this.has('censer')) { n += 3; if (this._all) this._censer = true; else this.censerUsed = true; }
      t.st[key] = (t.st[key] || 0) + n;
      this.fx.push({ t: 'st', who: t, key, n });
    }
    applyAll(key, n) {
      this._all = true; this.alive().forEach(e => this.apply(e, key, n)); this._all = false;
      if (this._censer) { this._censer = false; this.censerUsed = true; }
    }
    /* 给一个人加状态，不管牵丝上限、不吃行头；self 是给自己加（你的牌、对手的招都用它） */
    give(who, key, n) { who.st[key] = (who.st[key] || 0) + n; this.fx.push({ t: 'st', who, key, n }); }
    self(key, n) { this.give(this.player, key, n); }
    /* 减掉一些层数（最多减到 0） */
    lose(t, key, n) { n = Math.min(n, t.st[key] || 0); if (n <= 0) return 0; t.st[key] -= n; this.fx.push({ t: 'st', who: t, key, n: -n }); return n; }
    /* 灼烧一次，烧完剩 left 层 */
    burnTick(e, left) {
      const n = e.st.burn + (e.isPlayer ? 0 : (this.player.st.wildfire || 0) + (e.def.burnPlus || 0));
      e.st.burn = left; this.fx.push({ t: 'burn', who: e, n, left }); this.loseHp(e, n);
    }
    /* 引燃：马上烧一次，层数不减 */
    flare(e) { if (!e.dead && e.st.burn > 0) this.burnTick(e, e.st.burn); }
    /* 只撑到你下个回合开始的倒刺 */
    tempThorns(n) { const s = this.player.st; s.thornsOff = (s.thornsOff || 0) + n; this.self('thorns', n); }
    heal(n) { const p = this.player; const b = p.hp; p.hp = Math.min(p.maxHp, p.hp + n); this.fx.push({ t: 'heal', who: p, n: p.hp - b }); }
    gainEnergy(n) { this.energy += n; this.fx.push({ t: 'energy', n }); }
    /* 敌人倒下时还你的火：不在你出牌的时候（回合开始被灼烧死、回合结束被余烬打死），就留到下个回合，免得重算火时被盖掉 */
    fireBack(n) { if (this.phase === 'player' && !this.ending) this.gainEnergy(n); else this.self('nextEnergy', n); }
    /* 抽牌。这回合打出去的牌（pt）抽不回来，抽到它们就停：一回合里同一张牌不会转圈，也就没有无限循环 */
    draw(n) {
      for (let i = 0; i < n; i++) {
        if (this.hand.length >= HAND_MAX || !this.drawPile.length) break;
        if (this.drawPile[this.drawPile.length - 1].pt === this.turn) break;
        this.hand.push(this.drawPile.pop());
      }
    }
    /* 牌库只有一摞：drawPile 的末尾是最上面，开头是最底下。用过的牌按顺序塞回最底下，位置是明的（known）。 */
    toBottom(k) { k.known = 1; this.drawPile.unshift(k); }
    /* 返场：放回最上面 */
    toTop(k) { k.known = 1; this.drawPile.push(k); }
    /* 把最底下那张拿回手里（刚塞回去的那张）。 */
    drawBottom() { if (this.drawPile.length && this.hand.length < HAND_MAX) { const k = this.drawPile.shift(); k.known = 0; this.hand.push(k); return k; } return null; }
    /* 倒叙：最底下 n 张翻到最上面，最后打出去的那张在最上头 */
    lift(n) { const a = this.drawPile.splice(0, n); a.forEach(k => { k.known = 1; k.pt = 0; }); this.drawPile.push(...a.reverse()); }
    /* 守箱人上锁：最上面 n 张压到最底下 */
    bury(n) { this.drawPile = this.drawPile.splice(-n).concat(this.drawPile); }
    /* 从焚掉的牌里随机拿回一张能打的 */
    recall(fn) {
      const pool = this.exh.filter(k => fn(k) && CM.cardCost(k) !== -2);
      if (!pool.length || this.hand.length >= HAND_MAX) return;
      const k = this.rng.pick(pool); this.exh.splice(this.exh.indexOf(k), 1); this.hand.push(k); this.fx.push({ t: 'add', card: k, pile: 'hand' });
    }
    /* 打乱牌库：记住的顺序全部作废。你自己的回合里打乱时，这回合已经打出去的牌仍压在最底下，不会被洗上来。 */
    shuffleDeck() {
      const used = this.phase === 'player' ? this.drawPile.filter(k => k.pt === this.turn) : [];
      if (used.length) { const rest = this.drawPile.filter(k => k.pt !== this.turn); this.rng.shuffle(rest); this.drawPile = used.concat(rest); rest.forEach(k => { k.known = 0; }); }
      else { this.rng.shuffle(this.drawPile); this.drawPile.forEach(k => { k.known = 0; }); }
      this.fx.push({ t: 'shuffle' });
      if (this.over) return;
      const s = this.player.st;
      if (s.muddle) { this.block(s.muddle, { raw: 1 }); this.draw(1); }
      if (this.has('lots')) this.draw(1);
    }
    exhaust(k) {
      this.exh.push(k); this.fx.push({ t: 'exh', card: k });
      if (this.over) return;
      if (this.has('papercut')) this.block(2, { raw: 1 });
      const n = this.player.st.cinder;
      if (n) this.alive().forEach(e => this.dealDamage(e, n));
    }
    exhaustFromHand(fn) {
      const keep = [], out = [];
      this.hand.forEach(k => (fn(k) ? out : keep).push(k));
      this.hand = keep; out.forEach(k => this.exhaust(k));
      return out.length;
    }
    addCard(id, pile) {
      const k = { id, up: 0, uid: this.uid++ };
      if (pile === 'draw') this.drawPile.splice(this.rng.int(this.drawPile.length + 1), 0, k);
      else if (pile === 'hand' && this.hand.length < HAND_MAX) this.hand.push(k);
      else { pile = 'bottom'; this.toBottom(k); }
      this.fx.push({ t: 'add', card: k, pile });
    }
    note(text) { this.fx.push({ t: 'note', text }); }
    /* —— 敌人用 —— */
    eAttack(e, d, h = 1) { const rev = e.rev; for (let i = 0; i < h; i++) { if (this.over || e.dead || e.rev !== rev) break; this.dealDamage(this.player, this.calcAtk(e, this.player, d, {}), { atk: 1, src: e }); } }
    eBlock(e, n) { if (e.dead) return; e.block += n; this.fx.push({ t: 'block', who: e, n }); }
    eBlockAll(n) { this.alive().forEach(e => this.eBlock(e, n)); }
    eBuff(e, key, n) { if (!e.dead) this.give(e, key, n); }
    eHeal(e, n) { if (e.dead) return; const b = e.hp; e.hp = Math.min(e.maxHp, e.hp + n); this.fx.push({ t: 'heal', who: e, n: e.hp - b }); }
  }
  CM.Combat = Combat;
  CM.newCombat = (run, keys, rng) => new Combat(run, keys, rng);
  /* 照着眼前这一场复制一份，随便试打，原来那场一点不动（战术推荐用它算） */
  const copy = v => (Array.isArray(v) ? v.map(copy) : v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype ? Object.keys(v).reduce((o, k) => { o[k] = copy(v[k]); return o; }, {}) : v);
  CM.cloneCombat = c => {
    const n = Object.create(Combat.prototype);
    Object.keys(c).forEach(k => {
      if (k === 'run') n.run = Object.assign({}, c.run, { stats: copy(c.run.stats), relics: c.run.relics.slice(), node: c.run.node && Object.assign({}, c.run.node) });
      else if (k === 'rng') { n.rng = new Rng(0); n.rng.s = c.rng.s; }
      else if (k === 'fx') n.fx = [];
      else if (k === 'enemies') n.enemies = c.enemies.map(e => { const o = {}; Object.keys(e).forEach(x => { o[x] = x === 'def' || x === 'moves' || x === 'ai' ? e[x] : copy(e[x]); }); return o; });
      else n[k] = copy(c[k]);
    });
    return n;
  };
  CM.finishCombat = (run, c) => {
    run.hp = Math.max(0, c.player.hp); run.stats.fights++;
    if (c.soulSpent) run.soulUsed = 1;
    if (c.over === 'win') {
      if (CM.has(run, 'wick')) CM.heal(run, 4);
      if (run.node.type === 'elite') run.stats.elites++;
      if (run.node.type === 'boss') run.stats.bosses++;
    } else run.over = 'dead';
  };
  /* 首领之后：进下一折，或者通关 */
  CM.afterBoss = run => {
    if (run.act >= run.len - 1) { run.over = 'won'; return false; }
    run.act++; run.pos = null; run.path = [];
    if (CM.has(run, 'candied')) { run.maxHp += 4; run.hp += 4; }
    CM.heal(run, Math.ceil(run.maxHp * 0.3));
    return true;
  };
})(typeof window !== 'undefined' ? window : globalThis);
