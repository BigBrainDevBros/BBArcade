// Issue event and manual dispatch regression checks. AMFI-Quiet / Codex
import assert from 'node:assert/strict';
import { resolveIssue } from '../tools/triage-issue.mjs';

const issue = { number: 42 };
const originalFetch = globalThis.fetch;
let requests = 0;
try {
  globalThis.fetch = async url => {
    requests++;
    assert.equal(url, 'https://api.github.com/repos/example/arcade/issues/42');
    return Response.json(issue);
  };
  assert.equal(await resolveIssue({ issue }), issue);
  for (const issueNumber of ['', '0', '-1', '42/labels', '1.2']) {
    await assert.rejects(resolveIssue({ inputs: { issueNumber } }), /positive issue/);
  }
  assert.equal(requests, 0);
  assert.deepEqual(await resolveIssue({ inputs: { issueNumber: '42' } }, 'example/arcade', 'test'), issue);
  assert.equal(requests, 1);
} finally {
  globalThis.fetch = originalFetch;
}
