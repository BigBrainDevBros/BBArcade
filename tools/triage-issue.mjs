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

const GAME_TITLES = {
  platform: 'BBArcade Platform',
  zhapiville: 'ZhapiVille',
  faceoff: 'FaceOff',
  bladeshadow: 'BladeShadow',
  changming: 'ChangMing'
};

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

export function selectTriagePlan(meta) {
  const priority = PRIORITY_BY_SEVERITY[meta.severity] || 'p2';
  const gameName = GAME_TITLES[meta.game] || 'BBArcade Platform';
  const agents = [];
  if (meta.type === 'bug' || meta.severity === 'critical' || meta.severity === 'high') {
    agents.push('GitHub Copilot (automated fix candidate)');
    agents.push('Claude (root-cause & regression review)');
  } else {
    agents.push('Maintainers (design & prioritization review)');
  }
  return {
    trackerTitle: `[Tracker] ${gameName} Issues`,
    priority,
    recommendedAgents: agents
  };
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

async function applyTriage() {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!repo || !token || !eventPath) {
    console.log('Missing GitHub Actions environment; skipping apply.');
    return;
  }
  const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const issue = event.issue;
  if (!issue || issue.pull_request || (issue.title || '').startsWith('[Tracker]')) return;

  const meta = parseIssuePayload(issue.title, issue.body);
  const labels = computeLabels(meta);
  const plan = selectTriagePlan(meta);

  // Apply labels (best effort if label creation needed)
  await gh(repo, token, `/issues/${issue.number}/labels`, {
    method: 'POST',
    body: JSON.stringify({ labels })
  }).catch((e) => console.warn(e.message));

  const openIssues = await gh(repo, token, '/issues?state=open&per_page=100');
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

  // Post concise triage routing summary
  await gh(repo, token, `/issues/${issue.number}/comments`, {
    method: 'POST',
    body: JSON.stringify({
      body: [
        '### Automated Triage',
        `- Parent Tracker: #${tracker.number} (${plan.trackerTitle})`,
        `- Priority: \`${plan.priority}\``,
        `- Component: \`${meta.component}\``,
        `- Recommended Routing: ${plan.recommendedAgents.join(', ')}`
      ].join('\n')
    })
  });
}

if (process.argv.includes('--apply')) {
  applyTriage().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
