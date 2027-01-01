/* 自治 NPC（小悠）自动化测试：
   1. 纯规则层：确定性种地、浇水、收获、钓鱼、采集做饭、赚铜板、公平挂单、装备/家具/衣柜升级、经济上限；
   2. 同步层：两名玩家通过模拟的共享 cz_npc_* Supabase RPC 观察到同一位小悠（状态、版本、位置、留言、帮浇水、原子购买）；
   3. 账号隔离与无回归：小悠不进入 auth.users / cz_players / 赛季榜，且默认未传 opts.npc 时保持旧测试完全兼容。 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.argv[2] ? path.resolve(process.argv[2], 'zhapiville') : path.resolve('games/zhapiville');
const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);

const npcRules = await imp('src/rules/npc.js');
const { createLocal } = await imp('src/net/local.js');
const { ITEMS, MOVE, SHOES } = await imp('src/data/content.js');
const { BIKE } = await imp('src/data/bike.js');

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

/** 模拟共享后端的 cz_npc_* RPC（独立于 auth.users 与 cz_players） */
function createSharedNpcRpc(clock) {
  const db = {
    npc: { id: 'xiaoyou', name: '小悠', town: 'T1', slot: 9, version: 1, state: {}, updated_at: clock() },
    signs: [],
    helps: [],
    listings: [],
    seq: 1,
    usedOps: new Set(),
  };

  function makeClient(uid) {
    return {
      async rpc(fn, args = {}) {
        const now = clock();
        if (fn === 'cz_npc_get') {
          return {
            data: {
              ok: true,
              now,
              npc: { ...db.npc, state: structuredClone(db.npc.state) },
              signs: structuredClone(db.signs),
              helps: structuredClone(db.helps),
              listings: structuredClone(db.listings),
            },
            error: null,
          };
        }
        if (fn === 'cz_npc_sync') {
          if (Number(args.p_expected_version) !== db.npc.version) {
            return { data: { ok: false, code: 'conflict', version: db.npc.version }, error: null };
          }
          db.npc.state = structuredClone(args.p_state || {});
          db.npc.version += 1;
          db.npc.updated_at = now;
          const clear = new Set((args.p_clear_helps || []).map(Number));
          if (clear.size) db.helps = db.helps.filter((h) => !clear.has(Number(h.id)));
          const nextListings = Array.isArray(args.p_listings) ? args.p_listings.slice(0, 3) : [];
          db.listings = nextListings.map((l) => ({
            id: db.seq++,
            item: l.item,
            qty: Math.min(4, Math.max(1, l.qty | 0)),
            price: Math.max(1, l.price | 0),
            at: l.at || now,
          }));
          return { data: { ok: true, version: db.npc.version }, error: null };
        }
        if (fn === 'cz_npc_sign') {
          if (db.signs.some((s) => s.from === uid && s.day === args.p_day)) {
            return { data: { ok: false, code: 'signed_today' }, error: null };
          }
          db.signs.unshift({ from: uid, name: args.p_name, text: args.p_text, day: args.p_day, at: now });
          return { data: { ok: true }, error: null };
        }
        if (fn === 'cz_npc_help_water') {
          if (db.helps.some((h) => h.from === uid && h.x === args.p_x && h.y === args.p_y)) {
            return { data: { ok: false, code: 'helped_cell' }, error: null };
          }
          db.helps.push({ id: db.seq++, from: uid, by: args.p_by, x: args.p_x, y: args.p_y, at: now });
          return { data: { ok: true }, error: null };
        }
        if (fn === 'cz_npc_buy') {
          if (args.p_op && db.usedOps.has(args.p_op)) {
            return { data: { ok: false, code: 'duplicate_op' }, error: null };
          }
          const row = db.listings.find((l) => l.id === Number(args.p_listing_id));
          if (!row) return { data: { ok: false, code: 'no_listing' }, error: null };
          if (row.qty < args.p_qty) return { data: { ok: false, code: 'sold_out' }, error: null };
          row.qty -= args.p_qty;
          if (row.qty <= 0) db.listings = db.listings.filter((l) => l.id !== row.id);
          if (args.p_op) db.usedOps.add(args.p_op);
          return { data: { ok: true, item: row.item, qty: args.p_qty, price: row.price }, error: null };
        }
        return { data: null, error: { code: 'PGRST202', message: 'unknown rpc ' + fn } };
      },
    };
  }

  return { db, makeClient };
}

