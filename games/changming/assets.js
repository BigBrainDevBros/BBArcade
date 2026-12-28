/* 《长明》的画：全部是一支水墨笔画出来的图，放在 img/ 里。这里只管「哪张图在哪儿」。
   小图标（icons.webp）和行头（relics.webp）各拼成一大张，用背景位置取。 */
(function (root) {
  'use strict';
  const CM = (root.CM = root.CM || {});
  const ICONS = /*ICONS*/'g_deck g_fire g_free g_guard g_line g_tempo i_atk i_atkdebuff i_atkdef i_buff i_charge i_debuff i_def i_stun i_summon i_unknown n_boss n_chest n_elite n_event n_fight n_rest n_shop n_you s_anchor s_ascend s_block s_burn s_cinder s_double s_drain s_everlamp s_expose s_fortress s_fright s_hold s_might s_muddle s_nextEnergy s_poise s_prompter s_rhythm s_snuff s_stun s_thorns s_thread s_weary s_weaver s_wildfire t_atk t_cur t_pow t_skl t_sta u_back u_boxdeck u_check u_close u_codex u_daily u_deck u_duel u_energy u_energy0 u_exile u_fast u_gold u_heal u_help u_home u_hp u_lock u_music u_mute u_rank u_relic u_settings u_sound u_swap u_trash u_upgrade u_user'.split(' ');
  const RELICS = /*RELICS*/'candied cape censer clapper coins crown drumstick fan flint gavel ginseng goldthread gong huqin knife lampstand ledger lots mask mirror needle oilpot papercut patched playbill redmask seal shade sleeve soul spool stilts tassel teapot thimble whistle whitemask wick'.split(' ');
  const sheet = (list, cols) => { const rows = Math.ceil(list.length / cols), at = {};
    list.forEach((id, i) => { at[id] = `${((i % cols) / (cols - 1) * 100).toFixed(3)}% ${(Math.floor(i / cols) / (rows - 1) * 100).toFixed(3)}%`; }); return at; };
  const IA = sheet(ICONS, 10), RA = sheet(RELICS, 8);
  const src = (dir, id) => `img/${dir}/${id}.webp`;
  const A = (CM.assets = {
    fig: id => src('fig', id), card: id => src('card', id), scene: id => src('scene', id), event: id => src('event', id), ui: id => src('ui', id),
    hasIcon: id => id in IA,
    /* 一枚小图标 */
    ic: (id, cls) => `<i class="ic${cls ? ' ' + cls : ''}" style="background-position:${IA[id] || IA.i_unknown}" aria-hidden="true"></i>`,
    relic: (id, cls) => `<i class="rl${cls ? ' ' + cls : ''}" style="background-position:${RA[id] || '0% 0%'}" aria-hidden="true"></i>`,
    /* 先把马上要用的图取来，换场时不闪白 */
    preload(urls) { if (typeof root.Image !== 'function') return Promise.resolve();
      return Promise.all(urls.filter(u => !got[u]).map(u => new Promise(res => { got[u] = true; const im = new root.Image(); im.onload = im.onerror = () => { im.onload = im.onerror = null; res(); }; im.src = u; }))); },
  });
  const got = {};
  A.frame = (type, rar) => A.ui(type === 'cur' || type === 'sta' ? 'cf_cur_s' : `cf_${type}_${rar === 'r' ? 'r' : rar === 'u' ? 'u' : 's'}`);
})(typeof window !== 'undefined' ? window : globalThis);
