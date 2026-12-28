/* 《长明》战术：按局面推荐出牌、自己定的战术、十条心得。
   只读场上的东西，不碰 DOM，也不动真的那一局：试算全在克隆出来的局面上做，随机数用自己的。 */
(function (root) {
  'use strict';
  const CM = root.CM, CARDS = CM.CARDS;

  /* ================= 一、照着样子另起一局 ================= */
  const NOFX = { push() {}, length: 0 };
  const copyCard = k => ({ id: k.id, up: k.up, uid: k.uid, known: k.known, pt: k.pt, grow: k.grow });
  function clone(c, run) {
    const n = Object.create(Object.getPrototypeOf(c));
    for (const k in c) if (Object.prototype.hasOwnProperty.call(c, k)) n[k] = c[k];
    const p = c.player;
    n.run = run; n.rng = new CM.Rng(c.rng.s); n.fx = NOFX;
    n.player = Object.assign({}, p, { st: Object.assign({}, p.st) });
    n.enemies = c.enemies.map(e => Object.assign({}, e, { st: Object.assign({}, e.st) }));
    n.drawPile = c.drawPile.map(copyCard); n.hand = c.hand.map(copyCard); n.exh = c.exh.map(copyCard);
    return n;
  }
  const sig = c => c.hand.map(k => k.id + k.up + (k.grow || '')).sort().join(',') + '|' + c.energy + '|' + c.player.block + '|' + c.player.hp + '|' +
    c.enemies.map(e => e.hp + ':' + e.block + ':' + (e.st.burn || 0) + ':' + (e.st.thread || 0) + ':' + (e.st.expose || 0) + ':' + (e.st.weary || 0) + ':' + (e.st.stun || 0)).join(',') + '|' +
    (c.player.st.might || 0) + ':' + (c.player.st.mightTemp || 0) + ':' + c.attacksThisTurn + ':' + c.cardsThisTurn + ':' + (c.player.st.thorns || 0) + ':' + (c.player.st.hold || 0) + ':' + c.drawPile.length + ':' + c.exh.length;
  /* 不偷看：位置没亮出来的牌重新洗一遍，后面的随机也另起一串，和真的那一局没有关系 */
  function imagine(c) {
    const n = CM.cloneCombat ? CM.cloneCombat(c) : clone(c, Object.assign({}, c.run, { stats: Object.assign({}, c.run.stats) })), r = new CM.Rng(CM.hash('tactic|' + c.turn + '|' + sig(c)));
    n.rng = r; n.fx = NOFX; return mix(n);
  }
  function mix(n) {
    const at = [], unk = [];
    n.drawPile.forEach((k, i) => { if (!k.known) { at.push(i); unk.push(k); } });
    unk.sort((a, b) => a.uid - b.uid); n.rng.shuffle(unk); at.forEach((i, j) => { n.drawPile[i] = unk[j]; });
    return n;
  }

  /* ================= 二、局面打分：假设现在就结束回合 ================= */
  const DPT = [16, 26, 34, 42, 50];
  const horizon = c => Math.max(1, Math.min(8, c.alive().reduce((a, e) => a + e.hp + (e.def.phase2 && !e.p2 ? e.maxHp * 0.8 : 0), 0) / DPT[Math.min(4, c.run.act || 0)]));
  /* 对手这一回合总共要打多少，按现在的格挡会漏多少 */
  function threat(c) {
    const s = c.player.st, adj = s.expose === 1 ? 1 / 1.5 : 1;
    let inc = 0, hits = 0;
    for (const e of c.alive()) { const it = c.intent(e); if (it.dmg) { inc += Math.floor(it.dmg * adj) * it.hits; hits += it.hits; } }
    let block = c.player.block + (s.anchor || 0);
    if (block === 0 && c.has('sleeve')) block = 7;
    return { inc, hits, block, leak: Math.max(0, inc - block) };
  }
  const STAY = { finale: 9, glow: 4, parry: 5 };
  function score(c, T) {
    const p = c.player, s = p.st;
    if (c.over === 'win') return 1e6 + p.hp * 100;
    if (c.over === 'lose') return -1e6;
    const al = c.alive(), th = threat(c);
    let loss = th.leak;
    const left = Math.max(0, th.block - th.inc);
    for (const k of c.hand) if (k.id === 'boo') loss += 2;
    if (c.has('crown') && c.hand.length) loss += 1;
    if (c.firstHpLoss && c.has('whitemask') && loss > 1) loss = 1;
    loss += Math.max(0, (s.burn || 0) - (c.has('shade') ? 2 : 0)) + Math.floor((s.burn || 0) / 2) * 0.6;
    const hp = p.hp - loss;
    if (hp <= 0) return -1e5 + hp * 10;
    const frac = hp / p.maxHp;
    let sc = 2.6 * (hp * (frac > 0.5 ? 1.7 : frac > 0.25 ? 2.3 : 3.2) - (frac <= 0.5 ? (0.5 - frac) * p.maxHp * 0.6 : 0));
    for (const e of al) {
      let work = e.hp;
      const b = e.st.burn || 0, te = Math.max(1, Math.min(4, e.hp / 14));
      if (b) { let bd = 0, x = b, n = 0; while (x > 0 && n < T + 1) { bd += x + (s.wildfire || 0); x = Math.floor(x / 2); n++; } work -= Math.min(e.hp, bd) * 0.85; }
      if (e.st.thread) work -= Math.min(e.hp * 0.6, e.st.thread * 1.3 * te);
      if (e.st.expose > 1) work -= Math.min(e.hp * 0.4, (e.st.expose - 1) * 6);
      if (e.st.weary > 1) sc += Math.min(e.st.weary - 1, 2) * 3;
      if (e.st.might) sc -= e.st.might * 2 * te;
      sc -= work + 18;
    }
    sc += (s.thorns || 0) * Math.min(th.hits, 4) * 0.9 + (s.hold || s.fortress ? Math.min(left * (s.hold ? 1 : 0.5), 16) * 0.7 : 0);
    sc += 0.5 * ((s.fortress || 0) * 5 * T + (s.prompter || 0) * 6 * T + ((s.thorns || 0) - (s.thornsOff || 0)) * 1.5 * T + (s.wildfire || 0) * 1.2 * T * al.length + (s.might || 0) * 2.5 * T + (s.poise || 0) * 1.6 * T + (s.anchor || 0) * 0.8 * T + (s.everlamp || 0) * 7 * T
      + (s.nextEnergy || 0) * 6 + (s.double || 0) * 0.9 * T + (s.rhythm ? (s.rhythm < 4 ? 8 : 6) : 0) * T + (s.snuff || 0) * 2.2 * T * al.length
      + (s.cinder || 0) * 0.3 * T + (s.weaver || 0) * 5 * T + (s.muddle || 0) * 0.5 * T);
    for (const k of c.hand) if (STAY[k.id]) sc += STAY[k.id];
    sc -= (s.drain || 0) * 7 + Math.max(0, (s.weary || 0) - 1) * 4 + Math.max(0, (s.fright || 0) - 1) * 3 + Math.max(0, (s.expose || 0) - 1) * 5;
    return sc;
  }
  const potential = c => c.energy * 5 + (c.player.st.mightTemp || 0) * 3;

  /* 现在能打的每一种「哪张 → 打谁」 */
  function moves(c, ban) {
    const out = [], seen = {};
    c.hand.forEach(k => {
      const def = CARDS[k.id];
      if (CM.cardCost(k) === -2) return;
      (def.t ? c.alive() : [null]).forEach(t => {
        const key = k.id + k.up + (k.grow || '') + (t ? '>' + t.uid : '');
        if (seen[key]) return; seen[key] = 1;
        if (c.canPlay(k, t) && !(ban && ban(c, k, t))) out.push({ k, t });
      });
    });
    return out;
  }
  /* 在克隆的局面上打一张；打不出去返回 null */
  function after(c, k, t) {
    const n = clone(c, c.run), i = n.hand.findIndex(x => x.uid === k.uid);
    return n.play(i, t ? n.enemies.find(e => e.uid === t.uid) : null) ? n : null;
  }

  /* 束搜索：一回合里能走的路太多，每一步只留最像样的几条，最后挑「现在收手」分最高的那条 */
  const BEAM = 6, DEEP = 24, LOOK = 5, SAMPLES = 2, CAP = 2600;
  let left = 0;   // 一次推荐最多试这么多步，手牌再多也不卡
  function lines(c, ban, wide, keep) {
    const T = horizon(c), ends = [{ c, sc: score(c, T), seq: [] }];
    let beam = [ends[0]];
    const seen = new Set([sig(c)]);
    for (let d = 0; d < DEEP && beam.length && left > 0; d++) {
      const next = [];
      for (const b of beam) for (const m of moves(b.c, ban)) {
        const n = after(b.c, m.k, m.t); left--; if (!n) continue;
        const g = sig(n); if (seen.has(g)) continue; seen.add(g);
        const sc = score(n, T), o = { c: n, sc, rk: sc + potential(n), seq: b.seq.concat([{ uid: m.k.uid, target: m.t ? m.t.uid : 0 }]) };
        ends.push(o); if (!n.over) next.push(o);
      }
      next.sort((x, y) => y.rk - x.rk);
      beam = next.slice(0, wide);
    }
    return ends.sort((x, y) => y.sc - x.sc).slice(0, keep);
  }
  /* 先挑出几条像样的，再各往前多演一回合（对手出招，我再打一手），取平均最好的那条 */
  function search(c, ban) {
    const ends = lines(c, ban, BEAM, LOOK);
    if (ends.length < 2 || ends[0].c.over) return ends[0].seq;
    const base = c.rng.s; let best = null;
    for (const e of ends) {
      if (e.sc < ends[0].sc - 40) continue;
      let v = 0;
      for (let i = 0; i < SAMPLES; i++) {
        const n = clone(e.c, e.c.run); n.rng = new CM.Rng(CM.hash('next|' + i + '|' + base)); mix(n);
        n.endTurn(); n.enemies.slice().forEach(x => n.enemyStep(x)); n.startTurn();
        v += n.over ? score(n, 1) : lines(n, ban, 2, 1)[0].sc;
      }
      v = v / SAMPLES + e.sc * 0.15;
      if (!best || v > best.v) best = { v, seq: e.seq };
    }
    return best.seq;
  }

  /* ================= 三、战术：一条一条的「什么时候 → 打哪张 → 打谁」 ================= */
  const MAX = { list: 10, rules: 8, name: 10, bytes: 7000 };
  const most = (c, key) => c.alive().reduce((a, e) => Math.max(a, e.st[key] || 0), 0);
  const on = (c, t, key) => (t ? t.st[key] || 0 : most(c, key));
  /* n: [默认, 最小, 最大, 一格]；icon 画在条件前面 */
  const WHEN = {
    always:  { t: '不管什么时候', icon: 'u_check', ok: () => true },
    danger:  { t: '这一下还没挡住', icon: 'i_atk', ok: c => threat(c).leak > 0 },
    lethal:  { t: '不挡就会倒下', icon: 'n_boss', ok: c => threat(c).leak >= c.player.hp },
    safe:    { t: '已经挡得住', icon: 'i_def', ok: c => threat(c).leak === 0 },
    calm:    { t: '对手这回合不打人', icon: 'i_unknown', ok: c => threat(c).inc === 0 },
    hurt:    { t: '生命不到 # 成', icon: 'u_heal', n: [5, 1, 9, 1], ok: (c, n) => c.player.hp * 10 < c.player.maxHp * n },
    kill:    { t: '能把它打倒', icon: 'u_exile', ok: (c, n, k, t) => kills(c, k, t) },
    crowd:   { t: '台上有 # 个以上对手', icon: 'n_fight', n: [2, 2, 4, 1], ok: (c, n) => c.alive().length >= n },
    alone:   { t: '只剩一个对手', icon: 'u_duel', ok: c => c.alive().length === 1 },
    big:     { t: '打硬茬或头目', icon: 'n_elite', ok: c => !!c.big },
    early:   { t: '头 # 个回合', icon: 'u_daily', n: [2, 1, 9, 1], ok: (c, n) => c.turn <= n },
    played:  { t: '这回合打过 # 张牌', icon: 'g_tempo', n: [2, 1, 9, 1], ok: (c, n) => c.cardsThisTurn >= n },
    few:     { t: '这回合打过的牌不到 # 张', icon: 'g_tempo', n: [2, 1, 9, 1], ok: (c, n) => c.cardsThisTurn < n },
    rich:    { t: '还有 # 点火', icon: 'u_energy', n: [2, 1, 6, 1], ok: (c, n) => c.energy >= n },
    thread:  { t: '牵丝到了 # 层', icon: 's_thread', n: [4, 1, 10, 1], ok: (c, n, k, t) => on(c, t, 'thread') >= n },
    slim:    { t: '牵丝不到 # 层', icon: 's_thread', n: [4, 1, 10, 1], ok: (c, n, k, t) => on(c, t, 'thread') < n },
    burn:    { t: '灼到了 # 层', icon: 's_burn', n: [6, 1, 40, 1], ok: (c, n, k, t) => on(c, t, 'burn') >= n },
    cool:    { t: '灼不到 # 层', icon: 's_burn', n: [6, 1, 40, 1], ok: (c, n, k, t) => on(c, t, 'burn') < n },
    expose:  { t: '它有破绽', icon: 's_expose', ok: (c, n, k, t) => on(c, t, 'expose') > 0 },
    tough:   { t: '我有 # 点格挡', icon: 'g_guard', n: [10, 1, 40, 1], ok: (c, n) => c.player.block >= n },
  };
  /* 一类牌：查表为主，新牌没进表就看牌面上的字 */
  const TAG = {
    block: 'guard knot cloud dodge borrow dim parry armor riposte bell ironwall stir swallow wheel bottom burnscript aside',
    draw: 'tug slack twine skynet blow selfburn cloud presto rummage flip rewind prompter quick exploit',
    thread: 'lead shuttle bind knot twine weaver skynet',
    burn: 'singe stir blow brand firetree kindle oilfire starfall snuff',
    expose: 'breach overture',
    aoe: 'twine skynet stir firetree armor ovation sweep starfall dim weaver snuff',
    weak: 'bind dim puppet',
  };
  Object.keys(TAG).forEach(k => { TAG[k] = TAG[k].split(' '); });
  const WORD = { block: /得? ?\d* ?点格挡/, draw: /抽 \d/, thread: /层牵丝/, burn: /层灼/, expose: /层破绽/, aoe: /全体/, weak: /乏力|眩晕/ };
  const inTable = new Set([].concat(...Object.keys(TAG).map(k => TAG[k])));
  const tagged = (k, tag) => (CARDS[k.id].rar === 'x' && !inTable.has(k.id) ? WORD[tag].test(CM.cardDesc({ id: k.id, up: k.up }).replace(/<[^>]+>/g, '')) : TAG[tag].indexOf(k.id) >= 0);
  const PICK = {
    any:    { t: '任何一张', icon: 'u_deck', ok: () => true },
    atk:    { t: '招式', icon: 't_atk', ok: k => CARDS[k.id].type === 'atk' },
    skl:    { t: '技法', icon: 't_skl', ok: k => CARDS[k.id].type === 'skl' },
    pow:    { t: '功牌', icon: 't_pow', ok: k => CARDS[k.id].type === 'pow' },
    zero:   { t: '不花火的牌', icon: 'u_energy0', ok: k => CM.cardCost(k) === 0 },
    block:  { t: '给格挡的牌', icon: 'i_def', ok: k => tagged(k, 'block') },
    draw:   { t: '抽牌的牌', icon: 'g_deck', ok: k => tagged(k, 'draw') },
    thread: { t: '系牵丝的牌', icon: 's_thread', ok: k => tagged(k, 'thread') },
    burn:   { t: '上灼的牌', icon: 's_burn', ok: k => tagged(k, 'burn') },
    expose: { t: '开破绽的牌', icon: 's_expose', ok: k => tagged(k, 'expose') },
    aoe:    { t: '打全体的牌', icon: 'n_fight', ok: k => tagged(k, 'aoe') },
    weak:   { t: '让它乏力的牌', icon: 's_weary', ok: k => tagged(k, 'weak') },
  };
  const FOE = {
    auto:   { t: '看着办', icon: 'u_check' },
    low:    { t: '血最少的', icon: 'u_hp', v: e => -(e.hp + e.block) },
    high:   { t: '血最多的', icon: 'n_boss', v: e => e.hp },
    fierce: { t: '打得最疼的', icon: 'i_atk', v: (e, c) => { const it = c.intent(e); return it.dmg ? it.dmg * it.hits : 0; } },
    thread: { t: '牵丝最多的', icon: 's_thread', v: e => e.st.thread || 0 },
    burn:   { t: '灼最多的', icon: 's_burn', v: e => e.st.burn || 0 },
    expose: { t: '有破绽的', icon: 's_expose', v: e => e.st.expose || 0 },
  };
  function kills(c, k, t) {
    const n = after(c, k, t); if (!n) return false;
    return t ? n.enemies.find(e => e.uid === t.uid).dead : n.alive().length < c.alive().length;
  }
  const isCard = p => /^c:/.test(p);
  const pickOk = (r, k) => (isCard(r.p) ? 'c:' + k.id === r.p : PICK[r.p].ok(k));
  /* 这条规矩眼下能用在哪几种打法上 */
  function hits(c, r, ms) {
    const w = WHEN[r.w];
    let a = ms.filter(m => pickOk(r, m.k) && w.ok(c, r.n, m.k, m.t));
    const f = FOE[r.t];
    if (f && f.v && a.length > 1) {
      const top = Math.max(...a.filter(m => m.t).map(m => f.v(m.t, c)));
      a = a.filter(m => !m.t || f.v(m.t, c) === top);
    }
    return a;
  }

  /* ================= 四、推荐 ================= */
  const nm = e => e.name;
  /* 这一步做成了什么，用一句短话说出来 */
  function reason(a, b, k, t, blind) {
    const def = CARDS[k.id], x = threat(a), y = threat(b), bt = t && b.enemies.find(e => e.uid === t.uid);
    if (b.over === 'win') return '这一下就赢了';
    const dead = a.alive().filter(e => { const z = b.enemies.find(q => q.uid === e.uid); return z && z.dead; });
    if (dead.length) return dead.length > 1 ? '一下打倒 ' + dead.length + ' 个' : '打倒' + nm(dead[0]);
    if (x.leak >= a.player.hp && y.leak < b.player.hp) return '不挡这一下就倒了';
    if (blind) return '先抽牌，再看打什么';
    if (bt && (bt.st.stun || 0) > (t.st.stun || 0)) return '让它这回合动不了';
    if (y.inc < x.inc && x.leak > 0) return '让对手少打 ' + (x.inc - y.inc) + ' 点';
    if (y.block > x.block && x.leak > 0) return y.leak === 0 ? '这回合的伤害全挡住了' : '多挡 ' + (x.leak - y.leak) + ' 点';
    if (bt && (bt.st.expose || 0) > (t.st.expose || 0)) return '露出破绽，后面伤害多一半';
    if (def.type === 'pow') return '早打早用，整场有效';
    if (b.energy > a.energy) return '多出 ' + (b.energy - a.energy) + ' 点火';
    const m = (b.player.st.mightTemp || 0) - (a.player.st.mightTemp || 0);
    if (m > 0) return '先加气势，再出招';
    const hp = c => c.alive().reduce((s, e) => s + e.hp + e.block, 0), dmg = hp(a) - hp(b);
    const th = most(b, 'thread'), bn = most(b, 'burn');
    if (th > most(a, 'thread') && !(dmg > 9)) return '系上牵丝，每张招多打 ' + th;
    if (bn > most(a, 'burn') && dmg < bn) return '上灼，这回合完了烧 ' + (bn + (b.player.st.wildfire || 0));
    if (dmg > 0) return '打掉 ' + dmg + ' 点';
    if (b.player.block > a.player.block) return '多备 ' + (b.player.block - a.player.block) + ' 点格挡';
    return '顺手打出去';
  }
  /* 克隆里抽到的是想象出来的牌：看见一张本来不知道的牌，后面的就不算数了 */
  function sawNew(a, b, real) { return b.hand.some(k => !real.has(k.uid) && !a.hand.some(z => z.uid === k.uid)); }

  /**
   * 推荐这一回合怎么打。c 是真的那场仗（只读），run 可以不给，tactic 是一套战术，不给就按局面算。
   * 返回 [{ uid, target, why, rule }]，按先后排好；空的就是「收手，结束回合」。
   * 抽到牌之前只排到抽牌那一步，抽完再算一次。
   */
  function suggest(c, run, tactic) {
    if (!c || c.over || c.phase !== 'player') return [];
    const rules = (tactic && tactic.rules) || [], rest = !tactic || tactic.rest !== false;
    left = CAP; let cur = imagine(c);
    const open = new Set(c.hand.map(k => k.uid));
    c.drawPile.forEach(k => { if (k.known) open.add(k.uid); });
    c.exh.forEach(k => open.add(k.uid));
    const ban = rules.some(r => r.h) ? (s, k, t) => rules.some(r => r.h && pickOk(r, k) && WHEN[r.w].ok(s, r.n, k, t)) : null;
    const out = [];
    let line = rules.length ? null : search(cur, null);
    for (let step = 0; step < DEEP && !cur.over; step++) {
      let mv = null, idx = -1;
      if (rules.length) {
        const ms = moves(cur, ban), T = horizon(cur);
        for (let i = 0; i < rules.length && !mv; i++) {
          if (rules[i].h) continue;
          let bs = -Infinity;
          hits(cur, rules[i], ms).forEach(m => { const n = after(cur, m.k, m.t); if (!n) return; const s = score(n, T) + potential(n); if (s > bs) { bs = s; mv = m; idx = i; } });
        }
        if (!mv && rest) { left = Math.max(left, 400); line = search(cur, ban); if (line.length) mv = find(cur, line[0]); }
      } else if (step < line.length) mv = find(cur, line[step]);
      if (!mv) break;
      const nx = after(cur, mv.k, mv.t); if (!nx) break;
      const blind = !nx.over && (sawNew(cur, nx, open) || RANDOM[mv.k.id]);
      out.push({ uid: mv.k.uid, target: mv.t ? mv.t.uid : 0, why: reason(cur, nx, mv.k, mv.t, blind), rule: idx });
      if (blind) break;
      cur = nx;
    }
    return out;
  }
  const RANDOM = { starfall: 1, rummage: 1, luantan: 1, serial: 1 };
  const find = (c, s) => { const k = c.hand.find(x => x.uid === s.uid); return k ? { k, t: s.target ? c.enemies.find(e => e.uid === s.target) : null } : null; };

  /* ================= 五、现成的几套 ================= */
  const R = (w, p, t, n, h) => clean1({ w, p, t: t || 'auto', n: n || 0, h: h ? 1 : 0 });
  function clean1(r) {
    if (!r || typeof r !== 'object' || !WHEN[r.w]) return null;
    const p = String(r.p || ''), w = WHEN[r.w];
    if (!(isCard(p) ? CARDS[p.slice(2)] : PICK[p])) return null;
    const o = { w: r.w, p, t: FOE[r.t] ? r.t : 'auto', h: r.h ? 1 : 0, n: 0 };
    if (w.n) { const n = Math.round(Number(r.n)); o.n = Number.isFinite(n) && n ? Math.max(w.n[1], Math.min(w.n[2], n)) : w.n[0]; }
    return o;
  }
  const set = (id, name, icon, say, rules, rest) => ({ id, name, icon, say, rest: rest !== false, rules });
  const BUILTIN = [
    set('b_auto', '看局面', 'u_codex', '把这一手能走的路都试一遍，挑最划算的', []),
    set('b_line', '牵丝', 'g_line', '先把丝系满，再收', [
      R('slim', 'c:reel', 0, 4, 1), R('kill', 'atk', 'fierce'), R('lethal', 'block'), R('always', 'pow'), R('thread', 'c:reel', 'thread', 5), R('slim', 'thread', 'high', 3)]),
    set('b_fire', '灼', 'g_fire', '先点着，再浇油，最后引燃', [
      R('cool', 'c:oilfire', 0, 1, 1), R('cool', 'c:kindle', 0, 5, 1), R('kill', 'atk', 'fierce'), R('lethal', 'block'), R('always', 'pow'), R('burn', 'c:oilfire', 'burn', 4), R('burn', 'c:kindle', 'burn', 8)]),
    set('b_tempo', '连打', 'g_tempo', '先加气势，重的那张留到最后', [
      R('few', 'c:canter', 0, 2, 1), R('few', 'c:ovation', 0, 2, 1), R('kill', 'atk', 'fierce'), R('lethal', 'block'), R('always', 'pow'), R('always', 'c:presto'), R('always', 'c:pose')]),
    set('b_guard', '格挡', 'g_guard', '先挡够，再拿格挡去撞', [
      R('kill', 'atk', 'fierce'), R('always', 'pow'), R('danger', 'block'), R('tough', 'c:armor', 0, 8), R('tough', 'c:borrow', 'fierce', 8)]),
    set('b_deck', '牌库', 'g_deck', '先抽先翻，看清手牌再出招', [
      R('kill', 'atk', 'fierce'), R('lethal', 'block'), R('always', 'pow'), R('always', 'c:oil'), R('always', 'c:rummage'), R('rich', 'draw', 0, 1)]),
  ];

  /* ================= 六、自己的战术：存、改、删 ================= */
  const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, MAX.name);
  function clean(x) {
    if (!x || typeof x !== 'object') return null;
    const id = String(x.id || '');
    if (!/^t[a-z0-9]{4,14}$/.test(id)) return null;
    const at = Number(x.at), rules = (Array.isArray(x.rules) ? x.rules : []).map(clean1).filter(Boolean).slice(0, MAX.rules);
    return { id, name: cleanName(x.name) || '没起名', rest: x.rest !== false, rules, at: Number.isFinite(at) ? Math.max(0, Math.min(9e15, at)) : 0 };
  }
  function cleanBook(b) {
    const o = { v: 1, on: false, use: 'b_auto', list: [], gone: {} };
    if (!b || typeof b !== 'object') return o;
    o.on = !!b.on; o.use = String(b.use || 'b_auto').slice(0, 20);
    const seen = {};
    (Array.isArray(b.list) ? b.list : []).forEach(x => { const t = clean(x); if (t && !seen[t.id] && o.list.length < MAX.list) { seen[t.id] = 1; o.list.push(t); } });
    if (b.gone && typeof b.gone === 'object') Object.keys(b.gone).sort((x, y) => b.gone[x] - b.gone[y]).slice(-20).forEach(id => { const n = Number(b.gone[id]); if (/^t[a-z0-9]{4,14}$/.test(id) && n > 0) o.gone[id] = n; });
    return o;
  }
  /* 两台机器各改各的：同一套留新改的，删掉的不会再冒出来 */
  function merge(a, b) {
    a = cleanBook(a); b = cleanBook(b);
    const m = {}, gone = Object.assign({}, a.gone);
    Object.keys(b.gone).forEach(id => { gone[id] = Math.max(gone[id] || 0, b.gone[id]); });
    a.list.concat(b.list).forEach(t => { if (!m[t.id] || t.at > m[t.id].at) m[t.id] = t; });
    const list = Object.keys(m).map(id => m[id]).filter(t => !(gone[t.id] >= t.at)).sort((x, y) => (x.id < y.id ? -1 : 1));
    return cleanBook({ v: 1, on: a.on, use: a.use, list, gone });
  }

  let book = null;
  const N = () => CM.net;
  /* 名帖里只放一个数组：前面是一套套战术，最后一格 { gone } 记着删掉过哪几套 */
  const pack = () => book.list.concat(Object.keys(book.gone).length ? [{ gone: book.gone }] : []);
  const unpack = a => (Array.isArray(a) ? { list: a.filter(x => x && !x.gone), gone: (a.find(x => x && x.gone) || {}).gone } : null);
  const load = () => {
    if (book) return book;
    book = cleanBook(CM.store && CM.store.get('tactics'));
    return pull();
  };
  /* 两份名帖里的战术合成一份：按改动时间取新的，删过的不回来。net.js 对账号时用 */
  const join = (a, b) => { const x = unpack(a), y = unpack(b); if (!x || !y) return x ? a : y ? b : null; const keep = book; book = merge(cleanBook(x), cleanBook(y)); const out = pack(); book = keep; return out; };
  /* 云端跟着名帖走：名帖里放行 tactics 之后自动两边对齐，没放行就只存在本机 */
  function pull() {
    const n = N(), far = n && n.profile && unpack(n.profile.tactics);
    if (far) {
      const m = merge(book, far);
      if (JSON.stringify(m) !== JSON.stringify(book)) { book = m; if (CM.store) CM.store.set('tactics', book); }
      n.profile.tactics = pack();   // 下次存名帖时，两边合好的这份一起上去
    }
    return book;
  }
  function save() {
    if (CM.store) CM.store.set('tactics', book);
    const n = N();
    if (n && n.profile) { n.profile.tactics = pack(); if (n.saveProfile) n.saveProfile(); }
  }
  const saveLocal = () => { if (CM.store) CM.store.set('tactics', book); };
  const newId = () => 't' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  const get = id => BUILTIN.find(t => t.id === id) || load().list.find(t => t.id === id) || null;

  /* ================= 七、十条心得 =================
     数字都在规则里照打过一遍（tools/tips-check.js），改了牌面的数要重跑。a、b 是同样几张牌，换个次序各打出多少 */
  const TIPS = [
    { k: '选牌', name: '先拿不花火的牌', cards: ['quick', 'shuttle', 'parry', 'pose'], text: '一回合只有 3 点火，不花火的牌等于白多打一张。打赢了先挑它们。', a: [81, '这样拿'], b: [56, '随手拿'], unit: '试演 200 局，通关' },
    { k: '选牌', name: '升级先升还火的', cards: ['presto+', 'tug+', 'flip+'], text: '歇脚时先升「紧锣」，升完不花火；「翻身」升完还 1 点火；「拽线」打身上有牵丝的，也还 1 点。' },
    { k: '选牌', name: '换下一刀，留住架子', cards: ['strike', 'guard'], text: '学了新牌要换下一张，先换「一刀」。「架子」看着不起眼，先把它换光，后面几折就挡不住了。', a: [81, '先换一刀'], b: [41, '先换架子'], unit: '试演 200 局，通关' },
    { k: '次序', name: '先开破绽，再出重手', cards: ['breach', 'exploit', 'strike'], text: '破绽让它多挨一半伤害。「破门」开路，「乘虚」还 1 点火，正好再补「一刀」。', a: [35, '照这样'], b: [22, '乘虚先打'], unit: '3 点火，伤害' },
    { k: '次序', name: '收线留到最后', cards: ['lead', 'strike', 'reel'], text: '身上有牵丝，每张招都多打一截；「收线」会把丝全收走，所以放最后。', a: [26, '照这样'], b: [20, '收线先打'], unit: '3 点火，伤害' },
    { k: '次序', name: '趟马压轴', cards: ['pose', 'quick', 'strike', 'canter'], text: '「趟马」前面每打过一张牌就多 2 点。先「亮相」加气势，零碎的先出，它殿后。', a: [34, '照这样'], b: [19, '倒着打'], unit: '2 点火，伤害' },
    { k: '次序', name: '挡够了就停', cards: ['guard', 'cloud', 'bell'], text: '对手头顶的数就是它这回合要打的。挡到那个数就够，多的下回合清零；想留住，用「金钟」。' },
    { k: '连招', name: '点火、浇油、引燃', cards: ['singe', 'oilfire', 'kindle'], text: '「浇油」碰到已经着了的，9 层变 18 层；「引燃」当场烧一遍，层数一点不少，回合完了再烧。', a: [35, '照这样'], b: [11, '倒着打'], unit: '3 点火，当场伤害' },
    { k: '连招', name: '系到四层，牵一发', cards: ['bind', 'lead', 'yank'], text: '牵丝到 4 层，「牵一发」多打一下。「缠丝」加「引线」正好 5 层，还让它乏力。', a: [30, '照这样'], b: [18, '三张一刀'], unit: '3 点火，伤害' },
    { k: '连招', name: '先架起来，再撞过去', cards: ['guard', 'armor'], text: '「硬靠」按你现有的格挡撞全体，最多 12。先「架子」再「硬靠」，正好 12。', a: [12, '照这样'], b: [7, '硬靠先打'], unit: '3 点火，每个对手挨' },
  ];

  CM.tactics = {
    MAX, WHEN, PICK, FOE, BUILTIN, TIPS,
    suggest, threat, clean, merge, join, rule: clean1,
    list: () => load().list.slice(),
    get,
    /* 现在用的那一套；选的那套被删了就回到「看局面」 */
    get cur() { return get(load().use) || BUILTIN[0]; },
    get on() { return load().on; },
    setOn(v) { load().on = !!v; saveLocal(); },
    use(id) { load(); if (get(id)) { book.use = id; saveLocal(); } },
    full: () => load().list.length >= MAX.list,
    /* 新的没有 id 就给一个；返回存好的那份，满了或太长返回 null */
    put(t) {
      load();
      const x = clean(Object.assign({}, t, { id: t.id && !/^b_/.test(t.id) ? t.id : newId(), at: Date.now() })); if (!x) return null;
      const i = book.list.findIndex(z => z.id === x.id), list = book.list.slice();
      if (i >= 0) list[i] = x; else { if (list.length >= MAX.list) return null; list.push(x); }
      if (JSON.stringify(list).length > MAX.bytes) return null;
      book.list = list; delete book.gone[x.id]; save(); return x;
    },
    remove(id) {
      load(); const i = book.list.findIndex(z => z.id === id); if (i < 0) return false;
      const t = book.list[i];
      book.list.splice(i, 1); book.gone[id] = Math.max(Date.now(), t.at); if (book.use === id) book.use = 'b_auto'; save(); return true;
    },
    pull: () => { load(); return pull(); },
    reload() { book = null; return load(); },
    /* 一条规矩念出来 */
    say(r) {
      const w = WHEN[r.w].t.replace('#', r.n), p = isCard(r.p) ? '「' + CARDS[r.p.slice(2)].name + '」' : PICK[r.p].t;
      return { when: w, pick: p, foe: r.t === 'auto' || r.h ? '' : FOE[r.t].t };
    },
    _: { sig, clone, imagine, search, score, moves, after, horizon, potential, R, isCard, tagged },
  };
})(typeof window !== 'undefined' ? window : globalThis);
