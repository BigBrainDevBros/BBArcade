/* Live Latest Changelog Widget for Big Brain Arcade Homepage.
 * Fetches fresh changelog/changelog.json on every page load/refresh.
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

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function gameLabel(games, id) {
    for (var i = 0; i < (games || []).length; i++) {
      if (games[i].id === id) return games[i].label;
    }
    return id || 'Platform';
  }

  function contribChips(contributors, names) {
    return (names || []).map(function (name) {
      var info = (contributors && contributors[name]) || { color: '#cbd5e1' };
      return '<span class="bb-cl-chip" style="color:' + esc(info.color) + '">' + esc(name) + '</span>';
    }).join('');
  }

  function renderWidget(el, data) {
    var rel = data && data.releases && data.releases[0];
    if (!rel) return;

    var games = data.games || [];
    var contribs = data.contributors || {};
    var groupedByGame = {};
    var allContribs = {};

    Object.keys(CAT_LABELS).forEach(function (cat) {
      var items = (rel.sections && rel.sections[cat]) || [];
      items.forEach(function (it) {
        var gid = (it.game || rel.game || 'platform').toLowerCase();
        if (!groupedByGame[gid]) groupedByGame[gid] = { counts: {}, items: [] };
        groupedByGame[gid].counts[cat] = (groupedByGame[gid].counts[cat] || 0) + 1;
        groupedByGame[gid].items.push({ category: cat, text: it.text, contributors: it.contributors || [] });
        (it.contributors || []).forEach(function (n) { allContribs[n] = true; });
      });
    });

    var gameSummaryHtml = Object.keys(groupedByGame).map(function (gid) {
      var entry = groupedByGame[gid];
      var pills = Object.keys(entry.counts).map(function (cat) {
        return '<span class="bb-cl-cat-pill ' + esc(cat) + '">' + esc(entry.counts[cat] + ' ' + CAT_LABELS[cat]) + '</span>';
      }).join('');
      var topItems = entry.items.slice(0, 3).map(function (it) {
        return '<li class="bb-cl-item">' +
          '<span class="bb-cl-item-text">' + esc(it.text) + '</span>' +
          (it.contributors.length ? '<div class="bb-cl-item-contribs">' + contribChips(contribs, it.contributors) + '</div>' : '') +
        '</li>';
      }).join('');
      return '<div class="bb-cl-group">' +
        '<div class="bb-cl-group-head"><span class="bb-cl-game-name">' + esc(gameLabel(games, gid)) + '</span><div class="bb-cl-cat-pills">' + pills + '</div></div>' +
        '<ul class="bb-cl-items">' + topItems + '</ul>' +
      '</div>';
    }).join('');

    var blocks = rel.blocks || [];
    var blocksHtml = blocks.length
      ? '<details class="bb-cl-blocks-mini">' +
          '<summary class="bb-cl-blocks-toggle">Chronological Updates (' + blocks.length + (blocks.length === 1 ? ' block' : ' blocks') + ')</summary>' +
          '<div class="bb-cl-blocks-list">' +
            blocks.map(function (blk) {
              var ts = esc(blk.date || rel.date) + (blk.time ? ' &middot; ' + esc(blk.time) : '');
              return '<div class="bb-cl-block-mini">' +
                '<div class="bb-cl-block-head">' +
                  '<span class="bb-cl-block-title">' + esc(blk.title) + '</span>' +
                  '<span class="bb-cl-block-time">' + ts + '</span>' +
                '</div>' +
                '<ul class="bb-cl-items">' +
                  (blk.items || []).map(function (it) {
                    return '<li class="bb-cl-item">' +
                      '<span class="bb-cl-item-text">' + esc(it.text) + '</span>' +
                      ((it.contributors || []).length ? '<div class="bb-cl-item-contribs">' + contribChips(contribs, it.contributors) + '</div>' : '') +
                    '</li>';
                  }).join('') +
                '</ul>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</details>'
      : '';

    var testBadge = rel.isTest ? '<span class="bb-cl-test-badge">Test Release</span>' : '';
    var footerContribs = contribChips(contribs, Object.keys(allContribs));

    el.innerHTML =
      '<div class="bb-cl-card' + (rel.isTest ? ' is-test' : '') + '">' +
        '<div class="bb-cl-head">' +
          '<div class="bb-cl-meta">' +
            '<span class="bb-cl-eyebrow">Latest Release</span>' +
            '<span class="bb-cl-ver">' + esc(rel.version) + '</span>' +
            '<time class="bb-cl-date">' + esc(rel.date) + '</time>' +
            testBadge +
          '</div>' +
          '<a class="bb-cl-btn" href="changelog/">Changelog</a>' +
        '</div>' +
        '<h3 class="bb-cl-title">' + esc(rel.title) + '</h3>' +
        (rel.summary ? '<p class="bb-cl-summary">' + esc(rel.summary) + '</p>' : '') +
        '<div class="bb-cl-groups">' + gameSummaryHtml + '</div>' +
        blocksHtml +
        '<div class="bb-cl-foot">' +
          '<div class="bb-cl-contribs">' + footerContribs + '</div>' +
          '<a class="bb-cl-more" href="changelog/">Browse Full Release History &rarr;</a>' +
        '</div>' +
      '</div>';
  }

  function init() {
    var el = document.getElementById('bb-latest-cl');
    if (!el) return;
    el.innerHTML =
      '<div class="bb-cl-card bb-cl-loading">' +
        '<div class="bb-cl-head">' +
          '<div class="bb-cl-meta"><span class="bb-cl-eyebrow">Latest Release</span></div>' +
          '<a class="bb-cl-btn" href="changelog/">Changelog</a>' +
        '</div>' +
        '<p class="bb-cl-summary">Loading latest release notes...</p>' +
      '</div>';

    fetch('changelog/changelog.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) { renderWidget(el, data); })
      .catch(function () {
        el.innerHTML =
          '<div class="bb-cl-card">' +
            '<div class="bb-cl-head">' +
              '<div class="bb-cl-meta"><span class="bb-cl-eyebrow">Changelog</span></div>' +
              '<a class="bb-cl-btn" href="changelog/">Changelog</a>' +
            '</div>' +
            '<p class="bb-cl-summary">Open the changelog to browse recent updates.</p>' +
          '</div>';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
