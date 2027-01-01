/* 《长明》打仗的画面：规则引擎算完一步，吐出一串 fx，这里一条条演出来。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, G = CM.G, A = CM.assets, C = CM.CARDS, N = CM.net, ST = CM.STATUS, ic = A.ic;
  const { $, $$, esc, wait, sfx, toast, stIcon, cardHTML, sheet, openOv, stack } = UI;

  let c = null, sel = null, shown = new Map();
  const unitEl = u => $(u.isPlayer ? '#u-p' : '#u-' + u.uid);
  const snap = u => ({ hp: u.hp, block: u.block, st: Object.assign({}, u.st) });
  const replayAnim = (el, cls, ms) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms * G.spd); };

  /* ---------- 对手头顶：下一步要干什么 ---------- */
  const IT = { atk: '', atkdebuff: '还会给你添点麻烦。', atkdef: '同时给自己加格挡。', def: '它要防守，这回合不打你。', buff: '它要给自己或同伙加强。', debuff: '它要给你添麻烦，不直接打你。', summon: '它要叫帮手上台。', charge: '它在憋一个大的，下一手会很疼。', stun: '它晕着，这回合什么也做不了。' };
  const intentHTML = e => {
    if (e.dead || !c || c.over) return '';
    const it = c.intent(e), icon = A.hasIcon('i_' + it.it) ? 'i_' + it.it : 'i_unknown';
    return `<span class="intent ${it.it}" data-tip="intent|${e.uid}">${ic(icon)}${it.dmg != null ? `<b>${it.dmg}${it.hits > 1 ? `<small>×${it.hits}</small>` : ''}</b>` : ''}</span>`;
  };
  const foeOf = uid => c && c.enemies.find(e => e.uid === uid);
  UI.intentTip = uid => { const e = foeOf(uid); if (!e) return ''; const it = c.intent(e);
    return `<h6>${esc(it.name)}</h6><p>${it.dmg != null ? `打你 <b>${it.dmg}</b> 点${it.hits > 1 ? `，连打 ${it.hits} 下，一共 <b>${it.dmg * it.hits}</b> 点` : ''}。` : ''}${IT[it.it] || ''}${it.mix ? '还会打乱你的牌库。' : ''}</p>`; };
  UI.foeTip = uid => { const e = foeOf(uid); return e ? `<h6>${esc(e.name)}</h6><p>${UI.rich(e.def.trait || '')}</p>` : ''; };

  /* ---------- 人物、生命、状态 ---------- */
  const lives = e => { if (!e.def) return ''; const two = e.def.phase2 || e.again != null; return two ? `<span class="life${e.p2 || e.again ? ' out' : ''}" data-tip="txt|${e.p2 || e.again ? '最后一口气' : '还有一口气'}|${e.p2 || e.again ? '它倒下过一次了，再倒就起不来。' : '打倒它一次，它还会再站起来。'}">${ic('s_everlamp')}</span>` : ''; };
  const stHTML = st => Object.keys(st).filter(k => st[k] > 0 && ST[k]).map(k => `<span class="st${ST[k].bad ? ' bad' : ''}" data-k="${k}" data-tip="st|${k}|${st[k]}">${ic(stIcon(k))}<b>${st[k]}</b></span>`).join('');
  const threads = n => { n = Math.min(10, n | 0); let d = ''; for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) - 0.5 : 0; d += `M${(50 + t * 70).toFixed(1)} 0Q${(50 + t * 58 + (i % 2 ? 3 : -3)).toFixed(1)} 55 ${(50 + t * 34).toFixed(1)} 100`; } return n ? `<svg class="threads" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>` : ''; };
  function plateHTML(name, u) {
    const s = shown.get(u), pc = Math.max(0, s.hp / u.maxHp * 100);
    return `<div class="plate" data-keep><div class="hp${s.block > 0 ? ' blk' : ''}"><i class="lag" style="width:${pc}%"></i><i class="now" style="width:${pc}%"></i><span>${Math.max(0, s.hp)}<small>/${u.maxHp}</small></span><em class="shield"${s.block > 0 ? '' : ' hidden'} data-tip="kw|格挡">${ic('s_block')}<b>${s.block}</b></em></div>` +
      `<div class="nm"${u.isPlayer ? '' : ` data-tip="foe|${u.uid}"`}><span>${esc(name)}</span>${lives(u)}</div><div class="sts">${stHTML(s.st)}</div></div>`;
  }
  const foeHTML = e => `<div class="unit foe ${e.def.boss ? 'boss' : e.def.elite ? 'elite' : ''} f-${e.art.id}${e.dead ? ' dead gone' : ''}" id="u-${e.uid}" data-act="target" data-uid="${e.uid}"><div class="top">${intentHTML(e)}</div><div class="fig"><span class="thr">${threads(shown.get(e).st.thread)}</span><img src="${A.fig(e.art.id)}" alt="${esc(e.name)}" draggable="false"></div>${plateHTML(e.name, e)}</div>`;
  function paintUnit(u) {
    const el = unitEl(u), s = shown.get(u); if (!el || !s) return;
    const hp = $('.hp', el), w = Math.max(0, s.hp / u.maxHp * 100) + '%', sh = $('.shield', el);
    hp.classList.toggle('blk', s.block > 0); $('.now', hp).style.width = w; $('.lag', hp).style.width = w; $('span', hp).innerHTML = `${Math.max(0, s.hp)}<small>/${u.maxHp}</small>`;
    sh.hidden = !(s.block > 0); $('b', sh).textContent = s.block;
    if (u.isPlayer) { G.shownHp = s.hp; const b = $('#bar-hp'); if (b) b.textContent = Math.max(0, s.hp); $('#app').style.setProperty('--dark', (0.75 * (1 - Math.max(0, s.hp) / u.maxHp)).toFixed(3)); }
  }
  function paintSt(u, pop) {
    const el = unitEl(u), s = shown.get(u); if (!el || !s) return;
    $('.sts', el).innerHTML = stHTML(s.st); el.classList.toggle('burning', s.st.burn > 0);
    const t = $('.thr', el), n = s.st.thread | 0; if (t && +t.dataset.n !== n) { t.dataset.n = n; t.innerHTML = threads(n); }
    if (pop) { const p = $(`.st[data-k="${pop}"]`, el); if (p) p.classList.add('pop'); }
  }
  const setName = (el, u) => { const n = $('.nm', el); if (n) n.innerHTML = `<span>${esc(u.name)}</span>${lives(u)}`; const im = $('.fig img', el); if (im && im.getAttribute('src') !== A.fig(u.art.id)) im.src = A.fig(u.art.id); };
  function syncUnits() {
    if (!c) return;
    [c.player].concat(c.enemies).forEach(u => { shown.set(u, snap(u)); const el = unitEl(u); if (!el) return; paintUnit(u); paintSt(u);
      if (!u.isPlayer) { $('.top', el).innerHTML = intentHTML(u); el.classList.toggle('dead', !!u.dead); setName(el, u); } });
  }

  /* ---------- 案头：灯火、牌库、鼓 ---------- */
  function syncDesk() {
    const en = $('#energy'); if (!c || !en) return;
    const lit = c.energy > 0; en.classList.toggle('empty', !lit); $('img', en).src = A.ui(lit ? 'lamp' : 'lamp0'); $('b', en).innerHTML = `${c.energy}<small>/${c.maxEnergy}</small>`;
    $('#n-draw').textContent = c.drawPile.length; $('#n-exh').textContent = c.exh.length; $('#p-exh').hidden = !c.exh.length;
    const can = c.phase === 'player' && !c.over && !G.busy, et = $('#endturn');
    et.disabled = !can; et.classList.toggle('hint', can && !c.hand.some(k => c.canPlay(k, null)));
  }
  /* 牌库：没翻到的不知道先后；塞回去的位置是明的，标上几张以后轮到 */
  function showPile() {
    const top = c.drawPile.slice().reverse(), unk = top.filter(k => !k.known), kn = top.map((k, i) => [k, i + 1]).filter(x => x[0].known);
    const part = (icon, name, tip, cells) => (cells.length ? `<section class="dk"><h3 data-tip="txt|${name}|${tip}">${ic(icon)}${name}<span>${cells.reduce((a, x) => a + (x.n || 1), 0)}</span></h3>${UI.minis(cells)}</section>` : '');
    const a = stack(unk), b = kn.map(x => ({ k: x[0], seq: x[1] }));
    openOv(sheet({ cls: 'full pilev', title: '牌库', x: true, body: top.length ? UI.viewer(a.concat(b), { grid: part('u_deck', '还没翻到', '不知道先后。', a) + part('u_back', '塞回去的', '牌上的数，是从上往下第几张。', b) }) : '<p class="empty">牌库空了</p>' }));
  }

  /* ---------- 手牌 ---------- */
  function syncHand() {
    const hand = $('#hand'); if (!hand || !c) return;
    const have = {}; $$('.card', hand).forEach(el => (have[el.dataset.uid] = el));
    c.hand.forEach(k => {
      let el = have[k.uid]; const up = k.up ? 1 : 0;
      if (el && el._up !== up) { el.remove(); delete have[k.uid]; el = null; }
      if (el) delete have[k.uid];
      else { hand.insertAdjacentHTML('beforeend', cardHTML(k, { act: 'hand', attr: `data-uid="${k.uid}"`, cls: 'enter', eager: true, extra: '<span class="c-now" hidden></span>' })); el = hand.lastElementChild; el._up = up; const e2 = el; setTimeout(() => e2.classList.remove('enter'), 420 * G.spd); }
      const no = !c.canPlay(k, null); el.classList.toggle('no', no); el.classList.toggle('sel', sel === k.uid);
      $('.c-cost', el) && $('.c-cost', el).classList.toggle('poor', CM.cardCost(k) > c.energy);
      const ld = UI.liveDesc(c, k); if (el._ld !== ld) { el._ld = ld; $('.c-desc p', el).innerHTML = ld; }
      /* 会随场面变的招式，角上标出此刻打出去一共多少 */
      const lv = c.liveVals(k), n = lv.now, b = $('.c-now', el), show = !!n && n.total > 0 && !(n.h === 1 && n.d === lv.v.d);
      b.hidden = !show; if (show) { b.innerHTML = ic('i_atk') + n.total; b.dataset.tip = `txt|此刻打出去 ${n.total} 点|${n.h > 1 ? `一共 ${n.h} 下。` : ''}把你和对手身上的状态都算进去了，对手的格挡另算。`; }
    });
    Object.keys(have).forEach(id => have[id].remove());
    if (sel != null && !c.hand.some(k => k.uid === sel)) sel = null;
    layoutHand();
  }
  /* 看鼠标落在哪一格，不看底下是哪个元素，牌动起来也不会抖。放大的那张占一整块地方，两边的牌各露一条边。 */
  let lay = null, pt = null;
  const BIG = 1.42, PAD = (BIG - 1) / 2;
  function layoutHand() {
    const hand = $('#hand'); if (!hand || !c) return;
    const by = {}; $$('.card', hand).forEach(el => (by[el.dataset.uid] = el));
    const els = c.hand.map(k => by[k.uid]).filter(Boolean), n = els.length; if (!n) { lay = null; return; }
    const W = hand.clientWidth || 900, cw = els[0].offsetWidth || 150, step = n > 1 ? Math.min(cw * 0.92, (W - cw) / (n - 1)) : 0;
    els.forEach((el, i) => { const t = n > 1 ? i / (n - 1) - 0.5 : 0; el.style.setProperty('--y', (t * t * cw * 0.34).toFixed(1) + 'px'); el.style.setProperty('--r', (t * Math.min(16, n * 2.4)).toFixed(2) + 'deg'); el.style.setProperty('--z', i + 1); });
    lay = { els, n, cw, ch: els[0].offsetHeight || cw * 1.4, step, x0: (W - (cw + step * (n - 1))) / 2, f: -2 };
    hoverAt();
  }
  UI.layoutHand = layoutHand;
  /* 第 f 张放大时，每张牌的左边在哪儿；f = -1 就是谁也没放大 */
  function slots(f) {
    const { n, cw, step, x0 } = lay, xs = [];
    if (f < 0) { for (let i = 0; i < n; i++) xs.push(x0 + step * i); return xs; }
    const L = x0 - cw * PAD;
    if (f === n - 1) { for (let i = 0; i < n; i++) xs.push(i < f ? L + step * i : x0 + step * i); return xs; }
    if (n === 2) return [x0, x0 + step + cw * PAD];
    const s = Math.max(cw * 0.12, ((n - 1) * step - cw) / (n - 2));
    for (let i = 0; i < n; i++) xs.push(i < f ? L + s * i : i === f ? L + s * f + cw * PAD : L + s * f + cw * BIG + s * (i - f - 1));
    return xs;
  }
  function slotAt(xs, f, x) {
    const { n, cw } = lay, m = cw * 0.08;
    for (let i = 0; i < n; i++) {
      let lo = i === f ? xs[i] - cw * PAD : f >= 0 && i === f + 1 ? xs[f] + cw * (1 + PAD) : xs[i], hi = i === f ? xs[i] + cw * (1 + PAD) : i === n - 1 ? xs[i] + cw : i + 1 === f ? xs[f] - cw * PAD : xs[i + 1];
      if (i === 0) lo -= m; if (i === n - 1) hi += m; if (x >= lo && x < hi) return i;
    }
    return -1;
  }
  function hoverAt() {
    const hand = $('#hand'); if (!hand || !lay || !c || !lay.els[0].isConnected) return;
    const { cw, ch, els } = lay, u = cw / 10, cur = $('.card.hov', hand), ci = cur ? els.indexOf(cur) : -1, si = sel != null ? els.findIndex(el => +el.dataset.uid === sel) : -1; let p = -1;
    if (pt && pt.ok && !G.touch) {
      const r = hand.getBoundingClientRect(), x = pt.x - r.left, y = pt.y - r.bottom, band = y >= -ch && y <= u * 1.3;
      if (ci >= 0) { const xs = slots(ci); if (x >= xs[ci] - cw * PAD && x <= xs[ci] + cw * (1 + PAD) && y >= -(ch * BIG + u * 2) && y <= u * 1.3) p = ci; else if (band) p = slotAt(xs, ci, x); }
      else if (band) p = slotAt(slots(si), si, x);
    }
    const pel = p >= 0 ? els[p] : null;
    $$('.card.hov', hand).forEach(el => { if (el !== pel) { el.classList.remove('hov'); UI.hideTip(); } });
    if (pel && pel !== cur) pel.classList.add('hov');
    const f = p >= 0 ? p : si;
    if (lay.f !== f) { lay.f = f; slots(f).forEach((x, i) => els[i].style.setProperty('--x', x.toFixed(1) + 'px')); }
  }
  UI.hoverAt = (x, y) => { pt = x == null ? null : { x, y, ok: true }; hoverAt(); };

  function paintTargets() {
    const k = sel != null && c ? c.hand.find(x => x.uid === sel) : null, need = !!(k && C[k.id].t);
    $$('.unit.foe').forEach(el => el.classList.toggle('target', need && !el.classList.contains('dead')));
    $$('#hand .card').forEach(el => el.classList.toggle('sel', sel != null && +el.dataset.uid === sel));
    const h = $('#hint'); if (h) h.textContent = k ? (need ? '点一个对手' : '再点一下打出') : '';
    hoverAt();
  }
  const desel = () => { sel = null; paintTargets(); };
  /* 台边的小块（战术）：能出牌时才摆出来 */
  let marks = [];
  UI.markCards = list => { marks = list || []; paintMarks(); };
  function paintMarks() {
    $$('#hand .card').forEach(el => { const m = !G.busy && marks.find(x => x.uid === +el.dataset.uid); let t = $('.c-mark', el); if (!m) { if (t) t.remove(); return; } if (!t) { t = document.createElement('i'); t.className = 'c-mark'; el.appendChild(t); } t.textContent = m.n; });
  }
  function paintPanels() {
    const box = $('#panels'); if (!box || !c) return; const run = G.run, on = !G.busy && c.phase === 'player' && !c.over;
    box.hidden = !on; if (on) UI.panels.forEach(p => { let el = $(`[data-panel="${p.id}"]`, box); const h = p.html(c, run) || ''; if (!el) { el = document.createElement('div'); el.dataset.panel = p.id; box.appendChild(el); } if (el._h !== h) { el._h = h; el.innerHTML = h; } el.hidden = !h; });
    paintMarks();
  }
  UI.syncPanels = paintPanels;
  const syncAll = () => { syncUnits(); syncHand(); syncDesk(); paintTargets(); if (!G.busy) UI.emit('sync', c); paintPanels(); };
  UI.syncCombat = () => { if (c) syncAll(); };

  /* ---------- 小动作 ---------- */
  function float(u, html, cls) {
    const el = unitEl(u), fig = el && $('.fig', el); if (!fig) return;
    const f = document.createElement('span'); f.className = 'fl ' + (cls || ''); f.innerHTML = html; f.style.setProperty('--dx', (Math.random() * 3 - 1.5).toFixed(1) + 'em'); fig.appendChild(f); setTimeout(() => f.remove(), 1000 * G.spd);
  }
  const flash = (u, cls, ms) => replayAnim(unitEl(u), cls, ms || 380);
  function slash(u) { const el = unitEl(u), fig = el && $('.fig', el); if (!fig) return; const s = document.createElement('i'); s.className = 'slash'; s.style.setProperty('--a', (Math.random() * 50 - 50).toFixed(0) + 'deg'); fig.appendChild(s); setTimeout(() => s.remove(), 360 * G.spd); }
  function banner(text, cls, ms) {
    const st = $('#field'); if (!st) return; $$('.banner', st).forEach(b => b.remove());
    const b = document.createElement('div'); b.className = 'banner ' + (cls || ''); b.innerHTML = `<span>${esc(text)}</span>`; b.style.setProperty('--dur', ((ms || 900) / 1000).toFixed(2) + 's'); st.appendChild(b); setTimeout(() => b.remove(), (ms || 900) * G.spd);
  }
  function flyCard(k, target) {
    const el = $(`#hand .card[data-uid="${k.uid}"]`), host = $('.combat'); if (!el || !host) return;
    const hr = host.getBoundingClientRect(), r = el.getBoundingClientRect(), fs = root.getComputedStyle(el).fontSize, tu = target ? unitEl(target) : C[k.id].type === 'atk' ? $('#foes') : $('#u-p'), tr = (tu || host).getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = tr.left + tr.width / 2 - cx, dy = tr.top + tr.height / 2 - cy;
    el.remove(); el.className = el.className.replace(/\b(hov|sel|no|enter)\b/g, '') + ' fly'; el.removeAttribute('data-act');
    el.style.cssText = `font-size:${fs};left:${(cx - w / 2 - hr.left).toFixed(0)}px;top:${(cy - h / 2 - hr.top).toFixed(0)}px;transform:scale(1.15)`; host.appendChild(el);
    root.requestAnimationFrame(() => root.requestAnimationFrame(() => { el.style.transform = `translate(${dx.toFixed(0)}px,${dy.toFixed(0)}px) scale(.3) rotate(${dx > 0 ? 14 : -14}deg)`; el.style.opacity = '0'; }));
    setTimeout(() => el.remove(), 400 * G.spd);
  }

  /* 引擎先记「倒下」再记那一下伤害，演的时候要反过来 */
  function ordered(list) {
    const out = list.slice();
    for (let i = 0; i < out.length; i++) { if (out[i].t !== 'die' || out[i]._m) continue; let j = -1; for (let q = i + 1; q < out.length && q < i + 4; q++) if (out[q].t === 'dmg' && out[q].who === out[i].who) { j = q; break; } if (j > 0) { const d = out.splice(i, 1)[0]; d._m = 1; out.splice(j, 0, d); i--; } }
    return out;
  }
  const FX = {
    async play(f) { const atk = C[f.card.id].type === 'atk'; flyCard(f.card, f.target); sfx('card'); syncHand(); syncDesk(); flash(c.player, atk ? 'lunge' : 'cast'); await wait(atk ? 170 : 130); },
    async turn(f) { banner(f.n === 1 ? '开锣' : '你的回合'); sfx('turn'); syncHand(); syncDesk(); const p = shown.get(c.player); if (p && f.block != null) { p.block = f.block; paintUnit(c.player); } await wait(420); },
    async dmg(f, s) { if (!s) return; s.hp -= f.n; s.block = Math.max(0, s.block - f.blocked); paintUnit(f.who);
      if (f.n > 0) { slash(f.who); float(f.who, f.n, f.n >= 25 ? 'big' : ''); flash(f.who, 'hurt', 340); if (f.who.isPlayer || f.n >= 25) replayAnim($('#field'), 'quake', 300); sfx('hit'); } else { float(f.who, f.blocked > 0 ? ic('s_block') : '0', 'zero'); if (f.blocked > 0) sfx('block'); }
      await wait(170); },
    async burn(f, s) { if (!s) return; s.hp -= f.n; if (s.st.burn > 0) s.st.burn = f.left; paintUnit(f.who); paintSt(f.who, 'burn'); float(f.who, ic('s_burn') + f.n, 'burn'); flash(f.who, 'scorch', 420); sfx('burn'); await wait(230); },
    async block(f, s) { if (!s) return; s.block += f.n; paintUnit(f.who); float(f.who, ic('s_block') + '+' + f.n, 'blk'); sfx('block'); flash(f.who, 'cast'); await wait(120); },
    async st(f, s) { if (!s || !ST[f.key]) return; s.st[f.key] = Math.max(0, (s.st[f.key] || 0) + f.n); paintSt(f.who, f.key); if (f.n > 0) { float(f.who, ic(stIcon(f.key)) + '+' + f.n, 'chip'); sfx(ST[f.key].bad ? 'debuff' : 'buff'); } await wait(110); },
    async heal(f, s) { if (!s || !f.n) return; s.hp += f.n; paintUnit(f.who); float(f.who, '+' + f.n, 'heal'); sfx('heal'); await wait(150); },
    async energy() { syncDesk(); replayAnim($('#energy'), 'pop', 400); await wait(60); },
    async shuffle() { float(c.player, '牌库被打乱', 'txt'); sfx('card'); syncDesk(); replayAnim($('#p-draw'), 'mixed', 500); await wait(150); },
    async exh() { sfx('burn'); },
    async add(f) { if (f.pile !== 'hand') float(c.player, `「${CM.cardName(f.card)}」混进牌库`, 'txt'); await wait(70); },
    async note(f) { float(f.who || c.player, esc(f.text), 'txt'); await wait(170); },
    async move(f) { const el = unitEl(f.who); if (!el) return; const t = $('.top', el); t.innerHTML = `<span class="mv">${esc(f.name)}</span>`; const atk = f.it.indexOf('atk') === 0; await wait(180); flash(f.who, atk ? 'strike' : 'cast'); sfx(atk ? 'drum' : f.it === 'def' ? 'block' : 'debuff'); await wait(atk ? 200 : 240); },
    async die(f) { const el = unitEl(f.who), me = c; if (el) { el.classList.add('dead'); el.classList.remove('target'); $('.top', el).innerHTML = ''; setTimeout(() => { if (el.parentNode && c === me && me.alive().length) el.classList.add('gone'); }, 700 * G.spd); } sfx('die'); await wait(240); },
    async phase(f, s) { const el = unitEl(f.who); if (s) { s.hp = f.hp; s.block = 0; s.st = Object.assign({}, f.st); paintUnit(f.who); paintSt(f.who); } if (el) { el.classList.remove('dead', 'gone'); setName(el, f.who); flash(f.who, 'rise', 900); } banner(f.text || f.name, 'phase', 1500); sfx('gong'); await wait(1250); },
    async summon(f) { shown.set(f.who, { hp: f.who.maxHp, block: 0, st: {} }); const box = $('#foes'); if (box) { box.insertAdjacentHTML('afterbegin', foeHTML(f.who)); crowd(); flash(f.who, 'rise', 600); } sfx('debuff'); await wait(280); },
  };
  async function playFx() {
    const me = c, list = ordered(c.fx); c.fx.length = 0;
    for (const f of list) { if (G.combat !== me || !$('.combat')) return; if (FX[f.t]) await FX[f.t](f, f.who ? shown.get(f.who) : null); }
  }
  /* 台上人越多，每个站得越小一点 */
  const crowd = () => { const b = $('#foes'); if (b && c) b.dataset.n = Math.min(5, c.enemies.filter(e => !e.dead).length); };

  /* ---------- 开打、重放 ---------- */
  UI.startCombat = async () => {
    const run = G.run, nd = run.node, type = nd.type; UI.closeAll();
    const mode = UI.modeOf(run), one = nd.one && mode.setup ? mode.setup(run) : null;
    c = G.combat = CM.newCombat(run, one ? one.foes : CM.encounterFor(run), CM.rngFor(run, `cmb|${run.act}|${nd.r}|${nd.c}`));
    if (mode.onCombat) mode.onCombat(c, run);
    /* 每一步都记在存档里：半路退出再续戏，照着记录走回原地，不能重打 */
    const keep = !!(mode.keep || mode.replay); let back = 0;
    if (keep) { if (nd.st0) run.stats = Object.assign({}, nd.st0); else nd.st0 = Object.assign({}, run.stats); }
    c.start();
    if (keep) { if (nd.log && nd.log.length) back = CM.replayCombat(c, nd.log); else nd.log = []; }
    sel = null; lay = null; shown = new Map(); [c.player].concat(c.enemies).forEach(u => shown.set(u, snap(u))); G.shownHp = c.player.hp;
    UI.setScene(CM.ACTS[run.act].scene, 'fight');
    UI.mountView(`<section class="combat ${type}">${UI.barHTML()}<div class="field" id="field">
        <div class="side-l"><div class="unit hero" id="u-p"><div class="fig"><img src="${A.fig('hero')}" alt="离杆人" draggable="false"></div>${plateHTML(N.profile.name || '离杆人', c.player)}</div></div>
        <div class="foes" id="foes">${c.enemies.map(foeHTML).join('')}</div></div>
      <div class="desk" data-keep><div class="d-l"><div class="energy" id="energy" role="img" aria-label="火" data-tip="kw|火"><img src="${A.ui('lamp')}" alt=""><b></b></div>
          <button class="pile" id="p-draw" data-act="pile" data-p="draw" aria-label="牌库" data-tip="txt|牌库|"><img src="${A.ui('cardback')}" alt=""><b id="n-draw"></b></button></div>
        <div class="hand" id="hand"><div id="hint" aria-live="polite"></div></div>
        <div class="panels" id="panels" hidden></div>
        <div class="d-r"><button class="endturn" id="endturn" data-act="endturn" data-tip="txt|结束回合|轮到对手。键盘按 E 也行。"><img src="${A.ui('drum')}" alt=""><span>结束回合</span></button>
          <button class="exh" id="p-exh" data-act="pile" data-p="exh" aria-label="焚去的牌" data-tip="txt|焚去的牌|这场戏里不再回来的牌。" hidden>${ic('u_exile')}<b id="n-exh"></b></button></div></div></section>`);
    crowd(); paintUnit(c.player);
    if (back) setTimeout(() => toast('接着上次的地方往下演'), 500);
    const me = c; G.busy = true; syncDesk(); UI.emit('combat', c);
    try {
      if (type !== 'fight') { banner(c.enemies[0].name, 'name', 1400); sfx('gong'); await wait(1150); }
      if (G.combat !== me) return;
      await playFx();
    } catch (e) { console.error('[combat] startCombat', e); }
    if (done(me)) UI.emit('turn', c);
  };
  /* 记录：[第几张手牌, 第几个对手或 -1] 是出牌，'e' 是结束回合 */
  CM.replayCombat = (cb, log) => {
    let n = 0;
    for (; n < log.length && !cb.over; n++) {
      const a = log[n];
      if (a === 'e') { if (cb.phase !== 'player') break; cb.endTurn(); for (const e of cb.enemies.slice()) { if (cb.over) break; if (!e.dead) cb.enemyStep(e); } if (!cb.over) cb.startTurn(); }
      else if (!Array.isArray(a) || !cb.play(a[0], a[1] < 0 ? null : cb.enemies[a[1]])) break;
    }
    log.length = n; cb.fx.length = 0; return n;
  };
  const note = a => { const nd = G.run && G.run.node; if (nd && nd.log) { nd.log.push(a); UI.save(false); } };
  /* 一段动画演完：放开手，看看分出胜负没有 */
  function done(me) { if (G.combat !== me) return false; G.busy = false; syncAll(); checkOver(); return !!c && !c.over; }

  async function checkOver() {
    if (!c || !c.over || c._done) return; c._done = 1; G.busy = true;
    const run = G.run, won = c.over === 'win', me = c; $$('.unit.foe').forEach(el => el.classList.remove('target'));
    const cmbEl = $('.combat');
    if (cmbEl) cmbEl.classList.add(won ? 'won' : 'lost');
    if (won) { banner('得胜', 'win', 1200); sfx('win'); } else { const pel = unitEl(c.player); if (pel) pel.classList.add('dead'); banner('灯灭了', 'lose', 1500); sfx('lose'); }
    await wait(won ? 900 : 1250); if (G.combat !== me) return; G.busy = false;
    CM.finishCombat(run, c); if (run && run.node) { delete run.node.log; delete run.node.st0; } c = G.combat = null; const appEl = $('#app'); if (appEl) appEl.style.setProperty('--dark', 0);
    UI.emit('combat-end', { c: me, won });
    if (won && run && run.node && run.node.one) run.over = 'won';
    if (won && run && !run.over) { if (run.node) run.node.won = 1; UI.save(false); UI.showReward(); } else UI.finishRun();
  }
  async function doPlay(k, target) {
    if (G.busy || !c || c.over) return; const i = c.hand.indexOf(k), me = c; if (i < 0) return;
    G.busy = true; sel = null; UI.hideTip(); paintTargets(); paintPanels();
    try {
      const ti = target ? c.enemies.indexOf(target) : -1;
      if (c.play(i, target)) { note([i, ti]); UI.emit('play', { c, card: k, target }); await playFx(); }
    } catch (e) { console.error('[combat] doPlay', e); }
    done(me);
  }
  async function endTurn() {
    if (G.busy || !c || c.over || c.phase !== 'player') return; const me = c, gone = () => G.combat !== me;
    G.busy = true; desel(); UI.hideTip(); syncDesk(); paintPanels(); sfx('drum');
    try {
      c.endTurn(); note('e'); await playFx();
      if (!gone() && !c.over) {
        syncUnits(); syncHand(); syncDesk(); banner('对手的回合', 'foe'); await wait(520);
        for (const e of c.enemies.slice()) {
          if (gone() || c.over) break; if (e.dead) continue;
          const s = shown.get(e); if (s && s.block && !e.def.keep) { s.block = 0; paintUnit(e); }
          c.enemyStep(e); await playFx(); if (gone()) break; syncUnits(); await wait(140);
        }
        if (!gone() && !c.over) { c.startTurn(); await playFx(); }
      }
    } catch (e) { console.error('[combat] endTurn', e); }
    if (done(me)) UI.emit('turn', c);
  }
  const why = k => (c.phase !== 'player' ? '还没轮到你' : CM.cardCost(k) === -2 ? '这张牌打不出去' : CM.cardCost(k) > c.energy ? '火不够' : '现在还不能打这张');
  function clickCard(uid) {
    if (!c || G.busy || c.over) return; const k = c.hand.find(x => x.uid === uid); if (!k) return;
    if (!c.canPlay(k, null)) { if (G.touch && sel !== uid) { sel = uid; return paintTargets(); } toast(why(k)); desel(); return replayAnim($(`#hand .card[data-uid="${uid}"]`), 'shake', 320); }
    const pick = () => { sel = uid; paintTargets(); sfx('click'); };
    if (G.touch && sel !== uid) return pick();
    if (!C[k.id].t) return doPlay(k, null);
    const foes = c.alive(); if (foes.length === 1) return doPlay(k, foes[0]);
    if (sel === uid && !G.touch) return desel(); pick();
  }
  Object.assign(UI.ACT, {
    hand(b) { const h = !G.touch && $('#hand .card.hov'); clickCard(+(h || b).dataset.uid); },
    target(b) { if (!c || G.busy || sel == null) return; const k = c.hand.find(x => x.uid === sel), e = foeOf(+b.dataset.uid); if (!k || !e || e.dead || !C[k.id].t) return; if (!c.canPlay(k, e)) return toast('现在不能对它用'); doPlay(k, e); },
    endturn: endTurn, pile(b) { if (!c) return; if (b.dataset.p === 'draw') showPile(); else UI.showCards('焚去的牌', c.exh); },
  });
  UI.devPlay = (k, target) => doPlay(k, target);
  UI.devEndTurn = () => endTurn();
  /* 打仗时点空白处、按键 */
  UI.bindCombat = app => {
    UI.onBlank = ev => { if (!c) return; if (!G.touch && ev.target.closest('#hand')) { const h = $('#hand .card.hov'); if (h) return clickCard(+h.dataset.uid); } if (sel != null) desel(); };
    UI.onEscape = () => { if (c && sel != null) desel(); };
    UI.onHotkey = ev => { if (!c || !$('.combat') || ev.metaKey || ev.ctrlKey || ev.altKey) return; if (ev.key === 'e' || ev.key === 'E') return endTurn();
      if (/^[0-9]$/.test(ev.key)) { const k = c.hand[ev.key === '0' ? 9 : +ev.key - 1]; if (k) { const was = G.touch; G.touch = false; clickCard(k.uid); G.touch = was; } } };
    /* 鼠标动得再快，一帧也只算一次位置 */
    let due = false; const soon = root.requestAnimationFrame ? fn => root.requestAnimationFrame(fn) : fn => fn();
    app.addEventListener('mousemove', ev => { if (!c) return; pt = G.touch ? null : { x: ev.clientX, y: ev.clientY, ok: !(ev.target.closest && ev.target.closest('#overlays')) }; if (due) return; due = true; soon(() => { due = false; hoverAt(); }); });
    app.addEventListener('mouseleave', () => { pt = null; hoverAt(); });
    root.addEventListener('resize', () => { UI.hideTip(); if (c) layoutHand(); });

    /* 统一指针事件：触屏或鼠标/触控板都可以上滑直接出牌（指到对手身上就打它，只有一个对手时自动锁定） */
    let drag = null;
    app.addEventListener('pointerdown', ev => {
      if (!c || G.busy || c.over || ev.isPrimary === false) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const el = ev.target.closest && ev.target.closest('#hand .card');
      if (!el) return;
      const uid = +el.dataset.uid, k = c.hand.find(x => x.uid === uid);
      if (!k || !c.canPlay(k, null)) return;
      drag = { uid, id: ev.pointerId, el, k, x0: ev.clientX, y0: ev.clientY, dragging: false };
    });
    app.addEventListener('pointermove', ev => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dy = drag.y0 - ev.clientY, dx = ev.clientX - drag.x0;
      if (!drag.dragging && dy > 28) {
        drag.dragging = true;
        sel = drag.uid;
        paintTargets();
        drag.el.style.zIndex = '60';
        try { drag.el.setPointerCapture && drag.el.setPointerCapture(ev.pointerId); } catch (e) {}
      }
      if (drag.dragging) {
        ev.preventDefault();
        drag.el.style.transform = `translate(calc(var(--x, 0) + ${dx.toFixed(0)}px), ${(-dy).toFixed(0)}px) scale(1.18)`;
      }
    });
    const endDrag = ev => {
      if (!drag || ev.pointerId !== drag.id) return;
      const d = drag; drag = null;
      d.el.style.transform = '';
      d.el.style.zIndex = '';
      if (!d.dragging || !c || G.busy || c.over) return;
      const dy = d.y0 - ev.clientY;
      if (dy > 64) {
        if (!C[d.k.id].t) { doPlay(d.k, null); return; }
        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        const foeEl = hit && hit.closest && hit.closest('.unit.foe');
        const foe = foeEl ? foeOf(+foeEl.dataset.uid) : null;
        if (foe && !foe.dead && c.canPlay(d.k, foe)) { doPlay(d.k, foe); return; }
        const foes = c.alive();
        if (foes.length === 1 && c.canPlay(d.k, foes[0])) { doPlay(d.k, foes[0]); return; }
      }
    };
    app.addEventListener('pointerup', endDrag);
    app.addEventListener('pointercancel', endDrag);
  };
  UI.combatOff = () => { c = null; sel = null; };
})(typeof window !== 'undefined' ? window : globalThis);
