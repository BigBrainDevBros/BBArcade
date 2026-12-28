/* 《长明》开锣 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, N = CM.net, G = CM.G, doc = root.document;
  function start() {
    const app = doc.getElementById('app');
    CM.boot(); UI.mountKit(app); UI.bindCombat(app); UI.showTitle();
    /* 账号在后头慢慢认，认到云端的存档，开场才会多出「继续」 */
    N.init().then(() => { if (!G.run && !doc.querySelector('#overlays .ov') && doc.querySelector('.title')) UI.showTitle(); }, () => {});
    /* 切走、关页面：随手存好。打到一半也行，存的是走过的每一步 */
    const keep = () => { if (G.run && !G.run.over) UI.save(true); };
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) keep(); else G.tick = Date.now(); });
    root.addEventListener('pagehide', keep);
  }
  const hot = root.claude && root.claude.hot;
  if (hot && typeof hot.ready === 'function') hot.ready(start); else if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(window);
