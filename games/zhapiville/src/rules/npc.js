/* 自治镇民 NPC（小悠）的纯规则引擎：不碰 DOM、不碰网络、不读 Math.random()。
   所有成长、种地、砍树、采集、挖矿、钓鱼、打怪、做饭、手工、买卖、升级、日程、奔跑与骑行轨迹
   都由 (state, now) 确定性算出，保证全服玩家在各自设备上看到的是同一个同步世界里的小悠。 */
import {
  CROPS, FISH, ITEMS, PLOT, WATER, LOOK, FURNITURE, HOME_START,
  CRAFT_KINDS, CRAFT_UP, SHOES, WEAPONS, MOVE,
} from '../data/content.js';
import { BIKE, tagOf } from '../data/bike.js';
import { hashStr } from './rng.js';
import { levelOf } from './core.js';
import { cropInfo, applyHelpsMut } from './farm.js';
import { season, dayIndex } from './time.js';
import { inSeason } from './village.js';
import { cleanYard, defaultYard } from '../data/yards.js';

export const NPC_ID = 'xiaoyou';
export const NPC_UID = 'npc:xiaoyou';
export const NPC_NAME = '小悠';
export const NPC_TOWN = 'T1';
export const NPC_DEFAULT_SLOT = 9;
export const NPC_TICK_MS = 2 * 60 * 1000;      // 每 2 分钟推进一次自主生活决策
export const NPC_MAX_TICKS = 360;              // 单次最多补算 12 小时，防止离线太久卡顿
export const NPC_MAX_COINS = 50000;            // 经济安全上限：鼓励再投资而非无限囤币
export const NPC_MAX_LISTINGS = 3;             // 交易行最多同时挂 3 单，不挤占真人市场

const TILE = 16;
const BIKE_DISTANCE_PX = 220;                  // 超过约 14 格的户外路程自动骑自行车
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// 镇中心 0..9 号地块左上角（与 world/maps.js 一致）
const CENTER_PLOTS = [
  [3, 2], [16, 2], [29, 2], [42, 2],
  [3, 20], [42, 20],
  [3, 37], [16, 37], [29, 37], [42, 37],
];

// 装备与工具成长路线（按顺序自然存钱/攒料解锁，全部使用游戏内真实物品 ID）
export const NPC_UPGRADES = [
  { id: 'sword_wood',   cost: 90,   minLv: 1, label: '木剑',       feature: 'wild_combat' },
  { id: 'shoe_wood',    cost: 150,  minLv: 1, label: '木屐',       feature: 'walking_boots' },
  { id: 'can2',         cost: 280,  minLv: 2, label: '大水壶',     feature: 'irrigation' },
  { id: 'rod2',         cost: 400,  minLv: 3, label: '好鱼竿',     feature: 'pro_fishing' },
  { id: 'sword_copper', cost: 460,  minLv: 3, label: '铜剑',       feature: 'copper_blade' },
  { id: 'hoe2',         cost: 520,  minLv: 4, label: '好锄头',     feature: 'wide_tilling' },
  { id: 'kit2',         cost: 680,  minLv: 5, label: '野外工具包', feature: 'wild_forest' },
  { id: 'shoe_copper',  cost: 880,  minLv: 6, label: '铜扣靴',     feature: 'swift_boots' },
  { id: 'sword_iron',   cost: 1100, minLv: 7, label: '铁剑',       feature: 'iron_blade' },
  { id: 'shoe_iron',    cost: 1350, minLv: 8, label: '铁掌靴',     feature: 'iron_boots' },
  { id: 'kit3',         cost: 1650, minLv: 9, label: '高级工具包', feature: 'wild_snow' },
  { id: 'shoe_gold',    cost: 2400, minLv: 12, label: '金翅靴',    feature: 'gold_boots' },
];

// 房屋家具布置路线（避开门口 x=8,y=8 与宠物角 x>=13,y>=6，全部校验不重叠）
const NPC_FURN_PLAN = [
  { id: 'f_table',     x: 3,  y: 3, cost: 120 },
  { id: 'f_chair',     x: 5,  y: 3, cost: 80  },
  { id: 'f_plant',     x: 1,  y: 4, cost: 110 },
  { id: 'f_lamp',      x: 11, y: 2, cost: 180 },
  { id: 'f_rug',       x: 3,  y: 5, cost: 220 },
  { id: 'f_shelf',     x: 6,  y: 1, cost: 200 },
  { id: 'f_bookshelf', x: 11, y: 1, cost: 340 },
  { id: 'f_clock',     x: 15, y: 2, cost: 380 },
  { id: 'f_teatable',  x: 6,  y: 5, cost: 320 },
  { id: 'f_lantern',   x: 1,  y: 6, cost: 260 },
  { id: 'f_painting',  x: 4,  y: 0, cost: 280 },
];

// 衣柜自然进化路线
const NPC_WARDROBE_PLAN = [
  { id: 'hat_flower', slot: 'hat',   idx: 2, cost: 150, minLv: 2 },
  { id: 'shirt_9',    slot: 'shirt', idx: 9, cost: 260, minLv: 3 },
  { id: 'acc_scarf',  slot: 'acc',   idx: 2, cost: 320, minLv: 5 },
  { id: 'hat_straw',  slot: 'hat',   idx: 0, cost: 220, minLv: 6 },
  { id: 'acc_pack',   slot: 'acc',   idx: 4, cost: 480, minLv: 8 },
];

// 农田扩展坐标顺序（优先靠近前排，方便路过玩家看到和帮忙浇水）
const FARM_ORDER = [];
for (let y = 5; y >= 0; y--) {
  for (let x = 1; x <= 6; x++) FARM_ORDER.push([x, y]);
}
for (let y = 5; y >= 0; y--) {
  FARM_ORDER.push([0, y], [7, y]);
}

