/* 《长明》戏台口的几间屋：牌组、戏谱、设置、名帖、英雄榜。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, G = CM.G, A = CM.assets, C = CM.CARDS, R = CM.RELICS, N = CM.net, store = CM.store, ic = A.ic;
  const { $, esc, sfx, rich, btn, sheet, openOv, closeOv, redraw, toast, cardHTML, relicCard, ascName, sigil, stack, viewer, minis, tabsHTML, NUM } = UI;

  /* ---------- 牌组：左边一张大牌，右边全是小画。点一张，再点另一边的一张，两张对调 ---------- */
  function showDeck() {
    const run = G.run; if (!run) return; const lock = !!G.combat || !UI.modeOf(run).keep && !!G.combat || run.mode === 'daily'; let sel = null, cells;
    const part = (from, icon, name) => { cells[from] = stack(run[from]); return `<section class="dk ${from}${sel && sel.from !== from ? ' aim' : ''}"><h3>${ic(icon)}${name}<span>${run[from].length}</span></h3>${run[from].length ? minis(cells[from], { act: lock ? '' : 'dk', from, sel: sel && sel.k, off: from === 'deck' && !lock ? CM.isCurse : null }) : '<p class="empty">学来的新牌，没上台的收在这里</p>'}</section>`; };
    const html = () => { cells = {}; const grid = part('deck', 'u_deck', '上台') + (run.mode === 'daily' ? '' : part('spare', 'u_boxdeck', '箱底'));
      return sheet({ cls: 'full deckv', title: '牌组', x: true, sub: sel ? `再点一张${sel.from === 'deck' ? '箱底' : '上台'}的，和「${CM.cardName(sel.k)}」对调` : lock && G.combat ? '打完这一场才能换牌' : run.spare.length ? '上台、箱底各点一张，就对调' : '', body: viewer(cells.deck, { grid, pane: sel && cardHTML(sel.k, { eager: true }) }) }); };
    const el = openOv(html());
    el._acts = { dk(b) {
      const from = b.dataset.from, k = cells[from][+b.dataset.i].k;
      if (sel && sel.from !== from) { const up = from === 'spare' ? k : sel.k, down = from === 'deck' ? k : sel.k; sel = null;
        if (CM.swapCards(run, up, down)) { sfx('card'); toast(`「${CM.cardName(up)}」上台，「${CM.cardName(down)}」进箱底`); UI.save(false); UI.refreshBar(); } }
      else { sel = sel && sel.k === k ? null : { k, from }; sfx('click'); }
      redraw(el, html());
    } };
  }
  UI.showCards = (title, list, sub) => openOv(sheet({ cls: 'full', title, sub, x: true, body: list.length ? viewer(stack(list)) : '<p class="empty">一张也没有</p>' }));

  /* ---------- 戏谱 ---------- */
  const HOW = [
    ['n_you', '走', `一局${NUM[CM.ACTS.length]}折，挑岔路从左走到右，打倒压轴的头目才往上。生命不会自己回满。`],
    ['u_energy', '打', '每回合 3 点火、5 张牌。打完敲鼓，轮到对手。它头顶画着下一步要干什么。'],
    ['u_deck', '牌库', '上台的牌永远 30 张。用过的塞回最底下，抽牌从最上面来。'],
    ['u_boxdeck', '换牌', '打赢了学新牌，换下一张旧的；换下来的收在箱底，随时能换回来。'],
    ['g_line', '路数', '牌右上角的小印是路数。同一路的牌常能互相帮衬，不花火的好牌哪一路都用得上。'],
    ['s_everlamp', '进阶', '演完五折，进阶一的灯就亮；赢一级，亮一级，直到十。'],
    ['u_help', '手势', '点牌打出，要挑对手的再点对手。电脑上数字键出牌，E 结束回合。'],
    ['u_home', '走开', '每一步都自动存着，随时回开场、关页面，回来接着演。'],
  ];
  const foeCard = k => { const e = CM.ENEMIES[k]; return `<div class="beast${e.boss ? ' boss' : e.elite ? ' elite' : ''}"><img src="${A.fig(e.art.id)}" alt="" loading="lazy"><div><h5>${e.name}${e.boss ? ic('n_boss') : e.elite ? ic('n_elite') : ''}</h5><p>${rich(e.trait || '')}</p></div></div>`; };
  const PAGE = {
    how: () => `<div class="howto">${HOW.map(x => `<section>${ic(x[0], 'big')}<div><h3>${x[1]}</h3><p>${x[2]}</p></div></section>`).join('')}</div><div class="kwlist">${Object.keys(CM.KEYWORDS).map(k => `<span class="kwi" data-tip="kw|${k}" tabindex="0">${ic(UI.KW_ICON[k] || 'u_help')}${k}</span>`).join('')}</div>`,
    cards: () => { const all = []; const grid = Object.keys(CM.GROUPS).map(g => { const l = UI.sortCards(Object.keys(C).filter(id => C[id].g === g && C[id].rar !== 'x').map(id => ({ id, up: 0 }))).map(k => ({ k, n: 1 })); all.push(...l); return l.length ? `<section class="dk"><h3 data-tip="group|${g}">${ic('g_' + g)}${CM.GROUPS[g].full}</h3>${minis(l)}</section>` : ''; }).join(''); return viewer(all, { grid }); },
    relics: () => [['行头', 'n_chest', id => R[id].rar !== 'b'], ['头目行头', 'n_boss', id => R[id].rar === 'b']].map(x => `<section class="grp"><h3>${ic(x[1])}${x[0]}</h3><div class="shelf">${Object.keys(R).filter(x[2]).map(id => relicCard(id)).join('')}</div></section>`).join(''),
    foes: () => { const seen = {}; let s = CM.ACTS.map(a => { const ids = []; ['easy', 'norm', 'elite', 'boss'].forEach(t => a[t].forEach(g => [].concat(g).forEach(id => { if (CM.ENEMIES[id] && !seen[id]) { seen[id] = 1; ids.push(id); } })));
      return `<section class="grp"><h3>${ic('n_fight')}${a.name}</h3><div class="beasts">${ids.map(foeCard).join('')}</div></section>`; }).join('');
      const left = Object.keys(CM.ENEMIES).filter(k => !seen[k] && !CM.ENEMIES[k].daily); if (left.length) s += `<section class="grp"><h3>${ic('i_summon')}叫来的帮手</h3><div class="beasts">${left.map(foeCard).join('')}</div></section>`; return s; },
    asc: () => { const d = root.BB && root.BB.dev, devOn = !!(d && (typeof d.isUnlockAllActive === 'function' ? d.isUnlockAllActive() : (typeof d.isAuthorized === 'function' && d.isAuthorized())));
      const max = devOn ? 10 : (N.profile.asc || 0), best = N.profile.bestAsc == null ? -1 : N.profile.bestAsc;
      return `<ol class="ascbook">${CM.ASC.slice(1).map(a => `<li class="${a.n <= best ? 'done' : a.n <= max ? 'open' : 'lock'}"><span class="lamp"><img src="${A.ui(a.n <= max ? 'lan1' : 'lan0')}" alt=""><b>${a.n}</b></span><div><h5>${esc(a.name)}${a.n <= best ? ic('u_check') : ''}</h5><p>${esc(a.d)}</p></div>${ic(a.icon)}</li>`).join('')}</ol>`; },
  };
  const TABS = [['how', '玩法', 'u_help'], ['cards', '戏牌', 'u_deck'], ['relics', '行头', 'u_relic'], ['foes', '群偶', 'n_fight'], ['asc', '进阶', 's_everlamp']];
  function showBook(tab) {
    const more = UI.pages(), of = t => more.find(p => p.id === t), list = [TABS[0]].concat(more.map(p => [p.id, p.name, p.icon]), TABS.slice(1));
    tab = list.some(t => t[0] === tab) ? tab : 'how';
    const html = () => sheet({ cls: 'full book', x: true, title: '戏谱', head: tabsHTML(list, tab), body: of(tab) ? of(tab).html() : PAGE[tab]() }), el = openOv(html());
    const acts = () => { el._acts = Object.assign({}, of(tab) && of(tab).acts, { tab(b) { tab = b.dataset.t; el.innerHTML = html(); acts(); UI.hideTip(); sfx('click'); } }); };
    acts(); el._page = () => { redraw(el, html()); }; return el;
  }
  UI.showBook = showBook;

  /* ---------- 设置 ---------- */
  function showSettings() {
    const s = G.settings, inRun = !!G.run && !G.run.over;
    const row = (k, icon, t) => `<button class="toggle" data-act="tg" data-k="${k}" role="switch" aria-checked="${!!s[k]}">${ic(icon, 'big')}<b>${t}</b><i class="sw${s[k] ? ' on' : ''}"></i></button>`;
    const autoRow = () => {
      const dev = root.BB && root.BB.dev;
      if (!dev || typeof dev.isAutoEnabled !== 'function' || !dev.isAutoEnabled('changming')) return '';
      const on = !!dev.isAutoActive('changming');
      return `<button class="toggle" data-act="devauto" role="switch" aria-checked="${on}">${ic('u_fast', 'big')}<b>AUTO</b><i class="sw${on ? ' on' : ''}"></i></button>`;
    };
    const html = () => sheet({ cls: 'small settings', title: '设置', x: true, body: row('sfx', s.sfx ? 'u_sound' : 'u_mute', '声音') + row('fast', 'u_fast', '快节奏') + row('calm', 'n_rest', '少晃动') + autoRow(),
      foot: inRun ? btn('book', '戏谱', { k: 'pale' }) + btn('quit', '弃演', { k: 'pale' }) : '' });
    const el = openOv(html());
    el._acts = {
      tg(b) { const k = b.dataset.k; s[k] = !s[k]; store.set('settings', s); UI.applySettings(); if (s.sfx) CM.audio.wake(); redraw(el, html()); sfx('click'); const nb = $(`[data-k="${k}"]`, el); if (nb) nb.focus(); },
      devauto() { if (UI.ACT.devauto) UI.ACT.devauto(); redraw(el, html()); sfx('click'); },
      async quit() { if (!(await UI.confirmBox('弃演', '这一局就到这儿，不能再接着演。', '弃演', '接着演')) || !G.run || G.run.over) return; G.run.over = 'dead'; UI.finishRun(); },
    };
  }

  /* ---------- 名帖 ---------- */
  function accountNote() {
    const s = N.status, note = (k, t) => `<p class="note ${k}">${t}</p>`;
    if (s === 'cloud') return note('ok', '<b>云端存档已连上。</b>名帖、正在演的那一局、榜上的成绩，都记在你登录的这个 Claude 账号下。换一台设备，用同一个账号打开就能接着演。');
    if (s === 'wait') return note('', '正在认人，稍等一下。照常能玩，进度先记在这台设备上。');
    if (s === 'readonly') return note('warn', '<b>认得出你，但你在这一页只能看，不能存。</b>进度只留在这台设备上，也上不了榜。请这一页的主人在分享里把你设成可以编辑。');
    return note('warn', '<b>没有连上账号。</b>照常能玩，进度只存在这台设备上，也上不了榜。');
  }
  function showProfile() {
    if (UI.bbProfile) return UI.bbProfile();
    const p = N.profile; let g = p.sigil, name = p.name;
    const st = (i, v, l) => `<div>${ic(i)}<b>${v}</b><span>${l}</span></div>`;
    const html = () => sheet({ cls: 'mid profile', title: '名帖', x: true, body: `<div class="pf-top">${sigil(g)}<label>艺名<input id="pf-name" maxlength="24" value="${esc(name)}" placeholder="无名氏" autocomplete="off"></label></div>
      <div class="sigils" role="group" aria-label="印记">${N.SIGILS.map(x => `<button data-act="sig" data-g="${x}" class="${x === g ? 'on' : ''}" aria-pressed="${x === g}">${x}</button>`).join('')}</div>
      <div class="stats">${st('n_you', p.runs, '演过')}${st('n_boss', p.wins, '演到底')}${st('u_rank', p.best, '最高分')}${st('s_everlamp', p.bestAsc > 0 ? p.bestAsc : '无', '赢过的进阶')}</div>${accountNote()}`, foot: `<button class="btn enter" data-act="pf-save">${ic('u_check')}<span>记下</span></button>` });
    const el = openOv(html());
    el._acts = { sig(b) { name = $('#pf-name', el).value; g = b.dataset.g; redraw(el, html()); },
      'pf-save'() { p.name = N.cleanName($('#pf-name', el).value); p.sigil = g; N.saveProfile(); closeOv(el); toast('记下了'); } };
  }

  /* ---------- 英雄榜 ---------- */
  async function showBoard() {
    let tab = 'all', rows = null, load = true;
    const table = () => {
      if (tab === 'old') return oldTable();
      const day = N.today(), all = tab === 'all';
      const list = (all ? rows.filter(r => r.best > 0 && !r.was).sort((a, b) => b.best - a.best) : rows.filter(r => !r.was && r.daily && r.daily.day === day).sort((a, b) => b.daily.score - a.daily.score)).slice(0, 50);
      if (!list.length) return `<p class="empty">${all ? '榜上还没有人' : '今天还没有人演'}</p>`;
      return `<table><thead><tr><th>名次</th><th class="l">艺名</th><th>得分</th><th>${all ? '步数' : '回合'}</th>${all ? '<th>进阶</th><th>演到底</th>' : ''}</tr></thead><tbody>${list.map((r, i) => { const d = all ? { score: r.best, floor: r.bestFloor, won: r.bestWon } : r.daily;
        return `<tr class="${r.id === N.uid ? 'me' : ''}${i < 3 ? ' top3' : ''}"><td class="n">${i + 1}</td><td class="l"><div>${sigil(r.sigil)}${esc(r.name)}</div></td><td class="s">${d.score}</td><td>${d.floor}${d.won ? ic('u_check') : ''}</td>${all ? `<td>${r.asc > 0 ? r.asc : '无'}</td><td>${r.wins}</td>` : ''}</tr>`; }).join('')}</tbody></table>`;
    };
    /* 旧版《长明》的成绩：规矩和分数都不一样，单独留一栏，不再变 */
    const oldTable = () => {
      const list = N.oldRows(rows); if (!list.length) return '<p class="empty">旧版没有留下成绩</p>';
      return `<table><thead><tr><th>名次</th><th class="l">艺名</th><th>得分</th><th>步数</th><th>演过</th><th>演到底</th></tr></thead><tbody>${list.map((r, i) => `<tr class="${r.id === N.uid ? 'me' : ''}${i < 3 ? ' top3' : ''}"><td class="n">${i + 1}</td><td class="l"><div>${sigil(r.sigil)}${esc(r.name)}</div></td><td class="s">${r.best}</td><td>${r.bestFloor}${r.bestWon ? ic('u_check') : ''}</td><td>${r.runs}</td><td>${r.wins}</td></tr>`).join('')}</tbody></table>`;
    };
    const body = () => (load ? '<p class="empty">正在翻榜…</p>' : !rows ? `<p class="note warn">现在读不到榜。${N.db ? '可能是网络慢，过一会儿再来看。' : '云端暂时连不上，过一会儿再来看。'}</p>` : table() + (N.canCloud() ? '' : '<p class="note warn">你的成绩现在只存在这台设备上，不会上榜。</p>'));
    const html = () => sheet({ cls: 'wide board', title: '英雄榜', x: true, head: tabsHTML([['all', '总榜', 'u_rank'], ['day', '今日', 'u_daily']].concat(N.oldRows ? [['old', '旧版', 'u_codex']] : []), tab), body: body() }), el = openOv(html());
    el._acts = { tab(b) { tab = b.dataset.t; el.innerHTML = html(); sfx('click'); } };
    rows = await N.fetchBoard(); load = false; if (el.parentNode) el.innerHTML = html();
  }

  /* 账号认出来了、云端变了：换掉开场那块名牌 */
  N.on(() => { const b = $('#chipbox'); if (b) b.innerHTML = UI.chipHTML(); UI.emit('net'); });

  Object.assign(UI.ACT, { deck: showDeck, book() { showBook(); }, settings: showSettings, profile: showProfile, board: showBoard });
})(typeof window !== 'undefined' ? window : globalThis);
