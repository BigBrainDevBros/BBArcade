#!/usr/bin/env node
/* Automated GitHub Issue Triage, Deduplication & Parent Tracker Linking.
 * Author: AMFI-Disable (automated issue management infrastructure).
 * Pure helpers are exported for unit tests; run with `--apply` inside GitHub Actions.
 */
import fs from 'node:fs';

const PRIORITY_BY_SEVERITY = {
  critical: 'p0',
  high: 'p1',
  medium: 'p2',
  low: 'p3'
};

const GAMES_CONFIG = JSON.parse(
  fs.readFileSync(new URL('../site-kit/bb-games.json', import.meta.url), 'utf8')
);
const GAME_TITLES = Object.fromEntries(Object.entries(GAMES_CONFIG).map(([k, v]) => [k, v.label]));
const ASSIGNEES_BY_GAME = Object.fromEntries(Object.entries(GAMES_CONFIG).map(([k, v]) => [k, v.assignees]));
const REPO_BY_GAME = Object.fromEntries(Object.entries(GAMES_CONFIG).map(([k, v]) => [k, v.repo]));

export function resolveTargetRepo(game) {
  return REPO_BY_GAME[String(game || '').toLowerCase()] || 'BigBrainDevBros/BBArcade';
}

export function tokenizeText(text = '') {
  const s = String(text || '').toLowerCase();
  const tokens = new Set();
  for (const w of s.match(/[a-z0-9]{2,}/g) || []) tokens.add(w);
  for (const run of s.match(/[\u4e00-\u9fff]{2,}/g) || []) {
    for (let i = 0; i < run.length - 1; i++) tokens.add(run.slice(i, i + 2));
  }
  return tokens;
}

export function findPossibleDuplicate(meta, title, body, openIssues = [], selfNumber = null, threshold = 0.72) {
  const mine = tokenizeText(`${title || ''} ${String(body || '').slice(0, 300)}`);
  if (mine.size < 2) return null;
  let best = null;
  for (const issue of openIssues) {
    if (!issue || issue.pull_request || issue.number === selfNumber) continue;
    if ((issue.title || '').startsWith('[Tracker]')) continue;
    const labels = Array.isArray(issue.labels) ? issue.labels.map((l) => (typeof l === 'string' ? l : l && l.name)) : [];
    if (labels.length) {
      const gameLbl = `game:${meta.game}`;
      if (labels.some((l) => l && l.startsWith('game:')) && !labels.includes(gameLbl)) continue;
    }
    const theirs = tokenizeText(`${issue.title || ''} ${String(issue.body || '').slice(0, 300)}`);
    if (theirs.size < 2) continue;
    let inter = 0;
    for (const tok of mine) if (theirs.has(tok)) inter++;
    const union = mine.size + theirs.size - inter;
    const score = union > 0 ? inter / union : 0;
    if (score >= threshold && (!best || score > best.score)) {
      best = { issue, score };
    }
  }
  return best;
}

const TRIAGE_MARKER = '<!-- bb-triage-comment -->';

export function parseIssuePayload(title = '', body = '') {
  const m = /<!--\s*bb-triage-meta\s+(\{[\s\S]*?\})\s*-->/.exec(body);
  let meta = {};
  if (m) {
    try { meta = JSON.parse(m[1]); } catch { meta = {}; }
  }
  const t = String(title || '').toLowerCase();
  const b = String(body || '');
  const fpMatch = /Fingerprint:\s*`?([a-f0-9]{8,16})`?/i.exec(b);

  const game = meta.game || (
    t.includes('zhapiville') || t.includes('cozyville') ? 'zhapiville' :
    t.includes('faceoff') ? 'faceoff' :
    t.includes('bladeshadow') || t.includes('renying') ? 'bladeshadow' :
    t.includes('changming') ? 'changming' : 'platform'
  );
  const type = meta.type || (
    t.includes('feature') || t.includes('suggestion') ? 'feature' :
    t.includes('improve') ? 'improvement' :
    t.includes('feedback') ? 'feedback' : 'bug'
  );
  const severity = meta.severity || (
    t.includes('crash') || t.includes('freeze') ? 'high' : 'medium'
  );
  return {
    game,
    type,
    severity,
    component: meta.component || 'general',
    version: meta.version || 'unknown',
    fingerprint: meta.fingerprint || (fpMatch ? fpMatch[1].toLowerCase() : ''),
    count: Number(meta.count || 1)
  };
}

