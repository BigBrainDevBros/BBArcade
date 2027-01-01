/* BBArcade Ecosystem SDK (shared across hub, ChangMing, ZhapiVille, FaceOff, BladeShadow).
   Provides unified player profile, cross-game stats tracking, achievements, milestones,
   personal records, XP/levelling, cosmetic-only shared rewards, weekly challenges,
   community goal, friends, activity feed, and leaderboards.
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
    { id: 'arcade_explorer', game: 'arcade', name: '游戏厅探索者', enName: 'Arcade Explorer', desc: '体验全部 4 款游戏', enDesc: 'Play all 4 BBArcade games' },
    { id: 'all_rounder', game: 'arcade', name: '全能玩家', enName: 'All-Rounder', desc: '平台等级达到 Lv 5', enDesc: 'Reach platform level 5' },
    { id: 'weekly_champ', game: 'arcade', name: '周常达人', enName: 'Weekly Champion', desc: '完成一次每周跨游戏挑战', enDesc: 'Claim a weekly cross-game challenge' },
    { id: 'community_builder', game: 'arcade', name: '社区共建者', enName: 'Community Builder', desc: '为每周全站目标贡献进度', enDesc: 'Contribute to the weekly community goal' },
    { id: 'cm_first', game: 'changming', name: '初登戏台', enName: 'First Curtain', desc: '游玩《长明》', enDesc: 'Play ChangMing' },
    { id: 'cm_clear', game: 'changming', name: '长明不熄', enName: 'Eternal Flame', desc: '通关《长明》一局', enDesc: 'Clear a full run in ChangMing' },
    { id: 'cm_daily', game: 'changming', name: '每日一折', enName: 'Daily Encore', desc: '参与《长明》每日挑战', enDesc: 'Complete a ChangMing daily challenge' },
    { id: 'cm_vet', game: 'changming', name: '老戏骨', enName: 'Stage Veteran', desc: '《长明》累计 10 局', enDesc: 'Complete 10 runs in ChangMing' },
    { id: 'cm_asc', game: 'changming', name: '登峰造极', enName: 'Ascension Master', desc: '《长明》进阶通关', enDesc: 'Clear an Ascension run in ChangMing' },
    { id: 'zv_first', game: 'zhapiville', name: '镇上新邻', enName: 'New Neighbor', desc: '入住《扎啤小镇》', enDesc: 'Move into ZhapiVille' },
    { id: 'zv_harvest', game: 'zhapiville', name: '丰收能手', enName: 'Bountiful Harvest', desc: '在小镇收获 20 次作物', enDesc: 'Harvest 20 crops in ZhapiVille' },
    { id: 'zv_angler', game: 'zhapiville', name: '垂钓达人', enName: 'Master Angler', desc: '在小镇钓起 15 条鱼', enDesc: 'Catch 15 fish in ZhapiVille' },
    { id: 'zv_social', game: 'zhapiville', name: '热心邻居', enName: 'Helpful Neighbor', desc: '参与小镇邻里互助', enDesc: 'Help neighbors in ZhapiVille' },
    { id: 'zv_home', game: 'zhapiville', name: '温馨小屋', enName: 'Cozy Home', desc: '小镇等级达到 Lv 5', enDesc: 'Reach level 5 in ZhapiVille' },
    { id: 'fo_first', game: 'faceoff', name: '初试锋芒', enName: 'First Contact', desc: '游玩《对枪 FaceOff》', enDesc: 'Play FaceOff' },
    { id: 'fo_win', game: 'faceoff', name: '首胜达成', enName: 'First Victory', desc: '赢得一场 FaceOff 对局', enDesc: 'Win a PvP match in FaceOff' },
    { id: 'fo_streak', game: 'faceoff', name: '神枪手', enName: 'Sharpshooter', desc: 'FaceOff 累计 10 胜', enDesc: 'Win 10 PvP matches in FaceOff' },
    { id: 'fo_zombie', game: 'faceoff', name: '尸潮生还者', enName: 'Zombie Survivor', desc: 'FaceOff 僵尸模式突破第 5 波', enDesc: 'Reach Wave 5 in FaceOff Zombies' },
    { id: 'bs_first', game: 'bladeshadow', name: '初入江湖', enName: 'Into the Jianghu', desc: '关联并游玩《刃影》', enDesc: 'Link and play BladeShadow' },
    { id: 'bs_win', game: 'bladeshadow', name: '锋芒初露', enName: 'First Blood', desc: '赢得一场《刃影》对战', enDesc: 'Win a match in BladeShadow' },
    { id: 'bs_rank', game: 'bladeshadow', name: '凌云剑客', enName: 'Cloudwalker', desc: '《刃影》达到 1300 ELO', enDesc: 'Reach 1300 ELO in BladeShadow' },
    { id: 'bs_collector', game: 'bladeshadow', name: '名剑藏锋', enName: 'Armory Collector', desc: '《刃影》收集 5 件装束或 15 颗关卡星', enDesc: 'Collect 5 skins or 15 stage stars in BladeShadow' },
  ];

  var REWARDS = {
    emblems: [
      { id: 'brain', label: '霓虹大脑', en: 'Neon Brain', minLv: 1 },
      { id: 'lantern', label: '长明灯笼', en: 'ChangMing Lantern', minLv: 1, game: 'changming' },
      { id: 'sprout', label: '小镇嫩芽', en: 'Town Sprout', minLv: 1, game: 'zhapiville' },
      { id: 'crosshair', label: '战术准星', en: 'Tactical Crosshair', minLv: 1, game: 'faceoff' },
      { id: 'blade', label: '青锋之刃', en: 'Azure Blade', minLv: 1, game: 'bladeshadow' },
      { id: 'crown', label: '街机之冠', en: 'Arcade Crown', minLv: 10 },
    ],
    titles: [
      { id: 'arcade_guest', label: '游戏厅访客', en: 'Arcade Guest', minLv: 1 },
      { id: 'explorer', label: '四海玩家', en: 'Four-Game Explorer', minLv: 3 },
      { id: 'regular', label: '街机常客', en: 'Arcade Regular', minLv: 5 },
      { id: 'lantern_keeper', label: '掌灯人', en: 'Lantern Keeper', minLv: 1, game: 'changming' },
      { id: 'neighbor', label: '镇上老邻居', en: 'Town Neighbor', minLv: 1, game: 'zhapiville' },
      { id: 'sharpshooter', label: '神枪手', en: 'Sharpshooter', minLv: 1, game: 'faceoff' },
      { id: 'blade_master', label: '青锋侠客', en: 'Blade Master', minLv: 1, game: 'bladeshadow' },
      { id: 'legend', label: '大满贯传奇', en: 'Grand Slam Legend', minLv: 15 },
    ],
    frames: [
      { id: 'default', label: '经典边框', en: 'Classic', minLv: 1 },
      { id: 'gold', label: '流光金框', en: 'Gilded Gold', minLv: 5 },
      { id: 'neon', label: '霓虹光环', en: 'Neon Halo', minLv: 10 },
      { id: 'ink', label: '水墨印框', en: 'Ink Seal', minLv: 15 },
    ],
    themes: [
      { id: 'arcade', label: '霓虹夜厅', en: 'Neon Arcade', minLv: 1 },
      { id: 'meadow', label: '小镇晴空', en: 'Meadow Sky', minLv: 3 },
      { id: 'tactical', label: '战术蓝灰', en: 'Tactical Slate', minLv: 5 },
      { id: 'ink', label: '水墨暗夜', en: 'Ink Night', minLv: 8 },
    ],
  };

  function num(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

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

  function zvLevelFromXp(xp) {
    var n = num(xp);
    return Math.max(1, Math.floor(Math.sqrt(n / 60)) + 1);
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

  function dayKey(now) {
    return new Date(now || Date.now()).toISOString().slice(0, 10);
  }

  function weeklyChallenges(now) {
    var wk = isoWeekKey(now);
    var n = parseInt(wk.slice(-2), 10) || 1;
    var pairA = GAMES[n % 4];
    var pairB = GAMES[(n + 1) % 4];
    var solo = GAMES[(n + 2) % 4];
    return {
      weekKey: wk,
      items: [
        {
          id: 'cross_duo', kind: 'duo',
          title: '跨界双响', enTitle: 'Cross-Game Duo',
          desc: '本周游玩 ' + pairA.name + ' 与 ' + pairB.name,
          enDesc: 'Play both ' + pairA.en + ' and ' + pairB.en + ' this week',
          games: [pairA.id, pairB.id], goal: 2, xp: 75,
        },
        {
          id: 'mastery_pick', kind: 'solo',
          title: '本周精选', enTitle: 'Weekly Spotlight',
          desc: '在 ' + solo.name + ' 记录 2 次对局或活动',
          enDesc: 'Record 2 sessions or matches in ' + solo.en,
          games: [solo.id], goal: 2, xp: 60,
        },
        {
          id: 'community_goal', kind: 'community',
          title: '全站共筑', enTitle: 'Community Goal',
          desc: '全站玩家本周累计完成 500 次游玩/对局',
          enDesc: 'Reach 500 combined sessions across all players this week',
          games: GAMES.map(function (g) { return g.id; }), goal: 500, xp: 50,
        },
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
    stats: {},
    playedGames: {},
    activeDays: [],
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
    if (item.game && (state.playedGames[item.game] || state.games[item.game] || state.stats[item.game])) return true;
    return false;
  }

  function hydrateLocal() {
    var cached = loadLocal();
    if (!cached || typeof cached !== 'object') return;
    if (cached.profile) Object.assign(state.profile, cached.profile);
    if (Array.isArray(cached.badges)) state.badges = cached.badges;
    if (cached.games && typeof cached.games === 'object') state.games = cached.games;
    if (cached.stats && typeof cached.stats === 'object') state.stats = cached.stats;
    if (cached.playedGames && typeof cached.playedGames === 'object') state.playedGames = cached.playedGames;
    if (Array.isArray(cached.activeDays)) state.activeDays = cached.activeDays.slice(-365);
    if (cached.weekly && cached.weekly.weekKey === isoWeekKey()) state.weekly = cached.weekly;
    if (Array.isArray(cached.friends)) state.friends = cached.friends;
    if (Array.isArray(cached.activity)) state.activity = cached.activity;
  }
  function persist() { saveLocal(state); }

  function recordActiveDay(now) {
    var d = dayKey(now);
    if (state.activeDays.indexOf(d) < 0) {
      state.activeDays.push(d);
      state.activeDays.sort();
      if (state.activeDays.length > 365) state.activeDays = state.activeDays.slice(-365);
    }
  }

  function computeStreaks(days) {
    var list = Array.isArray(days) ? days.slice().sort() : [];
    if (!list.length) return { current: 0, best: 0, total: 0 };
    var best = 1, run = 1;
    var toDayNum = function (s) { return Math.floor(Date.parse(s + 'T00:00:00Z') / 86400000); };
    for (var i = 1; i < list.length; i++) {
      var diff = toDayNum(list[i]) - toDayNum(list[i - 1]);
      if (diff === 1) { run++; if (run > best) best = run; }
      else if (diff > 1) { run = 1; }
    }
    var todayN = toDayNum(dayKey());
    var lastN = toDayNum(list[list.length - 1]);
    var current = (todayN - lastN <= 1) ? run : 0;
    return { current: current, best: best, total: list.length };
  }

  function awardLocalBadge(id, notify) {
    if (state.badges.indexOf(id) >= 0) return false;
    state.badges.push(id);
    if (notify) {
      var b = ACHIEVEMENTS.find(function (x) { return x.id === id; });
      if (b) {
        var en = BB.prefs && BB.prefs.get('lang') === 'en';
        showToast(en ? 'Achievement Unlocked' : '解锁成就', en ? b.enName : b.name);
      }
    }
    return true;
  }

  function normalizeStats(game, raw, prev) {
    raw = raw && typeof raw === 'object' ? raw : {};
    prev = prev && typeof prev === 'object' ? prev : {};
    var out = Object.assign({}, prev);
    var mx = function (k, v) { out[k] = Math.max(num(prev[k]), num(v)); };
    var cur = function (k, v) { if (v !== undefined && v !== null) out[k] = num(v); else if (out[k] === undefined) out[k] = 0; };

    if (game === 'changming') {
      mx('runs', raw.runs);
      mx('wins', raw.wins);
      mx('best', raw.best);
      mx('bestFloor', raw.bestFloor);
      if (raw.bestWon) out.bestWon = 1;
      mx('asc', raw.asc);
      var ba = raw.bestAsc != null ? Number(raw.bestAsc) : (prev.bestAsc != null ? Number(prev.bestAsc) : -1);
      out.bestAsc = isFinite(ba) ? Math.max(prev.bestAsc != null ? Number(prev.bestAsc) : -1, Math.floor(ba)) : -1;
      mx('dailyScore', raw.dailyScore || (raw.daily && raw.daily.score));
      if (raw.dailyDay || (raw.daily && raw.daily.day)) out.dailyDay = String(raw.dailyDay || raw.daily.day).slice(0, 16);
      mx('tactics', raw.tactics);
    } else if (game === 'zhapiville') {
      mx('xp', raw.xp);
      out.level = Math.max(num(prev.level), num(raw.level), out.xp > 0 ? zvLevelFromXp(out.xp) : 0);
      cur('coins', raw.coins);
      mx('peakCoins', Math.max(num(raw.coins), num(raw.peakCoins)));
      mx('harvested', raw.harvested);
      mx('fished', raw.fished);
      mx('cooked', raw.cooked);
      mx('sold', raw.sold);
      mx('gathered', raw.gathered);
      mx('helps', raw.helps);
      mx('homeItems', raw.homeItems);
      mx('crafts', raw.crafts);
      if (raw.hasPet) out.hasPet = 1;
    } else if (game === 'faceoff') {
      mx('matches', raw.matches);
      mx('wins', raw.wins);
      mx('losses', raw.losses);
      mx('draws', raw.draws);
      mx('kills', raw.kills);
      mx('deaths', raw.deaths);
      mx('headshots', raw.headshots);
      mx('damage', raw.damage);
      cur('rp', raw.rp);
      mx('peakRp', Math.max(num(raw.rp), num(raw.peakRp)));
      mx('rankGames', raw.rankGames);
      cur('shells', raw.shells);
      mx('paints', raw.paints);
      mx('knives', raw.knives);
      mx('zombieBestWave', raw.zombieBestWave);
      mx('zombieRuns', raw.zombieRuns);
      mx('zombieKills', raw.zombieKills);
      mx('mapsPlayed', raw.mapsPlayed);
    } else if (game === 'bladeshadow') {
      if (raw.rank) out.rank = String(raw.rank).slice(0, 32);
      cur('elo', raw.elo);
      mx('peakElo', Math.max(num(raw.elo), num(raw.peakElo)));
      mx('wins', raw.wins);
      mx('losses', raw.losses);
      mx('matches', Math.max(num(raw.matches), num(out.wins) + num(out.losses)));
      cur('ink', raw.ink);
      mx('heroes', raw.heroes);
      mx('skins', raw.skins);
      mx('stageStars', raw.stageStars);
      mx('qfxBest', raw.qfxBest);
    }
    out.updatedAt = Date.now();
    return out;
  }

  function hasActivity(game, s) {
    if (!s || typeof s !== 'object') return false;
    if (game === 'changming') return !!(s.runs || s.best || s.wins || s.dailyScore);
    if (game === 'zhapiville') return !!(s.xp || s.harvested || s.fished || s.gathered || s.cooked || s.coins);
    if (game === 'faceoff') return !!(s.matches || s.kills || s.rankGames || s.zombieRuns || s.zombieBestWave);
    if (game === 'bladeshadow') return !!(s.matches || s.wins || s.elo || s.stageStars || s.qfxBest);
    return false;
  }

  function evaluateAchievements(notify) {
    var unlockedNow = [];
    var check = function (id, cond) {
      if (cond && awardLocalBadge(id, notify)) unlockedNow.push(id);
    };

    var playedCount = GAMES.filter(function (g) { return !!(state.playedGames[g.id] || hasActivity(g.id, state.stats[g.id])); }).length;
    check('arcade_explorer', playedCount >= 4);
    check('all_rounder', (state.profile.level || 1) >= 5);

    var cm = state.stats.changming || {};
    check('cm_first', !!(state.playedGames.changming || hasActivity('changming', cm)));
    check('cm_clear', num(cm.wins) >= 1 || !!cm.bestWon);
    check('cm_daily', num(cm.dailyScore) > 0 || !!cm.dailyDay);
    check('cm_vet', num(cm.runs) >= 10);
    check('cm_asc', Number(cm.bestAsc) >= 1);

    var zv = state.stats.zhapiville || {};
    check('zv_first', !!(state.playedGames.zhapiville || hasActivity('zhapiville', zv)));
    check('zv_harvest', num(zv.harvested) >= 20);
    check('zv_angler', num(zv.fished) >= 15);
    check('zv_social', num(zv.helps) >= 1);
    check('zv_home', num(zv.level) >= 5);

    var fo = state.stats.faceoff || {};
    check('fo_first', !!(state.playedGames.faceoff || hasActivity('faceoff', fo)));
    check('fo_win', num(fo.wins) >= 1);
    check('fo_streak', num(fo.wins) >= 10);
    check('fo_zombie', num(fo.zombieBestWave) >= 5);

    var bs = state.stats.bladeshadow || {};
    check('bs_first', !!(state.playedGames.bladeshadow || hasActivity('bladeshadow', bs)));
    check('bs_win', num(bs.wins) >= 1);
    check('bs_rank', Math.max(num(bs.elo), num(bs.peakElo)) >= 1300);
    check('bs_collector', num(bs.skins) >= 5 || num(bs.stageStars) >= 15);

    if (unlockedNow.length) {
      state.profile.xp = (state.profile.xp || 0) + unlockedNow.length * 20;
      state.profile.level = levelFromXp(state.profile.xp).level;
      if (state.profile.level >= 5) awardLocalBadge('all_rounder', notify);
    }
    return unlockedNow;
  }

  /* 测试模式里什么都不记：经验、徽章、每周挑战、名片与统计都不动 */
  function testing() { return !!(BB.dev && typeof BB.dev.isSandbox === 'function' && BB.dev.isSandbox()); }

  function statsFingerprint(obj) {
    if (!obj || typeof obj !== 'object') return '';
    var copy = Object.assign({}, obj);
    delete copy.updatedAt;
    return JSON.stringify(copy);
  }

  function syncGameStats(game, rawStats, opts) {
    if (!GAME_MAP[game]) return { ok: false, reason: 'bad_game' };
    if (testing()) return { ok: true, sandbox: true, changed: false };
    var prev = state.stats[game];
    var prevJson = statsFingerprint(prev);
    var prevPlayed = !!state.playedGames[game];
    var next = normalizeStats(game, rawStats, prev);
    var nextJson = statsFingerprint(next);
    if (nextJson === prevJson && prev && prev.updatedAt) {
      next.updatedAt = prev.updatedAt;
    }
    state.stats[game] = next;
    if (hasActivity(game, next)) {
      state.playedGames[game] = true;
      if (!(opts && opts.passive)) recordActiveDay();
    }
    // Keep state.games mirror in sync for legacy consumers
    if (game === 'changming') {
      state.games.changming = Object.assign({}, state.games.changming || {}, { best: next.best, wins: next.wins, runs: next.runs, bestFloor: next.bestFloor });
    } else if (game === 'bladeshadow') {
      state.games.bladeshadow = Object.assign({}, state.games.bladeshadow || {}, { summary: Object.assign({}, (state.games.bladeshadow && state.games.bladeshadow.summary) || {}, { rank: next.rank, elo: next.elo, wins: next.wins, matches: next.matches, ink: next.ink }) });
    } else if (game === 'zhapiville') {
      state.games.zhapiville = Object.assign({}, state.games.zhapiville || {}, { level: next.level, xp: next.xp, coins: next.coins, harvested: next.harvested });
    } else if (game === 'faceoff') {
      state.games.faceoff = Object.assign({}, state.games.faceoff || {}, { matches: next.matches, wins: next.wins, kills: next.kills, rp: next.rp, zombieBestWave: next.zombieBestWave });
    }
    var unlocked = evaluateAchievements(!(opts && opts.silent));
    var changed = nextJson !== prevJson || !!state.playedGames[game] !== prevPlayed || unlocked.length > 0;
    var passive = !!(opts && opts.passive);
    if (changed || !passive) persist();
    if (!(opts && opts.noEmit) && (changed || !passive)) emit();
    return { ok: true, stats: next, unlocked: unlocked, changed: changed };
  }

  var harvesting = false;
  /* Passively harvest same-origin localStorage snapshots from all 4 games without mutating them. */
  function harvestLocalStats() {
    if (harvesting || testing()) return false;
    var s = ls();
    if (!s) return false;
    harvesting = true;
    var anyChanged = false;
    try {
    var readJson = function (k) {
      try { var v = JSON.parse(s.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; }
    };

    // 1. ChangMing (cm.profile)
    var cmProf = readJson('cm.profile');
    if (cmProf) {
      var rCm = syncGameStats('changming', {
        runs: cmProf.runs, wins: cmProf.wins, best: cmProf.best, bestFloor: cmProf.bestFloor,
        bestWon: cmProf.bestWon, asc: cmProf.asc, bestAsc: cmProf.bestAsc,
        dailyScore: cmProf.daily && cmProf.daily.score, dailyDay: cmProf.daily && cmProf.daily.day,
        tactics: Array.isArray(cmProf.tactics) ? cmProf.tactics.length : 0,
      }, { silent: true, passive: true, noEmit: true });
      if (rCm && rCm.changed) anyChanged = true;
    }

    // 2. ZhapiVille (cz.cache.<uid> or town.save.v1)
    var zvSave = null;
    var uid = BB.auth && BB.auth.user && BB.auth.user.id;
    if (uid) {
      var cache = readJson('cz.cache.' + uid);
      if (cache && cache.save && cache.save['town.save.v1']) {
        try { zvSave = JSON.parse(cache.save['town.save.v1']); } catch (e) {}
      }
    }
    if (!zvSave) zvSave = readJson('town.save.v1');
    if (zvSave) {
      var zs = zvSave.stats || {};
      var rZv = syncGameStats('zhapiville', {
        xp: zvSave.xp, coins: zvSave.coins,
        harvested: zs.harvested, fished: zs.fished, cooked: zs.cooked, sold: zs.sold, gathered: zs.gathered,
        helps: zvSave.helps && zvSave.helps.n,
        homeItems: zvSave.home && Array.isArray(zvSave.home.items) ? zvSave.home.items.length : 0,
        crafts: (Array.isArray(zvSave.crafts) ? zvSave.crafts.length : 0) + (Array.isArray(zvSave.learned) ? zvSave.learned.length : 0),
        hasPet: !!(zvSave.pet && zvSave.pet.kind),
      }, { silent: true, passive: true, noEmit: true });
      if (rZv && rZv.changed) anyChanged = true;
    }

    // 3. FaceOff (faceoff.meta.v1, faceoff.acct.v1.*, fo.zombie.records.v1)
    var foMeta = readJson('faceoff.meta.v1');
    var foAcctIdx = readJson('faceoff.acct.v1');
    var foAcct = foAcctIdx && foAcctIdx.current ? readJson('faceoff.acct.v1.' + foAcctIdx.current) : null;
    var foZ = readJson('fo.zombie.records.v1');
    if (foMeta || foAcct || foZ) {
      var fc = (foMeta && foMeta.career) || {};
      var zRuns = foZ && Array.isArray(foZ.runs) ? foZ.runs : [];
      var zKills = zRuns.reduce(function (acc, r) { return acc + num(r && r.kills); }, 0);
      var zBest = (foZ && foZ.best && num(foZ.best.wave)) || zRuns.reduce(function (acc, r) { return Math.max(acc, num(r && r.wave)); }, 0);
      var rFo = syncGameStats('faceoff', {
        matches: Math.max(num(fc.matches), num(foAcct && foAcct.stats && foAcct.stats.matches)),
        wins: fc.wins, losses: fc.losses, draws: fc.draws,
        kills: fc.kills, deaths: fc.deaths, headshots: fc.headshots, damage: fc.damage,
        rp: foAcct && foAcct.rank && foAcct.rank.rp,
        rankGames: foAcct && foAcct.rank && foAcct.rank.games,
        shells: foMeta && foMeta.shells,
        paints: foMeta && Array.isArray(foMeta.paints) ? foMeta.paints.length : 0,
        knives: foMeta && Array.isArray(foMeta.knives) ? foMeta.knives.length : 0,
        mapsPlayed: fc.byMap ? Object.keys(fc.byMap).length : 0,
        zombieBestWave: zBest, zombieRuns: zRuns.length, zombieKills: zKills,
      }, { silent: true, passive: true, noEmit: true });
      if (rFo && rFo.changed) anyChanged = true;
    }

    // 4. BladeShadow (renying-local-current -> renying-prof-<uid>, or renying-guest-profile)
    var bsCur = readJson('renying-local-current');
    var bsProf = (bsCur && bsCur.uid ? readJson('renying-prof-' + bsCur.uid) : null) || readJson('renying-guest-profile');
    var bsStages = readJson('renying-stage');
    if (bsProf || bsStages) {
      var starsObj = (bsProf && bsProf.stageStars) || bsStages || {};
      var totalStars = Object.keys(starsObj).reduce(function (acc, k) { return acc + num(starsObj[k]); }, 0);
      var bWins = num(bsProf && (bsProf.netWins != null ? bsProf.netWins : bsProf.wins));
      var bLosses = num(bsProf && (bsProf.netLosses != null ? bsProf.netLosses : bsProf.losses));
      var rBs = syncGameStats('bladeshadow', {
        rank: bsProf && (bsProf.rank || (bsProf.rk && bsProf.rk.tier)),
        elo: bsProf && (bsProf.rating != null ? bsProf.rating : bsProf.elo),
        wins: bWins, losses: bLosses, matches: bWins + bLosses,
        ink: bsProf && bsProf.ink,
        heroes: bsProf && Array.isArray(bsProf.owned) ? bsProf.owned.length : 0,
        skins: bsProf && Array.isArray(bsProf.skins) ? bsProf.skins.length : 0,
        stageStars: totalStars,
        qfxBest: bsProf && bsProf.qfx,
      }, { silent: true, passive: true, noEmit: true });
      if (rBs && rBs.changed) anyChanged = true;
    }
    } finally {
      harvesting = false;
    }
    if (anyChanged) emit();
    return anyChanged;
  }

  function getSummary() {
    var lv = levelFromXp(state.profile.xp || 0);
    var cm = state.stats.changming || {};
    var zv = state.stats.zhapiville || {};
    var fo = state.stats.faceoff || {};
    var bs = state.stats.bladeshadow || {};

    var gamesPlayed = GAMES.filter(function (g) { return !!(state.playedGames[g.id] || hasActivity(g.id, state.stats[g.id])); }).length;
    var totalWins = num(cm.wins) + num(fo.wins) + num(bs.wins);
    var competitiveMatches = num(cm.runs) + num(fo.matches) + num(bs.matches);
    var totalSessions = competitiveMatches + num(fo.zombieRuns) + (hasActivity('zhapiville', zv) ? Math.max(1, Math.floor((num(zv.harvested) + num(zv.fished) + num(zv.cooked) + num(zv.gathered)) / 5)) : 0);
    var overallWinRate = competitiveMatches > 0 ? Math.round((totalWins / competitiveMatches) * 100) : 0;
    var streaks = computeStreaks(state.activeDays);

    var milestones = [
      { id: 'arcade_games', game: 'arcade', zh: '体验全部游戏', en: 'Explore All Games', current: gamesPlayed, target: 4 },
      { id: 'arcade_wins', game: 'arcade', zh: '跨游戏总胜场', en: 'Cross-Game Victories', current: totalWins, target: 25 },
      { id: 'arcade_sessions', game: 'arcade', zh: '累计对局与冒险', en: 'Total Matches & Runs', current: totalSessions, target: 50 },
      { id: 'arcade_badges', game: 'arcade', zh: '成就收藏进度', en: 'Achievements Unlocked', current: state.badges.length, target: ACHIEVEMENTS.length },
      { id: 'cm_runs', game: 'changming', zh: '长明登台局数', en: 'ChangMing Runs', current: num(cm.runs), target: 10 },
      { id: 'zv_harvests', game: 'zhapiville', zh: '小镇作物收获', en: 'ZhapiVille Harvests', current: num(zv.harvested), target: 50 },
      { id: 'fo_kills', game: 'faceoff', zh: 'FaceOff 累计淘汰', en: 'FaceOff Eliminations', current: num(fo.kills), target: 100 },
      { id: 'bs_stars', game: 'bladeshadow', zh: '刃影关卡星级', en: 'BladeShadow Stage Stars', current: num(bs.stageStars), target: 30 },
    ].map(function (m) {
      return Object.assign({}, m, {
        pct: Math.min(100, Math.round((m.current / m.target) * 100)),
        done: m.current >= m.target,
      });
    });

    var records = [];
    if (num(cm.best) > 0) records.push({ game: 'changming', zh: '长明最高分', en: 'ChangMing High Score', value: String(num(cm.best)), subZh: '最高第 ' + num(cm.bestFloor) + ' 层', subEn: 'Floor ' + num(cm.bestFloor) });
    if (num(zv.level) > 0 || num(zv.peakCoins) > 0) records.push({ game: 'zhapiville', zh: '小镇最高等级', en: 'ZhapiVille Level', value: 'Lv ' + Math.max(1, num(zv.level)), subZh: num(zv.harvested) + ' 收获 · ' + num(zv.fished) + ' 钓鱼', subEn: num(zv.harvested) + ' harvests · ' + num(zv.fished) + ' fish' });
    if (num(fo.peakRp) > 0 || num(fo.kills) > 0) {
      var hsPct = num(fo.kills) > 0 ? Math.round((num(fo.headshots) / num(fo.kills)) * 100) : 0;
      records.push({ game: 'faceoff', zh: num(fo.peakRp) > 0 ? 'FaceOff 峰值段位分' : 'FaceOff 击杀纪录', en: num(fo.peakRp) > 0 ? 'FaceOff Peak RP' : 'FaceOff Eliminations', value: num(fo.peakRp) > 0 ? (num(fo.peakRp) + ' RP') : String(num(fo.kills)), subZh: '爆头率 ' + hsPct + '% · 僵尸第 ' + num(fo.zombieBestWave) + ' 波', subEn: hsPct + '% HS · Zombie Wave ' + num(fo.zombieBestWave) });
    }
    if (num(bs.peakElo) > 0 || num(bs.qfxBest) > 0) {
      records.push({ game: 'bladeshadow', zh: num(bs.peakElo) > 0 ? '刃影峰值 ELO' : '青锋行最高分', en: num(bs.peakElo) > 0 ? 'BladeShadow Peak ELO' : 'QingFengXing Best', value: num(bs.peakElo) > 0 ? String(num(bs.peakElo)) : String(num(bs.qfxBest)), subZh: num(bs.wins) + ' 胜 · ' + num(bs.stageStars) + ' 星', subEn: num(bs.wins) + ' wins · ' + num(bs.stageStars) + ' stars' });
    }

    return {
      level: lv,
      gamesPlayed: gamesPlayed,
      gamesTotal: GAMES.length,
      totalWins: totalWins,
      totalSessions: totalSessions,
      overallWinRate: overallWinRate,
      achievementsUnlocked: state.badges.length,
      achievementsTotal: ACHIEVEMENTS.length,
      streaks: streaks,
      milestones: milestones,
      records: records,
      perGame: { changming: cm, zhapiville: zv, faceoff: fo, bladeshadow: bs },
    };
  }

  async function load() {
    hydrateLocal();
    harvestLocalStats();
    var auth = BB.auth;
    if (!auth || auth.status !== 'in' || !auth.client || !auth.user || !auth.user.id) {
      evaluateAchievements(false);
      state.loaded = true;
      emit();
      return getState();
    }
    try {
      var res = await auth.client.rpc('bb_profile_card', { p_uid: auth.user.id });
      if (res && !res.error && res.data && res.data.profile) {
        Object.assign(state.profile, res.data.profile);
        if (Array.isArray(res.data.badges)) {
          res.data.badges.forEach(function (b) { awardLocalBadge(b, false); });
        }
        if (res.data.games) {
          state.games = Object.assign({}, state.games, res.data.games);
          if (res.data.games.changming) syncGameStats('changming', res.data.games.changming, { silent: true, passive: true });
          if (res.data.games.bladeshadow && res.data.games.bladeshadow.summary) syncGameStats('bladeshadow', res.data.games.bladeshadow.summary, { silent: true, passive: true });
        }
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
    evaluateAchievements(false);
    state.loaded = true;
    persist();
    emit();
    return getState();
  }

  async function report(game, kind, amount) {
    if (!GAME_MAP[game]) return { ok: false, reason: 'bad_game' };
    if (testing()) return { ok: true, sandbox: true };
    kind = String(kind || 'play').slice(0, 24);
    var amt = Math.max(1, Math.min(10, Math.floor(Number(amount) || 1)));
    var wk = isoWeekKey();
    var day = dayKey();
    var dedupKey = day + '|' + game + '|' + kind;
    if (kind === 'play' && reportedKeys[dedupKey]) return { ok: true, skipped: true };
    reportedKeys[dedupKey] = 1;

    state.playedGames[game] = true;
    state.profile.last_game = game;
    state.profile.last_played_at = new Date().toISOString();
    recordActiveDay();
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
    evaluateAchievements(false);

    var auth = BB.auth;
    if (auth && auth.status === 'in' && auth.client) {
      try {
        var res = await auth.client.rpc('bb_record_activity', { p_game: game, p_kind: kind, p_amount: amt });
        if (res && !res.error && res.data) {
          state.profile.xp = res.data.xp;
          state.profile.level = res.data.level;
          if (typeof res.data.community === 'number') state.weekly.community = res.data.community;
          evaluateAchievements(false);
          persist();
          emit();
          return { ok: true, data: res.data };
        }
      } catch (e) {}
    }
    var add = kind === 'play' ? 25 : 15 * amt;
    state.profile.xp = (state.profile.xp || 0) + add;
    state.profile.level = levelFromXp(state.profile.xp).level;
    evaluateAchievements(false);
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
    awardLocalBadge('weekly_champ', false);
    if (item.kind === 'community') awardLocalBadge('community_builder', false);
    evaluateAchievements(false);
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
    if (!found) return '';
    return (BB.prefs && BB.prefs.get('lang') === 'en' && found.en) ? found.en : found.label;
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
    getSummary: getSummary,
    syncGameStats: syncGameStats,
    harvestLocalStats: harvestLocalStats,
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
