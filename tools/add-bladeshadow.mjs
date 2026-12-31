#!/usr/bin/env node
/* 把《刃影》（BladeShadow）放进拼好的网站里：游戏放到 /bladeshadow/，首页游戏厅里多一台它的机器。

   用法：
     node tools/add-bladeshadow.mjs --game <BladeShadow 仓库的文件夹> --site <网站文件夹> [--no-hub]

   <网站文件夹> 是 gh-pages 分支的一份检出，或者 tools/build.mjs 拼出来、又跑过 tools/add-cozyville.mjs 的那个文件夹。
   可以重复跑：/bladeshadow/ 每次整个换成新的；首页的改动已经在的会跳过。--no-hub：只放游戏，先不在首页摆机器。 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-kit');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i].replace(/^--/, '');
  if (k === 'no-hub') args.noHub = true;
  else args[k] = process.argv[++i];
}
for (const k of ['game', 'site']) {
  if (!args[k]) { console.error('缺少 --' + k + '。用法见文件开头。'); process.exit(2); }
}
const SITE = path.resolve(args.site), GAME = path.resolve(args.game), OUT = path.join(SITE, 'bladeshadow');
if (!fs.existsSync(path.join(GAME, 'index.html'))) {
  console.error('--game 的文件夹不像 BladeShadow（要有 index.html）：' + GAME);
  process.exit(2);
}
if (!fs.existsSync(path.join(SITE, 'bb', 'bb-auth.js'))) {
  console.error('--site 的文件夹里没有 bb/bb-auth.js：先拼出网站，或者检出 gh-pages。');
  process.exit(2);
}
if (!args.noHub && !fs.existsSync(path.join(SITE, 'bb', 'hub-cozyville.js'))) {
  console.error('--site 的首页里还没有《扎啤小镇》：先跑 tools/add-cozyville.mjs（首页摆机器的位置是它打开的）。');
  process.exit(2);
}

const SKIP = new Set(['.git', '.github', 'node_modules', 'cloudflare', 'renying-offline.html', 'tools', 'docs', 'src', 'models']); /* src、models 是打包前的碎片，页面不加载，刃影自己的网站也不发 */
const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.isSymbolicLink() || SKIP.has(e.name)) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b);
    else if (e.isFile()) fs.copyFileSync(a, b);
  }
};
function patch(file, list) {
  let s = fs.readFileSync(file, 'utf8');
  for (const p of list) {
    if (p.done && s.includes(p.done)) { console.log('  已有，跳过：' + p.name); continue; }
    const hits = s.split(p.find).length - 1;
    if (hits !== 1) {
      throw new Error(`${path.relative(SITE, file)}：「${p.name}」要找的原文出现了 ${hits} 次（应该正好 1 次）。页面改过了，请对照 tools/add-bladeshadow.mjs 更新这一处。`);
    }
    s = s.replace(p.find, () => p.to);
    console.log('  改好：' + p.name);
  }
  fs.writeFileSync(file, s);
}

const link = fs.readFileSync(path.join(KIT, 'bladeshadow', 'bb-link.js'));
const v = crypto.createHash('sha256').update(link).digest('hex').slice(0, 12);

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(GAME, OUT);
fs.writeFileSync(path.join(OUT, 'bb-link.js'), link);
console.log('bladeshadow/index.html');
patch(path.join(OUT, 'index.html'), [
  {
    /* 要排在游戏脚本前面：测试模式得先换上临时存档，游戏才去读存档 */
    name: '测试模式（放在最前面）',
    done: '../bb/bb-dev.js',
    find: '<meta name="theme-color"',
    to: '<script src="../bb/bb-dev.js"></script>\n<meta name="theme-color"',
  },
  {
    name: '注入 BBArcade 共享账号与关联脚本',
    done: '../bb/bb-auth.js',
    find: '<a id="bb-portal-link"',
    to: `<script src="../bb/vendor/supabase.js"></script>\n<script src="../bb/bb-config.js"></script>\n<script src="../bb/bb-auth.js"></script>\n<script src="../bb/bb-eco.js"></script>\n<script src="bb-link.js?v=${v}"></script>\n<a id="bb-portal-link"`,
  },
]);
console.log('bladeshadow/assets/qingfengxing.html');
patch(path.join(OUT, 'assets', 'qingfengxing.html'), [
  {
    name: '青锋行（框里的小游戏）跟着外面那一页的测试模式',
    done: 'BB.dev.isolate',
    find: '<meta charset="utf-8">',
    to: '<meta charset="utf-8">\n<script>try { if (parent !== window && parent.BB && parent.BB.dev) parent.BB.dev.isolate(window); } catch (e) {}</script>',
  },
]);
if (args.noHub) console.log('首页：没动（--no-hub）');
else {
  for (const f of ['hub-bladeshadow.js', 'hub-bladeshadow.css']) {
    fs.copyFileSync(path.join(KIT, 'hub', f), path.join(SITE, 'bb', f));
  }
  console.log('index.html');
  const css = '<link rel="stylesheet" href="bb/hub-cozyville.css">\n';
  const js = '<script src="bb/hub-cozyville.js"></script>\n';
  const li = '<li class="machine plain"><a class="plain-go" href="zhapiville/">扎啤小镇</a></li>\n';
  patch(path.join(SITE, 'index.html'), [
    { name: '《刃影》那台机器的样式', done: 'bb/hub-bladeshadow.css', find: css, to: css + '<link rel="stylesheet" href="bb/hub-bladeshadow.css">\n' },
    { name: '加载《刃影》那台机器', done: 'bb/hub-bladeshadow.js', find: js, to: js + '<script src="bb/hub-bladeshadow.js"></script>\n' },
    { name: '没开脚本时也有《刃影》的入口', done: 'href="bladeshadow/"', find: li, to: li + '<li class="machine plain"><a class="plain-go" href="bladeshadow/">刃影</a></li>\n' },
  ]);
}
let n = 0, bytes = 0;
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else { n++; bytes += fs.statSync(p).size; }
  }
})(OUT);
console.log(`好了：/bladeshadow/ ${n} 个文件，${(bytes / 1024 / 1024).toFixed(1)} MB → ${OUT}`);