export function computeLabels(meta) {
  const priority = PRIORITY_BY_SEVERITY[meta.severity] || 'p2';
  const labels = [
    `game:${meta.game}`,
    `type:${meta.type}`,
    `severity:${meta.severity}`,
    `priority:${priority}`,
    `component:${meta.component || 'general'}`
  ];
  return Array.from(new Set(labels));
}

export function findDuplicate(meta, openIssues = [], selfNumber = null) {
  if (!meta.fingerprint) return null;
  for (const issue of openIssues) {
    if (!issue || issue.pull_request || issue.number === selfNumber) continue;
    if ((issue.title || '').startsWith('[Tracker]')) continue;
    const body = String(issue.body || '');
    if (body.includes(meta.fingerprint)) return issue;
  }
  return null;
}

export function findRegression(meta, closedIssues = [], selfNumber = null, nowMs = Date.now()) {
  if (!meta.fingerprint) return null;
  const maxAgeMs = 30 * 24 * 60 * 60 * 1000;
  for (const issue of closedIssues) {
    if (!issue || issue.pull_request || issue.number === selfNumber) continue;
    if ((issue.title || '').startsWith('[Tracker]')) continue;
    const closedAt = issue.closed_at ? Date.parse(issue.closed_at) : NaN;
    if (Number.isFinite(closedAt) && nowMs - closedAt > maxAgeMs) continue;
    const body = String(issue.body || '');
    if (body.includes(meta.fingerprint)) return issue;
  }
  return null;
}

export function selectTriagePlan(meta) {
  const priority = PRIORITY_BY_SEVERITY[meta.severity] || 'p2';
  const gameName = GAME_TITLES[meta.game] || 'BBArcade Platform';
  const isBugOrUrgent = meta.type === 'bug' || meta.severity === 'critical' || meta.severity === 'high';
  const agents = isBugOrUrgent
    ? ['GitHub Copilot (automated fix candidate)', 'Claude (root-cause & regression review)']
    : ['Maintainers (design & prioritization review)'];
  const routingLabels = isBugOrUrgent ? ['copilot-candidate'] : [];
  const assignees = ASSIGNEES_BY_GAME[meta.game] || ['AMFI-Quiet'];
  const targetRepo = resolveTargetRepo(meta.game);
  return {
    trackerTitle: `[Tracker] ${gameName} Issues`,
    priority,
    recommendedAgents: agents,
    routingLabels,
    assignees,
    targetRepo
  };
}

export function buildTriageComment(meta, tracker, plan, regression = null, possibleDup = null) {
  const lines = [
    TRIAGE_MARKER,
    '### Automated Triage',
    `- Parent Tracker: #${tracker.number} (${plan.trackerTitle})`,
    `- Target Repository: \`${plan.targetRepo || resolveTargetRepo(meta.game)}\``,
    `- Priority: \`${plan.priority}\``,
    `- Component: \`${meta.component}\``,
    `- Assignees: ${plan.assignees.map((a) => `\`@${a}\``).join(', ')}`,
    `- Recommended Routing: ${plan.recommendedAgents.join(', ')}`
  ];
  if (regression) {
    lines.push(`- Regression of: #${regression.number}`);
  }
  if (possibleDup && possibleDup.issue) {
    lines.push(`- Possible Duplicate: #${possibleDup.issue.number} (${Math.round(possibleDup.score * 100)}% match)`);
  }
  return lines.join('\n');
}

export function buildDuplicateComment(meta, duplicateNumber) {
  return [
    `Duplicate of this issue was reported in #${duplicateNumber}.`,
    `- Version: \`${meta.version || 'unknown'}\``,
    `- Reported occurrence count: \`${meta.count || 1}\``,
    `- Fingerprint: \`${meta.fingerprint}\``
  ].join('\n');
}

async function gh(repo, token, path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`GitHub API ${res.status} on ${path}: ${txt.slice(0, 200)}`);
  }
  return res.status === 204 ? null : res.json();
}

