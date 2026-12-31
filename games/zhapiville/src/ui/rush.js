/* 守家门的界面：左上几颗心和挑到的本事，顶上打到第几波（打史莱姆王时换成血条），三选一的卡片，倒下、打赢两张牌子。
   打斗在 world/rush.js，数在 data/rush.js。它每变一下就发 game.emit('rush', …)，这里照着画。
   - 打的时候别的界面全收起来（html.tn-rush-on），按键也只归这里管，免得一边躲一边误开了背包。
   - 新号：开头剧情放完就开打；打到一半刷新了，接着那一波打。老号从不自己弹出来：家门口有个空台子，想打了按 E。
   - 不想打：右上角暂停，点“先不打”，以后不再自动开。没有键盘的手机先不自动开，那边还没有翻滚的按钮。 */
import { h, uiRoot, uiIcon, itemIcon, rushIcon, partyIcon, loadSheets, button, useCss, sfx, isOpen, setModal, toast } from './core.js';
import { BOONS } from '../data/rush.js';
import { brandNew } from '../guide/lessons.js';

const KEY = 'town.rush.v1', SKIP = 'town.rush.skip', OLD = 6 * 3600e3;
const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const put = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 隐私模式 */ } };
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const nth = (n) => (n <= 10 ? CN[n] : n < 20 ? '十' + CN[n - 10] : CN[Math.floor(n / 10)] + '十' + (n % 10 ? CN[n % 10] : ''));

