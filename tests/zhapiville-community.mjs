#!/usr/bin/env node
/* 《扎啤小镇》个性化与社区功能测试：
   - 屋子外观（屋色、建筑风格）和室内主题（墙纸、地板）的存取、清洗、向后兼容；
   - 新家具（书架、茶几、纸灯笼、挂毯）的做法、摆放和定价；
   - 新衣服、配饰（LOOK.acc、wardrobeOf、wear、set_look、cleanLook）；
   - 公共空间摆设标记为可互动（kind: 'pdecor'）；
   - 邻里互助请求格式化/解析与每日共作目标确定性。 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let GAME = path.resolve(process.argv[2] || 'games/zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'rules', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);

const rules = await mod('rules/index.js');
const { cleanYard, yardView, HOUSE_COLORS, HOUSE_ARCHS, WALL_THEMES, FLOOR_THEMES } = await mod('data/yards.js');
const { cleanLook, cleanPlot } = await mod('net/town-live.js');
const { formatRequest, parseRequest, dailyCoopGoal, COOP_GOALS } = await mod('data/community.js');
const { townPrecinct } = await mod('world/precinct.js');
const { buildTown } = await mod('world/maps.js');
const { defaultPlan } = await mod('data/townplan.js');

const C = rules.CONTENT;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const copy = (v) => JSON.parse(JSON.stringify(v));
let pass = 0, fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('  ✓ ' + msg); }
  else { fail++; console.error('  ✗ ' + msg); }
};

console.log('屋子外观与室内主题');
{
  const now = Date.now();
  ok(same(cleanYard({ fence: 'wood', shut: false, house: 'auto', arch: 'auto', wall: 'cream', floor: 'oak' }), { fence: 'wood', shut: false }), '默认值不写入存储，完全兼容旧版');
  ok(same(cleanYard({ fence: 'stone', house: 'c', arch: 'bamboo', wall: 'sage', floor: 'tatami' }), { fence: 'stone', shut: false, house: 'c', arch: 'bamboo', wall: 'sage', floor: 'tatami' }), '有效非默认主题保留');
  ok(same(cleanYard({ fence: 'wood', house: 'z', arch: 'bad', wall: 'lava', floor: 'gold' }), { fence: 'wood', shut: false }), '非法值回落到默认');
  ok(same(yardView(null), { fence: 'wood', shut: false, house: 'auto', arch: 'auto', wall: 'cream', floor: 'oak' }), 'yardView 补齐全部默认值');

  const st = rules.newState({ uid: 'u1', name: '阿满', town: 'T1', slot: 0, now });
  let r = rules.apply(st, { type: 'yard', house: 'b', arch: 'maple', wall: 'sky', floor: 'walnut' }, now + 100);
  ok(r.ok && r.state.plot.yard.house === 'b' && r.state.plot.yard.arch === 'maple' && r.state.plot.yard.wall === 'sky' && r.state.plot.yard.floor === 'walnut', 'setYard 更新屋色/风格/墙纸/地板');
  ok(same(cleanPlot(copy(r.state.plot)).yard, r.state.plot.yard), 'cleanPlot 正确透传新主题字段');
  ok(!rules.apply(st, { type: 'yard', house: 'nope' }, now + 200).ok, '非法屋色被拒绝');
  ok(!rules.apply(st, { type: 'yard', wall: 'nope' }, now + 200).ok, '非法墙纸被拒绝');
  ok(HOUSE_COLORS.length >= 6 && HOUSE_ARCHS.length >= 7 && WALL_THEMES.length >= 6 && FLOOR_THEMES.length >= 6, '外观与室内主题数量丰富');
}

console.log('新家具');
{
  const ids = ['f_bookshelf', 'f_teatable', 'f_lantern', 'f_tapestry'];
  ok(ids.every((id) => C.FURNITURE[id] && C.CRAFTS[id] && C.ITEMS[id] && C.ITEMS[id].value > 0), '四件新家具均已注册且有配方和价格');
  ok(C.FURNITURE.f_tapestry.wall === true, '挂毯为挂墙家具');
  ok(!rules.placeError([], 'f_tapestry', 0, 0), '挂毯可挂在墙上');
  ok(!!rules.placeError([], 'f_tapestry', 0, 2), '挂毯不能摆在地板中间');
  ok(!rules.placeError([], 'f_bookshelf', 2, 2), '书架可摆在地板上');
}

console.log('新衣服与配饰');
{
  ok(C.LOOK.shirt === 12 && C.LOOK.pants === 9 && C.LOOK.acc === 6, 'LOOK 扩充了上衣/裤子和配饰槽位');
  const now = Date.now();
  let st = rules.newState({ uid: 'u2', name: '小鹿', town: 'T1', slot: 1, now });
  ok(st.look.acc === undefined && st.wardrobe.acc === undefined, '默认无配饰时不写入 look.acc 与 wardrobe.acc（兼容老版回滚）');
  ok(rules.wardrobeOf(st).acc.includes(0), '默认解锁无配饰(0)');
  ok(!rules.apply(st, { type: 'set_look', look: { ...st.look, acc: 1 } }, now + 100).ok, '未穿过的配饰不能直接换上');
  st.inv.acc_glasses = 1;
  let r = rules.apply(st, { type: 'wear', item: 'acc_glasses' }, now + 200);
  ok(r.ok && r.state.look.acc === 1 && rules.wardrobeOf(r.state).acc.includes(1), '穿上圆框眼镜后解锁并佩戴');
  r = rules.apply(r.state, { type: 'set_look', look: { skin: 0, hair: 0, hairStyle: 0, shirt: 0, pants: 0, hat: -1 } }, now + 300);
  ok(r.ok && r.state.look.acc === 1, '老界面不传 acc 字段时保持原配饰');
  r = rules.apply(r.state, { type: 'set_look', look: { skin: 0, hair: 0, hairStyle: 0, shirt: 0, pants: 0, hat: -1, acc: 0 } }, now + 400);
  ok(r.ok && r.state.look.acc === undefined && r.state.wardrobe.acc.includes(1), '摘下配饰后省略 look.acc，已解锁配饰保留在 wardrobe.acc');
  const norm = rules.normalize(copy(st));
  ok(norm.look.acc === undefined && norm.wardrobe.acc === undefined, 'normalize 对无配饰存档保持省略');
  const cl = cleanLook({ skin: 0, hair: 0, hairStyle: 0, shirt: 11, pants: 8, hat: -1, acc: 5 });
  ok(cl.shirt === 11 && cl.pants === 8 && cl.acc === 5, 'cleanLook 保留新上衣、新裤子和配饰');
  ok(cleanLook({ acc: 99 }).acc === 0 && cleanLook(undefined).acc === 0, 'cleanLook 对越界或缺失的 acc 回落到 0');
}

console.log('公共空间互动');
{
  const m = buildTown();
  townPrecinct(m, defaultPlan(), [], 0);
  const pdecors = m.props.filter((p) => p.kind === 'pdecor');
  ok(pdecors.length >= 4 && pdecors.every((p) => p.decor && p.spotId), '中心镇公共摆设已标记为可互动 pdecor');
}

console.log('邻里互助与每日共作');
{
  const s = formatRequest('求购', 'wood', 12, '想做新书架');
  const p = parseRequest(s);
  ok(p && p.kind === '求购' && p.item === 'wood' && p.n === 12 && p.note === '想做新书架', '求购消息格式化与解析往返一致');
  ok(parseRequest('普通聊天消息') === null, '普通留言不被误判为求购');
  const g1 = dailyCoopGoal('T1', 100), g2 = dailyCoopGoal('T1', 100);
  ok(g1.id === g2.id && COOP_GOALS.some((x) => x.id === g1.id), '同镇同日共作目标确定一致');
  const partyGoal = COOP_GOALS.find((x) => x.id === 'party');
  ok(!!partyGoal && partyGoal.panel === 'party', '广场敲钟共作目标指向 party 而非 project');
}

console.log('运行时集成回归检查');
{
  const { DECOR_ACTIONS, QUICK_EMOTES, createGathering } = await mod('world/gathering.js');
  const { applyYard } = await mod('world/yard.js');
  const fxFrames = JSON.parse(fs.readFileSync(path.join(GAME, 'assets', 'fx.json'), 'utf8')).frames || {};
  const EMOTE_RE = /^emote_[a-z]{1,12}$/;
  const allEmotes = [...Object.values(DECOR_ACTIONS).map((d) => d.emote), ...QUICK_EMOTES.map((q) => q[0])];
  ok(allEmotes.every((e) => EMOTE_RE.test(e) && Object.prototype.hasOwnProperty.call(fxFrames, e)), '所有公共互动与快捷表情均符合格式并存在于 fx.json');

  // gathering resolves game.ui dynamically, fires solo/group toasts, calls onEmote, and avoids blocked tiles
  const toasts = [], emotes = [];
  let emoteCb = 0;
  const game = { ui: null, sfx: { play() {} } };
  const player = { x: 10, y: 20, dir: 'up', moving: true, say(e) { emotes.push(e); } };
  const peers = new Map();
  const blockedAll = () => true;
  const gathering = createGathering({ game, player, peers, spark() {}, blocked: blockedAll, onEmote: () => { emoteCb++; } });
  game.ui = { toast(msg, kind) { toasts.push({ msg, kind }); } }; // attached after createGathering()
  gathering.use({ wx: 50, wy: 50, spot: { decor: 'arbor' } });
  ok(player.x === 10 && player.y === 20 && player.dir === 'down' && !player.moving, '坐下位置被阻挡时不强行移动玩家到碰撞盒内');
  ok(emoteCb === 1 && emotes[0] === 'emote_heart' && toasts.length === 1 && toasts[0].kind === 'info', '延迟绑定的 game.ui 正常弹出单人互动提示并触发 onEmote');
  peers.set('p2', { actor: { x: 60, y: 55, name: '阿福' } });
  gathering.use({ wx: 50, wy: 50, spot: { decor: 'picnic' } });
  ok(emoteCb === 2 && toasts.length === 2 && toasts[1].kind === 'good' && toasts[1].msg.includes('阿福'), '附近有邻居时触发温暖的“一起”提示');
  gathering.quickEmote(0);
  ok(emoteCb === 3 && emotes[2] === QUICK_EMOTES[0][0] && toasts.length === 3, '快捷表情正常触发');

  // registerExtraArt works against createArt-shaped object (no art.frames property)
  const { registerExtraArt } = await mod('world/home-art.js');
  const prevDoc = globalThis.document;
  const noop = () => {};
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({ fillStyle: '', imageSmoothingEnabled: false, fillRect: noop, drawImage: noop }),
    }),
  };
  try {
    const art = { atlases: [], byName: {} };
    registerExtraArt(art);
    const extra = art.byName.home_extra;
    ok(!!extra && art.atlases.includes(extra) && ['f_bookshelf', 'f_teatable', 'f_lantern', 'f_tapestry'].every((k) => extra.frames[k] && extra.frames[k].atlas === extra), 'registerExtraArt 在无 art.frames 的真实 art 对象上正确注册四件新家具');
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }

  // applyYard triggers wantLook for custom archs, updates frame/alt, and restores on auto
  const prop = { kind: 'house', slot: 0, frame: 'house_a_l~1', alt: 'house_a' };
  const region = { map: { props: [prop] }, touchProps() {} };
  const wanted = [];
  applyYard(region, 0, { fence: 'wood', shut: false, house: 'c', arch: 'bamboo' }, true, { wantLook: (k) => wanted.push(k) });
  ok(prop.frame === 'house_c_l~6' && prop.alt === 'house_c' && wanted.includes(6), 'applyYard 切换竹山建筑风格时调用 wantLook 并保留朝向后缀');
  applyYard(region, 0, { fence: 'wood', shut: false, house: 'auto', arch: 'auto' }, true, { wantLook: (k) => wanted.push(k) });
  ok(prop.frame === 'house_a_l~1' && prop.alt === 'house_a', 'applyYard 切回 auto 后恢复原始屋型与风格');

  // Scene.setShellTexture clones material before mutating .map
  const sceneSrc = fs.readFileSync(path.join(GAME, 'src', 'world', 'scene.js'), 'utf8');
  ok(sceneSrc.includes('this.terrain.mesh.material.clone()') && sceneSrc.includes('this._shellOwnMat'), 'Scene.setShellTexture 在改贴图前克隆共享材质');
}

console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
