/* 小悠（自治镇民 NPC）的互动面板：
   展示她的实时动态、友善对话、成长进度、装备家具、近期生活日记，
   并提供去她家串门、看她的交易摊位、签留言本、再聊一句等快捷操作。 */
import { h, openPanel, uiIcon, itemIcon, button, divider, sfx, currentPanel, avatar, agoText } from './core.js';
import { cssV2 } from './info.js';
import { visit } from './folk.js';

export default function register(ui, game) {
  cssV2();
  let prof = null;

  ui.registerPanel('npc', () => {
    const npcApi = game.backend && game.backend.npc;
    if (!npcApi || !npcApi.enabled) return null;
    prof = npcApi.profile();
    const p = openPanel({
      name: 'npc',
      title: prof.name,
      icon: 'friends',
      width: 248,
      cls: 'tn-v-npc',
      render,
    });
    npcApi.sync(false).then(() => {
      const cur = currentPanel();
      if (cur && cur.name === 'npc') {
        prof = npcApi.profile();
        cur.rerender();
      }
    }).catch(() => {});
    return p;
  });

  function render(body) {
    const npcApi = game.backend && game.backend.npc;
    if (!npcApi || !npcApi.enabled) return;
    if (!prof) prof = npcApi.profile();
    const C = game.content;
    const now = game.now();
    const addr = game.world && game.world.homeLabel
      ? game.world.homeLabel(prof.slot, prof.town)
      : (prof.slot + 1) + ' 号';

    // 1. 头部名片：头像、名字、等级、门牌、当前动态
    body.appendChild(h('div', { class: 'tn-card tn-b-who tn-v-host' },
      h('div', { class: 'tn-inset tn-b-uico' }, avatar(prof.look)),
      h('div', { class: 'tn-col' },
        h('span', { class: 'tn-row' },
          h('span', { class: 'tn-name' }, prof.name),
          h('span', { class: 'tn-muted tn-small tn-num' }, 'Lv.' + prof.level)),
        h('span', { class: 'tn-muted tn-small tn-row' }, uiIcon('home'), addr, ' · ', prof.activity)),
      h('span', { class: 'tn-gap' }),
      h('span', { class: 'tn-b-on yes' }, h('i'), '镇民')));

    // 2. 友善对话气泡
    body.appendChild(h('div', { class: 'tn-card' },
      h('p', { class: 'tn-small', style: 'margin:0 0 6px;line-height:1.5;' }, prof.line),
      h('div', { class: 'tn-row', style: 'gap:6px;flex-wrap:wrap;' },
        button({
          label: '再聊一句',
          icon: 'chat',
          onClick: () => {
            sfx('open');
            prof = npcApi.greet();
            const cur = currentPanel();
            if (cur && cur.name === 'npc') cur.rerender();
          },
        }),
        button({
          label: '去串门',
          icon: 'home',
          onClick: () => visit(game, { uid: prof.uid, name: prof.name, town: prof.town, slot: prof.slot }),
        }),
        button({
          label: '看摊位',
          icon: 'market',
          onClick: () => ui.open('market', { seller: prof.uid, sellerName: prof.name }),
        }),
        button({
          label: '留言本',
          icon: 'pix:book',
          onClick: () => ui.open('guestbook', { uid: prof.uid }),
        }))));

    // 3. 成长与装备摘要
    const st = prof.stats || {};
    body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('bag'), '生活进展', divider()));
    body.appendChild(h('div', { class: 'tn-card tn-small', style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px;' },
      h('span', null, '收获作物：', h('b', { class: 'tn-num' }, String(st.harvested || 0))),
      h('span', null, '钓到鱼：', h('b', { class: 'tn-num' }, String(st.fished || 0))),
      h('span', null, '砍柴伐木：', h('b', { class: 'tn-num' }, String(st.chopped || 0))),
      h('span', null, '采集挖矿：', h('b', { class: 'tn-num' }, String((st.gathered || 0) + (st.mined || 0)))),
      h('span', null, '做饭手工：', h('b', { class: 'tn-num' }, String((st.cooked || 0) + (st.crafted || 0)))),
      h('span', null, '小屋家具：', h('b', { class: 'tn-num' }, String(prof.furnitureCount || 0) + ' 件')),
      h('span', null, '当前存款：', h('b', { class: 'tn-num' }, String(prof.coins || 0) + ' 铜板')),
      h('span', null, '邻居帮浇：', h('b', { class: 'tn-num' }, String(st.helpedByPlayers || 0) + ' 格'))));

    if (prof.equipment && prof.equipment.length) {
      const equipRow = h('div', { class: 'tn-row', style: 'gap:6px;flex-wrap:wrap;margin-top:4px;' });
      for (const id of prof.equipment) {
        const it = C.ITEMS && C.ITEMS[id];
        equipRow.appendChild(h('span', { class: 'tn-card tn-small tn-row', style: 'padding:2px 6px;gap:4px;' },
          itemIcon(id), it ? it.name : id));
      }
      body.appendChild(equipRow);
    }

    // 4. 近期小镇日记
    if (prof.diary && prof.diary.length) {
      body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('note'), '最近动态', divider()));
      const list = h('div', { class: 'tn-v-notes' });
      for (const d of prof.diary.slice(0, 5)) {
        list.appendChild(h('div', { class: 'tn-v-note' },
          h('div', { class: 'tn-v-notehead' },
            h('b', null, prof.name),
            h('span', { class: 'tn-gap' }),
            h('span', { class: 'tn-muted tn-small' }, agoText(d.at, now))),
          h('p', { class: 'tn-v-notetext' }, d.text)));
      }
      body.appendChild(list);
    }
  }
}
