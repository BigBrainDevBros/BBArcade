/* 上一个住这儿的人留下的信。开头那一封进镇就看（ui/story.js），后面几封跟着玩到哪儿自己出现在信箱里。
   st.story = { read: [看过的], at: 上一封是什么时候看完的, who: { 信: 写进了谁 }, town: [多写了工程那一句的信] }；后三样没有就不写。
   两条路，走到哪条都行：自己做得够多（need → st.stats），或者全镇一起修好了几项工程（also.town → st.perks）、自己也跟着做过一点。
   走第二条路的一天最多来一封，前一封看过了才有下一封：镇子早就修好了的老玩家不会一下子收到一叠。不催。 */
import { STORY } from '../data/content.js';
import { deny, coinsMut, stat } from './core.js';
import { gainEggMut } from './pet.js';
import { dayIndex } from './time.js';

const LINES = 4;                                              /* 信纸上最多写得下几句 */
const okUid = (u) => typeof u === 'string' && /^[\w-]{1,64}$/.test(u) && u !== '__proto__';
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function goodStory(s) {
  const o = s && typeof s === 'object' && !Array.isArray(s) ? s : {}, ids = STORY.map((c) => c.id), read = Array.isArray(o.read) ? o.read : [];
  const out = { read: ids.filter((id) => read.includes(id)) };
  if (Number.isFinite(o.at) && o.at > 0) out.at = o.at;
  const w = o.who && typeof o.who === 'object' ? o.who : {}, who = {};
  for (const id of out.read) if (has(w, id) && okUid(w[id])) who[id] = w[id];
  if (Object.keys(who).length) out.who = who;
  const town = Array.isArray(o.town) ? out.read.filter((id) => o.town.includes(id)) : [];
  if (town.length) out.town = town;
  return out;
}
const perks = (st) => (st && Array.isArray(st.perks) ? st.perks : []);
const count = (st, k) => (k === 'town' ? perks(st).length : (st.stats && st.stats[k]) || 0);
const met = (st, need) => Object.entries(need).every(([k, n]) => count(st, k) >= n);
/** 只读：{ list: [{ id, open, read, gift }], unread: 第一封能看又没看的 id | null }。开头那封（need 是空的）永远能看，不算没看 */
export function storyView(st, now = Infinity) {
  const s = goodStory(st && st.story), list = []; let before = !!st, seen = true;
  const rested = !(s.at > 0) || dayIndex(now) > dayIndex(s.at) || now === Infinity;
  for (const c of STORY) {
    const read = s.read.includes(c.id);
    const open = !!st && (read || (before && (met(st, c.need) || (!!c.also && seen && rested && met(st, c.also)))));
    list.push({ id: c.id, open, read, gift: c.gift || null });
    before = before && open; if (c.id !== STORY[0].id) seen = seen && read;
  }
  const next = list.find((c, i) => i && c.open && !c.read);
  return { list, unread: next ? next.id : null };
}
/** 这封信写谁：pals 是和我来往过的人（最熟的在前）。前几封没写过的先写，都写过了就还是最熟的那位 */
export function storyWho(st, id, pals) {
  const c = STORY.find((x) => x.id === id), s = goodStory(st && st.story), list = (pals || []).filter(okUid);
  if (!c || !c.who || !list.length) return null;
  const used = Object.values(s.who || {}); return list.find((u) => !used.includes(u)) || list[0];
}
/** 信上的几句。没看过的信照现在的样子写，看过的照第一次看的时候写。nameOf(uid) 查名字，查不到就没有那一句；who = 没看过的信打算写谁 */
export function storyText(st, id, nameOf, who) {
  const c = STORY.find((x) => x.id === id); if (!c) return [];
  const s = goodStory(st && st.story), read = s.read.includes(id), out = c.text.slice();
  const uid = read ? (s.who || {})[id] : who, name = c.who && uid && nameOf ? String(nameOf(uid) || '') : '';
  if (name) { const t = c.who.text.split('{who}').join(name); if (Number.isInteger(c.who.line)) out[c.who.line] = t; else out.push(t); }
  if (c.town && (read ? (s.town || []).includes(id) : perks(st).includes(c.town.key)) && out.length < LINES) out.unshift(c.town.text);
  return out;
}
/** story_read { id, who? }：看完一封。第一次看完，信里夹着的东西归你；这封写了谁、有没有工程那一句，也从这时候定下来 */
export function storyRead(st, a, now, ev) {
  const i = STORY.findIndex((c) => c.id === a.id), v = storyView(st, now).list[i];
  if (!v || !v.open) deny('no_letter');
  const s = goodStory(st.story), first = !v.read, c = STORY[i];
  if (first) {
    s.read = STORY.map((x) => x.id).filter((id) => id === a.id || s.read.includes(id));
    if (i) s.at = now;
    if (c.who && okUid(a.who)) s.who = { ...s.who, [c.id]: a.who };
    if (c.town && perks(st).includes(c.town.key)) s.town = [...(s.town || []), c.id];
    const g = c.gift;
    if (g && g.coins) coinsMut(st, g.coins, ev);
    if (g && g.egg) gainEggMut(st, g.egg, now, ev);
  }
  st.story = s;
  ev.push({ type: 'story', id: a.id, first });
}
