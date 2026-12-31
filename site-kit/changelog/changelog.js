/* Unified Changelog Renderer for Big Brain Arcade.
 * Author: Even (changelog infrastructure).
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

  function initialGame() {
    try {
      var g = new URLSearchParams(location.search).get('game');
      if (g) return g.toLowerCase();
    } catch (e) {}
    return 'all';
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
    var q = state.q.trim().toLowerCase();
    var out = [];
    d.releases.forEach(function (rel) {
      if (state.game !== 'all' && rel.game !== state.game && rel.game !== 'platform') return;
      var secHtml = [];
      Object.keys(CAT_LABELS).forEach(function (cat) {
        if (state.cat !== 'all' && state.cat !== cat) return;
        var items = (rel.sections && rel.sections[cat]) || [];
        var filtered = items.filter(function (it) {
          if (!q) return true;
          return (it.text || '').toLowerCase().indexOf(q) >= 0 ||
            (rel.title || '').toLowerCase().indexOf(q) >= 0 ||
            (it.contributors || []).join(' ').toLowerCase().indexOf(q) >= 0;
        });
        if (!filtered.length) return;
        var li = filtered.map(function (it) {
          var chips = (it.contributors || []).map(function (name) {
            var info = d.contributors[name] || { color: '#cbd5e1' };
            return '<span class="cl-chip" style="color:' + esc(info.color) + '">' + esc(name) + '</span>';
          }).join('');
          return '<li class="cl-item"><span>' + esc(it.text) + '</span>' + (chips ? '<div class="cl-contribs">' + chips + '</div>' : '') + '</li>';
        }).join('');
        secHtml.push('<div class="cl-sec"><span class="cl-sec-label ' + esc(cat) + '">' + esc(CAT_LABELS[cat]) + '</span><ul class="cl-items">' + li + '</ul></div>');
      });
      if (!secHtml.length) return;
      out.push(
        '<article class="cl-release">' +
          '<div class="cl-rail"><span class="cl-ver">' + esc(rel.version) + '</span><time class="cl-date">' + esc(rel.date) + '</time></div>' +
          '<div class="cl-card"><h2>' + esc(rel.title) + '</h2>' + secHtml.join('') + '</div>' +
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

  fetch('changelog.json')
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
