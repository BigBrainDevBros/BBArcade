#!/usr/bin/env node
/* 把重做版《长明》（ChangMing）装进拼好的网站里：游戏放到 /changming/，叠加 site-kit/changming/，注入 bb-eco.js 并给本地 JS/CSS 打上版本号。

   用法：
     node tools/add-changming.mjs --game games/changming --site <网站文件夹> */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-kit');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
}
for (const k of ['game', 'site']) {
  if (!args[k]) { console.error('缺少 --' + k + '。用法见文件开头。'); process.exit(2); }
}
const SITE = path.resolve(args.site), GAME = path.resolve(args.game), OUT = path.join(SITE, 'changming');
if (!fs.existsSync(path.join(GAME, 'index.html')) || !fs.existsSync(path.join(GAME, 'screens.js'))) {
  console.error('--game 的文件夹不像重做版 ChangMing（要有 index.html 和 screens.js）：' + GAME);
  process.exit(2);
}
if (!fs.existsSync(path.join(SITE, 'bb', 'bb-auth.js'))) {
  console.error('--site 的文件夹里没有 bb/bb-auth.js：先拼出网站，或者检出 gh-pages。');
  process.exit(2);
}

const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.isSymbolicLink() || e.name === '.git') continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b);
    else if (e.isFile()) fs.copyFileSync(a, b);
  }
};

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(GAME, OUT);
for (const f of ['account-ui.js', 'cloud-bb.js', 'gate.css', 'gate.js', 'net-bb.js', 'race-bb.js']) {
  const src = path.join(KIT, 'changming', f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, f));
}
fs.copyFileSync(path.join(KIT, 'bb-eco.js'), path.join(SITE, 'bb', 'bb-eco.js'));
fs.copyFileSync(path.join(KIT, 'bb-dev.js'), path.join(SITE, 'bb', 'bb-dev.js'));

const page = path.join(OUT, 'index.html');
let h = fs.readFileSync(page, 'utf8');
if (!h.includes('../bb/bb-eco.js')) {
  const anchor = '<script src="../bb/bb-auth.js"></script>';
  const idx = h.indexOf(anchor);
  if (idx < 0) throw new Error('changming/index.html：找不到 ../bb/bb-auth.js，没法注入 bb-eco.js');
  h = h.replace(anchor, anchor + '\n<script src="../bb/bb-eco.js"></script>\n<script src="../bb/bb-dev.js"></script>');
} else if (!h.includes('../bb/bb-dev.js')) {
  h = h.replace('<script src="../bb/bb-eco.js"></script>', '<script src="../bb/bb-eco.js"></script>\n<script src="../bb/bb-dev.js"></script>');
}

// Stamp ?v=<8-char sha256> on all local JS and CSS assets referenced in index.html
h = h.replace(/((?:src|href)=")([^"?#:]+?\.(?:js|css))(?:\?v=[0-9a-f]+)?"/g, (m, pre, rel) => {
  if (rel.startsWith('..') || rel.startsWith('/')) return m;
  const full = path.join(OUT, rel);
  if (!fs.existsSync(full)) return m;
  const v = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex').slice(0, 8);
  return `${pre}${rel}?v=${v}"`;
});
fs.writeFileSync(page, h);

let n = 0, bytes = 0;
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else { n++; bytes += fs.statSync(p).size; }
  }
})(OUT);
console.log(`好了：/changming/ ${n} 个文件，${(bytes / 1024).toFixed(0)} KB → ${OUT}`);
