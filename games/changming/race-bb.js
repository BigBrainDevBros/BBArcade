/* 《长明》对台戏在 bbarcade 上的通道。两条路一起走，哪条通走哪条：
     中转  Supabase 实时通道的“广播”。只要登得进游戏就连得上，是主路。
     直连  两边浏览器之间直接连（WebRTC）。中转打嗝、额度用完时，牌子照样到。
   为什么不用“在场状态”：Supabase 规定每人 30 秒只许报 5 次，超了就把房间关掉，旧版一开锣就断就是这个。
   在 race.js 后面加载；要先有 vendor/supabase.js、bb-config.js、bb-auth.js。房间里不存任何东西。 */
(function (root) {
  'use strict';
  const CM = root.CM, BB = root.BB, A = BB && BB.auth;
  if (!CM || !CM.race || !A || !A.client) return;
  const sb = A.client, W = { sub: 9000, ack: 8000, first: 700, most: 15000, mesh: 4, ice: 2000, open: 12000 };
  const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  const uid = () => (A.user ? A.user.id : null);
  let fn = () => {}, known = false, gen = 0, code = '', my = '', last = null;
  if (A.ready && A.ready.then) A.ready.then(() => { known = true; fn('ready'); }, () => { known = true; });

  /* ---------- 中转 ---------- */
  let ch = null, up = false, tries = 0, timer = 0, busy = false;
  const lively = () => up || Object.keys(mesh).some(k => mesh[k].open);
  let told = false;
  const tell = () => { const v = lively(), path = { relay: up, direct: Object.keys(mesh).filter(k => mesh[k].open).length }; if (v !== told) { told = v; fn(v ? 'up' : 'down', null, path); } else if (v) fn('path', path); };
  /* 退干净了才能再进同名的：旧的那条关门时，会把同名的新房间一起从名单里划掉。最多等一秒半 */
  let clean = Promise.resolve();
  const cap = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise(res => setTimeout(res, ms))]);
  const close = (c, dead) => (clean = clean.then(async () => { if (dead) await cap(sb.realtime.disconnect(), 3000); await cap(c.unsubscribe(1500), 2000); try { c.teardown(); } catch (e) { /* 已经没了 */ } }));
  function hang(dead) { const c = ch; ch = null; up = false; clearTimeout(timer); if (c) close(c, dead || !sb.realtime.isConnected()); }
  /* 断了就整条换新的：库自己不会重进被服务器关掉的房间 */
  function again(me, soon, dead) { if (me !== gen) return; hang(dead); tell(); const w = soon ? 50 : Math.min(W.most, W.first * 2 ** tries++) * (0.7 + Math.random() * 0.6); timer = setTimeout(() => dial(me), w); }
  async function dial(me) {
    if (me !== gen) return; await clean; if (me !== gen || ch) return; if (!uid()) { fn('fail', 'auth'); return; }
    const c = (ch = sb.channel('cm5-' + code, { config: { broadcast: { self: false, ack: true } } }));
    const mine = () => me === gen && ch === c;
    c.on('broadcast', { event: 'c' }, m => { if (mine() && m && m.payload) hear(m.payload, 'relay'); });
    c.on('broadcast', { event: 'x' }, m => { if (mine() && m && m.payload) signal(m.payload); });
    timer = setTimeout(() => { if (mine() && !up) again(me); }, W.sub);
    c.subscribe(st => {
      if (!mine()) return;
      if (st === 'SUBSCRIBED') { if (up) return; clearTimeout(timer); up = true; tries = 0; const was = told; tell(); if (was) fn('up'); }   // 直连一直通着、中转刚回来：也补发一遍
      else again(me);
    });
  }
  /* 服务器会回“收到了”。一直不回，就是线还挂着、其实已经断了 */
  function relay(event, payload) {
    const c = ch, me = gen; if (!c || !up) return;
    let t = 0; const dead = new Promise(res => { t = setTimeout(() => res('timed out'), W.ack); });
    Promise.race([Promise.resolve(c.send({ type: 'broadcast', event, payload })), dead]).then(r => { clearTimeout(t); if (r !== 'ok' && me === gen && ch === c) again(me, true, r === 'timed out'); }, () => { clearTimeout(t); if (me === gen && ch === c) again(me); });
  }
  function hear(m, how) { if (JSON.stringify(m).length > 20000) return; if (m.k === 'c' && typeof m.t === 'string' && how === 'relay' && !m.bye) meet(m.t); fn('msg', m, how); }

  /* ---------- 直连：号小的那边先递话，话从中转捎过去 ---------- */
  const RTC = () => root.RTCPeerConnection;
  let mesh = {};
  const okTab = t => /^[a-z0-9]{6,24}$/.test(t);
  function meet(t) {
    if (!RTC() || !my || t === my || !okTab(t)) return; const p = mesh[t];
    if (p && (p.pc || p.next > Date.now() || p.n >= 5)) return;
    if (!p && Object.keys(mesh).filter(k => mesh[k].pc).length >= W.mesh) return;
    if (my < t) call(t);
  }
  function peer(t) {
    const me = gen, p = mesh[t] = mesh[t] || { n: 0, next: 0 }; if (p.pc) shutPeer(t);
    const pc = p.pc = new (RTC())({ iceServers: ICE }); p.n++; p.open = false;
    const mine = () => me === gen && p.pc === pc;
    p.fail = () => { if (!mine()) return; shutPeer(t); p.next = Date.now() + 4000 * 2 ** Math.min(p.n, 4); tell(); };
    pc.onconnectionstatechange = () => { if (!mine()) return; const s = pc.connectionState; if (s === 'failed' || s === 'closed') p.fail(); else if (s === 'disconnected') setTimeout(() => { if (mine() && pc.connectionState === 'disconnected') p.fail(); }, 5000); };
    p.wire = dc => { p.dc = dc; dc.onopen = () => { if (!mine()) return; p.open = true; p.n = 0; clearTimeout(p.t); const was = told; tell(); if (was && last) try { dc.send(JSON.stringify(last)); } catch (e) { /* 下一张再发 */ } }; dc.onclose = () => p.fail(); dc.onmessage = e => { if (!mine() || typeof e.data !== 'string' || e.data.length > 20000) return; let m; try { m = JSON.parse(e.data); } catch (err) { return; } if (m && typeof m === 'object') hear(m, 'direct'); }; };
    p.t = setTimeout(() => { if (mine() && !p.open) p.fail(); }, W.open);
    return p;
  }
  function shutPeer(t) { const p = mesh[t]; if (!p) return; clearTimeout(p.t); const pc = p.pc; p.pc = null; p.dc = null; p.open = false; if (pc) try { pc.close(); } catch (e) { /* 已经关了 */ } }
  const gathered = pc => new Promise(res => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, W.ice); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
  async function call(t) {
    const p = peer(t), pc = p.pc;
    try { p.wire(pc.createDataChannel('cm')); await pc.setLocalDescription(await pc.createOffer()); await gathered(pc); if (p.pc === pc) relay('x', { to: t, from: my, q: p.n, type: 'offer', sdp: pc.localDescription.sdp }); } catch (e) { if (p.pc === pc) p.fail(); }
  }
  async function signal(m) {
    if (!RTC() || m.to !== my || typeof m.from !== 'string' || !okTab(m.from) || typeof m.sdp !== 'string' || m.sdp.length > 12000) return;
    if (m.type === 'offer' && m.from < my) {
      if (!mesh[m.from] && Object.keys(mesh).length >= W.mesh) return;
      const p = peer(m.from), pc = p.pc;
      try { pc.ondatachannel = e => p.wire(e.channel); await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc); if (p.pc === pc) relay('x', { to: m.from, from: my, type: 'answer', sdp: pc.localDescription.sdp }); } catch (e) { if (p.pc === pc) p.fail(); }
    } else if (m.type === 'answer' && my < m.from) { const p = mesh[m.from]; if (p && p.pc && p.pc.signalingState === 'have-local-offer') try { await p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); } catch (e) { p.fail(); } }
  }

  /* ---------- 装上 ---------- */
  function poke() { if (!code) return; if (!up) { tries = 0; if (ch || timer) again(gen, true, true); } else if (last) relay('c', last); }
  const link = {
    kind: 'bb', uid,
    ready: () => (!known ? 'wait' : uid() ? 'ok' : 'off'),
    on(f) { fn = f; },
    join(name) { gen++; hang(); Object.keys(mesh).forEach(shutPeer); mesh = {}; told = false; tries = 0; last = null; code = name; dial(gen); },
    send(m) {
      if (m.t) my = m.t; if (m.k === 'c') last = m;
      relay('c', m); const s = JSON.stringify(m);
      Object.keys(mesh).forEach(k => { const d = mesh[k].dc; if (mesh[k].open && d && d.readyState === 'open') try { d.send(s); } catch (e) { mesh[k].fail(); } });
    },
    leave() {
      const c = ch, m = mesh; if (c) { const w = cap(new Promise(() => {}), 300); clean = clean.then(() => w); close(c); } gen++; code = ''; ch = null; up = false; told = false; last = null; mesh = {}; clearTimeout(timer); timer = 0;
      setTimeout(() => { Object.keys(m).forEach(k => { clearTimeout(m[k].t); if (m[k].pc) try { m[k].pc.close(); } catch (e) { /* 已经关了 */ } }); }, 300);   // 让最后那句“我走了”先出门
    },
    poke, W, ICE,
    _: { get up() { return up; }, get mesh() { return mesh; } },
  };
  if (root.addEventListener) { root.addEventListener('online', poke); if (root.document) root.document.addEventListener('visibilitychange', () => { if (!root.document.hidden) poke(); }); }
  CM.race.use(link);
})(window);