function lcg(seed) {
  const s = (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
  return { s, v: s / 4294967296 };
}

function nextRand(st) {
  const r = lcg((st.rng && st.rng.s) || hashStr(NPC_UID));
  st.rng = { s: r.s, n: ((st.rng && st.rng.n) || 0) + 1 };
  return r.v;
}

function pick(st, arr) {
  if (!arr.length) return null;
  return arr[Math.floor(nextRand(st) * arr.length) % arr.length];
}

function addInv(st, id, n) {
  if (!has(ITEMS, id) || !(n > 0)) return;
  st.inv[id] = Math.min(999, (st.inv[id] || 0) + n);
}

function takeInv(st, id, n) {
  const have = st.inv[id] || 0;
  if (have < n) return false;
  if (have === n) delete st.inv[id];
  else st.inv[id] = have - n;
  return true;
}

function addDiary(st, now, text) {
  if (!text) return;
  st.diary = Array.isArray(st.diary) ? st.diary : [];
  if (st.diary.length && st.diary[0].text === text && Math.abs(now - st.diary[0].at) < 30 * 60 * 1000) return;
  st.diary.unshift({ at: now, text: String(text).slice(0, 60) });
  if (st.diary.length > 16) st.diary.length = 16;
}

export function defaultNpcLook() {
  return { skin: 1, hair: 2, hairStyle: 1, shirt: 6, pants: 3, hat: -1, acc: 0 };
}

export function cleanNpcLook(l) {
  const d = defaultNpcLook();
  if (!l || typeof l !== 'object') return d;
  const out = {};
  for (const k of Object.keys(LOOK)) {
    if (k === 'hat') out.hat = Number.isInteger(l.hat) && l.hat >= -1 && l.hat < LOOK.hat ? l.hat : d.hat;
    else out[k] = Number.isInteger(l[k]) && l[k] >= 0 && l[k] < LOOK[k] ? l[k] : d[k];
  }
  return out;
}

/** 初始小悠状态：有自己的田地、房屋和基础起步物资，像一名真实的新邻居一样自然成长 */
export function createNpcState(now = Date.now(), slot = NPC_DEFAULT_SLOT) {
  const t = Number.isFinite(now) ? Math.floor(now) : Date.now();
  const cells = {};
  const starterCrops = [
    [2, 5, 'turnip', 1],
    [3, 5, 'turnip', 1],
    [4, 5, 'wheat', 0.55],
    [5, 5, 'wheat', 0.35],
    [2, 4, 'turnip', 0.7],
    [3, 4, 'turnip', 0.4],
  ];
  for (const [x, y, id, prog] of starterCrops) {
    const def = CROPS[id];
    const grown = Math.round(def.growMs * prog);
    cells[x + ',' + y] = {
      tilled: true,
      wetUntil: t + WATER.wetMs,
      crop: { id, plantedAt: t - grown, at: t, grown, harvests: 0 },
    };
  }
  return {
    v: 1,
    id: NPC_ID,
    uid: NPC_UID,
    name: NPC_NAME,
    town: NPC_TOWN,
    slot: Number.isInteger(slot) && slot >= 0 ? slot : NPC_DEFAULT_SLOT,
    look: defaultNpcLook(),
    coins: 160,
    xp: 24,
    inv: { seed_turnip: 6, seed_wheat: 4, turnip: 3, crucian: 2, wood: 6, stone: 4, berry: 3 },
    plot: { cells, yard: defaultYard() },
    home: {
      items: [
        ...HOME_START.map((i) => ({ ...i })),
        { id: 'f_table', x: 3, y: 3 },
        { id: 'f_chair', x: 5, y: 3 },
      ],
    },
    crafts: ['farm', 'fish'],
    learned: [],
    craftUp: {},
    unlocked: ['farm', 'fish', 'chop', 'gather'],
    equipment: [],
    wardrobe: { shirt: [0, 1, 2, 6], pants: [0, 1, 2, 3], hat: [], acc: [0] },
    stats: {
      harvested: 4,
      fished: 2,
      chopped: 2,
      mined: 0,
      gathered: 2,
      hunted: 0,
      cooked: 1,
      crafted: 0,
      sold: 0,
      earned: 0,
      upgraded: 0,
      helpedByPlayers: 0,
    },
    diary: [
      { at: t - 15 * 60 * 1000, text: '刚搬进柳溪镇安顿好，门前种下了第一批萝卜和小麦。' },
      { at: t - 5 * 60 * 1000, text: '骑车去东边树林砍了点柴，又顺路在池塘边甩了两竿。' },
    ],
    activity: 'farm',
    lastTickAt: t,
    lastGreetAt: 0,
    rng: { s: hashStr(NPC_UID + ':init'), n: 0 },
  };
}

/** 校验并补齐持久化的小悠状态 */
export function normalizeNpcState(raw, now = Date.now(), slot = NPC_DEFAULT_SLOT) {
  const t = Number.isFinite(now) ? Math.floor(now) : Date.now();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !raw.plot) {
    return createNpcState(t, slot);
  }
  const base = createNpcState(t, Number.isInteger(raw.slot) ? raw.slot : slot);
  const st = {
    ...base,
    ...raw,
    v: 1,
    id: NPC_ID,
    uid: NPC_UID,
    name: NPC_NAME,
    town: typeof raw.town === 'string' && /^T[1-9][0-9]{0,3}$/.test(raw.town) ? raw.town : NPC_TOWN,
    slot: Number.isInteger(raw.slot) && raw.slot >= 0 && raw.slot <= 409 ? raw.slot : base.slot,
    look: cleanNpcLook(raw.look),
    coins: Number.isFinite(raw.coins) ? Math.max(0, Math.min(NPC_MAX_COINS, Math.floor(raw.coins))) : base.coins,
    xp: Number.isFinite(raw.xp) ? Math.max(0, Math.floor(raw.xp)) : base.xp,
    inv: {},
    plot: { cells: {}, yard: cleanYard(raw.plot && raw.plot.yard) },
    home: { items: [] },
    crafts: Array.isArray(raw.crafts) ? raw.crafts.filter((k) => has(CRAFT_KINDS, k)).slice(0, 2) : base.crafts.slice(),
    learned: Array.isArray(raw.learned) ? raw.learned.filter((k) => has(CRAFT_KINDS, k)).slice(0, 5) : [],
    craftUp: raw.craftUp && typeof raw.craftUp === 'object' ? { ...raw.craftUp } : {},
    unlocked: Array.isArray(raw.unlocked) ? [...new Set(raw.unlocked.filter((k) => typeof k === 'string'))] : base.unlocked.slice(),
    equipment: Array.isArray(raw.equipment) ? [...new Set(raw.equipment.filter((k) => has(ITEMS, k)))] : [],
    stats: { ...base.stats, ...(raw.stats && typeof raw.stats === 'object' ? raw.stats : {}) },
    diary: Array.isArray(raw.diary) ? raw.diary.filter((d) => d && typeof d.text === 'string').slice(0, 16) : base.diary.slice(),
    lastTickAt: Number.isFinite(raw.lastTickAt) && raw.lastTickAt > 0 ? Math.min(t, Math.floor(raw.lastTickAt)) : t,
    rng: raw.rng && Number.isFinite(raw.rng.s) ? { s: raw.rng.s >>> 0, n: Number.isInteger(raw.rng.n) ? raw.rng.n : 0 } : base.rng,
  };
  if (raw.inv && typeof raw.inv === 'object') {
    for (const [k, n] of Object.entries(raw.inv)) {
      if (has(ITEMS, k) && Number.isInteger(n) && n > 0) st.inv[k] = Math.min(999, n);
    }
  }
  const srcCells = raw.plot && raw.plot.cells && typeof raw.plot.cells === 'object' ? raw.plot.cells : {};
  for (let y = 0; y < PLOT.h; y++) {
    for (let x = 0; x < PLOT.w; x++) {
      const k = x + ',' + y;
      const c = has(srcCells, k) ? srcCells[k] : null;
      if (!c || typeof c !== 'object' || !c.tilled) continue;
      const cell = { tilled: true, wetUntil: Number.isFinite(c.wetUntil) ? Math.max(0, c.wetUntil) : 0, crop: null };
      if (c.crop && typeof c.crop === 'object' && has(CROPS, c.crop.id)) {
        const def = CROPS[c.crop.id];
        cell.crop = {
          id: c.crop.id,
          plantedAt: Number.isFinite(c.crop.plantedAt) ? c.crop.plantedAt : t,
          at: Number.isFinite(c.crop.at) ? c.crop.at : t,
          grown: Number.isFinite(c.crop.grown) ? Math.max(0, Math.min(def.growMs, c.crop.grown)) : 0,
          harvests: Number.isInteger(c.crop.harvests) ? Math.max(0, c.crop.harvests) : 0,
        };
      }
      st.plot.cells[k] = cell;
    }
  }
  const rawItems = raw.home && Array.isArray(raw.home.items) ? raw.home.items : base.home.items;
  for (const item of rawItems.slice(0, 40)) {
    if (item && typeof item.id === 'string' && has(FURNITURE, item.id) && Number.isInteger(item.x) && Number.isInteger(item.y)) {
      st.home.items.push({ id: item.id, x: item.x, y: item.y });
    }
  }
  if (!st.home.items.some((i) => i.id === 'f_bed')) st.home.items.unshift({ id: 'f_bed', x: 0, y: 1 });
  if (!st.home.items.some((i) => i.id === 'f_wardrobe')) st.home.items.push({ id: 'f_wardrobe', x: 8, y: 1 });
  return st;
}

