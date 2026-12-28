/* 首页游戏厅里《刃影》（BladeShadow）的那台机器。加载顺序：hubart.js → hub-cozyville.js → 这个文件 → hub.js。 */
(function (root) {
  const BB = (root.BB = root.BB || {});

  BB.cabThemes = Object.assign(BB.cabThemes || {}, {
    bladeshadow: {
      body: ['#222c44', '#141a2b', '#0b0e18'], edge: '#e0b35a', trim: '#0d101b',
      panel: ['#1b2338', '#101524'], lip: ['#344160', '#1d263b'], bezel: '#0b0e18', kick: '#121829', glow: '#e0b35a',
      deco: () =>
        `<g fill="none" stroke="#e0b35a" stroke-opacity=".35" stroke-width="2" stroke-linecap="round">` +
        `<path d="M54 574L92 536M92 574L54 536"/><path d="M268 574L306 536M306 574L268 536"/></g>`,
    },
  });

  const mini = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">${body}</svg>`;
  BB.modeIcon = Object.assign(BB.modeIcon || {}, {
    duel: mini('<path d="M19.5 3.5L9 14l-2-2 10.5-10.5 2 2zM6 15l3 3-4.5 2.5L6 15z"/>'),
    online: mini('<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 12h16M12 4a12 12 0 0 1 0 16M12 4a12 12 0 0 0 0 16" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
    armory: mini('<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" fill="none" stroke="currentColor" stroke-width="2"/>'),
  });

  BB.moreGames = (BB.moreGames || []).concat([{
    id: 'bladeshadow', name: '刃影', brush: true, theme: 'bladeshadow',
    path: 'bladeshadow/', href: 'https://bbarcade.fun/bladeshadow/',
    picture: () => `<div class="bs-scene"><div class="bs-moon"></div><div class="bs-blade"></div></div>`,
    sub: '水墨武侠格斗 · 回滚联机、排位赛季与武库',
    arts: [['', 'bs', '<span class="bs-tag">1v1</span>'], ['', 'bs', '<span class="bs-tag">联机</span>'], ['', 'bs', '<span class="bs-tag">武库</span>']],
    modes: [['duel', '习武对战'], ['online', '回滚联机'], ['armory', '武库赛季']],
  }]);
})(typeof window !== 'undefined' ? window : globalThis);
