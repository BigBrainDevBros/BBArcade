#!/usr/bin/env node
/* 自动上线的后半段，.github/workflows/ 里的两个流程用它。不碰数据库，也不需要任何密钥。

   node tools/live.mjs faceoff|bladeshadow --pages <gh-pages 的检出> --to <新文件夹> [--if-new]
     取另一个仓库里的游戏（FaceOff 或刃影）：用它 main 上最新的一版，前提是老网址已经换成了这一版（说明它自己的检查过了，两边联机的版本也一样）；
     还没换好就用线上正在用的那一版。--if-new：只看有没有新的，写出 new=true / false，不放文件。
   node tools/live.mjs publish --site <拼好的网站> --pages <gh-pages 的检出> --source <提交> --faceoff <提交> --bladeshadow <提交> [--by-hand] [--once]
     把网站作为一个普通提交放到 gh-pages 上（从不强推，每一版都留着），网站根目录多一个 deploy.json 记着这一版从哪来。
     最新一版是有人手动发的、内容又和这次拼的不一样，就停下，免得把那一版悄悄盖掉；--by-hand（手动按的上线）可以盖。
     --once：发的时候别人刚发过就算了，下一轮再来（同步 FaceOff、刃影时用）。
   node tools/live.mjs check --site <拼好的网站> --pages <gh-pages 的检出>
     一直看 bbarcade.fun，直到玩家拿到的就是这一版；GitHub 没有自己开始更新，就提醒它一次。超过 9 分钟算没成。 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const LIVE = process.env.BB_LIVE || 'https://bbarcade.fun/';
const GAMES = {
  faceoff: { name: 'FaceOff', repo: process.env.FO_REPO || 'https://github.com/BigBrainDevBros/FaceOff.git', live: process.env.FO_LIVE || 'https://bigbraindevbros.github.io/FaceOff/' },
  bladeshadow: { name: '刃影', repo: process.env.BS_REPO || 'https://github.com/BigBrainDevBros/BladeShadow.git', live: process.env.BS_LIVE || 'https://bigbraindevbros.github.io/BladeShadow/' },
};
const STEP = +(process.env.BB_STEP || 10) * 1000;
const cmd = process.argv[2], a = {};
for (let i = 3; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); if (['if-new', 'by-hand', 'once'].includes(k)) a[k] = true; else a[k] = process.argv[++i]; }
const need = (...ks) => { for (const k of ks) if (!a[k]) { console.error('缺少 --' + k + '。用法见文件开头。'); process.exit(2); } };
const stop = (m) => { console.log('::error::' + m); process.exit(1); };
const git = (dir, ...x) => execFileSync('git', ['-C', dir, ...x], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const net = (...x) => git('.', ...x); /* 要连 GitHub 的都从仓库本身走，登录信息在那里 */
const out = (k, v) => { console.log(`${k}=${v}`); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const again = async (what, f, n = 4) => { for (let i = 1; ; i++) try { return await f(); } catch (e) { if (i >= n) throw e; console.log(`${what} 没成（${String(e.message).split('\n')[0]}），再试`); await wait(STEP / 2 * i); } };
const get = async (u) => { const r = await fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(60e3) }); if (!r.ok) throw new Error(`${u} 返回 ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const files = (dir) => { const l = []; (function walk(d, rel) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (!rel && e.name === '.git') continue; const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else l.push(r); } })(dir, ''); return l.sort(); };
/* 手动发到 gh-pages、而且逐个文件核对过、源码都在 main 里的版本：接着它往下发，不会盖掉谁的东西。写着它用的是哪一版 FaceOff 和刃影 */
const HAND = {
  '74917989180f0dac6f646d56863359708cd6f518': { faceoff: '5718878e8c9f638acaee69f4b75114fff44249b9', bladeshadow: '933e182c1df8b7bdea342dd0b9bef385465cdd6d' },
  '53bd6e00bbff26c31eb335e1fb0631426c644f96': { faceoff: '574837df64a92e9bb36a656419ed8c48375f2281', bladeshadow: '319d0580dea9eb54cc322b1cbea9e53f2f64e8e6' },
};
const byHandKnown = (pages) => HAND[git(pages, 'rev-parse', 'HEAD')];
const record = (pages) => { try { return JSON.parse(fs.readFileSync(path.join(pages, 'deploy.json'), 'utf8')); } catch { return byHandKnown(pages) || {}; } };
const isSha = (s) => /^[0-9a-f]{40}$/.test(s || '');

async function game(key) {
  const { name, repo, live } = GAMES[key];
  need('pages'); if (!a['if-new']) need('to');
  const now = record(a.pages), had = isSha(now[key]) ? now[key] : null, dir = path.resolve(a.to || fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || '/tmp', key + '-')));
  const head = await again(`问 ${name} 的最新提交`, async () => git('.', 'ls-remote', repo, 'refs/heads/main').split(/\s/)[0]);
  if (!isSha(head)) stop(name + ' 的 main 没读到。');
  if (a['if-new'] && isSha(now.source)) out('source', now.source);
  if (a['if-new'] && (!had || !isSha(now.source) || head === had)) { console.log(had && isSha(now.source) ? name + ' 没有新提交。' : '还没有自动上线过，先等 bbarcade 自己上线一次。'); out('new', false); return; }
  fs.mkdirSync(dir, { recursive: true }); git(dir, 'init', '-q');
  const fetchOne = (s) => again(`取 ${name} ${s.slice(0, 7)}`, async () => git(dir, 'fetch', '-q', '--depth', '1', repo, s));
  await fetchOne(head); git(dir, 'checkout', '-q', '--detach', head);
  let use = head, why = '最新一版，老网址上已经是它';
  if (head !== had) {
    const differ = [];
    for (const f of ['index.html', ...fs.readdirSync(path.join(dir, 'assets')).filter((f) => fs.statSync(path.join(dir, 'assets', f)).isFile()).map((f) => 'assets/' + f)]) {
      let b = null; try { b = await again('看老网址的 ' + f, () => get(live + f), 3); } catch (e) { console.log('  ' + e.message); }
      if (!b || sha(b) !== sha(fs.readFileSync(path.join(dir, f)))) { differ.push(f); break; }
    }
    if (differ.length) {
      console.log(`${name} ${head.slice(0, 7)} 还没在老网址上线（${differ[0]} 不一样）。`);
      if (a['if-new']) { out('new', false); return; }
      if (!had) stop(name + ' 最新一版还没在老网址上线，也没有上一版的记录可用。等它上线后重跑这一次。');
      await fetchOne(had); git(dir, 'checkout', '-q', '--detach', had); use = had; why = '线上正在用的那一版，新的还没在老网址上线';
    } else if (a['if-new']) {
      await fetchOne(had);
      let same = true; try { git(dir, 'diff', '--quiet', had, head, '--', 'index.html', 'assets'); } catch { same = false; }
      console.log(same ? name + ' 有新提交，但游戏文件没变，不用上线。' : `${name} 有新的一版：${had.slice(0, 7)} → ${head.slice(0, 7)}`);
      out('new', !same); out(key, head); return;
    }
  }
  console.log(`${name} 用 ${use.slice(0, 7)}（${why}）`); out(key, use);
}

function publish() {
  need('site', 'pages', 'source', 'faceoff', 'bladeshadow');
  const site = path.resolve(a.site), pages = path.resolve(a.pages);
  if (![a.source, a.faceoff, a.bladeshadow].every(isSha)) stop('--source、--faceoff、--bladeshadow 要是完整的提交编号。');
  const cname = (d) => { try { return fs.readFileSync(path.join(d, 'CNAME'), 'utf8').trim(); } catch { return ''; } };
  for (let turn = 1; ; turn++) {
    net('fetch', '-q', 'origin', '+refs/heads/gh-pages:refs/remotes/origin/gh-pages'); git(pages, 'checkout', '-q', '-f', '--detach', 'origin/gh-pages'); git(pages, 'clean', '-fdxq');
    if (cname(site) !== 'bbarcade.fun') stop('拼好的网站里 CNAME 不对，没有发。');
    const was = files(pages).filter((f) => f !== 'deploy.json'), will = files(site), byBot = /^上线来源：/m.test(git(pages, 'log', '-1', '--format=%B')) || !!byHandKnown(pages);
    const old = new Set(was), fresh = new Set(will);
    const changed = [...was.filter((f) => !fresh.has(f)).map((f) => '删 ' + f), ...will.filter((f) => !old.has(f)).map((f) => '新 ' + f),
      ...will.filter((f) => old.has(f) && !fs.readFileSync(path.join(site, f)).equals(fs.readFileSync(path.join(pages, f)))).map((f) => '改 ' + f)];
    console.log(changed.length ? `和线上比，${changed.length} 个文件不同：\n  ${changed.slice(0, 40).join('\n  ')}${changed.length > 40 ? '\n  …' : ''}` : '和线上比，网站文件一个都没变。');
    if (!byBot && changed.length && !a['by-hand']) stop('线上最新一版是有人手动发到 gh-pages 的，内容和 main 拼出来的不一样，所以停下了，线上没动。先把那一版的源码放进 main；确定不要那一版，就在 Actions 里手动跑一次「上线 bbarcade.fun」。');
    for (const f of was) if (!fresh.has(f)) fs.rmSync(path.join(pages, f));
    for (const f of will) { fs.mkdirSync(path.dirname(path.join(pages, f)), { recursive: true }); fs.copyFileSync(path.join(site, f), path.join(pages, f)); }
    fs.writeFileSync(path.join(pages, 'deploy.json'), JSON.stringify({ source: a.source, faceoff: a.faceoff, bladeshadow: a.bladeshadow, at: new Date().toISOString() }) + '\n');
    git(pages, 'add', '-A', '-f');
    git(pages, '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-q', '-m', `上线 ${a.source.slice(0, 7)}（FaceOff ${a.faceoff.slice(0, 7)}，刃影 ${a.bladeshadow.slice(0, 7)}）\n\n上线来源：${a.source}`);
    try { const mine = git(pages, 'rev-parse', 'HEAD'); net('push', '-q', 'origin', mine + ':refs/heads/gh-pages'); out('commit', mine); out('changed', changed.length); return; } catch (e) {
      const m = String(e.stderr || e.message);
      if (!/rejected|fetch first|non-fast-forward|cannot lock ref/.test(m)) stop('推不上 gh-pages：' + m.split('\n').filter(Boolean).slice(-2).join(' '));
      if (a.once) { console.log('刚好有人先发了一版，这次不发，下一轮再看。'); out('skipped', true); return; }
      if (turn >= 3) stop('连着三次都有人先发了一版，没有发成。重跑这一次就行。');
      console.log('刚好有人先发了一版，对着最新的再来一次。');
    }
  }
}

async function check() {
  need('site', 'pages');
  const mine = record(a.pages), t0 = Date.now(), repo = process.env.GITHUB_REPOSITORY; let asked = false, seen = '';
  for (;;) {
    const s = Math.round((Date.now() - t0) / 1000); let live = {};
    try { live = JSON.parse(await get(LIVE + 'deploy.json')); } catch (e) { live = { err: e.message }; }
    if (live.at === mine.at && live.source === mine.source) { console.log(`${s} 秒后，${LIVE} 已经是这一版。`); break; }
    const say = live.err || `还是 ${String(live.source).slice(0, 7)}`; if (say !== seen) { console.log(`${s} 秒：${say}`); seen = say; }
    if (s * 1000 > STEP * 9 && net('ls-remote', 'origin', 'refs/heads/gh-pages').split(/\s/)[0] !== git(a.pages, 'rev-parse', 'HEAD')) { console.log('这一版之后又有人发了新的一版，不用等这一版了。'); return; }
    if (!asked && s * 1000 > STEP * 12 && repo && process.env.GH_TOKEN) {
      asked = true;
      const r = await fetch(`https://api.github.com/repos/${repo}/pages/builds`, { method: 'POST', headers: { authorization: 'Bearer ' + process.env.GH_TOKEN, accept: 'application/vnd.github+json' } }).catch((e) => ({ status: e.message }));
      console.log(`${s} 秒：GitHub 还没更新，提醒它一次（${r.status}）`);
    }
    if (s * 1000 > STEP * 54) stop(`文件已经放到 gh-pages，但等了 9 分钟，${LIVE} 还不是这一版。看看 Actions 里的 pages build and deployment。`);
    await wait(STEP);
  }
  /* 每个页面和关键文件，和拼好的一个字节一个字节比 */
  const site = path.resolve(a.site), bad = [];
  const list = files(site).filter((f) => f !== 'CNAME' && f !== '.nojekyll' && (/\.(html|css|json|webmanifest)$/.test(f) || /^[^/]+$/.test(f) || /^(bb|changming|faceoff)\/[^/]+\.js$/.test(f)));
  const q = list.slice();
  await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) { const f = q.shift(); try { const b = await again(f, async () => { const x = await get(LIVE + f); if (sha(x) !== sha(fs.readFileSync(path.join(site, f)))) throw new Error('还是旧的'); return x; }, 5); void b; } catch (e) { bad.push(`${f}：${e.message}`); } } }));
  if (bad.length) stop(`线上有 ${bad.length} 个文件和拼好的不一样：${bad.slice(0, 5).join('；')}`);
  console.log(`线上 ${list.length} 个页面、样式和脚本，和拼好的一模一样。`);
}

await ({ faceoff: () => game('faceoff'), bladeshadow: () => game('bladeshadow'), publish, check }[cmd] || (() => { console.error('用法见文件开头。'); process.exit(2); }))();