/** 小悠当前穿着的最好跑鞋档次（0..4） */
export function npcShoeTier(st) {
  let best = 0;
  for (const [id, def] of Object.entries(SHOES)) {
    if ((st.inv && st.inv[id] > 0) || (st.equipment && st.equipment.includes(id))) {
      best = Math.max(best, def.tier);
    }
  }
  return best;
}

/** 小悠当前拥有的最好剑/野外工具档次（0..4） */
export function npcWeaponTier(st) {
  let best = 0;
  for (const [id, def] of Object.entries(WEAPONS)) {
    if ((st.inv && st.inv[id] > 0) || (st.equipment && st.equipment.includes(id))) {
      best = Math.max(best, def.tier);
    }
  }
  return best;
}

/** 小悠的奔跑速度（像素/秒，与真实玩家按 Shift 奔跑速度完全一致） */
export function npcRunSpeed(st) {
  const tier = npcShoeTier(st);
  const mults = [MOVE.jog, SHOES.shoe_wood.run, SHOES.shoe_copper.run, SHOES.shoe_iron.run, SHOES.shoe_gold.run];
  return MOVE.walk * (mults[tier] || MOVE.jog);
}

/** 小悠骑自行车时的速度（像素/秒，与真实玩家 BIKE.ride 完全一致） */
export function npcBikeSpeed() {
  return MOVE.walk * BIKE.ride;
}

/** 选出当前季节最适合小悠种的作物（兼顾等级与多样性） */
function pickSeasonalCrop(st, now) {
  const lv = levelOf(st.xp);
  const candidates = Object.entries(CROPS).filter(([, def]) => {
    if (!inSeason(def, now, st)) return false;
    if (lv < 2 && def.seed > 30) return false;
    if (lv < 4 && def.seed > 60) return false;
    return true;
  });
  if (!candidates.length) return 'turnip';
  const [id] = pick(st, candidates) || ['turnip'];
  return id;
}

function npcWetMs(st) {
  return WATER.wetMs + (st.equipment.includes('can2') ? 2 * 60 * 60 * 1000 : 0);
}

function npcTargetPlots(st) {
  const lv = levelOf(st.xp);
  return Math.min(24, 6 + Math.floor(lv * 1.5) + (st.equipment.includes('hoe2') ? 4 : 0));
}

function countFarmNeeds(st, now) {
  let ripe = 0, dry = 0, empty = 0;
  for (const c of Object.values(st.plot.cells || {})) {
    if (!c || !c.tilled) continue;
    if (!c.crop) { empty++; continue; }
    const info = cropInfo(c, now);
    if (info && info.ripe) ripe++;
    else if ((c.wetUntil || 0) <= now) dry++;
  }
  return { ripe, dry, empty };
}

function doFarmStep(st, now) {
  const cells = st.plot.cells;
  let harvested = 0, watered = 0, planted = 0;

  // 1. 收获成熟作物
  for (const [key, cell] of Object.entries(cells)) {
    if (!cell || !cell.crop) continue;
    const info = cropInfo(cell, now);
    if (!info || !info.ripe) continue;
    const def = CROPS[cell.crop.id];
    const bonus = nextRand(st) < def.bonus + 0.15 ? 1 : 0;
    const n = def.yield + bonus;
    addInv(st, cell.crop.id, n);
    st.xp += def.xp;
    st.stats.harvested = (st.stats.harvested || 0) + n;
    harvested += n;
    if (def.regrow && inSeason(def, now, st)) {
      cell.crop.grown = Math.floor(def.growMs * def.regrow);
      cell.crop.at = now;
      cell.crop.harvests = (cell.crop.harvests || 0) + 1;
    } else {
      cells[key] = { tilled: true, wetUntil: cell.wetUntil || 0, crop: null };
    }
  }

  // 2. 给干燥的地块浇水（保留最多 1 格稍后待浇，方便路过玩家偶遇帮忙）
  const dryKeys = Object.keys(cells).filter((k) => {
    const c = cells[k];
    return c && c.tilled && c.crop && (c.wetUntil || 0) <= now;
  });
  const leaveDry = dryKeys.length > 3 ? 1 : 0;
  for (let i = 0; i < dryKeys.length - leaveDry && watered < 6; i++) {
    const c = cells[dryKeys[i]];
    const info = cropInfo(c, now);
    if (c.crop && info) {
      c.crop.grown = Math.min(CROPS[c.crop.id].growMs, Math.round(CROPS[c.crop.id].growMs * info.progress));
      c.crop.at = now;
    }
    c.wetUntil = now + npcWetMs(st);
    st.xp += 1;
    watered++;
  }

  // 3. 自然开垦新地块
  const targetN = npcTargetPlots(st);
  let curN = Object.keys(cells).length;
  if (curN < targetN) {
    for (const [x, y] of FARM_ORDER) {
      if (curN >= targetN) break;
      const k = x + ',' + y;
      if (!cells[k]) {
        cells[k] = { tilled: true, wetUntil: 0, crop: null };
        curN++;
        break;
      }
    }
  }

  // 4. 补买种子并播种空地
  const emptyKeys = Object.keys(cells).filter((k) => cells[k] && cells[k].tilled && !cells[k].crop);
  for (const k of emptyKeys.slice(0, 4)) {
    const cropId = pickSeasonalCrop(st, now);
    const seedId = 'seed_' + cropId;
    const seedCost = CROPS[cropId].seed;
    if ((st.inv[seedId] || 0) < 1) {
      if (st.coins < seedCost) continue;
      st.coins -= seedCost;
      addInv(st, seedId, 1);
    }
    if (takeInv(st, seedId, 1)) {
      cells[k].crop = { id: cropId, plantedAt: now, at: now, grown: 0, harvests: 0 };
      if ((cells[k].wetUntil || 0) <= now) cells[k].wetUntil = now + npcWetMs(st);
      st.xp += 1;
      planted++;
    }
  }

  if (harvested >= 3) addDiary(st, now, '刚收了一批新鲜作物，院子里的土还湿润着呢。');
  else if (planted >= 2) addDiary(st, now, '补种了几格当季的新种子，过阵子就能熟了。');
}

