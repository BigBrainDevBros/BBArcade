/* Hardened Cloudflare Worker Relay for BBArcade Feedback & Crash Telemetry.
 * Holds a fine-grained GitHub token (env.GH_ISSUE_TOKEN, issues:write) so players can
 * submit feedback without a GitHub account and repeated crashes open issues automatically.
 * Pure helpers are exported for unit tests in tests/dev-infra.mjs.
 */

const VALID_GAMES = new Set(['platform', 'zhapiville', 'faceoff', 'bladeshadow', 'changming']);
const VALID_TYPES = new Set(['bug', 'feedback', 'feature', 'improvement']);
const VALID_SEVERITIES = new Set(['low', 'medium', 'high', 'critical']);
const MAX_PAYLOAD_BYTES = 8192;

const ALLOWED_ORIGINS = new Set([
  'https://bbarcade.fun',
  'https://bigbraindevbros.github.io'
]);

const REPO_BY_GAME = {
  faceoff: 'BigBrainDevBros/FaceOff',
  bladeshadow: 'BigBrainDevBros/BladeShadow',
  platform: 'BigBrainDevBros/BBArcade',
  zhapiville: 'BigBrainDevBros/BBArcade',
  changming: 'BigBrainDevBros/BBArcade'
};

export function resolveTargetRepo(game, fallbackRepo = 'BigBrainDevBros/BBArcade') {
  return REPO_BY_GAME[String(game || '').toLowerCase()] || fallbackRepo;
}

const rateMap = new Map();
const crashStore = new Map();

export function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

export function scrubServer(input, maxLen = 2000) {
  let s = String(input == null ? '' : input);
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g, '[redacted-jwt]');
  s = s.replace(/Bearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi, 'Bearer [redacted]');
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]');
  s = s.replace(/\b(BB_DEV_KEY|api_?key|access_?token|auth_?token|token|password|passwd|secret|cookie|authorization)\s*([=:])\s*([^\s&'",;]+)/gi, '$1$2[redacted]');
  s = s.replace(/(?:\/Users\/|\/home\/)[A-Za-z0-9._-]+/g, '/[user]');
  s = s.replace(/[A-Za-z]:\\Users\\[^\\/\s]+/g, 'C:\\[user]');
  if (s.length > maxLen) s = s.slice(0, maxLen) + '...';
  return s;
}

export function validateFeedbackPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'invalid_payload' };
  }
  if (raw.website && String(raw.website).trim() !== '') {
    return { ok: false, error: 'honeypot_triggered' };
  }
  const game = VALID_GAMES.has(raw.game) ? raw.game : 'platform';
  const type = VALID_TYPES.has(raw.type) ? raw.type : 'bug';
  const severity = VALID_SEVERITIES.has(raw.severity) ? raw.severity : 'medium';
  const title = scrubServer(String(raw.title || '').trim(), 120);
  if (!title) return { ok: false, error: 'title_required' };
  const body = scrubServer(String(raw.body || '').trim(), 2000);
  const component = scrubServer(String(raw.component || 'general').trim(), 40);
  const version = scrubServer(String(raw.version || 'unknown').trim(), 24);
  const fingerprint = /^[a-f0-9]{8,16}$/i.test(String(raw.fingerprint || ''))
    ? String(raw.fingerprint).toLowerCase()
    : '';
  const diagnostics = scrubServer(String(raw.diagnostics || ''), 1600);
  return {
    ok: true,
    data: { game, type, severity, title, body, component, version, fingerprint, diagnostics, count: Math.max(1, parseInt(raw.count, 10) || 1) }
  };
}

export function checkRateLimit(map, key, nowMs = Date.now(), limit = 5, windowMs = 3600000) {
  const k = String(key || 'anon');
  const prev = Array.isArray(map.get(k)) ? map.get(k) : [];
  const fresh = prev.filter((ts) => nowMs - ts < windowMs);
  if (fresh.length >= limit) {
    map.set(k, fresh);
    return false;
  }
  fresh.push(nowMs);
  map.set(k, fresh);
  return true;
}

export function evaluateCrashThreshold(store, payload, threshold = 3) {
  const fp = String((payload && payload.fingerprint) || '').toLowerCase();
  if (!fp) return { shouldCreate: false, sessions: 0, alreadyOpened: false };
  const sid = String((payload && payload.sessionId) || 'anon');
  let entry = store.get(fp);
  if (!entry) {
    entry = { sessions: new Set(), count: 0, opened: false };
    store.set(fp, entry);
  }
  entry.sessions.add(sid);
  entry.count += 1;
  if (entry.opened) return { shouldCreate: false, sessions: entry.sessions.size, alreadyOpened: true };
  const urgent = payload.severity === 'critical';
  const shouldCreate = urgent || entry.sessions.size >= threshold;
  if (shouldCreate) entry.opened = true;
  return { shouldCreate, sessions: entry.sessions.size, alreadyOpened: false };
}

