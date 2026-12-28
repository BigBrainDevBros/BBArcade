/* 各家院子的栅栏和院门：长什么样由主人挑（data/yards.js）。
   栅栏、门在地图数据里就有（props 里带 yard: 门牌号 的那些），这里只是换张皮、把门开关一下，不用重搭地图。
   院门关着：别人从外面进不来；自己照走；人已经在院子里的，一样走得出去。 */
import { yardView, archLookOf } from '../data/yards.js';

const HOUSE_RE = /^house_([a-e])(_[lr])?(~\d+)?$/;

/** 给一户换上他挑的栅栏、屋色和建筑风格。region 是他家在的那张地图，mine 是不是自己家。什么都没变返回 false */
export function applyYard(region, slot, yard, mine = false, opts = {}) {
  const y = yardView(yard), all = region.yards || (region.yards = new Map()), old = all.get(slot);
  if (old && old.fence === y.fence && old.shut === y.shut && old.house === y.house && old.arch === y.arch && old.wall === y.wall && old.floor === y.floor && old.mine === mine) return false;
  all.set(slot, { fence: y.fence, shut: y.shut, house: y.house, arch: y.arch, wall: y.wall, floor: y.floor, mine });
  const archLook = y.arch !== 'auto' ? archLookOf(y.arch) : -1;
  for (const p of region.map.props) {
    if (p.yard === slot) { p.style = y.fence; if (p.gate) p.shut = y.shut; }
    if (p.slot === slot && (p.kind === 'house' || /^house_[a-e]/.test(p.frame || ''))) {
      if (!p._baseFrame) p._baseFrame = p.frame;
      const m = HOUSE_RE.exec(p._baseFrame);
      if (m) {
        const skin = y.house !== 'auto' ? y.house : m[1];
        const side = m[2] || '';
        const lookSuffix = archLook >= 0 ? '~' + archLook : (m[3] || '');
        if (archLook >= 0 && opts.wantLook) opts.wantLook(archLook);
        p.frame = 'house_' + skin + side + lookSuffix;
        p.alt = 'house_' + skin;
      }
    }
  }
  if (region.touchYards) region.touchYards(); region.touchProps(); return true;
}
