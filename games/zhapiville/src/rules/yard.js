/* 自己家的栅栏和院门：想换就换，不花铜板。存在 st.plot.yard（跟着地一起公开，邻居看得见），只有自己改得了自己家的。 */
import { cleanYard, yardView, hasYardId, FENCES, HOUSE_COLORS, HOUSE_ARCHS, WALL_THEMES, FLOOR_THEMES } from '../data/yards.js';
import { deny, devUnlockAll } from './core.js';
import { lodging } from './deed.js';

/** yard { fence?, shut?, house?, arch?, wall?, floor? }：只写要改的那样 */
export function setYard(st, a, now, ev) {
  if (lodging(st) && !devUnlockAll()) deny('no_key');
  if (a.fence !== undefined && !hasYardId(FENCES, a.fence)) deny('bad_yard');
  if (a.shut !== undefined && typeof a.shut !== 'boolean') deny('bad_yard');
  if (a.house !== undefined && !hasYardId(HOUSE_COLORS, a.house)) deny('bad_yard');
  if (a.arch !== undefined && !hasYardId(HOUSE_ARCHS, a.arch)) deny('bad_yard');
  if (a.wall !== undefined && !hasYardId(WALL_THEMES, a.wall)) deny('bad_yard');
  if (a.floor !== undefined && !hasYardId(FLOOR_THEMES, a.floor)) deny('bad_yard');
  const was = yardView(st.plot.yard);
  st.plot.yard = cleanYard({
    fence: a.fence === undefined ? was.fence : a.fence,
    shut: a.shut === undefined ? was.shut : a.shut,
    house: a.house === undefined ? was.house : a.house,
    arch: a.arch === undefined ? was.arch : a.arch,
    wall: a.wall === undefined ? was.wall : a.wall,
    floor: a.floor === undefined ? was.floor : a.floor,
  });
  ev.push({ type: 'yard', ...st.plot.yard });
}
