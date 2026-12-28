/* 《长明》每日一战：一天一场，一副强牌对一个强敌，打完就出成绩。
   这一份分两半：前半是牌、对手、排期、算分，不碰 DOM，node 里也能跑；后半（CM.ready 里）登记成一种玩法、画开场页和成绩。
   当天所有人同一副牌、同一个对手、同一个洗牌顺序，全由日期定。
   「秘传」牌只在这里出现（rar: 'x'），不进平常的奖励、铺子和戏谱。 */
(function (root) {
  'use strict';
  const CM = root.CM, { atk, act, cyc } = CM.MV;
  const on = (t, key) => (t && t.st[key]) || 0;
  const D = (CM.daily = {});

  /* ================= 一、秘传牌 =================
     写法同 data.js。每张升级后都带「开场」：开战前挑中的那张是升级版，第一手必到。
     look: 牌框按绝活画；art: 画在 img/card/ 里的名字，就是 id。 */
  const S = {};
  const card = (id, o) => { o.id = id; o.rar = 'x'; o.look = 'r'; o.secret = 1; o.u = Object.assign({ inn: 1 }, o.u); S[id] = o; };

  card('dy_strings', { name: '满台丝', g: 'line', type: 'atk', cost: 2, t: 1, v: { d: 8 },
    d: v => `${v.d} 点伤害。它有几层牵丝，就再打几次。`, now: (c, t, v) => [v.d, 1 + on(t, 'thread')], fx: (c, t, v) => c.hit(t, v.d, 1 + on(t, 'thread')) });
  card('dy_snap', { name: '断线', g: 'line', type: 'skl', cost: 0, t: 1, exh: 1, v: { n: 4 },
    d: v => `收走它最多 ${v.n} 层牵丝，每层 +1 火、抽 1 张。焚。`,
    fx: (c, t, v) => { const n = c.lose(t, 'thread', v.n); if (n) { c.gainEnergy(n); c.draw(n); } } });
  card('dy_hold', { name: '定身', g: 'line', type: 'skl', cost: 1, t: 1, exh: 1, v: { n: 3 },
    d: v => `让它眩晕，再给 ${v.n} 层牵丝。焚。`, fx: (c, t, v) => { c.apply(t, 'stun', 1); c.apply(t, 'thread', v.n); } });
  card('dy_burst', { name: '炸灯', g: 'fire', type: 'atk', cost: 1, t: 1, v: { d: 6, m: 2 },
    d: v => `${v.d} 点伤害，它每层灼再加 ${v.m}。它的灼全部炸掉。`,
    now: (c, t, v) => [v.d + on(t, 'burn') * v.m, 1], fx: (c, t, v) => { const n = on(t, 'burn'), rev = t.rev; c.hit(t, v.d + n * v.m); if (!t.dead && t.rev === rev) c.lose(t, 'burn', n); } });
  card('dy_camp', { name: '火烧连营', g: 'fire', type: 'skl', cost: 0, exh: 1, v: { m: 40 },
    d: v => `全体身上的灼翻一倍（最多加 ${v.m}）。焚。`, fx: (c, t, v) => c.alive().forEach(e => c.apply(e, 'burn', Math.min(v.m, on(e, 'burn')))) });
  card('dy_blaze', { name: '满天火', g: 'fire', type: 'pow', cost: 2, v: { n: 10 },
    d: v => `每回合开始，全体 ${v.n} 层灼。`, fx: (c, t, v) => c.self('snuff', v.n) });
  card('dy_arms', { name: '十八般', g: 'tempo', type: 'atk', cost: 1, t: 1, v: { d: 4, h: 6 },
    d: v => `${v.d} 点伤害，打 ${v.h} 次。`, fx: (c, t, v) => c.hit(t, v.d, v.h) });
  card('dy_drum', { name: '擂鼓', g: 'tempo', type: 'pow', cost: 1, v: { n: 4 },
    d: v => `+${v.n} 气势。`, fx: (c, t, v) => c.self('might', v.n) });
  card('dy_gamble', { name: '孤注', g: 'tempo', type: 'atk', cost: 1, t: 1, v: { d: 56, n: 6 },
    d: v => `${v.d} 点伤害。你掉 ${v.n} 点生命。`,
    fx: (c, t, v) => { c.hit(t, v.d); if (!c.over) { c.loseHp(c.player, v.n); c.fx.push({ t: 'dmg', who: c.player, n: v.n, blocked: 0 }); } } });
  card('dy_shades', { name: '影子戏', g: 'tempo', type: 'pow', cost: 1, v: { n: 18 },
    d: v => `每回合第一张招式打完，影子再补 ${v.n} 点伤害。`, fx: (c, t, v) => c.self('double', v.n) });
  card('dy_mail', { name: '金甲', g: 'guard', type: 'skl', cost: 2, exh: 1, v: { b: 30 },
    d: v => `${v.b} 点格挡。留步。焚。`, fx: (c, t, v) => { c.block(v.b); if (!on(c.player, 'hold')) c.self('hold', 1); } });
  card('dy_mount', { name: '泰山压顶', g: 'guard', type: 'atk', cost: 1, v: { m: 60 },
    d: v => `照你的格挡砸全体，一点不少（最多 ${v.m}）。`, now: (c, t, v) => [Math.min(v.m, c.player.block), 1], fx: (c, t, v) => c.hitAll(Math.min(v.m, c.player.block)) });
  card('dy_incense', { name: '香火', g: 'guard', type: 'pow', cost: 1, v: { n: 7 },
    d: v => `每回合结束，${v.n} 点格挡。`, fx: (c, t, v) => c.self('anchor', v.n) });
  card('dy_trunk', { name: '倒箱', g: 'deck', type: 'skl', cost: 0, exh: 1, v: { n: 5 },
    d: v => `手里的牌全塞回去，打乱牌库，抽 ${v.n} 张。焚。`, fx: (c, t, v) => { c.hand.splice(0).forEach(k => c.toBottom(k)); c.shuffleDeck(); c.draw(v.n); } });
  card('dy_mirror', { name: '回台', g: 'deck', type: 'skl', cost: 1, exh: 1, v: { n: 4 },
    d: v => `从焚掉的牌里随机拿回 ${v.n} 张。焚。`, fx: (c, t, v) => { for (let i = 0; i < v.n; i++) c.recall(k => k.id !== 'dy_mirror' && k.id !== 'serial'); } });
  card('dy_tea', { name: '滚茶', g: 'free', type: 'skl', cost: 0, exh: 1, v: { e: 3, k: 2 },
    d: v => `+${v.e} 火，抽 ${v.k} 张。焚。`, fx: (c, t, v) => { c.gainEnergy(v.e); c.draw(v.k); } });
  card('dy_faces', { name: '换脸', g: 'free', type: 'skl', cost: 0, t: 1, exh: 1, v: { x: 3, w: 2 },
    d: v => `给它 ${v.x} 层破绽，${v.w} 层乏力。焚。`, fx: (c, t, v) => { c.apply(t, 'expose', v.x); c.apply(t, 'weary', v.w); } });
  card('dy_throne', { name: '坐镇', g: 'free', type: 'pow', cost: 2, v: { n: 1 },
    d: v => `每回合 +${v.n} 火，多抽 ${v.n} 张。`, fx: (c, t, v) => { c.self('everlamp', v.n); c.self('prompter', v.n); } });

  /* ================= 二、对手 =================
     对手打的也是秘传牌：每一招都挂着一张（card），亮在他身边；deck 是他出牌的先后，照着轮。
     数值是「对手版」，因为他一回合只出一张。 */
  const F = {};
  const foe = (id, o) => { const deck = o.deck; F['dy_' + id] = Object.assign({ boss: 1, daily: 1, hp: [200, 200], art: { k: 'human', id }, ai: cyc(deck) }, o); };
  /* 招式的伤害都乘上 e.pw（这一对的力道，见 D.TUNE），和 dx 里随局面多打的一起算进牌子上的数 */
  D.CAP = 90;   // 会往上长的那几手（灯影数你出的牌、掀台子算它的格挡……）最多长到这儿：满血不会被一手打没
  const hitBy = (id, d, h, more, o) => { const dx = o && o.dx; return atk(S[id].name, d, h, more, Object.assign({}, o, { card: id, dx: (c, e) => { const n = Math.round((d + (dx ? dx(c, e) : 0)) * (e.pw || 1)); return (dx ? Math.min(D.CAP, n) : n) - d; } })); };
  const doBy = (id, it, fn, o) => act(S[id].name, it, fn, Object.assign({ card: id }, o));
  const junk = (c, id, n) => { for (let i = 0; i < n; i++) c.addCard(id, 'draw'); };

  foe('blade', { name: '刀马旦', trait: '越打越快：擂一通鼓，后面每一下都更重。', deck: ['arms', 'drum', 'gamble', 'shades'],
    moves: { arms: hitBy('dy_arms', 7, 5), drum: doBy('dy_drum', 'buff', (c, e) => { c.eBuff(e, 'might', 4); c.eBlock(e, 30); }),
      gamble: hitBy('dy_gamble', 48), shades: hitBy('dy_shades', 20, 2) } });
  foe('puppeteer', { name: '牵丝师', trait: '专掐你的火和力气；断线之后跟着一阵满台丝。', deck: ['strings', 'hold', 'snap', 'strings2'],
    moves: { strings: hitBy('dy_strings', 13, 3), hold: doBy('dy_hold', 'debuff', (c, e) => { c.self('drain', 1); c.self('weary', 2); c.eBlock(e, 36); }),
      snap: hitBy('dy_snap', 36, 1, c => c.self('fright', 2)), strings2: hitBy('dy_strings', 10, 5) } });
  foe('bloomking', { name: '灯花王', art: { k: 'beast', id: 'bloomking' }, trait: '先把你点着，再炸：你身上每层灼，让炸灯多打 2 点。', deck: ['blaze', 'burst', 'arms', 'camp', 'burst'],
    moves: { blaze: doBy('dy_blaze', 'debuff', (c, e) => { c.self('burn', 12); c.eBuff(e, 'might', 2); c.eBlock(e, 24); }),
      burst: hitBy('dy_burst', 30, 1, null, { dx: c => 2 * on(c.player, 'burn') }), arms: hitBy('dy_arms', 12, 3),
      camp: hitBy('dy_camp', 24, 1, c => c.self('burn', 12)) } });
  foe('corewarden', { name: '守芯人', keep: 1, trait: '甲不会自己掉。压顶照他剩下的格挡砸：先把甲敲碎，就不疼了。', deck: ['mail', 'mount', 'incense', 'arms', 'mount'],
    moves: { mail: doBy('dy_mail', 'def', (c, e) => c.eBlock(e, 60)), mount: hitBy('dy_mount', 28, 1, null, { dx: (c, e) => Math.min(40, e.block) }),
      incense: doBy('dy_incense', 'def', (c, e) => { c.eBlock(e, 40); c.eBuff(e, 'might', 3); }), arms: hitBy('dy_arms', 15, 3) } });
  foe('master', { name: '旧班主', trait: '往你的牌库里塞瓜子壳，让你露破绽，然后孤注一掷。', deck: ['trunk', 'faces', 'gamble', 'mirror', 'strings'],
    moves: { trunk: hitBy('dy_trunk', 32, 1, c => { junk(c, 'husk', 2); c.shuffleDeck(); }, { mix: 1 }), faces: doBy('dy_faces', 'debuff', (c, e) => { c.self('expose', 2); c.self('weary', 1); c.eBlock(e, 30); }),
      gamble: hitBy('dy_gamble', 42), mirror: doBy('dy_mirror', 'buff', (c, e) => { c.eHeal(e, 40); c.eBuff(e, 'might', 3); c.eBlock(e, 20); }), strings: hitBy('dy_strings', 11, 4) } });
  foe('lampkeeper', { name: '掌灯人', trait: '先喝一口滚茶，下一手必是孤注。留好格挡等它。', deck: ['burst', 'tea', 'gamble', 'throne', 'mount'],
    moves: { burst: hitBy('dy_burst', 38, 1, c => c.self('burn', 6)), tea: doBy('dy_tea', 'charge', (c, e) => { c.eBuff(e, 'might', 4); c.eBlock(e, 30); }),
      gamble: hitBy('dy_gamble', 64), throne: doBy('dy_throne', 'buff', (c, e) => { c.eBuff(e, 'might', 4); c.eHeal(e, 30); }), mount: hitBy('dy_mount', 26, 2) } });
  /* 影子戏：你这回合打了几张牌，它就多打几点；牌子上的数随你出牌往上涨 */
  const plays = c => (c.phase === 'player' ? c.cardsThisTurn : c.lastPlays) || 0;
  foe('shadow', { name: '灯下黑', trait: '你的影子：它打影子戏的那个回合，你每打 1 张牌，它就多打 5 点。', deck: ['shades', 'mirror', 'shades2', 'arms'],
    moves: { shades: hitBy('dy_shades', 14, 1, null, { dx: c => 5 * plays(c) }), shades2: hitBy('dy_shades', 24, 1, null, { dx: c => 5 * plays(c) }),
      mirror: doBy('dy_mirror', 'def', (c, e) => { c.eBuff(e, 'might', 3); c.eBlock(e, Math.min(60, 20 + c.player.block)); }), arms: hitBy('dy_arms', 11, 4) } });
  /* 一对：鼓师给水袖伶擂鼓。先倒哪个，自己掂量 */
  foe('drummer', { boss: 0, elite: 1, name: '鼓师', trait: '擂鼓给两个人都添气势。', deck: ['drum', 'gamble', 'mail'],
    moves: { drum: doBy('dy_drum', 'buff', c => c.alive().forEach(x => c.eBuff(x, 'might', 3))), gamble: hitBy('dy_gamble', 26), mail: doBy('dy_mail', 'def', c => c.eBlockAll(24)) } });
  foe('dancer', { boss: 0, elite: 1, name: '水袖伶', trait: '缠得你出手发软；鼓声一起，甩得更狠。', deck: ['strings', 'arms', 'faces'],
    moves: { strings: hitBy('dy_strings', 7, 3), arms: hitBy('dy_arms', 7, 4), faces: hitBy('dy_faces', 20, 1, c => c.self('weary', 1)) } });

  if (CM.addCards) CM.addCards(S); else Object.assign(CM.CARDS, S);
  if (CM.addEnemies) CM.addEnemies(F); else Object.assign(CM.ENEMIES, F);
  D.cards = S; D.foes = F;

  /* ================= 三、班底：八副牌 =================
     每副 20 张，几乎全是磨过的精巧、绝活，再带一张秘传；开战前从 pick 里亮三张秘传，挑一张压上。 */
  const deck = s => s.trim().split(/\s+/).map(x => (x.slice(-1) === '+' ? { id: x.slice(0, -1), up: 1 } : { id: x, up: 0 }));
  D.TEAMS = {
    line: { name: '满台牵丝', g: 'line', relics: ['goldthread', 'mask'], pick: ['dy_snap', 'dy_hold', 'dy_drum', 'dy_tea', 'dy_shades'],
      deck: deck('dy_strings weaver skynet+ puppet twine+ twine+ yank+ yank reel+ cutloose+ cutloose shuttle+ shuttle knot+ knot+ tug+ slack+ cloud+ bell aside+') },
    fire: { name: '一把大火', g: 'fire', relics: ['censer', 'mask'], pick: ['dy_camp', 'dy_blaze', 'dy_mail', 'dy_tea', 'dy_incense'],
      deck: deck('dy_burst wildfire oilfire+ starfall+ swallow+ swallow kindle+ snuff+ firetree stir+ stir+ stir singe+ blow+ blow brand+ selfburn+ dim+ cloud+ bell') },
    tempo: { name: '急急风', g: 'tempo', relics: ['clapper', 'patched'], pick: ['dy_drum', 'dy_shades', 'dy_gamble', 'dy_tea', 'dy_throne'],
      deck: deck('dy_arms ovation thousand+ double rhythm+ stride canter+ canter quick+ quick+ quick pose+ pose presto+ chain+ wheel+ wheel+ cloud+ dodge+ dodge+') },
    guard: { name: '铜墙铁壁', g: 'guard', relics: ['cape', 'mask'], pick: ['dy_mail', 'dy_incense', 'dy_hold', 'dy_faces', 'dy_throne'],
      deck: deck('dy_mount dy_mount fortress+ ironwall+ bell+ armor+ armor+ borrow+ borrow+ borrow+ edge+ edge+ stride+ riposte+ cloud+ cloud+ dy_mount wheel+ wheel+ dodge+') },
    deck: { name: '倒箱倒柜', g: 'deck', relics: ['lots', 'mask'], pick: ['dy_incense', 'dy_gamble', 'dy_tea', 'dy_throne', 'dy_shades'],
      deck: deck('dy_trunk muddle+ muddle+ cinder+ prompter+ serial finale+ oil+ rewind+ rummage+ rummage+ luantan+ luantan+ luantan+ encore+ encore+ sweep+ sweep+ cloud+ dodge+') },
    silkfire: { name: '丝上着火', g: 'fire', relics: ['flint', 'mask'], pick: ['dy_camp', 'dy_faces', 'dy_hold', 'dy_snap', 'dy_blaze'],
      deck: deck('dy_burst skynet+ wildfire snuff+ kindle+ kindle brand+ singe+ singe+ bind+ bind+ twine+ yank+ reel+ knot+ knot+ stir+ stir+ swallow+ bell') },
    star: { name: '名角登台', g: 'tempo', relics: ['tassel', 'mask'], pick: ['dy_drum', 'dy_gamble', 'dy_arms', 'dy_incense', 'dy_faces'],
      deck: deck('dy_shades stride+ stride edge+ heft+ heft encore+ encore+ chain+ breach+ exploit+ exploit+ wheel+ wheel+ cloud+ cloud+ dodge+ glow+ bell flip+') },
    rares: { name: '满台绝活', g: 'free', relics: ['gong', 'mask'], pick: ['dy_throne', 'dy_mirror', 'dy_drum', 'dy_arms', 'dy_incense'],
      deck: deck('dy_tea weaver skynet starfall+ oilfire double+ thousand+ ovation bell+ ironwall fortress+ finale+ prompter+ serial+ everlamp+ swallow+ cloud+ cloud+ dodge+ flip+') },
  };
  /* 八个对手：上场的人、场景 */
  D.RIVALS = {
    blade: { foes: ['dy_blade'], scene: 'stage' }, puppeteer: { foes: ['dy_puppeteer'], scene: 'backstage' }, bloomking: { foes: ['dy_bloomking'], scene: 'wick' },
    corewarden: { foes: ['dy_corewarden'], scene: 'wick' }, master: { foes: ['dy_master'], scene: 'backstage' }, lampkeeper: { foes: ['dy_lampkeeper'], scene: 'tower' },
    shadow: { foes: ['dy_shadow'], scene: 'pit' }, duo: { foes: ['dy_drummer', 'dy_dancer'], scene: 'stage' },
  };
  D.HP = 120;
  /* 每一对的 [对手血量, 对手力道]：自动玩家试出来的，让这一对大约五到七成能赢（见 test/tune.js） */
  /*TUNE*/
  D.TUNE = {
    fire: { blade: [580, 1.4], puppeteer: [540, 1.4], bloomking: [580, 1.58], corewarden: [470, 1.3], master: [470, 1.35], lampkeeper: [580, 1.12], shadow: [580, 1.35], duo: [620, 1.26] },
    silkfire: { blade: [540, 1.12], puppeteer: [430, 1.35], bloomking: [510, 1.02], corewarden: [470, 1.21], master: [430, 1.3], lampkeeper: [510, 0.93], shadow: [470, 1.3], duo: [540, 0.98] },
    guard: { blade: [300, 1.26], puppeteer: [270, 1.21], bloomking: [300, 1.3], corewarden: [270, 1.72], master: [250, 1.21], lampkeeper: [250, 1.16], shadow: [270, 1.4], duo: [450, 0.98] },
    rares: { blade: [510, 1.4], puppeteer: [430, 1.35], bloomking: [510, 1.67], corewarden: [430, 1.95], master: [450, 1.35], lampkeeper: [500, 1.16], shadow: [470, 1.3], duo: [500, 1.16] },
    line: { blade: [580, 1.26], puppeteer: [540, 1.35], bloomking: [620, 1.21], corewarden: [580, 2.05], master: [510, 1.4], lampkeeper: [540, 1.26], shadow: [540, 1.4], duo: [560, 1.21] },
    tempo: { blade: [580, 1.07], puppeteer: [510, 1.07], bloomking: [580, 0.93], corewarden: [510, 1.63], master: [510, 1.07], lampkeeper: [580, 0.93], shadow: [470, 1.16], duo: [430, 1.07] },
    star: { blade: [540, 1.02], puppeteer: [500, 1.07], bloomking: [540, 0.88], corewarden: [500, 1.53], master: [480, 1.07], lampkeeper: [540, 0.93], shadow: [480, 1.21], duo: [480, 0.88] },
    deck: { blade: [340, 1.72], puppeteer: [340, 1.81], bloomking: [340, 1.81], corewarden: [340, 2], master: [340, 1.58], lampkeeper: [340, 1.4], shadow: [340, 1.44], duo: [460, 1.81] },
  };
  /*END*/
  D.tuneOf = (team, rival) => (D.TUNE[team] || {})[rival] || [500, 1];

  /* ================= 四、排期 =================
     第 n 场是什么（班底、对手、亮哪三张秘传、怎么洗牌）全由 n 定。
     LIST 是挑过的场次：每一场都让自动玩家打过几十遍，必赢、必输、两回合就完的都剔掉了（见 test/vet.js）。
     一天一场，按日子往下轮，366 场，轮完从头来。上线以后别动它的先后：动了，当天已经打过的人和没打的人碰上的就不是同一场。 */
  /*LIST*/
  D.LIST = [
    1475, 3049, 3026, 1463, 164, 2465, 2326, 2320, 1539, 2028, 101, 3361, 1534, 2153, 64, 2611, 3402, 128, 3410, 1565, 3629, 3321, 525, 3377, 2408, 2054, 1605, 2159,
    1558, 551, 26, 465, 1336, 428, 2112, 1460, 1602, 3345, 1603, 3563, 45, 3004, 19, 3301, 3525, 2565, 1053, 1301, 117, 3156, 302, 2574, 2551, 422, 341, 70,
    2113, 2542, 378, 314, 1115, 436, 3550, 1030, 627, 2091, 3591, 442, 3489, 2511, 2405, 515, 3507, 1340, 1448, 2354, 2171, 50, 3455, 2557, 3599, 585, 3577, 1149,
    2121, 2592, 524, 3635, 3475, 2032, 1069, 2150, 2079, 3474, 2570, 2617, 1457, 3313, 3340, 3050, 123, 33, 3393, 417, 2373, 365, 2315, 1123, 3427, 3645, 608, 2526,
    2445, 355, 2416, 3348, 3478, 2572, 1374, 2329, 1362, 2425, 1458, 83, 1328, 3648, 88, 308, 1361, 487, 596, 3071, 615, 579, 1018, 2026, 1021, 2325, 3074, 3085,
    2512, 1364, 1110, 1599, 1386, 395, 398, 1099, 2433, 502, 2426, 563, 1134, 1510, 2455, 3359, 169, 3386, 3626, 1044, 3445, 3179, 3080, 479, 21, 3319, 2610, 2144,
    3382, 1484, 3127, 1114, 539, 409, 1482, 2458, 2175, 3318, 3397, 1549, 3001, 168, 2597, 180, 394, 548, 2495, 8, 2520, 3564, 1329, 1367, 2046, 1066, 2334, 1063,
    2174, 3408, 1124, 3012, 523, 1308, 3512, 3511, 2317, 2431, 2469, 2030, 2103, 3510, 3434, 3030, 545, 1611, 108, 3108, 3181, 2017, 1385, 2525, 2403, 127, 1084, 16,
    331, 3039, 1389, 100, 1360, 482, 1536, 1445, 2172, 31, 2601, 413, 3315, 3102, 2125, 1171, 386, 2021, 2621, 360, 3457, 2154, 2429, 2622, 2099, 1476, 405, 1164,
    3472, 3093, 3056, 1351, 3443, 2034, 2327, 3530, 3131, 1511, 1383, 460, 446, 454, 1596, 2109, 1128, 357, 3585, 2123, 328, 1454, 1559, 2583, 172, 1551, 3338, 2019,
    2538, 1100, 522, 332, 2033, 1039, 154, 3483, 2510, 3069, 1371, 3505, 2446, 1093, 3551, 1474, 3308, 2353, 3360, 1514, 2518, 1443, 614, 2540, 517, 35, 2098, 3453,
    2536, 3028, 3617, 1337, 62, 540, 2013, 471, 3520, 107, 1538, 3529, 2537, 2473, 2314, 2530, 1326, 182, 3018, 2567, 1384, 2146, 1357, 3355, 3444, 103, 3491, 1107,
    1405, 356, 2097, 1010, 3333, 3305, 3013, 52, 453, 376, 2484, 1133, 560, 337, 353, 2057, 2362, 2521, 2127, 2148, 420, 2096, 3596, 3140, 3440, 2145, 1054, 91,
    325, 434];
  /*LISTEND*/
  D.bout = n => {
    const rng = new CM.Rng(CM.hash('bout|' + n)), t = rng.pick(Object.keys(D.TEAMS)), r = rng.pick(Object.keys(D.RIVALS));
    return { n, t, r, picks: rng.shuffle(D.TEAMS[t].pick.slice()).slice(0, 3) };
  };
  /* day：'20261225' 这样的一天 */
  const dayNo = day => Math.round(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8)) / 864e5);
  D.day = day => D.bout(D.LIST[dayNo(day) % D.LIST.length]);

  /* 造一局：第 n 场，压上 pick */
  D.make = (seed, b, pick) => {
    const T = D.TEAMS[b.t], run = CM.newRun({ seed, mode: 'daily', len: 1, asc: 0 });
    run.deck = T.deck.map(k => ({ id: k.id, up: k.up })).concat({ id: pick, up: 1 });
    run.relics = T.relics.slice(); run.hp = run.maxHp = D.HP; run.gold = 0;
    run.duel = { n: b.n, t: b.t, r: b.r, pick };
    return run;
  };
  /* 开打前调一次：洗牌只看第几场，不看日子；对手的血和力道按这一对来；接着记每回合一共打掉多少血 */
  D.prepare = (c, run) => {
    const [hp, pw] = D.tuneOf(run.duel.t, run.duel.r), duo = c.enemies.length > 1;
    c.rng = new CM.Rng(CM.hash('deal|' + run.duel.n));
    c.rng.shuffle(c.drawPile.sort((a, b) => a.uid - b.uid));
    c.enemies.forEach((e, i) => { e.pw = pw; e.hp = e.maxHp = duo ? Math.round(hp * [0.45, 0.55][i]) : hp; });
    Object.defineProperty(c, 'dy', { value: { turn: 0, sum: 0, best: 0 } });   // 不可枚举：战术推演照着这场复制的分身不会记到这里来
  };
  /* 引擎里所有掉血都走 loseHp：你的招、灼、倒刺、影子，一起算进这回合的爆发 */
  const lose = CM.Combat.prototype.loseHp;
  CM.Combat.prototype.loseHp = function (who, n) {
    const m = this.dy;
    if (m && !who.isPlayer) {
      if (m.turn !== this.turn) { m.turn = this.turn; m.sum = 0; }
      m.sum += Math.min(n, who.hp); m.best = Math.max(m.best, m.sum);
    }
    return lose.call(this, who, n);
  };

  /* ================= 五、算分 =================
     赢：5000 + 剩的血（一点 20）+ 快（12 回合以内，早一回合 200）+ 爆发（最狠的一回合，一点 5，算到 400）
     输：按打掉对手几成血，最多 3000，加一点爆发，总比赢的低。 */
  D.result = c => {
    const all = c.enemies.reduce((a, e) => a + e.maxHp, 0), left = c.enemies.reduce((a, e) => a + e.hp, 0), won = c.over === 'win' ? 1 : 0;
    const res = { won, turn: c.turn, hp: won ? c.player.hp : 0, burst: c.dy.best, cut: won ? 100 : Math.floor((1 - left / all) * 100) };
    res.parts = won ? [5000, res.hp * 20, Math.max(0, 12 - c.turn) * 200, Math.min(400, res.burst) * 5] : [res.cut * 30, Math.min(1000, res.burst * 2)];
    res.score = res.parts.reduce((a, b) => a + b, 0);
    return res;
  };

  /* ================= 六、画面 ================= */
  if (CM.ready) CM.ready(() => {
    const UI = CM.ui, G = CM.G, A = CM.assets, N = CM.net, C = CM.CARDS, { $, esc, btn, sheet, openOv, closeOv, rich, sfx } = UI, ic = A.ic;
    const seedOf = day => 'D' + day, dayOf = run => String(run.seed).slice(1), dateText = day => `${+day.slice(4, 6)} 月 ${+day.slice(6, 8)} 日`;
    const foesOf = b => D.RIVALS[b.r].foes.map(k => CM.ENEMIES[k]), rivalName = b => foesOf(b).map(e => e.name).join('、');
    /* 今天打到一半、还没分胜负的那一场 */
    const half = day => { const r = CM.saves.aside ? CM.saves.aside('daily') : null; return r && r.duel && r.seed === seedOf(day) ? r : null; };

    /* ---------- 开场：两边亮相，点一张秘传就开打 ---------- */
    function open() {
      const day = N.today(), b = D.day(day), T = D.TEAMS[b.t], foes = foesOf(b), scene = D.RIVALS[b.r].scene, on = half(day), best = N.profile.daily && N.profile.daily.day === day ? N.profile.daily.score : 0;
      const side = (cls, imgs, name, more) => `<section class="dy-side ${cls}"><div class="dy-figs">${imgs.map(i => `<img src="${A.fig(i)}" alt="" draggable="false">`).join('')}</div><div class="dy-who"><h3>${esc(name)}</h3>${more}</div></section>`;
      const el = openOv(sheet({ cls: 'dy', x: true, body:
        `<p class="dy-day">每日一战<span>${dateText(day)}</span></p>` +
        side('dy-me', ['hero'], T.name, `<div class="dy-kit">${T.relics.map(id => UI.relicHTML(id)).join('')}<button class="ib" data-act="deck" aria-label="看这副牌" data-tip="txt|看这副牌|今天所有人都是这 ${T.deck.length} 张。">${ic('u_deck')}<small>${T.deck.length}</small></button></div>`) +
        side('dy-foe' + (foes.length > 1 ? ' two' : ''), foes.map(e => e.art.id), rivalName(b), foes.map(e => `<p>${rich(e.trait)}</p>`).slice(0, 1).join('')) +
        `<div class="dy-mid">${on ? `<p class="dy-say">这一场打到一半</p>${btn('go-on', '接着打', { icon: 'n_fight' })}<p class="dy-or">或者从头来，再挑一张</p>` : '<p class="dy-say">挑一张秘传，开场就在手上</p>'}
          <div class="cards deal dy-pick">${b.picks.map((id, i) => UI.cardHTML({ id, up: 1 }, { act: 'pick', attr: `data-id="${id}" style="--i:${i}"`, eager: true })).join('')}</div>
          ${best ? `<p class="dy-best">${ic('u_rank')}今天最好 <b>${best}</b></p>` : ''}</div>` }), { cls: 'full' });
      $('.sheet', el).style.backgroundImage = `url(${A.scene(scene)})`;
      A.preload([A.scene(scene)].concat(foes.map(e => A.fig(e.art.id)), foes.reduce((a, e) => a.concat(e.deck.map(m => A.card(e.moves[m].card))), [])));
      el._acts = {
        pick(x) { sfx('card'); closeOv(el, true); UI.begin(D.make(seedOf(day), b, x.dataset.id)); },
        'go-on'() { closeOv(el, true); UI.resumeRun(half(day)); },
        deck() { openOv(sheet({ cls: 'full', x: true, title: T.name, sub: `${T.deck.length} 张，再加你挑的一张`, body: UI.viewer(UI.stack(UI.sortCards(T.deck))) })); },
      };
      return el;
    }

    /* ---------- 打的时候：对手接下来三手牌摊开摆在他身边 ---------- */
    const DOES = { def: '加格挡', buff: '给自己加强', debuff: '给你添麻烦', charge: '憋一口气' };
    const ahead = (c, e) => { const list = e.def.deck, at = e.turn + (e.off || 0); return [0, 1, 2].map(i => list[(at + i) % list.length]); };
    D.ahead = ahead;
    const tell = (c, e, m) => (m.d ? `照眼下算，${c.calcAtk(e, c.player, m.d + (m.dx ? m.dx(c, e) : 0), {})} 点${m.h > 1 ? `，打 ${m.h} 次` : ''}。` : `${DOES[m.it] || ''}。`);
    const nextHTML = (c, e) => ahead(c, e).map((k, i) => { const m = e.def.moves[k], d = C[m.card]; return `<span class="dy-nx${i ? '' : ' now'}" data-tip="txt|${i ? ['', '下一手', '再下一手'][i] : '这一手'}：${d.name}|${tell(c, e, m)}"><img src="${A.card(d.id)}" alt="${d.name}" draggable="false"><b>${d.name}</b></span>`; }).join('');
    const mine = c => G.run && G.run.duel && G.combat === c;
    function paint(c) {
      if (!mine(c)) return;
      c.enemies.forEach(e => {
        const u = $('#u-' + e.uid); if (!u || e.dead || !e.def.deck) return;
        let box = $('.dy-next', u); if (!box) { box = root.document.createElement('div'); box.className = 'dy-next'; u.appendChild(box); }
        const h = nextHTML(c, e); if (box._h !== h) { box._h = h; box.innerHTML = h; }
      });
    }
    UI.on('combat', c => { if (mine(c)) { UI.setScene(D.RIVALS[G.run.duel.r].scene, 'fight'); paint(c); } });
    UI.on('sync', paint);
    UI.on('combat-end', o => { const run = G.run; if (run && run.duel) { run.duel.res = D.result(o.c); run.floor = run.duel.res.turn; } });
    /* 这回合一共打掉多少血：算分要看最狠的一回合，打的时候就看得见 */
    UI.addPanel({ id: 'daily', html: c => { const m = c.dy, n = m && m.turn === c.turn ? m.sum : 0; return n ? `<span class="dy-sum${n === m.best ? ' top' : ''}" data-tip="txt|这回合打掉 ${n}|最狠的一回合算进成绩，到目前是 ${m.best}。">${ic('i_atk')}<b>${n}</b></span>` : ''; } });

    /* ---------- 玩法 ---------- */
    const resOf = run => run.duel.res || (run.duel.res = G.combat && G.combat.dy ? D.result(G.combat) : { won: 0, turn: 0, hp: 0, burst: 0, cut: 0, parts: [0, 0], score: 0 });
    UI.addMode('daily', {
      name: '每日一战', keep: true,
      noHint: true,   // 要排名次，出牌提示收起来（照着提示打，十场赢九场多）；tactics-ui.js 的 panel 认这一项
      label: run => (run.duel ? `${dateText(dayOf(run))} · ${rivalName(run.duel)}` : ''),
      setup: run => { run.act = CM.ACTS.length - 1; return { foes: D.RIVALS[run.duel.r].foes, type: 'boss' }; },
      onCombat: D.prepare,
      score: run => { const r = resOf(run); run.floor = r.turn; return r.score; },
      finish: (run, rec) => {
        const r = resOf(run), who = rivalName(run.duel), best = N.profile.daily && N.profile.daily.day === dayOf(run) ? N.profile.daily.score : 0;
        const st = (i, v, l) => `<div>${ic(i)}<b>${v}</b><span>${l}</span></div>`, part = r.won ? ['得胜', '剩下的生命', '早收场', '最狠一回合'] : ['打掉的血', '最狠一回合'];
        return {
          title: r.won ? '满堂彩' : '戏散了',
          text: r.won ? `第 ${r.turn} 回合，放倒${esc(who)}。` : `${esc(who)}还剩 ${100 - r.cut}% 的血。`,
          html: `<div class="stats">${r.won ? st('u_hp', r.hp, '剩下') : st('n_boss', r.cut + '%', '打掉')}${st('u_fast', r.turn, '回合')}${st('i_atk', r.burst, '最狠一回合')}${st('u_rank', best, '今天最好')}</div>
            <ul class="parts">${part.map((t, i) => (r.parts[i] ? `<li><span>${t}</span><b>${r.parts[i]}</b></li>` : '')).join('')}</ul>`,
          foot: btn('daily', '再打一场', { icon: 'n_fight' }),
        };
      },
    });
    UI.addMenu({ id: 'daily', icon: 'u_daily', text: '每日一战', act: 'daily', order: 10 });
    UI.ACT.daily = open;
  });
})(typeof window !== 'undefined' ? window : globalThis);
