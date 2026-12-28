/* 首页游戏厅里《对枪》（FaceOff）的那台机器。加载顺序：hubart.js → hub-cozyville.js → 这个文件 → hub.js。
   做法和 hub-cozyville.js 一样，把自己放进 BB.moreGames：
   - 机柜：深蓝柜身，青、红两道斜杠从两边对着冲过来，在投币口后面撞上
   - 屏幕：游戏里的蓝方和红方面对面，背景是集装箱那张图；每隔几秒对开一枪
   - 介绍：一行字，三幅小画（单挑、五人队、僵尸），三种玩法
   画在 fo/ 里。蓝方、红方、队伍和背景是游戏自己的模型渲染出来的，招牌字用的是游戏自己的字体。 */
(function (root) {
  const BB = (root.BB = root.BB || {});
  const ART = 'bb/fo/';
  const bars = (a, b, c) =>
    `<path d="M25 628L128 508V544L56 628Z" fill="${a}"/><path d="M25 590L128 470V492L25 612Z" fill="${b}"/><path d="M76 628L128 567V584L90 628Z" fill="${c}"/>`;
  const chev = (x, y, c, d) => `<path d="M${x} ${y}l${11 * d} 11l${-11 * d} 11" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="miter"/>`;
  BB.cabThemes = Object.assign(BB.cabThemes || {}, {
    faceoff: {
      body: ['#26355f', '#18233f', '#0a101f'], edge: '#F2EBDC', trim: '#05080f', panel: ['#1b2744', '#0d1426'], lip: ['#2b3b66', '#131c33'], bezel: '#070b14', kick: '#0a101f', glow: '#2FE0CF',
      deco: () =>
        bars('#2FE0CF', '#1a8f8a', '#F2EBDC') + `<g transform="translate(360 0) scale(-1 1)">${bars('#E8553D', '#96301f', '#F2EBDC')}</g>` +
        chev(38, 478, '#2FE0CF', 1) + chev(52, 478, '#2FE0CF', 1) + chev(322, 478, '#E8553D', -1) + chev(308, 478, '#E8553D', -1) +
        /* 两侧各一道彩边：左青右红 */
        `<path d="M26 122V366" stroke="#2FE0CF" stroke-width="5" opacity=".9"/><path d="M334 122V366" stroke="#E8553D" stroke-width="5" opacity=".9"/>`,
    },
  });

  const mini = body => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">${body}</svg>`;
  BB.modeIcon = Object.assign(BB.modeIcon || {}, {
    duel: mini('<path d="M10.6 3.6A8.4 8.4 0 0 0 10.6 20.4Z"/><path d="M13.4 3.6A8.4 8.4 0 0 1 13.4 20.4Z" opacity=".62"/>'),
    squad: mini('<circle cx="12" cy="7" r="3.6"/><path d="M5.6 20.5C5.6 15.6 8 12.6 12 12.6S18.4 15.6 18.4 20.5Z"/><circle cx="4.6" cy="9.4" r="2.4" opacity=".62"/><circle cx="19.4" cy="9.4" r="2.4" opacity=".62"/><path d="M.8 18.6C.8 15 2.2 13 5.4 13C4.4 14.6 3.9 16.4 3.8 18.6ZM23.2 18.6C23.2 15 21.8 13 18.6 13C19.6 14.6 20.1 16.4 20.2 18.6Z" opacity=".62"/>'),
    undead: mini('<path fill-rule="evenodd" d="M12 2.4C6.6 2.4 3.4 6 3.4 10.6C3.4 13.6 4.8 15.6 6.8 16.8V20.6H9.4V18.6H10.9V20.6H13.1V18.6H14.6V20.6H17.2V16.8C19.2 15.6 20.6 13.6 20.6 10.6C20.6 6 17.4 2.4 12 2.4ZM8.3 9A2.3 2.3 0 1 0 8.31 9ZM15.7 9A2.3 2.3 0 1 0 15.71 9ZM12 13.2L10.8 15.6H13.2Z"/>'),
  });

  const pic = (file, w, h) => `<img src="${ART}${file}" alt="" width="${w}" height="${h}" loading="lazy" decoding="async">`;
  const spark = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 0L58 34L88 14L68 44L100 50L68 57L86 88L57 67L50 100L43 67L12 86L33 57L0 50L33 43L14 12L42 34Z" fill="#FFD166"/><path d="M50 26L55 43L72 38L60 50L72 63L55 57L50 74L45 57L28 63L40 50L28 38L45 43Z" fill="#FFFBE8"/></svg>';
  BB.moreGames = (BB.moreGames || []).concat([{
    id: 'faceoff', name: '对枪', brush: false, theme: 'faceoff',
    path: 'faceoff/', href: 'https://bbarcade.fun/faceoff/',
    picture: () => `<div class="fo-back"></div><div class="fo-cut"></div><div class="fo-man fo-blue">${pic('blue.webp', 432, 560)}</div><div class="fo-man fo-red">${pic('red.webp', 494, 560)}</div><i class="fo-line fo-l1"></i><i class="fo-line fo-l2"></i><div class="fo-hit">${spark}</div>`,
    sub: '真人对枪 · 先赢九回合',
    arts: [['', 'fo', pic('art-duel.webp', 320, 256)], ['', 'fo', pic('art-team.webp', 320, 256)], ['', 'fo', pic('art-zombie.svg', 320, 256)]],
    modes: [['duel', '单挑'], ['squad', '五对五'], ['undead', '打僵尸']],
  }]);
})(typeof window !== 'undefined' ? window : globalThis);
