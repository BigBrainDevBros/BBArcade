/* BBArcade minimalistic hub entry & unified Player Statistics interface.
   - Clean homepage with zero player HUD bar, zero level/XP pill, and zero cabinet overlays.
   - Single compact icon-only Tasks & Stats trigger next to #bb-acct, plus entry points
     from #bb-site-footer and #bb-acct via BB.eco.openStats(tab).
   - Unified bilingual (ZH/EN) Player Statistics modal: Overview & Records, 4-Game Breakdown,
     Achievements & Cosmetics, Weekly Tasks, and Social & Leaderboards. */
(function (root) {
  'use strict';
  var doc = root.document, BB = root.BB;
  if (!doc || !BB || !BB.eco) return;
  var E = BB.eco, A = BB.auth || { status: 'off', on: function () {} };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var isEn = function () { return !!(BB.prefs && BB.prefs.get('lang') === 'en'); };
  var t = function (zh, en) { return isEn() ? en : zh; };
  var fmt = function (n) {
    n = Math.floor(Number(n) || 0);
    return n.toString().replace(/\B(?=(\d{3})+$)/g, ',');
  };

  var ICONS = {
    stats: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V11m6 9V5m6 15v-7m4 7H2"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  /* Dedicated minimalistic icon-only button next to #bb-acct (zero text, zero HUD bar) */
  var trigger = doc.createElement('button');
  trigger.type = 'button';
  trigger.id = 'bb-eco-trigger';
  trigger.className = 'bb-eco-trigger';
  trigger.innerHTML = ICONS.stats + '<span class="bb-eco-dot" id="bb-eco-dot" hidden></span>';
  doc.body.appendChild(trigger);

  var shade = doc.createElement('div');
  shade.className = 'bb-eco-shade';
  shade.id = 'bb-eco-modal';
  shade.hidden = true;
  shade.innerHTML =
    '<div class="bb-eco-dlg" data-bb-dismissible="1" role="dialog" aria-modal="true" aria-labelledby="bb-eco-title">' +
      '<header class="bb-eco-dh">' +
        '<div class="bb-eco-dh-main">' +
          '<h2 id="bb-eco-title"></h2>' +
          '<p class="bb-eco-dsub" id="bb-eco-dsub"></p>' +
        '</div>' +
        '<button type="button" class="bb-eco-x" data-close="1" aria-label="Close">' + ICONS.close + '</button>' +
      '</header>' +
      '<div class="bb-eco-nav" id="bb-eco-nav" role="tablist"></div>' +
      '<div class="bb-eco-db" id="bb-eco-db"></div>' +
    '</div>';
  doc.body.appendChild(shade);

  var isOpen = false;
  var rendering = false;
  var activeTab = 'overview';
  var achFilter = 'all';
  var socialTab = 'board';
  var lbScope = 'arcade';
  var lbFriends = false;
  var lbRows = [];

  function gameLabel(id) {
    var g = E.GAMES.find(function (x) { return x.id === id; });
    return g ? (isEn() ? g.en : g.name) : t('全平台', 'Arcade');
  }
  function titleLabel(id) {
    var item = E.REWARDS.titles.find(function (x) { return x.id === id; });
    return item ? (isEn() ? (item.en || item.label) : item.label) : id;
  }
  function rewardLabel(r) { return isEn() ? (r.en || r.label) : r.label; }

  function applyTheme(theme) {
    var th = theme || 'arcade';
    if (doc.documentElement) doc.documentElement.setAttribute('data-bb-theme', th);
    if (BB.prefs && typeof BB.prefs.set === 'function' && BB.prefs.get('theme') !== th) {
      BB.prefs.set('theme', th);
    }
  }

  function paintChrome() {
    var st = E.state();
    var signed = A.status === 'in';
    applyTheme(signed ? st.profile.theme : 'arcade');
    trigger.setAttribute('aria-label', t('玩家统计与任务', 'Player Stats & Tasks'));
    trigger.title = t('玩家统计与任务', 'Player Stats & Tasks');

    var ch = E.weeklyChallenges();
    var claimable = 0;
    ch.items.forEach(function (it) {
      if (E.challengeProgress(it) >= it.goal && !st.weekly.claimed[it.id]) claimable++;
    });
    var pendingFr = (st.friends || []).filter(function (f) {
      return f.status === 'pending' && f.addressee_id === (A.user && A.user.id);
    }).length;
    var dot = doc.getElementById('bb-eco-dot');
    if (dot) dot.hidden = (claimable + pendingFr) === 0;
  }

  function renderOverview(box, st, sum) {
    var lv = sum.level;
    var playerName = (A.status === 'in' && A.name) ? A.name : t('本地玩家', 'Local Player');
    var kpis =
      '<div class="bb-st-kpis">' +
        '<div class="bb-st-kpi"><b>' + sum.gamesPlayed + '/' + sum.gamesTotal + '</b><span>' + t('已游玩游戏', 'Games Played') + '</span></div>' +
        '<div class="bb-st-kpi"><b>' + fmt(sum.totalWins) + '</b><span>' + t('跨游戏总胜场', 'Total Wins') + '</span></div>' +
        '<div class="bb-st-kpi"><b>' + fmt(sum.totalSessions) + '</b><span>' + t('总对局与冒险', 'Total Sessions') + '</span></div>' +
        '<div class="bb-st-kpi"><b>' + sum.achievementsUnlocked + '/' + sum.achievementsTotal + '</b><span>' + t('成就解锁', 'Achievements') + '</span></div>' +
      '</div>';

    var streakLine =
      '<div class="bb-st-meta">' +
        '<span>' + esc(playerName) + ' · ' + esc(titleLabel(st.profile.title)) + '</span>' +
        '<span>' + t('活跃天数 ', 'Active Days: ') + '<b>' + sum.streaks.total + '</b>' +
        (sum.streaks.current > 0 ? (' · ' + t('连续 ', 'Streak: ') + '<b>' + sum.streaks.current + 'd</b>') : '') + '</span>' +
      '</div>' +
      '<div class="bb-st-xpbar"><div class="bb-st-xptop"><b>Lv ' + lv.level + '</b><small>' + fmt(lv.current) + ' / ' + (lv.needed ? fmt(lv.needed) : 'MAX') + ' XP</small></div><div class="bb-eco-xp wide"><i style="width:' + lv.pct + '%"></i></div></div>';

    var recordsHtml = sum.records.length
      ? '<div class="bb-st-recs">' + sum.records.map(function (r) {
          return '<div class="bb-st-rec"><small>' + esc(isEn() ? r.en : r.zh) + '</small><b>' + esc(r.value) + '</b><span>' + esc(isEn() ? r.subEn : r.subZh) + '</span></div>';
        }).join('') + '</div>'
      : '<p class="bb-eco-note">' + t('进入任意游戏完成对局或活动后，个人纪录将自动汇总在此。', 'Play any game to start recording personal bests across the arcade.') + '</p>';

    var msHtml = '<div class="bb-st-ms">' + sum.milestones.map(function (m) {
      return '<div class="bb-st-mrow' + (m.done ? ' done' : '') + '">' +
        '<div class="bb-st-mhead"><span>' + esc(isEn() ? m.en : m.zh) + '</span><b>' + fmt(m.current) + ' / ' + fmt(m.target) + '</b></div>' +
        '<div class="bb-eco-xp wide"><i style="width:' + m.pct + '%"></i></div>' +
      '</div>';
    }).join('') + '</div>';

    box.innerHTML =
      streakLine + kpis +
      '<h3>' + t('个人纪录', 'Personal Records') + '</h3>' + recordsHtml +
      '<h3>' + t('跨游戏里程碑', 'Milestones') + '</h3>' + msHtml;
  }

  function metricCell(label, val) {
    return '<div class="bb-gm-m"><small>' + esc(label) + '</small><b>' + esc(val) + '</b></div>';
  }

  function renderGames(box, st, sum) {
    var cm = sum.perGame.changming || {};
    var zv = sum.perGame.zhapiville || {};
    var fo = sum.perGame.faceoff || {};
    var bs = sum.perGame.bladeshadow || {};

    var cmWr = cm.runs ? Math.round((cm.wins || 0) / cm.runs * 100) + '%' : '-';
    var foWr = fo.matches ? Math.round((fo.wins || 0) / fo.matches * 100) + '%' : '-';
    var foKd = fo.deaths ? ((fo.kills || 0) / fo.deaths).toFixed(2) : String(fo.kills || 0);
    var foHs = fo.kills ? Math.round((fo.headshots || 0) / fo.kills * 100) + '%' : '-';
    var bsWr = bs.matches ? Math.round((bs.wins || 0) / bs.matches * 100) + '%' : '-';

    var cards = [
      {
        id: 'changming', path: 'changming/',
        metrics: [
          metricCell(t('最高分', 'High Score'), fmt(cm.best || 0)),
          metricCell(t('最高层数', 'Best Floor'), cm.bestFloor ? ('F' + cm.bestFloor) : '-'),
          metricCell(t('胜场 / 局数', 'Wins / Runs'), (cm.wins || 0) + ' / ' + (cm.runs || 0)),
          metricCell(t('胜率', 'Win Rate'), cmWr),
          metricCell(t('最高进阶', 'Best Asc'), cm.bestAsc >= 0 ? ('A' + cm.bestAsc) : '-'),
          metricCell(t('每日挑战', 'Daily Best'), fmt(cm.dailyScore || 0)),
        ],
      },
      {
        id: 'zhapiville', path: 'zhapiville/',
        metrics: [
          metricCell(t('小镇等级', 'Town Level'), zv.level ? ('Lv ' + zv.level) : '-'),
          metricCell(t('铜板', 'Coins'), fmt(zv.coins || 0)),
          metricCell(t('收获作物', 'Harvested'), fmt(zv.harvested || 0)),
          metricCell(t('钓鱼数', 'Fish Caught'), fmt(zv.fished || 0)),
          metricCell(t('烹饪 / 采集', 'Cook / Gather'), fmt(zv.cooked || 0) + ' / ' + fmt(zv.gathered || 0)),
          metricCell(t('家居 / 互助', 'Home / Helps'), fmt(zv.homeItems || 0) + ' / ' + fmt(zv.helps || 0)),
        ],
      },
      {
        id: 'faceoff', path: 'faceoff/',
        metrics: [
          metricCell(t('段位分', 'Rank RP'), fo.rp ? fmt(fo.rp) : '-'),
          metricCell(t('对局 / 胜率', 'Matches / WR'), (fo.matches || 0) + ' · ' + foWr),
          metricCell(t('淘汰 / K/D', 'Kills / K/D'), fmt(fo.kills || 0) + ' · ' + foKd),
          metricCell(t('爆头率', 'Headshot %'), foHs),
          metricCell(t('僵尸最高波', 'Zombie Best'), fo.zombieBestWave ? ('W' + fo.zombieBestWave) : '-'),
          metricCell(t('涂装 / 刀具', 'Paints / Knives'), (fo.paints || 0) + ' / ' + (fo.knives || 0)),
        ],
      },
      {
        id: 'bladeshadow', path: 'bladeshadow/',
        metrics: [
          metricCell(t('天梯 ELO', 'ELO Rating'), bs.elo ? fmt(bs.elo) : '-'),
          metricCell(t('峰值 ELO', 'Peak ELO'), bs.peakElo ? fmt(bs.peakElo) : '-'),
          metricCell(t('胜场 / 胜率', 'Wins / WR'), (bs.wins || 0) + ' · ' + bsWr),
          metricCell(t('关卡星级', 'Stage Stars'), fmt(bs.stageStars || 0)),
          metricCell(t('侠客 / 装束', 'Heroes / Skins'), (bs.heroes || 0) + ' / ' + (bs.skins || 0)),
          metricCell(t('青锋行纪录', 'QFX Best'), fmt(bs.qfxBest || 0)),
        ],
      },
    ];

    box.innerHTML = '<div class="bb-gm-list">' + cards.map(function (c) {
      var played = !!st.playedGames[c.id];
      return '<section class="bb-gm-card">' +
        '<div class="bb-gm-head"><b>' + esc(gameLabel(c.id)) + '</b>' +
        '<span class="bb-gm-tag' + (played ? ' on' : '') + '">' + (played ? t('已追踪', 'Tracked') : t('未游玩', 'Unplayed')) + '</span>' +
        '<a class="bb-gm-play" href="' + esc(c.path) + '">' + t('进入', 'Play') + '</a></div>' +
        '<div class="bb-gm-grid">' + c.metrics.join('') + '</div>' +
      '</section>';
    }).join('') + '</div>';
  }

  function renderAchievements(box, st) {
    var filters = [
      ['all', t('全部', 'All')],
      ['arcade', t('全平台', 'Arcade')],
      ['changming', gameLabel('changming')],
      ['zhapiville', gameLabel('zhapiville')],
      ['faceoff', gameLabel('faceoff')],
      ['bladeshadow', gameLabel('bladeshadow')],
    ];
    var fBar = '<div class="bb-eco-scopes">' + filters.map(function (f) {
      return '<button type="button" class="bb-eco-pill' + (achFilter === f[0] ? ' on' : '') + '" data-af="' + f[0] + '">' + esc(f[1]) + '</button>';
    }).join('') + '</div>';

    var list = E.ACHIEVEMENTS.filter(function (b) { return achFilter === 'all' || b.game === achFilter; });
    var pct = Math.round((st.badges.length / E.ACHIEVEMENTS.length) * 100);
    var cards = '<div class="bb-ach-grid">' + list.map(function (b) {
      var on = st.badges.indexOf(b.id) >= 0;
      return '<div class="bb-ach-card' + (on ? ' on' : '') + '">' +
        '<div class="bb-ach-top"><b>' + esc(isEn() ? (b.enName || b.name) : b.name) + '</b><span>' + (on ? t('已达成', 'Unlocked') : t('未解锁', 'Locked')) + '</span></div>' +
        '<small>' + esc(isEn() ? (b.enDesc || b.desc) : b.desc) + '</small>' +
      '</div>';
    }).join('') + '</div>';

    var rewardRow = function (kind, label, cur) {
      return '<div class="bb-eco-rrow"><span>' + esc(label) + '</span><div>' + E.REWARDS[kind].map(function (r) {
        var ok = E.isUnlocked(kind, r.id);
        return '<button type="button" class="bb-eco-pill' + (cur === r.id ? ' on' : '') + '" data-rkind="' + kind + '" data-rid="' + r.id + '"' + (ok ? '' : ' disabled title="' + esc(t('升级或游玩对应游戏解锁', 'Unlock via level or game')) + '"') + '>' + esc(rewardLabel(r)) + '</button>';
      }).join('') + '</div></div>';
    };

    box.innerHTML =
      '<div class="bb-st-xptop"><b>' + t('成就进度', 'Achievement Progress') + '</b><small>' + st.badges.length + ' / ' + E.ACHIEVEMENTS.length + ' (' + pct + '%)</small></div>' +
      '<div class="bb-eco-xp wide"><i style="width:' + pct + '%"></i></div>' +
      fBar + cards +
      '<h3>' + t('共享外观装扮', 'Cosmetic Customization') + '</h3>' +
      rewardRow('titles', t('称号', 'Title'), st.profile.title) +
      rewardRow('frames', t('边框', 'Frame'), st.profile.frame) +
      rewardRow('themes', t('主题', 'Theme'), st.profile.theme);
  }

  function renderChallenges(box, st) {
    var ch = E.weeklyChallenges();
    box.innerHTML = '<p class="bb-eco-note">' + t('周次 ', 'Week ') + esc(ch.weekKey) + ' · ' + t('跨游戏任务仅奖励平台经验与外观徽章', 'Cross-game weekly tasks award platform XP and cosmetic badges') + '</p>' +
      ch.items.map(function (it) {
        var cur = E.challengeProgress(it);
        var pct = Math.min(100, Math.round((cur / it.goal) * 100));
        var claimed = !!st.weekly.claimed[it.id];
        var ready = cur >= it.goal && !claimed;
        return '<div class="bb-eco-ch"><div class="bb-eco-chtop"><b>' + esc(isEn() ? (it.enTitle || it.title) : it.title) + '</b><span>+' + it.xp + ' XP</span></div>' +
          '<small>' + esc(isEn() ? (it.enDesc || it.desc) : it.desc) + ' (' + cur + '/' + it.goal + ')</small>' +
          '<div class="bb-eco-chfoot"><div class="bb-eco-xp wide"><i style="width:' + pct + '%"></i></div>' +
          '<button type="button" class="bb-eco-btn' + (ready ? ' pri' : '') + '" data-claim="' + it.id + '"' + (ready ? '' : ' disabled') + '>' +
          (claimed ? t('已领取', 'Claimed') : ready ? t('领取', 'Claim') : t('进行中', 'In Progress')) + '</button></div></div>';
      }).join('');
  }

  function renderSocial(box, st) {
    var tabs = '<div class="bb-eco-tabs">' +
      '<button type="button" data-stab="board" class="' + (socialTab === 'board' ? 'on' : '') + '">' + t('统一排行', 'Leaderboards') + '</button>' +
      '<button type="button" data-stab="friends" class="' + (socialTab === 'friends' ? 'on' : '') + '">' + t('好友与动态', 'Friends & Feed') + '</button></div>';
    if (socialTab === 'friends') {
      var frHtml = (st.friends || []).map(function (f) {
        var incoming = f.status === 'pending' && f.addressee_id === (A.user && A.user.id);
        var who = f.requester_id === (A.user && A.user.id) ? f.addressee_id : f.requester_id;
        return '<li class="bb-eco-li"><span>' + esc(String(who).slice(0, 12)) + ' · ' + (f.status === 'accepted' ? t('已为好友', 'Friends') : incoming ? t('待同意', 'Pending') : t('已发送', 'Sent')) + '</span>' +
          (incoming ? '<span><button type="button" class="bb-eco-btn pri" data-facc="' + f.id + '">' + t('同意', 'Accept') + '</button> <button type="button" class="bb-eco-btn" data-fdel="' + f.id + '">' + t('拒绝', 'Decline') + '</button></span>' : '') + '</li>';
      }).join('') || '<li class="bb-eco-li"><small>' + t('还没有好友，输入好友用户 ID 添加。', 'No friends yet. Enter a user ID above to add one.') + '</small></li>';
      var acHtml = (st.activity || []).slice(0, 8).map(function (a) {
        return '<li class="bb-eco-li"><small>' + esc(a.label || (gameLabel(a.game) + ' · ' + a.kind)) + '</small></li>';
      }).join('') || '<li class="bb-eco-li"><small>' + t('暂无近期动态', 'No recent activity') + '</small></li>';
      box.innerHTML = tabs +
        '<form class="bb-eco-add" id="bb-eco-fadd"><input type="text" placeholder="' + esc(t('好友用户 ID', 'Friend User ID')) + '" maxlength="64" required><button type="submit" class="bb-eco-btn pri">' + t('添加', 'Add') + '</button></form>' +
        '<h3>' + t('好友列表', 'Friends') + '</h3><ul class="bb-eco-ul">' + frHtml + '</ul>' +
        '<h3>' + t('近期动态', 'Recent Activity') + '</h3><ul class="bb-eco-ul">' + acHtml + '</ul>';
    } else {
      var scopes = [
        ['arcade', t('总榜', 'Overall')],
        ['changming', gameLabel('changming')],
        ['zhapiville', gameLabel('zhapiville')],
        ['faceoff', gameLabel('faceoff')],
        ['bladeshadow', gameLabel('bladeshadow')],
      ];
      var sBar = '<div class="bb-eco-scopes">' + scopes.map(function (s) {
        return '<button type="button" class="bb-eco-pill' + (lbScope === s[0] ? ' on' : '') + '" data-lb="' + s[0] + '">' + esc(s[1]) + '</button>';
      }).join('') + '<button type="button" class="bb-eco-pill' + (lbFriends ? ' on' : '') + '" data-lbfr="1">' + t('仅好友', 'Friends Only') + '</button></div>';
      var rows = lbRows.map(function (r, i) {
        return '<li class="bb-eco-li"><span><b>#' + (i + 1) + '</b> ' + esc(r.name || t('玩家', 'Player')) + '</span><span>' + esc(fmt(r.score || 0)) + '</span></li>';
      }).join('') || '<li class="bb-eco-li"><small>' + t('暂无排行数据', 'No leaderboard entries yet') + '</small></li>';
      box.innerHTML = tabs + sBar + '<ul class="bb-eco-ul">' + rows + '</ul>';
    }
  }

  function renderDrawer() {
    if (!isOpen || rendering) return;
    rendering = true;
    try {
      var st = E.state() || {};
      st.profile = st.profile || { title: 'arcade_guest', frame: 'default', theme: 'arcade' };
      st.badges = Array.isArray(st.badges) ? st.badges : [];
      st.playedGames = st.playedGames || {};
      st.weekly = st.weekly || { claimed: {} };
      st.weekly.claimed = st.weekly.claimed || {};
      var sum = E.getSummary();
      var titleEl = doc.getElementById('bb-eco-title');
      var subEl = doc.getElementById('bb-eco-dsub');
      var navEl = doc.getElementById('bb-eco-nav');
      var body = doc.getElementById('bb-eco-db');
      if (!body) return;

      if (titleEl) titleEl.textContent = t('玩家统计中心', 'Player Statistics');
      if (subEl) {
        var who = (A.status === 'in' && A.name) ? A.name : t('本地档案', 'Local Profile');
        subEl.textContent = who + ' · Lv ' + sum.level.level + ' · ' + sum.achievementsUnlocked + '/' + sum.achievementsTotal + ' ' + t('成就', 'Badges');
      }

      var navItems = [
        ['overview', t('概览', 'Overview')],
        ['games', t('游戏', 'Games')],
        ['achievements', t('成就', 'Badges')],
        ['challenges', t('周常', 'Tasks')],
        ['social', t('排行', 'Ranks')],
      ];
      if (navEl) {
        navEl.innerHTML = navItems.map(function (it) {
          return '<button type="button" role="tab" aria-selected="' + (activeTab === it[0]) + '" data-tab="' + it[0] + '" class="' + (activeTab === it[0] ? 'on' : '') + '">' + esc(it[1]) + '</button>';
        }).join('');
      }

      if (activeTab === 'overview') renderOverview(body, st, sum);
      else if (activeTab === 'games') renderGames(body, st, sum);
      else if (activeTab === 'achievements') renderAchievements(body, st);
      else if (activeTab === 'challenges') renderChallenges(body, st);
      else if (activeTab === 'social') renderSocial(body, st);
    } finally {
      rendering = false;
    }
  }

  function openStats(tab) {
    if (tab === 'profile') tab = 'overview';
    activeTab = tab || 'overview';
    if (typeof E.harvestLocalStats === 'function') E.harvestLocalStats();
    isOpen = true;
    shade.hidden = false;
    renderDrawer();
    if (activeTab === 'social' && socialTab === 'board') fetchBoard();
  }
  function closeDrawer() {
    isOpen = false;
    shade.hidden = true;
  }
  function fetchBoard() {
    E.leaderboard(lbScope, lbFriends).then(function (rows) {
      lbRows = rows || [];
      if (isOpen && activeTab === 'social' && socialTab === 'board') renderDrawer();
    });
  }

  var dlgEl = shade.querySelector('.bb-eco-dlg');
  if (BB.ui && typeof BB.ui.wireDismiss === 'function') {
    BB.ui.wireDismiss(shade, dlgEl, closeDrawer);
  } else {
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen) closeDrawer(); });
  }

  trigger.addEventListener('click', function () { openStats('overview'); });
  shade.addEventListener('click', function (e) {
    if (e.target === shade || e.target.closest('[data-close]')) { closeDrawer(); return; }
    var tb = e.target.closest('button[data-tab]');
    if (tb) {
      activeTab = tb.getAttribute('data-tab');
      renderDrawer();
      if (activeTab === 'social' && socialTab === 'board') fetchBoard();
      return;
    }
    var af = e.target.closest('button[data-af]');
    if (af) { achFilter = af.getAttribute('data-af'); renderDrawer(); return; }
    var rb = e.target.closest('button[data-rkind]');
    if (rb && !rb.disabled) {
      var p = {};
      p[rb.getAttribute('data-rkind').replace(/s$/, '')] = rb.getAttribute('data-rid');
      E.updateProfile(p);
      return;
    }
    var cb = e.target.closest('button[data-claim]');
    if (cb && !cb.disabled) { E.claimChallenge(cb.getAttribute('data-claim')); return; }
    var stBtn = e.target.closest('button[data-stab]');
    if (stBtn) { socialTab = stBtn.getAttribute('data-stab'); renderDrawer(); if (socialTab === 'board') fetchBoard(); return; }
    var lbBtn = e.target.closest('button[data-lb]');
    if (lbBtn) { lbScope = lbBtn.getAttribute('data-lb'); fetchBoard(); renderDrawer(); return; }
    if (e.target.closest('button[data-lbfr]')) { lbFriends = !lbFriends; fetchBoard(); renderDrawer(); return; }
    var fa = e.target.closest('button[data-facc]');
    if (fa) { E.respondFriend(Number(fa.getAttribute('data-facc')), true); return; }
    var fd = e.target.closest('button[data-fdel]');
    if (fd) { E.respondFriend(Number(fd.getAttribute('data-fdel')), false); return; }
  });
  shade.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'bb-eco-fadd') {
      e.preventDefault();
      var inp = e.target.querySelector('input');
      if (inp && inp.value.trim()) { E.addFriend(inp.value.trim()); inp.value = ''; }
    }
  });

  E.openStats = openStats;
  E.on(function () { paintChrome(); renderDrawer(); });
  if (typeof A.on === 'function') A.on(function () { paintChrome(); E.load(); });
  if (BB.prefs && typeof BB.prefs.onChange === 'function') {
    BB.prefs.onChange(function (k) { if (k === 'lang') { paintChrome(); renderDrawer(); } });
  }
  paintChrome();
  E.load();
})(typeof window !== 'undefined' ? window : globalThis);
