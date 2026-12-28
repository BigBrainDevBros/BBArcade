#!/usr/bin/env node
/* 整站能不能发的底线检查，不用装东西：node --experimental-vm-modules --no-warnings tests/site.mjs <拼好的网站文件夹>
   该有的页面和域名文件都在；每个脚本语法都对；页面、样式里写的本站文件都找得到。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const SITE = path.resolve(process.argv[2] || '.');
let good = 0; const bad = [];
const ok = (yes, what) => { if (yes) good++; else { bad.push(what); console.log('  ✗ ' + what); } };
const has = (f) => fs.existsSync(path.join(SITE, f)) && fs.statSync(path.join(SITE, f)).size > 0;

ok(has('CNAME') && fs.readFileSync(path.join(SITE, 'CNAME'), 'utf8').trim() === 'bbarcade.fun', 'CNAME 要在，写着 bbarcade.fun');
ok(fs.existsSync(path.join(SITE, '.nojekyll')), '.nojekyll 要在');
for (const f of ['index.html', '404.html', 'hub.js', 'style.css', 'favicon.ico', 'bb/vendor/supabase.js', 'bb/bb-config.js', 'bb/bb-auth.js', 'bb/bb-account.js',
  'changming/index.html', 'changming/main.js', 'changming/gate.js', 'changming/cloud-bb.js', 'zhapiville/index.html', 'zhapiville/src/main.js', 'zhapiville/gate.js',
  'zhapiville/cloud-save.js', 'zhapiville/version.json', 'cozyville/index.html', 'faceoff/index.html', 'faceoff/hub-link.js', 'faceoff/assets/boot.js']) ok(has(f), f + ' 要在，而且不是空的');

const all = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === '.git') continue; const p = path.join(d, e.name); ok(!e.isSymbolicLink(), path.relative(SITE, p) + ' 不能是链接'); if (e.isDirectory()) walk(p); else all.push(p); } })(SITE);

/* 语法：先当普通脚本读，读不了再当模块读 */
for (const p of all.filter((p) => p.endsWith('.js'))) {
  const src = fs.readFileSync(p, 'utf8'); let err = null;
  try { new vm.Script(src, { filename: p }); } catch (e) { try { new vm.SourceTextModule(src, { identifier: p }); } catch (e2) { err = /import|export|await/.test(e.message) ? e2 : e; } }
  ok(!err, path.relative(SITE, p) + ' 语法不对：' + (err && err.message));
}
for (const p of all.filter((p) => /\.(json|webmanifest)$/.test(p))) { let e = null; try { JSON.parse(fs.readFileSync(p, 'utf8')); } catch (x) { e = x; } ok(!e, path.relative(SITE, p) + ' 不是正确的 JSON'); }

/* 页面里的 src、href，样式里的 url()，只看本站的 */
const local = (u) => u && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u) && !/[${}<>]/.test(u);
const find = (from, u) => { u = decodeURI(u.replace(/[?#].*$/, '').replace(/&amp;/g, '&')); if (!u) return true; let t = u.startsWith('/') ? path.join(SITE, u) : path.resolve(path.dirname(from), u); if (!t.startsWith(SITE)) return false; if (fs.existsSync(t) && fs.statSync(t).isDirectory()) t = path.join(t, 'index.html'); return fs.existsSync(t); };
for (const p of all) {
  let list = [];
  if (p.endsWith('.html') && !p.includes(path.sep + 'cozyville' + path.sep)) { const s = fs.readFileSync(p, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g, '$1'); list = [...s.matchAll(/<(?:script|link|img|a|source|audio)\b[^>]*?\s(?:src|href)="([^"]*)"/g)].map((m) => m[1]); }
  else if (p.endsWith('.css')) list = [...fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]);
  for (const u of new Set(list)) if (local(u)) ok(find(p, u), `${path.relative(SITE, p)} 里写的 ${u} 找不到`);
}
console.log(`${good} 项通过，${bad.length} 项不对`);
process.exit(bad.length ? 1 : 0);