function doChopStep(st, now) {
  const inDeep = st.equipment.includes('kit2') && nextRand(st) < 0.4;
  if (inDeep) {
    const n = 1 + (nextRand(st) < 0.45 ? 1 : 0);
    addInv(st, 'hardwood', n);
    st.xp += 3;
    st.stats.chopped = (st.stats.chopped || 0) + n;
    if (nextRand(st) < 0.25) addDiary(st, now, '骑车去了趟深林，砍回几根结实的硬木。');
  } else {
    const n = 2 + (nextRand(st) < 0.5 ? 1 : 0);
    addInv(st, 'wood', n);
    st.xp += 1;
    st.stats.chopped = (st.stats.chopped || 0) + n;
    if (nextRand(st) < 0.16) addDiary(st, now, '在东边林子里砍了些木头，打算回头打点新家具。');
  }
}

function doGatherAndMineStep(st, now) {
  const hasKit2 = st.equipment.includes('kit2');
  const hasKit3 = st.equipment.includes('kit3');
  const r = nextRand(st);

  // 采矿：铜矿 / 铁矿 / 金矿
  if (r < 0.42) {
    let ore = 'ore_copper';
    let xp = 2;
    if (hasKit2 && nextRand(st) < 0.28) { ore = 'ore_gold'; xp = 5; }
    else if (levelOf(st.xp) >= 3 && nextRand(st) < 0.45) { ore = 'ore_iron'; xp = 3; }
    const n = 1 + (nextRand(st) < 0.35 ? 1 : 0);
    addInv(st, ore, n);
    st.xp += xp;
    st.stats.mined = (st.stats.mined || 0) + n;
    if (ore === 'ore_gold' || nextRand(st) < 0.15) {
      addDiary(st, now, '在野外矿坡敲下来几块' + ITEMS[ore].name + '！');
    }
    return;
  }

  // 野外采集（按已解锁区域自然梯度采集）
  let pool = ['stone', 'berry', 'mushroom', 'herb', 'flower', 'fiber'];
  if (hasKit2 && nextRand(st) < 0.45) {
    pool = ['amber', 'truffle', 'honey', 'silk', 'dye'];
  } else if (hasKit3 && nextRand(st) < 0.22) {
    pool = ['lingzhi', 'lotus', 'pearl'];
  }
  const got = pick(st, pool);
  if (got) {
    const n = pool.length <= 3 ? 1 : (1 + (nextRand(st) < 0.45 ? 1 : 0));
    addInv(st, got, n);
    st.xp += ITEMS[got].rare === 3 ? 6 : ITEMS[got].rare === 2 ? 3 : 1;
    st.stats.gathered = (st.stats.gathered || 0) + n;
    if (ITEMS[got].rare >= 2 && nextRand(st) < 0.3) {
      addDiary(st, now, '出门转悠采到了稀罕的' + ITEMS[got].name + '。');
    }
  }
}

function doHuntStep(st, now) {
  const wTier = npcWeaponTier(st);
  if (wTier < 1) {
    doGatherAndMineStep(st, now);
    return;
  }
  const hasKit2 = st.equipment.includes('kit2');
  const roll = nextRand(st);
  if (hasKit2 && wTier >= 2 && roll < 0.4) {
    addInv(st, 'spore', 1 + (nextRand(st) < 0.35 ? 1 : 0));
    st.coins = Math.min(NPC_MAX_COINS, st.coins + 6);
    st.xp += 2;
  } else {
    addInv(st, 'gel', 1 + (nextRand(st) < 0.3 ? 1 : 0));
    st.coins = Math.min(NPC_MAX_COINS, st.coins + 4);
    st.xp += 1;
  }
  st.stats.hunted = (st.stats.hunted || 0) + 1;
  if (nextRand(st) < 0.14) addDiary(st, now, '在林边顺手清了几只调皮的史莱姆，路好走多了。');
}

function doFishStep(st, now, spot) {
  const s = season(now);
  const pool = Object.entries(FISH).filter(([, f]) => f.spots.includes(spot) && f.seasons.includes(s));
  if (!pool.length) return;
  const hasRod2 = st.equipment.includes('rod2');
  const quality = hasRod2 ? 0.78 : 0.55;
  let total = 0;
  const weights = pool.map(([id, f]) => {
    const mul = f.rarity === 'junk' ? 0.35 : f.rarity === 'common' ? 1 : f.rarity === 'uncommon' ? 1.2 + quality * 0.6 : 0.4 + quality * 0.9;
    const w = f.w * mul;
    total += w;
    return [id, f, w];
  });
  let r = nextRand(st) * total;
  let caught = weights[0];
  for (const row of weights) {
    r -= row[2];
    if (r <= 0) { caught = row; break; }
  }
  const [fishId, def] = caught;
  if (fishId === 'boot') return;
  const big = nextRand(st) < (hasRod2 ? 0.22 : 0.12);
  const itemId = big && has(ITEMS, fishId + '_l') ? fishId + '_l' : fishId;
  addInv(st, itemId, 1);
  st.xp += Math.max(1, Math.round(def.xp * (big ? 1.5 : 1)));
  st.stats.fished = (st.stats.fished || 0) + 1;
  if (def.rarity === 'rare' || def.rarity === 'legend' || big) {
    addDiary(st, now, '在' + (spot === 'pond' ? '池塘' : '小河') + '钓到了一条' + ITEMS[itemId].name + '！');
  }
}

function doCookAndCraftStep(st, now) {
  // 1. 做饭：把收成的作物、野果和鱼做成家常菜
  if (st.unlocked.includes('cooking')) {
    if ((st.inv.berry || 0) >= 4) {
      takeInv(st, 'berry', 4);
      addInv(st, 'berry_jam', 1);
      st.xp += 2;
      st.stats.cooked = (st.stats.cooked || 0) + 1;
    } else if ((st.inv.mushroom || 0) >= 2 && (st.inv.potato || 0) >= 1) {
      takeInv(st, 'mushroom', 2);
      takeInv(st, 'potato', 1);
      addInv(st, 'mushroom_stew', 1);
      st.xp += 3;
      st.stats.cooked = (st.stats.cooked || 0) + 1;
    } else if ((st.inv.wheat || 0) >= 3) {
      takeInv(st, 'wheat', 2);
      addInv(st, 'bread', 1);
      st.xp += 2;
      st.stats.cooked = (st.stats.cooked || 0) + 1;
    } else if ((st.inv.potato || 0) >= 2) {
      takeInv(st, 'potato', 1);
      addInv(st, 'roast_potato', 1);
      st.xp += 2;
      st.stats.cooked = (st.stats.cooked || 0) + 1;
    } else if ((st.inv.crucian || 0) >= 3) {
      takeInv(st, 'crucian', 1);
      addInv(st, 'grilled_fish', 1);
      st.xp += 2;
      st.stats.cooked = (st.stats.cooked || 0) + 1;
    }
  }

  // 2. 手工制作：在裁缝台/锻造台加工线、布或小物件
  if ((st.inv.fiber || 0) >= 6) {
    takeInv(st, 'fiber', 3);
    addInv(st, 'thread', 1);
    st.xp += 2;
    st.stats.crafted = (st.stats.crafted || 0) + 1;
  } else if ((st.inv.cotton || 0) >= 4) {
    takeInv(st, 'cotton', 2);
    addInv(st, 'cloth', 1);
    st.xp += 2;
    st.stats.crafted = (st.stats.crafted || 0) + 1;
  }
}

