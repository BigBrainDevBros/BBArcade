/* 交情在世界里的样子：互相打招呼（两个人都冒了小心）就一起蹦一下，记进今天那一格；熟人头顶的名字旁边多一颗小心。
   两边各看各的：我最近 20 秒冒过小心、TA 也冒过、现在站得近，就算数，所以两边的账一样。数字在 net/ties.js。 */
import { KIND } from '../net/ties.js';
const HEART = 'emote_heart', BOTH_S = 20, AGAIN_S = 12, NEAR = 72, HOP_S = 0.62;

export function createTies({ game, player, peers, time, spark }) {
  const F = () => (game.backend && game.backend.folk) || null, heartAt = new Map(), hiAt = new Map(), hopAt = new Map(), lvs = new Map();
  let mine = -1e9, seenN = player.emoteN;
  const meet = (uid) => {
    const p = peers.get(uid), a = p && p.actor, t = time(); if (!a) return;
    if (t - mine > BOTH_S || t - (heartAt.get(uid) ?? -1e9) > BOTH_S || t - (hiAt.get(uid) ?? -1e9) < AGAIN_S || Math.hypot(a.x - player.x, a.y - player.y) > NEAR) return;
    hiAt.set(uid, t); hopAt.set(a, t); hopAt.set(player, t); mine = -1e9; heartAt.delete(uid);
    for (const o of [a, player]) spark('harvest', o.x, o.y - 34);
    spark('harvest', (a.x + player.x) / 2, (a.y + player.y) / 2 - 22);
    game.sfx.play('hello');
    const f = F(); if (f && f.met) f.met(uid, KIND.hello, game.now());
  };
  return {
    /** 对方头顶冒了一个表情 */
    said(uid, emote) { if (emote === HEART) { heartAt.set(uid, time()); meet(uid); } },
    update() {
      if (player.emoteN !== seenN) { seenN = player.emoteN; if (player.emote === HEART) { mine = time(); for (const uid of heartAt.keys()) meet(uid); } }
    },
    /** 蹦起来多高 */
    hop(a) { const t0 = hopAt.get(a); if (t0 === undefined) return 0; const k = (time() - t0) / HOP_S; if (k >= 1 || k < 0) { hopAt.delete(a); return 0; } return Math.round(Math.abs(Math.sin(k * Math.PI * 2)) * (k < 0.5 ? 6 : 3)); },
    /** 名字牌用的样式：熟人以上才有小心 */
    cls(uid) {
      const t = time(); let c = lvs.get(uid);
      if (!c || t - c.t > 2) { const f = F(), v = f && f.tie ? f.tie(uid) : null; lvs.set(uid, c = { t, s: v && v.lv > 1 ? ' tie' + v.lv : '' }); }
      return c.s;
    },
    gone(uid) { heartAt.delete(uid); lvs.delete(uid); },
  };
}
