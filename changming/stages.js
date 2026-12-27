/* 《长明》关卡：第三折「池座」、第五折「灯芯」的敌人，五折的对阵表，六出奇遇。
   排在 data.js 后面、engine.js 前面。写法见 data.js「敌人」一节；招里能用的引擎方法见 engine.js「敌人用」一节。 */
(function (root) {
  'use strict';
  const CM = root.CM, E = CM.ENEMIES, { atk, act, cyc, others } = CM.MV;
  /* 自己掉血（灰偶掉渣）：不会把自己掉死 */
  const shed = (c, e, n) => { n = Math.min(n, e.hp - 1); if (n > 0) { c.loseHp(e, n); c.fx.push({ t: 'dmg', who: e, n, blocked: 0 }); } };
  /* 你刚过去的那个回合打出了几张牌（敌人行动时就是刚结束的这个回合） */
  const plays = c => (c.phase === 'enemy' ? c.cardsThisTurn || c.lastPlays : c.lastPlays) || 0;
  const give = (c, id, n, pile = 'draw') => { for (let i = 0; i < n; i++) c.addCard(id, pile); };

  /* ================= 第三折 · 池座：看客来捣乱 ================= */
  E.seedeater = { name: '嗑瓜子的', hp: [52, 60], art: { k: 'human', id: 'seedeater' }, trait: '往你的牌库里吐瓜子壳，得花火才扫得掉。',
    moves: { spit: atk('吐壳', 7, 1, c => give(c, 'husk', 2)), shower: atk('撒一把', 4, 3), crack: atk('嗑得正香', 10, 1, c => give(c, 'husk', 1, 'bottom')) },
    ai: cyc(['spit', 'shower', 'crack']) };

  E.teaman = { name: '茶博士', hp: [78, 88], art: { k: 'human', id: 'teaman' }, trait: '滚水烫人；会给同伴续茶回血。',
    moves: { scald: atk('滚水', 9, 1, c => c.self('burn', 3)), pour: atk('长嘴一注', 15),
      refill: act('续茶', 'buff', (c, e) => { c.alive().forEach(x => c.eHeal(x, 10)); c.eBlock(e, 6); }) },
    ai: cyc(['scald', 'pour', 'refill']) };

  E.heckler = { name: '喝倒彩的', hp: [44, 52], art: { k: 'human', id: 'heckler' }, trait: '往你的牌库里塞倒彩，攥在手里过回合就掉血。',
    moves: { jeer: act('起哄', 'debuff', c => { c.addCard('boo', 'draw'); c.self('fright', 1); }), shoe: atk('扔鞋', 10), whistle: atk('嘘声', 6, 1, c => c.self('weary', 1)) },
    ai: cyc(['jeer', 'shoe', 'whistle', 'shoe']) };

  E.candyman = { name: '卖糖人的', hp: [68, 76], art: { k: 'human', id: 'candyman' }, trait: '分糖人，给同伴添气势和格挡。先收拾他。',
    moves: { pole: atk('草靶子', 11), syrup: atk('糖稀', 7, 1, c => c.self('weary', 2)),
      treat: act('分糖人', 'buff', (c, e) => {
        const o = others(c, e);
        if (o.length) o.forEach(x => { c.eBuff(x, 'might', 2); c.eBlock(x, 8); });
        else { c.eBuff(e, 'might', 2); c.eBlock(e, 8); } }) },
    ai: cyc(['treat', 'pole', 'syrup']) };

  /* 票友：亮相的那一回合带着倒刺，下一手架子散了才还手 */
  const unpose = (c, e) => { if (e.posing) { c.lose(e, 'thorns', e.posing); e.posing = 0; } };
  E.fan = { name: '票友', hp: [84, 94], art: { k: 'human', id: 'fan' }, trait: '亮相时攒着格挡、带着倒刺，别在这时候连打。',
    moves: {
      pose: act('亮相', 'def', (c, e) => { unpose(c, e); c.eBlock(e, 14); c.eBuff(e, 'thorns', 4); e.posing = 4; }),
      aria: { name: '学一嗓子', it: 'atk', d: 17, h: 1, fn: (c, e) => { unpose(c, e); c.eAttack(e, 17); } },
      fold: { name: '扇子功', it: 'atk', d: 7, h: 2, fn: (c, e) => { unpose(c, e); c.eAttack(e, 7, 2); } } },
    ai: cyc(['pose', 'aria', 'fold']) };

  E.boxguest = { name: '包厢客', elite: 1, hp: [196, 210], art: { k: 'human', id: 'boxguest' }, trait: '赏钱连着砸；嫌吵时让你又乏又怯，紧跟着摔茶碗。',
    moves: { coins: atk('砸赏钱', 8, 3), bowl: atk('摔茶碗', 24),
      hush: act('嫌吵', 'debuff', (c, e) => { c.self('weary', 2); c.self('fright', 2); c.eBlock(e, 12); }),
      lavish: act('一掷千金', 'buff', (c, e) => { c.eBuff(e, 'might', 2); c.eBlock(e, 10); }) },
    ai: cyc(['coins', 'hush', 'bowl', 'lavish']) };

  /* 评戏人：下一手有多重，看你这一回合打了几张牌（你下个回合开头就亮出来） */
  E.critic = { name: '评戏人', elite: 1, hp: [180, 192], art: { k: 'human', id: 'critic' }, trait: '你一回合打的牌越多，他下一手批得越重：4 张起连批，6 张起痛批。',
    moves: { light: atk('略评', 16), note: atk('连批', 11, 2), pan: atk('痛批', 11, 3, c => c.addCard('boo', 'draw')),
      ink: act('蘸墨', 'buff', (c, e) => { c.eBuff(e, 'might', 2); c.eBlock(e, 14); }) },
    ai: (e, c) => { if (e.turn % 4 === 3) return 'ink'; const n = plays(c); return n >= 6 ? 'pan' : n >= 4 ? 'note' : 'light'; } };

  const FULL = ['callin', 'throwing', 'uproar', 'stomp', 'cheer', 'surge'];
  E.fullhouse = { name: '满堂', boss: 1, hp: [302, 302], art: { k: 'beast', id: 'fullhouse' }, trait: '台上没帮手，就叫人上来起哄；一跺脚，你的牌库就乱了。',
    moves: {
      callin: act('叫人', 'summon', c => { if (c.alive().length < 3) c.summon('heckler'); }),
      rally: act('鼓噪', 'buff', (c, e) => { c.eBuff(e, 'might', 1); c.eBlock(e, 10); }),
      throwing: atk('扔东西', 6, 3), stomp: atk('跺脚', 25, 1, c => c.shuffleDeck(), { it: 'atk', mix: 1 }),
      uproar: act('起哄', 'debuff', c => { c.addCard('boo', 'draw'); c.self('fright', 2); c.self('weary', 1); }),
      cheer: act('叫好', 'buff', (c, e) => { c.eBuff(e, 'might', 1); c.eBlock(e, 14); c.eHeal(e, 8); }),
      surge: atk('涌上台', 17, 1, c => c.self('expose', 2)) },
    /* 帮手还在，就不叫人，自己鼓噪 */
    ai: (e, c) => { const m = FULL[e.turn % FULL.length]; return m === 'callin' && c.alive().length >= 2 ? 'rally' : m; } };

  /* ================= 第五折 · 灯芯：火里的东西 ================= */
  E.tongue = { name: '火舌', hp: [135, 148], art: { k: 'beast', id: 'tongue' }, trait: '每一下都带灼，越烧越旺。',
    moves: { lick: atk('舔', 16, 1, c => c.self('burn', 3)), whip: atk('卷', 7, 3, c => c.self('burn', 2)),
      rise: act('窜高', 'buff', (c, e) => { c.eBuff(e, 'might', 1); c.eBlock(e, 10); }) },
    ai: cyc(['lick', 'whip', 'rise']) };

  E.soot = { name: '烟炱', hp: [140, 153], art: { k: 'beast', id: 'soot' }, trait: '往你的牌库里落灯灰，占你的手。',
    moves: { fall: act('落灰', 'debuff', c => { give(c, 'ash', 3); c.self('fright', 1); }), puff: atk('扑', 24), smother: atk('蒙头', 18, 1, c => c.self('weary', 2)) },
    ai: cyc(['fall', 'puff', 'smother']) };

  /* 油魂：同伴倒下，它能把同伴重新点着一次（半条命回来） */
  const canRek = (x, e) => x.dead && x !== e && !x.rekindled && !x.def.boss && !x.def.elite && x.key !== 'oilghost';
  E.oilghost = { name: '油魂', hp: [140, 153], art: { k: 'beast', id: 'oilghost' }, trait: '给同伴添油回血；同伴倒下，它能重新点着一次。先灭它。',
    moves: { drip: atk('滴油', 13, 1, c => c.self('burn', 3)), slick: atk('泼油', 22),
      mend: act('添油', 'buff', (c, e) => {
        const w = c.alive().slice().sort((a, b) => (b.maxHp - b.hp) - (a.maxHp - a.hp))[0];
        if (w.hp < w.maxHp) c.eHeal(w, 16); else c.eBlock(e, 12); }),
      rekindle: act('续命', 'summon', (c, e) => {
        const x = c.enemies.find(y => canRek(y, e));
        if (!x) { c.eBlock(e, 12); return; }
        x.rekindled = 1; e.lit = 1;
        const n = c.summon(x.key);
        n.hp = Math.ceil(n.maxHp / 2); n.rekindled = 1;
        c.note(x.name + '又被点着了'); }) },
    ai: (e, c) => (!e.lit && c.enemies.some(x => canRek(x, e)) ? 'rekindle' : ['drip', 'mend', 'slick'][(e.turn + (e.off || 0)) % 3]) };

  E.ashpuppet = { name: '灰偶', hp: [156, 172], init: e => { e.st.thorns = 4; }, art: { k: 'human', id: 'ashpuppet' }, trait: '一碰就扎手；它每动一下，自己也掉 6 点生命。',
    moves: { swing: atk('抡', 24, 1, (c, e) => shed(c, e, 6), { it: 'atk' }),
      crumble: atk('掉渣', 12, 1, (c, e) => { give(c, 'ash', 2); shed(c, e, 6); }),
      brace: act('抱成一团', 'def', (c, e) => { c.eBlock(e, 14); shed(c, e, 6); }) },
    ai: cyc(['swing', 'crumble', 'brace']) };

  E.shadow = { name: '灯下黑', hp: [156, 169], art: { k: 'human', id: 'shadow' }, trait: '你的影子：你留着多少格挡，它照样添多少；你系的线，它顺着爬回来变成气势。',
    moves: { copy: atk('学你一招', 22), combo: atk('学你连招', 10, 3),
      mirror: act('照影', 'def', (c, e) => c.eBlock(e, Math.min(26, 6 + c.player.block))),
      backline: act('顺线', 'buff', (c, e) => {
        const t = c.lose(e, 'thread', 99);
        c.eBuff(e, 'might', Math.max(1, Math.ceil(t / 2)));
        if (t) c.note('影子顺着线爬了回来'); }) },
    ai: cyc(['copy', 'mirror', 'combo', 'backline']) };

  /* 灯花王：亮出「结苞」的那个回合里打掉它 50 点生命，灯花就落了，下一手只剩火苗乱晃 */
  const BLOOM = ['sparks', 'bud', 'burst', 'scorch'];
  E.bloomking = { name: '灯花王', elite: 1, hp: [380, 400], art: { k: 'beast', id: 'bloomking' }, trait: '它「结苞」的那个回合，打掉它 50 点生命，灯花就落了；不然下一手爆开。',
    moves: { sparks: atk('溅火星', 12, 3, c => give(c, 'ash', 2)), burst: atk('爆灯花', 51, 1, c => c.self('burn', 5)),
      gutter: atk('火苗乱晃', 20), scorch: atk('燎', 21, 1, c => c.self('burn', 4)),
      bud: act('结苞', 'charge', (c, e) => {
        e.knocked = (e.mark == null ? e.hp : e.mark) - e.hp >= 50 ? 1 : 0;
        if (e.knocked) { c.eBlock(e, 8); c.note('灯花被打落了'); } else { c.eBlock(e, 16); c.eBuff(e, 'might', 1); } }) },
    ai: e => {
      const m = BLOOM[e.turn % 4];
      if (m === 'bud') e.mark = e.hp;                 // 记下亮出「结苞」时的生命
      return m === 'burst' && e.knocked ? 'gutter' : m; } };

  E.corewarden = { name: '守芯人', elite: 1, hp: [374, 393], art: { k: 'human', id: 'corewarden' }, trait: '掐芯让你下回合少 1 点火；立剪之后必是一剪到底。',
    moves: { pinch: atk('掐芯', 20, 1, c => c.self('drain', 1)), sweep: atk('回剪', 14, 3), shear: atk('一剪到底', 41),
      stand: act('立剪', 'charge', (c, e) => { c.eBlock(e, 24); c.eBuff(e, 'might', 1); }) },
    ai: cyc(['pinch', 'sweep', 'stand', 'shear']) };

  /* 长明：灯火本身。打灭一次会再亮起来，换一套更凶的招（引擎把 e.turn 归零，两段都从头轮） */
  E.everflame = { name: '长明', boss: 1, hp: [351, 351], art: { k: 'beast', id: 'everflame' }, trait: '打灭一次，它会再亮起来。添油、复燃之后，下一手最重。',
    moves: { tongues: atk('火舌', 14, 3), cinders: atk('落烬', 25, 1, c => give(c, 'ash', 3)), blaze: atk('大明', 55),
      glare: act('灼目', 'debuff', c => { c.self('burn', 5); c.self('fright', 2); }),
      feed: act('添油', 'charge', (c, e) => { c.eBuff(e, 'might', 1); c.eBlock(e, 16); }) },
    ai: cyc(['tongues', 'glare', 'cinders', 'feed', 'blaze']),
    phase2: { hp: 0.8, name: '长明 · 不灭', art: { k: 'beast', id: 'everflame2' }, text: '灯灭了一瞬。然后它又亮了起来，比刚才更亮。',
      moves: { sear: atk('燎原', 25, 1, c => c.self('burn', 4)), rain: atk('火雨', 12, 4), last: atk('长明', 62),
        gulp: act('吞光', 'debuff', c => { c.self('drain', 1); give(c, 'ash', 2); c.shuffleDeck(); }, { mix: 1 }),
        relight: act('复燃', 'charge', (c, e) => { c.eBuff(e, 'might', 1); c.eBlock(e, 20); }) },
      ai: cyc(['sear', 'rain', 'gulp', 'relight', 'last']) } };

  /* ================= 五折的遭遇表 ================= */
  const acts = [
    { name: '后台', sub: '第一折', scene: 'backstage', blurb: '戏箱堆到梁上。没人收的偶，自己学会了动。',
      easy: [['moth', 'moth'], ['rat'], ['paper', 'moth'], ['tangle']],
      norm: [['broken'], ['rat', 'moth'], ['moth', 'moth', 'moth'], ['tangle', 'paper'], ['broken', 'moth'], ['rat', 'rat'], ['paper', 'paper', 'rat']],
      elite: [['keeper'], ['botch']], boss: ['master'] },
    { name: '台口', sub: '第二折', scene: 'stage', blurb: '锣鼓还在响。台上的角儿早忘了自己在演谁。',
      easy: [['extra', 'extra'], ['dancer'], ['drummer', 'extra']],
      norm: [['general'], ['extra', 'extra', 'extra'], ['dancer', 'extra'], ['drummer', 'blade'], ['blade', 'extra'], ['general', 'extra'], ['dancer', 'drummer']],
      elite: [['twinspear'], ['puppeteer']], boss: ['faceless'] },
    { name: '池座', sub: '第三折', scene: 'pit', blurb: '幕的另一边。看客们嗑着瓜子，等你出丑。',
      easy: [['seedeater', 'heckler'], ['teaman'], ['fan'], ['candyman', 'heckler']],
      norm: [['fan', 'heckler'], ['teaman', 'seedeater'], ['candyman', 'fan'], ['seedeater', 'seedeater', 'heckler'],
        ['teaman', 'candyman'], ['heckler', 'heckler', 'seedeater'], ['fan', 'teaman'], ['seedeater', 'candyman']],
      elite: [['boxguest'], ['critic']], boss: ['fullhouse'] },
    { name: '灯阁', sub: '第四折', scene: 'tower', blurb: '越往上越亮，也越烫。长明灯就在头顶。',
      easy: [['wax'], ['ember', 'ember'], ['smoke']],
      norm: [['thrall'], ['ember', 'ember', 'ember'], ['wax', 'ember'], ['wick', 'smoke'], ['thrall', 'ember'], ['wick', 'wax'], ['smoke', 'thrall']],
      elite: [['trimmer'], ['dreg']], boss: ['lampkeeper'] },
    { name: '灯芯', sub: '第五折', scene: 'wick', blurb: '你走进了火里。这里没有影子，只有灯自己。',
      easy: [['tongue'], ['shadow'], ['ashpuppet'], ['soot']],
      norm: [['tongue', 'soot'], ['oilghost', 'tongue'], ['ashpuppet', 'soot'], ['shadow', 'soot'], ['oilghost', 'ashpuppet'],
        ['tongue', 'tongue'], ['shadow', 'tongue'], ['oilghost', 'soot']],
      elite: [['bloomking'], ['corewarden']], boss: ['everflame'] },
  ];
  CM.ACTS.length = 0; acts.forEach(a => CM.ACTS.push(a));   // 原地换，别处拿着的引用不会失效

  /* ================= 奇遇（其余的在 data.js） =================
     acts（可选）：这出奇遇只在第几折出现（0 起）。 */
  const EV = [
    { id: 'seat', name: '空座', glyph: '座', acts: [2],
      text: '池座正中有一把空椅子，椅背上贴着一张红纸，写着你的名字。四周的看客都扭过头来，等你坐下。',
      opts: [{ t: '坐下歇一歇', d: '回复 22 点生命，牌组里混进 1 张倒彩', ops: [['heal', 22], ['card', 'boo']] },
        { t: '撕了那张红纸', d: '失去 6 点生命，拿掉牌组里的 1 张牌', ops: [['hp', -6], ['remove']] },
        { t: '站着演完', d: '选 1 张牌升级', ops: [['upgrade']] }] },
    { id: 'mirror', name: '妆镜', glyph: '镜',
      text: '一面化妆镜还亮着一圈小灯。镜子里的你背后没有杆，也没有线。桌上的油彩还没干。',
      opts: [{ t: '勾一张新脸', d: '花 70 铜钱，三张绝活里选 1 张', need: r => r.gold >= 70, ops: [['gold', -70], ['rare']] },
        { t: '擦掉旧妆', d: '最大生命 -3，拿掉牌组里的 1 张牌', ops: [['maxhp', -3], ['remove']] },
        { t: '照一照就走', d: '随机升级 1 张牌', ops: [['upRandom', 1]] }] },
    { id: 'shrine', name: '祖师龛', glyph: '龛',
      text: '墙上嵌着一只小龛，供着祖师爷。香炉是冷的，供果倒还新鲜。祖师爷的脸被烟熏得看不清。',
      opts: [{ t: '上一炷香', d: '花 30 铜钱，回复 15 点生命，随机升级 1 张牌', need: r => r.gold >= 30, ops: [['gold', -30], ['heal', 15], ['upRandom', 1]] },
        { t: '磕个头', d: '最大生命 +4', ops: [['maxhp', 4]] },
        { t: '顺走供果', d: '一半机会得 1 件行头，一半机会挨一下，失去 12 点生命、缠进 1 张线头', ops: [['gamble', { p: 0.5, win: [['relic']], lose: [['hp', -12], ['card', 'tangle']] }]] }] },
    { id: 'oilman', name: '卖油郎', glyph: '油',
      text: '一个挑油担子的影子歇在路边，油桶沿上挂着一把长柄的提子。“灯要油，偶也要油。”他说。',
      opts: [{ t: '打一提子', d: '花 35 铜钱，回复 24 点生命', need: r => r.gold >= 35, ops: [['gold', -35], ['heal', 24]] },
        { t: '买他的老物件', d: '花 110 铜钱，得 1 件行头', need: r => r.gold >= 110, ops: [['gold', -110], ['relic']] },
        { t: '先赊着', d: '回复 14 点生命，最大生命 -3', ops: [['heal', 14], ['maxhp', -3]] }] },
    { id: 'rod', name: '断杆', glyph: '杆',
      text: '地上横着半截竹杆。你认得它，断口还是新的。它曾经替你抬手、替你迈步。',
      opts: [{ t: '削成一把短刀', d: '失去 5 点生命，随机升级 2 张牌', ops: [['hp', -5], ['upRandom', 2]] },
        { t: '当柴烧了', d: '拿掉牌组里的 1 张牌', ops: [['remove']] },
        { t: '绑回背上', d: '最大生命 +8，牌组里缠进 1 张线头', ops: [['maxhp', 8], ['card', 'tangle']] }] },
    { id: 'lastfire', name: '余火', glyph: '烬', acts: [3, 4],
      text: '角落里缩着一小团火，快灭了。它看见你，往后缩了缩，又舍不得离你身上那点油太远。',
      opts: [{ t: '分它一点油', d: '失去 9 点生命，得 1 件行头', ops: [['hp', -9], ['relic']] },
        { t: '借它点个火', d: '得 1 张引燃', ops: [['card', 'kindle']] },
        { t: '一口吹灭', d: '得 60 铜钱', ops: [['gold', 60]] }] },
  ];
  EV.forEach(ev => { if (!CM.EVENTS.some(x => x.id === ev.id)) CM.EVENTS.push(ev); });
})(typeof window !== 'undefined' ? window : globalThis);