function doEconomyAndProgressStep(st, now) {
  // 1. 收购站出售多余库存（保留 2~5 份自用与挂单），不冲击玩家交易行
  const sellCats = new Set(['crop', 'fish', 'forage', 'food', 'material']);
  let soldCoins = 0, soldCount = 0;
  for (const [id, n] of Object.entries({ ...st.inv })) {
    const it = ITEMS[id];
    if (!it || !sellCats.has(it.cat) || !(it.sell > 0)) continue;
    const keep = it.cat === 'crop' || it.cat === 'fish' ? 4 : (id === 'wood' || id === 'stone' ? 8 : 3);
    if (n <= keep) continue;
    const qty = Math.min(n - keep, 6);
    if (takeInv(st, id, qty)) {
      const gain = it.sell * qty;
      st.coins = Math.min(NPC_MAX_COINS, st.coins + gain);
      soldCoins += gain;
      soldCount += qty;
    }
  }
  if (soldCount > 0) {
    st.stats.sold = (st.stats.sold || 0) + soldCount;
    st.stats.earned = (st.stats.earned || 0) + soldCoins;
  }

  // 2. 按等级解锁自然玩法特性与职业星级
  const lv = levelOf(st.xp);
  if (lv >= 2 && !st.unlocked.includes('cooking')) {
    st.unlocked.push('cooking');
    addDiary(st, now, '学会了在灶台做些家常热菜，香味飘满了屋子。');
  }
  if (lv >= 3 && !st.unlocked.includes('market_stall')) {
    st.unlocked.push('market_stall');
    addDiary(st, now, '开始把多余的新鲜农产和鱼摆到交易行和邻居分享。');
  }
  if (lv >= 4 && !st.unlocked.includes('crafting')) {
    st.unlocked.push('crafting');
    if (!st.learned.includes('cook')) st.learned.push('cook');
  }
  if (lv >= 6 && !st.unlocked.includes('tailoring')) {
    st.unlocked.push('tailoring');
    if (!st.learned.includes('wood')) st.learned.push('wood');
  }
  const starsAvail = Math.floor(lv / CRAFT_UP.every);
  const usedStars = Object.values(st.craftUp || {}).reduce((a, b) => a + (b | 0), 0);
  if (usedStars < starsAvail) {
    const targetCraft = (st.craftUp.farm || 0) <= (st.craftUp.fish || 0) ? 'farm' : 'fish';
    if ((st.craftUp[targetCraft] || 0) < CRAFT_UP.max) {
      st.craftUp[targetCraft] = (st.craftUp[targetCraft] || 0) + 1;
    }
  }

  // 3. 用自己攒的铜板与材料升级工具、武器、跑鞋（预留 80 铜板种子周转金）
  const reserve = 80;
  for (const up of NPC_UPGRADES) {
    if (st.equipment.includes(up.id)) continue;
    if (lv < up.minLv || st.coins < up.cost + reserve) break;
    st.coins -= up.cost;
    st.equipment.push(up.id);
    addInv(st, up.id, 1);
    if (up.feature && !st.unlocked.includes(up.feature)) st.unlocked.push(up.feature);
    st.stats.upgraded = (st.stats.upgraded || 0) + 1;
    st.stats.crafted = (st.stats.crafted || 0) + 1;
    addDiary(st, now, '攒够材料和铜板换上了' + up.label + '，干活赶路都顺手多了！');
    return;
  }

  // 4. 购置/制作家具布置小屋
  const placed = new Set(st.home.items.map((i) => i.id));
  for (const f of NPC_FURN_PLAN) {
    if (placed.has(f.id)) continue;
    if (st.coins < f.cost + reserve) break;
    st.coins -= f.cost;
    st.home.items.push({ id: f.id, x: f.x, y: f.y });
    st.stats.upgraded = (st.stats.upgraded || 0) + 1;
    addDiary(st, now, '给小屋添了一件' + ITEMS[f.id].name + '，欢迎随时来串门。');
    return;
  }

  // 5. 添置新衣与配饰
  for (const w of NPC_WARDROBE_PLAN) {
    const owned = (st.wardrobe && Array.isArray(st.wardrobe[w.slot]) ? st.wardrobe[w.slot] : []);
    if (owned.includes(w.idx)) continue;
    if (lv < w.minLv || st.coins < w.cost + reserve) break;
    st.coins -= w.cost;
    st.wardrobe = st.wardrobe || { shirt: [0, 1, 2], pants: [0, 1, 2], hat: [], acc: [0] };
    st.wardrobe[w.slot] = [...new Set(owned.concat([w.idx]))];
    st.look[w.slot] = w.idx;
    st.stats.upgraded = (st.stats.upgraded || 0) + 1;
    addDiary(st, now, '给自己做了新装扮：' + ITEMS[w.id].name + '。');
    return;
  }
}

/** 结合当前时段与自身实时状态，智能决定下一步最自然的生活活动 */
function chooseActivity(st, cursor) {
  const hour = ((cursor / 3600000 + 8) % 24 + 24) % 24;
  const slotMod = Math.floor(cursor / NPC_TICK_MS) % 8;
  if (hour >= 22 || hour < 6) return 'home';

  // 优先响应真实的农田需求：熟了要收、干了要浇
  const needs = countFarmNeeds(st, cursor);
  if (needs.ripe >= 2 || needs.dry >= 4) return 'farm';

  // 清晨：照料田地 + 偶尔砍柴备料
  if (hour >= 6 && hour < 9) {
    return slotMod % 4 === 3 ? 'chop' : 'farm';
  }
  // 上午：骑车出城去野外砍树、采集、挖矿、清史莱姆
  if (hour >= 9 && hour < 12.5) {
    if ((st.inv.wood || 0) < 12 || slotMod % 3 === 0) return 'chop';
    if (npcWeaponTier(st) >= 1 && slotMod % 4 === 2) return 'hunt';
    return 'gather';
  }
  // 午后：回镇上做饭、手工、逛种子铺和交易行
  if (hour >= 12.5 && hour < 15.5) {
    return slotMod % 2 === 0 ? 'craft' : 'market';
  }
  // 下午：去池塘或河边钓鱼 + 补采野外资源
  if (hour >= 15.5 && hour < 18.5) {
    if (slotMod === 5) return 'chop';
    return slotMod % 2 === 0 ? 'fish_pond' : 'fish_river';
  }
  // 傍晚：收晚菜、浇水，或再钓一会儿鱼
  if (hour >= 18.5 && hour < 22) {
    if (needs.ripe > 0 || needs.dry > 0 || slotMod % 3 === 0) return 'farm';
    return slotMod % 3 === 1 ? 'fish_pond' : 'market';
  }
  return 'farm';
}

