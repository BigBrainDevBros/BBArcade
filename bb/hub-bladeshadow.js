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

  const scene = () =>
    `<div class="bs-scene" aria-hidden="true">` +
      `<svg class="bs-art" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">` +
        `<defs>` +
          `<radialGradient id="bsSky" cx="72%" cy="28%" r="78%">` +
            `<stop offset="0%" stop-color="#2c3a5c"/>` +
            `<stop offset="52%" stop-color="#141b2e"/>` +
            `<stop offset="100%" stop-color="#070a12"/>` +
          `</radialGradient>` +
          `<radialGradient id="bsMoonGlow" cx="50%" cy="50%" r="50%">` +
            `<stop offset="0%" stop-color="#fff5d6" stop-opacity="0.95"/>` +
            `<stop offset="38%" stop-color="#e0b35a" stop-opacity="0.55"/>` +
            `<stop offset="100%" stop-color="#e0b35a" stop-opacity="0"/>` +
          `</radialGradient>` +
          `<linearGradient id="bsSlash" x1="0%" y1="100%" x2="100%" y2="0%">` +
            `<stop offset="0%" stop-color="#efe8d8" stop-opacity="0"/>` +
            `<stop offset="42%" stop-color="#efe8d8" stop-opacity="0.95"/>` +
            `<stop offset="78%" stop-color="#e0b35a" stop-opacity="0.9"/>` +
            `<stop offset="100%" stop-color="#ffd98a" stop-opacity="0"/>` +
          `</linearGradient>` +
        `</defs>` +
        `<rect width="320" height="200" fill="url(#bsSky)"/>` +
        `<circle cx="232" cy="58" r="56" fill="url(#bsMoonGlow)"/>` +
        `<circle cx="232" cy="58" r="24" fill="#f7eed3" opacity="0.94"/>` +
        `<path d="M0 132 L48 92 L92 122 L152 78 L208 118 L266 86 L320 116 L320 200 L0 200 Z" fill="#101728" opacity="0.88"/>` +
        `<path d="M0 154 L66 126 L124 146 L186 112 L248 142 L320 120 L320 200 L0 200 Z" fill="#0b101d"/>` +
        `<ellipse class="bs-mist" cx="140" cy="148" rx="180" ry="18" fill="#8ea4cf" opacity="0.08"/>` +
        `<g class="bs-hero" fill="#05070d">` +
          `<path d="M98 158 C100 140 108 128 120 123 C124 114 134 112 138 120 C142 126 138 134 132 138 L150 152 L168 176 L152 178 L136 160 L124 178 L108 178 L112 162 Z"/>` +
          `<path d="M94 128 L128 120 L134 124 L98 136 Z" fill="#1a243d" opacity="0.9"/>` +
          `<path d="M126 128 C102 122 86 134 68 146 C84 142 104 138 122 138 Z" fill="#b83b3b" opacity="0.85"/>` +
        `</g>` +
        `<path class="bs-arc" d="M58 154 Q170 96 268 42" fill="none" stroke="url(#bsSlash)" stroke-width="4" stroke-linecap="round"/>` +
        `<path class="bs-arc bs-arc-2" d="M72 158 Q174 108 258 54" fill="none" stroke="#fff3c9" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>` +
        `<g fill="#f6c7a8" opacity="0.7">` +
          `<circle cx="64" cy="48" r="1.8"/><circle cx="118" cy="34" r="1.3"/><circle cx="192" cy="96" r="1.6"/>` +
          `<circle cx="282" cy="108" r="1.5"/><circle cx="42" cy="112" r="1.2"/>` +
        `</g>` +
      `</svg>` +
      `<div class="bs-vignette"></div>` +
    `</div>`;

  const artBadge = (icon, label) =>
    `<span class="bs-tag">${mini(icon)}<b>${label}</b></span>`;

  BB.moreGames = (BB.moreGames || []).concat([{
    id: 'bladeshadow', name: '刃影', brush: true, theme: 'bladeshadow',
    path: 'bladeshadow/', href: 'https://bbarcade.fun/bladeshadow/',
    picture: scene,
    sub: '水墨武侠格斗 · 回滚联机、排位赛季与武库',
    arts: [
      ['', 'bs', artBadge('<path d="M19.5 3.5L9 14l-2-2 10.5-10.5 2 2zM6 15l3 3-4.5 2.5L6 15z"/>', '1v1 决斗')],
      ['', 'bs', artBadge('<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 12h16M12 4a12 12 0 0 1 0 16M12 4a12 12 0 0 0 0 16" fill="none" stroke="currentColor" stroke-width="1.6"/>', '回滚联机')],
      ['', 'bs', artBadge('<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" fill="none" stroke="currentColor" stroke-width="2"/>', '武库赛季')],
    ],
    modes: [['duel', '习武对战'], ['online', '回滚联机'], ['armory', '武库赛季']],
  }]);
})(typeof window !== 'undefined' ? window : globalThis);
