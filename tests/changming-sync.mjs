import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gameDir = path.join(root, 'games', 'changming');
const kitDir = path.join(root, 'site-kit', 'changming');
let passed = 0;

function check(name, fn) {
  fn();
  passed++;
  console.log('  OK:', name);
}

check('all ChangMing JS files pass node --check', () => {
  for (const dir of [gameDir, kitDir]) {
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.js')) execFileSync(process.execPath, ['--check', path.join(dir, f)]);
    }
  }
});

check('site-kit/changming stays in sync with games/changming', () => {
  for (const f of ['account-ui.js', 'cloud-bb.js', 'gate.css', 'gate.js', 'net-bb.js', 'race-bb.js']) {
    const a = fs.readFileSync(path.join(kitDir, f), 'utf8');
    const b = fs.readFileSync(path.join(gameDir, f), 'utf8');
    assert.equal(a, b, `${f} differs between site-kit/changming and games/changming`);
  }
});

check('24-character username consistency across schema.sql, hall.js, cloud-bb.js, account-ui.js', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase', 'schema.sql'), 'utf8');
  assert.ok(sql.includes('char_length(name) <= 24'), 'schema.sql should allow 24-char names');
  const hall = fs.readFileSync(path.join(gameDir, 'hall.js'), 'utf8');
  assert.ok(hall.includes('id="pf-name" maxlength="24"'), 'hall.js #pf-name should allow 24 chars');
  const cloud = fs.readFileSync(path.join(kitDir, 'cloud-bb.js'), 'utf8');
  assert.ok(cloud.includes('.slice(0, 24)'), 'cloud-bb.js should slice names to 24 chars');
});

check('main.js has standalone fallback and BB.eco play hook', () => {
  const main = fs.readFileSync(path.join(gameDir, 'main.js'), 'utf8');
  assert.ok(main.includes("BB.auth.status !== 'off'"), 'main.js should guard CM.gate() on active BB.auth');
  assert.ok(main.includes("BB.eco.report('changming', 'play', 1)"), 'main.js should report play to BB.eco');
});

check('net-bb.js reports run/daily to BB.eco', () => {
  const net = fs.readFileSync(path.join(kitDir, 'net-bb.js'), 'utf8');
  assert.ok(net.includes("BB.eco.report('changming', N.profile.daily ? 'daily' : 'run', 1)"));
});

check('account-ui.js displays Arcade Level badge and context-aware home link', () => {
  const ui = fs.readFileSync(path.join(kitDir, 'account-ui.js'), 'utf8');
  assert.ok(ui.includes('pf-lv'), 'account-ui.js should render .pf-lv badge');
  assert.ok(ui.includes('https://bbarcade.fun/changming/'), 'account-ui.js should fall back to standalone portal URL');
});

check('accessibility focus-visible rules present in base.css and gate.css', () => {
  assert.ok(fs.readFileSync(path.join(gameDir, 'base.css'), 'utf8').includes(':focus-visible'));
  assert.ok(fs.readFileSync(path.join(kitDir, 'gate.css'), 'utf8').includes(':focus-visible'));
});

console.log(`\n${passed} passed, 0 failed`);
