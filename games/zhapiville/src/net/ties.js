/* 交情：我和另一位玩家，一起做过事的日子。记在 town.social.v1 的 ties 里（跟着存档上云），两边各记各的。
     { 账号号: { d: { 第几天: 那天做过什么 }, m: 一共做过哪几样, s: 看过第几级的合影 } }
   一天算一格，当天来往多少次都是一格；格子攒够了就熟一级（TIE_AT）。同一件事收到两遍也只是同一格，所以怎么重复读都不会多算。
   做过什么是几个开关加在一起（KIND）。朋友以上要两边都动过手：一个人天天跑去浇水，最多算熟人。
   只升不降，不给铜板，不影响任何规则。以前的存档没有这一栏：从 folk、signed 里带过来一格。旧网页不认识它，会原样留着。 */
import { dayIndex } from '../rules/time.js';

export const KIND = { waterIn: 1, waterOut: 2, noteIn: 4, noteOut: 8, signIn: 16, signOut: 32, bell: 64, hello: 128 };
export const TIE_AT = [1, 3, 6, 12];            /* 几格算：认识、熟人、朋友、老友 */
export const TIE_NAME = ['', '认识', '熟人', '朋友', '老友'];
const IN = KIND.waterIn | KIND.noteIn | KIND.signIn, OUT = KIND.waterOut | KIND.noteOut | KIND.signOut, TWO = KIND.bell | KIND.hello, ALL = 255;
const PEOPLE = 120, DAYS = 24;                   /* 最多记几个人、一个人最多记几格（满级只要 12 格） */
const UID = /^[\w-]{1,64}$/;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const mask = (v) => (Number.isInteger(v) && v > 0 ? v & ALL : 0);
const goodUid = (u) => typeof u === 'string' && UID.test(u) && u !== '__proto__';

export function goodTies(v) {
  const out = {};
  if (!obj(v)) return out;
  for (const [uid, r] of Object.entries(v)) {
    if (!goodUid(uid) || !obj(r) || !obj(r.d)) continue;
    const d = {}; let m = 0;
    for (const [k, b] of Object.entries(r.d)) if (/^\d{1,6}$/.test(k) && mask(b)) { d[+k] = mask(b); m |= mask(b); }
    if (m) out[uid] = trim({ d, m: m | mask(r.m), s: Number.isInteger(r.s) ? Math.max(0, Math.min(TIE_AT.length, r.s)) : 0 });
  }
  return out;
}
function trim(r) { const k = Object.keys(r.d); if (k.length > DAYS) for (const x of k.sort((a, b) => a - b).slice(0, k.length - DAYS)) delete r.d[x]; return r; }

/** 以前的存档：帮过水的、签过名的，各带一格过来 */
export function oldTies(folk, signed, now) {
  const t = {};
  for (const [uid, r] of Object.entries(folk || {})) { if (r.a) tieAdd(t, uid, KIND.waterIn, r.at || now, now); if (r.b) tieAdd(t, uid, KIND.waterOut, r.at || now, now); }
  for (const [uid, day] of Object.entries(obj(signed) ? signed : {})) if (Number.isInteger(day) && day >= 0 && day <= dayIndex(now)) put(t, uid, KIND.signOut, day);
  return t;
}
function put(ties, uid, kind, day) {
  const r = own(ties, uid) ? ties[uid] : null;
  if (r && ((r.d[day] | 0) & kind) === kind) return false;
  const q = r || (ties[uid] = { d: {}, m: 0, s: 0 });
  q.d[day] = (q.d[day] | 0) | kind; q.m |= kind; trim(q);
  const all = Object.keys(ties);
  if (all.length > PEOPLE) { const w = (id) => Object.keys(ties[id].d).length * 1e6 + Math.max(...Object.keys(ties[id].d)); for (const id of all.filter((x) => x !== uid).sort((a, b) => w(a) - w(b)).slice(0, all.length - PEOPLE)) delete ties[id]; }
  return true;
}
/** 记一笔。真的多了东西才是 true。钟快了的（at 在以后）算今天 */
export function tieAdd(ties, uid, kind, at, now) {
  if (!goodUid(uid) || !mask(kind)) return false;
  const day = dayIndex(Number.isFinite(at) && at > 0 ? Math.min(at, now) : now);
  return day >= 0 && put(ties, uid, mask(kind), day);
}
const levelOf = (n, two) => { let l = 0; for (const x of TIE_AT) if (n >= x) l++; return two ? l : Math.min(2, l); };
/** 只读：{ n 几格, lv 第几级, name, next 下一级要几格（满级是 null）, me 我动过手, ta TA 动过手, days [[第几天, 做过什么]] 早的在前, kinds, seen } */
export function tieOf(ties, uid) {
  const r = own(ties, uid) ? ties[uid] : null;
  if (!r) return { n: 0, lv: 0, name: '', next: TIE_AT[0], me: false, ta: false, days: [], kinds: 0, seen: 0 };
  const days = Object.keys(r.d).map(Number).sort((a, b) => a - b).map((d) => [d, r.d[d]]), n = days.length, me = !!(r.m & (OUT | TWO)), ta = !!(r.m & (IN | TWO)), lv = levelOf(n, me && ta);
  return { n, lv, name: TIE_NAME[lv], next: lv < TIE_AT.length ? TIE_AT[lv] : null, me, ta, days, kinds: r.m, seen: r.s };
}
