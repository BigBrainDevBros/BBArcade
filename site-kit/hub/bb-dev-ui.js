/* BBArcade Developer Portal UI (Internal QA, Diagnostics & Access Control).
 * Accessible only to verified BigBrainDevBros developers via server-side key verification.
 */
(function () {
  'use strict';

  var backdrop = null;
  var activeTab = 'tests';
  var badge = null;

  function dev() { return window.BB && window.BB.dev; }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.indexOf('on') === 0 && typeof attrs[k] === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        } else if (attrs[k] !== false && attrs[k] != null) {
          node.setAttribute(k, attrs[k] === true ? '' : String(attrs[k]));
        }
      });
    }
    if (Array.isArray(children)) {
      children.forEach(function (c) {
        if (!c) return;
        node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return node;
  }

  function ensureModal() {
    if (backdrop) return backdrop;
    backdrop = el('div', { class: 'bb-dev-backdrop', hidden: true });
    if (window.BB && window.BB.ui && typeof window.BB.ui.wireDismiss === 'function') {
      window.BB.ui.wireDismiss(backdrop, null, close);
    } else {
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop) close();
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && backdrop && !backdrop.hidden) close();
      });
    }
    document.body.appendChild(backdrop);
    return backdrop;
  }

  function close() {
    if (backdrop) backdrop.hidden = true;
  }

  function open() {
    ensureModal();
    backdrop.hidden = false;
    render();
  }

  function renderKeyGate(container) {
    var input = el('input', {
      type: 'password',
      class: 'bb-dev-input',
      placeholder: 'Server-configured developer access key',
      autocomplete: 'off',
      style: 'width:100%'
    });
    var msg = el('div', { class: 'bb-dev-msg', text: 'Requires verified developer membership and the server-side access key.' });
    var btn = el('button', {
      type: 'button',
      class: 'bb-dev-btn pri',
      text: 'Verify Access',
      onClick: async function () {
        btn.disabled = true;
        msg.className = 'bb-dev-msg';
        msg.textContent = 'Verifying...';
        var res = await dev().verifyKey(input.value);
        input.value = '';
        btn.disabled = false;
        if (res && res.authorized) {
          render();
        } else {
          msg.className = 'bb-dev-msg bad';
          msg.textContent = 'Verification failed: ' + ((res && res.error) || 'invalid_credentials');
        }
      }
    });
    container.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'font-weight:600;margin-bottom:8px;', text: 'Developer Verification' }),
      input,
      el('div', { style: 'margin-top:10px;display:flex;gap:8px;justify-content:flex-end;' }, [btn]),
      msg
    ]));
  }

  function renderTestsTab(body) {
    var out = el('div', { class: 'bb-dev-log', text: 'Ready to run diagnostics.' });
    var runBtn = el('button', {
      type: 'button',
      class: 'bb-dev-btn pri',
      text: 'Run Health Checks',
      onClick: async function () {
        var lines = [];
        var ok = function (name, pass, note) {
          lines.push('[' + (pass ? 'PASS' : 'WARN') + '] ' + name + (note ? ' - ' + note : ''));
        };
        var s = dev().getState();
        var env = (window.BB && window.BB.env && typeof window.BB.env.get === 'function') ? window.BB.env.get() : null;
        ok('Auth & Developer Session', s.authorized, 'role=' + (s.role || 'none'));
        ok('Sandbox Isolation', dev().isSandbox() || !s.auto_mode_enabled, 'isolated=' + s.sandbox_isolated);
        ok('Developer Unlock-All', typeof dev().isUnlockAllActive === 'function' && dev().isUnlockAllActive(), s.authorized ? 'active across all 4 games (sandbox-isolated)' : 'inactive');
        ok('Eco SDK Loaded', !!(window.BB && window.BB.eco), window.BB && window.BB.eco ? 'ok' : 'missing');
        ok('Viewport / Safe Area', typeof CSS !== 'undefined' && CSS.supports && CSS.supports('padding-top: env(safe-area-inset-top)'), window.innerWidth + 'x' + window.innerHeight + (env ? ' (' + env.viewport + ')' : ''));
        ok('Input Modality', true, env ? (env.input + (env.standalone ? ' · standalone' : '')) : ((typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ? 'touch' : 'mouse'));
        var targets = [
          { name: 'ZhapiVille', url: 'zhapiville/index.html' },
          { name: 'FaceOff', url: 'faceoff/index.html' },
          { name: 'BladeShadow', url: 'bladeshadow/index.html' },
          { name: 'ChangMing', url: 'changming/index.html' }
        ];
        for (var i = 0; i < targets.length; i++) {
          try {
            var r = await fetch(targets[i].url, { method: 'HEAD' });
            ok(targets[i].name + ' Bundle', r.ok, 'HTTP ' + r.status);
          } catch (e) {
            ok(targets[i].name + ' Bundle', false, 'unreachable');
          }
        }
        out.textContent = lines.join('\n');
        dev().logEvent('qa_health_check', 'hub', { lines: lines.length });
      }
    });
    var diagBox = el('div', { class: 'bb-dev-log' });
    function refreshDiag() {
      var logs = dev().getDiagLogs();
      diagBox.textContent = logs.length
        ? logs.slice(-40).reverse().map(function (x) {
            return x.t + ' [' + x.level.toUpperCase() + '] ' + x.source + ': ' + x.message;
          }).join('\n')
        : 'No errors or diagnostics recorded in this session.';
    }
    refreshDiag();
    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;' }, [
        el('strong', { text: 'Functionality & Bundle Tests' }),
        runBtn
      ]),
      out
    ]));
    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;' }, [
        el('strong', { text: 'Error Logs & Diagnostics' }),
        el('div', { style: 'display:flex;gap:6px;' }, [
          el('button', { type: 'button', class: 'bb-dev-btn', text: 'Refresh', onClick: refreshDiag }),
          el('button', { type: 'button', class: 'bb-dev-btn', text: 'Clear', onClick: function () { dev().clearDiagLogs(); refreshDiag(); } })
        ])
      ]),
      diagBox
    ]));
  }

  function renderAutoTab(body) {
    var s = dev().getState();
    var msg = el('div', { class: 'bb-dev-msg', text: dev().isSandbox()
      ? 'Sandbox Mode is active: AUTO progress stays in this tab\'s temporary save. Exit Sandbox to run AUTO directly on your real save.'
      : 'AUTO Mode operates directly on your active save and persists legitimate gameplay progress.' });
    var games = Object.assign({}, s.auto_games);
    var master = s.auto_mode_enabled;
    var mult = s.speed_multiplier || 1;

    var masterBtn = el('button', {
      type: 'button',
      class: 'bb-dev-btn' + (master ? ' pri' : ''),
      text: master ? 'Enabled' : 'Disabled',
      onClick: async function () {
        master = !master;
        await save();
      }
    });

    var multInput = el('input', {
      type: 'number',
      min: 1,
      max: 500,
      value: mult,
      class: 'bb-dev-input',
      style: 'width:96px'
    });

    async function save() {
      msg.className = 'bb-dev-msg';
      msg.textContent = 'Applying...';
      try {
        await dev().updateSettings({
          auto_mode_enabled: master,
          auto_games: games,
          speed_multiplier: Math.max(1, Math.min(500, parseInt(multInput.value, 10) || 1))
        });
        render();
      } catch (e) {
        msg.className = 'bb-dev-msg bad';
        msg.textContent = 'Save failed: ' + e.message;
      }
    }

    var gameRows = [
      { id: 'zhapiville', label: 'ZhapiVille (farming, foraging, XP scaling)' },
      { id: 'bladeshadow', label: 'BladeShadow (AI combat testing)' },
      { id: 'faceoff', label: 'FaceOff (tactical combat & movement)' },
      { id: 'changming', label: 'ChangMing (optimal card sequencing)' }
    ].map(function (g) {
      return el('div', { class: 'bb-dev-row' }, [
        el('span', { text: g.label, style: 'font-size:13px;' }),
        el('button', {
          type: 'button',
          class: 'bb-dev-btn' + (games[g.id] ? ' pri' : ''),
          text: games[g.id] ? 'On' : 'Off',
          onClick: function () { games[g.id] = !games[g.id]; save(); }
        })
      ]);
    });

    var presets = [1, 10, 50, 100, 500].map(function (v) {
      return el('button', {
        type: 'button',
        class: 'bb-dev-btn' + (mult === v ? ' pri' : ''),
        text: v + 'x',
        onClick: function () { multInput.value = String(v); save(); }
      });
    });

    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { class: 'bb-dev-row' }, [
        el('div', {}, [
          el('strong', { text: 'Master Auto Mode' }),
          el('div', { class: 'bb-dev-sub', text: 'Shows the native Auto Mode button inside enabled games.' })
        ]),
        masterBtn
      ]),
      el('div', { class: 'bb-dev-row' }, [
        el('span', { text: 'Sandbox Isolation', style: 'font-size:13px;' }),
        el('span', { class: 'bb-dev-pill', text: s.sandbox_isolated ? 'Isolated' : 'Standard' })
      ])
    ]));

    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'font-weight:600;margin-bottom:6px;', text: 'Per-Game Auto Mode' })
    ].concat(gameRows)));

    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'font-weight:600;margin-bottom:8px;', text: 'ZhapiVille XP Multiplier (1x - 500x)' }),
      el('div', { class: 'bb-dev-chips', style: 'margin-bottom:10px;' }, presets),
      el('div', { style: 'display:flex;gap:8px;align-items:center;' }, [
        multInput,
        el('button', { type: 'button', class: 'bb-dev-btn pri', text: 'Apply', onClick: save })
      ]),
      msg
    ]));
  }

  function renderGrantsTab(body) {
    var target = el('input', { type: 'text', class: 'bb-dev-input', placeholder: 'Target dev username (blank = self)' });
    var game = el('select', { class: 'bb-dev-select' }, [
      el('option', { value: 'zhapiville', text: 'ZhapiVille' }),
      el('option', { value: 'bladeshadow', text: 'BladeShadow' }),
      el('option', { value: 'faceoff', text: 'FaceOff' }),
      el('option', { value: 'changming', text: 'ChangMing' }),
      el('option', { value: 'hub', text: 'BBArcade Hub' })
    ]);
    var kind = el('select', { class: 'bb-dev-select' }, [
      el('option', { value: 'xp', text: 'XP' }),
      el('option', { value: 'coins', text: 'Coins' }),
      el('option', { value: 'gems', text: 'Gems' }),
      el('option', { value: 'item', text: 'Item' }),
      el('option', { value: 'energy', text: 'Energy' })
    ]);
    var amount = el('input', { type: 'number', min: 1, max: 1000000, value: 100, class: 'bb-dev-input' });
    var item = el('input', { type: 'text', class: 'bb-dev-input', placeholder: 'Item ID (optional)' });
    var msg = el('div', { class: 'bb-dev-msg', text: 'Grants are restricted server-side to authorised developer test accounts.' });
    var btn = el('button', {
      type: 'button',
      class: 'bb-dev-btn pri',
      text: 'Issue Test Grant',
      onClick: async function () {
        btn.disabled = true;
        msg.className = 'bb-dev-msg';
        msg.textContent = 'Submitting...';
        try {
          var res = await dev().grant({
            target_username: target.value.trim(),
            game: game.value,
            kind: kind.value,
            amount: parseInt(amount.value, 10) || 1,
            item: item.value.trim()
          });
          msg.className = 'bb-dev-msg ok';
          msg.textContent = 'Issued sandbox grant: ' + JSON.stringify(res && res.grant);
        } catch (e) {
          msg.className = 'bb-dev-msg bad';
          msg.textContent = 'Rejected: ' + e.message;
        } finally {
          btn.disabled = false;
        }
      }
    });

    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'font-weight:600;margin-bottom:10px;', text: 'Sandbox Test Grants' }),
      el('div', { class: 'bb-dev-grid' }, [target, game, kind, amount, item]),
      el('div', { style: 'margin-top:12px;' }, [btn]),
      msg
    ]));
  }

  function renderPermsTab(body) {
    var rosterBox = el('div', { class: 'bb-dev-log', text: 'Loading roster...' });
    var auditBox = el('div', { class: 'bb-dev-log', text: 'Loading audit logs...' });
    var userIn = el('input', { type: 'text', class: 'bb-dev-input', placeholder: 'Username or UUID' });
    var roleSel = el('select', { class: 'bb-dev-select' }, [
      el('option', { value: 'developer', text: 'developer' }),
      el('option', { value: 'qa', text: 'qa' }),
      el('option', { value: 'owner', text: 'owner' })
    ]);
    var msg = el('div', { class: 'bb-dev-msg' });

    async function load() {
      try {
        var rows = await dev().listDevelopers();
        rosterBox.textContent = rows.map(function (r) {
          return r.username + ' | ' + r.role + ' | enabled=' + r.enabled + ' | auto=' + r.auto_mode_enabled + ' | xp=' + r.xp_multiplier + 'x | sandbox=' + r.sandbox_isolated;
        }).join('\n') || 'No developers found.';
      } catch (e) {
        rosterBox.textContent = 'Error: ' + e.message;
      }
      try {
        var logs = await dev().listAuditLogs(40);
        auditBox.textContent = logs.map(function (l) {
          return l.created_at + ' | ' + l.actor_name + ' | ' + l.action + ' (' + l.game + ') ' + JSON.stringify(l.detail);
        }).join('\n') || 'No audit events.';
      } catch (e) {
        auditBox.textContent = 'Error: ' + e.message;
      }
    }

    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'font-weight:600;margin-bottom:8px;', text: 'Developer Roster' }),
      rosterBox,
      dev().getState().role === 'owner' ? el('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;' }, [
        userIn,
        roleSel,
        el('button', {
          type: 'button',
          class: 'bb-dev-btn pri',
          text: 'Grant/Update',
          onClick: async function () {
            try {
              await dev().setDeveloper(userIn.value.trim(), roleSel.value, true);
              msg.className = 'bb-dev-msg ok';
              msg.textContent = 'Updated developer role.';
              load();
            } catch (e) {
              msg.className = 'bb-dev-msg bad';
              msg.textContent = e.message;
            }
          }
        })
      ]) : null,
      msg
    ]));

    body.appendChild(el('div', { class: 'bb-dev-card' }, [
      el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;' }, [
        el('strong', { text: 'Private Audit Logs' }),
        el('button', { type: 'button', class: 'bb-dev-btn', text: 'Refresh', onClick: load })
      ]),
      auditBox
    ]));
    load();
  }

  function render() {
    if (!backdrop || !dev()) return;
    backdrop.innerHTML = '';
    var s = dev().getState();
    var body = el('div', { class: 'bb-dev-body' });

    var modal = el('div', { class: 'bb-dev-modal', 'data-bb-dismissible': '1' }, [
      el('div', { class: 'bb-dev-hd' }, [
        el('div', {}, [
          el('h2', { text: 'Developer Portal' }),
          el('div', { class: 'bb-dev-sub', text: s.authorized ? (s.privileged ? 'Privileged Mode · Internal QA & Diagnostics' : 'Sandbox Testing Mode · Isolated from Live Economy') : 'Internal BigBrainDevBros Tooling' })
        ]),
        el('div', { style: 'display:flex;gap:6px;align-items:center;' }, [
          s.authorized ? el('button', { type: 'button', class: 'bb-dev-btn', text: 'Revoke', onClick: function () { dev().revoke(); close(); } }) : null,
          el('button', { type: 'button', class: 'bb-dev-close', 'aria-label': 'Close', text: '×', onClick: close })
        ])
      ])
    ]);

    if (!s.authorized) {
      renderKeyGate(body);
    } else {
      var tabs = el('div', { class: 'bb-dev-tabs' }, [
        { id: 'tests', label: 'QA Tests & Logs' },
        { id: 'auto', label: 'Auto Mode' },
        { id: 'grants', label: 'Test Grants' },
        { id: 'perms', label: 'Permissions & Audit' }
      ].map(function (t) {
        return el('button', {
          type: 'button',
          class: 'bb-dev-tab' + (activeTab === t.id ? ' on' : ''),
          text: t.label,
          onClick: function () { activeTab = t.id; render(); }
        });
      }));
      modal.appendChild(tabs);
      if (activeTab === 'tests') renderTestsTab(body);
      else if (activeTab === 'auto') renderAutoTab(body);
      else if (activeTab === 'grants') renderGrantsTab(body);
      else renderPermsTab(body);
    }

    modal.appendChild(body);
    backdrop.appendChild(modal);
  }

  function syncBadge() {
    if (badge && badge.parentNode) { badge.parentNode.removeChild(badge); badge = null; }
  }

  window.BB = window.BB || {};
  window.BB.devUI = { open: open, close: close };

  if (dev()) {
    dev().onChange(function () {
      syncBadge();
      if (backdrop && !backdrop.hidden) render();
    });
  }
  document.addEventListener('DOMContentLoaded', syncBadge);
})();