export default function register(ui, game) {
  useCss('tn-css-rush', new URL('./panels-rush.css', import.meta.url).href);
  const W = () => game.world && game.world.rush, html = document.documentElement;
  const uid = () => (game.state && game.state.uid) || '';
  const later = new Set(), wait = (fn, ms) => { const t = setTimeout(() => { later.delete(t); fn(); }, ms); later.add(t); return t; };
  let on = false, v = null, pick = null, end = null, pausing = null, tried = {}, gift = null;

  // ================================================================ 打的时候一直在的
  const hearts = h('div', { class: 'tn-rs-hearts', role: 'meter', 'aria-label': '心' }), bag = h('div', { class: 'tn-rs-bag' });
  const pips = h('div', { class: 'tn-rs-pips', 'aria-hidden': 'true' });
  const fill = h('i', { class: 'now' }), ghost = h('i', { class: 'old' }), bossBar = h('div', { class: 'tn-rs-boss', hidden: true, role: 'meter', 'aria-label': '史莱姆王的血' }, h('span', { class: 'tn-rs-king' }, rushIcon('rush_king')), h('b', null, '史莱姆王'), h('div', { class: 'tn-rs-hp' }, ghost, fill));
  const pauseB = h('button', { type: 'button', class: 'tn-rs-pause', 'aria-label': '暂停' }, h('i'), h('i')), shout = h('div', { class: 'tn-rs-shout', role: 'status', hidden: true });
  const cap = (t) => h('kbd', { class: 'tn-rs-cap' }, t), KEYS = { move: ['W', 'A', 'S', 'D'], cut: ['空格'], roll: ['Shift'] }, SAY = { move: '走', cut: '砍', roll: '滚开' };
  const tips = h('div', { class: 'tn-rs-tips', hidden: true }), red = h('div', { class: 'tn-rs-red', 'aria-hidden': 'true' }), stage = h('div', { class: 'tn-rs-stage' });
  const root = h('div', { class: 'tn-rs', hidden: true }, red, h('div', { class: 'tn-rs-left' }, hearts, bag), h('div', { class: 'tn-rs-top' }, pips, bossBar), pauseB, shout, tips, stage);
  uiRoot().appendChild(root);
  pauseB.addEventListener('click', () => { pauseB.blur(); pause(); });

  function drawHearts(q) {
    if (!on) return; hearts.textContent = ''; hearts.setAttribute('aria-valuenow', q.hp); hearts.setAttribute('aria-valuemax', q.max);
    for (let i = 0; i < Math.ceil(q.max / 2); i++) hearts.appendChild(uiIcon(q.hp >= i * 2 + 2 ? 'heart' : q.hp === i * 2 + 1 ? 'heart_half' : 'heart_empty'));
    if (drawHearts.hp !== undefined && q.hp < drawHearts.hp) { pop(hearts, 'hit'); pop(red, 'hit'); }
    drawHearts.hp = q.hp; root.classList.toggle('low', q.hp > 0 && q.hp <= 2);
  }
  const pop = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
  const level = (id, n, m = BOONS[id].max) => h('span', { class: 'tn-rs-lv' }, Array.from({ length: m }, (_, i) => h('i', { class: i < n && 'on' })));
  function drawBag(fresh) {
    bag.textContent = '';
    for (const id of Object.keys(v.boons || {})) if (BOONS[id]) bag.appendChild(h('span', { class: ['tn-rs-got', id === fresh && 'fresh'] }, rushIcon('b_' + id, 1), level(id, v.boons[id])));
  }
  function drawTop() {
    const boss = !!v.boss; pips.hidden = boss; bossBar.hidden = !boss;
    if (boss) { const k = Math.max(0, v.boss.hp / v.boss.max) * 100 + '%'; fill.style.width = k; ghost.style.width = k; bossBar.classList.toggle('rage', !!v.boss.rage); return; }
    const sig = v.wave + '/' + v.phase; if (pips.dataset.sig === sig) return; pips.dataset.sig = sig; pips.textContent = '';
    for (let i = 0; i < v.waves; i++) pips.appendChild(h('i', { class: i < v.wave || (i === v.wave && v.phase === 'clear') ? 'on' : i === v.wave ? 'now' : '' }));
    pips.appendChild(rushIcon('rush_king'));
  }
  function call(text, icon, ms = 1300) { shout.textContent = ''; if (icon) shout.append(icon); shout.append(h('b', null, text)); shout.hidden = false; pop(shout, 'go'); clearTimeout(call.t); call.t = wait(() => { shout.hidden = true; }, ms); }

  /* 头一回打：三样按键画在下面，做过一样勾掉一样，都做过就收 */
  function drawTips() {
    const need = v && v.night === 1 && on && !(tried.move && tried.cut && tried.roll) && v.wave <= 1 && (v.phase === 'wave' || v.phase === 'intro');
    tips.hidden = !need; if (!need) return; const sig = JSON.stringify(tried); if (tips.dataset.sig === sig) return; tips.dataset.sig = sig; tips.textContent = '';
    for (const k of ['move', 'cut', 'roll']) tips.appendChild(h('span', { class: ['tn-rs-tip', k, tried[k] && 'ok'] }, h('span', { class: 'tn-rs-keys' }, KEYS[k].map(cap), k === 'cut' ? uiIcon('pix:mouse') : null), h('b', null, SAY[k]), h('em', null, uiIcon('check'))));
  }
  const did = (k) => { if (tried[k]) return; tried = { ...tried, [k]: 1 }; if (!tips.hidden) sfx('tick'); drawTips(); if (tried.move && tried.cut && tried.roll) { tips.classList.add('bye'); wait(() => { tips.classList.remove('bye'); tips.hidden = true; }, 500); tips.hidden = false; } };

  // ================================================================ 三选一
  function deal() {
    drop(); const at = Date.now(), cards = (v.offer || []).map((id, i) => {
      const b = BOONS[id], n = (v.boons[id] || 0), el = h('button', { type: 'button', class: ['tn-rs-card', n && 'more'], style: { '--i': i }, dataset: { id }, 'aria-label': b.name + '，' + b.say },
        h('span', { class: 'tn-rs-art' }, rushIcon('b_' + id)), h('b', null, b.name), h('span', { class: 'tn-rs-say' }, b.say), level(id, n + 1), cap(String(i + 1)));
      el.addEventListener('click', () => take(i)); el.addEventListener('pointerenter', () => sfx('tab')); return el;
    });
    /* 打得正欢的时候手停不下来：卡片刚摆出来的半秒里按什么都不算 */
    const take = (i) => {
      if (!pick || pick.done || Date.now() - at < 500 || !cards[i]) return; pick.done = true;
      cards.forEach((c, j) => { c.disabled = true; c.classList.add(j === i ? 'yes' : 'no'); }); sfx('star');
      wait(() => { const id = cards[i].dataset.id; drop(); W().choose(id); }, 420);
    };
    pick = { el: h('div', { class: 'tn-rs-pick' }, h('p', { class: 'tn-rs-ask' }, '挑一样，变强'), h('div', { class: 'tn-rs-cards' }, cards)), take, done: false };
    stage.appendChild(pick.el); sfx('paper');
  }
  function drop() { if (pick) { pick.el.remove(); pick = null; } }

  // ================================================================ 倒下、打赢、暂停
  const plate = (cls, ...kids) => { shut(); end = { el: h('div', { class: ['tn-rs-end', cls] }, h('div', { class: 'tn-rs-plate' }, kids)), at: Date.now(), ok: null }; stage.appendChild(end.el); return end; };
  function shut() { if (end) { end.el.remove(); end = null; } }
  const num = (ic, t) => h('span', { class: 'tn-rs-num' }, ic, h('b', { class: 'tn-num' }, t));
  function lost() {
    const again = () => { shut(); W().retry(); }, p = plate('lost', h('div', { class: 'tn-rs-faces', 'aria-hidden': 'true' }, uiIcon('heart_empty')), h('h2', null, '倒下了'), h('p', null, '挑过的本事都还在，这一波再来一次。'),
      h('div', { class: 'tn-rs-acts' }, button({ label: '再来', kind: 'primary', onClick: again }), button({ label: '先不打', kind: 'plain', onClick: () => quit(true) })));
    p.ok = again;
  }
  const crown = () => h('span', { class: 'tn-rs-crown', 'aria-hidden': 'true' }, partyIcon('crown_0'));
  function won() {
    const night = v.night, first = night === 1, done = () => { shut(); quit(false, 'won'); };
    const p = plate('won', crown(), h('h2', null, '第' + nth(night) + '夜，守住了'), h('div', { class: 'tn-rs-nums' }, num(uiIcon('clock'), clock(v.secs)), num(itemIcon('sword_wood'), String(v.kills))),
      gift ? h('div', { class: 'tn-rs-gift' }, itemIcon(gift), h('b', null, '木剑，归你了')) : null,
      h('div', { class: 'tn-rs-next' }, h('span', null, itemIcon('sword_copper'), h('b', null, '好剑更疼')), h('span', null, itemIcon('grilled_fish'), h('b', null, '吃饱多一颗心'))),
      h('p', null, '王冠摆在家门口。想守第' + nth(night + 1) + '夜，走过去按 E。'),
      h('div', { class: 'tn-rs-acts' }, button({ label: first ? '看看我的家' : '好', kind: 'primary', onClick: done })));
    p.ok = done;
  }
  function pause() {
    if (!on || pick || end || pausing || isOpen()) return; const release = ui.core.hold(), go = () => { if (!pausing) return; pausing = null; shut(); release(); };
    pausing = go; const p = plate('pause', h('h2', null, '歇一下'), h('div', { class: 'tn-rs-help' }, ['move', 'cut', 'roll'].map((k) => h('span', null, h('span', { class: 'tn-rs-keys' }, KEYS[k].map(cap)), h('b', null, SAY[k])))),
      h('div', { class: 'tn-rs-acts' }, button({ label: '接着打', kind: 'primary', onClick: go }), button({ label: '先不打', kind: 'plain', onClick: () => { go(); quit(true); } })));
    p.ok = go;
  }

  // ================================================================ 开打、收场
  const MOVE = /^(KeyW|KeyA|KeyS|KeyD|Arrow\w+)$/, CUT = /^(Space|KeyE|KeyJ|Enter)$/, ROLL = /^(ShiftLeft|ShiftRight|KeyK)$/;
  function keys(e) {
    if (isOpen() && !pausing) { if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); ui.close(); } return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (pick) { const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code), k = i < 0 ? ['Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code) : i; if (k >= 0 && !e.repeat) pick.take(k); if (k >= 0 || !/^(Tab|Enter|Space)$/.test(e.code)) { e.preventDefault(); e.stopPropagation(); } return; }
    if (end) { if (/^(Enter|KeyE)$/.test(e.code) && !e.repeat && Date.now() - end.at > 700 && end.ok) { e.preventDefault(); end.ok(); } else if (e.code === 'Escape' && pausing) { e.preventDefault(); pausing(); } if (e.code !== 'Tab' && !/^(Enter|Space)$/.test(e.code)) e.stopPropagation(); if (e.code === 'Enter' || e.code === 'KeyE') e.stopPropagation(); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) pause(); return; }
    if (MOVE.test(e.code)) did('move'); else if (CUT.test(e.code)) did('cut'); else if (ROLL.test(e.code)) did('roll');
  }
  const mouse = (e) => { if (on && e.button === 0 && e.target && e.target.id === 'game') did('cut'); };
  function show(o) {
    if (on) return; on = true; gift = null; tried = o.night === 1 && !o.wave ? {} : { move: 1, cut: 1, roll: 1 }; drawHearts.hp = undefined; pips.dataset.sig = tips.dataset.sig = '';
    html.classList.add('tn-rush-on'); root.hidden = false; root.classList.remove('low'); setModal(keys); window.addEventListener('pointerdown', mouse, true);
  }
  function hide() {
    if (!on) return; on = false; for (const t of later) clearTimeout(t); later.clear(); drop(); if (pausing) pausing(); shut(); shout.hidden = true; tips.hidden = true;
    html.classList.remove('tn-rush-on'); root.hidden = true; setModal(null); window.removeEventListener('pointerdown', mouse, true);
  }
  /** 开打。o = { night, wave, boons } */
  function start(o = {}) {
    const r = W(); if (!r || r.on() || isOpen()) return false; const q = { night: 1, wave: 0, boons: {}, ...o };
    show(q); if (!r.start(q)) { hide(); return false; } return true;
  }
  function quit(mine, why) { put(KEY, null); if (mine) put(SKIP, { uid: uid() }); const r = W(); if (r && r.on()) r.stop(why || 'quit'); hide(); }

  game.on('hp', (q) => { if (on) drawHearts(q); });
  game.on('rush', (e) => {
    v = e; const t = e.type;
    if (t === 'ask') { if (!start({ night: e.night })) toast('回到家门口再守', 'info'); return; }
    if (t === 'end') { hide(); return; }
    if (!on) return;
    if (t !== 'hp' && t !== 'roll' && t !== 'dodge') { drawBag(t === 'chose' ? e.id : null); drawTips(); } drawTop();
    if (t === 'start' && e.night > 1) call('第' + nth(e.night) + '夜');
    else if (t === 'wave') { if (e.wave || e.night === 1) call('第' + nth(e.wave + 1) + '波'); }
    else if (t === 'boss') call('史莱姆王来了', rushIcon('rush_king'), 1800);
    else if (t === 'rage') call('它生气了', rushIcon('rush_king'));
    else if (t === 'clear') call('守住了', null, 700);
    else if (t === 'dodge') call('好险', null, 600);
    else if (t === 'pick') deal();
    else if (t === 'lost') wait(lost, 1100);
    else if (t === 'won') {
      put(KEY, null); put(SKIP, null); const night = e.night, had = itemIn('sword_wood');
      Promise.resolve(game.act({ type: 'rush', night })).then((r) => { if (r && r.ok && night === 1 && !had && itemIn('sword_wood')) gift = 'sword_wood'; }).catch(() => {});
      wait(won, 1500);
    }
    /* 记住打到哪儿了：刷新一下还接着打 */
    if ((t === 'wave' || t === 'boss' || t === 'chose') && e.phase !== 'won') put(KEY, { uid: uid(), night: e.night, wave: e.wave, boons: e.boons, at: Date.now() });
  });
  const itemIn = (id) => ((game.state && game.state.inv && game.state.inv[id]) || 0) > 0;

  ui.rush = {
    playing: () => on, start, stop: () => quit(false),
    /** 等一下自己就要开打（新号）：教学、信先别出来抢话 */
    due: () => due,
  };

  // ================================================================ 自己开的两种时候
  const pad = () => { try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; } catch (e) { return false; } };
  const mineSkip = () => { const k = get(SKIP); return !!k && k.uid === uid(); };
  const saved = () => { const r = get(KEY); return r && r.uid === uid() && r.night >= 1 && Date.now() - r.at < OLD ? r : null; };
  const wants = () => { if (!game.state || pad()) return null; const r = saved(), best = game.rules.rushView(game.state).best; if (r && r.night <= best + 1) return r; return brandNew(game.state) && !best && !mineSkip() ? { night: 1 } : null; };
  let due = !!wants(), tries = 0;
  /* 载入页、标题页、开头剧情都过去了，人站在自家门口，再开 */
  function look() {
    if (!due) return; const o = wants(); if (!o) { due = false; return; }
    const busy = !game.world || !W() || html.classList.contains('tn-title-on') || html.classList.contains('tn-story-on') || (ui.story && ui.story.playing()) || document.getElementById('home-overlay') || isOpen();
    if (!busy) { if (start(o)) { due = false; return; } if (++tries > 40) { due = false; return; } }
    setTimeout(look, 150);
  }
  loadSheets().then(() => Promise.resolve(ui.ready)).then(() => { if (ui.story) ui.story.after(() => setTimeout(look, 250)); else look(); });
}