/** 推进小悠的自主状态到 now；同时吸收玩家帮忙浇水的记录 */
export function tickNpc(rawState, now, helps = []) {
  const t = Number.isFinite(now) ? Math.floor(now) : Date.now();
  const st = normalizeNpcState(rawState, t);
  let changed = false;

  // 吸收玩家帮忙浇水
  if (Array.isArray(helps) && helps.length) {
    const ev = [];
    applyHelpsMut(st, helps, t, ev);
    for (const e of ev) {
      if (e.type === 'helped') {
        st.stats.helpedByPlayers = (st.stats.helpedByPlayers || 0) + e.n;
        addDiary(st, t, '谢谢 ' + e.by + ' 帮我浇了 ' + e.n + ' 格地！');
        changed = true;
      }
    }
  }

  const elapsed = t - st.lastTickAt;
  if (elapsed >= NPC_TICK_MS) {
    const steps = Math.min(NPC_MAX_TICKS, Math.floor(elapsed / NPC_TICK_MS));
    let cursor = st.lastTickAt;
    for (let i = 0; i < steps; i++) {
      cursor += NPC_TICK_MS;
      const act = chooseActivity(st, cursor);
      const slotMod = Math.floor(cursor / NPC_TICK_MS) % 6;
      st.activity = act;
      if (act === 'farm') {
        doFarmStep(st, cursor);
      } else if (act === 'chop') {
        doChopStep(st, cursor);
      } else if (act === 'gather') {
        doGatherAndMineStep(st, cursor);
      } else if (act === 'hunt') {
        doHuntStep(st, cursor);
      } else if (act === 'fish_pond' || act === 'fish_river') {
        doFishStep(st, cursor, act === 'fish_pond' ? 'pond' : 'river');
        if (slotMod === 2) doEconomyAndProgressStep(st, cursor);
      } else if (act === 'craft') {
        doCookAndCraftStep(st, cursor);
        if (slotMod % 2 === 0) doEconomyAndProgressStep(st, cursor);
      } else if (act === 'market') {
        doCookAndCraftStep(st, cursor);
        doEconomyAndProgressStep(st, cursor);
      } else {
        if (slotMod === 0) doEconomyAndProgressStep(st, cursor);
      }
    }
    st.lastTickAt = t;
    changed = true;
  }

  return { state: st, changed };
}

/** 生成小悠的公平价挂单（最多 3 单，定价略高于参考价，绝不倾销或压低玩家市场价） */
export function buildNpcListings(st, now) {
  if (!st || !st.inv) return [];
  const t = Number.isFinite(now) ? Math.floor(now) : Date.now();
  const preferred = ['crop', 'fish', 'food', 'forage'];
  const candidates = Object.entries(st.inv)
    .filter(([id, n]) => {
      const it = ITEMS[id];
      return it && preferred.includes(it.cat) && it.value >= 18 && n >= 2;
    })
    .sort((a, b) => (ITEMS[b[0]].value - ITEMS[a[0]].value) || a[0].localeCompare(b[0]));

  const out = [];
  for (const [id, n] of candidates) {
    if (out.length >= NPC_MAX_LISTINGS) break;
    const it = ITEMS[id];
    const qty = Math.min(4, Math.max(1, Math.floor(n / 2)));
    const price = Math.max(it.sell + 2, Math.round(it.value * 1.08));
    out.push({ item: id, qty, price, at: t });
  }
  return out;
}

/** 计算门牌号对应的院门口与田边坐标（镇中心 0..9 使用真实地块坐标） */
function homeCoords(slot) {
  const idx = Number.isInteger(slot) && slot >= 0 && slot < CENTER_PLOTS.length ? slot : NPC_DEFAULT_SLOT;
  const [ox, oy] = CENTER_PLOTS[idx];
  return {
    ox, oy,
    gate:  { x: (ox + 5) * TILE,     y: (oy + 12.2) * TILE },
    farmA: { x: (ox + 2.5) * TILE,   y: (oy + 10.5) * TILE },
    farmB: { x: (ox + 6.5) * TILE,   y: (oy + 10.5) * TILE },
    stove: { x: (ox + 8.5) * TILE,   y: (oy + 5.2) * TILE  },
    door:  { x: (ox + 5) * TILE,     y: (oy + 4.8) * TILE  },
    roadY: oy < 16 ? 15.5 * TILE : oy < 34 ? 33.5 * TILE : 50.5 * TILE,
  };
}

function pathLength(pts) {
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return total;
}

/** 按真实像素速度沿路径插值（distPx 为已行进的像素距离） */
function sampleAtDist(pts, distPx) {
  if (!pts.length) return { x: 28 * TILE, y: 29 * TILE, dir: 'down', moving: false };
  if (pts.length === 1) return { x: Math.round(pts[0].x), y: Math.round(pts[0].y), dir: pts[0].dir || 'down', moving: false };
  const total = pathLength(pts);
  if (total <= 0.5) return { x: Math.round(pts[0].x), y: Math.round(pts[0].y), dir: 'down', moving: false };
  const clamped = Math.max(0, Math.min(total, distPx));
  let rem = clamped;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;
    if (rem <= len || i === pts.length - 2) {
      const k = Math.max(0, Math.min(1, rem / len));
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
      return {
        x: Math.round(a.x + dx * k),
        y: Math.round(a.y + dy * k),
        dir,
        moving: clamped > 1 && clamped < total - 1,
      };
    }
    rem -= len;
  }
  const last = pts[pts.length - 1];
  return { x: Math.round(last.x), y: Math.round(last.y), dir: last.dir || 'down', moving: false };
}

/** 构建单段行程循环（出发 -> 干活 -> 返程 -> 小憩），精确按奔跑/骑车速度计时 */
function runTrip({ t, route, speed, useBike, parkAt, parkFace = 0, workSec, restSec = 4, workFn }) {
  const dist = pathLength(route);
  const travelSec = Math.max(0.3, dist / Math.max(60, speed));
  const cycleSec = travelSec * 2 + workSec + restSec;
  const elapsed = ((t / 1000) % cycleSec + cycleSec) % cycleSec;
  const ridingBike = useBike && dist >= BIKE_DISTANCE_PX;
  const ringN = Math.floor(t / 14000) % 10;

  if (elapsed < travelSec) {
    const pos = sampleAtDist(route, elapsed * speed);
    return {
      pos,
      riding: ridingBike,
      bikeTag: ridingBike ? 'r' + ringN : '',
      anim: 'idle',
      emote: '',
      working: false,
      dirHint: pos.dir,
    };
  }
  if (elapsed < travelSec + workSec) {
    const wt = elapsed - travelSec;
    const w = workFn(wt, workSec);
    const parkedTag = ridingBike && parkAt ? tagOf({ at: parkAt.at, x: Math.round(parkAt.x), y: Math.round(parkAt.y), f: parkFace }) : '';
    return {
      pos: w.pos,
      riding: false,
      bikeTag: parkedTag,
      anim: w.anim || 'idle',
      emote: w.emote || '',
      working: true,
      swings: w.swings || 0,
      weapon: w.weapon || 0,
    };
  }
  if (elapsed < travelSec * 2 + workSec) {
    const backT = elapsed - travelSec - workSec;
    const pos = sampleAtDist(route.slice().reverse(), backT * speed);
    return {
      pos,
      riding: ridingBike,
      bikeTag: ridingBike ? 'r' + ringN : '',
      anim: 'idle',
      emote: '',
      working: false,
    };
  }
  const start = route[0];
  return {
    pos: { x: Math.round(start.x), y: Math.round(start.y), dir: 'down', moving: false },
    riding: false,
    bikeTag: '',
    anim: 'idle',
    emote: '',
    working: false,
  };
}

