/* 锣鼓点：声音在 sound.js 里现算（不带任何音频文件），这里管什么时候敲、敲多响。 */
(function (root) {
  'use strict';
  const CM = root.CM;
  let ac = null, bus = null, on = true, warmed = false;
  const bufs = {}, last = {}, at = {};
  function getBus() {
    if (bus) return bus;
    const out = ac.createDynamicsCompressor ? ac.createDynamicsCompressor() : ac.createGain();
    if (out.threshold) { out.threshold.value = -10; out.knee.value = 8; out.ratio.value = 4; out.attack.value = 0.004; out.release.value = 0.2; }
    const master = ac.createGain(); master.gain.value = 0.8; out.connect(master); master.connect(ac.destination);
    let rev = null;
    try {   // 戏台的回响，左右耳各一份
      const l = CM.snd.room(ac.sampleRate, 5), r = CM.snd.room(ac.sampleRate, 11), ir = ac.createBuffer(2, l.length, ac.sampleRate);
      ir.getChannelData(0).set(l); ir.getChannelData(1).set(r);
      rev = ac.createConvolver(); rev.buffer = ir; const g = ac.createGain(); g.gain.value = 0.9; rev.connect(g); g.connect(out);
    } catch (e) { rev = null; }
    return (bus = { out, rev });
  }
  function buf(name, v) {
    const key = name + v; if (bufs[key]) return bufs[key];
    const d = CM.snd.render(name, v, ac.sampleRate), b = ac.createBuffer(1, d.length, ac.sampleRate);
    b.getChannelData(0).set(d); return (bufs[key] = b);
  }
  function play(name) {
    if (!on || !ac || ac.state !== 'running') return;
    try {
      const def = CM.snd.defs[name]; if (!def) return;
      const now = ac.currentTime; if (at[name] != null && now - at[name] < (def.gap || 0.03)) return; at[name] = now;
      let v = Math.floor(Math.random() * def.n); if (def.n > 1 && v === last[name]) v = (v + 1) % def.n; last[name] = v;   // 没有两下是一样的
      const B = getBus(), src = ac.createBufferSource(), g = ac.createGain();
      src.buffer = buf(name, v); src.playbackRate.value = 1 + (Math.random() * 2 - 1) * def.jit;
      g.gain.value = def.vol * (0.88 + Math.random() * 0.24); src.connect(g);
      let tail = g;
      if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = (Math.random() * 2 - 1) * 0.18; g.connect(p); tail = p; }
      tail.connect(B.out);
      if (B.rev) { const w = ac.createGain(); w.gain.value = def.wet; tail.connect(w); w.connect(B.rev); }
      src.start();
    } catch (e) { /* 没声音不碍事 */ }
  }
  /* 趁空闲先把声音算好，用到时不卡 */
  function warm() {
    if (warmed || !CM.snd) return; warmed = true;
    const jobs = []; CM.snd.names.forEach(n => { for (let v = 0; v < CM.snd.defs[n].n; v++) jobs.push([n, v]); }); jobs.sort((a, b) => a[1] - b[1]);
    const idle = root.requestIdleCallback ? f => root.requestIdleCallback(f, { timeout: 600 }) : f => setTimeout(f, 60);
    const step = () => { const j = jobs.shift(); if (!j || !ac) return; try { buf(j[0], j[1]); } catch (e) { return; } idle(step); };
    idle(step);
  }
  CM.audio = {
    play, set(v) { on = !!v; },
    /* 浏览器要等人点过一下才肯出声 */
    wake() { if (!on) return; try { const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return; if (!ac) ac = new AC(); if (ac.state === 'suspended') ac.resume(); warm(); } catch (e) { ac = null; } },
  };
})(typeof window !== 'undefined' ? window : globalThis);
