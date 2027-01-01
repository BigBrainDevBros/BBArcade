/* 重做版《长明》（cm3）在 bbarcade 上的进门处：必须登录才能玩。和线上旧版的 site-kit/changming/gate.js 是同一套规矩，
   画面换成重做版自己的：背景就是开场那张灯阁图，登录框是断线吊下来的一张戏帖。样式在旁边的 gate.css。
   加载顺序：… hall.js → account-ui.js → gate.js → combat.js → main.js
   main.js 开锣前先等 CM.gate()，它只在“登录好了，而且这个账号的云端存档取回来了”之后兑现；在那之前游戏的按钮、键盘一样都没接上。
   - 已经登录（在首页或别的游戏里登过）：不出现登录页，取到存档直接开场。
   - 没登录：整屏登录页，没有“先玩玩看”的口子。这台设备上有以前没登录时留下的进度，会写明“一起带进账号”。
   - 云端存档取不到：停在这里，可以再试，网络回来也会自己再试。不先放进去，是怕新开的一局盖掉云端那局没演完的。
   - 没登录时留下的局和账号里的局都没演完：不用挑，saves.js 把它们都挂在「开始」里。
   - 开演以后退出登录（在这里、在首页、在别的标签页都算）：把这一局收好，回到登录页。 */
(function (root) {
  'use strict';
  const CM = (root.CM = root.CM || {}), doc = root.document;
  const UI = CM.ui, N = CM.net, G = CM.G, A = (root.BB && root.BB.auth) || null, art = CM.assets;
  const KEY = 'bb.auth';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const hasToken = () => { try { return !!root.localStorage.getItem(KEY); } catch (e) { return false; } };
  CM.reload = CM.reload || (() => root.location.reload());

  /* ---------- 图：都用游戏自己的 ---------- */
  const IC = { who: art.ic('u_user'), lock: art.ic('u_lock'), tick: art.ic('u_check'), home: art.ic('u_home') };
  const lamp = `<img src="${art.ui('lamp')}" alt="" draggable="false">`;
  const stroke = '<svg class="g-stroke" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M1 5.6C18 2.4 46 1.4 99 3.4C80 4.6 66 5.6 52 8.2C34 9.6 14 9 1 5.6Z"/></svg>';

  /* ---------- 台子和戏帖 ---------- */
  let gate = null, paper = null;
  function stage() {
    if (gate) return;
    const app = doc.getElementById('app');
    UI.setScene('title');
    gate = doc.createElement('section');
    gate.className = 'gate'; gate.setAttribute('aria-label', '登录《长明》');
    gate.innerHTML = `<h1 class="g-name"><img src="${art.ui('title')}" alt="长明"></h1>
      <div class="t-embers" aria-hidden="true">${Array.from({ length: 14 }, (x, i) => `<i style="--i:${i}"></i>`).join('')}</div>
      <div class="g-hang">
        <svg class="g-cord" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M9 0C12 34 6 66 9 100M91 0C88 30 94 70 91 100"/></svg>
        <div class="g-sheet"><div class="g-paper" id="g-paper"></div></div>
      </div>
      <a class="ib g-home" href="${((root.BB && root.BB.auth) || /(^|\.)bbarcade\.fun$/i.test((root.location && root.location.hostname) || '')) ? '../' : 'https://bbarcade.fun/changming/'}" aria-label="回 Big Brain Arcade 游戏厅" title="Big Brain Arcade">${IC.home}</a>`;
    app.appendChild(gate);
    paper = gate.querySelector('#g-paper');
    app.classList.add('gated');
  }
  function show(cls, html) { stage(); paper.className = 'g-paper ' + cls; paper.innerHTML = html; }
  const $ = q => paper.querySelector(q);
  function lift() { /* 收轴，露出戏台 */
    doc.getElementById('app').classList.remove('gated');
    if (!gate) return;
    const g = gate; gate = paper = null;
    g.classList.add('out'); g.setAttribute('aria-hidden', 'true'); g.inert = true;
    setTimeout(() => g.remove(), 520);
  }

  /* ---------- 等一等 ---------- */
  const showWait = text => show('is-wait', `<div class="g-flame">${lamp}</div><p class="g-say" role="status">${text}</p>`);
  /* 过一会儿还没好才出声，免得已经登录的人每次都看到一闪 */
  function soon(text, p) { let done = false; p.then(() => { done = true; }, () => { done = true; }); return Promise.race([p, wait(500)]).then(() => { if (!done) showWait(text); return p; }); }

  /* ---------- 一句话加按钮 ---------- */
  function showStop(title, text, yes, no) {
    return new Promise(res => {
      show('is-stop', `<h2 class="g-h">${title}</h2><p class="g-text">${text}</p><button type="button" class="btn g-go" data-g="yes"><span>${yes}</span></button>${no ? `<button type="button" class="g-alt" data-g="no">${no}</button>` : ''}`);
      const off = [];
      const end = v => { off.forEach(f => f()); res(v); };
      $('[data-g="yes"]').addEventListener('click', () => end('yes'));
      if (no) $('[data-g="no"]').addEventListener('click', () => end('no'));
      const again = () => end('yes'); /* 网络回来、或者过了 20 秒，自己再试一次 */
      root.addEventListener('online', again); off.push(() => root.removeEventListener('online', again));
      const t = setInterval(() => { if (!doc.hidden) again(); }, 20000); off.push(() => clearInterval(t));
      if (A) off.push(A.on(() => { if (A.status !== 'in') end('yes'); }));
    });
  }

  /* ---------- 登录 / 注册 ---------- */
  function carried() {
    const g = N && N.guestProgress ? N.guestProgress() : null; if (!g) return '';
    const bits = []; if (g.open) bits.push(g.open > 1 ? `没演完的 ${g.open} 局` : '没演完的一局'); if (g.best) bits.push('最高 ' + g.best + ' 分');
    return `<div class="g-carry"><i>${lamp}</i><p><b>这台设备上的进度<wbr>一起带进账号</b>${bits.length ? `<small>${bits.join('，')}</small>` : ''}</p></div>`;
  }
  const say = r => /先不登录/.test(r.error || '') ? '连不上账号服务器，看看网络再试' : r.error || '出了点问题，再试一次';
  function showSign() {
    return new Promise(res => {
      let tab = N.guestProgress && N.guestProgress() ? 'up' : 'in', busy = false;
      const keep = { name: '', pass: '' };
      const off = A.on(() => { if (A.status === 'in' && !busy) end(); }); /* 在别的标签页登录了 */
      const end = () => { off(); res(); };
      const draw = () => {
        const up = tab === 'up';
        show('is-sign', `
          <div class="g-tabs" role="tablist">
            <button type="button" role="tab" data-t="in" aria-selected="${!up}">登录${stroke}</button>
            <button type="button" role="tab" data-t="up" aria-selected="${up}">注册${stroke}</button>
          </div>
          <form id="g-form" novalidate>
            <label class="g-field">${IC.who}<input id="g-name" name="username" type="text" maxlength="24" autocomplete="username" autocapitalize="off" spellcheck="false" aria-label="用户名" placeholder="${up ? '起个用户名' : '用户名'}"></label>
            <label class="g-field">${IC.lock}<input id="g-pass" name="password" type="password" maxlength="72" autocomplete="${up ? 'new-password' : 'current-password'}" aria-label="密码" placeholder="${up ? '密码，至少 6 位' : '密码'}"></label>
            ${up ? `<label class="g-field">${IC.tick}<input id="g-again" name="password2" type="password" maxlength="72" autocomplete="new-password" aria-label="再输一次密码" placeholder="再输一次密码"></label>` : ''}
            <p class="g-err" id="g-err" role="alert"></p>
            <button type="submit" class="btn g-go" id="g-go"><span>${up ? '注册' : '登录'}</span></button>
          </form>
          ${carried()}
          <p class="g-foot">${up ? '密码找不回来，请记牢。' : '在 FaceOff 注册过的，直接登录。'}</p>`);
        const name = $('#g-name'), pass = $('#g-pass'), again = $('#g-again'), err = $('#g-err'), go = $('#g-go');
        name.value = keep.name; pass.value = keep.pass;
        const fail = (t, el) => { err.textContent = t; if (el) { try { el.focus(); } catch (e) { /* 不要紧 */ } } };
        [name, pass, again].forEach(i => i && i.addEventListener('input', () => { err.textContent = ''; keep.name = name.value; keep.pass = pass.value; }));
        paper.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { if (busy || b.dataset.t === tab) return; keep.name = name.value; keep.pass = pass.value; tab = b.dataset.t; draw(); }));
        $('#g-form').addEventListener('submit', async ev => {
          ev.preventDefault(); if (busy) return;
          const n = name.value.trim(), p = pass.value;
          if (!n) return fail('先填用户名', name);
          if (up) { const bad = A.nameError(n); if (bad) return fail(bad, name); }
          if (!p) return fail('密码还没填', pass);
          if (up && p.length < 6) return fail('密码至少 6 位', pass);
          if (up && p !== again.value) return fail('两次输入的密码不一样', again);
          busy = true; go.disabled = true; go.classList.add('busy'); err.textContent = '';
          let r; try { r = await (up ? A.signUp(n, p) : A.signIn(n, p)); } catch (e) { r = { ok: false }; }
          busy = false;
          if (r.ok || A.status === 'in') return end();
          go.disabled = false; go.classList.remove('busy'); fail(say(r), r.code === 'invalid_credentials' ? pass : null);
        });
        const isTouch = (root.BB && root.BB.env && typeof root.BB.env.isTouch === 'function')
          ? root.BB.env.isTouch()
          : !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
        if (!isTouch) { try { name.focus({ preventScroll: true }); } catch (e) { /* 不要紧 */ } }
      };
      draw();
    });
  }

  /* ---------- 开演以后盯着登录状态 ---------- */
  function watch(uid) {
    const had = hasToken();
    let gone = false;
    const bye = async () => {
      if (gone) return; gone = true;
      /* 在别处退出的：这一局先存在这台设备上，net-bb.js 会替这个账号收起来，下次登录放回去 */
      if (!N.leaving) { try { if (G.run && !G.run.over && !G.busy) UI.save(false); } catch (e) { /* 存过的那份还在 */ } }
      if (CM.race && CM.race.cur) { try { CM.race.leave(); } catch (e) { /* 已经断了 */ } }
      UI.closeAll(); showWait('回到登录页');
      await Promise.race([N.settled(), wait(1500)]);
      CM.store.set = () => {}; /* 页面关掉前的最后一次自动存档不能再写，不然会变成“没有主人的进度” */
      CM.reload();
    };
    A.on(() => { if (!A.user || A.user.id !== uid) bye(); });
    const look = () => { if (had && !hasToken()) bye(); };
    root.addEventListener('storage', ev => { if (ev.key === KEY || ev.key === null) look(); });
    root.addEventListener('pageshow', look); /* 按“后退”回到这一页 */
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) look(); });
  }

  /* 换了新版以后，开着没关的页面在开场那一屏自己换过来；正在演、正在看面板时不动。最多一分钟问一次 */
  function fresh() {
    const stamp = t => (t.match(/[\w-]+\.(?:js|css)\?v=\w+/g) || []).join(), mine = stamp(doc.documentElement.innerHTML); let last = Date.now();
    if (!mine || !root.fetch) return;
    doc.addEventListener('visibilitychange', async () => {
      if (doc.hidden || Date.now() - last < 60000) return; last = Date.now();
      try {
        const r = await root.fetch('./', { cache: 'no-store' }), now = r.ok ? stamp(await r.text()) : '';
        if (now && now !== mine && !G.run && !(CM.race && CM.race.cur) && doc.querySelector('#view .title') && !doc.querySelector('#overlays .ov')) CM.reload();
      } catch (e) { /* 没网，下次再看 */ }
    });
  }

  /* ---------- 进门 ---------- */
  let opened = null;
  CM.gate = () => opened || (opened = (async () => {
    /* 账号文件没加载出来，或者游戏没接上账号：不放行，只能重来 */
    if (!A || !N || A.status === 'off' || N.backend !== 'bb' || !CM.saves) { for (;;) { await showStop('账号没连上', '登录要用的东西没加载出来。看看网络，再试一次。', '再试一次'); CM.reload(); await wait(3000); } }
    for (;;) {
      if (A.status === 'wait') await soon('正在认人', A.ready);
      if (!N.begun) N.init(); /* 账号认得太快，net-bb.js 还没来得及听到 */
      if (A.status !== 'in') await soon('正在认人', Promise.race([N.settled(), wait(3000)])); /* 先把上一个账号留下的进度收好，登录页才知道有哪些要带进去 */
      if (A.status !== 'in') { await showSign(); showWait('正在取你的存档'); }
      const uid = A.user && A.user.id;
      await soon('正在取你的存档', N.settled());
      if (A.status !== 'in' || A.user.id !== uid) continue;
      if (N.status !== 'cloud') { /* 刚才没取到，或者还没取过 */
        await soon('正在取你的存档', N.init());
        if (A.status !== 'in' || A.user.id !== uid) continue;
      }
      if (N.status !== 'cloud') {
        const v = await showStop('存档没取到', '账号没问题，只是现在连不上云端。网络好了会自己再试。', '再试一次', '换个账号');
        if (v === 'no') await A.signOut();
        if (A.status === 'in') showWait('正在取你的存档');
        continue;
      }
      watch(uid); fresh(); lift();
      return;
    }
  })());
})(typeof window !== 'undefined' ? window : globalThis);