async function listIssuesByState(repo, token, state, maxPages = 5) {
  const all = [];
  for (let page = 1; page <= maxPages; page++) {
    const batch = await gh(repo, token, `/issues?state=${state}&per_page=100&page=${page}`);
    if (!Array.isArray(batch) || !batch.length) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

export async function resolveIssue(event, repo, token) {
  if (event.issue) return event.issue;
  const number = Number(event.inputs?.issueNumber);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Expected a positive issue number');
  return gh(repo, token, `/issues/${number}`);
}

async function applyTriage() {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!repo || !token || !eventPath) {
    console.log('Missing GitHub Actions environment; skipping apply.');
    return;
  }
  const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const issue = await resolveIssue(event, repo, token);
  if (!issue || issue.pull_request || (issue.title || '').startsWith('[Tracker]')) return;

  const meta = parseIssuePayload(issue.title, issue.body);
  const plan = selectTriagePlan(meta);
  const openIssues = await listIssuesByState(repo, token, 'open', 5);
  const closedIssues = await listIssuesByState(repo, token, 'closed', 2).catch(() => []);
  const regression = findRegression(meta, closedIssues, issue.number);
  const labels = Array.from(new Set([
    ...computeLabels(meta),
    ...plan.routingLabels,
    ...(regression ? ['regression'] : [])
  ]));

  // Apply labels (best effort if label creation needed)
  await gh(repo, token, `/issues/${issue.number}/labels`, {
    method: 'POST',
    body: JSON.stringify({ labels })
  }).catch((e) => console.warn(e.message));

  const dup = findDuplicate(meta, openIssues, issue.number);
  if (dup) {
    await gh(repo, token, `/issues/${dup.number}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: buildDuplicateComment(meta, issue.number) })
    });
    await gh(repo, token, `/issues/${issue.number}/labels`, {
      method: 'POST',
      body: JSON.stringify({ labels: ['duplicate'] })
    }).catch(() => {});
    await gh(repo, token, `/issues/${issue.number}`, {
      method: 'PATCH',
      body: JSON.stringify({ state: 'closed' })
    });
    console.log(`Marked #${issue.number} as duplicate of #${dup.number}.`);
    return;
  }

  // Assign real GitHub handles (best effort)
  if (plan.assignees.length) {
    await gh(repo, token, `/issues/${issue.number}`, {
      method: 'PATCH',
      body: JSON.stringify({ assignees: plan.assignees })
    }).catch((e) => console.warn(e.message));
  }

  // Ensure parent tracker issue exists and link this sub-issue
  let tracker = openIssues.find((i) => !i.pull_request && i.title === plan.trackerTitle);
  if (!tracker) {
    tracker = await gh(repo, token, '/issues', {
      method: 'POST',
      body: JSON.stringify({
        title: plan.trackerTitle,
        body: `Parent tracking issue for **${GAME_TITLES[meta.game] || meta.game}**.\n\n### Sub-Issues\n`,
        labels: [`game:${meta.game}`, 'type:tracker']
      })
    });
  }
  const entryLine = `- [ ] #${issue.number} ${issue.title}`;
  if (!(tracker.body || '').includes(`#${issue.number}`)) {
    await gh(repo, token, `/issues/${tracker.number}`, {
      method: 'PATCH',
      body: JSON.stringify({ body: `${(tracker.body || '').trimEnd()}\n${entryLine}\n` })
    });
  }

  // Non-destructive fuzzy duplicate hint for free-text reports without fingerprint
  const possibleDup = findPossibleDuplicate(meta, issue.title, issue.body, openIssues, issue.number);
  if (possibleDup) {
    await gh(repo, token, `/issues/${issue.number}/labels`, {
      method: 'POST',
      body: JSON.stringify({ labels: ['needs-triage'] })
    }).catch(() => {});
  }

  // Upsert concise triage routing summary (idempotent across issue edits)
  const commentBody = buildTriageComment(meta, tracker, plan, regression, possibleDup);
  const existingComments = await gh(repo, token, `/issues/${issue.number}/comments?per_page=100`).catch(() => []);
  const prevTriage = Array.isArray(existingComments)
    ? existingComments.find((c) => c && typeof c.body === 'string' && c.body.includes(TRIAGE_MARKER))
    : null;
  if (prevTriage && prevTriage.id) {
    await gh(repo, token, `/issues/comments/${prevTriage.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ body: commentBody })
    });
  } else {
    await gh(repo, token, `/issues/${issue.number}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: commentBody })
    });
  }
}

if (process.argv.includes('--apply')) {
  applyTriage().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
