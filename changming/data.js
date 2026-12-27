/* 《长明》数据：牌、行头、敌人、奇遇、进阶。只有数据和效果函数，不碰 DOM。（v4）
   排在最前面加载；第三、五折的敌人和五折的对阵表在 stages.js。全部内容的一览见 CARDS.md。 */
(function (root) {
  'use strict';
  const CM = (root.CM = root.CM || {});

  /* ---------- 关键词（牌面上出现这些词，鼠标停上去就解释） ---------- */
  /* 开锣前要做的登记都写在 CM.ready(() => …) 里，main.js 开锣时统一跑一遍 */
  const boot = [];
  CM.ready = fn => { if (CM.started) fn(); else boot.push(fn); };
  CM.boot = () => { CM.started = true; boot.splice(0).forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); };

  CM.KEYWORDS = {
    '牵丝': '系在敌人身上的线。你每打出一张招式，对它多打 1 点（每层）；连打的牌只有第一下吃到。最多 6 层（有的牌和行头能加，封顶 10 层），不会自己掉。',
    '灼': '对手的回合演完后，掉等同层数的生命，格挡挡不住，然后层数减半。你和敌人身上的灼一样烧。',
    '破绽': '挨招式时多受一半伤害。每回合少 1 层。',
    '乏力': '招式伤害少四分之一。每回合少 1 层。',
    '怯场': '从牌得到的格挡少四分之一。每回合少 1 层。',
    '气势': '招式每打中一下，多打 1 点（每层）。',
    '身段': '从牌得到的格挡多 1 点（每层）。',
    '倒刺': '被招式打中一下，就让对方掉等同层数的生命。',
    '格挡': '先替你挨打。你的回合开始时清零。',
    '留步': '下个回合开始时，格挡不清零。',
    '眩晕': '跳过下一次行动。',
    '火': '打牌要花的灯火，每回合回满 3 点。',
    '焚': '打出后烧掉，这场不再回来。',
    '虚': '回合结束还在手里，就自己烧掉。',
    '返场': '打出后放回牌库最上面，下次抽牌先抽到它。',
    '留手': '回合结束时留在手里，不塞回牌库。',
    '开场': '每场开打，必定在起手牌里。',
    '打乱': '把牌库重新洗一遍。这回合打出去的牌仍压在最底下。',
    '牌库': '你上台的 30 张牌摞成一摞：从最上面抽，用过的按先后塞回最底下。同一回合里，打出去的牌抽不回来。',
    '箱底': '拿到过、但没上台的牌。不打仗时可以在「牌组」里换上来。',
    '催场': '一场戏拖得太久，锣鼓就来催：从第 15 回合起（进阶二以上是第 12 回合），每回合所有敌人得 2 层气势。',
  };

  /* ---------- 牌 ----------
     type 招 atk / 技 skl / 功 pow / 咒 cur / 杂 sta
     rar  起始 s / 寻常 c / 精巧 u / 绝活 r / 特殊 x
     g    打法组：线 line / 火 fire / 势 tempo / 守 guard / 库 deck / 通用 free
     cost 费用：-1 花光所有火，-2 打不出去
     t:1  要指定一个敌人
     词   exh 焚 / eth 虚 / enc 返场 / ret 留手 / inn 开场。用 CM.cardHas(k, 'exh') 查，升级可以加上或去掉
     v/u  数值，升级后用 u 覆盖 v（u.cost 改费用；u.exh = 0 这类改词）
     d(v) 牌面文字，最多三行、每行约 9 个字；fx(c, t, v, k, x) 效果（k 这张牌，x 花掉的火）
     约定：v.d 只放「招式每一下的伤害」，v.b 只放「从牌得到的格挡」，界面会按气势、身段等改写这两个数。
     now  可选，(c, t, v, k) => [基础伤害, 段数, 选项]：伤害会随局面变的牌用它算，liveVals 拿它给出此刻的总伤害。 */
  const C = {};
  const card = (id, o) => { o.id = id; C[id] = o; };
  const on = (t, key) => (t && t.st[key]) || 0;
  /* 照 now 算出来的数打一个敌人 */
  const hitNow = (c, t, v, k) => { const [d, h, o] = C[k.id].now(c, t, v, k); c.hit(t, d, h, o); };

  // ===== 起始：最朴素的三张，等着被换下去 =====
  card('strike', { name: '一刀', g: 'free', type: 'atk', rar: 's', cost: 1, t: 1, v: { d: 6 }, u: { d: 9 },
    d: v => `${v.d} 点伤害。`, fx: (c, t, v) => c.hit(t, v.d) });
  card('guard', { name: '架子', g: 'guard', type: 'skl', rar: 's', cost: 1, v: { b: 5 }, u: { b: 8 },
    d: v => `${v.b} 点格挡。`, fx: (c, t, v) => c.block(v.b) });
  card('lead', { name: '引线', g: 'line', type: 'atk', rar: 's', cost: 1, t: 1, v: { d: 4, n: 2 }, u: { d: 6, n: 3 },
    d: v => `${v.d} 点伤害，${v.n} 层牵丝。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'thread', v.n); } });

  // ===== 线：先把线系满，再决定是一直吊着打，还是收线换大的 =====
  card('shuttle', { name: '飞梭', g: 'line', type: 'atk', rar: 'c', cost: 0, t: 1, v: { d: 3, n: 1 }, u: { enc: 1 },
    d: v => `${v.d} 点伤害，${v.n} 层牵丝。${v.enc ? '返场。' : ''}`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'thread', v.n); } });
  card('bind', { name: '缠丝', g: 'line', type: 'skl', rar: 'c', cost: 1, t: 1, v: { n: 3, w: 1 }, u: { w: 2, n: 4 },
    d: v => `${v.n} 层牵丝，${v.w} 层乏力。`, fx: (c, t, v) => { c.apply(t, 'thread', v.n); c.apply(t, 'weary', v.w); } });
  card('tug', { name: '拽线', g: 'line', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 8, e: 0 }, u: { e: 1 },
    d: v => `${v.d} 点伤害。它身上有牵丝，就抽 1 张${v.e ? `，+${v.e} 火` : ''}。`,
    fx: (c, t, v) => { const th = on(t, 'thread') > 0; c.hit(t, v.d); if (th) { c.draw(1); if (v.e) c.gainEnergy(v.e); } } });
  card('knot', { name: '打结', g: 'line', type: 'skl', rar: 'c', cost: 1, t: 1, v: { b: 6, n: 2 }, u: { b: 8, n: 3 },
    d: v => `${v.b} 点格挡，给它 ${v.n} 层牵丝。`, fx: (c, t, v) => { c.block(v.b); c.apply(t, 'thread', v.n); } });
  card('slack', { name: '放线', g: 'line', type: 'skl', rar: 'c', cost: 0, t: 1, v: { n: 2, e: 0 }, u: { e: 1 },
    d: v => `松开它最多 ${v.n} 层牵丝，每层抽 1 张。${v.e ? `+${v.e} 火。` : ''}`,
    can: (c, t) => !t || on(t, 'thread') > 0, canAny: c => c.alive().some(e => on(e, 'thread') > 0),
    fx: (c, t, v) => { const n = Math.min(v.n, on(t, 'thread')); c.lose(t, 'thread', n); c.draw(n); if (v.e) c.gainEnergy(v.e); } });
  card('reel', { name: '收线', g: 'line', type: 'atk', rar: 'u', cost: 1, t: 1, v: { d: 8, m: 2 }, u: { m: 3 },
    d: v => `${v.d} 点伤害，每层牵丝再加 ${v.m}。然后收走它全部牵丝。`,
    now: (c, t, v) => [v.d + on(t, 'thread') * v.m, 1],
    fx: (c, t, v, k) => { const rev = t.rev; hitNow(c, t, v, k); if (!t.dead && t.rev === rev) c.lose(t, 'thread', on(t, 'thread')); } });
  card('twine', { name: '绕指', g: 'line', type: 'skl', rar: 'u', cost: 1, v: { n: 2, k: 2 }, u: { n: 3, k: 3 },
    d: v => `全体 ${v.n} 层牵丝。抽 ${v.k} 张。`, fx: (c, t, v) => { c.applyAll('thread', v.n); c.draw(v.k); } });
  card('yank', { name: '牵一发', g: 'line', type: 'atk', rar: 'u', cost: 1, t: 1, v: { d: 6, h: 2, k: 4, x: 1 }, u: { x: 2 },
    d: v => `${v.d} 点伤害，打 ${v.h} 次。它有 ${v.k} 层牵丝就多打 ${v.x} 次。`,
    now: (c, t, v) => [v.d, v.h + (on(t, 'thread') >= v.k ? v.x : 0)], fx: hitNow });
  card('cutloose', { name: '借线', g: 'line', type: 'atk', rar: 'u', cost: 1, t: 1, v: { d: 7, m: 1 }, u: { m: 2 },
    d: v => `${v.d} 点伤害。它每有 1 层牵丝，你得 ${v.m} 点格挡。`,
    fx: (c, t, v) => { const n = on(t, 'thread'); c.hit(t, v.d); if (n) c.block(n * v.m, { raw: 1 }); } });
  card('puppet', { name: '操偶', g: 'line', type: 'skl', rar: 'r', cost: 1, t: 1, exh: 1, v: { n: 3 }, u: { cost: 0 },
    d: v => `收走它 ${v.n} 层牵丝，让它眩晕。焚。`,
    can: (c, t, v) => !t || on(t, 'thread') >= v.n, canAny: (c, v) => c.alive().some(e => on(e, 'thread') >= v.n),
    fx: (c, t, v) => { c.lose(t, 'thread', v.n); c.apply(t, 'stun', 1); } });
  card('weaver', { name: '千丝', g: 'line', type: 'pow', rar: 'r', cost: 1, v: { n: 1 }, u: { n: 2 },
    d: v => `以后给牵丝多给 ${v.n} 层，上限 +${v.n * 2}。现在给全体 ${1 + v.n} 层。`, fx: (c, t, v) => { c.self('weaver', v.n); c.applyAll('thread', 1); } });
  card('skynet', { name: '天罗', g: 'line', type: 'skl', rar: 'r', cost: 1, exh: 1, v: { k: 1 }, u: { k: 2 },
    d: v => `全体的牵丝直接系满。${v.k ? `抽 ${v.k} 张。` : ''}焚。`,
    fx: (c, t, v) => { c.alive().forEach(e => c.apply(e, 'thread', c.threadCap())); if (v.k) c.draw(v.k); } });

  // ===== 火：点着、添旺、引爆；烧得慢，所以要会拖 =====
  card('singe', { name: '燎', g: 'fire', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 6, n: 6 }, u: { d: 8, n: 8 },
    d: v => `${v.d} 点伤害，${v.n} 层灼。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'burn', v.n); } });
  card('stir', { name: '拨灯', g: 'fire', type: 'skl', rar: 'c', cost: 1, v: { b: 4, n: 4 }, u: { b: 6, n: 6 },
    d: v => `${v.b} 点格挡。全体 ${v.n} 层灼。`, fx: (c, t, v) => { c.block(v.b); c.applyAll('burn', v.n); } });
  card('blow', { name: '吹火', g: 'fire', type: 'skl', rar: 'c', cost: 0, t: 1, v: { n: 2 }, u: { n: 4 },
    d: v => `${v.n} 层灼。抽 1 张。`, fx: (c, t, v) => { c.apply(t, 'burn', v.n); c.draw(1); } });
  card('brand', { name: '烙', g: 'fire', type: 'atk', rar: 'c', cost: 2, t: 1, v: { d: 14, n: 10, x: 0 }, u: { d: 17, n: 13, x: 1 },
    d: v => `${v.d} 点伤害，${v.n} 层灼${v.x ? `，${v.x} 层破绽` : ''}。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'burn', v.n); if (v.x) c.apply(t, 'expose', v.x); } });
  card('firetree', { name: '火树', g: 'fire', type: 'atk', rar: 'u', cost: 2, v: { d: 10, n: 6 }, u: { d: 13, n: 9 },
    d: v => `全体 ${v.d} 点伤害，${v.n} 层灼。`, fx: (c, t, v) => { c.hitAll(v.d); c.applyAll('burn', v.n); } });
  card('kindle', { name: '引燃', g: 'fire', type: 'skl', rar: 'u', cost: 1, t: 1, v: { n: 5 }, u: { n: 9 },
    d: v => `${v.n} 层灼，然后它身上的灼马上烧一次，层数不减。`, fx: (c, t, v) => { c.apply(t, 'burn', v.n); c.flare(t); } });
  card('snuff', { name: '灯花', g: 'fire', type: 'pow', rar: 'u', cost: 1, v: { n: 4 }, u: { n: 6 },
    d: v => `每回合开始，全体 ${v.n} 层灼。`, fx: (c, t, v) => c.self('snuff', v.n) });
  card('swallow', { name: '吞火', g: 'fire', type: 'skl', rar: 'u', cost: 1, v: { b: 5, m: 15 }, u: { b: 8, m: 20 },
    d: v => `灭掉你身上的灼。${v.b} 点格挡，再加敌人的灼数（最多 ${v.m}）。`,
    fx: (c, t, v) => { c.lose(c.player, 'burn', on(c.player, 'burn')); const n = c.alive().reduce((a, e) => a + on(e, 'burn'), 0); c.block(v.b); c.block(Math.min(v.m, n), { raw: 1 }); } });
  card('selfburn', { name: '引火上身', g: 'fire', type: 'skl', rar: 'u', cost: 0, exh: 1, v: { n: 2, e: 2, k: 1 }, u: { k: 2 },
    d: v => `你得 ${v.n} 层灼。+${v.e} 火，抽 ${v.k} 张。焚。`, fx: (c, t, v) => { c.self('burn', v.n); c.gainEnergy(v.e); c.draw(v.k); } });
  card('wildfire', { name: '燎原', g: 'fire', type: 'pow', rar: 'r', cost: 1, v: { n: 9 }, u: { n: 14 },
    d: v => `敌人的灼每烧一次，多烧 ${v.n} 点。`, fx: (c, t, v) => c.self('wildfire', v.n) });
  card('oilfire', { name: '浇油', g: 'fire', type: 'skl', rar: 'r', cost: 1, t: 1, exh: 1, v: { n: 9, m: 9 }, u: { n: 13, m: 13 },
    d: v => `${v.n} 层灼。它原本就有灼，再加 ${v.m} 层。焚。`, fx: (c, t, v) => c.apply(t, 'burn', v.n + (on(t, 'burn') > 0 ? v.m : 0)) });
  card('starfall', { name: '漫天星', g: 'fire', type: 'atk', rar: 'r', cost: 2, v: { d: 6, n: 1, h: 5 }, u: { n: 2 },
    d: v => `随机敌人 ${v.d} 点伤害、${v.n} 层灼，连着 ${v.h} 次。`,
    fx: (c, t, v) => { for (let i = 0; i < v.h && !c.over; i++) { const e = c.rng.pick(c.alive()); c.hit(e, v.d); c.apply(e, 'burn', v.n); } } });

  // ===== 势：一回合里牌出得越多越凶 =====
  card('chain', { name: '连环', g: 'tempo', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 5, h: 2 }, u: { h: 3 },
    d: v => `${v.d} 点伤害，打 ${v.h} 次。`, fx: (c, t, v) => c.hit(t, v.d, v.h) });
  card('wheel', { name: '回马枪', g: 'tempo', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 6, b: 4 }, u: { d: 8, b: 7 },
    d: v => `${v.b} 点格挡，${v.d} 点伤害。`, fx: (c, t, v) => { c.block(v.b); c.hit(t, v.d); } });
  card('pose', { name: '亮相', g: 'tempo', type: 'skl', rar: 'c', cost: 0, v: { n: 3, k: 0 }, u: { k: 1 },
    d: v => `本回合 +${v.n} 气势。${v.k ? `抽 ${v.k} 张。` : ''}`, fx: (c, t, v) => { c.self('mightTemp', v.n); if (v.k) c.draw(v.k); } });
  card('quick', { name: '快板', g: 'tempo', type: 'atk', rar: 'c', cost: 0, t: 1, v: { d: 4, k: 3 }, u: { d: 5, k: 2 },
    d: v => `${v.d} 点伤害。本回合第 ${v.k} 张起，抽 1 张。`,
    fx: (c, t, v) => { c.hit(t, v.d); if (c.cardsThisTurn + 1 >= v.k) c.draw(1); } });
  card('presto', { name: '紧锣', g: 'tempo', type: 'skl', rar: 'c', cost: 1, v: { k: 2, n: 2 }, u: { cost: 0 },
    d: v => `抽 ${v.k} 张。本回合 +${v.n} 气势。`, fx: (c, t, v) => { c.self('mightTemp', v.n); c.draw(v.k); } });
  card('canter', { name: '趟马', g: 'tempo', type: 'atk', rar: 'u', cost: 1, t: 1, v: { d: 9, x: 2 }, u: { x: 4 },
    d: v => `${v.d} 点伤害，本回合每打过 1 张牌再加 ${v.x}。`, now: (c, t, v) => [v.d + v.x * c.cardsThisTurn, 1], fx: hitNow });
  card('rhythm', { name: '锣鼓经', g: 'tempo', type: 'pow', rar: 'u', cost: 1, v: { n: 4 }, u: { n: 3 },
    d: v => `每回合打出第 ${v.n} 张牌时，+1 火。`, fx: (c, t, v) => { const n = c.player.st.rhythm; if (!n || n > v.n) { c.player.st.rhythm = 0; c.self('rhythm', v.n); } } });
  card('stride', { name: '起霸', g: 'tempo', type: 'pow', rar: 'u', cost: 1, v: { n: 2 }, u: { n: 3 },
    d: v => `+${v.n} 气势。`, fx: (c, t, v) => c.self('might', v.n) });
  card('heft', { name: '千钧', g: 'tempo', type: 'atk', rar: 'u', cost: 2, t: 1, v: { d: 23, m: 3 }, u: { d: 28, m: 5 },
    d: v => `${v.d} 点伤害。气势在这张牌上算 ${v.m} 倍。`, now: (c, t, v) => [v.d, 1, { mightMul: v.m }], fx: hitNow });
  card('double', { name: '影分身', g: 'tempo', type: 'pow', rar: 'r', cost: 1, v: { n: 7 }, u: { n: 11 },
    d: v => `每回合第一张招式打完，影子再补 ${v.n} 点伤害。`, fx: (c, t, v) => c.self('double', v.n) });
  card('thousand', { name: '千手', g: 'tempo', type: 'atk', rar: 'r', cost: -1, t: 1, v: { d: 10, x: 0 }, u: { x: 1 },
    d: v => `花光火，每点火打 ${v.d} 点伤害${v.x ? `，再送 ${v.x} 下` : ''}。最多 6 下。`,
    canAny: (c, v) => c.energy + v.x > 0, now: (c, t, v) => [v.d, Math.min(6, Math.max(0, c.energy) + v.x)], fx: (c, t, v, k, x) => c.hit(t, v.d, Math.min(6, x + v.x)) });
  card('ovation', { name: '满堂彩', g: 'tempo', type: 'atk', rar: 'r', cost: 2, v: { d: 18, x: 2 }, u: { x: 4 },
    d: v => `全体 ${v.d} 点伤害，本回合每打过 1 张牌再加 ${v.x}。`, now: (c, t, v) => [v.d + v.x * c.cardsThisTurn, 1], fx: (c, t, v, k) => c.hitAll(C[k.id].now(c, t, v)[0]) });

  // ===== 守：把格挡攒厚，再拿格挡和倒刺还手 =====
  card('cloud', { name: '云手', g: 'guard', type: 'skl', rar: 'c', cost: 1, v: { b: 6 }, u: { b: 10 },
    d: v => `${v.b} 点格挡。抽 1 张。`, fx: (c, t, v) => { c.block(v.b); c.draw(1); } });
  card('dodge', { name: '闪转', g: 'guard', type: 'skl', rar: 'c', cost: 1, v: { b: 5, x: 4 }, u: { b: 7, x: 6 },
    d: v => `${v.b} 点格挡。本回合打过招式，再加 ${v.x} 点。`, fx: (c, t, v) => { c.block(v.b); if (c.attacksThisTurn > 0) c.block(v.x, { raw: 1 }); } });
  card('borrow', { name: '借势', g: 'guard', type: 'atk', rar: 'c', cost: 1, t: 1, v: { b: 3, m: 12 }, u: { b: 4, m: 17 },
    d: v => `${v.b} 点格挡，再照你的格挡打它一下（最多 ${v.m}）。`,
    fx: (c, t, v) => { c.block(v.b); c.hit(t, Math.min(v.m, c.player.block)); } });
  card('dim', { name: '掩灯', g: 'guard', type: 'skl', rar: 'c', cost: 1, v: { w: 1, b: 4 }, u: { w: 2, b: 4 },
    d: v => `${v.b} 点格挡。全体 ${v.w} 层乏力。`, fx: (c, t, v) => { c.applyAll('weary', v.w); c.block(v.b); } });
  card('parry', { name: '卸力', g: 'guard', type: 'skl', rar: 'c', cost: 0, ret: 1, v: { b: 3 }, u: { b: 5 },
    d: v => `${v.b} 点格挡。留手。`, fx: (c, t, v) => c.block(v.b) });
  card('armor', { name: '硬靠', g: 'guard', type: 'atk', rar: 'u', cost: 2, v: { b: 7, m: 12 }, u: { b: 9, m: 17 },
    d: v => `${v.b} 点格挡，再照你的格挡撞全体（最多 ${v.m}）。`, fx: (c, t, v) => { c.block(v.b); c.hitAll(Math.min(v.m, c.player.block)); } });
  card('anchor', { name: '压台', g: 'guard', type: 'pow', rar: 'u', cost: 1, v: { n: 3 }, u: { inn: 1 },
    d: v => `每回合结束，${v.n} 点格挡。${v.inn ? '开场。' : ''}`, fx: (c, t, v) => c.self('anchor', v.n) });
  card('edge', { name: '走边', g: 'guard', type: 'pow', rar: 'u', cost: 1, v: { n: 2 }, u: { b: 5 },
    d: v => `${v.b ? `${v.b} 点格挡。` : ''}+${v.n} 身段。`, fx: (c, t, v) => { if (v.b) c.block(v.b); c.self('poise', v.n); } });
  card('riposte', { name: '反手', g: 'guard', type: 'skl', rar: 'u', cost: 1, v: { b: 5, n: 3 }, u: { b: 7, n: 5 },
    d: v => `${v.b} 点格挡。到下回合前，${v.n} 层倒刺。`, fx: (c, t, v) => { c.block(v.b); c.tempThorns(v.n); } });
  card('bell', { name: '金钟', g: 'guard', type: 'skl', rar: 'r', cost: 1, exh: 1, v: { b: 8 }, u: { b: 12 },
    d: v => `${v.b} 点格挡。留步。焚。`, fx: (c, t, v) => { c.block(v.b); if (!c.player.st.hold) c.self('hold', 1); } });
  card('fortress', { name: '铜墙', g: 'guard', type: 'pow', rar: 'r', cost: 2, v: {}, u: { cost: 1 },
    d: () => `每回合开始，格挡只清掉一半。`, fx: c => { if (!c.player.st.fortress) c.self('fortress', 1); } });
  card('ironwall', { name: '铁壁', g: 'guard', type: 'skl', rar: 'r', cost: 2, exh: 1, v: { b: 9, n: 3 }, u: { b: 12, n: 4 },
    d: v => `${v.b} 点格挡。这场一直有 ${v.n} 层倒刺。焚。`, fx: (c, t, v) => { c.block(v.b); c.self('thorns', v.n); } });

  // ===== 库：摆弄牌库的先后，烧掉没用的，让好牌早点回来 =====
  card('rummage', { name: '翻箱', g: 'deck', type: 'skl', rar: 'c', cost: 0, v: { n: 1 }, u: { n: 2 },
    d: v => `打乱牌库。抽 ${v.n} 张。`, fx: (c, t, v) => { c.shuffleDeck(); c.draw(v.n); } });
  card('luantan', { name: '乱弹', g: 'deck', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 9, k: 0 }, u: { d: 10, k: 1 },
    d: v => `${v.d} 点伤害。打乱牌库。${v.k ? `抽 ${v.k} 张。` : ''}`, fx: (c, t, v) => { c.hit(t, v.d); c.shuffleDeck(); if (v.k) c.draw(v.k); } });
  card('oil', { name: '添油', g: 'deck', type: 'skl', rar: 'c', cost: 0, exh: 1, v: { n: 2, k: 0 }, u: { k: 1 },
    d: v => `+${v.n} 火。${v.k ? `抽 ${v.k} 张。` : ''}焚。`, fx: (c, t, v) => { c.gainEnergy(v.n); if (v.k) c.draw(v.k); } });
  card('encore', { name: '返场', g: 'deck', type: 'atk', rar: 'c', cost: 1, t: 1, enc: 1, v: { d: 8, x: 3 }, u: { x: 5 },
    d: v => `${v.d} 点伤害。返场。这场每打一次，它再加 ${v.x}。`,
    now: (c, t, v, k) => [v.d + (k.grow || 0), 1], fx: (c, t, v, k) => { hitNow(c, t, v, k); k.grow = (k.grow || 0) + v.x; } });
  card('bottom', { name: '压箱底', g: 'deck', type: 'skl', rar: 'u', cost: 1, exh: 1, v: { b: 8, n: 1 }, u: { n: 2 },
    d: v => `${v.b} 点格挡。拿回牌库最底下 ${v.n} 张。焚。`, fx: (c, t, v) => { c.block(v.b); for (let i = 0; i < v.n; i++) c.drawBottom(); } });
  card('rewind', { name: '倒叙', g: 'deck', type: 'skl', rar: 'u', cost: 1, exh: 1, v: { n: 3, k: 2 }, u: { cost: 0 },
    d: v => `牌库最底下 ${v.n} 张挪到最上面，抽 ${v.k} 张。焚。`, fx: (c, t, v) => { c.lift(v.n); c.draw(v.k); } });
  card('muddle', { name: '浑水', g: 'deck', type: 'pow', rar: 'u', cost: 1, v: { n: 4 }, u: { n: 7 },
    d: v => `每当牌库被打乱，${v.n} 点格挡，抽 1 张。`, fx: (c, t, v) => c.self('muddle', v.n) });
  card('cinder', { name: '余烬', g: 'deck', type: 'pow', rar: 'u', cost: 1, v: { n: 6 }, u: { n: 9 },
    d: v => `每焚 1 张牌，全体受 ${v.n} 点伤害。`, fx: (c, t, v) => c.self('cinder', v.n) });
  card('burnscript', { name: '焚稿', g: 'deck', type: 'skl', rar: 'u', cost: 1, v: { b: 5, k: 0 }, u: { k: 1 },
    d: v => `焚掉手里不是招式的牌，每张 ${v.b} 点格挡${v.k ? '、抽 1 张' : ''}。`,
    fx: (c, t, v) => { const n = c.exhaustFromHand(k => C[k.id].type !== 'atk'); if (n) { c.block(v.b * n); if (v.k) c.draw(n * v.k); } } });
  card('finale', { name: '压轴', g: 'deck', type: 'atk', rar: 'r', cost: 2, t: 1, exh: 1, ret: 1, v: { d: 28 }, u: { d: 38 },
    d: v => `${v.d} 点伤害。留手。焚。`, fx: (c, t, v) => c.hit(t, v.d) });
  card('prompter', { name: '提词', g: 'deck', type: 'pow', rar: 'r', cost: 1, v: { n: 1 }, u: { inn: 1 },
    d: v => `每回合多抽 ${v.n} 张。${v.inn ? '开场。' : ''}`, fx: (c, t, v) => c.self('prompter', v.n) });
  card('serial', { name: '连台', g: 'deck', type: 'skl', rar: 'r', cost: 0, exh: 1, v: { n: 2 }, u: { n: 3 },
    d: v => `从焚掉的牌里随机拿回 ${v.n} 张。焚。`,
    fx: (c, t, v) => { for (let i = 0; i < v.n; i++) c.recall(k => k.id !== 'serial'); } });

  // ===== 通用 =====
  card('sweep', { name: '横扫', g: 'free', type: 'atk', rar: 'c', cost: 1, v: { d: 8 }, u: { d: 11 },
    d: v => `全体 ${v.d} 点伤害。`, fx: (c, t, v) => c.hitAll(v.d) });
  card('breach', { name: '破门', g: 'free', type: 'atk', rar: 'c', cost: 2, t: 1, v: { d: 13, n: 2 }, u: { d: 17, n: 3 },
    d: v => `${v.d} 点伤害，${v.n} 层破绽。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'expose', v.n); } });
  card('exploit', { name: '乘虚', g: 'free', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 9 }, u: { d: 13 },
    d: v => `${v.d} 点伤害。它有破绽，就抽 1 张，+1 火。`,
    fx: (c, t, v) => { const ex = on(t, 'expose') > 0; c.hit(t, v.d); if (ex) { c.draw(1); c.gainEnergy(1); } } });
  card('overture', { name: '先声', g: 'free', type: 'atk', rar: 'c', cost: 0, t: 1, exh: 1, inn: 1, v: { d: 9, n: 0 }, u: { d: 10, n: 1 },
    d: v => `开场。${v.d} 点伤害${v.n ? `，${v.n} 层破绽` : ''}。焚。`, fx: (c, t, v) => { c.hit(t, v.d); if (v.n) c.apply(t, 'expose', v.n); } });
  card('flip', { name: '翻身', g: 'free', type: 'skl', rar: 'u', cost: 1, v: { n: 4, e: 0 }, u: { e: 1 },
    d: v => `抽 ${v.n} 张。${v.e ? `+${v.e} 火。` : ''}`, fx: (c, t, v) => { c.draw(v.n); if (v.e) c.gainEnergy(v.e); } });
  card('aside', { name: '背躬', g: 'free', type: 'skl', rar: 'u', cost: 1, v: { b: 6, n: 1 }, u: { n: 2 },
    d: v => `${v.b} 点格挡。下回合 +${v.n} 火。`, fx: (c, t, v) => { c.block(v.b); c.self('nextEnergy', v.n); } });
  card('glow', { name: '回光', g: 'free', type: 'skl', rar: 'r', cost: 1, exh: 1, ret: 1, v: { n: 5 }, u: { n: 7 },
    d: v => `生命不过半才能打：回 ${v.n} 点生命。留手。焚。`, canAny: c => c.player.hp <= c.player.maxHp / 2,
    fx: (c, t, v) => c.heal(v.n) });
  card('everlamp', { name: '长明', g: 'free', type: 'pow', rar: 'r', cost: 2, v: {}, u: { cost: 1 },
    d: () => `每回合 +1 火。`, fx: c => c.self('everlamp', 1) });

  // ===== 咒与杂：都是来占手的 =====
  card('tangle', { name: '线头', g: 'free', type: 'cur', rar: 'x', cost: -2, v: {}, d: () => `打不出去。` });
  card('boo', { name: '倒彩', g: 'free', type: 'cur', rar: 'x', cost: -2, v: {}, d: () => `打不出去。回合结束还在手里，掉 2 点生命。` });
  card('ash', { name: '灯灰', g: 'free', type: 'sta', rar: 'x', cost: -2, eth: 1, v: {}, d: () => `打不出去。虚。` });
  card('husk', { name: '瓜子壳', g: 'free', type: 'sta', rar: 'x', cost: 1, exh: 1, v: {}, d: () => `只能花火扫掉。焚。`, fx: () => {} });

  CM.CARDS = C;
  CM.cardVals = k => { const d = C[k.id]; return k.up && d.u ? Object.assign({}, d.v, d.u) : d.v; };
  CM.cardCost = k => { const d = C[k.id]; return k.up && d.u && d.u.cost !== undefined ? d.u.cost : d.cost; };
  /* 这张牌（算上升级）带不带某个词：exh 焚 / eth 虚 / enc 返场 / ret 留手 / inn 开场 */
  CM.cardHas = (k, word) => { const d = C[k.id]; return !!(k.up && d.u && d.u[word] !== undefined ? d.u[word] : d[word]); };
  CM.cardName = k => C[k.id].name + (k.up ? '＋' : '');
  CM.cardDesc = k => C[k.id].d(CM.cardVals(k));
  CM.canUpgrade = k => !k.up && !!C[k.id].u;
  CM.TYPE_NAME = { atk: '招', skl: '技', pow: '功', cur: '咒', sta: '杂' };
  /* 打法组：name 小印上的字，full 全称，color 颜色变量名 */
  CM.GROUPS = {
    line:  { name: '线', full: '牵丝', color: 'qing' },
    fire:  { name: '火', full: '灼',   color: 'cin' },
    tempo: { name: '势', full: '连打', color: 'huang' },
    guard: { name: '守', full: '格挡', color: 'lv' },
    deck:  { name: '库', full: '牌库', color: 'zi' },
    free:  { name: '通', full: '通用', color: 'ink' },
  };
  /* 开局就是 30 张：二十张基本功（一刀、架子各九，引线两张），十张寻常牌，每种打法都沾一点。 */
  const times = (id, n) => new Array(n).fill(id);
  CM.START_DECK = [].concat(times('strike', 9), times('guard', 9), times('lead', 2), times('singe', 2), times('chain', 2),
    times('cloud', 2), times('rummage', 2), ['sweep', 'wheel']);

  /* ---------- 台上的状态：名字、好坏、此刻意味着什么 ---------- */
  CM.STATUS = {
    thread:     { name: '牵丝', bad: 1, d: n => `你每打出一张招式，对它多打 ${n} 点。` },
    burn:       { name: '灼', bad: 1, d: n => `对手的回合演完后掉 ${n} 点生命，然后剩 ${Math.floor(n / 2)} 层。` },
    expose:     { name: '破绽', bad: 1, d: n => `挨招式时多受一半伤害。还有 ${n} 回合。` },
    weary:      { name: '乏力', bad: 1, d: n => `招式伤害少四分之一。还有 ${n} 回合。` },
    fright:     { name: '怯场', bad: 1, d: n => `从牌得到的格挡少四分之一。还有 ${n} 回合。` },
    stun:       { name: '眩晕', bad: 1, d: () => `跳过下一次行动。` },
    drain:      { name: '灯暗', bad: 1, d: n => `下回合少 ${n} 点火。` },
    might:      { name: '气势', d: n => `招式每打中一下，多打 ${n} 点。` },
    mightTemp:  { name: '一时之勇', d: n => `只在这个回合：招式每打中一下，多打 ${n} 点。` },
    poise:      { name: '身段', d: n => `每张牌给的格挡多 ${n} 点。` },
    thorns:     { name: '倒刺', d: n => `被招式打中一下，就让对方掉 ${n} 点生命。` },
    hold:       { name: '留步', d: () => `下个回合开始时，格挡不清零。` },
    nextEnergy: { name: '添油', d: n => `下回合多 ${n} 点火。` },
    anchor:     { name: '压台', d: n => `每回合结束，得 ${n} 点格挡。` },
    rhythm:     { name: '锣鼓经', d: n => `每回合打出第 ${n} 张牌时，多 1 点火。` },
    snuff:      { name: '灯花', d: n => `每回合开始，所有敌人得 ${n} 层灼。` },
    cinder:     { name: '余烬', d: n => `每焚 1 张牌，所有敌人受 ${n} 点伤害。` },
    everlamp:   { name: '长明', d: n => `每回合多 ${n} 点火。` },
    double:     { name: '影分身', d: n => `每回合第一张招式打完，影子再补 ${n} 点伤害。` },
    muddle:     { name: '浑水', d: n => `每当牌库被打乱，得 ${n} 点格挡，抽 1 张。` },
    wildfire:   { name: '燎原', d: n => `敌人的灼每烧一次，多烧 ${n} 点。` },
    weaver:     { name: '千丝', d: n => `你给牵丝时多给 ${n} 层，牵丝上限 +${n * 2}。` },
    fortress:   { name: '铜墙', d: () => `每回合开始，格挡只清掉一半。` },
    prompter:   { name: '提词', d: n => `每回合多抽 ${n} 张。` },
  };

  /* ---------- 行头（遗物） ----------  rar: s 开局 / c 寻常 / b 头目行头 */
  CM.RELICS = {
    wick: { name: '半截灯芯', glyph: '芯', rar: 's', d: '每场战斗结束后回复 4 点生命。' },
    gong: { name: '铜锣', glyph: '锣', rar: 'c', d: '战斗开始时多抽 2 张牌。' },
    mirror: { name: '护心镜', glyph: '镜', rar: 'c', d: '战斗开始时获得 8 点格挡。' },
    knife: { name: '牛皮刻刀', glyph: '刻', rar: 'c', d: '战斗开始时，所有敌人获得 2 层牵丝。' },
    oilpot: { name: '灯油壶', glyph: '壶', rar: 'c', d: '每场战斗的第一回合多 1 点火。' },
    tassel: { name: '红缨', glyph: '缨', rar: 'c', d: '战斗开始时获得 1 层气势。' },
    cape: { name: '云肩', glyph: '肩', rar: 'c', d: '战斗开始时获得 1 层身段。' },
    clapper: { name: '响板', glyph: '板', rar: 'c', d: '每打出 3 张招式，获得 4 点格挡。' },
    coins: { name: '铜钱串', glyph: '串', rar: 'c', d: '战斗后得到的铜钱多三成。' },
    ginseng: { name: '老参', glyph: '参', rar: 'c', d: '最大生命 +8。' },
    flint: { name: '火镰', glyph: '镰', rar: 'c', d: '战斗开始时，所有敌人获得 4 层灼。' },
    ledger: { name: '班主的账本', glyph: '账', rar: 'c', d: '铺子里的价钱便宜两成。' },
    teapot: { name: '大茶壶', glyph: '茶', rar: 'c', d: '歇脚回血时多回复 10 点生命。' },
    sleeve: { name: '水袖', glyph: '袖', rar: 'c', d: '回合结束时若没有格挡，获得 7 点格挡。' },
    whitemask: { name: '白脸谱', glyph: '白', rar: 'c', d: '每场战斗第一次要失去生命时，只失去 1 点。' },
    redmask: { name: '红脸谱', glyph: '红', rar: 'c', d: '生命不超过一半时，招式每次命中 +2 伤害。' },
    whistle: { name: '竹哨', glyph: '哨', rar: 'c', d: '每回合打出的第一张 0 费牌，抽 1 张牌。' },
    spool: { name: '线轴', glyph: '轴', rar: 'c', d: '每当敌人倒下，抽 1 张牌并获得 1 点火。' },
    needle: { name: '缝衣针', glyph: '针', rar: 'c', d: '战斗开始时，所有敌人获得 2 层破绽。' },
    gavel: { name: '醒木', glyph: '醒', rar: 'c', d: '每场战斗第 3 回合开始时，打乱牌库，并多抽 2 张牌。' },
    lots: { name: '签筒', glyph: '签', rar: 'c', d: '每当牌库被打乱，抽 1 张牌。' },
    censer: { name: '香炉', glyph: '炉', rar: 'c', d: '每回合你第一次给灼时，多给 3 层。' },
    thimble: { name: '顶针', glyph: '顶', rar: 'c', d: '牵丝的上限 +2。战斗开始时，所有敌人获得 1 层牵丝。' },
    playbill: { name: '戏单', glyph: '单', rar: 'c', d: '每场战斗开始时，牌库里随机 2 张牌在本场升级。' },
    drumstick: { name: '鼓槌', glyph: '槌', rar: 'c', d: '每回合你打出第 5 张牌时，获得 6 点格挡。' },
    fan: { name: '蒲扇', glyph: '扇', rar: 'c', d: '战斗开始时，所有敌人获得 1 层乏力。' },
    stilts: { name: '跷', glyph: '跷', rar: 'c', d: '回合开始格挡清零时，留下 3 点。' },
    huqin: { name: '胡琴', glyph: '琴', rar: 'c', d: '每场战斗的第 2 回合多 1 点火。' },
    candied: { name: '糖葫芦', glyph: '糖', rar: 'c', d: '每进一折，最大生命 +4。' },
    shade: { name: '灯罩', glyph: '罩', rar: 'c', d: '你身上的灼每次少烧 2 点。' },
    papercut: { name: '剪纸', glyph: '剪', rar: 'c', d: '每当有牌被焚去，获得 2 点格挡。' },
    lampstand: { name: '灯台', glyph: '台', rar: 'b', fire: 1, d: '每回合多 1 点火。每场战斗开始时牌库里混入 2 张灯灰。' },
    mask: { name: '无常面具', glyph: '面', rar: 'b', fire: 1, d: '每回合多 1 点火。歇脚时不能再回血。' },
    patched: { name: '百衲衣', glyph: '衲', rar: 'b', d: '每回合多抽 1 张牌。最大生命 +8。' },
    goldthread: { name: '金线', glyph: '金', rar: 'b', d: '牵丝的上限 +1。战斗开始时，所有敌人获得 3 层牵丝。' },
    seal: { name: '班主印', glyph: '印', rar: 'b', d: '战斗后的牌多 1 张可挑。' },
    crown: { name: '凤冠', glyph: '冠', rar: 'b', d: '战斗开始时获得 1 层气势和 1 层身段，每回合多抽 1 张牌。回合结束时手里还有牌，就失去 1 点生命。' },
    soul: { name: '戏魂', glyph: '魂', rar: 'b', d: '每局一次：要倒下的时候留一口气，回到 20 点生命。' },
  };

  /* ---------- 敌人 ----------
     name 名字；hp [少, 多]；art 画（界面只看 id）；trait 一句话说清它的门道（悬停提示用）
     moves: { key: { name, it 意图, d 每下伤害, h 几下, dx(c,e) 随局面多打的伤害, mix 会打乱牌库, fn(c,e) } }
     意图 it：atk / def / buff / debuff / atkdebuff / atkdef / summon / charge
     ai(e,c) 返回下一招的 key；init(e,c) 上场时做一次
     词条（引擎处理）：keep 格挡不会自己消失 / burnPlus 每次被灼烧到多掉几点 / onDie(c,e) 倒下时 / phase2 第二段（见引擎 standUp） */
  /* 写招的小工具，stages.js 也用。攻击：伤害只写一遍，牌子上的数和真打出来的数永远一致 */
  const MV = (CM.MV = {
    atk: (name, d, h, more, o) => { const m = Object.assign({ name, it: more ? 'atkdebuff' : 'atk', d, h: h || 1 }, o);
      m.fn = (c, e) => { c.eAttack(e, d + (m.dx ? m.dx(c, e) : 0), m.h); if (more) more(c, e); }; return m; },
    act: (name, it, fn, o) => Object.assign({ name, it, fn }, o),
    /* 照顺序轮着出招；小怪各自错开起点（e.off） */
    cyc: list => e => list[(e.turn + (e.off || 0)) % list.length],
    others: (c, e) => c.alive().filter(x => x !== e),
  });
  const { atk, act, cyc, others } = MV;
  const E = (CM.ENEMIES = {});

  /* ===== 第一折 · 后台：每个敌人只教一件事 ===== */
  E.moth = { name: '灯蛾', hp: [11, 15], art: { k: 'moth', id: 'moth' }, trait: '成群来。鳞粉让你出手发软。',
    moves: { flutter: atk('扑火', 4), dust: atk('鳞粉', 3, 1, c => c.self('weary', 1)) },
    ai: cyc(['flutter', 'dust', 'flutter']) };
  E.rat = { name: '偷油鼠', hp: [21, 26], art: { k: 'beast', id: 'rat' }, trait: '偷你的火；打死它，油就吐出来，还你 1 点火。',
    moves: { bite: atk('啃咬', 5), steal: atk('偷油', 3, 1, c => c.self('drain', 1)) },
    onDie: c => { c.note('吐出一口油'); c.fireBack(1); },
    ai: cyc(['bite', 'steal', 'bite']) };
  E.broken = { name: '断臂偶', hp: [31, 36], art: { k: 'human', id: 'broken' }, trait: '上完弦，下一手必是重砸。',
    moves: { flail: atk('乱打', 3, 3), slam: atk('重砸', 9),
      windup: act('上弦', 'charge', (c, e) => { c.eBlock(e, 6); c.eBuff(e, 'might', 2); }) },
    ai: cyc(['flail', 'windup', 'slam']) };
  E.tangle = { name: '线团', hp: [26, 29], art: { k: 'beast', id: 'tangle' }, trait: '往你的牌库底下塞线头，打不出去，只占手。',
    moves: { lash: atk('抽打', 7), snare: atk('缠绕', 3, 1, c => c.addCard('tangle', 'bottom')) },
    ai: cyc(['lash', 'snare', 'lash']) };
  E.paper = { name: '纸人', hp: [18, 22], burnPlus: 3, art: { k: 'human', id: 'paper' }, trait: '怕火：每次被灼烧到，多掉 3 点。撒纸钱会打乱你的牌库。',
    moves: { cut: atk('纸刃', 6), scatter: act('撒纸钱', 'def', c => { c.eBlockAll(5); c.shuffleDeck(); }, { mix: 1 }) },
    ai: cyc(['cut', 'scatter']) };
  E.keeper = { name: '守箱人', elite: 1, hp: [70, 77], art: { k: 'human', id: 'keeper' }, trait: '上锁时，把你牌库最上面 5 张锁进最底下。',
    moves: { smash: atk('砸箱', 13), twice: atk('连砸', 6, 2),
      lock: act('上锁', 'debuff', (c, e) => { c.eBlock(e, 10); c.eBuff(e, 'might', 2); c.bury(5); c.note('最上面 5 张被锁到了底下'); }) },
    ai: cyc(['smash', 'twice', 'lock']) };
  E.botch = { name: '失败品', elite: 1, hp: [62, 68], init: e => { e.st.thorns = 2; }, art: { k: 'human', id: 'botch' }, trait: '浑身倒刺：别用碎刀子，要打就打重的。',
    moves: { jab: atk('戳刺', 9), grind: atk('碾磨', 3, 3),
      wail: act('哀鸣', 'debuff', c => { c.self('fright', 2); c.self('weary', 1); }) },
    ai: cyc(['jab', 'wail', 'grind']) };
  E.master = { name: '旧班主的影子', boss: 1, hp: [100, 100], art: { k: 'human', id: 'master' }, trait: '点名就把灯蛾叫上台；台上人齐了，他自己发狠。',
    moves: { rollcall: act('点名', 'summon', (c, e) => { let n = 0; while (c.alive().length < 3 && n < 2) { c.summon('moth'); n++; } if (!n) c.eBuff(e, 'might', 2); }),
      whip: atk('鞭', 10), flurry: atk('连鞭', 4, 3),
      lecture: act('训话', 'debuff', (c, e) => { c.self('fright', 2); c.self('weary', 1); c.eBlock(e, 8); }) },
    ai: cyc(['rollcall', 'whip', 'lecture', 'flurry', 'whip']) };

  /* ===== 第二折 · 台口：会配合，先打谁要想一想 ===== */
  E.extra = { name: '龙套', hp: [37, 44], art: { k: 'human', id: 'extra' }, trait: '人多势众：台上每多一个同伴，齐攻多打 2 点。',
    moves: { stab: atk('齐攻', 5, 1, null, { dx: (c, e) => 2 * others(c, e).length }),
      cheer: act('助威', 'buff', c => c.alive().forEach(x => { c.eBuff(x, 'might', 1); c.eBlock(x, 4); })) },
    ai: cyc(['stab', 'stab', 'cheer']) };
  E.general = { name: '花脸', hp: [75, 82], art: { k: 'human', id: 'general' }, trait: '哇呀呀一吼，你就露破绽；紧跟着是双劈。',
    moves: { chop: atk('劈', 12), cleave: atk('双劈', 7, 2),
      roar: act('哇呀呀', 'debuff', (c, e) => { c.self('expose', 2); c.eBlock(e, 8); }) },
    ai: cyc(['chop', 'roar', 'cleave']) };
  E.dancer = { name: '水袖伶', hp: [54, 62], art: { k: 'human', id: 'dancer' }, trait: '缠袖让你乏力，还打乱你的牌库；掩面时先别硬打。',
    moves: { wrap: atk('缠袖', 6, 1, c => { c.self('weary', 2); c.shuffleDeck(); }, { mix: 1 }), whirl: atk('甩袖', 5, 2),
      veil: act('掩面', 'def', (c, e) => { c.eBlock(e, 12); c.eBuff(e, 'might', 1); }) },
    ai: cyc(['whirl', 'wrap', 'veil']) };
  E.drummer = { name: '鼓师', hp: [48, 54], art: { k: 'human', id: 'drummer' }, trait: '擂一通鼓，全台的气势都涨。先放倒他。',
    moves: { drum: act('擂鼓', 'buff', c => c.alive().forEach(x => c.eBuff(x, 'might', 2))), stick: atk('鼓槌', 7) },
    ai: cyc(['drum', 'stick', 'stick']) };
  E.blade = { name: '刀马旦', hp: [61, 69], art: { k: 'human', id: 'blade' }, trait: '每转一次身，倒刺就多一层。拖不得。',
    moves: { dance: atk('刀花', 4, 3), spin: act('旋身', 'def', (c, e) => { c.eBlock(e, 9); c.eBuff(e, 'thorns', 1); }) },
    ai: cyc(['dance', 'dance', 'spin']) };
  E.twinspear = { name: '双枪将', elite: 1, hp: [134, 146], art: { k: 'human', id: 'twinspear' }, trait: '每轮整一次军，气势 +3。越拖越疼。',
    moves: { twin: atk('双枪', 9, 2), pierce: atk('穿心', 13, 1, c => c.self('expose', 2)),
      rally: act('整军', 'buff', (c, e) => { c.eBuff(e, 'might', 3); c.eBlock(e, 10); }) },
    ai: cyc(['twin', 'pierce', 'rally']) };
  /* 牵丝师：线头越多，拽得越狠 */
  const knots = c => c.hand.concat(c.drawPile).filter(k => k.id === 'tangle').length;
  E.puppeteer = { name: '牵丝师', elite: 1, hp: [121, 131], art: { k: 'human', id: 'puppeteer' }, trait: '往你牌库里系线头；你身上每有 1 张线头，猛拽多打 2 点。',
    moves: { tie: atk('系线', 7, 1, c => { c.addCard('tangle', 'draw'); c.addCard('tangle', 'draw'); }), pull: atk('猛拽', 13, 1, null, { dx: c => 2 * knots(c) }),
      cocoon: act('结茧', 'debuff', (c, e) => { c.eBlock(e, 14); c.self('fright', 2); }) },
    ai: cyc(['tie', 'pull', 'cocoon']) };
  E.faceless = { name: '无面大将', boss: 1, hp: [220, 220], art: { k: 'human', id: 'faceless' }, trait: '三张脸轮着换：红面连攻，白面压人，黑面攒足了劲乱斩。',
    moves: { red1: atk('红面·连斩', 8, 2), red2: atk('红面·断', 20),
      white1: act('白面·威压', 'debuff', (c, e) => { c.eBlock(e, 18); c.self('weary', 2); c.self('expose', 2); }),
      white2: atk('白面·冷刃', 11, 1, (c, e) => c.eBlock(e, 10), { it: 'atkdef' }),
      black1: act('黑面·怒', 'charge', (c, e) => c.eBuff(e, 'might', 3)), black2: atk('黑面·乱斩', 6, 3) },
    ai: cyc(['red1', 'red2', 'white1', 'white2', 'black1', 'black2']) };

  /* ===== 第四折 · 灯阁：烫手，灼和灯灰都冲你来 ===== */
  E.wax = { name: '烛泪', hp: [103, 116], keep: 1, art: { k: 'beast', id: 'wax' }, trait: '蜡壳不会自己化：它攒下的格挡一直留着。',
    moves: { drip: atk('滴蜡', 12, 1, c => c.self('burn', 3)), harden: act('凝固', 'def', (c, e) => c.eBlock(e, 12)) },
    ai: cyc(['drip', 'drip', 'harden']) };
  E.ember = { name: '飞烬', hp: [53, 60], art: { k: 'moth', id: 'ember' }, trait: '倒下时炸开，溅你 3 层灼。别一口气全打灭。',
    moves: { dart: atk('扑面', 12), flare: atk('爆燃', 6, 1, c => c.self('burn', 2)) },
    onDie: c => c.self('burn', 3),
    ai: cyc(['dart', 'flare']) };
  E.thrall = { name: '守灯奴', hp: [152, 167], art: { k: 'human', id: 'thrall' }, trait: '力气大，添完柴力气更大。没有花招，比的是谁先倒。',
    moves: { heavy: atk('重锤', 22), pair: atk('双锤', 12, 2),
      stoke: act('添柴', 'buff', (c, e) => { c.eBuff(e, 'might', 2); c.eBlock(e, 8); }) },
    ai: cyc(['heavy', 'stoke', 'pair']) };
  const ashes = c => c.hand.concat(c.drawPile).filter(k => k.id === 'ash').length;
  E.wick = { name: '灯花妖', hp: [122, 135], art: { k: 'beast', id: 'wick' }, trait: '往你牌库里落灯灰；灯灰越多，爆灯花越响。',
    moves: { shed: atk('落灰', 8, 1, c => { c.addCard('ash', 'draw'); c.addCard('ash', 'draw'); }), bloom: atk('爆灯花', 16, 1, null, { dx: c => 2 * ashes(c) }) },
    ai: cyc(['shed', 'bloom', 'bloom']) };
  E.smoke = { name: '黑烟', hp: [113, 124], art: { k: 'beast', id: 'smoke' }, trait: '呛得你又乏又怯，牌库也被搅乱；还替同伴遮挡。',
    moves: { choke: act('呛', 'debuff', c => { c.self('fright', 2); c.self('weary', 2); c.shuffleDeck(); }, { mix: 1 }),
      billow: atk('翻涌', 17), thicken: act('弥漫', 'def', c => c.eBlockAll(10)) },
    ai: cyc(['billow', 'choke', 'billow', 'thicken']) };
  E.trimmer = { name: '剪灯人', elite: 1, hp: [288, 306], art: { k: 'human', id: 'trimmer' }, trait: '修剪：剪掉你 2 层气势、1 层身段。',
    moves: { snip: atk('一剪', 35), snips: atk('乱剪', 13, 3),
      trim: atk('修剪', 15, 1, c => { c.lose(c.player, 'might', 2); c.lose(c.player, 'poise', 1); c.note('你的气势与身段被剪去'); }) },
    ai: cyc(['snips', 'trim', 'snip']) };
  E.dreg = { name: '油尽', elite: 1, hp: [269, 281], art: { k: 'beast', id: 'dreg' }, trait: '往你身上渗油，再连灼一起吸回去：每吸走 1 层，它多回 3 点生命。',
    moves: { seep: atk('渗油', 12, 1, c => c.self('burn', 6)), flare: atk('回光返照', 26),
      absorb: act('吸油', 'buff', (c, e) => { const n = c.player.st.burn || 0; c.lose(c.player, 'burn', n); c.eHeal(e, 8 + n * 3); c.eBuff(e, 'might', 2); }) },
    ai: cyc(['flare', 'seep', 'absorb']) };
  E.lampkeeper = { name: '掌灯人', boss: 1, hp: [520, 520], art: { k: 'human', id: 'lampkeeper' }, trait: '熄灯时你少 1 点火；他一蓄光，下一手就是大明。',
    moves: { flame: atk('双焰', 18, 2), blaze: atk('大明', 49),
      dimlamp: act('熄灯', 'debuff', (c, e) => { c.self('drain', 1); c.eBlock(e, 15); c.shuffleDeck(); }, { mix: 1 }),
      scorch: act('焚幕', 'debuff', c => { c.self('burn', 5); c.addCard('ash', 'draw'); c.addCard('ash', 'draw'); }),
      charge: act('蓄光', 'charge', (c, e) => { c.eBuff(e, 'might', 2); c.eBlock(e, 10); }) },
    ai: cyc(['flame', 'dimlamp', 'scorch', 'charge', 'blaze']) };

  /* 五折的场次表在 stages.js 里填 */
  CM.ACTS = [];

  /* ---------- 奇遇 ----------
     ops: ['heal',n] ['hp',-n] ['maxhp',n] ['gold',n] ['relic'] ['card',id] ['upRandom',n]
          ['remove'] ['remove','cur']（只能拿咒牌） ['upgrade'] ['rare']（三选一绝活） ['gamble',{p,win:[ops],lose:[ops]}] */
  CM.EVENTS = [
    { id: 'leak', name: '漏油的灯', glyph: '漏',
      text: '梁上挂着一盏小灯，油从裂缝里一滴一滴往下落，在地板上积成亮亮的一小洼。',
      opts: [{ t: '喝一口', d: '回复 20 点生命', ops: [['heal', 20]] },
        { t: '抹在刀上', d: '随机升级 1 张牌', ops: [['upRandom', 1]] },
        { t: '接满一壶', d: '最大生命 +5', ops: [['maxhp', 5]] }] },
    { id: 'masks', name: '卖脸谱的老人', glyph: '谱',
      text: '角落里坐着一个影子，面前摆着一排脸谱。他不抬头：“挑一张吧，戴上就摘不下来了。”',
      opts: [{ t: '买一张', d: '花 60 铜钱，得 1 件行头', need: r => r.gold >= 60, ops: [['gold', -60], ['relic']] },
        { t: '抢了就跑', d: '失去 8 点生命，得 1 件行头，牌组里缠进 1 张线头', ops: [['hp', -8], ['relic'], ['card', 'tangle']] },
        { t: '摇摇头', d: '离开', ops: [] }] },
    { id: 'trunk', name: '空戏箱', glyph: '箱',
      text: '一只没上锁的戏箱。里面黑得看不见底，伸手进去，不知道会摸到什么。',
      opts: [{ t: '伸手去摸', d: '一半机会得 80 铜钱，一半机会被夹住，失去 10 点生命', ops: [['gamble', { p: 0.5, win: [['gold', 80]], lose: [['hp', -10]] }]] },
        { t: '盖上箱盖', d: '离开', ops: [] }] },
    { id: 'other', name: '另一个离杆人', glyph: '逢',
      text: '楼梯拐角坐着一个和你一样没有杆子的偶。它的边缘已经磨薄了，透得过光。“我上不去了。”它说。',
      opts: [{ t: '请它教一招', d: '三张绝活里选 1 张，最大生命 -6', ops: [['maxhp', -6], ['rare']] },
        { t: '把线头留给它', d: '拿掉牌组里的 1 张咒牌', need: r => r.deck.some(CM.isCurse), ops: [['remove', 'cur']] },
        { t: '收下它的盘缠', d: '得 40 铜钱', ops: [['gold', 40]] }] },
    { id: 'curtain', name: '褪色的幕', glyph: '褪',
      text: '这一段幕布褪得发白，上面的影子淡得快要看不见。你的边缘也开始发虚。',
      opts: [{ t: '剪下自己的一角', d: '最大生命 -4，选 1 张牌升级', ops: [['maxhp', -4], ['upgrade']] },
        { t: '用血补上颜色', d: '失去 7 点生命，随机升级 2 张牌', ops: [['hp', -7], ['upRandom', 2]] }] },
    { id: 'crowd', name: '看客', glyph: '客',
      text: '幕的另一边忽然有了动静，像是很多人屏着气。有个声音说：“来一段。”',
      opts: [{ t: '拼命演一段', d: '失去 10 点生命，得 1 件行头', ops: [['hp', -10], ['relic']] },
        { t: '讨个赏钱', d: '得 45 铜钱', ops: [['gold', 45]] },
        { t: '细细磨一出', d: '选 1 张牌升级', ops: [['upgrade']] }] },
    { id: 'tea', name: '茶摊', glyph: '摊',
      text: '后台居然支着一个茶摊，壶嘴冒着热气，没有人看摊，只有一只收钱的碗。',
      opts: [{ t: '喝碗粗茶', d: '花 15 铜钱，回复 18 点生命', need: r => r.gold >= 15, ops: [['gold', -15], ['heal', 18]] },
        { t: '喝碗参茶', d: '花 45 铜钱，最大生命 +8', need: r => r.gold >= 45, ops: [['gold', -45], ['maxhp', 8]] },
        { t: '闻一闻就走', d: '离开', ops: [] }] },
    { id: 'thread', name: '垂下来的线', glyph: '垂',
      text: '头顶垂下一根线，线头正好停在你肩膀上方。系上去，就又有人替你做主了。',
      opts: [{ t: '一把扯断', d: '得 1 张收线', ops: [['card', 'reel']] },
        { t: '系上试试', d: '回满生命，牌组里缠进 1 张线头', ops: [['heal', 999], ['card', 'tangle']] },
        { t: '绕开它', d: '离开', ops: [] }] },
  ];

  /* ---------- 进阶 ----------
     一级叠一级，前面的规矩都还在。icon 是界面小图标的 id。具体怎么改在 engine.js 里（搜 rule(）。 */
  CM.ASC = [null,
    { n: 1, name: '硬茬扎手', icon: 'n_elite', d: '硬茬的生命多一成，上台就带 1 层气势。' },
    { n: 2, name: '锣鼓催人', icon: 'u_music', d: '催场来得更早：从第 12 回合就开始。' },
    { n: 3, name: '茶凉了', icon: 'n_rest', d: '歇脚只回两成生命，原来是三成。' },
    { n: 4, name: '缠着线头', icon: 's_thread', d: '开局的牌组里就有 1 张线头。' },
    { n: 5, name: '满地瓜子壳', icon: 't_cur', d: '每场开打，牌库里都混进 1 张瓜子壳。' },
    { n: 6, name: '由不得挑', icon: 'u_swap', d: '小战打赢，只有 2 张牌可挑。' },
    { n: 7, name: '小戏不小', icon: 'i_atk', d: '小战里的敌人，招式伤害多一成。' },
    { n: 8, name: '头目耐打', icon: 'n_boss', d: '所有头目的生命多半成。' },
    { n: 9, name: '起手生疏', icon: 'u_deck', d: '每场第一回合少抽 1 张牌。' },
    { n: 10, name: '灯不肯灭', icon: 's_everlamp', d: '最后的头目倒下后，会带着一成多的生命再站起来一次。' },
  ];
  CM.ascRules = n => CM.ASC.slice(1, Math.max(0, Math.min(10, n | 0)) + 1);
  /* 催场：第 at 回合起（进阶二以上是 asc），每回合所有敌人得 n 层气势。免得一场戏没完没了 */
  CM.RUSH = { at: 15, asc: 12, n: 2 };
})(typeof window !== 'undefined' ? window : globalThis);
