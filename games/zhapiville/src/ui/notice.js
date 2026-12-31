/* 留言板：小镇公告（今天是哪一季第几天、离换季还有几天、这一季能种什么）+ 留言：
   最近 30 条（小头像、名字、多久以前、一句话；自己的能删），上面能贴一条（60 字，一分钟一条）。game.backend.notes.*
   异步的：加载中 / 出错都有样子。同镇的人在邻居那一页（social.js）。 */
import { h, openPanel, itemIcon, uiIcon, badge, button, iconButton, tooltip, loadingState, errorState, emptyState, SEASON_ZH, dayText, currentPanel, avatar, agoText, errText, itemName, sfx } from './core.js';
import { cssV2 } from './info.js';
import { textField } from './social.js';
import { parseRequest, formatRequest, dailyCoopGoal, REQUEST_ITEMS } from '../data/community.js';
import { nickEl } from './remark.js';

const NEXT = { spring: 'summer', summer: 'autumn', autumn: 'winter', winter: 'spring' };

export default function register(ui, game) {
  cssV2();
  const nt = { status: 'idle', rows: [], text: '', busy: false, tab: 'board', reqKind: '求购', reqItem: 'wood', reqN: 5, reqNote: '' };

  ui.registerPanel('notice', (params = {}) => {
    if (params.tab === 'people') return ui.open('friends');      /* 同镇的人在邻居那一页（social.js） */
    if (params.tab === 'coop' || params.tab === 'board') nt.tab = params.tab;
    const p = openPanel({ name: 'notice', title: '留言板', icon: 'pix:board', width: 260, cls: 'tn-b-notice', render });
    loadNotes();
    return p;
  });

  async function loadNotes() {
    if (nt.status !== 'ok') { nt.status = 'loading'; rerender(); }
    try { nt.rows = (await game.backend.notes.list()) || []; nt.status = 'ok'; }
    catch (e) { nt.status = 'err'; }
    rerender();
  }
  // 重画时别打断正在打的字：记下焦点，画完放回去
  function rerender() {
    const p = currentPanel();
    if (!p || p.name !== 'notice') return;
    const a = document.activeElement, typing = a && a.dataset && (a.dataset.key === 'note' || a.dataset.key === 'reqnote');
    const pos = typing ? a.selectionStart : 0;
    const key = typing ? a.dataset.key : '';
    p.rerender();
    if (typing) { const i = p.body.querySelector('[data-key="' + key + '"]'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (e) { /* 不管 */ } } }
  }

  function render(body) {
    const C = game.content, R = game.rules, T = R.time || R, now = game.now();
    const tabBar = h('div', { class: 'tn-tabs tn-nt-tabs', role: 'tablist' },
      [['board', '公告与留言'], ['coop', '邻里互助']].map(([id, label]) => {
        const b = h('button', { type: 'button', role: 'tab', class: ['tn-tab', nt.tab === id && 'on'], 'aria-selected': nt.tab === id ? 'true' : 'false', dataset: { key: 'ntab:' + id } }, label);
        b.addEventListener('click', () => { if (nt.tab === id) return; sfx('tab'); nt.tab = id; rerender(); });
        return b;
      }),
    );
    body.appendChild(tabBar);
    if (nt.tab === 'coop') { renderCoop(body, C, T, now); return; }

    const season = T.season(now);
    const msLeft = T.msToNextSeason ? T.msToNextSeason(now) : 0;
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
    const crops = Object.keys(C.CROPS).filter((id) => C.CROPS[id].seasons.includes(season));
    const next = NEXT[season];
    const nextNew = Object.keys(C.CROPS).filter((id) => C.CROPS[id].seasons.includes(next) && !C.CROPS[id].seasons.includes(season));

    if (ui.mayorRow) body.appendChild(ui.mayorRow());        // 村长是谁、他贴的话
    if (ui.villageRow) body.appendChild(ui.villageRow());   // 村庄几级、今天有什么活动
    // ---------------- 公告
    const seeds = h('div', { class: 'tn-b-seeds' });
    for (const id of crops) {
      const s = h('span', { class: 'tn-slot tn-b-seed' }, itemIcon(id));
      tooltip(s, C.CROPS[id].name);
      seeds.appendChild(s);
    }
    const left = daysLeft <= 1 ? (msLeft <= 4 * 3600000 ? '凌晨 4 点就换季了' : '明天凌晨 4 点换季') : '还有 ' + daysLeft + ' 天换季';
    body.appendChild(h('div', { class: 'tn-card tn-b-board' },
      h('div', { class: 'tn-inset tn-b-season s-' + season }, uiIcon(season)),
      h('div', { class: 'tn-col tn-b-boardinfo' },
        h('div', { class: 'tn-row' }, h('b', { class: 'tn-b-big' }, dayText(T, now)), h('span', { class: 'tn-gap' }), badge(left)),
        h('span', { class: 'tn-muted tn-small' }, '这一季能种：'),
        seeds,
        nextNew.length ? h('span', { class: 'tn-muted tn-small tn-b-next' }, '下一季是' + SEASON_ZH[next] + '天，' + nextNew.map((id) => C.CROPS[id].name).join('、') + '就能种了') : null,
      ),
    ));
    body.appendChild(h('p', { class: 'tn-hint-line tn-b-rule' }, uiIcon('clock'), '每天凌晨 4 点换新的小事 · 一周换一季'));

    renderNotes(body, now);
  }

  // ---------------- 邻里互助（今日共作 + 求购/互换）
  function renderCoop(box, C, T, now) {
    const goal = dailyCoopGoal(game.state && game.state.town, T.dayIndex ? T.dayIndex(now) : 0);
    box.appendChild(h('div', { class: 'tn-card tn-nt-goal' },
      h('div', { class: 'tn-inset tn-nt-goalico' }, uiIcon(goal.icon)),
      h('div', { class: 'tn-col tn-nt-grow' },
        h('div', { class: 'tn-row' }, badge('今日共作'), h('b', null, goal.name)),
        h('span', { class: 'tn-muted tn-small' }, goal.desc)),
      button({ label: goal.action, small: true, onClick: () => {
        if (goal.panel === 'party') {
          const p = currentPanel(); if (p && p.close) p.close();
          if (game.world && game.world.party && game.world.party.go) game.world.party.go();
          else ui.open('party');
        } else ui.open(goal.panel);
      } }),
    ));

    const validItems = REQUEST_ITEMS.filter((id) => C.ITEMS && C.ITEMS[id]);
    if (!validItems.includes(nt.reqItem)) nt.reqItem = validItems[0] || 'wood';
    const selKind = h('select', { class: 'tn-b-input tn-nt-sel tn-nt-kind', 'aria-label': '类型' },
      h('option', { value: '求购', selected: nt.reqKind === '求购' }, '求购'),
      h('option', { value: '互换', selected: nt.reqKind === '互换' }, '互换'),
    );
    selKind.addEventListener('change', () => { nt.reqKind = selKind.value; });
    const selItem = h('select', { class: 'tn-b-input tn-nt-sel tn-nt-grow', 'aria-label': '物品' },
      validItems.map((id) => h('option', { value: id, selected: nt.reqItem === id }, itemName(id))),
    );
    selItem.addEventListener('change', () => { nt.reqItem = selItem.value; });
    const qtyIn = h('input', { class: 'tn-b-input tn-nt-sel tn-nt-qty', type: 'number', min: 1, max: 99, value: String(nt.reqN), 'aria-label': '数量' });
    qtyIn.addEventListener('input', () => { nt.reqN = Math.max(1, Math.min(99, parseInt(qtyIn.value, 10) || 1)); });
    const noteField = textField({ max: 32, placeholder: '附言（选填）', value: nt.reqNote, key: 'reqnote', onInput: (v) => { nt.reqNote = v; }, onEnter: postRequest });
    box.appendChild(h('div', { class: 'tn-card tn-nt-compose' },
      h('div', { class: 'tn-row tn-nt-row' }, selKind, selItem, qtyIn),
      h('div', { class: 'tn-row tn-nt-row' }, noteField, button({ label: nt.busy ? '发布中…' : '贴互助', small: true, icon: 'note', disabled: nt.busy, onClick: postRequest })),
    ));

    if (nt.status === 'loading' || nt.status === 'idle') { box.appendChild(loadingState('正在看邻里互助…')); return; }
    if (nt.status === 'err') { box.appendChild(errorState('没看清互助信息，等会儿再试', () => loadNotes())); return; }
    const reqs = nt.rows.map((n) => ({ n, req: parseRequest(n.text) })).filter((x) => x.req && C.ITEMS && C.ITEMS[x.req.item]);
    if (!reqs.length) { box.appendChild(emptyState('还没有邻居发求购，发第一条吧', 'pix:board')); return; }
    const inv = (game.state && game.state.inv) || {};
    const list = h('div', { class: 'tn-v-notes' });
    for (const { n, req } of reqs) {
      const have = inv[req.item] || 0;
      list.appendChild(h('div', { class: 'tn-v-post', dataset: { key: 'req:' + n.id } },
        h('span', { class: 'tn-inset tn-b-avabox' }, avatar(n.mine ? game.state.look : n.look)),
        h('div', { class: ['tn-v-note', n.mine && 'mine'] },
          h('div', { class: 'tn-v-notehead' }, h('b', null, n.mine ? '我' : nickEl(n.uid, n.name)), badge(req.kind), h('span', { class: 'tn-muted tn-small' }, agoText(n.at, now)), h('span', { class: 'tn-gap' }),
            n.mine ? iconButton({ icon: 'close', title: '撤回', class: 'tn-v-del', onClick: () => remove(n) }) : null),
          h('div', { class: 'tn-row tn-nt-row tn-nt-item' },
            itemIcon(req.item), h('b', null, itemName(req.item) + ' ×' + req.n),
            h('span', { class: 'tn-muted tn-small' }, '（我有 ' + have + '）'),
            h('span', { class: 'tn-gap' }),
            !n.mine ? (have > 0
              ? button({ label: '去挂单', small: true, onClick: () => ui.open('market', { item: req.item }) })
              : button({ label: '看交易行', kind: 'plain', small: true, onClick: () => ui.open('market', { tab: 'buy' }) })) : null),
          req.note ? h('p', { class: 'tn-v-notetext' }, req.note) : null)));
    }
    box.appendChild(list);
  }

  async function postRequest() {
    if (nt.busy) return;
    const text = formatRequest(nt.reqKind, nt.reqItem, nt.reqN, nt.reqNote);
    nt.busy = true; rerender();
    let r;
    try { r = await game.backend.notes.post(text); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    nt.busy = false;
    if (r && r.ok) { sfx('coin'); ui.toast('已贴到邻里互助', 'good'); nt.reqNote = ''; await loadNotes(); }
    else { ui.toast(errText(r, '没发出去'), 'bad'); rerender(); }
  }

  // ---------------- 留言
  function renderNotes(box, now) {
    const max = (game.content.SOCIAL && game.content.SOCIAL.noteLen) || 60;
    const field = textField({ max, placeholder: '写点什么，镇上的人都看得到', value: nt.text, key: 'note', onInput: (v) => { nt.text = v; }, onEnter: () => post() });
    box.appendChild(h('div', { class: 'tn-v-addrow tn-v-compose' }, field, button({ label: nt.busy ? '正在贴…' : '贴上', icon: 'note', disabled: nt.busy, onClick: post })));
    box.appendChild(h('p', { class: 'tn-muted tn-small tn-v-under' }, '一分钟能贴一条，自己的可以撕掉。'));
    if (nt.status === 'loading' || nt.status === 'idle') { box.appendChild(loadingState('正在看板子上贴了什么…')); return; }
    if (nt.status === 'err') { box.appendChild(errorState('没看清留言，等会儿再试', () => loadNotes())); return; }
    if (!nt.rows.length) { box.appendChild(emptyState('板子上还空着，贴第一条吧', 'pix:board')); return; }
    const C = game.content;
    const list = h('div', { class: 'tn-v-notes' });
    for (const n of nt.rows) {
      const del = n.mine ? iconButton({ icon: 'close', title: '撕掉', class: 'tn-v-del', onClick: () => remove(n) }) : null;
      const req = parseRequest(n.text);
      list.appendChild(h('div', { class: 'tn-v-post', dataset: { key: 'n:' + n.id } },
        h('span', { class: 'tn-inset tn-b-avabox' }, avatar(n.mine ? game.state.look : n.look)),
        h('div', { class: ['tn-v-note', n.mine && 'mine'] },
          h('div', { class: 'tn-v-notehead' }, h('b', null, n.mine ? '我' : nickEl(n.uid, n.name)), req && C.ITEMS && C.ITEMS[req.item] ? badge(req.kind) : null, h('span', { class: 'tn-muted tn-small' }, agoText(n.at, now)), h('span', { class: 'tn-gap' }), del),
          req && C.ITEMS && C.ITEMS[req.item]
            ? h('div', { class: 'tn-row tn-nt-row' }, itemIcon(req.item), h('b', null, itemName(req.item) + ' ×' + req.n), req.note ? h('span', { class: 'tn-muted tn-small' }, req.note) : null)
            : h('p', { class: 'tn-v-notetext' }, n.text))));
    }
    box.appendChild(list);
  }
  async function post() {
    const text = String(nt.text || '').trim();
    if (nt.busy) return;
    if (!text) { ui.toast('写点什么吧', 'bad'); return; }
    nt.busy = true; rerender();
    let r;
    try { r = await game.backend.notes.post(text); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    nt.busy = false;
    if (r && r.ok) { sfx('coin'); ui.toast('贴上去了', 'good'); nt.text = ''; await loadNotes(); }
    else { ui.toast(errText(r, '没贴上'), 'bad'); rerender(); }
  }
  async function remove(n) {
    let r;
    try { r = await game.backend.notes.remove(n.id); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    if (r && r.ok) { ui.toast('撕掉了', 'info'); nt.rows = nt.rows.filter((x) => x !== n); rerender(); }
    else ui.toast(errText(r, '没撕掉'), 'bad');
  }
}
