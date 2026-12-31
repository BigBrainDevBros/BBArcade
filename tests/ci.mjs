#!/usr/bin/env node
/* 上线前要过的全部检查：node tests/ci.mjs <拼好的网站文件夹>
   只用 node，不装任何东西。几套一起跑，有一套不过，退出码就不是 0，网站不会更新。
   tests/ 里新加的 *.mjs 会自动算进来，用法要和别的一样：第一个参数是网站文件夹，不过时退出码不是 0。
   要先装别的包才能跑的，写进下面的 NEEDS，自动上线时会跳过，并在记录里写明。 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE);
if (!process.argv[2]) { console.error('用法见文件开头。'); process.exit(2); }
const SITE = path.resolve(process.argv[2]);

const HELPERS = ['ci', 'site', 'faceoff-lib', 'dev-sandbox-lib', 'zhapiville-page', 'zhapiville-chat-ui', 'zhapiville-level-town', 'zhapiville-shoes-town'];
const NEEDS = {
  jsdom: ['run', 'merge', 'rename', 'zhapiville-eve-input', 'zhapiville-eve-rules', 'zhapiville-hold', 'zhapiville-hold-lesson', 'zhapiville-hud', 'zhapiville-oneworld-fx', 'zhapiville-oneworld-walk', 'zhapiville-recipes', 'zhapiville-story', 'zhapiville-today'],
  '@napi-rs/canvas': ['zhapiville-sword', 'zhapiville-fightback'],
  'happy-dom': ['changming/gate'],
  'playwright-core': ['faceoff-link'],
  '旁边要有 FaceOff、BladeShadow 两个仓库': ['mobile-compat'],
};
const skip = new Set([...HELPERS, ...Object.values(NEEDS).flat()]);

const jobs = [
  { name: '整站：文件齐全、语法、链接', args: ['--experimental-vm-modules', '--no-warnings', 'tests/site.mjs', SITE] },
  { name: '长明：乱打 1500 场，规则不出错', args: ['tests/changming/fuzz.cjs', path.join(SITE, 'changming'), '1500'], bad: /^BAD /m },
  { name: '长明：出牌建议不偷看、不改局面', args: ['tests/changming/pure.cjs', '6'], env: { SRC: path.join(SITE, 'changming') }, bad: /"(?:mut|det|peek|leak|why)":[1-9]/ },
];
for (const f of fs.readdirSync(HERE).sort()) { const m = /^(.+)\.mjs$/.exec(f); if (m && !skip.has(m[1])) jobs.push({ name: m[1], args: ['tests/' + f, SITE] }); }
/* 慢的先跑，省时间 */
const slow = ['zhapiville-oneworld-net', 'zhapiville-guide', '长明：出牌建议不偷看、不改局面'];
jobs.sort((a, b) => (slow.indexOf(b.name) >= 0) - (slow.indexOf(a.name) >= 0));

const LIMIT = 6 * 60e3, failed = [];
const run = (j) => new Promise((done) => {
  const t0 = Date.now(); let out = '';
  const p = spawn(process.execPath, j.args, { cwd: ROOT, env: { ...process.env, ...j.env } });
  const timer = setTimeout(() => { out += '\n（超过 6 分钟，停掉了）'; p.kill('SIGKILL'); }, LIMIT);
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => {
    clearTimeout(timer);
    const good = code === 0 && !(j.bad && j.bad.test(out)), s = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`${good ? '✓' : '✗'} ${j.name}  ${s} 秒`);
    if (!good) { failed.push(j.name); console.log(out.split('\n').slice(-60).map((l) => '    ' + l).join('\n')); }
    done();
  });
});
const queue = jobs.slice();
await Promise.all(Array.from({ length: Math.max(2, os.availableParallelism()) }, async () => { while (queue.length) await run(queue.shift()); }));

for (const [pkg, list] of Object.entries(NEEDS)) console.log(`· 没跑（要先有 ${pkg}）：${list.join('、')}`);
console.log(failed.length ? `\n${failed.length} 套没过：${failed.join('、')}。网站不更新。` : `\n${jobs.length} 套全过。`);
process.exit(failed.length ? 1 : 0);
