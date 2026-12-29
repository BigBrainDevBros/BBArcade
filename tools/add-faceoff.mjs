#!/usr/bin/env node
/* 把《对枪》（FaceOff）放进拼好的网站里：游戏放到 /faceoff/（换掉原来那页转走的），首页游戏厅里多一台它的机器。

   用法：
     node tools/add-faceoff.mjs --game <FaceOff 仓库的文件夹> --site <网站文件夹> [--no-hub]

   <网站文件夹> 是 gh-pages 分支的一份检出，或者 tools/build.mjs 拼出来、又跑过 tools/add-cozyville.mjs 的那个文件夹。
   可以重复跑：/faceoff/ 每次整个换成新的；首页的改动已经在的会跳过。--no-hub：只放游戏，先不在首页摆机器。
   FaceOff 每次更新，重跑一遍再发布就行；两个网址的 assets/ 要一样，不然两边的人联机会提示版本不同。

   只拿仓库里的 index.html 和 assets/。游戏一个字不改，index.html 里改两处（都按原文找，找不到或不止一处就停下来报错）：
   - 页面最前面加载 hub-link.js：把老网址上的进度搬过来，和首页用同一个登录（怎么做的见那个文件开头）
   - 启动文件 assets/boot.js 改由 hub-link.js 来加载：等进度和登录都就位再开始
   老网址那边要先有 carry.html（在 FaceOff 仓库的根目录），不然搬不了进度：先发那边，再发这边。 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-kit');
const args = {};
for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); if (k === 'no-hub') args.noHub = true; else args[k] = process.argv[++i]; }
for (const k of ['game', 'site']) if (!args[k]) { console.error('缺少 --' + k + '。用法见文件开头。'); process.exit(2); }
const SITE = path.resolve(args.site), GAME = path.resolve(args.game), OUT = path.join(SITE, 'faceoff');
if (!fs.existsSync(path.join(GAME, 'index.html')) || !fs.existsSync(path.join(GAME, 'assets', 'boot.js'))) { console.error('--game 的文件夹不像 FaceOff（要有 index.html 和 assets/boot.js）：' + GAME); process.exit(2); }
if (!fs.existsSync(path.join(SITE, 'bb', 'bb-auth.js'))) { console.error('--site 的文件夹里没有 bb/bb-auth.js：先拼出网站，或者检出 gh-pages。'); process.exit(2); }
if (!args.noHub && !fs.existsSync(path.join(SITE, 'bb', 'hub-cozyville.js'))) { console.error('--site 的首页里还没有《扎啤小镇》：先跑 tools/add-cozyville.mjs（首页摆机器的位置是它打开的）。'); process.exit(2); }

const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.isSymbolicLink() || e.name === '.git') continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else if (e.isFile()) fs.copyFileSync(a, b);
  }
};
function patch(file, list) {
  let s = fs.readFileSync(file, 'utf8');
  for (const p of list) {
    if (p.done && s.includes(p.done)) { console.log('  已有，跳过：' + p.name); continue; }
    const hits = s.split(p.find).length - 1;
    if (hits !== 1) throw new Error(`${path.relative(SITE, file)}：「${p.name}」要找的原文出现了 ${hits} 次（应该正好 1 次）。页面改过了，请对照 tools/add-faceoff.mjs 更新这一处。`);
    s = s.replace(p.find, () => p.to);
    console.log('  改好：' + p.name);
  }
  fs.writeFileSync(file, s);
}

const link = fs.readFileSync(path.join(KIT, 'faceoff', 'hub-link.js'));
const v = crypto.createHash('sha256').update(link).digest('hex').slice(0, 12);
const boot = '<script defer src="assets/boot.js"></script>';

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(path.join(GAME, 'index.html'), path.join(OUT, 'index.html'));
copyDir(path.join(GAME, 'assets'), path.join(OUT, 'assets'));
fs.writeFileSync(path.join(OUT, 'hub-link.js'), link);
console.log('faceoff/index.html');
patch(path.join(OUT, 'index.html'), [
  { name: '页面最前面：搬进度、同一个登录', find: '<meta charset="utf-8">', to: `<meta charset="utf-8">\n<script src="hub-link.js?v=${v}"></script>\n<script defer src="../bb/bb-eco.js"></script>\n<script defer src="../bb/bb-dev.js"></script>` },
  { name: '等进度和登录就位再启动', find: boot, to: '<script>FOHUB.start("assets/boot.js")</script>' },
]);
if (args.noHub) console.log('首页：没动（--no-hub）');
else {
  for (const f of ['hub-faceoff.js', 'hub-faceoff.css']) fs.copyFileSync(path.join(KIT, 'hub', f), path.join(SITE, 'bb', f));
  copyDir(path.join(KIT, 'hub', 'fo'), path.join(SITE, 'bb', 'fo'));
  console.log('index.html');
  const css = '<link rel="stylesheet" href="bb/hub-cozyville.css">\n', js = '<script src="bb/hub-cozyville.js"></script>\n', li = '<li class="machine plain"><a class="plain-go" href="zhapiville/">扎啤小镇</a></li>\n';
  patch(path.join(SITE, 'index.html'), [
    { name: '《对枪》那台机器的样式', done: 'bb/hub-faceoff.css', find: css, to: css + '<link rel="stylesheet" href="bb/hub-faceoff.css">\n' },
    { name: '加载《对枪》那台机器', done: 'bb/hub-faceoff.js', find: js, to: js + '<script src="bb/hub-faceoff.js"></script>\n' },
    { name: '没开脚本时也有《对枪》的入口', done: 'href="faceoff/"', find: li, to: li + '<li class="machine plain"><a class="plain-go" href="faceoff/">对枪</a></li>\n' },
  ]);
}
let n = 0, bytes = 0;
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } })(OUT);
console.log(`好了：/faceoff/ ${n} 个文件，${(bytes / 1024 / 1024).toFixed(1)} MB → ${OUT}`);
