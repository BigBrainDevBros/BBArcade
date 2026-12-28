/* 《长明》存档的画面：「开始」点开的那一屏（几幅挂轴，一幅是一局），顶栏的「回开场」，
   还有同一局在别的设备上演到前面去了的时候，把这边接过去。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, G = CM.G, A = CM.assets, S = CM.saves, store = CM.store, ic = A.ic;
  const { $, esc, sfx, btn, openOv, closeOv, redraw } = UI;
  const actOf = UI.actOf;

  /* 什么时候演的：刚才、今天、昨天、几月几号 */
  const two = n => String(n).padStart(2, '0');
  const whenText = at => {
    if (!at) return ''; const d = new Date(at), now = new Date(), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), gap = Math.round((day(now) - day(d)) / 864e5), hm = `${d.getHours()}:${two(d.getMinutes())}`;
    if (now - d < 12e4) return '刚才'; return gap <= 0 ? `今天 ${hm}` : gap === 1 ? `昨天 ${hm}` : `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  };
  /* 一句话说清演到哪儿 */
  const where = r => (r.mode && r.mode !== 'solo' ? UI.modeOf(r).name : `${actOf(r).name}第 ${(r.path || []).length || 1} 步`) + (r.node && r.node.log ? '，打到一半' : '');
  const solo1 = UI.where; UI.where = r => (r.mode && r.mode !== 'solo' ? where(r) : solo1(r));   // 「继续」底下那句：每日这类玩法只说名字

  /* ---------- 一幅挂轴 ---------- */
  const RIP = '<svg class="sv-rip" viewBox="0 0 38 130" preserveAspectRatio="none" aria-hidden="true"><path fill="#f0e4c8" d="M20 0 14 17 22 33 12 52 23 70 14 88 21 108 16 130 25 130 30 109 22 88 31 69 20 52 30 34 22 17 27 0Z"/></svg>';
  const lamps = r => `<span class="sv-act" role="img" aria-label="第 ${r.act + 1} 折，共 ${r.len} 折">${Array.from({ length: r.len }, (x, i) => `<img src="${A.ui(i <= r.act ? 'lan1' : 'lan0')}" alt="" class="${i === r.act ? 'on' : ''}">`).join('')}</span>`;
  const roll = (n, cls, label, inner) => `<li class="sv-roll ${cls}" style="--n:${n}" aria-label="${label}"><i class="sv-cord" aria-hidden="true"></i><i class="sv-nail" aria-hidden="true"></i><i class="sv-rod" aria-hidden="true"></i><div class="sv-paper">${inner}</div><i class="sv-rod" aria-hidden="true"></i></li>`;
  function full(x, ask) {
    const r = x.run, act = actOf(r), hp = Math.max(0, Math.min(100, r.hp / r.maxHp * 100)), n = `data-n="${x.slot}"`;
    return roll(x.slot, 'sv-on' + (ask ? ' sv-asking' : ''), `${act.sub} ${act.name}`, `
      <button class="sv-pic" data-act="sv-go" ${n} aria-label="继续${act.name}" style="background-image:url(${A.scene(act.scene)})"><img class="sv-hero" src="${A.fig('hero')}" alt="">${r.asc ? UI.ascBadge(r.asc) : ''}</button>
      <button class="x sv-del" data-act="sv-del" ${n} aria-label="撕掉这一局" data-tip="txt|撕掉|这一局就不要了，位子空出来。">${ic('u_trash')}</button>
      <div class="sv-t"><b>${act.name}</b>${lamps(r)}<small>${act.sub} 第 ${(r.path || []).length || 1} 步${r.node && r.node.log ? '，打到一半' : ''}</small></div>
      <div class="sv-hp" role="img" aria-label="生命 ${r.hp}，满 ${r.maxHp}">${ic('u_hp')}<span><i style="width:${hp.toFixed(0)}%"></i></span><b>${r.hp}</b></div>
      <div class="sv-n"><span>${ic('u_gold')}${r.gold}</span><span>${ic('u_deck')}${r.deck.length + (r.spare || []).length}</span><span>${ic('u_relic')}${r.relics.length}</span></div>
      ${ask ? RIP + `<p class="sv-ask" role="alert">撕了就找不回来了</p><div class="sv-b two">${btn('sv-no', '留着', { k: 'pale' })}${btn('sv-yes', '撕掉', { attr: n })}</div>`
      : `<p class="sv-when">${whenText(x.at)}${x.from === 'cloud' ? '，在别的设备上' : ''}</p><div class="sv-b">${btn('sv-go', '继续', { attr: n })}</div>`}`);
  }
  const empty = x => roll(x.slot, 'sv-none', '空位', `<button class="sv-new" data-act="sv-new" data-n="${x.slot}"><span class="sv-lamp" aria-hidden="true"><img src="${A.ui('lamp0')}" alt=""><img class="lit" src="${A.ui('lamp')}" alt=""></span><b>开新戏</b></button>`);

  let open = null;
  UI.showSlots = () => {
    if (!S.list().some(x => x.run)) return void UI.newGame(1);   // 一局都没有，不用挑，直接开戏
    let ask = 0;
    const html = () => { const l = S.list(), room = l.some(x => !x.run);
      return `<section class="sheet sv${l.length > S.SLOTS ? ' many' : ''}" role="dialog" aria-modal="true" aria-label="开始" tabindex="-1"><button class="x" data-act="close" aria-label="关上">${ic('u_close')}</button>
        <ul class="sv-row">${l.map(x => (x.run ? full(x, ask === x.slot) : empty(x))).join('')}</ul>${room ? '' : `<p class="sv-full">${ic('u_trash')}位子满了，撕掉一局才能开新的</p>`}</section>`; };
    const el = openOv(html(), { onClose() { open = null; } }), draw = () => { redraw(el, html()); UI.hideTip(); };
    const at = b => S.list().find(x => x.slot === +b.dataset.n);
    open = { el, draw() { ask = 0; draw(); } };
    el._acts = {
      'sv-go'(b) { const x = at(b); if (!x || !x.run) return draw(); closeOv(el, true); open = null; UI.resumeRun(x.run); },
      'sv-new'(b) { UI.newGame(+b.dataset.n); },                 // 挑灯时点了「再想想」，还回到这一屏
      'sv-del'(b) { ask = +b.dataset.n; sfx('click'); draw(); const no = $('[data-act="sv-no"]', el); if (no) no.focus(); },
      'sv-no'() { ask = 0; draw(); },
      'sv-yes'(b) { const x = at(b); ask = 0; if (x && x.run) S.drop(x.run); sfx('burn'); draw(); },
    };
    return el;
  };

  /* ---------- 这一局在别处演到前面去了 ---------- */
  let asking = false;
  async function moved() {
    if (asking || !G.run || G.run.over || !G.run.sid) return; asking = true; const sid = G.run.sid;
    while (G.busy && G.run && G.run.sid === sid) await new Promise(r => setTimeout(r, 60));
    if (!G.run || G.run.sid !== sid || G.run.over) { asking = false; return; }
    const at = S.find(sid); UI.combatOff(); G.combat = null;
    const el = openOv(UI.sheet({ cls: 'small', title: at ? '那边演到前面去了' : '这一局已经散场', body: `<p class="say">${at ? `这一局在别处演到了${esc(where(at))}。` : '在别处演完了，或者撕掉了。'}</p>`, foot: btn('sv-ok', at ? '从那儿接着演' : '回开场', { icon: at ? 'n_you' : 'u_home' }) }), { lock: true });
    el._acts = { 'sv-ok'() { asking = false; closeOv(el, true); G.run = null; const r = S.find(sid); if (r) UI.resumeRun(r); else UI.showTitle(); } };
  }
  S.on(type => {
    if (type === 'moved') return void moved();
    if (type === 'late') return chip();
    if (G.run) { if (!G.run.over && S.behind(G.run)) moved(); return; }
    if (open && open.el.parentNode) return open.draw();
    if ($('.title') && !$('#overlays .ov')) UI.showTitle();
  });

  /* ---------- 开场上的两句话 ---------- */
  /* 云端一时写不进去：小牌上照实说 */
  function chip() { const box = $('#chipbox'); if (!box || !$('.title')) return; box.innerHTML = UI.chipHTML(); const s = $('small', box); if (S.late && s) s.textContent = '没连上，先存在这台设备'; }
  /* 旧版没演完的那局演不下去，收在一边没有删；只说一次 */
  function oldNote() {
    if (!S.old || store.get('oldTold')) return; const t = $('.title'); if (!t || $('.sv-old', t)) return;
    t.insertAdjacentHTML('beforeend', `<div class="sv-old" role="status">${ic('u_boxdeck')}<span>旧版没演完的那局接不上新戏，先收着了。</span><button class="x" data-act="sv-told" aria-label="知道了">${ic('u_close')}</button></div>`);
  }
  UI.ACT['sv-told'] = b => { store.set('oldTold', 1); b.closest('.sv-old').remove(); };
  UI.on('title', () => { chip(); oldNote(); }); UI.on('net', chip);
})(typeof window !== 'undefined' ? window : globalThis);
