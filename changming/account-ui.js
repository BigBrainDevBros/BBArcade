/* 重做版《长明》（cm3）在 bbarcade 上的账号界面：开场右下角的小牌、名帖里的账号和退出。登录和注册在进门的那一屏，见 gate.js。
   加载顺序：… hall.js → account-ui.js → gate.js → combat.js → main.js
   只用游戏自己的浮层和按钮样式。plug.mjs 在 screens.js、hall.js 里开了几个小口子（UI.bbXxx），这里把它们接上。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM && CM.ui, N = CM && CM.net;
  if (!UI || !N || N.backend !== 'bb' || !N.account) return;
  const A = N.account, ic = CM.assets.ic, { $, esc, btn } = UI;

  UI.bbChip = () => {
    const s = N.status, t = A.status !== 'in' || s === 'wait' ? '正在认人…' : s === 'cloud' ? '云端存档已连上' : '云端暂时连不上';
    return `<button class="chip ${s}" data-act="profile">${UI.sigil(N.profile.sigil)}<span><b>${esc(N.displayName())}</b><small>${t}</small></span></button>`;
  };
  const note = () => {
    const s = N.status, p = (k, t) => `<p class="note ${k}">${t}</p>`;
    if (A.status !== 'in' || s === 'wait') return p('', '正在连云端，稍等一下。');
    if (s === 'cloud') return p('ok', '<b>云端存档已连上。</b>换一台设备，用同一个用户名和密码登录就能接着演。');
    return p('warn', '<b>云端暂时连不上。</b>进度先记在这台设备上，网络好了会自己补存。');
  };

  /* ---------- 名帖 ---------- */
  let card = null;
  UI.bbProfile = () => {
    let g = N.profile.sigil, name = N.profile.name;
    const st = (i, v, l) => `<div>${ic(i)}<b>${v}</b><span>${l}</span></div>`;
    let naming = null; /* 正在改用户名时框里的字和提示 { v, err, busy } */
    const acct = () => naming ? `<div class="pf-acct">${ic('u_user')}<input id="pf-user" class="pf-user" maxlength="24" value="${esc(naming.v)}" aria-label="新的用户名" autocomplete="username" autocapitalize="off" spellcheck="false"><button class="pf-out" data-act="pf-rename"${naming.busy ? ' disabled' : ''}>${naming.busy ? '稍等…' : '改'}</button></div>
      <p class="note" role="alert">${esc(naming.err || '以后用新名字登录，密码和名帖都不变。')}</p>` : `<div class="pf-acct">${ic('u_user')}<b>${esc(A.name)}</b>${root.BB && root.BB.eco ? `<span class="pf-lv">Lv ${root.BB.eco.levelFromXp(root.BB.eco.state().profile.xp || 0).level}</span>` : ''}${A.rename ? '<button class="pf-out" data-act="pf-name-edit">改名</button>' : ''}<button class="pf-out" data-act="pf-out">退出</button></div>`;
    const html = () => { const p = N.profile; return UI.sheet({ cls: 'mid profile', title: '名帖', x: true, body: `${acct()}
      <div class="pf-top">${UI.sigil(g)}<label>艺名<input id="pf-name" maxlength="24" value="${esc(name)}" placeholder="${esc(N.cleanName(A.name) || '无名氏')}" autocomplete="off"></label></div>
      <div class="sigils" role="group" aria-label="印记">${N.SIGILS.map(x => `<button data-act="sig" data-g="${x}" class="${x === g ? 'on' : ''}" aria-pressed="${x === g}">${x}</button>`).join('')}</div>
      <div class="stats">${st('n_you', p.runs, '演过')}${st('n_boss', p.wins, '演到底')}${st('u_rank', p.best, '最高分')}${st('s_everlamp', p.bestAsc > 0 ? p.bestAsc : '无', '赢过的进阶')}</div>${note()}`,
      foot: `<button class="btn enter" data-act="pf-save">${ic('u_check')}<span>记下</span></button>` }); };
    const el = (card = UI.openOv(html(), { onClose() { if (card === el) card = null; } }));
    el._again = () => { const i = $('#pf-name', el); if (i) name = i.value; const u = $('#pf-user', el); if (u && naming) naming.v = u.value; UI.redraw(el, html()); };
    el._acts = {
      sig(b) { g = b.dataset.g; el._again(); },
      'pf-save'() { const q = N.profile; q.name = N.cleanName($('#pf-name', el).value); q.sigil = g; N.saveProfile(); UI.closeOv(el); UI.toast('记下了'); },
      'pf-name-edit'() { naming = { v: A.name, err: '', busy: false }; el._again(); const i = $('#pf-user', el); if (i) { i.focus(); i.select(); } },
      async 'pf-rename'() {
        const v = $('#pf-user', el).value.trim(); if (naming.busy) return;
        if (v === A.name) { naming = null; el._again(); return; }
        const me = naming; me.busy = true; me.err = ''; el._again();
        const r = await A.rename(v); if (naming !== me) return;
        me.busy = false;
        if (r.ok) { naming = null; N.saveProfile(); UI.toast('改好了，以后用新名字登录'); } else me.err = r.error;
        if (card === el) el._again();
      },
      async 'pf-out'(b) {
        if (!(await UI.confirmBox('退出账号', '进度都在云端，下次登录就回来。这台设备上不再留着。', '退出', '留着'))) return;
        b.disabled = true;
        let r = await N.signOut();
        if (r && r.unsynced) {
          if (!(await UI.confirmBox('云端现在连不上', '最新的进度没能存上去。现在退出，还没存上去的那部分就没了。', '照样退出', '先不退'))) { b.disabled = false; return; }
          r = await N.signOut(true);
        }
        UI.closeOv(el); /* 退出以后，gate.js 会带回登录页 */
      },
    };
  };
  N.on(type => { if (type === 'net' && card && card.isConnected) card._again(); });

  /* ---------- 开场右下角：回首页；对台戏大厅里的那句提示 ---------- */
  UI.bbFoot = () => {
    const onBB = (root.BB && root.BB.auth) || /(^|\.)bbarcade\.fun$/i.test((root.location && root.location.hostname) || '');
    return `<a class="ib" href="${onBB ? '../' : 'https://bbarcade.fun/changming/'}" aria-label="回 Big Brain Arcade 游戏厅" data-tip="txt|Big Brain Arcade|回游戏厅。">${ic('u_home')}</a>`;
  };
  UI.bbRaceNote = () => '<p class="note">把暗号发给朋友，对方打开这一页、登录以后填同一个暗号就能进班。</p>';
})(typeof window !== 'undefined' ? window : globalThis);
