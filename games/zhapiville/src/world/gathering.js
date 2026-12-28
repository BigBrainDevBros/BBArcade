/* 公共空间互动：坐在花架长椅、野餐桌、秋千、棋桌旁歇会儿，向小喷泉许愿，点亮灯柱，吹风车，赏花。
   如果附近 5 格（80 像素）内有其他真人邻居，会触发温暖的“一起”提示和庆祝火花，鼓励大家自然地聚在一起。 */

export const DECOR_ACTIONS = {
  arbor:    { label: '坐下来歇会儿', emote: 'emote_heart',   solo: '在花架长椅下吹了会儿风', group: '在花架下乘凉聊天', sit: true },
  picnic:   { label: '在野餐桌小聚', emote: 'emote_note',    solo: '在野餐桌边歇了歇脚', group: '在野餐桌边分享点心', sit: true },
  swing:    { label: '荡秋千',       emote: 'emote_exclaim', solo: '轻轻荡了会儿秋千', group: '轮流荡起了秋千', sit: true },
  chess:    { label: '下一盘棋',     emote: 'emote_exclaim', solo: '在棋桌旁摆了盘残局', group: '切磋了一盘好棋', sit: true },
  fountain: { label: '向喷泉许愿',   emote: 'emote_exclaim', solo: '向喷泉许了个小小的愿', group: '一起向喷泉许下了心愿' },
  lantern:  { label: '点亮灯柱',     emote: 'emote_heart',   solo: '擦亮了路边的灯柱', group: '一起把广场照得暖暖的' },
  windmill: { label: '吹吹风车',     emote: 'emote_note',    solo: '风车跟着风转了起来', group: '迎着风看风车转圈' },
  flowers:  { label: '赏花',         emote: 'emote_heart',   solo: '闻到了淡淡的花香', group: '在花坛边一起赏花' },
  topiary:  { label: '修剪绿树',     emote: 'emote_exclaim', solo: '顺手理了理树冠', group: '一起打理好了灌木' },
  statue:   { label: '瞻仰石雕',     emote: 'emote_exclaim', solo: '石雕静静守着广场', group: '在石雕前合了个影' },
  birdbath: { label: '喂小鸟',       emote: 'emote_note',    solo: '给鸟浴盆添了点清水', group: '一起听小鸟叽叽喳喳' },
};

export const QUICK_EMOTES = [
  ['emote_heart', '比个心'],
  ['emote_note', '哼首歌'],
  ['emote_exclaim', '鼓鼓掌'],
  ['emote_zzz', '打个盹'],
];
const NEAR_PX = 80;
const SEAT_OFFSETS = [[0, 7], [0, 10], [-12, 6], [12, 6]];

export function createGathering({ game, player, peers, spark, ui: fallbackUi, blocked, onEmote }) {
  let qIdx = 0;

  function nearestPeer(wx, wy) {
    if (!peers) return null;
    let best = null, bestD = NEAR_PX * NEAR_PX;
    for (const p of peers.values()) {
      const a = p && p.actor; if (!a) continue;
      const dx = a.x - wx, dy = a.y - wy, d = dx * dx + dy * dy;
      if (d <= bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function label(spot) {
    const def = spot && DECOR_ACTIONS[spot.decor];
    return def ? def.label : (spot && spot.spotName) || '看看';
  }

  function use(t) {
    const ui = (game && game.ui) || fallbackUi;
    const spot = t && t.spot;
    const def = (spot && DECOR_ACTIONS[spot.decor]) || { label: '看看', emote: 'emote_heart', solo: '在这里停了停脚步', group: '一起驻足欣赏' };
    if (def.sit && player) {
      for (const [ox, oy] of SEAT_OFFSETS) {
        const nx = t.wx + ox, ny = t.wy + oy;
        if (!blocked || !blocked(nx - 4, ny - 4, nx + 4, ny)) {
          player.x = nx;
          player.y = ny;
          break;
        }
      }
      player.dir = 'down';
      player.moving = false;
    }
    if (player) player.say(def.emote, 2.2);
    if (onEmote) onEmote();
    if (spark) spark(spot && spot.decor === 'fountain' ? 'water' : 'harvest', t.wx, t.wy - 8);
    if (game && game.sfx && game.sfx.play) game.sfx.play(def.sit ? 'plant' : 'open');
    const near = nearestPeer(t.wx, t.wy);
    const name = near && (near.name || (near.actor && near.actor.name) || '邻居');
    if (near) {
      if (spark) spark('harvest', t.wx, t.wy - 14);
      if (ui && ui.toast) ui.toast('和 ' + name + ' 一起' + def.group, 'good');
    } else {
      if (ui && ui.toast) ui.toast(def.solo, 'info');
    }
  }

  function quickEmote(idx) {
    const ui = (game && game.ui) || fallbackUi;
    const i = Number.isInteger(idx) ? ((idx % QUICK_EMOTES.length) + QUICK_EMOTES.length) % QUICK_EMOTES.length : qIdx++ % QUICK_EMOTES.length;
    const [em, msg] = QUICK_EMOTES[i];
    if (player) player.say(em, 1.8);
    if (onEmote) onEmote();
    if (game && game.sfx && game.sfx.play) game.sfx.play('open');
    if (ui && ui.toast) ui.toast(msg, 'info');
  }

  return { label, use, quickEmote };
}
