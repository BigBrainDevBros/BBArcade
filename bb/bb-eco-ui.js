/* BBArcade minimalistic personalised hub UI:
   - Compact top-right Level Pill + 2 icon buttons (Challenges, Social/Leaderboards) next to #bb-acct.
   - 1-line Quick-Resume strip (signed-in only) below header.top.
   - Subtle per-game progress badge on each arcade cabinet.
   - 3 clean on-demand modal drawers (Profile & Rewards, Weekly Challenges, Friends & Leaderboards). */
(function (root) {
  'use strict';
  var doc = root.document, BB = root.BB;
  if (!doc || !BB || !BB.eco || !BB.auth || BB.auth.status === 'off') return;
  var E = BB.eco, A = BB.auth;
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var ICONS = {
    flag: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4m0 1h12l-2 4 2 4H5"/></svg>',
    users: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c.8-3.6 3.1-5.5 6-5.5s5.2 1.9 6 5.5"/><path d="M16 5.5a3 3 0 0 1 0 5.8M18 14.5c2 .6 3.2 2.2 3.6 5"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  var bar = doc.createElement('div');
  bar.className = 'bb-eco-bar';
  bar.hidden = true;
  bar.innerHTML =
    '<button type="button" class="bb-eco-lv" data-open="profile" aria-label="玩家档案与等级"><b id="bb-eco-lvnum">Lv 1</b><span class="bb-eco-xp"><i id="bb-eco-xpbar"></i></span></button>' +
    '<button type="button" class="bb-eco-ico" data-open="challenges" aria-label="每周挑战" title="每周挑战">' + ICONS.flag + '<span class="bb-eco-dot" id="bb-eco-chdot" hidden></span></button>' +
    '<button type="button" class="bb-eco-ico" data-open="social" aria-label="好友与排行" title="好友与排行">' + ICONS.users + '<span class="bb-eco-dot" id="bb-eco-frdot" hidden></span></button>';
  doc.body.appendChild(bar);

  var resume = doc.createElement('div');
  resume.className = 'bb-resume';
  resume.hidden = true;
  var topEl = doc.querySelector('header.top');
  if (topEl && topEl.parentNode) topEl.parentNode.insertBefore(resume, topEl.nextSibling);

  var shade = doc.createElement('div');
  shade.className = 'bb-eco-shade';
  shade.hidden = true;
  shade.innerHTML = '<div class="bb-eco-dlg" data-bb-dismissible="1" role="dialog" aria-modal="true" aria-labelledby="bb-eco-title"><header class="bb-eco-dh"><h2 id="bb-eco-title"></h2><button type="button" class="bb-eco-x" data-close="1" aria-label="关闭">' + ICONS.close + '</button></header><div class="bb-eco-db" id="bb-eco-db"></div></div>';
  doc.body.appendChild(shade);

  var activeDrawer = '';
  var socialTab = 'friends';
  var lbScope = 'arcade';
  var lbFriends = false;
  var lbRows = [];

  function gameLabel(id) {
    var g = E.GAMES.find(function (x) { return x.id === id; });
    return g ? g.name : '';
  }
  function titleLabel(id) {
    var t = E.REWARDS.titles.find(function (x) { return x.id === id; });
    return t ? t.label : id;
  }

  function applyTheme(theme) {
    var t = theme || 'arcade';
    if (doc.documentElement) doc.documentElement.setAttribute('data-bb-theme', t);
    if (BB.prefs && typeof BB.prefs.set === 'function' && BB.prefs.get('theme') !== t) {
      BB.prefs.set('theme', t);
    }
  }

  function paintHubBadges(st) {
    var signed = A.status === 'in';
    doc.querySelectorAll('.machine[data-id]').forEach(function (el) {
      var id = el.getAttribute('data-id');
      if (id === 'cozyville') id = 'zhapiville';
      var old = el.querySelector('.bb-cab-stat');
      if (!signed) { if (old) old.remove(); return; }
      var txt = '';
      if (id === 'changming' && st.games.changming) txt = '最高 ' + (st.games.changming.best || 0);
      else if (id === 'bladeshadow' && st.games.bladeshadow && st.games.bladeshadow.summary) txt = 'ELO ' + (st.games.bladeshadow.summary.elo || 0);
      else if (st.playedGames[id]) txt = '已游玩';
      if (!txt) { if (old) old.remove(); return; }
      if (!old) { old = doc.createElement('span'); old.className = 'bb-cab-stat'; el.appendChild(old); }
      old.textContent = txt;
    });
  }

  function paintChrome() {
    var st = E.state();
    var signed = A.status === 'in';
    bar.hidden = !signed;
    applyTheme(signed ? st.profile.theme : 'arcade');
    paintHubBadges(st);
    if (!signed) { resume.hidden = true; return; }

    var lv = E.levelFromXp(st.profile.xp || 0);
    doc.getElementById('bb-eco-lvnum').textContent = 'Lv ' + lv.level;
    doc.getElementById('bb-eco-xpbar').style.width = lv.pct + '%';

    var ch = E.weeklyChallenges();
    var done = 0, claimable = 0;
    ch.items.forEach(function (it) {
      if (E.challengeProgress(it) >= it.goal) {
        done++;
        if (!st.weekly.claimed[it.id]) claimable++;
      }
    });
    doc.getElementById('bb-eco-chdot').hidden = claimable === 0;
    var pendingFr = (st.friends || []).filter(function (f) { return f.status === 'pending' && f.addressee_id === (A.user && A.user.id); }).length;
    doc.getElementById('bb-eco-frdot').hidden = pendingFr === 0;

    var lg = st.profile.last_game;
    var g = E.GAMES.find(function (x) { return x.id === lg; });
    if (g) {
      resume.hidden = false;
      resume.innerHTML = '<span>继续游玩：<b>' + esc(g.name) + '</b> · 本周挑战 ' + done + '/' + ch.items.length + '</span><a class="bb-resume-go" href="' + esc(g.path) + '">继续</a>';
    } else {
      resume.hidden = false;
      resume.innerHTML = '<span><b>' + esc(A.name || '玩家') + '</b> · ' + esc(titleLabel(st.profile.title)) + ' · 本周挑战 ' + done + '/' + ch.items.length + '</span>';
    }
  }

  function renderProfile(box, st) {
    var lv = E.levelFromXp(st.profile.xp || 0);
    var gamesHtml = E.GAMES.map(function (g) {
      var info = st.games[g.id];
      var sub = st.playedGames[g.id] || info ? '已接入' : '未游玩';
      if (g.id === 'changming' && info) sub = '最高 ' + (info.best || 0) + ' · ' + (info.wins || 0) + ' 胜';
      if (g.id === 'bladeshadow' && info && info.summary) sub = 'ELO ' + (info.summary.elo || 0) + ' · ' + (info.summary.wins || 0) + ' 胜';
      return '<a class="bb-eco-gcard" href="' + esc(g.path) + '"><b>' + esc(g.name) + '</b><small>' + esc(sub) + '</small></a>';
    }).join('');
    var badgesHtml = E.ACHIEVEMENTS.map(function (b) {
      var on = st.badges.indexOf(b.id) >= 0;
      return '<span class="bb-eco-badge' + (on ? ' on' : '') + '" title="' + esc(b.desc) + '">' + esc(b.name) + '</span>';
    }).join('');
    var rewardRow = function (kind, label, cur) {
      return '<div class="bb-eco-rrow"><span>' + label + '</span><div>' + E.REWARDS[kind].map(function (r) {
        var ok = E.isUnlocked(kind, r.id);
        return '<button type="button" class="bb-eco-pill' + (cur === r.id ? ' on' : '') + '" data-rkind="' + kind + '" data-rid="' + r.id + '"' + (ok ? '' : ' disabled title="达到 Lv ' + r.minLv + ' 或游玩对应游戏解锁"') + '>' + esc(r.label) + '</button>';
      }).join('') + '</div></div>';
    };
    box.innerHTML =
      '<div class="bb-eco-phead"><div class="bb-eco-pinfo"><b>' + esc(A.name || '玩家') + '</b><small>' + esc(titleLabel(st.profile.title)) + ' · Lv ' + lv.level + ' (' + lv.current + '/' + (lv.needed || 'MAX') + ' XP)</small></div>' +
      '<div class="bb-eco-xp wide"><i style="width:' + lv.pct + '%"></i></div></div>' +
      '<h3>四款游戏概览</h3><div class="bb-eco-games">' + gamesHtml + '</div>' +
      '<h3>成就徽章 (' + st.badges.length + '/' + E.ACHIEVEMENTS.length + ')</h3><div class="bb-eco-badges">' + badgesHtml + '</div>' +
      '<h3>共享装扮（仅外观）</h3>' +
      rewardRow('titles', '称号', st.profile.title) +
      rewardRow('frames', '边框', st.profile.frame) +
      rewardRow('themes', '主题', st.profile.theme);
  }

  function renderChallenges(box, st) {
    var ch = E.weeklyChallenges();
    box.innerHTML = '<p class="bb-eco-note">周次 ' + esc(ch.weekKey) + ' · 跨游戏任务仅奖励平台经验与外观徽章</p>' +
      ch.items.map(function (it) {
        var cur = E.challengeProgress(it);
        var pct = Math.min(100, Math.round((cur / it.goal) * 100));
        var claimed = !!st.weekly.claimed[it.id];
        var ready = cur >= it.goal && !claimed;
        return '<div class="bb-eco-ch"><div class="bb-eco-chtop"><b>' + esc(it.title) + '</b><span>+' + it.xp + ' XP</span></div>' +
          '<small>' + esc(it.desc) + '（' + cur + '/' + it.goal + '）</small>' +
          '<div class="bb-eco-chfoot"><div class="bb-eco-xp wide"><i style="width:' + pct + '%"></i></div>' +
          '<button type="button" class="bb-eco-btn' + (ready ? ' pri' : '') + '" data-claim="' + it.id + '"' + (ready ? '' : ' disabled') + '>' + (claimed ? '已领取' : ready ? '领取' : '进行中') + '</button></div></div>';
      }).join('');
  }

  function renderSocial(box, st) {
    var tabs = '<div class="bb-eco-tabs"><button type="button" data-stab="friends" class="' + (socialTab === 'friends' ? 'on' : '') + '">好友与动态</button>' +
      '<button type="button" data-stab="board" class="' + (socialTab === 'board' ? 'on' : '') + '">统一排行</button></div>';
    if (socialTab === 'friends') {
      var frHtml = (st.friends || []).map(function (f) {
        var incoming = f.status === 'pending' && f.addressee_id === (A.user && A.user.id);
        var who = f.requester_id === (A.user && A.user.id) ? f.addressee_id : f.requester_id;
        return '<li class="bb-eco-li"><span>' + esc(String(who).slice(0, 12)) + ' · ' + (f.status === 'accepted' ? '已为好友' : incoming ? '待同意' : '已发送') + '</span>' +
          (incoming ? '<span><button type="button" class="bb-eco-btn pri" data-facc="' + f.id + '">同意</button> <button type="button" class="bb-eco-btn" data-fdel="' + f.id + '">拒绝</button></span>' : '') + '</li>';
      }).join('') || '<li class="bb-eco-li"><small>还没有好友，在上方输入好友 ID 添加。</small></li>';
      var acHtml = (st.activity || []).slice(0, 8).map(function (a) {
        return '<li class="bb-eco-li"><small>' + esc(a.label || (gameLabel(a.game) + ' · ' + a.kind)) + '</small></li>';
      }).join('') || '<li class="bb-eco-li"><small>暂无近期动态</small></li>';
      box.innerHTML = tabs +
        '<form class="bb-eco-add" id="bb-eco-fadd"><input type="text" placeholder="好友用户 ID" maxlength="64" required><button type="submit" class="bb-eco-btn pri">添加</button></form>' +
        '<h3>好友列表</h3><ul class="bb-eco-ul">' + frHtml + '</ul>' +
        '<h3>近期动态</h3><ul class="bb-eco-ul">' + acHtml + '</ul>';
    } else {
      var scopes = [['arcade', '总榜'], ['changming', '长明'], ['zhapiville', '扎啤小镇'], ['faceoff', '对枪'], ['bladeshadow', '刃影']];
      var sBar = '<div class="bb-eco-scopes">' + scopes.map(function (s) {
        return '<button type="button" class="bb-eco-pill' + (lbScope === s[0] ? ' on' : '') + '" data-lb="' + s[0] + '">' + s[1] + '</button>';
      }).join('') + '<button type="button" class="bb-eco-pill' + (lbFriends ? ' on' : '') + '" data-lbfr="1">仅好友</button></div>';
      var rows = lbRows.map(function (r, i) {
        return '<li class="bb-eco-li"><span><b>#' + (i + 1) + '</b> ' + esc(r.name || '玩家') + '</span><span>' + esc(r.score || 0) + '</span></li>';
      }).join('') || '<li class="bb-eco-li"><small>暂无排行数据</small></li>';
      box.innerHTML = tabs + sBar + '<ul class="bb-eco-ul">' + rows + '</ul>';
    }
  }

  function renderDrawer() {
    if (!activeDrawer) return;
    var st = E.state();
    var title = doc.getElementById('bb-eco-title');
    var body = doc.getElementById('bb-eco-db');
    if (activeDrawer === 'profile') { title.textContent = '玩家档案与奖励'; renderProfile(body, st); }
    else if (activeDrawer === 'challenges') { title.textContent = '每周跨游戏挑战'; renderChallenges(body, st); }
    else if (activeDrawer === 'social') { title.textContent = '好友与统一排行'; renderSocial(body, st); }
  }

  function openDrawer(name) {
    activeDrawer = name;
    shade.hidden = false;
    renderDrawer();
    if (name === 'social' && socialTab === 'board') fetchBoard();
  }
  function closeDrawer() {
    activeDrawer = '';
    shade.hidden = true;
  }
  function fetchBoard() {
    E.leaderboard(lbScope, lbFriends).then(function (rows) {
      lbRows = rows || [];
      if (activeDrawer === 'social' && socialTab === 'board') renderDrawer();
    });
  }

  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-open]');
    if (b) openDrawer(b.getAttribute('data-open'));
  });
  shade.addEventListener('click', function (e) {
    if (e.target === shade || e.target.closest('[data-close]')) { closeDrawer(); return; }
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
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && activeDrawer) closeDrawer();
  });

  E.on(function () { paintChrome(); renderDrawer(); });
  A.on(function () { paintChrome(); E.load(); });
  paintChrome();
  E.load();
})(typeof window !== 'undefined' ? window : globalThis);
