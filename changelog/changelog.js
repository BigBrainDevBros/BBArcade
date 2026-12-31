/* Unified Changelog Renderer for Big Brain Arcade.
 * Supports hierarchical major releases, consolidated game/category summaries,
 * and collapsible chronological update blocks.
 * Author: AMFI-Disable (changelog infrastructure).
 */
(function () {
  'use strict';

  var CAT_LABELS = {
    features: 'New Features',
    improvements: 'Improvements',
    fixes: 'Bug Fixes',
    technical: 'Technical Changes'
  };

  var state = { game: 'all', cat: 'all', q: '', data: null };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function gameLabel(id) {
    var d = state.data;
    if (!d || !d.games) return id || 'Platform';
    for (var i = 0; i < d.games.length; i++) {
      if (d.games[i].id === id) return d.games[i].label;
    }
    return id || 'Platform';
  }

  function initialGame() {
    try {
      var g = new URLSearchParams(location.search).get('game');
      if (g) return g.toLowerCase();
    } catch (e) {}
    return 'all';
  }

  function contribChips(names) {
    var d = state.data;
    return (names || []).map(function (name) {
      var info = (d.contributors && d.contributors[name]) || { color: '#cbd5e1' };
      return '<span class="cl-chip" style="color:' + esc(info.color) + '">' + esc(name) + '</span>';
    }).join('');
  }

  function matchesSearch(it, rel, blockTitle) {
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return (it.text || '').toLowerCase().indexOf(q) >= 0 ||
      (rel.title || '').toLowerCase().indexOf(q) >= 0 ||
      (rel.summary || '').toLowerCase().indexOf(q) >= 0 ||
      (blockTitle || '').toLowerCase().indexOf(q) >= 0 ||
      (it.game || '').toLowerCase().indexOf(q) >= 0 ||
      (it.contributors || []).join(' ').toLowerCase().indexOf(q) >= 0;
  }

  function matchesGame(itemGame, relGame) {
    if (state.game === 'all') return true;
    var g = (itemGame || relGame || 'platform').toLowerCase();
    return g === state.game;
  }

  function renderFilters() {
    var d = state.data;
    var gEl = document.getElementById('cl-games');
    gEl.innerHTML = d.games.map(function (g) {
      return '<button type="button" class="cl-pill' + (state.game === g.id ? ' on' : '') + '" data-game="' + esc(g.id) + '">' + esc(g.label) + '</button>';
    }).join('');
    gEl.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.game = b.dataset.game;
        try {
          var url = new URL(location.href);
          if (state.game === 'all') url.searchParams.delete('game');
          else url.searchParams.set('game', state.game);
          history.replaceState(null, '', url.toString());
        } catch (e) {}
        renderFilters();
        renderReleases();
      });
    });

    var cEl = document.getElementById('cl-cats');
    var cats = [['all', 'All']].concat(Object.keys(CAT_LABELS).map(function (k) { return [k, CAT_LABELS[k]]; }));
    cEl.innerHTML = cats.map(function (pair) {
      return '<button type="button" class="cl-cat-btn' + (state.cat === pair[0] ? ' on' : '') + '" data-cat="' + esc(pair[0]) + '">' + esc(pair[1]) + '</button>';
    }).join('');
    cEl.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cat = b.dataset.cat;
        renderFilters();
        renderReleases();
      });
    });
  }

  function renderReleases() {
    var d = state.data;
    var out = [];
    d.releases.forEach(function (rel, idx) {
      var affectedGames = {};
      var secHtml = [];

      Object.keys(CAT_LABELS).forEach(function (cat) {
        if (state.cat !== 'all' && state.cat !== cat) return;
        var items = (rel.sections && rel.sections[cat]) || [];
        var filtered = items.filter(function (it) {
          return matchesGame(it.game, rel.game) && matchesSearch(it, rel, '');
        });
        if (!filtered.length) return;
        var li = filtered.map(function (it) {
          var gId = (it.game || rel.game || 'platform').toLowerCase();
          affectedGames[gId] = true;
          var chips = contribChips(it.contributors);
          return '<li class="cl-item">' +
            '<div class="cl-item-head"><span class="cl-game-tag">' + esc(gameLabel(gId)) + '</span><span>' + esc(it.text) + '</span></div>' +
            (chips ? '<div class="cl-contribs">' + chips + '</div>' : '') +
            '</li>';
        }).join('');
        secHtml.push('<div class="cl-sec"><span class="cl-sec-label ' + esc(cat) + '">' + esc(CAT_LABELS[cat]) + '</span><ul class="cl-items">' + li + '</ul></div>');
      });

      var blocksHtml = [];
      (rel.blocks || []).forEach(function (blk) {
        var bItems = (blk.items || []).filter(function (it) {
          if (state.cat !== 'all' && it.category !== state.cat) return false;
          return matchesGame(it.game || blk.game, rel.game) && matchesSearch(it, rel, blk.title);
        });
        if (!bItems.length) return;
        var gId = (blk.game || rel.game || 'platform').toLowerCase();
        var li = bItems.map(function (it) {
          var ig = (it.game || blk.game || rel.game || 'platform').toLowerCase();
          affectedGames[ig] = true;
          var chips = contribChips(it.contributors);
          return '<li class="cl-item">' +
            '<div class="cl-item-head">' +
              '<span class="cl-cat-mini ' + esc(it.category || 'technical') + '">' + esc(CAT_LABELS[it.category] || 'Update') + '</span>' +
              '<span class="cl-game-tag">' + esc(gameLabel(ig)) + '</span>' +
              '<span>' + esc(it.text) + '</span>' +
            '</div>' +
            (chips ? '<div class="cl-contribs">' + chips + '</div>' : '') +
            '</li>';
        }).join('');
        var ts = esc(blk.date || rel.date) + (blk.time ? ' &middot; ' + esc(blk.time) : '');
        blocksHtml.push(
          '<div class="cl-block">' +
            '<div class="cl-block-head">' +
              '<span class="cl-block-title">' + esc(blk.title) + '</span>' +
              '<span class="cl-block-time">' + ts + '</span>' +
            '</div>' +
            '<ul class="cl-items">' + li + '</ul>' +
          '</div>'
        );
      });

      if (!secHtml.length && !blocksHtml.length) return;

      var gamePills = Object.keys(affectedGames).map(function (gid) {
        return '<span class="cl-game-pill">' + esc(gameLabel(gid)) + '</span>';
      }).join('');

      var testBadge = rel.isTest ? '<span class="cl-test-badge">Test Release</span>' : '';
      var summaryHtml = rel.summary ? '<p class="cl-summary">' + esc(rel.summary) + '</p>' : '';
      var blocksSection = blocksHtml.length
        ? '<details class="cl-blocks"' + (idx === 0 ? ' open' : '') + '>' +
            '<summary class="cl-blocks-toggle">Chronological Updates (' + blocksHtml.length + (blocksHtml.length === 1 ? ' block' : ' blocks') + ')</summary>' +
            '<div class="cl-blocks-list">' + blocksHtml.join('') + '</div>' +
          '</details>'
        : '';

      out.push(
        '<article class="cl-release' + (rel.isTest ? ' is-test' : '') + '">' +
          '<div class="cl-rail"><span class="cl-ver">' + esc(rel.version) + '</span><time class="cl-date">' + esc(rel.date) + '</time>' + testBadge + '</div>' +
          '<div class="cl-card">' +
            '<h2>' + esc(rel.title) + '</h2>' +
            summaryHtml +
            (gamePills ? '<div class="cl-game-pills">' + gamePills + '</div>' : '') +
            secHtml.join('') +
            blocksSection +
          '</div>' +
        '</article>'
      );
    });
    document.getElementById('cl-list').innerHTML = out.length ? out.join('') : '<p class="cl-empty">No matching release notes found.</p>';
  }

  state.game = initialGame();
  document.getElementById('cl-search').addEventListener('input', function (e) {
    state.q = e.target.value || '';
    renderReleases();
  });

  fetch('changelog.json?t=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      state.data = data;
      renderFilters();
      renderReleases();
    })
    .catch(function () {
      document.getElementById('cl-list').innerHTML = '<p class="cl-empty">Unable to load changelog data.</p>';
    });
})();
