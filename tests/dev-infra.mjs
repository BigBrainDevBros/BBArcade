#!/usr/bin/env node
/* Verification test for BBArcade diagnostics, triage automation, and unified changelog.
 * Automatically discovered and run by tests/ci.mjs.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  parseIssuePayload,
  computeLabels,
  findDuplicate,
  findRegression,
  findPossibleDuplicate,
  resolveTargetRepo as resolveTriageRepo,
  selectTriagePlan,
  buildDuplicateComment,
  buildTriageComment
} from '../tools/triage-issue.mjs';
import {
  isAllowedOrigin,
  scrubServer,
  validateFeedbackPayload,
  checkRateLimit,
  evaluateCrashThreshold,
  resolveTargetRepo as resolveRelayRepo
} from '../worker/feedback-relay/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const SITE = process.argv[2] ? path.resolve(process.argv[2]) : null;

// 1. Test bb-diag.js privacy scrubbing & deterministic fingerprinting
const diagSrc = fs.readFileSync(path.join(ROOT, 'site-kit', 'bb-diag.js'), 'utf8');
const sandbox = {
  globalThis: null,
  location: { pathname: '/changming/' },
  localStorage: { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = v; } },
  URLSearchParams
};
sandbox.globalThis = sandbox;
vm.runInNewContext(diagSrc, sandbox);
const diag = sandbox.BB.diag;
assert.equal(diag.detectGame('/zhapiville/'), 'zhapiville');
assert.equal(diag.detectGame('/faceoff/'), 'faceoff');
assert.equal(diag.detectGame('/bladeshadow/'), 'bladeshadow');
assert.equal(diag.detectGame('/changming/'), 'changming');
assert.equal(diag.detectGame('/'), 'platform');

const scrubbed = diag.scrub('Email alice@example.com token=secret123 BB_DEV_KEY=abc123 /Users/alice/app.js');
assert(!scrubbed.includes('alice@example.com'), 'email not scrubbed');
assert(!scrubbed.includes('secret123'), 'token not scrubbed');
assert(!scrubbed.includes('abc123'), 'BB_DEV_KEY not scrubbed');
assert(!scrubbed.includes('/Users/alice'), 'home path not scrubbed');

const e1 = diag.report({ kind: 'error', component: 'combat', message: 'Null card 12' });
const e2 = diag.report({ kind: 'error', component: 'combat', message: 'Null card 99' });
assert.equal(e1.fingerprint, e2.fingerprint, 'Fingerprints should deduplicate numeric variance');
assert.equal(diag.list('changming')[0].count, 2, 'Deduplicated entry should increment count');

// 2. Test triage-issue.mjs pure helpers
const body = '<!-- bb-triage-meta {"game":"faceoff","type":"bug","severity":"high","component":"hud","version":"v1.0.0","fingerprint":"abcdef1234","count":3} -->\nCrash on mobile';
const meta = parseIssuePayload('[faceoff] HUD crash', body);
assert.equal(meta.game, 'faceoff');
assert.equal(meta.severity, 'high');
assert.equal(meta.fingerprint, 'abcdef1234');
const labels = computeLabels(meta);
assert(labels.includes('game:faceoff') && labels.includes('priority:p1'));
const dup = findDuplicate(meta, [{ number: 10, title: 'Old crash', body: 'Fingerprint: `abcdef1234`' }], 11);
assert.equal(dup.number, 10);
assert(buildDuplicateComment(meta, 11).includes('#11'));
const plan = selectTriagePlan(meta);
assert.equal(plan.trackerTitle, '[Tracker] FaceOff Issues');
assert(plan.recommendedAgents.some((a) => a.includes('Copilot')));
assert(plan.routingLabels.includes('copilot-candidate'), 'Bug should get copilot-candidate routing label');
assert(Array.isArray(plan.assignees) && plan.assignees.includes('AMFI-Quiet'), 'Plan should assign AMFI-Quiet');
const reg = findRegression(meta, [{ number: 5, title: 'Old crash', body: 'Fingerprint: `abcdef1234`', closed_at: new Date().toISOString() }], 11);
assert.equal(reg.number, 5, 'findRegression should match recently closed issue with same fingerprint');
const tc = buildTriageComment(meta, { number: 1 }, plan, reg);
assert(tc.includes('<!-- bb-triage-comment -->'), 'Triage comment must include idempotent marker');
assert(tc.includes('Regression of: #5'), 'Triage comment must note regression reference');

// 2b. Test Cloudflare Worker feedback relay helpers
assert.equal(isAllowedOrigin('https://bbarcade.fun'), true);
assert.equal(isAllowedOrigin('https://evil.example'), false);
const srvScrub = scrubServer('Bearer abcdefghijklmnop test@example.com token=xyz123');
assert(!srvScrub.includes('test@example.com') && !srvScrub.includes('xyz123'), 'Server scrub must redact secrets');
assert.equal(validateFeedbackPayload({ game: 'faceoff', type: 'bug', severity: 'high', title: 'Test', website: 'spam' }).ok, false, 'Honeypot must reject spam');
assert.equal(validateFeedbackPayload({ game: 'faceoff', type: 'bug', severity: 'high', title: 'HUD overlap', body: 'Details' }).ok, true);
const rlMap = new Map();
for (let i = 0; i < 5; i++) assert.equal(checkRateLimit(rlMap, '1.2.3.4', 1000, 5, 60000), true);
assert.equal(checkRateLimit(rlMap, '1.2.3.4', 1000, 5, 60000), false, 'Rate limiter must block 6th request');
const cStore = new Map();
assert.equal(evaluateCrashThreshold(cStore, { fingerprint: 'deadbeef01', sessionId: 's1', severity: 'high' }, 3).shouldCreate, false);
assert.equal(evaluateCrashThreshold(cStore, { fingerprint: 'deadbeef01', sessionId: 's2', severity: 'high' }, 3).shouldCreate, false);
assert.equal(evaluateCrashThreshold(cStore, { fingerprint: 'deadbeef01', sessionId: 's3', severity: 'high' }, 3).shouldCreate, true);
assert.equal(evaluateCrashThreshold(cStore, { fingerprint: 'deadbeef01', sessionId: 's4', severity: 'high' }, 3).shouldCreate, false, 'Already opened crash must not re-open');

// 2c. Test Phase 3 cross-repo routing & fuzzy duplicate detection
assert.equal(resolveRelayRepo('faceoff'), 'BigBrainDevBros/FaceOff');
assert.equal(resolveRelayRepo('bladeshadow'), 'BigBrainDevBros/BladeShadow');
assert.equal(resolveRelayRepo('zhapiville'), 'BigBrainDevBros/BBArcade');
assert.equal(resolveTriageRepo('faceoff'), 'BigBrainDevBros/FaceOff');
assert.equal(resolveTriageRepo('bladeshadow'), 'BigBrainDevBros/BladeShadow');
const fuzzMatch = findPossibleDuplicate(
  { game: 'faceoff', type: 'bug' },
  'FaceOff 3v3 camera arrow key stuck',
  'Pressing left or right arrow key stays stuck on dead player',
  [
    { number: 42, title: 'FaceOff 3v3 camera arrow key stuck', body: 'Pressing left or right arrow key stays stuck on dead player', labels: ['game:faceoff'] },
    { number: 43, title: 'Zhapiville shop button alignment', body: 'Shop button wraps on phone', labels: ['game:zhapiville'] }
  ],
  99
);
assert(fuzzMatch && fuzzMatch.issue.number === 42 && fuzzMatch.score >= 0.72, 'Fuzzy duplicate matcher should catch near-identical free-text report');
const tcFull = buildTriageComment(meta, { number: 1 }, plan, reg, fuzzMatch);
assert(tcFull.includes('Target Repository: `BigBrainDevBros/FaceOff`'), 'Triage comment must include target repository');
assert(tcFull.includes('Possible Duplicate: #42'), 'Triage comment must include fuzzy duplicate hint');

// 3. Test changelog.json schema, v1.0.0 baseline & GitHub username attribution
const cl = JSON.parse(fs.readFileSync(path.join(ROOT, 'site-kit', 'changelog', 'changelog.json'), 'utf8'));
assert.equal(cl.meta.infrastructureAuthor, 'AMFI-Disable');
assert.equal(cl.meta.baselineVersion, 'v1.0.0');
assert(cl.contributors['AMFI-Disable'] && cl.contributors['AMFI-Disable'].color, 'AMFI-Disable contributor color missing');
assert(cl.contributors['LuffyXing55'] && cl.contributors['LuffyXing55'].color, 'LuffyXing55 contributor color missing');
assert(!cl.contributors.Even && !cl.contributors.Luffy, 'Personal names should be replaced with GitHub usernames');
assert(Array.isArray(cl.releases) && cl.releases.length >= 2);
assert.equal(cl.releases[0].version, 'v1.2.0', 'Top release should be v1.2.0');
const seenDates = new Set();
for (const rel of cl.releases) {
  assert(/^v\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(rel.version), `Invalid version: ${rel.version}`);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(rel.date), `Invalid date: ${rel.date}`);
  assert(!seenDates.has(rel.date), `Duplicate release date found (max 1 version per day): ${rel.date}`);
  seenDates.add(rel.date);
  assert(typeof rel.summary === 'string' && rel.summary.length > 0, `Missing summary for ${rel.version}`);
  assert(Array.isArray(rel.blocks) && rel.blocks.length >= 1, `Missing blocks for ${rel.version}`);
  for (const items of Object.values(rel.sections || {})) {
    for (const it of items) {
      for (const c of (it.contributors || [])) {
        assert(cl.contributors[c], `Unknown contributor in sections: ${c}`);
      }
    }
  }
  for (const blk of rel.blocks) {
    assert(blk.date && blk.title && Array.isArray(blk.items) && blk.items.length >= 1, `Invalid block in ${rel.version}`);
    for (const it of blk.items) {
      for (const c of (it.contributors || [])) {
        assert(cl.contributors[c], `Unknown contributor in block ${blk.id}: ${c}`);
      }
    }
  }
}

// 3b. Test bb-core.js reactive env, prefs mirroring & shell helpers
const coreSrc = fs.readFileSync(path.join(ROOT, 'site-kit', 'bb-core.js'), 'utf8');
const coreStore = new Map();
const coreSandbox = {
  globalThis: null,
  innerWidth: 390,
  location: { hostname: 'bbarcade.fun', pathname: '/faceoff/', search: '', protocol: 'https:' },
  localStorage: { getItem: (k) => coreStore.get(k) || null, setItem: (k, v) => coreStore.set(k, String(v)), removeItem: (k) => coreStore.delete(k) },
  sessionStorage: { getItem: () => null, setItem: () => {} },
  matchMedia: (q) => ({ matches: q.includes('pointer: coarse') }),
  URLSearchParams,
  CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o && o.detail; } }
};
coreSandbox.globalThis = coreSandbox;
vm.runInNewContext(coreSrc, coreSandbox);
assert.equal(coreSandbox.BB.env.get().viewport, 'compact');
assert.equal(coreSandbox.BB.env.isTouch(), true);
coreSandbox.BB.prefs.set('lang', 'en');
assert.equal(coreStore.get('renying-lang'), 'en', 'BB.prefs lang must mirror to renying-lang');
assert.equal(JSON.parse(coreStore.get('faceoff.settings.v1')).lang, 'en', 'BB.prefs lang must mirror to faceoff.settings.v1');
assert.equal(coreSandbox.BB.shell.isOnArcade(), true);

// 4. Built-site integration checks (when SITE arg provided)
if (SITE) {
  for (const f of ['bb/bb-tokens.css', 'bb/bb-ui.css', 'bb/bb-core.js', 'bb/bb-ui.js', 'bb/bb-diag.js', 'bb/bb-feedback.js', 'bb/bb-feedback.css', 'bb/bb-changelog-home.js', 'bb/bb-changelog-home.css', 'changelog/index.html', 'changelog/changelog.json']) {
    assert(fs.existsSync(path.join(SITE, f)), `Missing built file: ${f}`);
  }
  const hubHtml = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  assert(hubHtml.includes('bb-tokens.css') && hubHtml.includes('bb-ui.css') && hubHtml.includes('bb-core.js') && hubHtml.includes('bb-ui.js'), 'index.html missing shared shell assets');
  assert(hubHtml.includes('bb-changelog-home.js'), 'index.html missing bb-changelog-home.js');
  assert(hubHtml.includes('bb-site-footer'), 'index.html missing bb-site-footer section');
  assert(/Big Brain Arcade v\d+\.\d+\.\d+/.test(hubHtml), 'index.html missing concise version string');
  assert(fs.existsSync(path.join(SITE, 'version.json')), 'Missing built file: version.json');
  assert(hubHtml.includes('changelog/#history'), 'index.html missing Changelog History footer link');
  assert(hubHtml.includes('bb-ft-lang'), 'index.html missing EN/ZH language toggle');
  const homeClJs = fs.readFileSync(path.join(SITE, 'bb', 'bb-changelog-home.js'), 'utf8');
  assert(homeClJs.includes('bb.seen.version'), 'bb-changelog-home.js missing seen-version persistence');
  for (const g of ['changming', 'zhapiville', 'faceoff', 'bladeshadow']) {
    const html = fs.readFileSync(path.join(SITE, g, 'index.html'), 'utf8');
    assert(html.includes('bb-tokens.css'), `${g}/index.html missing bb-tokens.css`);
    assert(html.includes('bb-ui.css'), `${g}/index.html missing bb-ui.css`);
    assert(html.includes('bb-core.js'), `${g}/index.html missing bb-core.js`);
    assert(html.includes('bb-ui.js'), `${g}/index.html missing bb-ui.js`);
    assert(html.includes('bb-diag.js'), `${g}/index.html missing bb-diag.js`);
    assert(html.includes('bb-feedback.js'), `${g}/index.html missing bb-feedback.js`);
  }
}

console.log('dev-infra.mjs: ALL CHECKS PASSED');
