/* BBArcade Ecosystem SDK (shared across hub, ChangMing, ZhapiVille, FaceOff, BladeShadow).
   Provides unified player profile, cross-game XP/levelling, cosmetic-only shared rewards,
   rotating weekly challenges, community goal, friends, activity feed, and leaderboards.
   Gracefully degrades to localStorage (bb.eco.v1) when offline or before SQL migration runs. */
(function (root) {
  'use strict';
  var BB = (root.BB = root.BB || {});
  var STORE_KEY = 'bb.eco.v1';

  var GAMES = [
    { id: 'changming', name: '长明', en: 'ChangMing', path: 'changming/', icon: 'lantern' },
    { id: 'zhapiville', name: '扎啤小镇', en: 'ZhapiVille', path: 'zhapiville/', icon: 'sprout' },
    { id: 'faceoff', name: '对枪', en: 'FaceOff', path: 'faceoff/', icon: 'crosshair' },
    { id: 'bladeshadow', name: '刃影', en: 'BladeShadow', path: 'bladeshadow/', icon: 'blade' },
  ];
  var GAME_MAP = Object.create(null);
  GAMES.forEach(function (g) { GAME_MAP[g.id] = g; });

  var ACHIEVEMENTS = [
    { id: 'arcade_explorer', game: 'arcade', name: '游戏厅探索者', desc: '体验全部 4 款游戏' },
    { id: 'all_rounder', game: 'arcade', name: '全能玩家', desc: '平台等级达到 Lv 5' },
    { id: 'weekly_champ', game: 'arcade', name: '周常达人', desc: '完成一次每周跨游戏挑战' },
    { id: 'community_builder', game: 'arcade', name: '社区共建者', desc: '为每周全站目标贡献进度' },
    { id: 'cm_first', game: 'changming', name: '初登戏台', desc: '游玩《长明》' },
    { id: 'cm_clear', game: 'changming', name: '长明不熄', desc: '通关《长明》一局' },
    { id: 'cm_daily', game: 'changming', name: '每日一折', desc: '参与《长明》每日挑战' },
    { id: 'cm_vet', game: 'changming', name: '老戏骨', desc: '《长明》累计 10 局' },
    { id: 'zv_first', game: 'zhapiville', name: '镇上新邻', desc: '入住《扎啤小镇》' },
    { id: 'zv_harvest', game: 'zhapiville', name: '丰收能手', desc: '在小镇完成收获' },
    { id: 'zv_social', game: 'zhapiville', name: '热心邻居', desc: '参与小镇邻里互助' },
    { id: 'zv_home', game: 'zhapiville', name: '温馨小屋', desc: '小镇等级达到 Lv 5' },
    { id: 'fo_first', game: 'faceoff', name: '初试锋芒', desc: '游玩《对枪 FaceOff》' },
    { id: 'fo_win', game: 'faceoff', name: '首胜达成', desc: '赢得一场 FaceOff 对局' },
    { id: 'fo_streak', game: 'faceoff', name: '神枪手', desc: 'FaceOff 累计 10 胜' },
    { id: 'bs_first', game: 'bladeshadow', name: '初入江湖', desc: '关联并游玩《刃影》' },
    { id: 'bs_win', game: 'bladeshadow', name: '锋芒初露', desc: '赢得一场《刃影》对战' },
    { id: 'bs_rank', game: 'bladeshadow', name: '凌云剑客', desc: '《刃影》达到 1300 ELO' },
  ];

  var REWARDS = {
    emblems: [
      { id: 'brain', label: '霓虹大脑', minLv: 1 },
      { id: 'lantern', label: '长明灯笼', minLv: 1, game: 'changming' },
      { id: 'sprout', label: '小镇嫩芽', minLv: 1, game: 'zhapiville' },
      { id: 'crosshair', label: '战术准星', minLv: 1, game: 'faceoff' },
      { id: 'blade', label: '青锋之刃', minLv: 1, game: 'bladeshadow' },
      { id: 'crown', label: '街机之冠', minLv: 10 },
    ],
    titles: [
      { id: 'arcade_guest', label: '游戏厅访客', minLv: 1 },
      { id: 'explorer', label: '四海玩家', minLv: 3 },
      { id: 'regular', label: '街机常客', minLv: 5 },
      { id: 'lantern_keeper', label: '掌灯人', minLv: 1, game: 'changming' },
      { id: 'neighbor', label: '镇上老邻居', minLv: 1, game: 'zhapiville' },
      { id: 'sharpshooter', label: '神枪手', minLv: 1, game: 'faceoff' },
      { id: 'blade_master', label: '青锋侠客', minLv: 1, game: 'bladeshadow' },
      { id: 'legend', label: '大满贯传奇', minLv: 15 },
    ],
    frames: [
      { id: 'default', label: '经典边框', minLv: 1 },
      { id: 'gold', label: '流光金框', minLv: 5 },
      { id: 'neon', label: '霓虹光环', minLv: 10 },
      { id: 'ink', label: '水墨印框', minLv: 15 },
    ],
    themes: [
      { id: 'arcade', label: '霓虹夜厅', minLv: 1 },
      { id: 'meadow', label: '小镇晴空', minLv: 3 },
      { id: 'tactical', label: '战术蓝灰', minLv: 5 },
      { id: 'ink', label: '水墨暗夜', minLv: 8 },
    ],
  };

  function xpForLevel(lv) { return Math.max(1, Math.floor(Number(lv) || 1)) * 100; }
  function levelFromXp(xp) {
    var rem = Math.max(0, Math.floor(Number(xp) || 0));
    var lv = 1;
    while (lv < 50 && rem >= xpForLevel(lv)) {
      rem -= xpForLevel(lv);
      lv++;
    }
    var needed = lv >= 50 ? 0 : xpForLevel(lv);
    var pct = needed > 0 ? Math.min(100, Math.round((rem / needed) * 100)) : 100;
    return { level: lv, current: rem, needed: needed, pct: pct, xp: Math.max(0, Math.floor(Number(xp) || 0)) };
  }

  function isoWeekKey(now) {
    var d = new Date(now || Date.now());
    var utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    var dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    var yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    var weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return utc.getUTCFullYear() + '-W' + String(weekNo).padStart(2, '0');
  }

  function weeklyChallenges(now) {
    var wk = isoWeekKey(now);
    var num = parseInt(wk.slice(-2), 10) || 1;
    var pairA = GAMES[num % 4];
    var pairB = GAMES[(num + 1) % 4];
    var solo = GAMES[(num + 2) % 4];
    return {
      weekKey: wk,
      items: [
        { id: 'cross_duo', kind: 'duo', title: '跨界双响', desc: '本周游玩 ' + pairA.name + ' 与 ' + pairB.name, games: [pairA.id, pairB.id], goal: 2, xp: 75 },
        { id: 'mastery_pick', kind: 'solo', title: '本周精选', desc: '在 ' + solo.name + ' 记录 2 次对局或活动', games: [solo.id], goal: 2, xp: 60 },
        { id: 'community_goal', kind: 'community', title: '全站共筑', desc: '全站玩家本周累计完成 500 次游玩/对局', games: GAMES.map(function (g) { return g.id; }), goal: 500, xp: 50 },
      ],
    };
  }

  function ls() {
    try { var s = root.localStorage; s.getItem(STORE_KEY); return s; } catch (e) { return null; }
  }
  function loadLocal() {
    var s = ls();
    if (!s) return null;
    try { return JSON.parse(s.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  }
  function saveLocal(data) {
    var s = ls();
    if (!s) return;
    try { s.setItem(STORE_KEY, JSON.stringify(data)); } catch (e) {}
  }

  var listeners = [];
  var reportedKeys = Object.create(null);
  var state = {
    loaded: false,
    profile: { emblem: 'brain', title: 'arcade_guest', frame: 'default', theme: 'arcade', bio: '', xp: 0, level: 1, last_game: '', last_played_at: '' },
    badges: [],
    games: {},
    playedGames: {},
    weekly: { weekKey: isoWeekKey(), progress: {}, claimed: {}, community: 0 },
    friends: [],
    activity: [],
  };

  function emit() {
    var snap = getState();
    listeners.slice().forEach(function (fn) { try { fn(snap); } catch (e) {} });
  }
  function getState() {
    return JSON.parse(JSON.stringify(state));
  }
  function isUnlocked(kind, id) {
    var list = REWARDS[kind];
    if (!list) return false;
    var item = list.find(function (x) { return x.id === id; });
    if (!item) return false;
    if (state.profile.level >= item.minLv && !item.game) return true;
    if (item.game && (state.playedGames[item.game] || state.games[item.game])) return true;
    return state.profile.level >= item.minLv && !item.game;
  }

  function hydrateLocal() {
    var cached = loadLocal();
    if (!cached || typeof cached !== 'object') return;
    if (cached.profile) Object.assign(state.profile, cached.profile);
    if (Array.isArray(cached.badges)) state.badges = cached.badges;
    if (cached.games && typeof cached.games === 'object') state.games = cached.games;
    if (cached.playedGames && typeof cached.playedGames === 'object') state.playedGames = cached.playedGames;
    if (cached.weekly && cached.weekly.weekKey === isoWeekKey()) state.weekly = cached.weekly;
    if (Array.isArray(cached.friends)) state.friends = cached.friends;
    if (Array.isArray(cached.activity)) state.activity = cached.activity;
  }
  function persist() { saveLocal(state); }

  function awardLocalBadge(id) {
    if (state.badges.indexOf(id) < 0) state.badges.push(id);
  }

  async function load() {
    hydrateLocal();
    var auth = BB.auth;
    if (!auth || auth.status !== 'in' || !auth.client || !auth.user || !auth.user.id) {
      state.loaded = true;
      emit();
      return getState();
    }
    try {
      var res = await auth.client.rpc('bb_profile_card', { p_uid: auth.user.id });
      if (res && !res.error && res.data && res.data.profile) {
        Object.assign(state.profile, res.data.profile);
        if (Array.isArray(res.data.badges)) state.badges = res.data.badges;
        if (res.data.games) state.games = res.data.games;
      }
    } catch (e) {}
    try {
      var wk = isoWeekKey();
      var cw = await auth.client.from('bb_community_weekly').select('total_count').eq('week_key', wk).maybeSingle();
      if (cw && cw.data && typeof cw.data.total_count === 'number') {
        state.weekly.weekKey = wk;
        state.weekly.community = cw.data.total_count;
      }
    } catch (e) {}
    try {
      var fr = await auth.client.from('bb_friends').select('id,requester_id,addressee_id,status,updated_at').limit(50);
      if (fr && Array.isArray(fr.data)) state.friends = fr.data;
    } catch (e) {}
    try {
      var ac = await auth.client.from('bb_activity').select('id,user_id,game,kind,label,created_at').order('created_at', { ascending: false }).limit(20);
      if (ac && Array.isArray(ac.data)) state.activity = ac.data;
    } catch (e) {}
    state.loaded = true;
    persist();
    emit();
    return getState();
  }

  /* 测试模式里什么都不记：经验、徽章、每周挑战、名片都不动 */
  function testing() { return !!(BB.dev && typeof BB.dev.isSandbox === 'function' && BB.dev.isSandbox()); }

  async function report(game, kind, amount) {
    if (!GAME_MAP[game]) return { ok: false, reason: 'bad_game' };
    if (testing()) return { ok: true, sandbox: true };
    kind = String(kind || 'play').slice(0, 24);
    var amt = Math.max(1, Math.min(10, Math.floor(Number(amount) || 1)));
    var wk = isoWeekKey();
    var day = new Date().toISOString().slice(0, 10);
    var dedupKey = day + '|' + game + '|' + kind;
    if (kind === 'play' && reportedKeys[dedupKey]) return { ok: true, skipped: true };
    reportedKeys[dedupKey] = 1;

    state.playedGames[game] = true;
    state.profile.last_game = game;
    state.profile.last_played_at = new Date().toISOString();
    if (state.weekly.weekKey !== wk) state.weekly = { weekKey: wk, progress: {}, claimed: {}, community: 0 };
    var ch = weeklyChallenges();
    ch.items.forEach(function (it) {
      if (it.kind === 'community') {
        state.weekly.community = (state.weekly.community || 0) + amt;
      } else if (it.games.indexOf(game) >= 0) {
        var k = it.kind === 'duo' ? it.id + ':' + game : it.id;
        state.weekly.progress[k] = (state.weekly.progress[k] || 0) + amt;
      }
    });
    if (Object.keys(state.playedGames).length >= 4) awardLocalBadge('arcade_explorer');
    if (game === 'changming') awardLocalBadge('cm_first');
    if (game === 'zhapiville') awardLocalBadge('zv_first');
    if (game === 'faceoff') awardLocalBadge('fo_first');
    if (game === 'bladeshadow') awardLocalBadge('bs_first');

    var auth = BB.auth;
    if (auth && auth.status === 'in' && auth.client) {
      try {
        var res = await auth.client.rpc('bb_record_activity', { p_game: game, p_kind: kind, p_amount: amt });
        if (res && !res.error && res.data) {
          state.profile.xp = res.data.xp;
          state.profile.level = res.data.level;
          if (typeof res.data.community === 'number') state.weekly.community = res.data.community;
          if (state.profile.level >= 5) awardLocalBadge('all_rounder');
          persist();
          emit();
          return { ok: true, data: res.data };
        }
      } catch (e) {}
    }
    var add = kind === 'play' ? 25 : 15 * amt;
    state.profile.xp = (state.profile.xp || 0) + add;
    state.profile.level = levelFromXp(state.profile.xp).level;
    if (state.profile.level >= 5) awardLocalBadge('all_rounder');
    state.activity.unshift({ game: game, kind: kind, label: GAME_MAP[game].name + ' · ' + kind, created_at: new Date().toISOString() });
    state.activity = state.activity.slice(0, 20);
    persist();
    emit();
    return { ok: true, local: true, awarded: add };
  }

  async function updateProfile(patch) {
    if (!patch || typeof patch !== 'object') return { ok: false, error: 'bad_patch' };
    if (testing()) return { ok: false, error: 'sandbox' };
    var next = Object.assign({}, state.profile);
    if (patch.emblem && isUnlocked('emblems', patch.emblem)) next.emblem = patch.emblem;
    if (patch.title && isUnlocked('titles', patch.title)) next.title = patch.title;
    if (patch.frame && isUnlocked('frames', patch.frame)) next.frame = patch.frame;
    if (patch.theme && isUnlocked('themes', patch.theme)) next.theme = patch.theme;
    if (typeof patch.bio === 'string') next.bio = patch.bio.trim().slice(0, 60);
    state.profile = next;
    persist();
    emit();
    var auth = BB.auth;
    if (auth && auth.status === 'in' && auth.client && auth.user && auth.user.id) {
      try {
        await auth.client.from('bb_profiles').upsert({
          user_id: auth.user.id,
          emblem: next.emblem,
          title: next.title,
          frame: next.frame,
          theme: next.theme,
          bio: next.bio,
        }, { onConflict: 'user_id' });
      } catch (e) {}
    }
    return { ok: true, profile: next };
  }

  function challengeProgress(item) {
    if (item.kind === 'community') return Math.min(item.goal, state.weekly.community || 0);
    if (item.kind === 'duo') {
      var hits = 0;
      item.games.forEach(function (g) { if (state.weekly.progress[item.id + ':' + g]) hits++; });
      return hits;
    }
    return Math.min(item.goal, state.weekly.progress[item.id] || 0);
  }

  async function claimChallenge(id) {
    var ch = weeklyChallenges();
    var item = ch.items.find(function (x) { return x.id === id; });
    if (!item) return { ok: false, error: 'not_found' };
    if (testing()) return { ok: false, error: 'sandbox' };
    if (state.weekly.claimed[id]) return { ok: false, error: 'already_claimed' };
    if (challengeProgress(item) < item.goal) return { ok: false, error: 'not_complete' };
    state.weekly.claimed[id] = true;
    state.profile.xp = (state.profile.xp || 0) + item.xp;
    state.profile.level = levelFromXp(state.profile.xp).level;
    awardLocalBadge('weekly_champ');
    if (item.kind === 'community') awardLocalBadge('community_builder');
    persist();
    emit();
    return { ok: true, xp: item.xp, level: state.profile.level };
  }

  async function addFriend(targetId) {
    targetId = String(targetId || '').trim();
    if (!targetId) return { ok: false, error: 'empty' };
    var auth = BB.auth;
    if (auth && auth.status === 'in' && auth.client && auth.user && auth.user.id) {
      if (targetId === auth.user.id) return { ok: false, error: 'self' };
      try {
        var r = await auth.client.from('bb_friends').insert({ requester_id: auth.user.id, addressee_id: targetId, status: 'pending' });
        if (r && r.error) return { ok: false, error: r.error.message || 'failed' };
        await load();
        return { ok: true };
      } catch (e) { return { ok: false, error: String(e.message || e) }; }
    }
    state.friends.push({ id: Date.now(), requester_id: 'me', addressee_id: targetId, status: 'pending' });
    persist();
    emit();
    return { ok: true, local: true };
  }

  async function respondFriend(id, accept) {
    var auth = BB.auth;
    if (auth && auth.status === 'in' && auth.client) {
      try {
        if (accept) await auth.client.from('bb_friends').update({ status: 'accepted' }).eq('id', id);
        else await auth.client.from('bb_friends').delete().eq('id', id);
        await load();
        return { ok: true };
      } catch (e) { return { ok: false, error: String(e.message || e) }; }
    }
    state.friends = accept
      ? state.friends.map(function (f) { return f.id === id ? Object.assign({}, f, { status: 'accepted' }) : f; })
      : state.friends.filter(function (f) { return f.id !== id; });
    persist();
    emit();
    return { ok: true, local: true };
  }

  async function leaderboard(scope, friendsOnly) {
    scope = scope || 'arcade';
    var auth = BB.auth;
    if (auth && auth.client) {
      try {
        var r = await auth.client.rpc('bb_leaderboard', { p_scope: scope, p_friends_only: !!friendsOnly, p_limit: 25 });
        if (r && !r.error && Array.isArray(r.data)) return r.data;
      } catch (e) {}
    }
    return [{ name: (auth && auth.name) || 'Me', score: state.profile.xp || 0, wins: state.profile.level || 1 }];
  }

  function showToast(title, sub) {
    if (typeof document === 'undefined' || !document.body) return;
    var el = document.getElementById('bb-eco-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bb-eco-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.style.cssText = 'position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top, 0px));transform:translateX(-50%);z-index:2147483000;padding:8px 16px;border-radius:999px;background:rgba(15,18,32,.92);border:1px solid rgba(255,192,74,.65);color:#efeefb;font:600 13px/1.3 system-ui,-apple-system,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.4);pointer-events:none;transition:opacity .25s ease;opacity:0';
      document.body.appendChild(el);
    }
    el.textContent = sub ? title + ' · ' + sub : title;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.style.opacity = '0'; }, 3200);
  }

  function getTitleLabel() {
    var id = state.profile.title || 'arcade_guest';
    var found = REWARDS.titles.find(function (t) { return t.id === id; });
    return found ? found.label : '';
  }

  function getFrame() {
    return state.profile.frame || 'default';
  }

  BB.eco = {
    GAMES: GAMES,
    ACHIEVEMENTS: ACHIEVEMENTS,
    REWARDS: REWARDS,
    xpForLevel: xpForLevel,
    levelFromXp: levelFromXp,
    isoWeekKey: isoWeekKey,
    weeklyChallenges: weeklyChallenges,
    challengeProgress: challengeProgress,
    isUnlocked: isUnlocked,
    showToast: showToast,
    getTitleLabel: getTitleLabel,
    getFrame: getFrame,
    state: getState,
    on: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    load: load,
    report: report,
    updateProfile: updateProfile,
    claimChallenge: claimChallenge,
    addFriend: addFriend,
    respondFriend: respondFriend,
    leaderboard: leaderboard,
  };

  if (BB.auth && typeof BB.auth.on === 'function') {
    BB.auth.on(function () { load(); });
  }
  hydrateLocal();
})(typeof window !== 'undefined' ? window : globalThis);