function buildIssueBody(data, extra = '') {
  const meta = {
    game: data.game,
    type: data.type,
    severity: data.severity,
    component: data.component,
    version: data.version,
    fingerprint: data.fingerprint,
    count: data.count
  };
  const lines = [
    `<!-- bb-triage-meta ${JSON.stringify(meta)} -->`,
    '',
    '### Summary',
    data.body || 'No additional details provided.',
    '',
    '### Metadata',
    `- Game: \`${data.game}\``,
    `- Type: \`${data.type}\``,
    `- Severity: \`${data.severity}\``,
    `- Version: \`${data.version}\``
  ];
  if (data.fingerprint) lines.push(`- Fingerprint: \`${data.fingerprint}\``);
  if (extra) lines.push('', extra);
  if (data.diagnostics) lines.push('', '### Scrubbed Diagnostics', data.diagnostics);
  return lines.join('\n');
}

function jsonResponse(body, status, origin) {
  const headers = status === 204 ? {} : { 'Content-Type': 'application/json' };
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Vary'] = 'Origin';
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

async function createGitHubIssue(env, data, extra = '') {
  const fallbackRepo = env.GITHUB_REPO || 'BigBrainDevBros/BBArcade';
  const repo = env.CROSS_REPO_ROUTING === 'false' ? fallbackRepo : resolveTargetRepo(data.game, fallbackRepo);
  const token = env.GH_ISSUE_TOKEN;
  if (!token) throw new Error('missing_github_token');
  const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'bbarcade-feedback-relay'
    },
    body: JSON.stringify({
      title: data.title,
      body: buildIssueBody(data, extra),
      labels: [`game:${data.game}`, `type:${data.type}`, `severity:${data.severity}`]
    })
  });
  if (!res.ok) throw new Error(`github_api_${res.status}`);
  const created = await res.json();
  return { ...created, repo };
}

export default {
  async fetch(request, env = {}) {
    const origin = request.headers.get('Origin') || '';
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return jsonResponse({ ok: true }, isAllowedOrigin(origin) ? 204 : 403, origin);
    }
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405, origin);
    }
    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ ok: false, error: 'origin_not_allowed' }, 403, origin);
    }

    const rawText = await request.text();
    if (rawText.length > MAX_PAYLOAD_BYTES) {
      return jsonResponse({ ok: false, error: 'payload_too_large' }, 413, origin);
    }
    let parsed;
    try { parsed = JSON.parse(rawText); } catch {
      return jsonResponse({ ok: false, error: 'invalid_json' }, 400, origin);
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'anon';
    if (url.pathname === '/api/feedback') {
      if (!checkRateLimit(rateMap, `fb:${ip}`, Date.now(), 5, 3600000)) {
        return jsonResponse({ ok: false, error: 'rate_limited' }, 429, origin);
      }
      const v = validateFeedbackPayload(parsed);
      if (!v.ok) return jsonResponse({ ok: false, error: v.error }, 400, origin);
      try {
        const issue = await createGitHubIssue(env, v.data);
        return jsonResponse({ ok: true, number: issue.number, url: issue.html_url }, 201, origin);
      } catch (e) {
        return jsonResponse({ ok: false, error: 'relay_failed' }, 502, origin);
      }
    }

    if (url.pathname === '/api/telemetry/error') {
      if (!checkRateLimit(rateMap, `tel:${ip}`, Date.now(), 20, 3600000)) {
        return jsonResponse({ ok: false, error: 'rate_limited' }, 429, origin);
      }
      const v = validateFeedbackPayload({
        ...parsed,
        type: 'bug',
        title: parsed.title || `[${parsed.game || 'platform'}] Auto Crash: ${parsed.component || 'runtime'}`
      });
      if (!v.ok || !v.data.fingerprint) {
        return jsonResponse({ ok: false, error: v.error || 'fingerprint_required' }, 400, origin);
      }
      const threshold = Math.max(1, parseInt(env.CRASH_THRESHOLD || '3', 10) || 3);
      const res = evaluateCrashThreshold(crashStore, { ...v.data, sessionId: parsed.sessionId || ip }, threshold);
      if (!res.shouldCreate) {
        return jsonResponse({ ok: true, queued: true, opened: false, sessions: res.sessions }, 202, origin);
      }
      try {
        const issue = await createGitHubIssue(env, v.data, `Auto-opened after ${res.sessions} affected session(s).`);
        return jsonResponse({ ok: true, queued: false, opened: true, number: issue.number, url: issue.html_url }, 201, origin);
      } catch (e) {
        return jsonResponse({ ok: false, error: 'relay_failed' }, 502, origin);
      }
    }

    return jsonResponse({ ok: false, error: 'not_found' }, 404, origin);
  }
};
