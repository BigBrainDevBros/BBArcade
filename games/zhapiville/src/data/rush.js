/* 守家门：几波怪、每波后挑一样变强、最后一只史莱姆王。这里只有数，打法在 world/rush.js，界面在 ui/rush.js，记账在 rules/rush.js。
   为什么有它：以前新人头几分钟全是采菜、卖菜，没有危险也没有选择，还没碰到剑就走了。现在一进镇就开打，打完再种地。 */

/* 怪。hp 血，speed 走多快（像素/秒），hit 挨它一下掉几点（2 点是一颗心），r 半径，ai 用哪一招，size 画多大，split 打倒后分成几只小的
   招式：lunge 蹲一下再扑过来；dash 瞄准了一条直线冲过去，冲完要晕一会儿；lob 躲得远远的，往人脚下扔 */
export const RUSH_KINDS = {
  slime:  { name: '史莱姆',   hp: 9,  speed: 46, hit: 1, r: 7,  ai: 'lunge' },
  mini:   { name: '小史莱姆', hp: 5,  speed: 60, hit: 1, r: 5,  ai: 'lunge', art: 'slimep', size: 0.72 },
  shroom: { name: '蘑菇怪',   hp: 16, speed: 38, hit: 2, r: 7,  ai: 'dash' },
  puff:   { name: '雪绒球',   hp: 11, speed: 40, hit: 1, r: 7,  ai: 'lob' },
  slimep: { name: '紫史莱姆', hp: 28, speed: 38, hit: 2, r: 10, ai: 'lunge', size: 1.4, split: 2, firm: true },
};

/* 一波一波。kinds 一共来几只，cap 场上最多同时几只，bold 最多几只一起出招（别的在旁边等，不然躲不过来） */
export const RUSH_WAVES = [
  { kinds: { slime: 9 }, cap: 3, bold: 1 },
  { kinds: { slime: 10, shroom: 4 }, cap: 5, bold: 2 },
  { kinds: { slime: 12, puff: 6 }, cap: 6, bold: 2 },
  { kinds: { shroom: 9, slime: 10, puff: 4 }, cap: 7, bold: 2 },
  { kinds: { slimep: 6, slime: 12, puff: 4 }, cap: 7, bold: 3 },
  { kinds: { slimep: 5, shroom: 9, puff: 7, slime: 10 }, cap: 8, bold: 3 },
  { kinds: { slimep: 8, shroom: 8, puff: 8, slime: 12 }, cap: 9, bold: 3 },
];
export const RUSH_BOSS = { name: '史莱姆王', hp: 1350, r: 24 };

/* 打完一波挑一样。max 能叠几次；show 第一次挑的时候优先给这些一眼看得出变化的 */
export const BOONS = {
  whirl:  { name: '旋风斩', say: '第三刀转一整圈', max: 3, show: true },
  bolt:   { name: '引雷',   say: '每四刀劈下一道雷', max: 3, show: true },
  burn:   { name: '火剑',   say: '砍中了接着烧', max: 3, show: true },
  orbit:  { name: '守护星', say: '星星绕着你撞怪', max: 3, show: true },
  blade:  { name: '飞刃',   say: '第三刀飞出去', max: 3, show: true },
  frost:  { name: '冰剑',   say: '砍中了变慢', max: 2 },
  spike:  { name: '刺球',   say: '滚过去也伤怪', max: 3 },
  thorn:  { name: '反弹',   say: '挨打时炸开一圈', max: 2 },
  heavy:  { name: '重手',   say: '每刀更疼', max: 3 },
  haste:  { name: '快手',   say: '挥得更快', max: 3 },
  reach:  { name: '长剑',   say: '砍得更远', max: 2 },
  crit:   { name: '会心',   say: '有时一刀两倍', max: 3 },
  nimble: { name: '轻身',   say: '翻滚歇得更短', max: 2 },
  heart:  { name: '大心',   say: '多一颗心，补满', max: 3 },
  leech:  { name: '捡心',   say: '打倒怪会掉心', max: 2 },
};

export const RUSH = {
  hp: 10,                 /* 五颗心 */
  swing: 0.3, combo: 0.75, dmg: [4, 4, 7],
  roll: { t: 0.34, safe: 0.3, far: 66, cool: 0.75 },
  invuln: 1, reach: 27,
  pace: 1.12,             /* 比平时走路快一点点 */
  heal: 4,                /* 打完一波回两颗心 */
  tier: [0, 1, 2, 3, 4],  /* 剑越好，每刀多几点：没有剑、木、铜、铁、金 */
  grow: 0.12,             /* 每过一波，怪的血多一成多：本事在涨，怪也得跟着涨 */
  night: 0.4,             /* 每多守一夜，怪的血多四成 */
  maxNight: 30, gapMs: 150000, xp: 12,
};