// ------------------------------------------------------------------ 1. 纯规则层自治成长与经济护栏
{
  const t0 = Date.UTC(2027, 3, 10, 0, 0, 0); // UTC+8 08:00
  let st = npcRules.createNpcState(t0, 9);
  assert.equal(st.name, '小悠');
  assert.equal(st.uid, 'npc:xiaoyou');
  assert.equal(st.slot, 9);
  assert.ok(Object.keys(st.plot.cells).length >= 6, '小悠开局自带农田');

  // 模拟多天自然生活推进
  let now = t0;
  for (let day = 0; day < 8; day++) {
    for (let step = 0; step < 6; step++) {
      now += 4 * 60 * 60 * 1000;
      const r = npcRules.tickNpc(st, now);
      st = r.state;
      assert.equal(r.changed, true);
    }
  }

  assert.ok(st.stats.harvested > 10, '小悠会持续耕种收获');
  assert.ok(st.stats.fished > 10, '小悠会定期去钓鱼');
  assert.ok(st.stats.chopped > 10, '小悠会去树林砍树收集木材');
  assert.ok(st.stats.mined > 5, '小悠会去野外矿坡挖矿');
  assert.ok(st.stats.gathered > 5, '小悠会采集野外物资');
  assert.ok(st.stats.hunted > 0, '小悠拥有武器后会在野外清理史莱姆');
  assert.ok(st.stats.cooked > 2, '小悠会做家常料理');
  assert.ok(st.stats.crafted > 2, '小悠会做手工与装备升级');
  assert.ok(st.stats.sold > 0, '小悠会出售多余物资赚取铜板');
  assert.ok(st.xp > 100, '小悠经验与等级自然提升');
  assert.ok(st.equipment.length >= 2, '小悠会用自己攒的铜板升级工具与装备');
  assert.ok(st.home.items.length > 4, '小悠会购置家具装饰自己的房子');
  assert.ok(st.unlocked.includes('cooking'), '小悠会随等级解锁做饭等玩法特性');
  assert.ok(st.coins <= npcRules.NPC_MAX_COINS, '小悠存款严格遵守经济上限');

  // 速度校验：步行/奔跑速度与真实玩家跑鞋倍率完全一致，骑行速度等于 BIKE.ride * MOVE.walk
  const fresh = npcRules.createNpcState(t0, 9);
  assert.equal(npcRules.npcRunSpeed(fresh), MOVE.walk * MOVE.jog);
  assert.equal(npcRules.npcBikeSpeed(), MOVE.walk * BIKE.ride);
  const withWoodShoe = { ...fresh, equipment: ['shoe_wood'] };
  assert.equal(npcRules.npcRunSpeed(withWoodShoe), MOVE.walk * SHOES.shoe_wood.run);
  const withGoldShoe = { ...fresh, equipment: ['shoe_gold'] };
  assert.equal(npcRules.npcRunSpeed(withGoldShoe), MOVE.walk * SHOES.shoe_gold.run);

  // 公平挂单校验：最多 3 单，且定价不低于参考价（不倾销压价）
  const listings = npcRules.buildNpcListings(st, now);
  assert.ok(listings.length >= 1 && listings.length <= npcRules.NPC_MAX_LISTINGS);
  for (const l of listings) {
    const it = ITEMS[l.item];
    assert.ok(it, '挂单物品必须是合法游戏物品');
    assert.ok(l.qty >= 1 && l.qty <= 4, '单次挂单数量温和不刷屏');
    assert.ok(l.price >= it.sell + 2, '挂单价格公道，绝不低于收购价倾销');
  }

  // 全服确定性移动位置校验
  const p1 = npcRules.npcPresenceAt(st, now);
  const p2 = npcRules.npcPresenceAt(st, now);
  assert.deepEqual(p1, p2, '同一时刻所有玩家看到的小悠位置完全一致');

  // 轨迹与自行车行为校验：远途户外骑车、到点停车干活、田间奔跑、野外挥动工具、室内不骑车
  const samplePresence = (activity, spanSec = 45, stepMs = 250) => {
    const probe = { ...st, activity };
    const samples = [];
    const n = Math.ceil((spanSec * 1000) / stepMs);
    for (let i = 0; i < n; i++) {
      samples.push(npcRules.npcPresenceAt(probe, t0 + i * stepMs));
    }
    return samples;
  };

  const farmSamples = samplePresence('farm', 25);
  assert.ok(farmSamples.some((p) => p.run === 1 && p.speed === npcRules.npcRunSpeed(st) && !p.riding), '自家田边按玩家奔跑速度移动');
  assert.ok(farmSamples.every((p) => p.b === '' && p.at === 'town:T1'), '田边短距不骑车');

  const fishSamples = samplePresence('fish_pond', 45);
  assert.ok(fishSamples.some((p) => p.riding && /^r\d$/.test(p.b) && p.speed === npcRules.npcBikeSpeed() && p.run === 1), '去池塘钓鱼途中骑自行车');
  assert.ok(fishSamples.some((p) => !p.riding && p.b.startsWith('town:T1,')), '到达池塘栈道后将自行车停在路边');

  const chopSamples = samplePresence('chop', 45);
  assert.ok(chopSamples.some((p) => (p.at === 'wild:T1' || p.at === 'wild2:T1') && p.riding && /^r\d$/.test(p.b)), '去野外砍树沿主路骑行');
  assert.ok(chopSamples.some((p) => (p.at === 'wild:T1' || p.at === 'wild2:T1') && !p.riding && p.w >= 1 && p.s >= 1 && p.b.startsWith(p.at + ',')), '到林间空地停好车并挥动工具砍树');

  const homeSamples = samplePresence('home', 25);
  assert.ok(homeSamples.every((p) => p.at === 'home:npc:xiaoyou' && !p.riding && p.b === ''), '夜间在小屋内不骑车');
}