/** 根据共享时钟计算小悠当前的精确场景、坐标、朝向、奔跑/骑车状态、工具挥动与表情 */
export function npcPresenceAt(st, now, greetUntil = 0) {
  const t = Number.isFinite(now) ? now : Date.now();
  const townKey = 'town:' + (st.town || NPC_TOWN);
  const wildKey = 'wild:' + (st.town || NPC_TOWN);
  const wild2Key = 'wild2:' + (st.town || NPC_TOWN);
  const h = homeCoords(st.slot);
  const runSpd = npcRunSpeed(st);
  const bikeSpd = npcBikeSpeed();
  const shoeTier = npcShoeTier(st);
  const wTier = npcWeaponTier(st);
  const eastX = 40.5 * TILE, midY = 33.5 * TILE, northY = 15.5 * TILE, dockX = 52.5 * TILE;
  const act = st.activity || chooseActivity(st, t);

  let at = townKey;
  let pos = { x: Math.round(h.gate.x), y: Math.round(h.gate.y), dir: 'down', moving: false };
  let anim = 'idle';
  let emote = '';
  let bikeTag = '';
  let riding = false;
  let weapon = 0;
  let swings = 0;
  let label = '在院子里打理农田';

  if (act === 'home') {
    // 夜间：在家休息整理，串门进屋能看到她在屋里
    at = 'home:' + NPC_UID;
    label = '在小屋里休息整理';
    const trip = runTrip({
      t,
      route: [{ x: 5.5 * TILE, y: 6.2 * TILE }, { x: 10.5 * TILE, y: 6.2 * TILE }],
      speed: MOVE.walk * 0.9,
      useBike: false,
      workSec: 16,
      restSec: 10,
      workFn: () => ({ pos: { x: Math.round(10.5 * TILE), y: Math.round(6.2 * TILE), dir: 'down', moving: false } }),
    });
    pos = trip.pos;
  } else if (act === 'farm') {
    // 自家菜地：按真实奔跑速度沿田边巡逻照料作物
    label = '在自家田边照料作物';
    const farmRoute = [
      h.gate,
      h.farmA,
      { x: (h.ox + 2.5) * TILE, y: (h.oy + 8.5) * TILE },
      { x: (h.ox + 6.5) * TILE, y: (h.oy + 8.5) * TILE },
      h.farmB,
    ];
    const trip = runTrip({
      t,
      route: farmRoute,
      speed: runSpd,
      useBike: false,
      workSec: 14,
      restSec: 4,
      workFn: (wt) => {
        const spot = Math.floor(wt / 4.5) % 2 === 0 ? h.farmB : h.farmA;
        return {
          pos: { x: Math.round(spot.x), y: Math.round(spot.y), dir: 'up', moving: false },
          anim: Math.floor(t / 1800) % 2 === 0 ? 'use' : 'idle',
          emote: Math.floor(t / 8000) % 3 === 0 ? 'emote_drop' : '',
        };
      },
    });
    pos = trip.pos; anim = trip.anim; emote = trip.emote;
  } else if (act === 'chop' || act === 'gather' || act === 'hunt') {
    // 野外砍树 / 采集挖矿 / 清理史莱姆：骑自行车沿主路往返，到林间空地停好车干活
    const useWild2 = st.equipment && st.equipment.includes('kit2') && act === 'chop' && Math.floor(t / 300000) % 2 === 1;
    at = useWild2 ? wild2Key : wildKey;
    label = act === 'chop'
      ? (useWild2 ? '在深林砍伐硬木' : '在野外树林砍柴')
      : act === 'hunt'
        ? '在野外挥剑清理史莱姆'
        : '在野外采集矿石与野果';

    const route = useWild2
      ? [
        { x: 5 * TILE, y: 19.5 * TILE },
        { x: 15 * TILE, y: 22 * TILE },
        { x: 24 * TILE, y: 20 * TILE },
        { x: 30 * TILE, y: 16 * TILE },
      ]
      : act === 'chop'
        ? [
          { x: 5 * TILE, y: 22.5 * TILE },
          { x: 14 * TILE, y: 19.5 * TILE },
          { x: 11.5 * TILE, y: 29.5 * TILE },
          { x: 16 * TILE, y: 37.5 * TILE },
        ]
        : [
          { x: 5 * TILE, y: 22.5 * TILE },
          { x: 14 * TILE, y: 19.5 * TILE },
          { x: 22 * TILE, y: 20 * TILE },
          { x: 30 * TILE, y: 24 * TILE },
          { x: 28 * TILE, y: 32 * TILE },
          { x: 34 * TILE, y: 37 * TILE },
        ];
    const dest = route[route.length - 1];
    const parkPt = { at, x: dest.x - 18, y: dest.y - 6 };
    const trip = runTrip({
      t,
      route,
      speed: bikeSpd,
      useBike: true,
      parkAt: parkPt,
      parkFace: 0,
      workSec: 22,
      restSec: 3,
      workFn: (wt) => {
        const subPts = [
          { x: dest.x, y: dest.y },
          { x: dest.x + 20, y: dest.y - 8 },
          { x: dest.x - 12, y: dest.y + 10 },
        ];
        const idx = Math.floor(wt / 7) % subPts.length;
        const p = subPts[idx];
        const swinging = Math.floor(t / 950) % 2 === 0;
        return {
          pos: { x: Math.round(p.x), y: Math.round(p.y), dir: idx === 1 ? 'right' : 'up', moving: false },
          anim: swinging ? 'use' : 'idle',
          emote: act === 'chop' && Math.floor(t / 12000) % 3 === 0 ? 'emote_note' : '',
          weapon: Math.max(1, wTier),
          swings: (Math.floor(t / 950) % 990) + 1,
        };
      },
    });
    pos = trip.pos; anim = trip.anim; emote = trip.emote;
    riding = trip.riding; bikeTag = trip.bikeTag;
    weapon = trip.weapon || 0; swings = trip.swings || 0;
  } else if (act === 'fish_pond' || act === 'fish_river') {
    // 钓鱼：骑自行车到码头或河岸，停好车安心垂钓
    at = townKey;
    const isPond = act === 'fish_pond';
    label = isPond ? '骑车到池塘木栈道钓鱼' : '在小河边悠闲垂钓';
    const dockSpot = isPond ? { x: 54.5 * TILE, y: 41.2 * TILE } : { x: 54.5 * TILE, y: 15.8 * TILE };
    const route = isPond
      ? [h.gate, { x: h.gate.x, y: h.roadY }, { x: dockX, y: h.roadY }, { x: dockX, y: 41.2 * TILE }, dockSpot]
      : [h.gate, { x: h.gate.x, y: h.roadY }, { x: eastX, y: h.roadY }, { x: eastX, y: northY }, dockSpot];
    const parkPt = isPond ? { at: townKey, x: 52.4 * TILE, y: 40.4 * TILE } : { at: townKey, x: 52.6 * TILE, y: 15.2 * TILE };
    const trip = runTrip({
      t,
      route,
      speed: bikeSpd,
      useBike: true,
      parkAt: parkPt,
      parkFace: 0,
      workSec: 26,
      restSec: 4,
      workFn: () => ({
        pos: { x: Math.round(dockSpot.x), y: Math.round(dockSpot.y), dir: 'right', moving: false },
        anim: 'idle',
        emote: Math.floor(t / 10000) % 2 === 0 ? 'emote_note' : '',
      }),
    });
    pos = trip.pos; anim = trip.anim; emote = trip.emote;
    riding = trip.riding; bikeTag = trip.bikeTag;
  } else if (act === 'craft') {
    // 做饭与手工：骑车去镇中心锻造台/裁缝台忙碌
    at = townKey;
    label = '在镇中心工坊做手工和料理';
    const benchSpot = { x: 25.0 * TILE, y: 31.2 * TILE };
    const loomSpot = { x: 30.2 * TILE, y: 31.2 * TILE };
    const route = [
      h.gate,
      { x: h.gate.x, y: h.roadY },
      { x: eastX, y: h.roadY },
      { x: eastX, y: midY },
      { x: 28 * TILE, y: midY },
      benchSpot,
    ];
    const trip = runTrip({
      t,
      route,
      speed: bikeSpd,
      useBike: true,
      parkAt: { at: townKey, x: 28 * TILE, y: 32.8 * TILE },
      parkFace: 1,
      workSec: 20,
      restSec: 4,
      workFn: (wt) => {
        const spot = wt < 10 ? benchSpot : loomSpot;
        return {
          pos: { x: Math.round(spot.x), y: Math.round(spot.y), dir: 'up', moving: false },
          anim: Math.floor(t / 2000) % 2 === 0 ? 'use' : 'idle',
          emote: Math.floor(t / 11000) % 3 === 0 ? 'emote_note' : '',
        };
      },
    });
    pos = trip.pos; anim = trip.anim; emote = trip.emote;
    riding = trip.riding; bikeTag = trip.bikeTag;
  } else {
    // 镇中心交易行、收购站与种子铺
    at = townKey;
    label = '骑车去镇中心逛种子铺和交易行';
    const marketSpot = { x: 28 * TILE, y: 23.2 * TILE };
    const seedSpot = { x: 34.5 * TILE, y: 23.4 * TILE };
    const route = [
      h.gate,
      { x: h.gate.x, y: h.roadY },
      { x: eastX, y: h.roadY },
      { x: eastX, y: 25 * TILE },
      { x: 35 * TILE, y: 25 * TILE },
      seedSpot,
      marketSpot,
    ];
    const trip = runTrip({
      t,
      route,
      speed: bikeSpd,
      useBike: true,
      parkAt: { at: townKey, x: 38.2 * TILE, y: 25 * TILE },
      parkFace: 1,
      workSec: 18,
      restSec: 4,
      workFn: (wt) => {
        const spot = wt < 9 ? marketSpot : seedSpot;
        return {
          pos: { x: Math.round(spot.x), y: Math.round(spot.y), dir: 'up', moving: false },
          anim: 'idle',
        };
      },
    });
    pos = trip.pos; anim = trip.anim; emote = trip.emote;
    riding = trip.riding; bikeTag = trip.bikeTag;
  }

  const greeted = greetUntil > t;
  return {
    uid: NPC_UID,
    name: NPC_NAME,
    look: st.look,
    at,
    x: pos.x,
    y: pos.y,
    dir: pos.dir,
    anim,
    emote: greeted ? 'emote_heart' : emote,
    emoteAt: greeted ? greetUntil - 2000 : (emote ? Math.floor(t / 10000) * 10000 : 0),
    w: weapon,
    s: swings,
    shoe: shoeTier,
    run: (riding || pos.moving) ? 1 : 0,
    pet: '',
    b: bikeTag,
    isNpc: true,
    riding,
    speed: riding ? bikeSpd : (pos.moving ? runSpd : 0),
    activityLabel: label,
  };
}

