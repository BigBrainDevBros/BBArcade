/* 《长明》战术的样子：打仗时台边的提示，戏谱里的「战术」和「心得」两页。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, G = CM.G, A = CM.assets, C = CM.CARDS, T = CM.tactics, ic = A.ic;
  const { $, $$, esc, btn, sheet, openOv, closeOv, toast, tabsHTML } = UI;
  const plain = s => String(s).replace(/<[^>]+>/g, '').replace(/\|/g, ' ');
  const COST = { '-1': 'X' };

  /* 小牌：画、名字、费用，右下角可以盖一个次序 */
  const small = (k, o) => { o = o || {}; const d = C[k.id], cost = CM.cardCost(k), n = CM.cardName(k);
    return `<${o.act ? `button data-act="${o.act}"` : 'span'}${o.attr ? ' ' + o.attr : ''} class="tc-k t-${d.type}${o.cls ? ' ' + o.cls : ''}" data-tip="txt|${esc(n)}|${esc(plain(CM.cardDesc(k)))}">` +
      `<img src="${A.card(d.art || k.id)}" alt="" loading="lazy" draggable="false">${cost === -2 ? '' : `<i>${COST[cost] || cost}</i>`}<b>${esc(n)}</b>${o.n ? `<em>${o.n}</em>` : ''}</${o.act ? 'button' : 'span'}>`; };

  /* ================= 台边的提示 ================= */
  let memo = null;
  const isPlayer = c => c && !c.over && c.phase === 'player';
  function advice(c, t) {
    const key = [t.id, t.at || 0, c.turn, c.playSeq, c.drawPile.length, T._.sig(c)].join('|');
    if (!memo || memo.c !== c || memo.key !== key) memo = { c, key, list: T.suggest(c, G.run, t) };
    return memo.list;
  }
  /* 要打谁：在它身上盖同样的次序 */
  function aim(list) {
    $$('.tc-aim').forEach(x => x.remove());
    const by = {}; list.forEach((s, i) => { if (s.target) (by[s.target] = by[s.target] || []).push(i + 1); });
    Object.keys(by).forEach(uid => { const u = $('#u-' + uid); if (!u) return; const i = document.createElement('span'); i.className = 'tc-aim'; i.innerHTML = by[uid].map(n => `<i>${n}</i>`).join(''); u.appendChild(i); });
  }
  function clear() { UI.markCards([]); aim([]); const d = $('#endturn'); if (d) d.classList.remove('tc-end'); }
  function panel(c) {
    if (UI.modeOf(G.run).noHint) return '';
    if (!T.on) { clear(); return `<button class="tc-lamp" data-act="tcOn" aria-pressed="false" aria-label="出牌提示" data-tip="txt|出牌提示|点一下就亮，告诉你先出哪张。键盘按 T。">${ic(T.cur.icon)}</button>`; }
    const t = T.cur, list = isPlayer(c) ? advice(c, t) : [], names = list.map((s, i) => { const k = c.hand.find(x => x.uid === s.uid) || { id: 'strike' }; return `${i + 1} ${CM.cardName(k)}：${s.why}`; });
    UI.markCards(list.map((s, i) => ({ uid: s.uid, n: i + 1 }))); aim(list);
    const d = $('#endturn'); if (d) d.classList.toggle('tc-end', !list.length);
    return `<button class="tc-lamp on" data-act="tcOn" aria-pressed="true" aria-label="收起出牌提示" data-tip="txt|收起提示|键盘按 T。">${ic(t.icon)}</button>` +
      `<button class="tc-say" data-act="tcBook" aria-label="换一套战术" data-tip="txt|${esc(t.name)}|${esc(names.length ? names.join('；') : '剩下的先留着，结束回合。')}">${list.length ? '<b>1</b>' : ''}<span aria-live="polite">${esc(list.length ? list[0].why : '可以收手了')}</span></button>`;
  }
  const flip = () => { T.setOn(!T.on); UI.sfx('click'); if (UI.syncPanels) UI.syncPanels(); if (!T.on) clear(); };

  /* ================= 试一手：拿一手牌看看这套战术怎么出 ================= */
  const S = { id: '', seed: 1, undo: [] };
  function sample(t) {
    const live = G.combat;
    if (isPlayer(live) && !G.busy && S.seed === 1) return { c: live, live: true };
    const r = new CM.Rng(CM.hash('try|' + S.seed)), g = /^b_/.test(t.id) ? t.icon.slice(2) : '';
    const want = t.rules.filter(x => T._.isCard(x.p)).map(x => x.p.slice(2));
    const run = CM.newRun({ seed: 'try' + S.seed, len: 5, asc: 0 }); run.node = { type: 'fight', r: 1, c: 0 }; run.relics = [];
    if (G.run && !G.run.over && G.run.deck && !g) run.deck = G.run.deck.map(k => ({ id: k.id, up: k.up }));
    else { const pool = Object.keys(C).filter(id => C[id].rar !== 'x' && C[id].rar !== 's' && (CM.GROUPS[g] ? C[id].g === g : true)); const add = want.concat(want); while (add.length < 16) add.push(r.pick(pool)); run.deck = run.deck.slice(0, 14).concat(add.slice(0, 16).map(id => ({ id, up: 0 }))); }
    const keys = Object.keys(CM.ENEMIES).filter(k => !CM.ENEMIES[k].boss && !CM.ENEMIES[k].elite && !CM.ENEMIES[k].phase2);
    const c = CM.newCombat(run, r.next() < 0.45 ? [r.pick(keys), r.pick(keys)] : [r.pick(keys)], new CM.Rng(CM.hash('hand|' + S.seed)));
    c.start();
    c.alive().forEach(e => { if (r.next() < 0.5) e.st.thread = 1 + r.int(5); if (r.next() < 0.4) e.st.burn = 2 + r.int(8); e.hp = Math.max(8, Math.round(e.hp * (0.35 + r.next() * 0.65))); });
    if (r.next() < 0.3) c.player.hp = 24;
    c.turn = 1 + r.int(4);
    return { c, live: false };
  }
  function tryHTML(t) {
    const s = sample(t), c = s.c, list = T.suggest(c, c.run, t), at = {}; list.forEach((x, i) => { at[x.uid] = i + 1; });
    const foe = e => { const it = c.intent(e); return `<span class="tc-foe"><img src="${A.fig(e.art.id)}" alt=""><b>${esc(e.name)}</b><small>${ic(it.dmg ? 'i_atk' : 'i_unknown')}${it.dmg ? it.dmg + (it.hits > 1 ? '×' + it.hits : '') : ''}${ic('u_hp')}${e.hp}${['thread', 'burn', 'expose'].map(k => (e.st[k] ? ic('s_' + k) + e.st[k] : '')).join('')}</small></span>`; };
    const who = x => { const e = c.enemies.find(z => z.uid === x.target); return e && c.alive().length > 1 ? `<u>${esc(e.name)}</u>` : ''; };
    return `<section class="tc-try"><h3>${ic('u_help')}${s.live ? '现在这一手' : '试一手'}<button class="tc-mini" data-act="tcDeal">${ic('u_swap')}换一手</button></h3>` +
      `<div class="tc-table"><div class="tc-foes">${c.alive().map(foe).join('')}</div><div class="tc-hand">${c.hand.map(k => small(k, { n: at[k.uid], cls: at[k.uid] ? 'go' : '' })).join('')}</div></div>` +
      `<ol class="tc-why">${list.map((x, i) => { const k = c.hand.find(z => z.uid === x.uid) || c.drawPile.concat(c.exh).find(z => z.uid === x.uid); return `<li><i>${i + 1}</i><b>${k ? CM.cardName(k) : ''}</b>${who(x)}<span>${esc(x.why)}</span></li>`; }).join('') || '<li><span>这一手一张也不打，敲鼓。</span></li>'}</ol></section>`;
  }

  /* ================= 戏谱里的「战术」 ================= */
  const own = id => !/^b_/.test(id);
  const chip = (o, icon, text, act, i, cls) => (act ? `<button class="tc-c ${cls || ''}" data-act="${act}" data-i="${i}">` : `<span class="tc-c ${cls || ''}">`) + (icon ? ic(icon) : '') + `<span>${esc(text)}</span>` + (act ? '</button>' : '</span>');
  const pickIcon = p => (T._.isCard(p) ? 'g_' + C[p.slice(2)].g : T.PICK[p].icon);
  /* 要不要问打谁：格挡、功牌、抽牌这些不用挑对手 */
  const aims = p => (T._.isCard(p) ? !!C[p.slice(2)].t : !/^(pow|block|draw|aoe)$/.test(p));
  function ruleHTML(r, i, n, edit) {
    const say = T.say(r), w = T.WHEN[r.w];
    return `<li class="tc-r${r.h ? ' hold' : ''}"><i class="tc-no">${i + 1}</i>` + chip(r, w.icon, say.when, edit && 'tcWhen', i, 'w') +
      (edit && w.n ? `<span class="tc-step"><button data-act="tcN" data-i="${i}" data-d="-1" class="less" aria-label="少一点"${r.n <= w.n[1] ? ' disabled' : ''}></button><b>${r.n}</b><button data-act="tcN" data-i="${i}" data-d="1" class="more" aria-label="多一点"${r.n >= w.n[2] ? ' disabled' : ''}></button></span>` : '') +
      (edit ? `<button class="tc-do" data-act="tcHold" data-i="${i}" aria-label="${r.h ? '改成打出去' : '改成留着'}" data-tip="txt|${r.h ? '留着' : '打'}|${r.h ? '这时候不推荐它。点一下改成打。' : '点一下改成留着不打。'}">${r.h ? '留着' : '就打'}</button>` : `<span class="tc-do">${r.h ? '留着' : '就打'}</span>`) +
      chip(r, pickIcon(r.p), say.pick, edit && 'tcPickCard', i, 'p') +
      (r.h || !aims(r.p) ? '' : edit ? chip(r, T.FOE[r.t].icon, r.t === 'auto' ? '打谁看着办' : '对付' + T.FOE[r.t].t, 'tcFoe', i, 'f') : say.foe ? chip(r, T.FOE[r.t].icon, '对付' + say.foe, '', i, 'f') : '') +
      (edit ? `<span class="tc-ops"><button data-act="tcUp" data-i="${i}" class="up" aria-label="往上挪"${i ? '' : ' disabled'}></button><button data-act="tcDown" data-i="${i}" class="down" aria-label="往下挪"${i < n - 1 ? '' : ' disabled'}></button><button data-act="tcCut" data-i="${i}" aria-label="去掉这一条">${ic('u_close')}</button></span>` : '') + '</li>';
  }
  function pageHTML() {
    const mine = T.list(); let t = T.get(S.id); if (!t) { t = T.cur; S.id = t.id; S.undo = []; }
    const edit = own(t.id), use = T.cur.id;
    const item = x => `<button class="tc-it${x.id === t.id ? ' on' : ''}" data-act="tcSee" data-id="${x.id}" aria-pressed="${x.id === t.id}">${ic(x.icon || 'u_user')}<b>${esc(x.name)}</b>${x.id === use ? `<em>在用</em>` : ''}</button>`;
    const left = `<nav class="tc-list"><h4>现成的</h4>${T.BUILTIN.map(item).join('')}<h4>自己写的<small>${mine.length}/${T.MAX.list}</small></h4>${mine.map(item).join('')}<button class="tc-it new" data-act="tcNew"${T.full() ? ' disabled' : ''}><i class="tc-plus"></i><b>写一套新的</b></button></nav>`;
    const name = edit ? `<input class="tc-name" id="tc-name" value="${esc(t.name)}" maxlength="${T.MAX.name}" aria-label="战术的名字" autocomplete="off" spellcheck="false">` : `<h2>${esc(t.name)}</h2>`;
    const head = `<header class="tc-head">${edit ? '' : ic(t.icon, 'big')}${name}<span class="tc-tools">` +
      (edit ? `<button class="ib" data-act="tcUndo" aria-label="撤回上一步" data-tip="txt|撤回上一步|"${S.undo.length ? '' : ' disabled'}>${ic('u_back')}</button><button class="ib" data-act="tcCopy" aria-label="抄一份" data-tip="txt|抄一份|"${T.full() ? ' disabled' : ''}>${ic('u_boxdeck')}</button><button class="ib" data-act="tcDel" aria-label="删掉这套" data-tip="txt|删掉这套|">${ic('u_trash')}</button>` : btn('tcCopy', '照着改一套', { k: 'pale', off: T.full() })) +
      (t.id === use ? `<span class="tc-using">${ic('u_check')}正在用</span>` : btn('tcUse', '用这套')) + '</span></header>';
    const rows = t.rules.length ? `<ol class="tc-rules">${t.rules.map((r, i) => ruleHTML(r, i, t.rules.length, edit)).join('')}</ol>` : '';
    const add = edit ? (t.rules.length < T.MAX.rules ? `<button class="tc-add" data-act="tcAdd"><i class="tc-plus"></i>加一条</button>` : '') : '';
    const rest = edit ? `<button class="toggle tc-rest" data-act="tcRest" role="switch" aria-checked="${t.rest}">${ic('u_codex')}<b>哪条都用不上时，按「看局面」来</b><i class="sw${t.rest ? ' on' : ''}"></i></button>` : t.rules.length ? `<p class="tc-foot">${ic('u_codex')}哪条都用不上时，按「看局面」来</p>` : '';
    return `<div class="tc-page">${left}<div class="tc-main">${head}${t.say ? `<p class="tc-lead">${esc(t.say)}</p>` : ''}${edit && !t.rules.length ? '<p class="tc-lead">从上往下看，先对上哪条，就照哪条打。</p>' : ''}${rows}${add}${rest}${tryHTML(t)}</div></div>`;
  }

  /* 改动马上存。改之前的样子留着，好撤回 */
  const ovOf = () => $$('#overlays > .ov').find(o => $('.tc-page', o));
  const draw = () => { const o = ovOf(); if (o && o._page) o._page(); };
  function keep(t, fn) { const now = JSON.parse(JSON.stringify(t)), was = JSON.stringify({ name: t.name, rest: t.rest, rules: t.rules }); fn(now); const s = T.put(now); if (!s) { toast('这套太长了，存不下'); return null; } S.undo.push(was); if (S.undo.length > 30) S.undo.shift(); return s; }
  const change = fn => { const t = T.get(S.id); if (!t || !own(t.id)) return; if (keep(t, fn)) { UI.sfx('click'); draw(); } };
  const focus = sel => { const x = $(sel, ovOf() || document); if (x) x.focus(); };
  const freeName = base => { const has = T.list().map(t => t.name); let n = base, i = 2; while (has.indexOf(n) >= 0) n = base.slice(0, 8) + i++; return n; };
  function born(t) { const s = T.put(t); if (!s) { toast('最多写 ' + T.MAX.list + ' 套，先删一套'); return; } S.id = s.id; S.undo = []; draw(); const i = $('#tc-name'); if (i) { i.focus(); i.select(); } }

  /* 挑一样：图标加字的格子 */
  function choose(title, html, cb, cls) {
    const el = openOv(sheet({ cls: cls || 'mid', title, x: true, body: html }));
    el._acts = { tcGet(b) { const v = b.dataset.v; closeOv(el); cb(v); } }; return el;
  }
  const grid = (table, now) => `<div class="tc-grid">${Object.keys(table).map(k => `<button class="tc-o${k === now ? ' on' : ''}" data-act="tcGet" data-v="${k}">${ic(table[k].icon)}<span>${esc(table[k].t.replace(' # ', '几').replace('#', '几'))}</span></button>`).join('')}</div>`;
  function chooseCard(now, hold, cb) {
    let tab = T._.isCard(now) ? C[now.slice(2)].g : 'kind';
    const tabs = [['kind', '一类牌', 'u_deck']].concat(Object.keys(CM.GROUPS).filter(g => Object.keys(C).some(id => C[id].g === g && C[id].rar !== 'x')).map(g => [g, CM.GROUPS[g].full, 'g_' + g]));
    const body = () => (tab === 'kind' ? grid(T.PICK, now) : `<div class="tc-hand pick">${UI.sortCards(Object.keys(C).filter(id => C[id].g === tab && C[id].rar !== 'x').map(id => ({ id, up: 0 }))).map(k => small(k, { act: 'tcGet', attr: `data-v="c:${k.id}"`, cls: 'c:' + k.id === now ? 'go' : '' })).join('')}</div>`);
    const html = () => sheet({ cls: 'wide tc-choose', title: hold ? '留哪张' : '打哪张', x: true, head: tabsHTML(tabs, tab), body: body() }), el = openOv(html());
    el._acts = { tab(b) { tab = b.dataset.t; UI.redraw(el, html()); UI.sfx('click'); }, tcGet(b) { const v = b.dataset.v; closeOv(el); cb(v); } };
  }
  const at = b => +b.dataset.i;
  const ACTS = {
    tcSee(b) { S.id = b.dataset.id; S.undo = []; UI.sfx('click'); draw(); },
    tcUse() { T.use(S.id); if (G.combat && !T.on) T.setOn(true); UI.sfx('click'); draw(); if (UI.syncPanels) UI.syncPanels(); },
    tcNew() { born({ name: freeName('我的打法'), rest: true, rules: [{ w: 'danger', p: 'block', t: 'auto' }, { w: 'always', p: 'atk', t: 'low' }] }); },
    tcCopy() { const t = T.get(S.id); born({ name: freeName(t.name.slice(0, 6) + '改'), rest: t.rest, rules: t.rules }); },
    async tcDel() { const t = T.get(S.id); if (!(await UI.confirmBox('删掉这套', `「${esc(t.name)}」删了就找不回来。`, '删掉', '留着'))) return; T.remove(t.id); S.id = ''; S.undo = []; draw(); },
    tcUndo() { const t = T.get(S.id), was = S.undo.pop(); if (!t || !was) return; T.put(Object.assign({}, t, JSON.parse(was))); UI.sfx('click'); draw(); },
    tcAdd() { change(t => { t.rules.push({ w: 'always', p: 'any', t: 'auto', n: 0, h: 0 }); }); focus('.tc-r:last-child .w'); },
    tcCut(b) { change(t => { t.rules.splice(at(b), 1); }); },
    tcUp(b) { const i = at(b); change(t => { t.rules.splice(i - 1, 0, t.rules.splice(i, 1)[0]); }); focus(`[data-act="tcUp"][data-i="${i - 1}"]`); },
    tcDown(b) { const i = at(b); change(t => { t.rules.splice(i + 1, 0, t.rules.splice(i, 1)[0]); }); focus(`[data-act="tcDown"][data-i="${i + 1}"]`); },
    tcN(b) { const i = at(b), d = +b.dataset.d; change(t => { const r = t.rules[i], w = T.WHEN[r.w].n; r.n = Math.max(w[1], Math.min(w[2], r.n + d * w[3])); }); focus(`[data-act="tcN"][data-i="${i}"][data-d="${d}"]`); },
    tcHold(b) { const i = at(b); change(t => { t.rules[i].h = t.rules[i].h ? 0 : 1; }); focus(`[data-act="tcHold"][data-i="${i}"]`); },
    tcRest() { change(t => { t.rest = !t.rest; }); focus('[data-act="tcRest"]'); },
    tcWhen(b) { const i = at(b), r = T.get(S.id).rules[i]; choose('什么时候', grid(T.WHEN, r.w), v => { change(t => { if (t.rules[i].w !== v) { t.rules[i].w = v; t.rules[i].n = 0; } }); focus(`[data-act="tcWhen"][data-i="${i}"]`); }, 'wide'); },
    tcPickCard(b) { const i = at(b), r = T.get(S.id).rules[i]; chooseCard(r.p, r.h, v => { change(t => { t.rules[i].p = v; }); focus(`[data-act="tcPickCard"][data-i="${i}"]`); }); },
    tcFoe(b) { const i = at(b), r = T.get(S.id).rules[i]; choose('打谁', grid(T.FOE, r.t), v => { change(t => { t.rules[i].t = v; }); focus(`[data-act="tcFoe"][data-i="${i}"]`); }, 'small'); },
    tcDeal() { S.seed++; UI.sfx('card'); draw(); focus('[data-act="tcDeal"]'); },
  };

  /* ================= 戏谱里的「心得」 ================= */
  const card = id => ({ id: id.replace('+', ''), up: /\+$/.test(id) ? 1 : 0 });
  const KIND = { 选牌: 'u_deck', 次序: 'u_daily', 连招: 'g_tempo' };
  function tipsHTML() {
    let n = 0;
    return `<div class="tc-tips">${Object.keys(KIND).map(g => `<section><h3>${ic(KIND[g])}${g}</h3>${T.TIPS.filter(t => t.k === g).map(t => { n++;
      const top = t.a ? Math.max(t.a[0], t.b[0]) : 1, bar = (x, cls) => `<li class="${cls}"><span>${x[1]}</span><i style="--w:${Math.max(8, Math.round(x[0] / top * 100))}%"></i><b>${x[0]}</b></li>`;
      return `<article><i class="tc-no">${n}</i><div><h4>${esc(t.name)}</h4><div class="tc-seq${t.k === '选牌' || !t.a ? '' : ' then'}">${t.cards.map(id => small(card(id))).join('')}</div><p>${esc(t.text)}</p>${t.a ? `<ul class="tc-cmp"><small>${esc(t.unit)}</small>${bar(t.a, 'a')}${bar(t.b, 'b')}</ul>` : ''}</div></article>`; }).join('')}</section>`).join('')}</div>`;
  }

  CM.ready(() => {
    UI.addPage({ id: 'tips', name: '心得', icon: 'u_help', order: 30, html: tipsHTML, acts: {} });
    UI.addPage({ id: 'tactics', name: '战术', icon: 's_prompter', order: 40, html: pageHTML, acts: ACTS });
    UI.addPanel({ id: 'tactics', html: panel });
    UI.ACT.tcOn = flip;
    UI.ACT.tcBook = () => { S.id = T.cur.id; S.seed = 1; UI.showBook('tactics'); };
    UI.on('combat', () => { memo = null; });
    UI.on('combat-end', clear);
    UI.on('net', () => { T.pull(); });
    document.addEventListener('change', ev => { const x = ev.target; if (x && x.id === 'tc-name') { const t = T.get(S.id); if (t && own(t.id) && x.value.trim() && x.value.trim() !== t.name) keep(t, z => { z.name = x.value; }); draw(); } });
    document.addEventListener('keydown', ev => { if ((ev.key === 't' || ev.key === 'T') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && G.combat && $('.combat') && !$('#overlays > .ov') && !/INPUT|TEXTAREA/.test((ev.target || {}).tagName || '')) flip(); });
  });
  UI.showTactics = id => { if (id) S.id = id; return UI.showBook('tactics'); };
})(window);
