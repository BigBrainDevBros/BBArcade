/* 《长明》开锣 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, N = CM.net, G = CM.G, doc = root.document;
  async function start() {
    const app = doc.getElementById('app');
    const hasAuth = !!(root.BB && root.BB.auth && root.BB.auth.status !== 'off');
    /* 在 bbarcade.fun 上必须登录才能玩：登录页没加载出来就不开锣，不会漏成“不登录也能玩” */
    const onBB = /(^|\.)bbarcade\.fun$/i.test((root.location && root.location.hostname) || '');
    if (onBB && !CM.gate) { doc.getElementById('view').innerHTML = '<p style="position:absolute;inset:0;display:grid;place-items:center;font-size:1.3em;color:#efe4cb">登录页没加载出来，刷新一下再试。</p>'; return; }
    if ((hasAuth || onBB) && CM.gate) await CM.gate();
    CM.boot(); UI.mountKit(app); UI.bindCombat(app); UI.showTitle();
    if (root.BB && root.BB.eco && typeof root.BB.eco.report === 'function') {
      try { root.BB.eco.report('changming', 'play', 1); } catch (e) {}
    }
    /* 账号和云端存档，登录页里已经取好 */
    /* 切走、关页面：随手存好。打到一半也行，存的是走过的每一步 */
    const keep = () => { if (G.run && !G.run.over) UI.save(true); };
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) keep(); else G.tick = Date.now(); });
    root.addEventListener('pagehide', keep);
  }
  const hot = root.claude && root.claude.hot;
  if (hot && typeof hot.ready === 'function') hot.ready(start); else if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(window);
