/* 守家门打赢了，记一笔。一刀一刀的打斗在浏览器里演，规则没法逐帧验证，所以这里给得很小气：
   - 不给铜板（铜板不能变得好挣）；第二夜起，头一回守住某一夜给一点经验；
   - 第一夜守住、手里又没有剑的，给一把木剑（六块木头就能做的那把）；
   - 只能一夜一夜往上守，两次之间至少隔 gapMs（真打一局也要好几分钟）。
   存档里多一个 rush：{ best 守到第几夜, wins 一共赢了几次, at 上次是什么时候 }。老存档没有它 = 一次也没守过。 */
import { RUSH } from '../data/rush.js';
import { deny, give, addXp } from './core.js';
import { weaponOf } from './hunt.js';

/** { best, wins, next }：守到第几夜、赢了几次、下一夜是第几夜 */
export function rushView(state) {
  const r = state && state.rush && typeof state.rush === 'object' ? state.rush : {}, n = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
  const best = Math.min(RUSH.maxNight, n(r.best));
  return { best, wins: n(r.wins), at: n(r.at), next: Math.min(RUSH.maxNight, best + 1) };
}

/** rush { night }：守住了第几夜 */
export function rush(st, a, now, ev) {
  const v = rushView(st), night = a.night;
  if (!Number.isInteger(night) || night < 1 || night > v.next) deny('bad_action');
  if (v.at && now - v.at < RUSH.gapMs) deny('too_fast_hunt');
  const first = night > v.best;
  st.rush = { best: Math.max(v.best, night), wins: v.wins + 1, at: now };
  if (first && night === 1 && !weaponOf(st)) give(st, 'sword_wood', 1, ev);
  if (first && night > 1) addXp(st, RUSH.xp, ev);      /* 第一夜不给经验：有了经验就不算新人，后头领房子、学种地那几步就接不上了（deed.js 看这个） */
  ev.push({ type: 'rush', night, first });
}
