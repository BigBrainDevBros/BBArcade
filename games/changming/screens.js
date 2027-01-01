/* 《长明》一局里的画面：开场、挑灯（进阶）、地图、战后、戏箱、歇脚、货郎、奇遇、散戏。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, G = CM.G, A = CM.assets, C = CM.CARDS, R = CM.RELICS, N = CM.net, store = CM.store, ic = A.ic;
  const { $, esc, sfx, rich, btn, sheet, openOv, closeOv, closeAll, redraw, toast, cardHTML, relicHTML, relicCard, pickCard, ascName, NODES, sigil } = UI;
  const actOf = (UI.actOf = run => CM.ACTS[Math.min(run.act, CM.ACTS.length - 1)]);
  /* 途中的浮层只盖住顶栏以下：牌组、设置、回开场随时点得到 */
  const road = html => openOv(html, { lock: true, cls: 'road' });

  /* ---------- 背景 ---------- */
  UI.setScene = (id, dim) => { const s = $('#scene'); if (!s) return; if (s.dataset.id !== id) { s.dataset.id = id; s.style.backgroundImage = id ? `url(${A.scene(id)})` : 'none'; } s.className = 'scene' + (dim ? ' ' + dim : ''); };
  /* 换画面：先把要用的图取来，再淡进去 */
  UI.mountView = html => { const v = $('#view'); v.innerHTML = html; UI.hideTip(); };

  /* ---------- 顶栏 ---------- */
  const ascBadge = (n, cls) => (n > 0 ? `<span class="ascb${cls ? ' ' + cls : ''}" data-tip="asc|${n}" role="img" aria-label="${ascName(n)}"><img src="${A.ui('lan1')}" alt=""><b>${n}</b></span>` : '');
  UI.ascBadge = ascBadge;
  UI.barHTML = () => {
    const r = G.run, act = actOf(r), hp = G.combat ? Math.max(0, G.shownHp == null ? G.combat.player.hp : G.shownHp) : r.hp, max = G.combat ? G.combat.player.maxHp : r.maxHp;
    const m = UI.modeOf(r), mid = r.mode === 'solo' ? [act.name, `${act.sub}${r.path.length ? ` · 第 ${r.path.length} 步` : ''}`] : [m.name, m.label ? m.label(r) : ''];
    return `<header class="bar"><div class="b-l"><button class="ib" data-act="home" aria-label="回开场" data-tip="txt|回开场|${m.keep ? '进度已经自动存好，随时能接着演。' : ''}">${ic('u_home')}</button><span class="stat" data-tip="txt|生命|归零就散戏。打完不会自己回满。">${ic('u_hp')}<b id="bar-hp">${hp}</b><small>/${max}</small></span>` +
      (UI.modeOf(r).setup ? '' : `<span class="stat" data-tip="txt|铜钱|在货郎那儿花。">${ic('u_gold')}<b id="bar-gold">${r.gold}</b></span>`) + `${ascBadge(r.asc)}</div>` +
      `<div class="b-m"><b>${esc(mid[0])}</b><span>${esc(mid[1])}</span></div>` +
      `<div class="b-r"><button class="ib" id="cm-dev-auto" data-cm-auto data-act="devauto" aria-label="AUTO" aria-pressed="false" hidden><span>AUTO</span></button>` +
      `<button class="ib" data-act="deck" aria-label="牌组" data-tip="txt|牌组|上台的 ${r.deck.length} 张，箱底的 ${r.spare.length} 张。">${ic('u_deck')}<small>${r.deck.length}</small></button>` +
      `<button class="ib" data-act="settings" aria-label="设置" data-tip="txt|设置">${ic('u_settings')}</button></div>` +
      `<div class="b-relics${r.relics.length > 4 ? ' many' : ''}">${r.relics.length > 4 ? `<button class="relic-tog" type="button" aria-expanded="false" onclick="var p=this.parentNode;var o=p.classList.toggle('open');this.setAttribute('aria-expanded',o?'true':'false')">法宝 ${r.relics.length}</button>` : ''}${r.relics.map(id => relicHTML(id)).join('')}</div></header>`;
  };
  UI.refreshBar = () => { const b = $('.bar'); if (b && G.run) b.outerHTML = UI.barHTML(); };

  /* ---------- 开场 ---------- */
  function chipHTML() {
    if (UI.bbChip) return UI.bbChip();
    const s = N.status, t = s === 'cloud' ? '云端存档已连上' : s === 'wait' ? '正在认人…' : '只存在这台设备';
    return `<button class="chip ${s}" data-act="profile">${sigil(N.profile.sigil)}<span><b>${esc(N.displayName())}</b><small>${t}</small></span></button>`;
  }
  UI.chipHTML = chipHTML;
  /* 一局演到哪儿了，一句话 */
  UI.where = r => { const a = actOf(r); return `${a.sub} ${a.name}${r.path.length ? ` · 第 ${r.path.length} 步` : ''}${r.asc ? ' · ' + ascName(r.asc) : ''}`; };
  UI.showTitle = () => {
    G.run = null; G.combat = null; G.busy = false; UI.combatOff(); closeAll(); UI.setScene('title');
    const last = CM.saves.last();
    const big = (act, icon, t, d, cls) => `<button class="m-main${cls ? ' ' + cls : ''}" data-act="${act}">${ic(icon)}<b>${t}</b>${d ? `<small>${d}</small>` : ''}</button>`;
    UI.mountView(`<section class="title">
      <div class="t-embers" aria-hidden="true">${Array.from({ length: 14 }, (x, i) => `<i style="--i:${i}"></i>`).join('')}</div>
      <h1><img src="${A.ui('title')}" alt="长明"></h1>
      <nav class="menu" aria-label="开场">
        ${last ? big('continue', 'n_you', '继续', esc(UI.where(last))) + big('start', 'n_fight', '开始', '', 'more') : big('start', 'n_fight', '开始')}
        <div class="m-items">${UI.menu().map(m => `<button class="m-item" data-act="${m.act}">${ic(m.icon)}<span>${m.text}</span></button>`).join('')}</div>
      </nav>
      <div class="t-foot"><span id="chipbox">${chipHTML()}</span><button class="ib" data-cm-auto data-act="devauto" aria-label="AUTO" aria-pressed="false" hidden><span>AUTO</span></button><button class="ib" data-act="settings" aria-label="设置" data-tip="txt|设置">${ic('u_settings')}</button>${UI.bbFoot ? UI.bbFoot() : ''}</div>
    </section>`);
    UI.emit('title');
  };

  const devUnlockAll = () => { const d = root.BB && root.BB.dev; return !!(d && (typeof d.isUnlockAllActive === 'function' ? d.isUnlockAllActive() : (typeof d.isAuthorized === 'function' && d.isAuthorized()))); };

  /* ---------- 挑灯：进阶一到十 ---------- */
  UI.pickAsc = () => new Promise(res => {
    const p = N.profile, max = devUnlockAll() ? 10 : Math.max(0, Math.min(10, p.asc || 0)), best = p.bestAsc == null ? -1 : p.bestAsc, last = store.get('ascPick');
    let sel = typeof last === 'number' && last >= 0 && last <= max ? last : max;
    const lan = n => { const lock = n > max, done = n <= best;
      return `<button class="lan${n === sel ? ' on' : ''}${done ? ' done' : ''}" data-act="asc" data-n="${n}"${lock ? ' disabled' : ''} aria-pressed="${n === sel}" aria-label="${ascName(n)}${lock ? '，还没开' : done ? '，赢过' : ''}"><img src="${A.ui(lock ? 'lan0' : 'lan1')}" alt=""><b>${n || '常'}</b>${done ? ic('u_check') : lock ? ic('u_lock') : ''}</button>`; };
    const html = () => sheet({ cls: 'wide asc', title: '挑一盏灯', sub: max < 10 ? '打赢亮着的最高一盏，下一盏就开' : '十盏灯都亮了', x: true,
      body: `<div class="lans">${Array.from({ length: 11 }, (x, n) => lan(n)).join('')}</div><div class="asc-info scroll"><h3>${ascName(sel)}${sel ? `<span>${esc(CM.ASC[sel].name)}</span>` : ''}</h3>${sel ? UI.ascRules(sel, sel) : '<p class="say">没有额外的规矩。把五折戏演到底，进阶一的灯就亮。</p>'}</div>`,
      foot: btn('asc-no', '再想想', { k: 'pale' }) + btn('asc-go', '开戏', { icon: 'n_fight' }) });
    const el = openOv(html(), { onClose() { res(null); } });
    const end = v => { closeOv(el, true); res(v); };
    el._acts = { asc(b) { sel = +b.dataset.n; sfx('click'); redraw(el, html()); }, 'asc-no'() { end(null); }, 'asc-go'() { store.set('ascPick', sel); end(sel); } };
  });

  /* ---------- 一局的骨架 ---------- */
  const set = run => { closeAll(); if (run.mode !== 'race') CM.race.leave(); UI.combatOff(); G.run = run; G.tick = Date.now(); G.combat = null; G.busy = false; };
  /* 新的一局上台。只打一场的玩法（mode.setup）不走地图，直接开打 */
  UI.begin = run => {
    set(run); sfx('gong'); const m = UI.modeOf(run), one = m.setup && m.setup(run);
    if (!one) return UI.showMap(true);
    run.phase = 'node'; run.node = { type: one.type || 'boss', r: 0, c: 0, one: 1 }; UI.save(true); UI.startCombat();
  };
  UI.resumeRun = run => {
    set(CM.fixRun(run)); run = G.run;
    if (run.node && run.node.one) return UI.startCombat();
    if (run.phase === 'map' || !run.node) return UI.showMap(false);
    UI.renderMap(); UI.runNode();
  };
  const solo = (asc, slot) => { const r = CM.newRun({ seed: CM.randomSeed(), mode: 'solo', len: CM.ACTS.length, asc: asc || 0 }); if (slot) r.slot = slot; return r; };
  UI.newGame = async slot => { let asc = 0; if (devUnlockAll() || (N.profile.asc || 0) > 0) { asc = await UI.pickAsc(); if (asc == null) return false; } UI.begin(solo(asc, slot)); return true; };
  UI.addMode('solo', { name: '长明', keep: true, again: r => UI.begin(solo(r.asc, r.slot)) });
  UI.showMap = intro => {
    const run = G.run; run.phase = 'map'; run.node = null; G.combat = null;
    UI.save(true); UI.renderMap(); UI.emit('map');
    if (!intro) return;
    const act = actOf(run), asc = run.asc || 0;
    const el = openOv(`<div class="sheet intro" role="dialog" aria-modal="true" aria-label="${act.sub}，${act.name}" tabindex="-1" style="background-image:url(${A.scene(act.scene)})"><div class="in-t"><p>${act.sub}</p><h2>${act.name}</h2><div class="dots" role="img" aria-label="第 ${run.act + 1} 折，共 ${run.len} 折">${Array.from({ length: run.len }, (x, i) => `<i class="${i < run.act ? 'done' : i === run.act ? 'on' : ''}"></i>`).join('')}</div>
      <p class="in-b">${act.blurb}</p>${asc && !run.act ? `<div class="in-asc">${ascBadge(asc)}<p><b>${ascName(asc)}</b>${esc(CM.ASC[asc].d)}${asc > 1 ? '前面几级的规矩也都在。' : ''}</p></div>` : ''}${btn('close', '上台', { icon: 'n_fight' })}</div></div>`, { cls: 'full' });
    el._acts = {};
    A.preload([A.fig('hero'), ...new Set([].concat(...act.easy, ...act.norm))].map(x => (x.indexOf('img/') === 0 ? x : A.fig(CM.ENEMIES[x].art.id))));
  };

  /* ---------- 地图：一卷横着展开的手卷，从左走到右 ---------- */
  const jit = (run, n, k) => ((CM.hash(`${run.seed}|j${run.act}|${n.r}|${n.c}|${k}`) % 1000) / 1000 - 0.5);
  const MW = 1000, MH = 420, ROWS = CM.MAP.ROWS, COLS = CM.MAP.COLS;
  const pos = (run, n) => (n.type === 'boss' ? [885, 215] : [178 + n.r * 95 + jit(run, n, 'x') * 26, 105 + n.c * (210 / (COLS - 1)) + jit(run, n, 'y') * 22]);
  UI.renderMap = () => {
    const run = G.run, map = (G.map = CM.genMap(run.seed, run.act)), act = actOf(run);
    UI.setScene(act.scene, 'dim');
    const open = run.phase === 'map' ? CM.reachable(run, map) : [], isOpen = n => open.indexOf(n) >= 0, been = {}; run.path.forEach(k => (been[k] = 1));
    const all = []; map.rows.forEach(r => r.forEach(n => n && all.push(n)));
    const here = n => run.pos && run.pos.r === n.r && (run.pos.c === n.c || n.type === 'boss');
    let lines = '';
    all.forEach(n => (n.r === ROWS - 1 ? [map.boss] : n.next.map(c => map.rows[n.r + 1][c])).forEach(t => {
      const [x, y] = pos(run, n), [x2, y2] = pos(run, t), dx = x2 - x, dy = y2 - y, L = Math.hypot(dx, dy), g = 25, e = t.type === 'boss' ? 62 : 25;
      const ax = x + dx / L * g, ay = y + dy / L * g, bx = x2 - dx / L * e, by = y2 - dy / L * e, b = jit(run, { r: n.r, c: n.c * 7 + (t.c || 0) }, 'b') * 26;
      const w = been[n.r + '-' + n.c] && been[t.r + '-' + t.c], o = here(n) && isOpen(t);
      lines += `<path class="${w ? 'been' : o ? 'open' : ''}" d="M${ax.toFixed(0)} ${ay.toFixed(0)}Q${((ax + bx) / 2 - dy / L * b).toFixed(0)} ${((ay + by) / 2 + dx / L * b).toFixed(0)} ${bx.toFixed(0)} ${by.toFixed(0)}"/>`;
    }));
    const at = (x, y) => `left:${(x / MW * 100).toFixed(2)}%;top:${(y / MH * 100).toFixed(2)}%`;
    const nodes = all.map(n => { const o = isOpen(n), h = here(n), b = been[n.r + '-' + n.c];
      return `<button class="node ${n.type}${b ? ' been' : ''}${h ? ' here' : ''}${o ? ' open' : ''}" style="${at(...pos(run, n))}" data-act="node" data-r="${n.r}" data-c="${n.c}" data-tip="node|${n.type}"${o ? '' : ' aria-disabled="true" tabindex="-1"'} aria-label="${NODES[n.type][0]}">${ic('n_' + n.type)}${o ? `<b>${NODES[n.type][0]}</b>` : ''}${h ? `<img class="you" src="${A.fig('hero')}" alt="你在这里">` : b ? ic('u_check', 'ck') : ''}</button>`; }).join('');
    const bk = act.boss[0], be = CM.ENEMIES[bk], bo = isOpen(map.boss);
    const boss = `<button class="node boss${bo ? ' open' : ''}" style="${at(885, 215)}" data-act="node" data-r="${ROWS}" data-c="-1" data-tip="txt|${be.name}|${be.trait || NODES.boss[1]}"${bo ? '' : ' aria-disabled="true" tabindex="-1"'} aria-label="头目，${be.name}"><img src="${A.fig(be.art.id)}" alt=""><b>${be.name}</b></button>`;
    UI.mountView(`<section class="mapv">${UI.barHTML()}<div class="mapscroll" id="mapscroll"><div class="map" style="background-image:url(${A.scene('map')})">
      <div class="m-act"><b>${act.name}</b></div>${run.pos ? '' : `<img class="you start" src="${A.fig('hero')}" alt="你在这里" style="${at(118, 250)}">`}
      <svg viewBox="0 0 ${MW} ${MH}" aria-hidden="true">${lines}</svg>${nodes}${boss}</div></div></section>`);
    const f = $('.node.open') || $('.node.here'), w = $('#mapscroll'); if (f && w) w.scrollLeft = Math.max(0, f.offsetLeft - w.clientWidth * 0.4);
  };
  function enterNode(r, c) {
    const run = G.run, map = G.map; if (!run || run.phase !== 'map' || G.busy) return;
    const n = r === ROWS ? map.boss : map.rows[r] && map.rows[r][c];
    if (!n || CM.reachable(run, map).indexOf(n) < 0) return;
    CM.enterNode(run, n); UI.save(false);
    sfx(n.type === 'boss' || n.type === 'elite' ? 'gong' : 'drum');
    UI.runNode();
  }
  UI.runNode = () => {
    const run = G.run, nd = run.node, t = nd.type;
    if (t === 'fight' || t === 'elite' || t === 'boss') return nd.won ? showReward() : UI.startCombat();
    if (nd.done) return nd.pend && nd.pend.length ? showEventRest() : leave();
    return ({ chest: showChest, rest: showRest, shop: showShop }[t] || showEvent)();
  };
  const leave = (UI.leaveNode = () => { closeAll(); UI.showMap(false); });

  /* ---------- 新牌到手 ---------- */
  /* 牌组永远 30 张：新牌已经在箱底，挑一张换下来；不换就留在箱底。咒牌硬缠进来，只能挑挤掉谁 */
  const placeCard = (UI.placeCard = async (k, forced) => {
    const run = G.run, rep = { s: 0, c: 1, u: 2, r: 3 };
    const cards = run.deck.filter(x => !CM.isCurse(x)).sort((a, b) => rep[C[a.id].rar] - rep[C[b.id].rar]);
    const out = await pickCard({ title: forced ? `「${CM.cardName(k)}」缠了进来` : '换下哪一张', sub: forced ? '牌组只放 30 张，挑一张被它挤掉的' : '换下来的收进箱底，以后还能换回来', cards, incoming: k, confirm: forced ? '挤掉它' : '换上', skip: forced ? '' : '先收进箱底' });
    if (forced) CM.forceIn(run, k, out);
    else if (out) { CM.swapCards(run, k, out); toast(`「${CM.cardName(k)}」上台，「${CM.cardName(out)}」进箱底`); }
    else toast(`「${CM.cardName(k)}」收进箱底`);
    UI.save(false); UI.refreshBar();
  });
  const gainCard = (UI.gainCard = (id, up) => placeCard(CM.addCard(G.run, id, up)));
  /* 拿掉一张牌（only：只能拿咒牌），空出来的位置从箱底补 */
  async function dropOne(only, skip) {
    const run = G.run, k = await pickCard({ title: only ? '解哪一张咒' : '拿掉哪一张', sub: '空出来的位置从箱底补', cards: run.deck, ok: only ? CM.isCurse : null, confirm: '拿掉', skip });
    if (!k) return null;
    const pool = run.spare.filter(x => !CM.isCurse(x)); let fill = null;
    if (pool.length) fill = await pickCard({ title: '补哪一张上来', sub: `「${CM.cardName(k)}」没了，从箱底挑一张补上`, cards: pool, confirm: '补上', skip: '补一张一刀' });
    CM.dropCard(run, k, fill); UI.save(false); return k;
  }
  const hone = (skip) => pickCard({ title: '磨哪一出', sub: '升级以后，牌名后面多一个＋', cards: G.run.deck, ok: CM.canUpgrade, upgrade: true, confirm: '磨它', skip });

  /* ---------- 战后 ---------- */
  const gains = rw => `<ul class="gains"><li>${ic('u_gold')}<b>＋${rw.gold}</b><span>铜钱</span></li>${rw.relic ? `<li>${relicHTML(rw.relic)}<b>${R[rw.relic].name}</b><span>${rich(R[rw.relic].d)}</span></li>` : ''}</ul>`;
  function showReward() {
    const run = G.run, nd = run.node, st = nd.rw || (nd.rw = { got: 0, card: 0, brel: 0 }), rw = st.r || (st.r = CM.rewardFor(run));   // 只算一次，刷新再续戏还是同一份
    if (!st.got) { st.got = 1; run.gold += rw.gold; if (rw.relic) CM.gainRelic(run, rw.relic); sfx('coin'); }
    G.combat = null; UI.save(true);
    if (!$('.mapv')) UI.renderMap();
    const boss = nd.type === 'boss', last = boss && run.act >= run.len - 1;
    if (last) return afterReward();
    UI.refreshBar();
    const step = () => (rw.bossRelics && rw.bossRelics.length && !st.brel ? 'brel' : rw.cards.length && !st.card ? 'card' : '');
    const html = () => { const s = step();
      return sheet({ cls: 'wide reward ' + nd.type, title: boss ? '压轴已破' : nd.type === 'elite' ? '硬茬倒了' : '得胜',
        body: gains(rw) + (s === 'brel' ? `<p class="lead">头目留下几件压箱底的行头，带走一件</p><div class="shelf">${rw.bossRelics.map(id => relicCard(id, 'brel', `data-id="${id}"`)).join('')}</div>`
          : s === 'card' ? `<p class="lead">学一招</p><div class="cards deal">${rw.cards.map((k, i) => cardHTML(k, { act: 'rcard', attr: `data-i="${i}" style="--i:${i}"`, eager: true })).join('')}</div>` : ''),
        foot: s === 'card' ? btn('rskip', '都不要', { k: 'pale' }) : s === 'brel' ? '' : btn('rnext', boss ? '往下一折去' : '继续赶路', { icon: 'n_you' }) }); };
    const el = road(html());
    const again = () => { if (!el.parentNode) return; if (!step() && !boss) { closeOv(el, true); return afterReward(); } redraw(el, html()); UI.save(false); UI.refreshBar(); };
    let actBusy = false;
    el._acts = {
      brel(b) { if (st.brel || actBusy) return; st.brel = 1; CM.gainRelic(run, b.dataset.id); sfx('buff'); again(); },
      async rcard(b) { if (st.card || actBusy) return; actBusy = true; st.card = 1; try { const k = rw.cards[+b.dataset.i]; sfx('card'); await gainCard(k.id, k.up); again(); } finally { actBusy = false; } },
      rskip() { if (actBusy) return; st.card = 1; again(); }, rnext() { if (actBusy) return; closeOv(el, true); afterReward(); },
    };
  }
  UI.showReward = showReward;
  function afterReward() {
    const run = G.run;
    if (run.node.type !== 'boss') return leave();
    if (CM.afterBoss(run)) { sfx('gong'); return UI.showMap(true); }
    finishRun();
  }

  /* ---------- 路上的事：左边一幅画，右边说话 ---------- */
  const tale = (art, title, text, inner, foot) => sheet({ cls: 'tale', title: '', body: `<img class="tl-art" src="${A.event(art)}" alt=""><div class="tl-t scroll"><h2>${title}</h2>${text ? `<p class="story">${text}</p>` : ''}${inner}</div>`, foot });
  const opt = (act, icon, t, d, off, attr) => `<button class="opt" data-act="${act}"${attr || ''}${off ? ' disabled' : ''}>${icon ? ic(icon) : ''}<b>${t}</b><span>${rich(d)}</span></button>`;
  const lines = log => `<ul class="log">${(log.length ? log : ['什么也没发生。']).map(t => `<li>${rich(t)}</li>`).join('')}</ul>`;

  function showChest() {
    const run = G.run, rw = CM.rewardFor(run); run.gold += rw.gold; if (rw.relic) CM.gainRelic(run, rw.relic);
    run.node.done = 1; UI.save(false); sfx('coin'); UI.refreshBar();
    road(tale('trunk', '戏箱', '箱盖没锁。里面的东西归你了。', gains(rw) + `<div class="opts">${btn('go', '合上箱盖', { icon: 'n_you' })}</div>`))._acts = { go: leave };
  }
  function showRest() {
    const run = G.run, heal = CM.restHeal(run), no = CM.has(run, 'mask'), can = run.deck.some(CM.canUpgrade), get = Math.min(heal, run.maxHp - run.hp);
    const el = road(tale('rest', '歇脚', '幕后有一张条凳，一壶温着的茶。锣鼓声隔着几层布，听起来很远。', `<div class="opts">` +
      opt('tea', 'u_heal', '喝茶', no ? '戴着无常面具，喝不下去' : get ? `回复 ${get} 点生命` : '你没受伤，坐一会儿就走', no) + opt('hone', 'u_upgrade', '磨戏', can ? '挑一张牌升级' : '牌都磨过了', !can) +
      (no && !can ? opt('go', 'n_you', '接着赶路', '什么也不做') : '') + '</div>'));
    const done = () => { run.node.done = 1; leave(); };
    let restBusy = false;
    el._acts = { go: done, tea() { if (restBusy) return; CM.heal(run, heal); sfx('heal'); toast(get ? `回复 ${get} 点生命` : '歇了一会儿'); done(); },
      async hone() { if (restBusy) return; restBusy = true; try { const k = await hone('再想想'); if (!k) return; k.up = 1; sfx('buff'); toast(`「${CM.cardName(k)}」磨好了`); done(); } finally { restBusy = false; } } };
  }
  function showShop() {
    const run = G.run, nd = run.node, sh = nd.shop || (nd.shop = CM.shopFor(run)), sold = nd.sold || (nd.sold = []), has = k => sold.indexOf(k) >= 0, pr = p => CM.price(run, p);
    const tag = p => `<span class="price${run.gold < p ? ' no' : ''}">${ic('u_gold')}${p}</span>`, wrap = (key, inner, p) => `<div class="item${has(key) ? ' sold' : ''}">${inner}${has(key) ? '<span class="price">卖掉了</span>' : tag(p)}</div>`;
    const curse = () => run.deck.some(CM.isCurse);
    const html = () => sheet({ cls: 'full shop', title: '货郎', sub: '“随便看，都是好东西。”', head: `<span class="purse">${ic('u_gold')}<b>${run.gold}</b></span>`,
      body: `<div class="cards">${sh.cards.map((k, i) => wrap('c' + i, cardHTML(k, { act: 'buyc', attr: `data-i="${i}"`, off: has('c' + i) || run.gold < pr(k.price), eager: true }), pr(k.price))).join('')}</div>
        <div class="shelf">${sh.relics.map((x, i) => wrap('r' + i, relicCard(x.id, 'buyr', `data-i="${i}"${has('r' + i) || run.gold < pr(x.price) ? ' aria-disabled="true"' : ''}`), pr(x.price))).join('')}
        ${wrap('x', `<div class="goods tap" data-act="buyx" role="button" tabindex="0"${curse() && !has('x') && run.gold >= pr(run.removeCost) ? '' : ' aria-disabled="true"'}>${ic('u_trash', 'big')}<h5>解咒</h5><p>${curse() ? '拿掉牌组里的一张咒牌，空位从箱底补。' : '你的牌组里没有咒牌。'}</p></div>`, pr(run.removeCost))}</div>`,
      foot: btn('go', '走了', { icon: 'n_you' }) });
    const el = road(html()), again = () => { redraw(el, html()); UI.save(false); UI.refreshBar(); };
    const pay = p => { if (run.gold < p) { toast('铜钱不够'); return false; } run.gold -= p; sfx('coin'); return true; };
    let shopBusy = false;
    el._acts = {
      async buyc(b) { if (shopBusy) return; const i = +b.dataset.i, k = sh.cards[i]; if (!k || has('c' + i) || !pay(pr(k.price))) return; shopBusy = true; try { sold.push('c' + i); const nk = CM.addCard(run, k.id, k.up); again(); await placeCard(nk); again(); } finally { shopBusy = false; } },
      buyr(b) { if (shopBusy) return; const i = +b.dataset.i, x = sh.relics[i]; if (!x || has('r' + i) || !pay(pr(x.price))) return; sold.push('r' + i); CM.gainRelic(run, x.id); toast(`买下「${R[x.id].name}」`); again(); },
      async buyx() { if (shopBusy) return; const p = pr(run.removeCost); if (has('x') || !curse()) return; if (run.gold < p) return toast('铜钱不够'); shopBusy = true; try { if (!(await dropOne(true, '算了'))) return; pay(p); run.removeCost += 25; sold.push('x'); again(); } finally { shopBusy = false; } },
      go() { if (shopBusy) return; nd.done = 1; leave(); },
    };
  }

  function showEvent() {
    const run = G.run, ev = CM.eventFor(run);
    const el = road(tale(ev.id, ev.name, ev.text, `<div class="opts" id="ev-o">${ev.opts.map((o, i) => opt('evo', '', o.t, o.d, o.need && !o.need(run), ` data-i="${i}"`)).join('')}</div>`));
    el._acts = { go: leave,
      async evo(b) {
        const o = ev.opts[+b.dataset.i]; if (run.node.done || (o.need && !o.need(run))) return;
        if (run.evSeen.indexOf(ev.id) < 0) run.evSeen.push(ev.id);
        run.node.done = 1; sfx('click');
        const res = CM.runOps(run, o.ops, CM.rngFor(run, `evr|${run.act}|${run.node.r}|${run.node.c}`));
        /* 还要玩家挑牌才算完的事先记进存档：挑到一半页面没了，续戏时接着挑 */
        run.node.evn = ev.name; run.node.eva = ev.id; run.node.pend = res.pending.filter(p => p.k !== 'gain');
        UI.save(false); UI.refreshBar();
        await settle(res.pending, res.log); evDone(el, res.log);
      } };
  }
  async function settle(list, log) {
    const run = G.run, nd = run.node;
    for (const p of list) {
      if (p.k === 'gain') { await placeCard(p.card, p.forced); continue; }
      if (p.k === 'remove') { const k = await dropOne(!!p.only, '不拿了'); if (k) log.push(`拿掉了「${CM.cardName(k)}」`); }
      if (p.k === 'upgrade' && run.deck.some(CM.canUpgrade)) { const k = await hone(); if (k) { k.up = 1; log.push(`「${CM.cardName(k)}」磨好了`); } }
      if (p.k === 'rare') { const k = await pickCard({ title: '学哪一手绝活', cards: p.cards, confirm: '学这个', flat: true }); if (nd.pend) nd.pend.shift(); if (k) { const nk = CM.addCard(run, k.id, k.up); UI.save(false); await placeCard(nk); log.push(`学会了「${CM.cardName(k)}」`); } continue; }
      if (nd.pend) nd.pend.shift(); UI.save(false);
    }
    delete nd.pend; UI.save(false); UI.refreshBar();
  }
  const evDone = (el, log) => { const b = $('#ev-o', el); if (b) b.innerHTML = lines(log) + btn('go', '继续赶路', { icon: 'n_you' }); };
  async function showEventRest() {
    const nd = G.run.node, log = [], el = road(tale(nd.eva || 'other', nd.evn || '奇遇', '上回这桩事办到一半，接着把它了结。', '<div class="opts" id="ev-o"></div>'));
    el._acts = { go: leave }; await settle(nd.pend.slice(), log); evDone(el, log.length ? log : ['这桩事了结了。']);
  }

  /* ---------- 散戏 ---------- */
  function scoreParts(run, total) {
    const won = run.over === 'won', asc = run.asc || 0, s = run.stats;
    const p = [[`走了 ${run.floor} 步`, run.floor * 10], [`硬茬 ${s.elites} 个`, s.elites * 40], [`头目 ${s.bosses} 个`, s.bosses * 120], ['剩下的铜钱', Math.floor(run.gold / 5)]];
    if (won) p.push(['演到底', 300], ['剩下的生命', run.hp * 2], [ascName(asc), asc * 100]);
    const out = p.filter(x => x[1]); return out.reduce((a, x) => a + x[1], 0) === total ? out : [];   // 对不上总分就不摆
  }
  function finishRun() {
    const run = G.run, m = UI.modeOf(run), won = run.over === 'won', one = run.len === 1, asc = run.asc || 0, act = actOf(run); UI.save(false);
    const rec = N.recordRun(run, (m.score || CM.score)(run)), up = rec.ascUp || 0; CM.saves.drop(run);
    G.combat = null; UI.combatOff(); closeAll(); UI.setScene(won ? 'win' : 'lose'); sfx(won ? 'win' : 'lose');
    const own = (m.finish && m.finish(run, rec)) || {};
    const t = Math.round((run.ms || 0) / 1000), tm = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const st = (i, v, l) => `<div>${ic(i)}<b>${v}</b><span>${l}</span></div>`;
    const title = own.title || (won ? (one ? '满堂彩' : '长明不灭') : '戏散了'), text = own.text || (won ? (one ? '台下有人叫了一声好。灯还亮着。' : '你把自己的影子添进了灯里。幕又亮了起来，比从前更亮。') : '你的边缘一点点淡下去，最后只剩幕上一块发白的印子。');
    UI.mountView(`<section class="fin ${won ? 'won' : 'dead'}"><div class="fin-t"><p>${run.mode !== 'solo' ? esc(m.name) : won ? '灯芯' : `${act.sub} ${act.name}`}${ascBadge(asc)}</p>
      <h1>${title}</h1><p class="fin-l">${text}</p></div>
      <div class="fin-p sheet"><div class="body scroll">${up ? `<div class="fin-up"><img src="${A.ui('lan1')}" alt=""><p><b>${ascName(up)}的灯亮了</b>${esc(CM.ASC[up].name)}：${esc(CM.ASC[up].d)}</p></div>` : ''}
        <div class="score"><b>${rec.score}</b>${rec.better && rec.score ? '<em>新纪录</em>' : ''}</div>
        ${own.html || `<div class="stats">${st('n_you', run.floor, '步')}${st('i_atk', run.stats.kills, '放倒')}${st('u_deck', run.deck.length + run.spare.length, '张牌')}${st('u_fast', tm, '用时')}</div>
        <ul class="parts">${scoreParts(run, rec.score).map(p => `<li><span>${esc(p[0])}</span><b>${p[1]}</b></li>`).join('')}</ul>`}</div>
      <footer><button class="btn pale" data-cm-auto data-act="devauto" aria-label="AUTO" aria-pressed="false" hidden><span>AUTO</span></button>${btn('home', '回开场', { k: 'pale' })}${own.foot != null ? own.foot : up ? btn('ascgo', `打${ascName(up)}`) : m.again ? btn('again', '再来一场') : ''}</footer></div></section>`);
    UI.fin = { run, up }; UI.emit('finish', { run, rec });
  }
  UI.finishRun = finishRun;

  UI.addMenu({ id: 'board', icon: 'u_rank', text: '英雄榜', act: 'board', order: 80 });
  UI.addMenu({ id: 'book', icon: 'u_codex', text: '戏谱', act: 'book', order: 90 });
  Object.assign(UI.ACT, {
    start() { UI.showSlots(); },
    continue() { const r = CM.saves.last(); if (r) UI.resumeRun(r); else UI.showTitle(); },
    home() { if (G.run && !G.run.over) UI.save(true); UI.showTitle(); },
    again() { if (!UI.fin || !UI.fin.run) return; const r = UI.fin.run; UI.modeOf(r).again(r); },
    ascgo() { if (!UI.fin || !UI.fin.run) return; store.set('ascPick', UI.fin.up); UI.begin(solo(UI.fin.up, UI.fin.run.slot)); },
    node(b) { enterNode(+b.dataset.r, +b.dataset.c); },
  });
})(typeof window !== 'undefined' ? window : globalThis);
