#!/usr/bin/env node
/* 网站更新后，回来的玩家拿到的是不是新文件：node tests/sw.mjs <拼好的网站文件夹>
   用假的缓存和假的网络跑一遍 sw.js：先存下旧的，再换成新的，看给的是哪一份；断网时要还能给出存着的。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const SITE = path.resolve(process.argv[2]), on = {}, box = new Map();
let net = '旧', offline = false;
const abs = (r) => new URL(typeof r === 'string' ? r : r.url, 'https://bbarcade.fun/').href;
const cache = { put: async (r, res) => { box.set(abs(r), await res.text()); }, addAll: async () => {} };
const self = { location: new URL('https://bbarcade.fun/sw.js'), addEventListener: (k, f) => { on[k] = f; }, skipWaiting() {}, clients: { claim() {} } };
vm.runInNewContext(fs.readFileSync(path.join(SITE, 'sw.js'), 'utf8'), {
  self, URL, Response, Promise,
  caches: { open: async () => cache, keys: async () => [], match: async (r) => (box.has(abs(r)) ? new Response(box.get(abs(r))) : undefined) },
  fetch: async () => { if (offline) throw new Error('断网'); return new Response(net); },
});
const ask = async (u, mode = 'no-cors') => {
  let p; on.fetch({ request: { url: abs(u), method: 'GET', mode }, respondWith: (x) => { p = x; } });
  const t = await (await p).text(); await new Promise((r) => setTimeout(r, 5)); return t;
};

const live = ['faceoff/assets/pack-00.js', 'bb/bb-auth.js', 'style.css', 'hub.js'];
for (const u of live) assert.equal(await ask(u), '旧');
assert.equal(await ask('changming/', 'navigate'), '旧'); assert.equal(await ask('changming/main.js?v=1'), '旧');
net = '新';
for (const u of live) assert.equal(await ask(u), '新', u + ' 更新后还是旧的');
assert.equal(await ask('changming/', 'navigate'), '新');
assert.equal(await ask('changming/main.js?v=2'), '新');
offline = true;
for (const u of live) assert.equal(await ask(u), '新', u + ' 断网时没有用存着的');
assert.equal(await ask('changming/', 'navigate'), '新');
console.log('更新后拿到的都是新的，断网时用存着的');