// ------------------------------------------------------------------ 2. 跨玩家共享同步与交互
{
  let now = Date.UTC(2027, 3, 12, 1, 0, 0); // UTC+8 09:00
  const clock = () => now;
  const shared = createSharedNpcRpc(clock);

  const b1 = createLocal({
    storage: memStorage(),
    clock,
    tickMs: 0,
    npc: true,
    live: { client: shared.makeClient('player-a'), uid: 'player-a' },
    town: {
      kind: 'solo',
      uid: 'player-a',
      hello: async () => ({ town: 'T1', slot: 0 }),
      publish: () => {},
      members: async () => [],
      capacity: () => 10,
      towns: async () => [],
      gifts: async () => [],
      wildTaken: async () => [],
      wildTake: async () => true,
      stalls: async () => [],
      tickets: async () => [],
      listings: async () => [],
      takeSales: async () => [],
      home: async () => null,
      signs: async () => [],
      sign: async () => ({ ok: false }),
      helpWater: async () => ({ ok: false }),
      takeHelps: async () => [],
      people: async () => [],
      find: async () => null,
      notes: async () => [],
      invited: async () => [],
      inviteLink: () => '',
      presence: { join() {}, move() {}, watch() {}, update() {}, onPeers: () => () => {}, leave() {} },
      destroy() {},
    },
  });

  const b2 = createLocal({
    storage: memStorage(),
    clock,
    tickMs: 0,
    npc: true,
    live: { client: shared.makeClient('player-b'), uid: 'player-b' },
    town: {
      kind: 'solo',
      uid: 'player-b',
      hello: async () => ({ town: 'T1', slot: 1 }),
      publish: () => {},
      members: async () => [],
      capacity: () => 10,
      towns: async () => [],
      gifts: async () => [],
      wildTaken: async () => [],
      wildTake: async () => true,
      stalls: async () => [],
      tickets: async () => [],
      listings: async () => [],
      takeSales: async () => [],
      home: async () => null,
      signs: async () => [],
      sign: async () => ({ ok: false }),
      helpWater: async () => ({ ok: false }),
      takeHelps: async () => [],
      people: async () => [],
      find: async () => null,
      notes: async () => [],
      invited: async () => [],
      inviteLink: () => '',
      presence: { join() {}, move() {}, watch() {}, update() {}, onPeers: () => () => {}, leave() {} },
      destroy() {},
    },
  });

  await Promise.all([b1.ready, b2.ready]);
  await b1.npc.sync(true);
  await b2.npc.sync(true);

  assert.equal(b1.npc.remote, true, '玩家 A 接入共享 NPC RPC');
  assert.equal(b2.npc.remote, true, '玩家 B 接入共享 NPC RPC');
  assert.equal(b1.npc.version, b2.npc.version, '两名玩家同步到同一版本的小悠');

  // 镇成员里包含小悠，且拥有独立房子，但不污染赛季排行榜
  const membersA = await b1.town.members();
  const xiaoyouA = membersA.find((m) => m.uid === 'npc:xiaoyou');
  assert.ok(xiaoyouA, '镇成员列表中包含小悠');
  assert.equal(xiaoyouA.slot, 9, '小悠住在自己的独立门牌');

  const sea = await b1.rank.season();
  assert.equal(sea.town.some((t) => /^npc/.test(String(t.uid))), false, '小悠不进入真人赛季排行榜');

  // 玩家 A 给小悠签留言本 -> 玩家 B 同步后能看到同一条留言
  const signRes = await b1.home.sign('npc:xiaoyou', '小悠你好，菜地打理得真整齐！');
  assert.equal(signRes.ok, true);
  await b2.npc.sync(true);
  const gbB = await b2.home.guestbook('npc:xiaoyou');
  assert.ok(gbB.some((row) => row.text.includes('菜地打理得真整齐')), '玩家 B 能看到玩家 A 给小悠写的留言');

  // 玩家 A 与 B 在线观察到的实时在场位置一致
  let peersA = new Map(), peersB = new Map();
  b1.presence.onPeers((m) => { peersA = m; });
  b2.presence.onPeers((m) => { peersB = m; });
  b1.presence.join('town:T1', { x: 100, y: 100, dir: 'down' });
  b2.presence.join('town:T1', { x: 120, y: 100, dir: 'down' });
  assert.ok(peersA.has('npc:xiaoyou') && peersB.has('npc:xiaoyou'), '同在镇中心的两名玩家都能看到小悠');
  assert.equal(peersA.get('npc:xiaoyou').x, peersB.get('npc:xiaoyou').x);
  assert.equal(peersA.get('npc:xiaoyou').y, peersB.get('npc:xiaoyou').y);

  // 玩家 A 购买小悠交易行挂单 -> 库存原子扣减并同步到玩家 B
  const mktBefore = await b1.market.search({ seller: 'npc:xiaoyou' });
  assert.ok(mktBefore.rows.length > 0, '交易行能看到小悠挂出的公平价商品');
  const targetRow = mktBefore.rows[0];
  const buyRes = await b1.market.buy(targetRow.id, 1);
  assert.equal(buyRes.ok, true, '玩家 A 成功购买小悠挂单');
  await b2.npc.sync(true);
  const mktB = await b2.market.search({ seller: 'npc:xiaoyou' });
  const afterRow = mktB.rows.find((r) => r.id === targetRow.id);
  assert.equal(afterRow ? afterRow.qty : 0, targetRow.qty - 1, '玩家 B 看到的挂单余量已同步扣减');

  // 时间推进 6 小时后，小悠自主推进并保持双端一致
  now += 6 * 60 * 60 * 1000;
  await b1.npc.sync(true);
  await b2.npc.sync(true);
  assert.equal(b1.npc.version, b2.npc.version);
  assert.equal(b1.npc.state.xp, b2.npc.state.xp);

  // 好友支持直接按名字添加小悠
  const addFr = await b1.friends.add('小悠');
  assert.equal(addFr.ok, true);
  const frList = await b1.friends.list();
  assert.ok(frList.some((f) => f.uid === 'npc:xiaoyou' && f.name === '小悠'));

  b1.destroy();
  b2.destroy();
}

// ------------------------------------------------------------------ 3. 兼容旧测试：未开启 opts.npc 时保持零假人
{
  const legacy = createLocal({ storage: memStorage(), tickMs: 0 });
  await legacy.ready;
  const members = await legacy.town.members();
  assert.equal(members.length, 1, '未传 opts.npc 时保持旧测试单人镇行为');
  const mkt = await legacy.market.search({});
  assert.equal(mkt.rows.length, 0, '未传 opts.npc 时交易行为空');
  legacy.destroy();
}

console.log('zhapiville-npc: ok');
