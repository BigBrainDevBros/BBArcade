/* 院子：每家自己挑的栅栏和院门。只有数：画和挡路在 world/yard.js。
   存在自己那一行的 plot 里（plot.yard = { fence, shut }），所以只有自己改得了自己家的；老页面不认识 plot.yard，会当没看见。
   shut：院门关上。关上以后别人走不进来，自己照常走；人在院子里的时候关上了，一样走得出去。 */
export const FENCES = [
  { id: 'wood', name: '木栅栏' }, { id: 'picket', name: '白栅栏' }, { id: 'hedge', name: '树篱' }, { id: 'stone', name: '矮石墙' },
  { id: 'bamboo', name: '竹篱' }, { id: 'iron', name: '铁艺' },
];
export const HOUSE_COLORS = [
  { id: 'auto', name: '随街区', swatch: '#D9CFC0' },
  { id: 'a', name: '暖瓦小屋', swatch: '#C46F2A' },
  { id: 'b', name: '青苔林舍', swatch: '#5E9A58' },
  { id: 'c', name: '晴空蓝屋', swatch: '#4E86B5' },
  { id: 'd', name: '莓果红屋', swatch: '#C15568' },
  { id: 'e', name: '金麦木屋', swatch: '#D6A13B' },
];
export const HOUSE_ARCHS = [
  { id: 'auto', name: '随街区', look: -1 },
  { id: 'willow', name: '柳溪水乡', look: 0 },
  { id: 'maple', name: '枫林木构', look: 1 },
  { id: 'stone', name: '石桥青瓦', look: 2 },
  { id: 'apricot', name: '杏花粉檐', look: 3 },
  { id: 'bamboo', name: '竹山清舍', look: 6 },
  { id: 'lake', name: '云水白墙', look: 8 },
];
export const WALL_THEMES = [
  { id: 'cream', name: '奶油灰泥', swatch: '#F5E8CE', tint: null },
  { id: 'sage', name: '鼠尾草绿', swatch: '#C9DEC1', tint: [0.85, 0.96, 0.84] },
  { id: 'sky', name: '晴空浅蓝', swatch: '#C8E1EE', tint: [0.84, 0.94, 1.02] },
  { id: 'rose', name: '暖杏粉墙', swatch: '#F0D0C8', tint: [1.02, 0.89, 0.86] },
  { id: 'wood', name: '原木护墙', swatch: '#D8B384', tint: [0.92, 0.80, 0.65] },
  { id: 'slate', name: '青石静谧', swatch: '#C8CED6', tint: [0.84, 0.87, 0.92] },
];
export const FLOOR_THEMES = [
  { id: 'oak', name: '暖橡木', swatch: '#C68F59', tint: null },
  { id: 'birch', name: '浅桦木', swatch: '#E2C598', tint: [1.14, 1.12, 1.08] },
  { id: 'walnut', name: '深胡桃', swatch: '#8E6240', tint: [0.74, 0.68, 0.64] },
  { id: 'stone', name: '庭院石板', swatch: '#A6ADB4', tint: [0.84, 0.88, 0.94], desat: 0.7 },
  { id: 'tatami', name: '清风榻榻米', swatch: '#B8C48A', tint: [0.90, 1.02, 0.76], pattern: 'tatami' },
  { id: 'tile', name: '格纹花砖', swatch: '#D6CEBE', tint: [1.02, 1.00, 0.96], desat: 0.45, pattern: 'tile' },
];
export const hasYardId = (list, v) => typeof v === 'string' && list.some((x) => x.id === v);
export function archLookOf(id) {
  const a = HOUSE_ARCHS.find((x) => x.id === id);
  return a && a.look >= 0 ? a.look : -1;
}
export const defaultYard = () => ({ fence: 'wood', shut: false });
export function cleanYard(y) {
  const d = defaultYard();
  if (!y || typeof y !== 'object') return d;
  const out = { fence: hasYardId(FENCES, y.fence) ? y.fence : d.fence, shut: y.shut === true };
  if (hasYardId(HOUSE_COLORS, y.house) && y.house !== 'auto') out.house = y.house;
  if (hasYardId(HOUSE_ARCHS, y.arch) && y.arch !== 'auto') out.arch = y.arch;
  if (hasYardId(WALL_THEMES, y.wall) && y.wall !== 'cream') out.wall = y.wall;
  if (hasYardId(FLOOR_THEMES, y.floor) && y.floor !== 'oak') out.floor = y.floor;
  return out;
}
export function yardView(y) {
  const c = cleanYard(y);
  return { fence: c.fence, shut: c.shut, house: c.house || 'auto', arch: c.arch || 'auto', wall: c.wall || 'cream', floor: c.floor || 'oak' };
}
