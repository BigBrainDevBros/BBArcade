#!/usr/bin/env node
/* Configure the local-only developer access key (stores ONLY a SHA-256 hash).
 * Usage:
 *   node tools/set-dev-key.mjs                 # generate random key (printed once)
 *   BB_DEV_KEY='...' node tools/set-dev-key.mjs # hash supplied key
 *   node tools/set-dev-key.mjs --key '...'     # hash supplied key
 *   node tools/set-dev-key.mjs --clear         # remove local config
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'site-kit', 'bb-dev-local.js');

const args = process.argv.slice(2);
if (args.includes('--clear')) {
  if (fs.existsSync(OUT)) fs.unlinkSync(OUT);
  console.log('Removed local developer key config: site-kit/bb-dev-local.js');
  process.exit(0);
}

let key = '';
let generated = false;
const keyIdx = args.indexOf('--key');
if (keyIdx >= 0 && args[keyIdx + 1]) {
  key = args[keyIdx + 1].trim();
} else if (process.env.BB_DEV_KEY) {
  key = process.env.BB_DEV_KEY.trim();
} else {
  key = crypto.randomBytes(24).toString('base64url');
  generated = true;
}

if (key.length < 12) {
  console.error('Developer access key must be at least 12 characters.');
  process.exit(1);
}

const hash = crypto.createHash('sha256').update(key, 'utf8').digest('hex');
const content = `/* Local-only developer key hash (gitignored; never commit or ship to production). */\nwindow.__BB_DEV_KEY_HASH__ = '${hash}';\n`;
fs.writeFileSync(OUT, content, { mode: 0o600 });

console.log('Wrote SHA-256 hash to site-kit/bb-dev-local.js (gitignored).');
if (generated) {
  console.log('Generated one-time developer access key (save securely, not stored anywhere):');
  console.log(key);
}
