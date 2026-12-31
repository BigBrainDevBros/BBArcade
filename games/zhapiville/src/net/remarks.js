/* 给别的玩家写的备注：只有自己看得见，记在 town.social.v1 的 tags 里（跟着存档上云，换一台电脑也在）。
     { 账号号: { t: 备注, at: 什么时候写的 } }
   认的是账号，不是名字：对方改了名，备注还跟着 TA。
   不拦字：这几个字只存在自己的存档里，那一行别人读不到；也从来不交给 presence、聊天和任何一张大家都能读的表。
   以前的存档没有这一栏：从空的开始记。一条都没有的时候这一栏整个不写（合并账号时，空的一栏会盖住另一个号写的那些）。 */
export const TAG_MAX = 12;                         /* 一条最多几个字 */
export const TAG_KEEP = 200;                       /* 最多给这么多人写，满了先忘最早写的 */
const UID = /^[\w-]{1,64}$/;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const okUid = (u) => typeof u === 'string' && UID.test(u) && u !== '__proto__';
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** 收拾一条：看不见的字和换行变成空格，两头去掉，最多 TAG_MAX 个字（按字数，表情也算一个） */
export function cleanTag(v) {
  if (typeof v !== 'string') return '';
  const s = v.slice(0, 400).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}\s]+/gu, ' ').trim();
  return Array.from(s).slice(0, TAG_MAX).join('').trim();
}
export function goodTags(v) {
  const out = {};
  for (const [uid, r] of Object.entries(obj(v))) {
    const t = okUid(uid) && r && typeof r === 'object' ? cleanTag(r.t) : '';
    if (t) out[uid] = { t, at: Number.isFinite(r.at) && r.at > 0 ? r.at : 0 };
  }
  return trim(out);
}
function trim(tags, keep) {
  const all = Object.keys(tags);
  if (all.length > TAG_KEEP) for (const id of all.filter((x) => x !== keep).sort((a, b) => tags[a].at - tags[b].at).slice(0, all.length - TAG_KEEP)) delete tags[id];
  return tags;
}

/**
 * createRemarks({ soc, save, now, moved, warn })
 *   soc()    现在这份 town.social.v1；save() 存盘；moved() → { 并掉的号: 留下的号 }（没有这一项就不问）
 * 返回 { max, of(uid) → 备注或 ''，set(uid, 字) → 存下来的那几个字（空的就是删掉），onChange(fn)，ask() 去问一次有没有人合并了账号 }
 */
export function createRemarks({ soc, save, now, moved }) {
  const subs = new Set();
  let into = new Map();                            /* 留下的号 → [并进去的那几个号]。只在内存里：对方 30 天内反悔，备注就自己回到原来那个号上 */
  const tags = () => { const s = soc(); return s.tags && typeof s.tags === 'object' ? s.tags : (s.tags = {}); };
  const old = (uid) => into.get(uid) || [];
  const tell = () => { for (const f of [...subs]) { try { f(); } catch (e) { console.warn('[remarks]', e); } } };
  function of(uid) {
    if (!okUid(uid)) return '';
    const s = soc().tags; if (!s) return '';
    for (const id of [uid, ...old(uid)]) if (has(s, id)) return s[id].t;
    return '';
  }
  function set(uid, text) {
    if (!okUid(uid)) return '';
    const t = cleanTag(text), s = tags(), was = of(uid);
    if (t !== was) {
      if (t) { s[uid] = { t, at: now() }; trim(s, uid); }
      else for (const id of [uid, ...old(uid)]) delete s[id];
    }
    if (!Object.keys(s).length) delete soc().tags;
    if (t !== was) { save(); tell(); }
    return t;
  }
  async function ask() {
    if (!moved || !soc().tags) return;
    let m; try { m = await moved(); } catch (e) { return; }          /* 库里还没装上那一段、断网：各认各的号，什么也不丢 */
    const next = new Map();
    for (const [gone, keep] of Object.entries(obj(m))) if (okUid(gone) && okUid(keep) && gone !== keep) next.set(keep, [...(next.get(keep) || []), gone]);
    if (next.size || into.size) { into = next; tell(); }
  }
  return { max: TAG_MAX, of, set, ask, onChange(fn) { subs.add(fn); return () => subs.delete(fn); } };
}

/** 一句话里怎么叫一个人：写过备注就是「备注（真名）」 */
export const both = (tag, name) => (tag ? tag + '（' + name + '）' : name);