/** 根据时段、季节、状态、活动与互动历史生成自然友善的对话 */
export function npcDialogue(st, now, ctx = {}) {
  const t = Number.isFinite(now) ? now : Date.now();
  const hour = ((t / 3600000 + 8) % 24 + 24) % 24;
  const sName = { spring: '春天', summer: '夏天', autumn: '秋天', winter: '冬天' }[season(t)] || '这阵子';
  const lv = levelOf(st.xp || 0);
  const playerName = ctx.playerName ? String(ctx.playerName).slice(0, 16) : '邻居';

  const lines = [];
  if (ctx.helpedMe) {
    lines.push('谢谢你帮我浇水呀，' + playerName + '！地里的苗长精神多了。');
  }
  if (ctx.signedMe) {
    lines.push('我在留言本上看到你写的字啦，真暖心，随时欢迎再来坐坐。');
  }
  if (st.activity === 'chop') {
    lines.push('刚骑车来林子里砍些木头，攒够了打算再给屋里添件新家具。');
  } else if (st.activity === 'gather') {
    lines.push('野外的矿石和野莓长得真不错，采完我就骑车回镇上整理背包。');
  } else if (st.activity === 'hunt') {
    lines.push('林子边上史莱姆有点多，我顺手清几只，大家路过也安心些。');
  } else if (st.activity === 'craft') {
    lines.push('刚在工坊打磨了点料，又做了几份热乎家常菜，闻着可香了。');
  }
  if (hour >= 6 && hour < 10) {
    lines.push('早安，' + playerName + '！' + sName + '的早晨空气特别好，我正忙着给地里浇水呢。');
  } else if (hour >= 10 && hour < 13) {
    lines.push('上午骑车去野外转了一圈，砍柴采矿都很顺手，路上的风真舒服。');
  } else if (hour >= 13 && hour < 17) {
    lines.push('下午好呀，' + playerName + '。多余的收成和鱼我都按公道价挂在交易行了。');
  } else if (hour >= 17 && hour < 22) {
    lines.push('傍晚的风真舒服。今天种菜钓鱼又砍柴，已经慢慢升到 ' + lv + ' 级啦。');
  } else {
    lines.push('夜深了，' + playerName + ' 也早点休息哦，我把小屋收拾一下就睡啦。');
  }
  if (st.equipment && st.equipment.length) {
    const latest = st.equipment[st.equipment.length - 1];
    if (ITEMS[latest]) lines.push('最近刚换上' + ITEMS[latest].name + '，感觉在镇上生活越来越顺手了。');
  }
  const idx = Math.abs(dayIndex(t) + (ctx.turn | 0)) % lines.length;
  return lines[idx];
}

/** 面向界面的小悠档案摘要 */
export function npcProfile(st, now, ctx = {}) {
  const pres = npcPresenceAt(st, now);
  return {
    id: NPC_ID,
    uid: NPC_UID,
    name: NPC_NAME,
    town: st.town || NPC_TOWN,
    slot: st.slot,
    level: levelOf(st.xp || 0),
    xp: st.xp || 0,
    coins: st.coins || 0,
    look: st.look,
    activity: pres.activityLabel,
    riding: !!pres.riding,
    at: pres.at,
    crafts: (st.crafts || []).concat(st.learned || []),
    equipment: (st.equipment || []).slice(),
    unlocked: (st.unlocked || []).slice(),
    furnitureCount: (st.home && st.home.items ? st.home.items.length : 0),
    stats: { ...(st.stats || {}) },
    diary: (st.diary || []).slice(0, 6),
    line: npcDialogue(st, now, ctx),
  };
}
