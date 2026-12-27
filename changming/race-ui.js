/* 对台戏的画面：戏班那扇门、途中那根绳、散戏的名次。连接的事全在 race.js。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM.ui, G = CM.G, A = CM.assets, N = CM.net, R = CM.race, ic = A.ic;
  const { $, esc, sfx, btn, sheet, openOv, closeOv, redraw, toast, sigil } = UI;
  const LEN = n => (n === 3 ? '三折' : '一折');
  const mid = () => !!(G.run && G.run.mode === 'race' && !G.run.over);
  const alive = () => { const c = R.cur; return c && c.run && !c.run.over && c.rm && c.run.raceM === c.rm.m ? c.run : null; };   // 我那一局还没演完

  /* ---------- 戏班的门 ---------- */
  const ERR = { empty: '先把朋友的暗号填上', short: '暗号是五位，还没填完', odd: '暗号里不会有 0、1、O、I、L，对一下是不是看岔了', typo: '这个暗号对不上，有一位抄错了', off: '现在连不上，过一会儿再试' };
  let door = null, typed = '', err = '', first = true;
  const say = (t, k) => `<p class="rc-say${k ? ' ' + k : ''}">${t}</p>`;
  const paint = cls => `<div class="rc-art ${cls || ''}" style="background-image:url(${A.scene('duel')})"></div>`;
  const tags = code => `<button class="rc-code" data-act="rc-copy" aria-label="暗号 ${esc(code.toUpperCase().split('').join(' '))}，点一下抄走" data-tip="txt|暗号|点一下抄走，发给朋友。">${code.toUpperCase().split('').map((x, i) => `<b style="--i:${i}">${esc(x)}</b>`).join('')}</button>`;
  /* 一个人一盏灯：在就亮，掉线就灭 */
  const lamp = p => `<li class="${p.on ? '' : 'off'}${p.me ? ' me' : ''}"><span class="rc-lan"><img src="${A.ui(p.on && p.same ? 'lan1' : 'lan0')}" alt="">${sigil(p.sigil)}${p.same ? '' : ic('u_swap', 'rc-odd')}</span><b>${esc(p.name)}</b><small>${!p.on ? '掉线了' : !p.same ? '版本不同' : p.host ? '班主' : p.me ? '你' : '到了'}</small></li>`;
  function view() {
    const c = R.cur, st = R.ready(), out = (body, foot, cls) => ({ body, foot: foot || '', cls: cls || '' });
    if (!c) {
      if (st === 'wait') return out(paint() + say('正在连，稍等一下'));
      if (st !== 'ok') return out(paint('dim') + say('要先登录才能和人对台', 'warn'));
      const s = R.saved();
      if (s && s.run) return out(paint() + tags(s.code) + say(`上次那场演到第 ${s.run.floor} 步，还没散`), btn('rc-drop', '弃演', { k: 'pale' }) + btn('rc-back', '接着演', { icon: 'n_fight' }));
      return out(paint() + `<div class="rc-two"><button class="rc-door" data-act="rc-new">${ic('u_duel', 'big')}<b>我来搭台</b><small>拿一个暗号，发给朋友</small></button>
        <div class="rc-door"><label for="rc-code">${ic('u_lock', 'big')}<b>有暗号</b></label><div class="rc-in"><input id="rc-code" maxlength="14" value="${esc(typed)}" placeholder="五位" aria-label="朋友的暗号" aria-invalid="${!!err}" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn enter" data-act="rc-join"><span>进班</span></button></div></div></div>
        <p class="rc-err" role="alert">${err}</p>`);
    }
    const quit = btn('rc-leave', '退班', { k: 'pale' });
    if (c.err) return out(paint('dim') + say(c.err === 'auth' ? '登录过期了，重新登录再进来' : '这里现在连不上', 'warn'), quit);
    if (c.flag === 'moved') return out(paint('dim') + tags(c.code) + say('你在另一页打开了这个戏班，这一页先歇着'), quit + btn('rc-here', '换回这一页'));
    if (c.flag === 'elsewhere') return out(paint('dim') + tags(c.code) + say('你正在另一台设备上演这一场。那边关掉，这里就接上'), quit);
    if (c.flag === 'full') return out(paint('dim') + tags(c.code) + say(`这个戏班坐满了，最多 ${R.MAX} 个人`, 'warn'), quit);
    if (c.phase === 'joining') return out(paint('sway') + tags(c.code) + say(c.slow ? '网有点慢，还在连' : '正在进班'), btn('rc-leave', '算了', { k: 'pale' }));
    const ps = R.people(), host = R.isHost(), rm = c.rm, on = !!(rm && rm.m), down = c.link !== 'up', odd = ps.some(p => p.on && !p.same), run = alive(), done = R.settled(), n = ps.filter(p => p.on && p.same).length;
    const seats = `<ul class="rc-lans">${ps.map(lamp).join('')}${ps.length < 2 ? `<li class="none"><span class="rc-lan"><img src="${A.ui('lan0')}" alt=""></span><b>等人来</b></li>` : ''}</ul>`;
    let line = '', foot = quit;
    if (odd) { line = say('两边的版本不一样，都刷新一下就能同台', 'warn'); foot += btn('rc-reload', '刷新', { k: n > 1 ? 'pale' : '', icon: 'u_swap' }); }
    else if (down) line = say('断线了，正在接回去', 'warn');
    else if (!rm) line = say('还没看到搭台的人。对一下暗号，或者等等');
    if (run) { line = line || say('你这一场还没演完'); foot += btn('rc-resume', '接着演', { icon: 'n_fight' }); }
    else if (c.late && on && !done) { line = line || say(`这一场已经开锣。可以拿同一张戏单从头追，也可以等下一场`); foot += btn('rc-chase', '追上去', { icon: 'n_fight', k: host ? 'pale' : '' }); }
    else if (on && !done) line = line || say('还有人在演，等等看名次');
    else if (!host && rm) line = line || say('等班主开锣');
    else if (host && n < 2) line = line || say('把暗号发给朋友，人到了就开锣');
    if (host && !run) foot += btn('rc-start', on ? '再开一场' : '开锣', { icon: 'u_music', off: down || n < 2 });
    const pick = !rm ? '' : host && !run ? `<div class="tabs rc-len" role="group" aria-label="演几折">${[1, 3].map(x => `<button data-act="rc-len" data-n="${x}" class="${rm.len === x ? 'on' : ''}" aria-pressed="${rm.len === x}"><img src="${A.ui('lan1')}" alt="">${x === 3 ? `<img src="${A.ui('lan1')}" alt=""><img src="${A.ui('lan1')}" alt="">` : ''}<span>${LEN(x)}</span></button>`).join('')}</div>` : `<p class="rc-one">${`<img src="${A.ui('lan1')}" alt="">`.repeat(rm.len === 3 ? 3 : 1)}${LEN(rm.len)}</p>`;
    const share = root.claude && !root.BB && ps.length < 2 ? '<p class="note">朋友也要打得开这一页。<span class="claude-row"><claude-share></claude-share></span></p>' : '';
    return out(paint() + tags(c.code) + seats + pick + (on && done && !run ? `<div class="rc-res">${tableHTML()}</div>` : '') + line + share, foot);
  }
  const doorHTML = () => { const v = view(); return sheet({ cls: 'mid race', title: '对台戏', x: true, body: v.body, foot: v.foot }); };
  /* 内容没变就不动它，正在打字的框也留着 */
  function repaint() {
    if (!door || !door.parentNode) return; const html = doorHTML(); if (html === door._html) return; door._html = html;
    const i = $('#rc-code', door), f = i && document.activeElement === i, at = f ? i.selectionStart : 0; if (i) typed = i.value;
    door.classList.add('still'); redraw(door, doorHTML()); const j = $('#rc-code', door); if (j && f) { j.focus(); try { j.setSelectionRange(at, at); } catch (e) { /* 旧浏览器 */ } }
  }
  function showRace() {
    if (door && door.parentNode) return repaint();
    err = ''; door = openOv(doorHTML(), { onClose() { door = null; hud(); } }); door._html = doorHTML(); hud();
    door.addEventListener('input', () => { const i = $('#rc-code', door); if (!i) return; typed = i.value; if (err) { err = ''; $('.rc-err', door).textContent = ''; i.setAttribute('aria-invalid', 'false'); } });
    door._acts = {
      'rc-new'() { typed = err = ''; if (!R.open()) { err = ERR.off; } repaint(); },
      'rc-join'() { const i = $('#rc-code', door); typed = i ? i.value : typed; const r = R.join(typed); if (r.err) { err = ERR[r.err] || ERR.off; sfx('debuff'); door._html = ''; repaint(); const j = $('#rc-code', door); if (j) { j.focus(); j.classList.add('shake'); } } else { typed = err = ''; repaint(); } },
      'rc-back'() { R.back(); }, 'rc-drop'() { R.drop(); repaint(); },
      'rc-copy'(b) { const code = b.textContent.trim(); const ok = () => { toast('暗号抄走了'); b.classList.add('done'); }; try { navigator.clipboard.writeText(code).then(ok, () => toast('抄不走，照着念给朋友吧')); } catch (e) { toast('抄不走，照着念给朋友吧'); } },
      'rc-len'(b) { R.setLen(+b.dataset.n); sfx('click'); }, 'rc-here'() { R.here(); }, 'rc-chase'() { R.chase(); }, 'rc-reload'() { root.location.reload(); },
      async 'rc-start'() { if (R.cur && R.cur.rm && R.cur.rm.m && !R.settled() && !(await UI.confirmBox('再开一场', '还有人没演完。现在开，这一场就不算了。', '开锣'))) return; R.start(); },
      'rc-resume'() { const r = alive(); if (r) UI.resumeRun(r); },
      async 'rc-leave'() { if (alive() && !(await UI.confirmBox('退班', '这一场就算弃演了。', '退班', '接着演'))) return; R.leave(); repaint(); hud(); },
    };
  }

  /* ---------- 途中那根绳：几个人的印记挂在同一根绳上，谁走在前面一眼看到 ---------- */
  const STATE = { won: '演完了', dead: '灯灭了', quit: '弃演了' };
  const where = r => (r.st.state === 'play' ? `走到第 ${r.st.floor} 步${r.st.none ? '' : `，生命 ${r.st.hp}`}${r.gone ? '。掉线了，回来会接上' : ''}` : `${STATE[r.st.state]}，第 ${r.st.floor} 步`);
  function hud() {
    const app = $('#app'), c = R.cur, title = !!$('.title'), show = c && !door && (title ? !c.err : mid()); let el = $('#racehud');
    app.classList.toggle('rc-on', !!show && !title);   // 提示条让开绳子
    if (!show) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'racehud'; app.appendChild(el); }
    let html;
    if (title) { const run = alive(), n = R.people().filter(p => p.on).length; html = `<button class="rc-pill" data-act="race">${ic('u_duel')}<b>${esc(c.code.toUpperCase())}</b><span>${run ? '接着演' : c.link !== 'up' ? '正在接线' : n + ' 人'}</span></button>`; }
    else {
      const rows = R.table(), all = R.steps(), left = R.left(), down = c.link !== 'up' && c.downAt && Date.now() - c.downAt > 1500, at = {}, foe = rows.some(r => !r.me && r.st.state === 'play');
      const hung = rows.slice().sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0)).map(r => { const f = Math.min(all, r.st.state === 'won' ? all : r.st.floor), k = (at[f] = (at[f] || 0) + 1) - 1, on = r.st.state === 'play';
        return `<span class="rc-p${r.me ? ' me' : ''}${on ? '' : ' ' + r.st.state}${r.gone ? ' gone' : ''}" style="left:${(f / all * 100).toFixed(1)}%;--k:${k}" data-tip="txt|${esc(r.name).replace(/\|/g, '')}${r.me ? '（你）' : ''}|${where(r)}" aria-label="${esc(r.name)}，${where(r)}">${sigil(r.sigil)}${on && !r.st.none ? `<i class="rc-hp"><i style="width:${Math.round(r.st.hp / Math.max(1, r.st.maxHp) * 100)}%"></i></i>` : ''}</span>`; }).join('');
      const knots = Array.from({ length: all + 1 }, (x, i) => (i && i % (all / c.rm.len) === 0 ? `<img class="rc-end" src="${A.ui(rows.some(r => r.me && r.st.floor >= i && r.st.state !== 'play' || r.me && r.st.floor > i) ? 'lan1' : 'lan0')}" alt="" style="left:${(i / all * 100).toFixed(1)}%">` : `<u style="left:${(i / all * 100).toFixed(1)}%"></u>`)).join('');
      html = `<div class="rc-rope${down ? ' down' : ''}" role="group" aria-label="同台的人走到哪儿了">${knots}${hung}${down ? '<em>断线了，照常演，接上就补报</em>' : ''}</div>` +
        (rows.length > 1 ? `<button class="rc-boo" data-act="boo"${!left || down || !foe ? ' disabled' : ''} aria-label="喝倒彩，还剩 ${left} 声" data-tip="txt|喝倒彩|往对手的牌库里扔废牌，下一场仗就混进去。还剩 ${left} 声。"><img src="${A.fig('heckler')}" alt=""><span>${[0, 1, 2].map(i => `<i class="${i < left ? 'on' : ''}"></i>`).join('')}</span></button>` : '');
    }
    if (el._html !== html) { el._html = html; const cls = title ? 'at-title' : G.combat ? 'at-fight' : 'at-map'; el.className = cls; el.innerHTML = html; }
  }

  /* ---------- 散戏的名次 ---------- */
  function tableHTML() {
    const rows = R.table(); let rank = 0;
    return `<ol class="rc-rank">${rows.map((r, i) => { if (!i || r.st.score !== rows[i - 1].st.score || r.st.state === 'won' !== (rows[i - 1].st.state === 'won')) rank = i + 1;
      const t = r.st.state === 'play' ? (r.out ? '没回来，按最后报的算' : r.gone ? '掉线了，等着接回来' : '还在演') : STATE[r.st.state];
      return `<li class="${r.me ? 'me' : ''}${r.st.state === 'play' && !r.out ? ' live' : ''}"><i>${rank}</i>${sigil(r.sigil)}<span><b>${esc(r.name)}</b><small>第 ${r.st.floor} 步 · ${t}</small></span><em>${r.st.score}</em></li>`; }).join('')}</ol>`;
  }
  const finHTML = () => tableHTML() + (R.settled() ? '' : say('还有人在演，名次会变'));
  function paintFin() { const b = $('#rc-fin'); if (!b || !R.cur || !R.table().length) return; const h = finHTML(); if (b._h !== h) { b._h = h; b.innerHTML = h; } }

  UI.addMode('race', {
    name: '对台戏', keep: false, replay: true,
    label: r => `${LEN(r.len)} · 第 ${r.path.length} 步`,
    start: () => showRace(), again: () => showRace(),
    /* 倒彩记在这一格上：半路刷新再回来，混进来的还是那几张 */
    onCombat(c, run) {
      const nd = run.node; if (nd.boo == null) { nd.boo = Math.max(0, Math.min(2, R.boos() - (run.booed || 0))); run.booed = (run.booed || 0) + nd.boo; if (nd.boo) setTimeout(() => toast(`对面喝的倒彩落进牌库，混了 ${nd.boo} 张废牌`), 600); }
      for (let i = 0; i < nd.boo; i++) c.addCard('boo', 'draw');
    },
    finish(run) {
      const t = R.table(), top = t.length > 1 && R.settled() && t[0].me, won = run.over === 'won';
      return Object.assign({ html: `<div id="rc-fin">${t.length ? finHTML() : ''}</div>`, foot: btn('race', '回戏班') }, top ? { title: '压了一台', text: '河对岸的灯先暗了，看戏的都把船划到你这边来。' } : { title: won ? '满堂彩' : '戏散了', text: won ? '台下有人叫了一声好。再看看对岸演到哪儿了。' : '你这边的灯灭了，对岸的锣鼓还听得见。' });
    },
  });
  UI.addMenu({ id: 'race', icon: 'u_duel', text: '对台戏', act: 'race', order: 20 });
  UI.ACT.race = showRace;
  UI.ACT.boo = () => { if (R.boo()) { toast('你冲对面喝了一声倒彩'); sfx('debuff'); hud(); } };

  /* ---------- 锣响、有人来去 ---------- */
  let pend = null, was = null;
  function go() {   // 手上的动画演完再开
    if (!pend || (G.combat && G.busy)) return; const d = pend; pend = null; const c = R.cur;
    if (d.run) { UI.resumeRun(d.run); toast('接着上次的地方往下演'); return; }
    if (!c || !c.rm || c.rm.m !== d.m) return;
    const old = mid(), run = CM.newRun({ seed: d.seed, mode: 'race', len: d.len, asc: 0 }); run.raceM = d.m; was = null;
    UI.begin(run); toast(old ? '班主另开了一场，从头来过' : '开锣了，同一张戏单');
  }
  /* 对手那边的动静，一件事只说一次 */
  function news() {
    const c = R.cur; if (!c || c.phase !== 'in' || c.flag) { was = null; return; }
    const now = { m: c.rm ? c.rm.m : '', boos: R.boos(), ps: {} }; R.people().forEach(p => { if (!p.me) now.ps[p.s] = [p.on, p.st ? p.st.state : '', p.name]; });
    if (was && c.link === 'up') {
      if (was.m === now.m && now.boos > was.boos && mid()) { toast('对面冲你喝倒彩，下一场仗要混进废牌'); sfx('debuff'); }
      Object.keys(now.ps).forEach(s => { const a = was.ps[s], b = now.ps[s], nm = b[2];
        if (!a) { if (!mid()) { toast(`${nm} 进班了`); sfx('drum'); } }
        else if (a[0] && !b[0] && b[1] === 'play' && mid()) toast(`${nm} 掉线了，你接着演`); else if (!a[0] && b[0] && b[1] === 'play' && mid()) toast(`${nm} 回来了`);
        else if (a[1] === 'play' && b[1] && b[1] !== 'play' && was.m === now.m) { toast(`${nm} ${STATE[b[1]]}`); sfx('gong'); } });
    }
    if (c.link === 'up') was = now;
  }
  R.on((type, data) => {
    if (type === 'start') { pend = data; go(); } if (type === 'resume') { pend = { run: data }; go(); }
    if (type === 'net') { wake(); }
    news(); repaint(); hud(); paintFin();
  });
  /* 刷新以后回到开场：还没开锣的班直接接回去，演到一半的把门打开让玩家自己点 */
  function wake() {
    if (!first || R.cur || R.ready() !== 'ok' || G.run || !$('.title')) return; first = false; const s = R.saved(); if (!s) return;
    if (s.run) { if (!$('#overlays .ov')) showRace(); } else if (Date.now() - s.at < 18e5) { R.back(); } else R.drop();
  }
  UI.on('sync', () => { go(); hud(); }); UI.on('turn', go);
  ['title', 'map', 'combat', 'combat-end', 'finish', 'save'].forEach(n => UI.on(n, () => { if (n === 'title') wake(); if (n === 'title' || n === 'map') go(); hud(); if (n === 'finish') paintFin(); }));
  UI.on('net', wake);
  setInterval(() => { if (R.cur && !document.hidden) hud(); }, 1000);
})(typeof window !== 'undefined' ? window : globalThis);
