/* 备注：给别的玩家写几个只有自己看得见的字（存在 game.backend.remarks，见 net/remarks.js）。
     nick(uid, 真名)     一句话里用：写过备注就是「备注（真名）」，没写过就是真名
     nickEl(uid, 真名)   界面上用：备注在前，真名小一号跟在后面；没写过就是真名那几个字
     tagEditor({...})    一行输入框：对勾存下、小桶删掉、Esc 算了。邻居那一页和下面的名片都用它
   名片（ui.who）：点一个玩家打招呼的时候，TA 头顶弹一张小名片，一支笔，点了就能写备注。跟着人走，几秒后自己收起来。
   备注和真名都是玩家打的字：只当文字放进去。 */
import { h, uiIcon, iconButton, avatar, tooltip, sfx, uiRoot, getGame, useCss, onPanelChange, isOpen } from './core.js';
import { both, TAG_MAX } from '../net/remarks.js';
import { textField } from './social.js';

const R = () => { const g = getGame(); return (g && g.backend && g.backend.remarks) || null; };
const css = () => useCss('tn-remark-css', new URL('./panels-remark.css', import.meta.url).href);
export const tagOf = (uid) => { const r = R(); return r && uid ? r.of(String(uid)) : ''; };
export const nick = (uid, name) => both(tagOf(uid), String(name || '邻居'));
export function nickEl(uid, name) {
  const t = tagOf(uid), n = String(name || '邻居'); if (!t) return n;
  css(); return h('span', { class: 'tn-rk' }, h('span', { class: 'tn-rk-t' }, t), h('small', { class: 'tn-rk-n' }, n));
}
/** 有的地方只给了名字、没给账号：同镇的人里正好有这个名字，就认得出是谁 */
export function uidOf(name) { const w = (getGame() || {}).world, m = ((w && w.members) || []).find((x) => x.name === name); return m ? m.uid : null; }

/** value / onInput：外面整块重画时，把打了一半的字接着给它。done(存了没有) 收起来时叫 */
export function tagEditor({ uid, name, value, onInput, done }) {
  css();
  const was = tagOf(uid), f = textField({ max: TAG_MAX, placeholder: '写个备注', value: value === undefined ? was : value, key: 'tag', onInput });
  let over = false;
  const end = (saved) => { if (over) return; over = true; if (done) done(saved); };
  const put = (t) => { if (over) return; const r = R(), got = r ? r.set(uid, t) : ''; if (got !== was) sfx(got ? 'coin' : 'paper'); end(true); };
  f.input.setAttribute('aria-label', '给 ' + name + ' 写备注，只有自己看得见');
  f.input.autocomplete = 'off'; f.input.spellcheck = false;
  f.input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;                 /* 拼音还没选字：回车是选字，不是存 */
    if (e.key === 'Enter') { e.preventDefault(); put(f.input.value); } else if (e.key === 'Escape') { e.preventDefault(); end(false); }
  });
  f.input.addEventListener('keyup', (e) => e.stopPropagation());
  return h('div', { class: 'tn-rk-edit' }, f,
    iconButton({ icon: 'check', title: '存下', class: 'tn-rk-b ok', onClick: () => put(f.input.value) }),
    was ? iconButton({ icon: 'pix:bin', title: '删掉备注', class: 'tn-rk-b', onClick: () => put('') }) : iconButton({ icon: 'close', title: '算了', class: 'tn-rk-b', onClick: () => end(false) }));
}
/** 那支笔 */
export const tagButton = (uid, onClick) => { css(); return iconButton({ icon: 'pix:pen', title: tagOf(uid) ? '改备注' : '写备注', class: 'tn-rk-pen', onClick }); };
export function focusTag(box) { const i = box.querySelector('[data-key="tag"]'); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(i.value.length, i.value.length); } }

// ===================================================================== 名片
const STAY = 5000;
export default function register(ui, game) {
  css();
  const box = h('section', { class: 'tn-card tn-who', 'aria-label': '名片', hidden: true });
  uiRoot().appendChild(box);
  let who = null, editing = false, until = 0, raf = 0, head = null;      /* head：头顶在哪儿（戴帽子、骑车会高一点），world 画名字的时候顺手告诉这里 */
  const peer = () => { const w = game.world, p = who && w && w.peers && w.peers.get(who.uid); return p && p.actor ? p.actor : null; };

  function hide() {
    if (!who) return;
    who = head = null; editing = false; box.hidden = true; cancelAnimationFrame(raf);
    if (box.contains(document.activeElement)) document.activeElement.blur();
    box.textContent = '';
  }
  function draw() {
    const w = who; box.textContent = ''; box.classList.toggle('edit', editing);
    box.append(h('span', { class: 'tn-inset tn-b-avabox' }, avatar(w.look)));
    if (editing) {
      box.append(tagEditor({ uid: w.uid, name: w.name, done: () => { if (who !== w) return; editing = false; until = performance.now() + 2200; draw(); } }));
      focusTag(box);
    } else {
      const t = tagOf(w.uid);
      box.append(h('span', { class: 'tn-who-n' }, h('b', { class: 'tn-name' }, t || w.name), t ? h('small', null, w.name) : null),
        tagButton(w.uid, () => { editing = true; draw(); }));
    }
    seat();
  }
  /** 停在 TA 头顶上（就是名字那块牌子的地方），出了画面就往回收一点 */
  function seat() {
    const a = peer(), g = game.world && game.world.gfx; if (!a || !g) return;
    const top = head || { x: a.x, y: a.y - 31 }, p = g.toScreen(top.x, top.y), W = window.innerWidth, w = box.offsetWidth, hh = box.offsetHeight, m = 12;
    const x = Math.max(m, Math.min(W - w - m, p.x - w / 2)), up = p.y - hh - 14 > m, y = up ? p.y - hh - 14 : g.toScreen(a.x, a.y + 8).y + 10;
    box.classList.toggle('below', !up);
    box.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    box.style.setProperty('--tip', Math.round(Math.max(14, Math.min(w - 14, p.x - x))) + 'px');
  }
  function tick() {
    if (!who) return;
    if (!editing) {                              /* 正在写的时候不跟着跑，也不收 */
      if (!peer() || performance.now() > until && !box.matches(':hover') && !box.contains(document.activeElement)) { hide(); return; }
      seat();
    }
    raf = requestAnimationFrame(tick);
  }
  ui.who = {
    /** 弹出来了就回 true（world 那边就不用再出「打了招呼」的提示） */
    show(uid, m) {
      if (!R() || isOpen() || !uid || uid === (game.state || {}).uid) return false;
      cancelAnimationFrame(raf); head = null;
      who = { uid: String(uid), name: String(m.name || '邻居'), look: m.look }; editing = false; until = performance.now() + STAY;
      box.hidden = false; box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
      draw(); raf = requestAnimationFrame(tick); return true;
    },
    /** 名片正开在 uid 头上吗？开着就记下头顶的位置（世界坐标），名字那块牌子不用画了 */
    over(uid, x, y) { if (!who || who.uid !== String(uid)) return false; head = { x, y }; return true; },
    hide,
  };
  document.addEventListener('pointerdown', (e) => { if (who && !box.contains(e.target)) hide(); }, true);
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !editing) { e.stopPropagation(); hide(); } });
  onPanelChange(() => { if (isOpen()) hide(); });
}
