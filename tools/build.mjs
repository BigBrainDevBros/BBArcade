#!/usr/bin/env node
/* 从这个仓库拼出整个 bbarcade.fun。自动上线用的就是它（.github/workflows/deploy.yml），在自己电脑上也能跑，不用装任何东西。

   用法：
     node tools/build.mjs --faceoff <FaceOff 仓库的文件夹> --bladeshadow <BladeShadow 仓库的文件夹> --out <新的空文件夹>

   网站的样子，和每一块从哪里来：
     /                首页                    hub/，加上 site-kit/hub/ 里的机器和账号按钮
     /CNAME、/.nojekyll  域名和托管设置          site-kit/root/（CNAME 丢了，bbarcade.fun 就打不开）
     /bb/             首页和所有游戏共用的账号     site-kit/vendor、bb-config.js、bb-auth.js、hub/
     /changming/      《长明》                  games/changming/ + site-kit/changming/（tools/add-changming.mjs）
     /zhapiville/     《扎啤小镇》               games/zhapiville/ + site-kit/cozyville/（tools/add-cozyville.mjs）
     /cozyville/      《扎啤小镇》的旧地址         site-kit/cozyville/old/ 和 moved.html
     /faceoff/        《对枪》                  FaceOff 仓库 + site-kit/faceoff/（tools/add-faceoff.mjs）
     /bladeshadow/    《刃影》                  BladeShadow 仓库 + site-kit/bladeshadow/bb-link.js（tools/add-bladeshadow.mjs）
     /sw.js           离线缓存                  site-kit/sw.js
     图标、404 页                               site-kit/icon/、site-kit/404.html
   同样的源码拼多少次都一模一样。哪一步对不上就停下来报错，退出码不是 0。 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), KIT = path.join(ROOT, 'site-kit');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i];
  if (k === '--dev-local') { args.devLocal = true; continue; }
  if (k.startsWith('--')) args[k.slice(2)] = process.argv[++i];
}
for (const k of ['faceoff', 'bladeshadow', 'out']) if (!args[k]) { console.error('缺少 --' + k + '。用法见文件开头。'); process.exit(2); }
const OUT = path.resolve(args.out);
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length) { console.error('输出文件夹不是空的：' + OUT + '。换一个新的文件夹。'); process.exit(2); }

const put = (from, to) => { fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true }); fs.cpSync(path.join(ROOT, from), path.join(OUT, to), { recursive: true }); };
const add = (tool, game) => {
  console.log('== ' + tool);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', tool), '--game', path.resolve(game), '--site', OUT], { stdio: 'inherit' });
  if (r.status !== 0) { console.error(tool + ' 没有成功，网站没拼完。'); process.exit(1); }
};

fs.mkdirSync(OUT, { recursive: true });
put('hub', '.');
put('site-kit/root', '.');
put('site-kit/404.html', '404.html');
put('site-kit/sw.js', 'sw.js');
for (const f of ['favicon.ico', 'apple-touch-icon.png', 'site.webmanifest']) put('site-kit/icon/' + f, f);
for (const f of fs.readdirSync(path.join(KIT, 'icon')).filter((f) => /^(icon|splash)-.*\.png$/.test(f))) put('site-kit/icon/' + f, 'icon/' + f);
put('site-kit/vendor/supabase.js', 'bb/vendor/supabase.js');
for (const f of ['bb-tokens.css', 'bb-ui.css', 'bb-core.js', 'bb-ui.js', 'bb-config.js', 'bb-auth.js', 'bb-eco.js', 'bb-dev.js', 'bb-diag.js', 'bb-feedback.js', 'bb-feedback.css', 'bb-pwa.js', 'bb-pwa.css']) put('site-kit/' + f, 'bb/' + f);
for (const f of ['bb-account.js', 'bb-account.css', 'bb-eco-ui.js', 'bb-eco-ui.css', 'bb-dev-ui.js', 'bb-dev-ui.css', 'bb-changelog-home.js', 'bb-changelog-home.css']) put('site-kit/hub/' + f, 'bb/' + f);
put('site-kit/changelog', 'changelog');
put('site-kit/cozyville/old', 'cozyville');
add('add-changming.mjs', path.join(ROOT, 'games', 'changming'));
add('add-cozyville.mjs', path.join(ROOT, 'games', 'zhapiville'));
add('add-faceoff.mjs', args.faceoff);
add('add-bladeshadow.mjs', args.bladeshadow);

// Copy FaceOff apple-touch-icon.png if present in the source repository
const foIcon = path.join(path.resolve(args.faceoff), 'apple-touch-icon.png');
if (fs.existsSync(foIcon)) fs.cpSync(foIcon, path.join(OUT, 'faceoff', 'apple-touch-icon.png'));

// Inject shared tokens, core runtime, adaptive UI, PWA, diagnostics, and feedback into every integrated game
for (const rel of ['changming/index.html', 'zhapiville/index.html', 'faceoff/index.html', 'bladeshadow/index.html']) {
  const p = path.join(OUT, rel);
  if (!fs.existsSync(p)) continue;
  let h = fs.readFileSync(p, 'utf8');
  for (const css of ['bb-tokens.css', 'bb-ui.css', 'bb-pwa.css', 'bb-feedback.css']) {
    if (!h.includes(css) && h.includes('</head>')) {
      h = h.replace('</head>', `<link rel="stylesheet" href="../bb/${css}">\n</head>`);
    }
  }
  for (const js of ['bb-core.js', 'bb-ui.js', 'bb-diag.js', 'bb-feedback.js', 'bb-pwa.js']) {
    if (!h.includes(js) && h.includes('</body>')) {
      h = h.replace('</body>', `<script src="../bb/${js}"></script>\n</body>`);
    }
  }
  fs.writeFileSync(p, h);
}

const envHash = String(process.env.BB_DEV_KEY_HASH || '').trim().toLowerCase();
const envKey = String(process.env.BB_DEV_KEY || '').trim();
const resolvedHash = /^[0-9a-f]{64}$/.test(envHash)
  ? envHash
  : (envKey ? crypto.createHash('sha256').update(envKey, 'utf8').digest('hex') : '');
const localKeySrc = path.join(KIT, 'bb-dev-local.js');
const useLocalFile = !resolvedHash && args.devLocal && fs.existsSync(localKeySrc);
if (resolvedHash || useLocalFile) {
  if (resolvedHash) {
    fs.mkdirSync(path.join(OUT, 'bb'), { recursive: true });
    fs.writeFileSync(
      path.join(OUT, 'bb', 'bb-dev-local.js'),
      `/* One-way SHA-256 developer key hash injected at build time (no raw key). */\nwindow.__BB_DEV_KEY_HASH__ = '${resolvedHash}';\n`
    );
  } else {
    put('site-kit/bb-dev-local.js', 'bb/bb-dev-local.js');
  }
  const targets = [
    ['index.html', 'bb/bb-dev.js', 'bb/bb-dev-local.js'],
    ['changming/index.html', '../bb/bb-dev.js', '../bb/bb-dev-local.js'],
    ['zhapiville/index.html', '../bb/bb-dev.js', '../bb/bb-dev-local.js'],
    ['faceoff/index.html', '../bb/bb-dev.js', '../bb/bb-dev-local.js'],
    ['bladeshadow/index.html', '../bb/bb-dev.js', '../bb/bb-dev-local.js'],
  ];
  for (const [rel, devSrc, localSrc] of targets) {
    const p = path.join(OUT, rel);
    if (!fs.existsSync(p)) continue;
    const h = fs.readFileSync(p, 'utf8');
    if (h.includes(devSrc) && !h.includes(localSrc)) {
      const next = h.replace(new RegExp(`(<script[^>]*src="${devSrc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>)`), `<script src="${localSrc}"></script>\n$1`);
      fs.writeFileSync(p, next);
    }
  }
  console.log('已注入开发密钥哈希配置（未包含明文密钥）');
}

// Generate build-time version.json manifest for automatic update detection
try {
  const clRaw = fs.readFileSync(path.join(KIT, 'changelog', 'changelog.json'), 'utf8');
  const hubRaw = fs.readFileSync(path.join(ROOT, 'hub', 'index.html'), 'utf8');
  const cl = JSON.parse(clRaw);
  const topRel = (cl && Array.isArray(cl.releases) && cl.releases[0]) || { version: 'v1.0.0', date: '' };
  const buildHash = crypto.createHash('sha256').update(clRaw).update(hubRaw).digest('hex').slice(0, 10);
  const manifest = {
    version: topRel.version || 'v1.0.0',
    date: topRel.date || '',
    buildId: `${topRel.version || 'v1.0.0'}-${buildHash}`
  };
  fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify(manifest, null, 2) + '\n');
} catch (e) {
  console.warn('version.json generation skipped:', e.message);
}

let n = 0, bytes = 0;
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } })(OUT);
console.log(`整站拼好了：${n} 个文件，${(bytes / 1024 / 1024).toFixed(1)} MB → ${OUT}`);
