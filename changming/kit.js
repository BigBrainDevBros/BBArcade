/* 《长明》界面的家什：文字、牌面、提示框、浮层、挑牌。各个画面在 screens.js / hall.js，打仗在 combat.js。 */
(function (root) {
  'use strict';
  const CM = root.CM, A = CM.assets, C = CM.CARDS, R = CM.RELICS, store = CM.store, ic = A.ic;
  const UI = (CM.ui = {});
  const G = (CM.G = { run: null, map: null, combat: null, busy: false, spd: 1, touch: false, tick: Date.now(),
    settings: Object.assign({ sfx: true, fast: false, calm: false }, store.get('settings') || {}) });
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const wait = ms => new Promise(r => setTimeout(r, ms * G.spd));
  const sfx = n => CM.audio.play(n);
  Object.assign(UI, { $, $$, esc, wait, sfx });

  /* ---------- 登记处：别的文件从这里接进来（写法见 INTERFACES.md） ---------- */
  const subs = {}, byOrder = list => list.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const put = (list, o) => { const i = list.findIndex(x => x.id === o.id); if (i >= 0) list[i] = o; else list.push(o); };
  UI.on = (name, fn) => { (subs[name] = subs[name] || []).push(fn); return () => { subs[name] = subs[name].filter(f => f !== fn); }; };
  UI.emit = (name, data) => (subs[name] || []).slice().forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });
  const menu = [], pages = [], panels = [], modes = {};
  UI.addMenu = o => put(menu, o); UI.addPage = o => put(pages, o); UI.addPanel = o => put(panels, o);
  UI.addMode = (id, o) => { modes[id] = o; };
  UI.menu = () => byOrder(menu); UI.pages = () => byOrder(pages); UI.panels = panels;
  UI.modeOf = run => (run && modes[run.mode]) || modes.solo; UI.modes = modes;

  /* ---------- 文字：词条能停上去看解释，数字加重 ---------- */
  const NUM = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const WORDS = Object.keys(CM.KEYWORDS).sort((a, b) => b.length - a.length);
  const kwRe = new RegExp('(' + WORDS.join('|') + ')', 'g');
  const rich = s => esc(s).replace(/(\d+)/g, '<b>$1</b>').replace(kwRe, '<span class="kw" data-tip="kw|$1">$1</span>');
  /* 词条旁边画什么 */
  const KW_ICON = { 牵丝: 's_thread', 灼: 's_burn', 破绽: 's_expose', 乏力: 's_weary', 怯场: 's_fright', 气势: 's_might', 身段: 's_poise', 倒刺: 's_thorns', 格挡: 's_block', 留步: 's_hold', 眩晕: 's_stun', 火: 'u_energy', 焚: 'u_exile', 虚: 's_drain', 返场: 'u_back', 留手: 'u_lock', 开场: 's_nextEnergy', 打乱: 's_muddle', 牌库: 'u_deck', 箱底: 'u_boxdeck', 催场: 'u_music' };
  UI.KW_ICON = KW_ICON;
  const stIcon = k => (A.hasIcon('s_' + k) ? 's_' + k : k === 'mightTemp' ? 's_might' : 'i_buff');
  const ascName = n => (n > 0 ? '进阶' + NUM[n] : '普通');
  const NODES = { fight: ['小战', '打一场寻常的架，赢了学一张新牌。'], elite: ['硬茬', '更难对付，赢了能得一件行头。'], rest: ['歇脚', '喝茶回血，或者磨一张牌。'], shop: ['货郎', '买牌、买行头，或者花钱解一张咒牌。'], event: ['奇遇', '不知道会碰上什么。'], chest: ['戏箱', '白捡一件行头。'], boss: ['头目', '这一折的压轴，打倒它才能往上走。'] };
  const GROUP_D = { line: '往对手身上系线，之后每张招式都多打一截。', fire: '给对手添灼，它每回合自己烧，格挡挡不住。', tempo: '便宜的牌一口气打很多张，越打越重。', guard: '先攒格挡，再拿格挡去打人。', deck: '翻牌库、记顺序、打乱它，从乱里头占便宜。', free: '哪一路都用得上的牌。' };
  const TYPE_NAME = { atk: '招', skl: '技', pow: '功', cur: '咒', sta: '杂' };
  Object.assign(UI, { NUM, rich, stIcon, ascName, NODES, GROUP_D, TYPE_NAME });

  /* ---------- 牌面 ---------- */
  const COST = { '-1': 'X', '-2': '' };
  function cardHTML(k, o) {
    o = o || {};
    const d = C[k.id], cost = CM.cardCost(k), name = CM.cardName(k), desc = CM.cardDesc(k), tap = !!o.act && !o.off;
    const attrs = o.act ? ` data-act="${o.act}" role="button" tabindex="${o.off ? -1 : 0}"${o.off ? ' aria-disabled="true"' : ''}` : '';
    const label = ` aria-label="${esc(`${name}，${cost === -2 ? '打不出去' : cost === -1 ? '花光所有火' : cost + ' 火'}，${desc}`)}"`;
    return `<div class="card t-${d.type} r-${d.look || d.rar}${k.up ? ' up' : ''}${o.off ? ' off' : ''}${tap ? ' tap' : ''}${o.cls ? ' ' + o.cls : ''}"${attrs}${o.attr ? ' ' + o.attr : ''}${label}>` +
      `<img class="c-art" src="${A.card(d.art || k.id)}" alt="" draggable="false"${o.eager ? '' : ' loading="lazy"'}><img class="c-frame" src="${A.frame(d.type, d.look || d.rar)}" alt="" draggable="false">` +
      `<div class="c-name">${name}</div><div class="c-desc"><p>${o.desc || rich(desc)}</p></div>` +
      (cost === -2 ? '' : `<div class="c-cost${o.poor ? ' poor' : ''}">${COST[cost] || cost}</div>`) +
      (d.type === 'cur' || d.type === 'sta' ? '' : `<span class="c-group" data-tip="group|${d.g}">${ic('g_' + d.g)}</span>`) + (o.extra || '') + '</div>';
  }
  /* 打仗时手里的牌：数字跟着身上的状态走，变高标绿，变低标红 */
  UI.liveDesc = (c, k) => {
    const lv = c.liveVals(k), v = lv.v;
    Object.keys(lv.diff).forEach(key => (v[key] = '\u27e6' + (lv.diff[key] > 0 ? '+' : '-') + v[key] + '\u27e7'));
    return rich(C[k.id].d(v)).replace(/\u27e6([+-])<b>(\d+)<\/b>\u27e7/g, (m, sg, n) => `<b class="nv ${sg === '+' ? 'up' : 'down'}">${n}</b>`);
  };
  /* 小牌：只有画、名字、费用；要看全牌，停上去或点开 */
  const miniHTML = (k, o) => { o = o || {}; const d = C[k.id], cost = CM.cardCost(k);
    return `<button class="mini t-${d.type} r-${d.look || d.rar}${o.cls ? ' ' + o.cls : ''}" data-act="${o.act || 'mini'}"${o.attr ? ' ' + o.attr : ''}${o.off ? ' aria-disabled="true"' : ''} aria-label="${esc(CM.cardName(k))}${o.n > 1 ? '，' + o.n + ' 张' : ''}">` +
      `<img src="${A.card(d.art || k.id)}" alt="" loading="lazy" draggable="false">${cost === -2 ? '' : `<i>${COST[cost] || cost}</i>`}<span>${CM.cardName(k)}</span>${o.seq ? `<em class="seq">${o.seq}</em>` : o.n > 1 ? `<em>×${o.n}</em>` : ''}</button>`; };
  const relicHTML = (id, cls) => `<span class="relic r-${R[id].rar}${cls ? ' ' + cls : ''}" data-tip="relic|${id}" role="img" aria-label="${R[id].name}">${A.relic(id)}</span>`;
  const relicCard = (id, act, attr, cls) => `<div class="goods${act ? ' tap' : ''}${cls ? ' ' + cls : ''}"${act ? ` data-act="${act}" role="button" tabindex="0"` : ''}${attr ? ' ' + attr : ''}>${A.relic(id)}<h5>${R[id].name}</h5><p>${rich(R[id].d)}</p></div>`;
  const sigil = g => `<span class="sigil" aria-hidden="true">${esc(g)}</span>`;
  const viewer = (cells, o) => { o = o || {}; return `<div class="vw"><div class="vw-p">${o.pane || (cells.length ? cardHTML(cells[0].k, { eager: true }) : '')}</div><div class="vw-g scroll">${o.grid || minis(cells, o)}</div></div>`; };
  /* cells：[{k, n, …}]；o.act 点了做什么，o.off(k) 哪些点不动，o.sel 选中的那张，o.from 写进 data-from */
  const minis = (cells, o) => { o = o || {}; return `<div class="minis">${cells.map((c, i) => miniHTML(c.k, { act: o.act, n: c.n, seq: c.seq, off: o.off && o.off(c.k), cls: o.sel && (c.all || [c.k]).indexOf(o.sel) >= 0 ? 'sel' : '', attr: `data-i="${i}" data-c="${c.k.id}${c.k.up ? '+' : ''}"${o.from ? ` data-from="${o.from}"` : ''}` })).join('')}</div>`; };
  /* 停到（或点到）哪张小牌，旁边就摆出整张 */
  const peek = m => { const vw = m.closest('.vw'), p = vw && $('.vw-p', vw); if (!p || p.dataset.pin || p.dataset.c === m.dataset.c) return; p.dataset.c = m.dataset.c; const id = m.dataset.c.replace('+', ''); p.innerHTML = cardHTML({ id, up: m.dataset.c.slice(-1) === '+' ? 1 : 0 }, { eager: true }); };
  Object.assign(UI, { cardHTML, miniHTML, minis, viewer, peek, relicHTML, relicCard, sigil });

  /* ---------- 提示框 ---------- */
  const row = (icon, name, text, n) => `<div class="t-row">${ic(icon)}${n != null && n !== '' ? `<em>${n}</em>` : ''}<p><b>${esc(name)}</b>${esc(text)}</p></div>`;
  const ascRules = (n, mark) => `<ul class="rules">${CM.ascRules(n).slice().reverse().map(r => `<li class="${r.n === mark ? 'new' : ''}">${ic(r.icon)}<b>${esc(r.name)}</b><span>${esc(r.d)}</span></li>`).join('')}</ul>`;
  UI.ascRules = ascRules;
  function tipHTML(spec) {
    const p = spec.split('|');
    switch (p[0]) {
      case 'kw': return CM.KEYWORDS[p[1]] ? row(KW_ICON[p[1]] || 'u_help', p[1], CM.KEYWORDS[p[1]]) : '';
      case 'relic': return `<h6>${R[p[1]].name}</h6><p>${rich(R[p[1]].d)}</p>`;
      case 'st': { const s = CM.STATUS[p[1]]; return s ? row(stIcon(p[1]), s.name, s.d(+p[2]), p[2]) : ''; }
      case 'node': return `<h6>${NODES[p[1]][0]}</h6><p>${NODES[p[1]][1]}</p>`;
      case 'asc': return `<h6>${ascName(+p[1])}</h6>${+p[1] ? ascRules(+p[1]) : '<p>没有额外的规矩。</p>'}`;
      case 'group': { const g = CM.GROUPS[p[1]]; return g ? row('g_' + p[1], g.full, GROUP_D[p[1]]) : ''; }
      case 'txt': return `<h6>${esc(p[1])}</h6>${p[2] ? `<p>${esc(p[2])}</p>` : ''}`;
      case 'foe': return UI.foeTip ? UI.foeTip(+p[1]) : '';
      case 'intent': return UI.intentTip ? UI.intentTip(+p[1]) : '';
    }
    return '';
  }
  let tipFor = null, tipTimer = 0;
  function showTip(el) {
    const box = $('#tip'), html = tipHTML(el.dataset.tip || ''); if (!box || !html) return hideTip();
    tipFor = el; box.innerHTML = html; box.hidden = false;
    /* 找一个放得下、又不盖住生命条的位置：上、下、右、左 */
    const app = $('#app').getBoundingClientRect(), r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), g = 10;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const clampX = x => Math.max(app.left + 6, Math.min(app.right - b.width - 6, x)), clampY = y => Math.max(app.top + 6, Math.min(app.bottom - b.height - 6, y));
    const keep = $$('[data-keep]').map(k => k.getBoundingClientRect());
    const spots = [[clampX(cx - b.width / 2), r.top - b.height - g], [clampX(cx - b.width / 2), r.bottom + g], [r.right + g, clampY(cy - b.height / 2)], [r.left - b.width - g, clampY(cy - b.height / 2)]];
    const bad = ([x, y]) => { let s = 0;
      if (x < app.left || y < app.top || x + b.width > app.right || y + b.height > app.bottom) s += 1e6;
      keep.forEach(k => { const w = Math.min(x + b.width, k.right) - Math.max(x, k.left), h = Math.min(y + b.height, k.bottom) - Math.max(y, k.top); if (w > 0 && h > 0) s += w * h; }); return s; };
    let best = spots[0], bs = Infinity; spots.forEach((s, i) => { const v = bad(s) + i; if (v < bs) { bs = v; best = s; } });
    box.style.left = (clampX(best[0]) - app.left).toFixed(0) + 'px'; box.style.top = (clampY(best[1]) - app.top).toFixed(0) + 'px';
  }
  function hideTip() { tipFor = null; const b = $('#tip'); if (b) b.hidden = true; }
  Object.assign(UI, { showTip, hideTip, tipHTML });

  function toast(t) {
    const box = $('#toasts'); if (!box) return;
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 2300);
  }
  UI.toast = toast;

  /* ---------- 浮层 ---------- */
  /* 按钮只有三种：朱红是「往前走」，淡的是「退一步」，图标钮用 ib */
  const btn = (act, text, o) => { o = o || {}; return `<button class="btn${o.k ? ' ' + o.k : ''}" data-act="${act}"${o.attr ? ' ' + o.attr : ''}${o.off ? ' disabled' : ''}>${o.icon ? ic(o.icon) : ''}<span>${text}</span></button>`; };
  const sheet = o => `<div class="sheet ${o.cls || 'mid'}" role="dialog" aria-modal="true" aria-label="${esc(o.title || '')}" tabindex="-1">` +
    (o.x ? `<button class="x" data-act="close" aria-label="关上">${ic('u_close')}</button>` : '') +
    `<header>${o.title ? `<h2>${o.title}</h2>` : ''}${o.sub ? `<p class="sub">${o.sub}</p>` : ''}${o.head || ''}</header>` +
    `<div class="body">${o.body || ''}</div>${o.foot ? `<footer>${o.foot}</footer>` : ''}</div>`;
  function openOv(html, o) {
    o = o || {};
    const el = document.createElement('div'); el.className = 'ov' + (o.cls ? ' ' + o.cls : ''); el.innerHTML = html;
    el._acts = {}; el._lock = !!o.lock; el._onClose = o.onClose; el._from = document.activeElement;
    $('#overlays').appendChild(el); hideTip();
    const s = $('.sheet', el); if (s && s.focus) try { s.focus({ preventScroll: true }); } catch (e) { /* 旧浏览器 */ }
    return el;
  }
  function closeOv(el, quiet) {
    if (!el || !el.parentNode) return;
    el.remove(); hideTip();
    if (el._from && el._from.isConnected && el._from.focus) try { el._from.focus({ preventScroll: true }); } catch (e) { /* 没事 */ }
    if (!quiet && el._onClose) el._onClose();
  }
  const closeAll = () => { $$('#overlays .ov').forEach(o => closeOv(o)); hideTip(); };
  /* 重画浮层里的内容，滚动的位置不动 */
  const redraw = (el, html) => { const ys = $$('.body, .scroll', el).map(b => b.scrollTop); el.innerHTML = html; $$('.body, .scroll', el).forEach((b, i) => { b.scrollTop = ys[i] || 0; }); hideTip(); };
  Object.assign(UI, { btn, sheet, openOv, closeOv, closeAll, redraw });

  const confirmBox = (title, text, yes, no) => new Promise(res => {
    const el = openOv(sheet({ cls: 'small', title, body: `<p class="say">${text}</p>`, foot: btn('no', no || '算了', { k: 'pale' }) + btn('yes', yes || '好') }), { onClose() { res(false); } });
    el._acts = { yes() { closeOv(el, true); res(true); }, no() { closeOv(el, true); res(false); } };
  });
  UI.confirmBox = confirmBox;

  /* 排牌：先按种类，再按费用 */
  const sortCards = list => { const o = { atk: 0, skl: 1, pow: 2, sta: 3, cur: 4 }; return list.slice().sort((a, b) => o[C[a.id].type] - o[C[b.id].type] || CM.cardCost(a) - CM.cardCost(b) || a.id.localeCompare(b.id) || b.up - a.up); };
  UI.sortCards = sortCards;
  /* 一样的牌叠成一格，写「×9」。返回 [{k, n, all}] */
  const stack = list => { const m = {}, out = []; sortCards(list).forEach(k => { const key = k.id + (k.up ? '+' : ''); if (m[key]) { m[key].n++; m[key].all.push(k); } else { m[key] = { k, n: 1, all: [k] }; out.push(m[key]); } }); return out; };
  UI.stack = stack;

  /* 挑一张牌。点一下选中，再按确定；o: {title, sub, cards, ok, skip, confirm, upgrade, incoming, flat}。返回那张牌，或 null（跳过） */
  UI.pickCard = o => new Promise(res => {
    const cells = o.flat ? o.cards.map(k => ({ k, n: 1 })) : stack(o.cards), okay = k => !o.ok || o.ok(k); let sel = null;
    const two = (a, icon, b, cls) => `<div class="cmp">${cardHTML(a, { cls, eager: true })}${ic(icon, 'to')}${cardHTML(b, { eager: true })}</div>`;
    const pane = () => (sel && o.upgrade ? two(sel, 'u_upgrade', { id: sel.id, up: 1 }) : sel && o.incoming ? two(sel, 'u_swap', o.incoming, 'down') : o.incoming ? cardHTML(o.incoming, { eager: true }) : sel ? cardHTML(sel, { eager: true }) : '');
    const html = () => sheet({ cls: (o.flat ? 'wide' : 'full') + ' picker', title: o.title, sub: o.sub,
      body: o.flat ? `<div class="cards deal">${cells.map((c, i) => cardHTML(c.k, { act: 'pk', attr: `data-i="${i}"`, cls: sel === c.k ? 'sel' : '', eager: true })).join('')}</div>` : viewer(cells, { act: 'pk', off: k => !okay(k), sel, pane: pane() }),
      foot: (o.skip ? btn('skip', o.skip, { k: 'pale' }) : '') + btn('ok', o.confirm || '就它', { off: !sel }) });
    const pin = () => { const p = $('.vw-p', el); if (p && (sel || o.incoming)) p.dataset.pin = 1; };
    const el = openOv(html(), { lock: true }); el._pick = { cells, okay, o }; pin();
    el._acts = {
      pk(b) { const k = cells[+b.dataset.i].k; if (!okay(k)) return; sel = sel === k ? null : k; sfx('click'); redraw(el, html()); pin(); },
      ok() { if (!sel) return; closeOv(el, true); res(sel); }, skip() { closeOv(el, true); res(null); },
    };
  });
  const tabsHTML = (list, on) => `<div class="tabs" role="tablist">${list.map(t => `<button data-act="tab" data-t="${t[0]}" role="tab" aria-selected="${t[0] === on}" class="${t[0] === on ? 'on' : ''}">${ic(t[2])}<span>${t[1]}</span></button>`).join('')}</div>`;
  UI.tabsHTML = tabsHTML;

  /* ---------- 自动存：每一步都记，玩家不用管 ---------- */
  UI.save = cloud => {
    const run = G.run, now = Date.now(); if (!run) return;
    run.ms = (run.ms || 0) + Math.min(120000, Math.max(0, now - G.tick)); G.tick = now;
    CM.race.push(run); if (run.over || !UI.modeOf(run).keep) return;
    CM.saves.put(run, !!cloud); UI.emit('save', run);
  };
  UI.applySettings = () => { const app = $('#app'); G.spd = G.settings.fast ? 0.5 : 1; CM.audio.set(G.settings.sfx); if (app) { app.style.setProperty('--spd', G.spd); app.classList.toggle('calm', !!G.settings.calm); } };

  /* ---------- 点、键、停 ---------- */
  const ACT = (UI.ACT = { mini: b => peek(b), close(b) { const ov = b.closest('.ov'); if (ov) closeOv(ov); } });
  function onClick(ev) {
    CM.audio.wake();
    const b = ev.target.closest('[data-act]'), ov = ev.target.closest('.ov');
    if (!b) { if (ov && ev.target === ov && !ov._lock) closeOv(ov); else if (!ov && UI.onBlank) UI.onBlank(ev); return; }
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    const name = b.dataset.act, host = b.closest('.ov');
    const fn = (host && host._acts[name]) || ACT[name]; if (fn) fn(b, ev);
  }
  function onKey(ev) {
    const t = ev.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') { if (ev.key === 'Enter') { const b = $('.enter', t.closest('.ov') || document); if (b) b.click(); } else if (ev.key !== 'Escape') return; }
    const ovs = $$('#overlays .ov'), top = ovs[ovs.length - 1];
    if (ev.key === 'Escape') { if (top) { if (!top._lock) closeOv(top); } else if (UI.onEscape) UI.onEscape(); return; }
    if ((ev.key === 'Enter' || ev.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button' && tag !== 'BUTTON') { ev.preventDefault(); t.click(); return; }
    if (top && ev.key === 'Tab') {   // 焦点留在最上面这一层
      const f = $$('button:not([disabled]),[tabindex="0"],input', top); if (!f.length) return;
      const a = document.activeElement, i = f.indexOf(a); if (ev.shiftKey ? i <= 0 : i === f.length - 1) { ev.preventDefault(); f[ev.shiftKey ? f.length - 1 : 0].focus(); }
      return;
    }
    if (!top && UI.onHotkey) UI.onHotkey(ev);
  }
  UI.mountKit = app => {
    UI.applySettings();
    app.addEventListener('click', onClick);
    app.addEventListener('pointerdown', ev => { G.touch = ev.pointerType === 'touch' || ev.pointerType === 'pen'; }, true);
    /* 手牌里的词条：只有这张牌已经抬起来了，停在那个词上才解释 */
    const tipOf = t => { t = t && t.closest && t.closest('[data-tip]'); if (!t) return null; const h = t.closest('#hand'); if (h) { const cd = t.closest('.card'); if (!cd || !/\b(hov|sel)\b/.test(cd.className)) return null; } return t; };
    app.addEventListener('mouseover', ev => { if (G.touch) return; const t = tipOf(ev.target); if (t) { if (t !== tipFor) showTip(t); } else if (tipFor) hideTip(); });
    app.addEventListener('mouseover', ev => { const m = !G.touch && ev.target.closest('.mini'); if (m) peek(m); });
    app.addEventListener('focusin', ev => { const m = ev.target.closest('.mini'); if (m) peek(m); });
    app.addEventListener('mouseleave', hideTip);
    app.addEventListener('focusin', ev => { if (G.touch) return; const t = ev.target; let fv = false; try { fv = t.matches(':focus-visible'); } catch (e) { /* 旧浏览器 */ } if (fv && t.dataset && t.dataset.tip) showTip(t); });
    app.addEventListener('focusout', () => { if (!G.touch) hideTip(); });
    app.addEventListener('click', ev => { if (!G.touch) { setTimeout(() => { if (tipFor && !tipFor.isConnected) hideTip(); }, 0); return; } const t = tipOf(ev.target); if (t) { showTip(t); clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 4500); } else hideTip(); }, true);
    document.addEventListener('keydown', onKey);
    app.addEventListener('dragstart', ev => ev.preventDefault());
  };
})(typeof window !== 'undefined' ? window : globalThis);
