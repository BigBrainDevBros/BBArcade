#!/usr/bin/env node
/* 把《长明》接上 bbarcade 的账号和登录页，放进拼好的网站，换掉里面的 changming/。
   用法：node tools/add-changming.mjs --game games/changming --site <拼好的网站文件夹>
   平时不用单独跑，tools/build.mjs 会带上它。游戏的源码在 games/changming/，账号、登录页、云存档在 site-kit/changming/。
   原文件不动，只改放进网站的那一份。每一处改动都按原文找，找不到或不止一处就停下来报错，网站里原来的 changming/ 也不动。 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-kit', 'changming'), args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!args.game || !args.site) { console.error('用法见文件开头。'); process.exit(2); }
const SRC = path.resolve(args.game), SITE = path.resolve(args.site), OUT = path.join(SITE, 'changming');
if (!fs.existsSync(path.join(SITE, 'bb', 'bb-auth.js'))) { console.error('--site 要是已经拼好的网站（里面有 bb/bb-auth.js）'); process.exit(2); }

const sub = (find, to, name) => ({ find, to, name });
const PATCHES = {
  'net.js': [sub('.trim().slice(0, 12);', '.trim().slice(0, 24);', '艺名最长 24 个字，和用户名一样'),
    sub("asc: 0, bestAsc: -1, daily: null, tactics: null, at: 0 });", "asc: 0, bestAsc: -1, daily: null, tactics: null, at: 0, ed: 5, old: null });", '戏牌多两格：第几版、旧版的成绩'),
    sub("const cleanProfile = p => {\n", "const cleanProfile = p => {\n    if (root.BB && root.BB.cloud) p = root.BB.cloud.upgrade(p);   // 旧版的戏牌先换成新的\n", '旧戏牌先升级'),
    sub("o.daily = cleanDaily(p.daily); o.tactics", "o.daily = cleanDaily(p.daily); if (root.BB && root.BB.cloud) o.old = root.BB.cloud.elder(p.old, null); o.tactics", '旧成绩留着'),
    sub("        N.profile = m; CM.store.set('profile', m);\n", "        if (root.BB && root.BB.cloud) m.old = root.BB.cloud.elder(c.old, l.old);\n        N.profile = m; CM.store.set('profile', m);\n", '两份旧成绩取高的'),
    sub('const cl = root.claude;', 'const cl = (root.BB && root.BB.cloud) || root.claude;', '有 bbarcade 的云就用它')],
  'screens.js': [
    sub('<span class="claude-row"><claude-people></claude-people><claude-share></claude-share></span></div>', "${UI.bbFoot ? UI.bbFoot() : ''}</div>", '开场右下角：Claude 的分享按钮换成回首页'),
  ],
  'hall.js': [
    sub('榜存在云端，登录了 Claude 账号、又被请进这一页的人才看得到。', '云端暂时连不上，过一会儿再来看。', '榜读不到时的话'),
  ],
  'main.js': [
    sub("  function start() {\n    const app = doc.getElementById('app');\n", "  async function start() {\n    const app = doc.getElementById('app');\n    if (!CM.gate) { doc.getElementById('view').innerHTML = '<p style=\"position:absolute;inset:0;display:grid;place-items:center;font-size:1.3em;color:#efe4cb\">登录页没加载出来，刷新一下再试。</p>'; return; }\n    await CM.gate();\n", '没登录不开锣'),
    sub(/    \/\* 账号在后头慢慢认[^\n]*\n    N\.init\(\)\.then\([^\n]*\n/, '    /* 账号和云端存档，登录页里已经取好 */\n', '认人和取存档不再做一遍'),
  ],
  'index.html': [
    sub('<title>长明 试玩版</title>', '<title>长明</title>', '不再是试玩版'),
    sub('《长明》试玩版：', '《长明》：', '说明里也是'),
    sub('<script src="race.js"></script>\n', '<script src="race.js"></script>\n<script src="race-bb.js"></script>\n', '对台戏走 bbarcade 的通道'),
    sub('<meta name="viewport" content="width=device-width, initial-scale=1">\n', '<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" href="../favicon.ico" sizes="16x16 32x32 48x48">\n<link rel="icon" href="../icon/icon-192.png" sizes="192x192" type="image/png">\n<link rel="apple-touch-icon" href="../apple-touch-icon.png">\n', '网站图标'),
    sub('<link rel="stylesheet" href="combat.css">\n', '<link rel="stylesheet" href="combat.css">\n<link rel="stylesheet" href="gate.css">\n', '登录页的样式'),
    sub('<script src="net.js"></script>\n', '<script src="../bb/vendor/supabase.js"></script>\n<script src="../bb/bb-config.js"></script>\n<script src="../bb/bb-auth.js"></script>\n<script src="old-board.js"></script>\n<script src="cloud-bb.js"></script>\n<script src="net.js"></script>\n<script src="net-bb.js"></script>\n', '账号和云端'),
    sub('<script src="hall.js"></script>\n', '<script src="hall.js"></script>\n<script src="account-ui.js"></script>\n<script src="gate.js"></script>\n', '登录页'),
  ],
};
/* 先全部在内存里改好，都对得上才动网站 */
const done = {};
for (const [f, list] of Object.entries(PATCHES)) {
  let s = fs.readFileSync(path.join(SRC, f), 'utf8');
  for (const p of list) {
    const n = typeof p.find === 'string' ? s.split(p.find).length - 1 : (s.match(new RegExp(p.find.source, 'g')) || []).length;
    if (n !== 1) { console.error(`停下：${f}「${p.name}」要改的原文找到 ${n} 处，应该是 1 处。网站没有动。`); process.exit(1); }
    s = s.replace(p.find, () => p.to); console.log(`${f}：${p.name}`);
  }
  done[f] = s;
}
const MINE = ['old-board.js', 'cloud-bb.js', 'race-bb.js', 'net-bb.js', 'account-ui.js', 'gate.js', 'gate.css'];
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });
for (const f of MINE) fs.copyFileSync(path.join(KIT, f), path.join(OUT, f));
/* 每个文件的地址带上内容指纹：旧版《长明》也在这个网址，文件名有重的，浏览器里留着的旧文件不能混进来 */
for (const [f, s] of Object.entries(done)) if (f !== 'index.html') fs.writeFileSync(path.join(OUT, f), s);
const page = done['index.html'].replace(/((?:src|href)=")([\w-]+\.(?:js|css))"/g, (_, a, f) => a + f + '?v=' + crypto.createHash('sha256').update(fs.readFileSync(path.join(OUT, f))).digest('hex').slice(0, 8) + '"');
fs.writeFileSync(path.join(OUT, 'index.html'), page);
console.log('好了 → ' + OUT);
