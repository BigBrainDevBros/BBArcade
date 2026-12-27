/* 守家门（浏览器这一半）：站在自己家门口，一波一波的怪冲过来，打完一波挑一样变强，最后一只史莱姆王。
   数都在 data/rush.js，打赢了记账在 rules/rush.js，三选一的卡片和血条在 ui/rush.js。
   - 场子：自家院子加门口那一截路（fence）。打的时候人出不去，也没有怪以外的东西能掉心。
   - 只有“出招”才伤人：每只怪先摆个架势（身子压扁、头顶一个叹号、地上画出要打哪儿），看见了就躲得开。平时挨着不掉心。
   - 翻滚：滚的那一下打不着；刚好在挨打那一瞬间滚开，四周慢下来一小会儿，下一刀双倍。
   - 手感：顿帧、闪白、弹开、溅一地、数字、镜头抖，最后一只倒下时慢一拍。
   - 野外打怪是 combat.js，两边不同时开。坐标是“活动坐标”，换原点由 shift 平移。出错就整个收掉，别的照常玩。 */
import { Z, zOf, Layer, TILE } from '../engine/gfx.js';
import { MOVE } from '../data/content.js';
import { RUSH, RUSH_KINDS, RUSH_WAVES, RUSH_BOSS, BOONS } from '../data/rush.js';

const DIRV = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const NOOP = { on: () => false, view: () => null, start: () => false, stop() {}, enter() {}, shift() {}, control: () => false, update() {}, draw() {}, frozen: () => false, fence: () => false, shake: () => ({ x: 0, y: 0 }), weapon: () => null, swinging: () => null, swings: () => 0, hides: () => false, choose() {}, retry() {}, mood: () => null, at: () => null, hint: () => null, use() {}, trophy: () => null, debug: () => null };
const FLAT = 0.62;                        /* 地上的圈是压扁的：竖着只有横着的这么多 */
const GOO = { slime: [0.49, 0.78, 0.36], mini: [0.72, 0.5, 0.86], slimep: [0.72, 0.5, 0.86], shroom: [0.86, 0.36, 0.3], puff: [0.85, 0.93, 1], boss: [0.45, 0.74, 0.35] };

export function createRush(ctx) {
  try { return makeRush(ctx); } catch (e) { console.warn('[rush] 守家门没开：' + (e && e.message)); return NOOP; }
}

function makeRush({ game, art, gfx, input, player, effects, cur, plot, tryMove, toWorld, home }) {
  if (!art.has('slime_idle_0') || !art.has('boss_idle_0') || !art.has('rush_bang')) throw new Error('图没加载出来');
  const R = game.rules, glow = new Layer(gfx.scene, 220, 'soft', 2), bodies = new Layer(gfx.scene, 90, 'blend', 1);
  let s = null, broken = false, time = 0, swingsN = 0;
  const sfx = (n) => { try { game.sfx.play(n); } catch (e) { /* 不管 */ } };
  const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const lv = (id) => (s && s.boons[id]) || 0;
  const now = () => (game.now ? game.now() : Date.now());
  const live = (m) => m.st !== 'dying' && m.st !== 'gone';
  const say = (type, more) => game.emit('rush', { type, ...view(), ...more });

  /* ---------------- 开始、收场 ---------------- */
  /** 从第几夜打起；boons、wave 有就接着上次的打（刷新了页面） */
  function start({ night = 1, wave = 0, boons = {} } = {}) {
    const p = plot(), region = cur(); if (!p || !region || region.map.indoor || (home && !home())) return false;
    const tier = tierNo();
    s = { phase: 'intro', t: 0, night, wave: Math.max(0, Math.min(RUSH_WAVES.length, wave)), boons: {}, tier, gate: { x: p.gate.x, y: p.gate.y },
      mobs: [], shots: [], drops: [], bits: [], nums: [], fx: [], waves: [], ghosts: [], queue: [], cap: 3, bold: 1, gap: 0,
      hp: RUSH.hp, max: RUSH.hp, inv: 1.2, push: [0, 0], roll: null, rollCd: 0, rollBuf: 0, swing: null, swingBuf: 0, combo: 0, comboT: 0, cuts: 0, sharp: 0, slow: 0, slowK: 1, stop: 0, sh: 0, shA: 0,
      fails: 0, bossFails: 0, kills: 0, secs: 0, offer: null, orb: 0, boss: null, field: null, fieldKey: '', plot: p, box: boxOf(p, region) };
    for (const id in boons) if (BOONS[id]) for (let i = 0; i < Math.min(BOONS[id].max, boons[id]); i++) gain(id);
    try { if (R.fullView(game.state, now())) s.max += 2; } catch (e) { /* 没有就算了 */ }      /* 吃饱了来：多一颗心 */
    s.hp = s.max;
    if (tier === 0 && player.dir === 'up') player.dir = 'down';
    hp(); say('start'); return true;
  }
  /* 最好的那把剑是第几档；没有就先借一把木剑 */
  function tierNo() { let w = null; try { w = R.weaponOf(game.state); } catch (e) { w = null; } return w ? Math.max(1, ['wood', 'copper', 'iron', 'gold'].indexOf(w.replace('sword_', '')) + 1) : 0; }
  const blade = () => ['wood', 'wood', 'copper', 'iron', 'gold'][s ? s.tier : 0];
  function stop(why) {
    if (!s) return; const v = view(); s = null; bodies.begin().end(); glow.begin().end();
    game.emit('hp', { hp: RUSH.hp, max: RUSH.hp, wild: false }); game.emit('rush', { ...v, type: 'end', phase: 'off', why: why || 'stop' });
  }
  const hp = () => game.emit('hp', { hp: Math.max(0, s.hp), max: s.max, wild: true });
  /** 场子：以自家院门为中心，左右各 13 格，上到院子里，下到路边。别人家的院子不算 */
  function boxOf(p, region) {
    const others = region.map.plots.filter((q) => q.slot !== p.slot).map((q) => ({ x0: q.ox * TILE, x1: (q.ox + 10) * TILE, y0: q.oy * TILE - 24, y1: (q.oy + 11.4) * TILE }));
    return { x0: Math.max(10, p.gate.x - 13 * TILE), x1: Math.min(region.pxW - 10, p.gate.x + 13 * TILE), y0: p.gate.y - 9.5 * TILE, y1: Math.min(region.pxH - 6, p.gate.y + 6 * TILE), others };
  }
  const outside = (x, y) => { const b = s.box; return x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1 || b.others.some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1); };
  function wall(x, y) { const r = cur(); return !r || outside(x, y) || r.blockedIn(x - 3, y - 3, x + 3, y); }
  /** 主角往外迈的那一步拦住；本来就在外头（刚传送过来）就放他进来 */
  const fence = (x, y) => !!s && outside(x, y) && !outside(player.x, player.y);

  /* ---------------- 一波一波 ---------------- */
  function openWave() {
    const w = RUSH_WAVES[s.wave]; s.phase = 'wave'; s.t = 0; s.gap = 0; s.queue = []; s.cap = w.cap; s.bold = w.bold;
    for (const k in w.kinds) for (let i = 0; i < w.kinds[k]; i++) s.queue.push(k);
    for (let i = s.queue.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [s.queue[i], s.queue[j]] = [s.queue[j], s.queue[i]]; }
    /* 这一波新来的那种，头一个就露面，让人先认识它 */
    const seen = new Set(RUSH_WAVES.slice(0, s.wave).flatMap((q) => Object.keys(q.kinds))), fresh = s.queue.findIndex((k) => !seen.has(k));
    if (fresh > 0) s.queue.unshift(...s.queue.splice(fresh, 1));
    sfx('partygo'); say('wave');
  }
  function openBoss() {
    s.phase = 'boss'; s.t = 0; s.cap = 5; s.bold = 1; s.queue = [];
    const at = spotNear(player.x + (player.x > (s.box.x0 + s.box.x1) / 2 ? -96 : 96), Math.max(s.gate.y + 34, player.y)), hpMax = Math.round(RUSH_BOSS.hp * (1 + RUSH.night * (s.night - 1)) * Math.max(0.6, 1 - 0.12 * s.bossFails));      /* 倒在它手里一回，它就少一成多的血：别让人卡死在最后一关 */
    s.boss = Object.assign(body('boss', at.x, at.y, { hp: hpMax, speed: 0, hit: 2, r: RUSH_BOSS.r, ai: 'boss', firm: true }), { h: 230, st: 'fall', goal: at, turn: 0, rage: false });
    s.mobs.push(s.boss); sfx('bell'); say('boss');
  }
  const body = (k, x, y, def) => ({ k, def, x, y, h: 0, vh: 0, hp: def.hp, max: def.hp, st: 'walk', t: 0, dx: 1, dy: 0, kx: 0, ky: 0, flash: 0, stun: 0, dizzy: 0, flip: x > player.x, gait: rnd(), cd: rnd(0.2, 0.9), burn: 0, burnT: 0, burnN: 0, cold: 0, orbAt: -9, size: def.size || 1, ph: rnd(9), wob: 0 });
  /** 找一块离 (x, y) 最近、站得住的地方 */
  function spotNear(x, y) {
    if (!wall(x, y)) return { x, y };
    for (let r = 8; r < 170; r += 8) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, nx = x + Math.cos(a) * r, ny = y + Math.sin(a) * r * 0.7; if (!wall(nx, ny)) return { x: nx, y: ny }; }
    return { x: s.gate.x, y: s.gate.y + 22 };
  }
  /* 怪从哪儿来：路的两头、墙外头，跳着进来。落在离人不太近也不太远的地方 */
  function spawn(k, at) {
    const def = RUSH_KINDS[k], hard = (1 + RUSH.night * (s.night - 1)) * (1 + RUSH.grow * Math.min(s.wave, RUSH_WAVES.length - 1));
    let p = at; if (!p) for (let i = 0; i < 24 && !p; i++) { const side = Math.random() < 0.5 ? -1 : 1, q = { x: player.x + side * rnd(92, 165), y: s.gate.y + rnd(8, 62) }; if (!wall(q.x, q.y)) p = q; }
    if (!p) { const q = spotNear(s.gate.x + (player.x > s.gate.x ? -120 : 120), s.gate.y + 34); p = q; }
    const m = body(k, p.x, p.y, { ...def, hp: Math.round(def.hp * hard) });
    m.st = 'jump'; m.from = at ? { x: at.fx ?? p.x, y: at.fy ?? p.y } : { x: p.x + Math.sign(p.x - player.x) * 70, y: p.y + rnd(-10, 40) }; m.to = p; m.x = m.from.x; m.y = m.from.y; m.t = 0;
    s.mobs.push(m); return m;
  }
  function landing() { for (let i = 0; i < 24; i++) { const side = Math.random() < 0.5 ? -1 : 1, q = { x: player.x + side * rnd(60, 130), y: player.y + rnd(-34, 44) }; if (!wall(q.x, q.y) && far(Math.floor(q.x / TILE), Math.floor((q.y - 2) / TILE)) < 40) return q; } return spotNear(player.x, player.y + 20); }
  /* 走不到人跟前、或者剩最后几只还老打不着：让它重新跳到人附近，免得一波打不完 */
  function stray(m, dt) {
    m.cut = far(Math.floor(m.x / TILE), Math.floor((m.y - 2) / TILE)) >= 999 ? (m.cut || 0) + dt : 0; m.quiet = (m.quiet || 0) + dt;
    if (m.st !== 'walk' || (m.cut < 2.5 && !(m.quiet > 11 && !s.queue.length && s.mobs.filter(live).length <= 3))) return false;
    m.cut = m.quiet = 0; m.from = { x: m.x, y: m.y }; m.to = landing(); m.st = 'jump'; m.t = 0; return true;
  }
  /* 打完一波挑三样：没叠满的里头挑；头两回一定有一样一眼看得出来的 */
  function deal() {
    const pool = Object.keys(BOONS).filter((id) => lv(id) < BOONS[id].max), out = [], take = (l) => { if (!l.length) return; const id = l[(Math.random() * l.length) | 0]; out.push(id); pool.splice(pool.indexOf(id), 1); };
    if (s.wave <= 2) { take(pool.filter((id) => BOONS[id].show)); if (s.wave <= 1) take(pool.filter((id) => BOONS[id].show)); }
    else take(pool.filter((id) => lv(id) > 0));                      /* 往后总有一样是接着叠的，打法才成形 */
    while (out.length < 3 && pool.length) take(pool);
    for (let i = out.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  function gain(id) { s.boons[id] = lv(id) + 1; if (id === 'heart') { s.max += 2; s.hp = s.max; } }
  function choose(id) {
    if (!s || s.phase !== 'pick' || !s.offer.includes(id)) return false;
    gain(id); s.offer = null; s.phase = 'ready'; s.t = 0; sfx('crown'); ring(player.x, player.y - 8, 46, [1, 0.86, 0.4]); burst(player.x, player.y - 10, [1, 0.86, 0.45], 14);
    if (id === 'orbit') s.orb = 0; hp(); say('chose', { id }); return true;
  }
  /** 倒下了再来：这一波重打，挑过的都还在；连着倒下就多给一颗心 */
  function retry() {
    if (!s || s.phase !== 'lost') return false;
    s.fails++; if (s.wave >= RUSH_WAVES.length) s.bossFails++; if (s.fails > 1 && s.max < 20) s.max += 2;
    Object.assign(s, { hp: s.max, mobs: [], shots: [], drops: [], waves: [], boss: null, inv: 1.6, phase: 'ready', t: 0, slow: 0, roll: null, swing: null, push: [0, 0] });
    player.x = s.gate.x; player.y = s.gate.y + 14; player.anim = 'idle'; player.lock = 0; hp(); say('again'); return true;
  }

  /* ---------------- 主角 ---------------- */
  /** 每帧由 updatePlayer 叫。回 true = 这一帧的走路、出手都归这儿管 */
  function control(dt, paused) {
    if (!s) return false; if (paused) { player.moving = false; return true; }
    if (s.phase === 'pick' || s.phase === 'lost') { player.moving = false; input.takeTaps(); player.update(dt); return true; }
    const a = input.axis(), len = Math.hypot(a.x, a.y), taps = input.takeTaps(), h = input.hold();
    s.rollCd -= dt; s.rollBuf -= dt; s.swingBuf -= dt; s.comboT -= dt; if (s.comboT <= 0 && !s.swing) s.combo = 0;
    if (input.pressed('ShiftLeft') || input.pressed('ShiftRight') || input.pressed('KeyK')) s.rollBuf = 0.18;
    if (input.pressed('Space') || input.pressed('KeyE') || input.pressed('KeyJ') || input.pressed('Enter')) { s.swingBuf = 0.22; s.aim = null; }
    for (const t of taps) { s.swingBuf = 0.22; s.aim = toWorld(t.x, t.y); }
    const mouse = h && !h.over; if (mouse && !s.mouseDown) { s.swingBuf = 0.22; s.aim = toWorld(h.x, h.y); } s.mouseDown = !!mouse;
    if (mouse) s.aim = toWorld(input.pointer.x, input.pointer.y);
    const keep = input.held('Space') || input.held('KeyE') || input.held('KeyJ') || mouse;

    if (s.rollBuf > 0 && s.rollCd <= 0 && !s.roll) {
      const v = len ? [a.x / len, a.y / len] : DIRV[player.dir];
      s.roll = { t: 0, x: v[0], y: v[1], hit: new Set(), dodged: false }; s.rollBuf = 0; s.rollCd = RUSH.roll.cool + RUSH.roll.t - 0.2 * lv('nimble'); s.swing = null;
      if (Math.abs(v[0]) > 0.3) player.dir = v[0] > 0 ? 'right' : 'left'; else player.dir = v[1] > 0 ? 'down' : 'up';
      sfx('roll'); puff(player.x, player.y); say('roll');
    }
    if (s.roll) {
      const q = s.roll; q.t += dt; const k = Math.min(1, q.t / RUSH.roll.t), v = (RUSH.roll.far / RUSH.roll.t) * (1.5 - k);
      tryMove(q.x * v * dt, q.y * v * dt); player.moving = false;
      if ((q.g = (q.g || 0) + dt) > 0.05) { q.g = 0; s.ghosts.push({ x: player.x, y: player.y, dir: player.dir, t: 0, k }); }
      if (lv('spike')) for (const m of s.mobs) if (live(m) && !q.hit.has(m) && m.h < 16 && near(m, player.x, player.y - 6, 17)) { q.hit.add(m); strike(m, 5 + 5 * lv('spike'), q.x, q.y, 1.1); }
      if (q.t >= RUSH.roll.t) { s.roll = null; puff(player.x, player.y); }
      player.update(dt); return true;
    }
    if (s.swing) { s.swing.t += dt; if (!s.swing.hit && s.swing.t >= 0.05) { s.swing.hit = true; cut(s.swing); } if (s.swing.t > 0.28) s.swing.show = false; if (s.swing.t >= s.swing.len) s.swing = null; }
    if (!s.swing && (s.swingBuf > 0 || (keep && s.phase !== 'intro'))) begin(a, len);
    const pace = MOVE.walk * RUSH.pace * (s.swing ? 0.42 : 1) * dt;
    if (len) { player.moving = tryMove((a.x / len) * pace, (a.y / len) * pace); if (!s.swing) player.dir = Math.abs(a.x) > Math.abs(a.y) + 0.01 ? (a.x > 0 ? 'right' : 'left') : a.y > 0 ? 'down' : 'up'; player.rate = 1.15; if (player.moving && (player.stepT += dt * 1.15) > 0.245) { player.stepT = 0; sfx('step'); } }
    else player.moving = false;
    if (Math.abs(s.push[0]) + Math.abs(s.push[1]) > 3) { tryMove(s.push[0] * dt, s.push[1] * dt); const k = Math.exp(-11 * dt); s.push[0] *= k; s.push[1] *= k; }
    player.update(dt); return true;
  }
  const reach = () => RUSH.reach * (1 + 0.24 * lv('reach'));
  const near = (m, x, y, r) => Math.hypot(m.x - x, (m.y - 5 * m.size - y) / 0.85) < r + m.def.r;
  const dist = (m) => Math.hypot(m.x - player.x, m.y - player.y) - m.def.r;
  /* 出刀：鼠标点哪儿就朝哪儿，不然朝最近的那只；都没有就朝面前 */
  function begin(a, len) {
    let vx = DIRV[player.dir][0], vy = DIRV[player.dir][1], best = null, bd = reach() + 16;
    if (s.aim) { const dx = s.aim.x - player.x, dy = s.aim.y - (player.y - 8), d = Math.hypot(dx, dy); if (d > 4) { vx = dx / d; vy = dy / d; } }
    else if (len) { vx = a.x / len; vy = a.y / len; }
    for (const m of s.mobs) { if (!live(m) || m.h > 20) continue; let d = dist(m); if (d > reach() + 16) continue; const dx = m.x - player.x, dy = m.y - player.y, q = Math.hypot(dx, dy) || 1; d -= ((dx * vx + dy * vy) / q) * (s.aim || len ? 22 : 7); if (d < bd) { bd = d; best = m; } }
    if (best) { const dx = best.x - player.x, dy = best.y - player.y, d = Math.hypot(dx, dy) || 1; vx = dx / d; vy = dy / d; const lean = Math.max(0, Math.min(1, (dist(best) - 6) / 16)); s.push[0] += vx * 95 * lean; s.push[1] += vy * 95 * lean; }
    player.dir = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : vy > 0 ? 'down' : 'up';
    const i = s.combo, len2 = (i === 2 ? RUSH.swing * 1.35 : RUSH.swing) * Math.pow(0.86, lv('haste'));
    s.swing = { t: 0, i, x: vx, y: vy, dir: player.dir, hit: false, show: true, len: len2 }; s.swingBuf = 0; s.combo = (i + 1) % 3; s.comboT = RUSH.combo; swingsN++;
    player.play('use', 150); sfx(i === 2 ? 'swing3' : 'swing');
  }
  function cut(w) {
    const last = w.i === 2, spin = last && lv('whirl'), far = reach() + (last ? 5 : 0) + (spin ? 4 + 7 * lv('whirl') : 0), px = player.x, py = player.y - 6;
    const base = RUSH.dmg[w.i] + RUSH.tier[s.tier] + 1.6 * lv('heavy') + (spin ? 2 * lv('whirl') : 0); let any = 0; s.cuts++;
    if (spin) s.fx.push({ k: 'spin', x: px, y: player.y - 7, t: 0, life: 0.3, r: far + 4 });
    else if (last) s.fx.push({ k: 'arc', x: px + w.x * 10, y: py + w.y * 8, t: 0, life: 0.16, dir: w.dir });
    for (const m of [...s.mobs]) {
      if (!live(m) || m.h > 20 || !near(m, px, py, far)) continue;
      const dx = m.x - px, dy = m.y - 5 - py, d = Math.hypot(dx, dy) || 1; if (!spin && d > 11 + m.def.r && (dx * w.x + dy * w.y) / d < 0.15) continue;
      let n = base; const gold = s.sharp > 0 || (lv('crit') && Math.random() < 0.14 * lv('crit')); if (gold) n *= 2;
      strike(m, n, dx / d, dy / d, last ? 1.5 : 1, gold || last); any++;
      if (lv('burn') && live(m)) { m.burn = lv('burn'); m.burnT = 2.1; } if (lv('frost') && live(m)) m.cold = 1.4 + 0.8 * lv('frost');
    }
    /* 刀风能打散飞过来的雪球 */
    for (const b of s.shots) if (!b.mine && Math.hypot(b.x - px, b.y - b.h - py) < far + 4) { b.dead = true; any++; burst(b.x, b.y - b.h, [0.9, 0.96, 1], 8); }
    if (any) { if (s.sharp > 0) s.sharp = 0; s.push[0] -= w.x * 30; s.push[1] -= w.y * 30; }
    if (last && lv('blade')) { const n = lv('blade') > 2 ? 3 : 1; for (let i = 0; i < n; i++) { const g = Math.atan2(w.y, w.x) + (i - (n - 1) / 2) * 0.42; s.shots.push({ mine: true, x: px, y: player.y, h: 7, vx: Math.cos(g) * 235, vy: Math.sin(g) * 235, t: 0, life: 0.62, dmg: 5 + 3 * lv('blade'), hit: new Set() }); } sfx('blade'); }
    if (lv('bolt') && s.cuts % 4 === 0) bolt();
  }
  /* 引雷：劈最近的一只，再跳到旁边的 */
  function bolt() {
    let x = player.x, y = player.y, n = lv('bolt'), from = null; const done = new Set(), l = s.mobs.filter((m) => live(m) && m.h < 60);
    for (let i = 0; i < n + 1; i++) {
      let b = null, bd = i ? 74 : 150; for (const m of l) { if (done.has(m)) continue; const d = Math.hypot(m.x - x, m.y - y); if (d < bd) { bd = d; b = m; } } if (!b) break;
      done.add(b); s.fx.push({ k: 'bolt', x: b.x, y: b.y, t: -i * 0.06, life: 0.26 }); if (from) s.fx.push({ k: 'link', x: from.x, y: from.y - 8, x2: b.x, y2: b.y - 8, t: -i * 0.06, life: 0.16 });
      strike(b, 7 + 4 * n, 0, 0, 0.4, true, true); x = b.x; y = b.y; from = { x, y };
    }
    if (done.size) { sfx('zap'); shake(2.5, 0.14); }
  }

  /* ---------------- 打中、打倒 ---------------- */
  function strike(m, n, ux, uy, kick, big, quiet) {
    if (!live(m) || m.st === 'roar' || (m.k === 'boss' && m.st === 'fall')) return;
    if (m.dizzy > 0) n *= 1.5; n = Math.max(1, Math.round(n)); m.hp -= n; m.quiet = 0; m.flash = 0.08; m.wob = 0.22;
    const firm = m.def.firm; if (!(m.st === 'act' && m.def.ai === 'dash')) { const kb = (firm ? (m.k === 'boss' ? 0 : 60) : 150) * kick; m.kx += ux * kb; m.ky += uy * kb; }
    if (!firm && m.st !== 'jump') { m.stun = Math.max(m.stun, 0.24); if (m.st === 'tell') { m.st = 'walk'; m.cd = 0.5; } }      /* 架势摆到一半被砍，就摆不成了 */
    s.nums.push({ n, x: m.x + rnd(-4, 4), y: m.y - (m.k === 'boss' ? 40 : 14 * m.size), t: 0, gold: big });
    if (art.anim('hit')) effects.push({ anim: 'hit', x: Math.round(m.x - ux * m.def.r * 0.6), y: Math.round(m.y - 6 * m.size - uy * 4), t: 0 });
    burst(m.x, m.y - 6, GOO[m.k] || GOO.slime, m.k === 'boss' ? 5 : 3, ux * 70, uy * 40);
    if (m.hp <= 0) { kill(m); return; }
    if (!quiet) { s.stop = Math.max(s.stop, big ? 0.07 : 0.045); shake(big ? 2.2 : 1.3, 0.1); sfx(m.k === 'boss' ? 'slimehit' : 'squish'); }
    if (m.k === 'boss') say('hp');
  }
  function kill(m) {
    m.st = 'dying'; m.t = 0; s.kills++;
    if (m.k === 'boss') return felled(m);
    burst(m.x, m.y - 6, GOO[m.k], 12 * m.size, 0, 0, 1.4); s.fx.push({ k: 'stain', x: m.x, y: m.y, t: 0, life: 5, tint: GOO[m.k], r: rnd(0.7, 1.1) * m.size }); ring(m.x, m.y - 5, 20 * m.size, [1, 1, 1]);
    s.stop = Math.max(s.stop, 0.075); shake(2.6, 0.14); sfx('pop');
    if (m.def.split) for (let i = 0; i < m.def.split; i++) { const g = rnd(6.28), q = spotNear(m.x + Math.cos(g) * 24, m.y + Math.sin(g) * 15); spawn('mini', { ...q, fx: m.x, fy: m.y }); }
    const low = s.hp <= 4 ? 0.1 : 0; if (Math.random() < 0.07 + low + 0.09 * lv('leech')) s.drops.push({ x: m.x, y: m.y, h: 6, vh: 90, t: 0 });
    /* 这一波最后一只：慢一拍 */
    if (s.phase === 'wave' && !s.queue.length && !m.def.split && s.mobs.every((q) => !live(q))) { s.slow = 0.7; s.slowK = 0.22; s.stop = 0.12; shake(4, 0.2); sfx('lastpop'); }
  }
  function felled(b) {
    s.slow = 1.5; s.slowK = 0.25; s.stop = 0.2; shake(6, 0.7); sfx('bossdown'); s.phase = 'down'; s.t = 0; s.shots = []; s.waves = [];
    for (const m of s.mobs) if (m !== b && live(m)) kill(m); say('down');
  }
  /** 挨打。返回真的掉心了没有 */
  function hurt(n, x, y) {
    if (!s || s.inv > 0 || s.phase === 'down' || s.phase === 'won' || s.phase === 'lost') return false;
    if (s.roll && s.roll.t < RUSH.roll.safe) {
      if (!s.roll.dodged) { s.roll.dodged = true; s.slow = 0.42; s.slowK = 0.28; s.sharp = 2.5; ring(player.x, player.y - 8, 30, [0.6, 0.9, 1]); sfx('dodge'); player.say('emote_star', 0.7); say('dodge'); }
      return false;
    }
    s.hp = Math.max(0, s.hp - n); s.inv = RUSH.invuln; const dx = player.x - x, dy = player.y - y, d = Math.hypot(dx, dy) || 1; s.push = [(dx / d) * 175, (dy / d) * 140]; s.swing = null; s.combo = 0;
    s.stop = 0.09; shake(4, 0.22); sfx('hurt'); burst(player.x, player.y - 8, [0.95, 0.3, 0.36], 8); s.hurtT = 0.3; hp();
    if (lv('thorn')) { const r = 40 + 8 * lv('thorn'); ring(player.x, player.y - 6, r, [1, 0.62, 0.3]); for (const m of [...s.mobs]) if (live(m) && near(m, player.x, player.y, r)) { const ax = m.x - player.x, ay = m.y - player.y, q = Math.hypot(ax, ay) || 1; strike(m, 9 * lv('thorn'), ax / q, ay / q, 1.6, true); } }
    if (s.hp <= 0) { s.phase = 'lost'; s.t = 0; s.slow = 0.9; s.slowK = 0.2; player.play('use', 700); player.say('emote_zzz', 2); sfx('faint'); say('lost'); }
    return true;
  }

  /* ---------------- 每帧 ---------------- */
  function update(real, paused) {
    time += real; if (!s) return; if (s.sh > 0) s.sh -= real; if (paused) return;
    if (s.stop > 0) { s.stop -= real; return; }
    let dt = real; if (s.slow > 0) { s.slow -= real; dt *= s.slowK; }
    s.t += dt; if (s.inv > 0) s.inv -= real; if (s.sharp > 0) s.sharp -= real; if (s.hurtT > 0) s.hurtT -= real;
    if (s.phase === 'wave' || s.phase === 'boss') s.secs += real;
    dust(dt); flow();
    if (s.phase === 'intro' && s.t > 0.35) { if (s.wave >= RUSH_WAVES.length) openBoss(); else openWave(); }
    else if (s.phase === 'ready' && s.t > 0.9) { if (s.wave >= RUSH_WAVES.length) openBoss(); else openWave(); }
    else if (s.phase === 'wave') {
      const n = s.mobs.filter(live).length; s.gap -= dt;
      if (s.queue.length && n < s.cap && s.gap <= 0) { spawn(s.queue.shift()); s.gap = n < 2 ? 0.25 : 0.75; }
      if (!s.queue.length && !n && !s.mobs.some((m) => m.st === 'dying')) { s.phase = 'clear'; s.t = 0; s.shots = s.shots.filter((b) => b.mine); s.hp = Math.min(s.max, s.hp + RUSH.heal); hp(); sfx('bigstar'); say('clear'); }
    }
    else if (s.phase === 'clear' && s.t > 0.75) { s.wave++; s.phase = 'pick'; s.t = 0; s.offer = deal(); player.moving = false; say('pick'); }
    else if (s.phase === 'down' && s.t > 1.1) { s.phase = 'won'; s.t = 0; s.shots = []; s.hp = s.max; hp(); sfx('partywin'); for (let i = 0; i < 3; i++) burst(s.gate.x + rnd(-60, 60), s.gate.y - rnd(10, 50), [[1, 0.8, 0.3], [1, 0.5, 0.55], [0.5, 0.85, 1]][i], 22, 0, 0, 1.6); say('won', { secs: s.secs, kills: s.kills }); }
    for (const m of [...s.mobs]) think(m, dt);
    s.mobs = s.mobs.filter((m) => m.st !== 'gone');
    fly(dt); orbit(dt); pickup(dt);
  }
  /* 找路：从人脚下往外一圈圈数，怪往数小的那格走，所以会从院门绕进来 */
  function flow() {
    const tx = Math.floor(player.x / TILE), ty = Math.floor((player.y - 2) / TILE), key = tx + ',' + ty; if (key === s.fieldKey) return; s.fieldKey = key;
    const b = s.box, x0 = Math.floor(b.x0 / TILE), y0 = Math.floor(b.y0 / TILE), w = Math.ceil(b.x1 / TILE) - x0 + 1, h = Math.ceil(b.y1 / TILE) - y0 + 1, d = new Int16Array(w * h).fill(-1), q = [];
    const put = (x, y, n) => { const i = (y - y0) * w + x - x0; if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h || d[i] >= 0) return; if (n && wall(x * TILE + 8, y * TILE + 11)) return; d[i] = n; q.push(x, y); };
    put(tx, ty, 0); for (let i = 0; i < q.length; i += 2) { const x = q[i], y = q[i + 1], n = d[(y - y0) * w + x - x0] + 1; put(x + 1, y, n); put(x - 1, y, n); put(x, y + 1, n); put(x, y - 1, n); }
    s.field = { x0, y0, w, h, d };
  }
  const far = (x, y) => { const f = s.field, i = x - f.x0, j = y - f.y0; return i < 0 || j < 0 || i >= f.w || j >= f.h || f.d[j * f.w + i] < 0 ? 999 : f.d[j * f.w + i]; };
  function clear(x, y, x2, y2) { const n = Math.ceil(Math.hypot(x2 - x, y2 - y) / 7); for (let i = 1; i < n; i++) if (wall(x + ((x2 - x) * i) / n, y + ((y2 - y) * i) / n)) return false; return true; }
  /* 往人那边走该朝哪儿 */
  function toward(m) {
    if (clear(m.x, m.y, player.x, player.y)) { const dx = player.x - m.x, dy = player.y - m.y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; }
    const tx = Math.floor(m.x / TILE), ty = Math.floor((m.y - 2) / TILE); let best = null, bd = far(tx, ty) + (m.k === 'x' ? 0 : 1);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = far(tx + a, ty + b); if (n < bd) { bd = n; best = [tx + a, ty + b]; } }
    if (!best) best = [tx, ty]; const dx = best[0] * TILE + 8 - m.x, dy = best[1] * TILE + 11 - m.y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d];
  }
  function walk(m, dx, dy) { let ok = false; if (dx && !wall(m.x + dx, m.y)) { m.x += dx; ok = true; } if (dy && !wall(m.x, m.y + dy)) { m.y += dy; ok = true; } return ok; }

  function think(m, dt) {
    m.t += dt; if (m.flash > 0) m.flash -= dt; if (m.wob > 0) m.wob -= dt;
    if (m.st === 'dying') { if (m.t > (m.k === 'boss' ? 0.95 : 0.12)) { if (m.k === 'boss') boom(m); m.st = 'gone'; } return; }
    if (m.burnT > 0) { m.burnT -= dt; if ((m.burnN += dt) > 0.5) { m.burnN = 0; strike(m, 1 + 2 * m.burn, 0, 0, 0, false, true); if (!live(m)) return; } if (Math.random() < dt * 14) s.bits.push({ x: m.x + rnd(-6, 6), y: m.y, h: rnd(4, 12), vx: rnd(-8, 8), vy: 0, vh: rnd(30, 60), g: 0, t: 0, life: 0.4, c: Math.random() < 0.5 ? [1, 0.72, 0.25] : [1, 0.45, 0.2], big: 1 }); }
    if (m.cold > 0) { m.cold -= dt; dt *= m.k === 'boss' ? 0.82 : 0.55; }
    if (Math.abs(m.kx) + Math.abs(m.ky) > 2) { walk(m, m.kx * dt, m.ky * dt); const k = Math.exp(-9 * dt); m.kx *= k; m.ky *= k; }
    if (m.dizzy > 0) { m.dizzy -= dt; if (m.k !== 'boss') return; }
    if (m.k !== 'boss' && s.phase !== 'lost' && stray(m, dt)) return;
    if (m.st === 'jump') { const k = Math.min(1, m.t / 0.55); m.x = m.from.x + (m.to.x - m.from.x) * k; m.y = m.from.y + (m.to.y - m.from.y) * k; m.h = Math.sin(k * Math.PI) * 34; if (k >= 1) { m.h = 0; m.st = 'walk'; m.t = 0; m.wob = 0.2; puff(m.x, m.y); } return; }
    if (m.k === 'boss') return king(m, dt);
    if (m.stun > 0) { m.stun -= dt; return; }
    m.cd -= dt; const dx = player.x - m.x, dy = player.y - m.y, d = Math.hypot(dx, dy) || 1, ai = m.def.ai; if (m.st !== 'act') m.flip = dx < 0;
    /* 怪和怪别叠在一起 */
    for (const o of s.mobs) if (o !== m && live(o) && o.k !== 'boss') { const ex = m.x - o.x, ey = m.y - o.y, e = Math.hypot(ex, ey), w = (m.def.r + o.def.r) * 0.9; if (e < w && e > 0.1) walk(m, (ex / e) * 24 * dt, (ey / e) * 24 * dt); }
    const alone = s.phase === 'lost' || s.phase === 'down';
    if (m.st === 'walk') {
      const busy = s.mobs.filter((o) => o.st === 'tell' || (o.st === 'act' && o.k !== 'boss')).length, mayAct = !alone && m.cd <= 0 && busy < s.bold && clear(m.x, m.y, player.x, player.y);
      const range = ai === 'lunge' ? 44 + m.def.r : ai === 'dash' ? 112 : 132;
      if (mayAct && d < range) { m.st = 'tell'; m.t = 0; m.dx = dx / d; m.dy = dy / d; m.need = ai === 'lunge' ? (m.k === 'mini' ? 0.38 : 0.5) : ai === 'dash' ? 0.62 : 0.45; if (ai === 'dash') sfx('tell'); return; }
      let [ux, uy] = toward(m), v = m.def.speed * (d > 130 ? 2 : d > 84 ? 1.35 : 1);
      const keep = ai === 'lunge' ? 30 : ai === 'dash' ? 74 : 92;
      if (d < keep) { if (ai === 'lob') { ux = -dx / d; uy = -dy / d; } else { const g = Math.sin(m.ph) > 0 ? 1 : -1; ux = (-dy / d) * g; uy = (dx / d) * g; v *= 0.5; } }      /* 还没轮到它：绕着人慢慢挪 */
      m.gait += dt / 0.6; const p = m.gait % 1, hop = m.k !== 'shroom'; if (hop) v = p > 0.2 && p < 0.72 ? v * 1.9 : 0; walk(m, ux * v * dt, uy * v * dt); return;
    }
    if (m.st === 'tell') { if (m.t < m.need * 0.65) { m.dx = dx / d; m.dy = dy / d; } if (m.t >= m.need) { m.st = 'act'; m.t = 0; m.hit = false; if (ai === 'lob') { lob(m, 0); m.st = 'rest'; } else sfx(ai === 'dash' ? 'dash' : 'hop'); } return; }
    if (m.st === 'act') {
      const dash = ai === 'dash', life = dash ? 0.62 : 0.36, v = dash ? 235 : 165, k = m.t / life; m.flip = m.dx < 0; m.h = dash ? 0 : Math.sin(Math.min(1, k) * Math.PI) * 11;
      const ok = walk(m, m.dx * v * dt, m.dy * v * dt); if (dash && (m.g = (m.g || 0) + dt) > 0.06) { m.g = 0; puff(m.x, m.y); }
      if (!m.hit && Math.hypot(player.x - m.x, (player.y - m.y) / 0.85) < m.def.r + 6) { m.hit = true; hurt(m.def.hit, m.x, m.y); }
      if (k >= 1 || (dash && !ok)) { m.h = 0; m.st = 'rest'; m.t = 0; if (dash) { m.dizzy = 1.2; if (!ok) { shake(2, 0.12); sfx('bump'); } } }
      return;
    }
    if (m.st === 'rest' && m.t > (ai === 'lunge' ? 0.5 : 0.3)) { m.st = 'walk'; m.cd = (ai === 'lob' ? 2 : ai === 'dash' ? 1.5 : 0.9) + rnd(0.6); }
  }
  /* 往人脚下扔：地上先有个圈，圈缩到底才落下来 */
  function lob(m, spread, tx = player.x, ty = player.y) {
    const a = rnd(6.28), x = tx + Math.cos(a) * spread, y = ty + Math.sin(a) * spread * FLAT; s.shots.push({ x: m.x, y: m.y, fx: m.x, fy: m.y, tx: x, ty: y, h: 12, t: 0, life: m.k === 'boss' ? 0.95 : 0.85, r: 15, boss: m.k === 'boss' }); sfx('hop');
  }
  function fly(dt) {
    for (const b of s.shots) {
      b.t += dt; if (b.dead) continue;
      if (b.mine) { b.x += b.vx * dt; b.y += b.vy * dt; if (b.t > b.life || outside(b.x, b.y)) b.dead = true; for (const m of [...s.mobs]) if (live(m) && !b.hit.has(m) && m.h < 20 && near(m, b.x, b.y - 7, 9)) { b.hit.add(m); strike(m, b.dmg, b.vx / 235, b.vy / 235, 0.8); } continue; }
      const k = Math.min(1, b.t / b.life); b.x = b.fx + (b.tx - b.fx) * k; b.y = b.fy + (b.ty - b.fy) * k; b.h = 12 * (1 - k) + Math.sin(k * Math.PI) * 52;
      if (k >= 1) { b.dead = true; burst(b.x, b.y, b.boss ? GOO.boss : [0.92, 0.97, 1], 9); ring(b.x, b.y, 17, b.boss ? [0.6, 0.9, 0.4] : [0.85, 0.95, 1]); sfx('splat'); if (Math.hypot(player.x - b.x, (player.y - b.y) / FLAT) < b.r) hurt(1, b.x, b.y); }
    }
    s.shots = s.shots.filter((b) => !b.dead);
    for (const w of s.waves) { w.t += dt; const r = 24 + w.v * w.t; w.r = r; if (!w.hit && Math.abs(Math.hypot(player.x - w.x, (player.y - w.y) / FLAT) - r) < 7) { if (hurt(1, w.x, w.y) || (s && s.roll)) w.hit = true; } }
    s.waves = s.waves.filter((w) => w.r < w.max || w.r === undefined);
  }
  /* 守护星 */
  function orbit(dt) {
    const n = lv('orbit'); if (!n || s.phase === 'pick') return; s.orb += dt * 3.4;
    for (let i = 0; i < n + 1; i++) { const [x, y] = orbAt(i, n + 1); for (const m of [...s.mobs]) if (live(m) && m.h < 18 && time - m.orbAt > 0.45 && near(m, x, y, 6)) { m.orbAt = time; const dx = m.x - player.x, dy = m.y - player.y, d = Math.hypot(dx, dy) || 1; strike(m, 3 + n, dx / d, dy / d, 0.6, false, true); sfx('star'); } }
  }
  const orbAt = (i, n) => { const a = s.orb + (i / n) * 6.283; return [player.x + Math.cos(a) * 31, player.y - 8 + Math.sin(a) * 21]; };
  function pickup(dt) {
    for (const p of s.drops) { p.t += dt; if (p.h > 0 || p.vh > 0) { p.h += p.vh * dt; p.vh -= 420 * dt; if (p.h < 0) { p.h = 0; p.vh = 0; } } const d = Math.hypot(p.x - player.x, p.y - player.y); if (p.t > 0.4 && d < 40) { p.x += ((player.x - p.x) / d) * 130 * dt; p.y += ((player.y - p.y) / d) * 130 * dt; } if (p.t > 0.4 && d < 9) { p.dead = true; if (s.phase !== 'lost') s.hp = Math.min(s.max, s.hp + 2); sfx('starget'); burst(p.x, p.y - 8, [1, 0.45, 0.5], 8); hp(); } }
    s.drops = s.drops.filter((p) => !p.dead && p.t < 14);
  }

  /* ---------------- 史莱姆王 ---------------- */
  const PLAN = ['hop', 'spit', 'hop', 'slide', 'call'], MAD = ['hop3', 'spit', 'slide', 'hop3', 'call', 'slide'];
  function king(b, dt) {
    const dx = player.x - b.x, dy = player.y - b.y, mad = b.rage ? 1 : 0; if (s.phase !== 'boss') return;
    if (b.st === 'fall') { b.h = Math.max(0, b.h - 430 * dt); if (b.h <= 0) { b.st = 'idle'; b.t = -0.7; quake(b, 70); shake(7, 0.45); sfx('slam'); } return; }
    if (!b.rage && b.hp < b.max * 0.5) { b.rage = true; b.st = 'roar'; b.t = 0; b.h = 0; b.dizzy = 0; sfx('roar'); shake(5, 0.8); say('rage'); return; }
    if (b.st === 'roar') { if (b.t > 0.9) { ring(b.x, b.y, 90, [1, 0.4, 0.35]); const d = Math.hypot(dx, dy) || 1; if (d < 90) s.push = [(dx / d) * 220, (dy / d) * 170]; spawn('slimep'); spawn('slime'); b.st = 'idle'; b.t = 0; b.turn = 0; } return; }
    if (b.dizzy > 0) return;
    if (b.st === 'idle') {
      b.flip = dx < 0; if (b.t < (mad ? 0.45 : 0.75)) return;
      const l = mad ? MAD : PLAN; let k = l[b.turn++ % l.length]; if (k === 'call' && s.mobs.filter(live).length > 3) k = 'hop';
      b.t = 0; b.move = k; b.left = k === 'hop3' ? 3 : 1; b.st = k === 'hop3' ? 'hop' : k; b.st = 'w_' + b.st; if (k === 'slide') { b.dx = Math.sign(dx) || 1; sfx('tell'); } if (k !== 'slide') sfx('charge'); aim(b); return;
    }
    if (b.st === 'w_hop') { if (b.t < 0.3) aim(b); if (b.t > (b.move === 'hop3' ? 0.38 : 0.6)) { b.st = 'hop'; b.t = 0; b.fx = b.x; b.fy = b.y; sfx('jump'); puff(b.x, b.y); } return; }
    if (b.st === 'hop') {
      const T = b.move === 'hop3' ? 0.56 : 0.72, k = Math.min(1, b.t / T); b.x = b.fx + (b.goal.x - b.fx) * k; b.y = b.fy + (b.goal.y - b.fy) * k; b.h = Math.sin(k * Math.PI) * 78;
      if (k >= 1) { b.h = 0; quake(b, b.move === 'hop3' && b.left > 1 ? 0 : 84); shake(5, 0.3); sfx('slam'); if (Math.hypot(player.x - b.x, (player.y - b.y) / FLAT) < 31) hurt(2, b.x, b.y); b.left--; b.t = 0; if (b.left > 0) { b.st = 'w_hop'; aim(b); } else { b.st = 'idle'; b.t = -0.5; if (b.move === 'hop3') b.dizzy = 2.4; } }
      return;
    }
    if (b.st === 'w_slide') { if (b.t > 0.72) { b.st = 'slide'; b.t = 0; b.hit = false; sfx('dash'); } return; }
    if (b.st === 'slide') {
      let ok = false; for (let i = 0; i < 3; i++) { const nx = b.x + b.dx * 250 * dt / 3; if (!outside(nx + b.dx * 22, b.y) && !wall(nx, b.y)) { b.x = nx; ok = true; } } if ((b.g = (b.g || 0) + dt) > 0.05) { b.g = 0; puff(b.x - b.dx * 26, b.y + rnd(-6, 6)); s.fx.push({ k: 'stain', x: b.x, y: b.y + rnd(-5, 5), t: 0, life: 1.6, tint: GOO.boss, r: 0.9 }); }
      if (!b.hit && Math.abs(player.x - b.x) < 27 && Math.abs(player.y - b.y) < 15) { b.hit = true; hurt(2, b.x, b.y); }
      if (!ok || b.t > 0.95) { b.st = 'idle'; b.t = -0.2; if (!ok) { shake(5, 0.3); sfx('slam'); } b.dizzy = 1.7; } return;
    }
    if (b.st === 'w_spit') { if (b.t > 0.5) { const n = mad ? 6 : 4; lob(b, 0); for (let i = 1; i < n; i++) { const a = (i / (n - 1)) * 6.283 + rnd(0.6); lob(b, 0, player.x + Math.cos(a) * 34, player.y + Math.sin(a) * 24); } b.st = 'idle'; b.t = -0.7; } return; }
    if (b.st === 'w_call') { if (b.t > 0.55) { for (const k of mad ? ['slime', 'puff'] : ['slime', 'slime']) { const g = rnd(6.28), q = spotNear(b.x + Math.cos(g) * 46, b.y + Math.sin(g) * 26); spawn(k, { ...q, fx: b.x, fy: b.y }); } b.st = 'idle'; b.t = -0.4; } }
  }
  function aim(b) { const g = spotNear(player.x, player.y); b.goal = { x: Math.max(s.box.x0 + 24, Math.min(s.box.x1 - 24, g.x)), y: g.y }; }
  function quake(b, max) { s.fx.push({ k: 'slam', x: b.x, y: b.y, t: 0, life: 0.3 }); burst(b.x, b.y, [0.8, 0.62, 0.45], 14, 0, 0, 1.3); if (max) s.waves.push({ x: b.x, y: b.y, t: 0, r: 24, v: b.rage ? 105 : 88, max, hit: false }); }
  function boom(b) { for (let i = 0; i < 4; i++) burst(b.x + rnd(-14, 14), b.y - rnd(6, 26), GOO.boss, 20, 0, 0, 2.2); ring(b.x, b.y - 12, 110, [1, 1, 0.8]); s.fx.push({ k: 'burst', x: b.x, y: b.y, t: 0, life: 0.5 }); s.crown = { x: b.x, y: b.y, h: 30, t: 0 }; shake(8, 0.5); s.stop = 0.12; s.fx.push({ k: 'stain', x: b.x, y: b.y, t: 0, life: 12, tint: GOO.boss, r: 2.6 }); }

  /* ---------------- 碎末、圈圈 ---------------- */
  function shake(a, t) { if (a >= s.shA || s.sh <= 0) { s.shA = a; s.sh = t; } }
  const puff = (x, y) => { if (art.anim('dust')) effects.push({ anim: 'dust', x: Math.round(x), y: Math.round(y), t: 0, z: zOf(y) - 0.0002 }); };
  const ring = (x, y, r, c) => s.fx.push({ k: 'ring', x, y, r, tint: c, t: 0, life: 0.34 });
  function burst(x, y, c, n, vx = 0, vy = 0, v = 1) { if (s.bits.length > 170) return; for (let i = 0; i < n; i++) { const a = rnd(6.28), q = rnd(20, 90) * v; s.bits.push({ x, y, h: rnd(2, 10), vx: Math.cos(a) * q + vx, vy: Math.sin(a) * q * 0.6 + vy, vh: rnd(40, 150) * v, g: 460, t: 0, life: rnd(0.35, 0.75), c, big: Math.random() < 0.45 ? 2 : 1 }); } }
  function dust(dt) {
    for (const b of s.bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.h += b.vh * dt; b.vh -= b.g * dt; if (b.h < 0) { b.h = 0; b.vh = -b.vh * 0.35; b.vx *= 0.5; b.vy *= 0.5; } }
    s.bits = s.bits.filter((b) => b.t < b.life);
    for (const l of ['fx', 'nums', 'ghosts']) { for (const o of s[l]) o.t += dt; } s.fx = s.fx.filter((o) => o.t < o.life); s.nums = s.nums.filter((o) => o.t < 0.6); s.ghosts = s.ghosts.filter((o) => o.t < 0.24);
    if (s.crown) s.crown.t += dt;
  }

  /* ---------------- 画 ---------------- */
  /* 拉长压扁着画：脚底不动 */
  function put(layer, f, x, y, z, sx, sy, o = {}) { const w = Math.max(1, Math.round(f.w * sx)), h = Math.max(1, Math.round(f.h * sy)); layer.add(f, Math.round(x - (o.flipX ? f.w - f.ax : f.ax) * sx), Math.round(y - f.ay * sy), z, { ...o, w, h, noAnchor: true }); }
  const mid = (layer, f, x, y, z, w, h, o = {}) => layer.add(f, Math.round(x - w / 2), Math.round(y - h / 2), z, { ...o, w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)), noAnchor: true });
  function mobFrame(m) {
    const pre = m.def.art || m.k; if (m.flash > 0) return pre + '_flash'; if (m.stun > 0 || m.dizzy > 0) return pre + '_hit'; if (m.k === 'shroom') return m.st === 'walk' || m.st === 'act' ? pre + '_walk_' + (Math.floor((m.st === 'act' ? time * 14 : m.gait * 3)) % 4) : pre + '_idle_0';
    if (m.st === 'jump' || m.st === 'act') return pre + '_hop_2'; if (m.st === 'tell') return pre + '_hop_0'; const p = m.gait % 1; return pre + (m.st !== 'walk' ? '_idle_' + (Math.floor(time * 3 + m.ph) % 2) : p < 0.2 ? '_hop_0' : p < 0.45 ? '_hop_1' : p < 0.72 ? '_hop_2' : p < 0.86 ? '_hop_3' : '_idle_0');
  }
  function bossFrame(b) {
    if (b.st === 'dying') return b.t < 0.7 ? (Math.floor(time * 20) % 2 ? 'boss_flash' : 'boss_swell') : 'boss_swell'; if (b.flash > 0.03) return 'boss_flash'; if (b.st === 'fall') return 'boss_fall'; if (b.st === 'roar') return Math.floor(time * 12) % 2 ? 'boss_swell' : 'boss_low_0';
    if (b.dizzy > 0) return 'boss_low_' + (Math.floor(time * 3) % 4); if (b.st.startsWith('w_')) return 'boss_squash_' + Math.min(2, Math.floor(b.t / 0.12)); if (b.st === 'slide') return 'boss_land_1';
    if (b.st === 'hop') return b.t < 0.2 ? 'boss_jump' : b.t < 0.42 ? 'boss_air' : 'boss_fall'; if (b.t < 0.0) return 'boss_land_' + Math.max(0, Math.min(2, Math.floor((b.t + 0.6) / 0.12))); return 'boss_' + (b.rage ? 'low_' : 'idle_') + (Math.floor(time * 5) % 4);
  }
  const F = (n) => art.frame(n), byY = (a, b) => a.y - b.y;
  function draw(dyn, soft) {
    drawPrize(dyn, soft); bodies.begin(); glow.begin(); if (!s) { bodies.end(); glow.end(); return; }
    const flat = Z.shadow + 0.08;
    /* 场子的边：路还能往外走的地方，立一排小火苗，一看就知道过不去 */
    for (const p of edge()) dyn.add(F('rush_flame_' + (Math.floor(time * 9 + p.i * 1.7) % 4)), p.x, p.y, zOf(p.y));
    for (const e of s.fx) if (e.k === 'stain') mid(soft, F('rush_blot'), e.x, e.y, Z.shadow - 0.2, 24 * e.r, 13 * e.r, { tint: e.tint, alpha: 0.42 * Math.min(1, (e.life - e.t) * 1.2) });
    /* 要打哪儿，先画在地上 */
    for (const m of s.mobs) {
      if (m.st === 'tell' && m.def.ai === 'dash') { const k = Math.min(1, m.t / m.need); for (let i = 1; i < 10; i++) if (i / 10 < k * 1.2) mid(soft, F('rush_dot'), m.x + m.dx * i * 14, m.y + m.dy * i * 14, flat, 9, 6, { alpha: 0.85, tint: [1, 0.35, 0.3] }); }
      if (m.k !== 'boss') continue; const blink = 0.55 + 0.3 * Math.sin(time * 22);
      if (m.st === 'w_hop' || m.st === 'hop') { const k = m.st === 'hop' ? 1 : Math.min(1, m.t / 0.4); mid(soft, F('soft_tele_' + (Math.floor(time * 8) % 2)), m.goal.x, m.goal.y, flat, 62 * (0.5 + 0.5 * k), 40 * (0.5 + 0.5 * k), { alpha: 0.95 }); }
      if (m.st === 'w_slide') { const k = Math.min(1, m.t / 0.5), len = 220 * k; mid(soft, F('rush_lane'), m.x + (m.dx * len) / 2, m.y, flat, len, 30, { alpha: blink, tint: [1, 0.35, 0.3], flipX: m.dx < 0 }); }
    }
    for (const b of s.shots) if (!b.mine) { const k = 1 - Math.min(1, b.t / b.life); mid(soft, F('rush_mark'), b.tx, b.ty, flat, 32, 20, { alpha: 0.9, tint: [1, 0.42, 0.36] }); mid(soft, F('rush_mark'), b.tx, b.ty, flat, 32 * k + 2, 20 * k + 1, { alpha: 0.9, tint: [1, 0.8, 0.5] }); }
    for (const w of s.waves) mid(soft, F('rush_wave'), w.x, w.y, flat, w.r * 2 + 8, (w.r * 2 + 8) * FLAT, { alpha: 0.95 * Math.min(1, (w.max - w.r) / 18 + 0.2) });
    /* 怪 */
    for (const m of [...s.mobs].sort(byY)) {
      if (m.k === 'boss') {
        const i = m.h > 60 ? 0 : m.h > 40 ? 1 : m.h > 20 ? 2 : 3; mid(soft, F('soft_bsh_' + i), m.x, m.y, Z.shadow, F('soft_bsh_' + i).w, F('soft_bsh_' + i).h, {});
        const shaky = m.st === 'dying' || m.st === 'roar' ? Math.round(Math.sin(time * 70) * 2) : 0; put(bodies, F(bossFrame(m)), m.x + shaky, m.y - m.h, m.h > 10 ? Z.fx - 0.5 : zOf(m.y), 1, 1, { flipX: m.flip, tint: m.rage && m.flash <= 0 ? [1, 0.74, 0.7] : m.cold > 0 ? [0.72, 0.88, 1] : undefined });
        if (m.st !== 'dying') { const low = { w_: 9, sl: 9 }[m.st.slice(0, 2)] || 0; dyn.add(F('crown_' + (Math.floor(time * 6) % 4)), m.x + shaky, m.y - m.h - (F(bossFrame(m)).ay - 5) + (low ? 1 : 0), (m.h > 10 ? Z.fx - 0.5 : zOf(m.y)) + 0.0004); }
        if (m.dizzy > 0) stars(dyn, m.x, m.y - 48, 20, zOf(m.y) + 0.001);
      } else {
        if (m.h > 2) mid(soft, F('soft_sh_s'), m.x, m.y, Z.shadow, 14 * m.size, 7 * m.size, {});
        let sx = m.size, sy = m.size; if (m.st === 'tell') { const k = Math.min(1, m.t / m.need); sx *= 1 + 0.22 * k; sy *= 1 - 0.28 * k; } else if (m.wob > 0) { const k = Math.sin(m.wob * 40) * 0.16 * (m.wob / 0.22); sx *= 1 + k; sy *= 1 - k; }
        const jx = m.st === 'tell' ? Math.round(Math.sin(time * 60)) : 0, z = m.h > 12 ? Z.fx - 0.6 : zOf(m.y);
        put(bodies, F(m.st === 'dying' ? (m.def.art || m.k) + '_flash' : mobFrame(m)), m.x + jx, m.y - m.h, z, sx, sy, { flipX: m.flip, tint: m.flash > 0 ? undefined : m.cold > 0 ? [0.62, 0.84, 1] : m.burnT > 0 ? [1, 0.78, 0.6] : undefined });
        if (m.st === 'tell') dyn.add(F('rush_bang'), m.x, m.y - 19 * m.size - 3 - Math.abs(Math.sin(m.t * 12)) * 3, Z.fx);
        if (m.dizzy > 0) stars(dyn, m.x, m.y - 17, 8, zOf(m.y) + 0.001);
        if (m.hp < m.max && live(m) && m.max > 12) { const w = 14; mid(dyn, F('rush_px'), m.x, m.y + 4, Z.fx - 0.2, w + 2, 4, { tint: [0.17, 0.13, 0.16] }); const k = Math.max(1, Math.round((w * m.hp) / m.max)); dyn.add(F('rush_px'), Math.round(m.x - w / 2), Math.round(m.y + 3), Z.fx - 0.1, { w: k, h: 2, noAnchor: true, tint: [0.93, 0.36, 0.36] }); }
      }
    }
    /* 主角翻滚：缩成一团打滚，后头拖几道影子 */
    for (const g of s.ghosts) { const f = rollFrame(g.k, g.dir); if (f) put(glow, f, g.x, g.y, zOf(g.y) - 0.0003, 1, 0.72, { flipX: g.dir === 'left', alpha: 0.4 * (1 - g.t / 0.24), tint: [0.7, 0.9, 1] }); }
    if (s.roll) { const k = s.roll.t / RUSH.roll.t, f = rollFrame(k, player.dir); mid(soft, F('soft_sh_s'), player.x, player.y, Z.shadow, 16, 7, {}); if (f) put(dyn, f, player.x, player.y - Math.sin(k * Math.PI) * 5, zOf(player.y), 1.05, 0.72, { flipX: player.dir === 'left' }); }
    if (s.sharp > 0 && !s.roll) mid(glow, F('rush_mark'), player.x, player.y, Z.shadow + 0.1, 30, 17, { alpha: 0.5 + 0.3 * Math.sin(time * 18), tint: [0.6, 0.92, 1] });
    if (lv('orbit') && s.phase !== 'pick') for (let i = 0; i <= lv('orbit'); i++) { const [x, y] = orbAt(i, lv('orbit') + 1); dyn.add(F('star_' + (Math.floor(time * 8 + i) % 4)), x, y, zOf(y + 8)); }
    for (const b of s.shots) {
      if (b.mine) { const v = Math.abs(b.vx) > Math.abs(b.vy); dyn.add(F('rush_blade_' + (v ? 'h' : b.vy > 0 ? 'd' : 'u')), b.x, b.y - 7, Z.fx - 0.3, { flipX: b.vx < 0 }); continue; }
      mid(soft, F('soft_sh_s'), b.x, b.y, Z.shadow, 11, 6, {}); dyn.add(F(b.boss ? 'rush_goo' : 'rush_snow'), b.x, b.y - b.h, Z.fx - 0.2);
    }
    for (const p of s.drops) if (p.t < 11 || Math.floor(p.t * 8) % 2) { mid(soft, F('soft_sh_s'), p.x, p.y, Z.shadow, 11, 5, {}); dyn.add(F('rush_heart'), p.x, p.y - p.h - 1 - Math.round(Math.abs(Math.sin(p.t * 4)) * 2), zOf(p.y)); }
    for (const b of s.bits) dyn.add(F('rush_px'), Math.round(b.x), Math.round(b.y - b.h), b.g ? zOf(b.y) + 0.0005 : Z.fx - 0.4, { w: b.big, h: b.big, noAnchor: true, tint: b.c });
    for (const e of s.fx) {
      if (e.t < 0) continue; const k = e.t / e.life;
      if (e.k === 'ring') mid(glow, F('rush_ring'), e.x, e.y, Z.fx, e.r * 2 * (0.3 + 0.7 * (1 - (1 - k) ** 3)), e.r * 1.5 * (0.3 + 0.7 * (1 - (1 - k) ** 3)), { tint: e.tint, alpha: 0.9 * (1 - k) });
      if (e.k === 'spin') { const d = e.r * 2; mid(glow, F('rush_spin_' + Math.min(3, Math.floor(k * 4))), player.x, player.y - 6, Z.fx, d, d * 0.78, { alpha: 1 - k * 0.6 }); }
      if (e.k === 'bolt') dyn.add(F('rush_bolt_' + (Math.floor(e.t * 24) % 3)), e.x, e.y, Z.fx + 0.2);
      if (e.k === 'link') for (let i = 0; i <= 7; i++) { const q = i / 7; dyn.add(F('rush_px'), Math.round(e.x + (e.x2 - e.x) * q + rnd(-2, 2)), Math.round(e.y + (e.y2 - e.y) * q + rnd(-3, 3)), Z.fx + 0.2, { w: 3, h: 2, noAnchor: true, tint: [1, 0.96, 0.6] }); }
      if (e.k === 'slam') { const i = Math.min(3, Math.floor(k * 4)), f = F('soft_wave_' + i); mid(soft, f, e.x, e.y, flat + 0.01, f.w * 0.8, f.h * 0.8, { alpha: 1 - k * 0.5 }); }
      if (e.k === 'burst') dyn.add(F('boss_burst_' + Math.min(4, Math.floor(k * 5))), e.x, e.y, Z.fx);
    }
    if (s.crown) { const c = s.crown, y = c.y - Math.abs(Math.cos(Math.min(c.t, 1.2) * 4)) * 34 * Math.max(0, 1 - c.t / 1.2); dyn.add(F('crown_' + (Math.floor(time * 6) % 4)), c.x, y, zOf(c.y) + 0.001); if (c.t > 0.9) mid(glow, F('soft_halo_' + (Math.floor(time * 4) % 3)), c.x, c.y, Z.shadow + 0.1, 40, 20, { alpha: 0.8 }); }
    for (const n of s.nums) { if (n.t > 0.45 && Math.floor(n.t * 30) % 2) continue; const q = String(n.n), rise = 1 - (1 - Math.min(1, n.t / 0.5)) ** 3, big = n.gold && n.t < 0.3 ? 2 : 1, w = 4 * big, x0 = Math.round(n.x - (q.length * w) / 2 + 2), y0 = Math.round(n.y - rise * 13); for (let i = 0; i < q.length; i++) { const f = F((n.gold ? 'dmgg_' : 'dmg_') + q[i]); dyn.add(f, x0 + i * (w + (big > 1 ? 2 : 0)), y0, Z.top, { w: f.w * big, h: f.h * big, noAnchor: true }); } }
    bodies.end(); glow.end();
  }
  const stars = (dyn, x, y, r, z) => { for (let i = 0; i < 3; i++) { const a = time * 5 + i * 2.09; dyn.add(F('mini_' + (i % 2)), x + Math.cos(a) * r, y + Math.sin(a) * r * 0.35, z + (Math.sin(a) > 0 ? 0.001 : -0.002), { tint: [1, 0.92, 0.5] }); } };
  /* 打滚的样子：四个朝向轮着换，看着就在转 */
  function rollFrame(k, dir) { if (!player.sheet) return null; const l = dir === 'left' || dir === 'right' ? ['idle_side_0', 'use_down_1', 'idle_up_0', 'use_side_1'] : ['idle_down_0', 'use_down_1', 'idle_up_0', 'use_up_1']; return player.sheet.frames[l[Math.floor(k * 8) % 4]] || player.sheet.frames.idle_down_0; }
  let edges = null, edgeOf = null;
  function edge() {
    if (!s.field) return []; if (edgeOf === s.box) return edges; edgeOf = s.box; edges = []; const r = cur(), b = s.box; let i = 0;   /* 只立在走得到的地方：林子里、墙外头不立 */
    for (const x of [b.x0 - 3, b.x1 + 3]) for (let y = b.y0 + 6; y < b.y1; y += 9) if (far(Math.floor((x < player.x ? b.x0 + 9 : b.x1 - 9) / TILE), Math.floor((y - 2) / TILE)) < 999 && !r.blockedIn(x - 4, y - 3, x + 4, y) && !b.others.some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1)) edges.push({ x, y, i: i++ });
    return edges;
  }

  /* ---------------- 战利品：王冠摆在自家门口，走过去能再守一夜 ---------------- */
  function trophy() {
    const v = R.rushView ? R.rushView(game.state) : { best: 0 }; const p = plot(); if (!p) return null; const h = home ? home() : cur(); if (!h || h.map.indoor) return null;
    return { x: p.gate.x + (h.dx || 0) - 46, y: p.gate.y + (h.dy || 0) + 11, best: v.best, next: v.next };
  }
  function drawPrize(dyn, soft) {
    const t = trophy(); if (!t || (s && s.phase !== 'won')) return;
    /* 还没守过：空台子，上头一个叹号一跳一跳 */
    if (!t.best) { dyn.add(F('rush_post_1'), t.x, t.y, zOf(t.y)); dyn.add(F('rush_bang'), t.x, t.y - F('rush_post_1').h - 1 + Math.round(Math.sin(time * 4) * 1.5), zOf(t.y) + 0.0006); return; }
    const lvl = Math.min(3, 1 + Math.floor((t.best - 1) / 3));
    dyn.add(F('rush_post_' + lvl), t.x, t.y, zOf(t.y)); const y = t.y - F('rush_post_' + lvl).h + 3 + Math.round(Math.sin(time * 2));
    dyn.add(F('crown_' + (Math.floor(time * 5) % 4)), t.x, y, zOf(t.y) + 0.0006); mid(soft, F('soft_halo_' + (Math.floor(time * 3) % 3)), t.x, t.y - 1, Z.shadow, 34, 17, { alpha: 0.55 });
  }
  function at(wx, wy, slack = 0) { if (s) return null; const t = trophy(); return t && Math.hypot(wx - t.x, wy - (t.y - 10)) < 15 + slack ? { type: 'rush', night: t.next, reach: 36, get wx() { return t.x; }, get wy() { return t.y - 2; } } : null; }
  const hint = (t) => ({ text: '守第 ' + t.night + ' 夜', can: true });
  const use = () => { game.emit('rush', { type: 'ask', ...(view() || {}), night: trophy() ? trophy().next : 1 }); };

  function view() {
    if (!s) return { phase: 'off' };
    const b = s.boss; return { phase: s.phase, night: s.night, wave: s.wave, waves: RUSH_WAVES.length, left: s.queue.length + s.mobs.filter(live).length, offer: s.offer, boons: { ...s.boons }, boss: b ? { hp: Math.max(0, b.hp), max: b.max, rage: b.rage } : null, secs: s.secs, kills: s.kills, hurt: s.hurtT > 0, low: s.hp > 0 && s.hp <= 2 };
  }
  /* 天色：一波比一波暗，打赢了天就亮 */
  const MOOD = ['#FFFFFF', '#FFEBD2', '#FFD2B0', '#EBC4D2', '#DCC0DE', '#CDBDE4', '#B9BCE8', '#AEB2E4'];
  const mood = () => (!s || s.phase === 'won' ? null : MOOD[Math.min(MOOD.length - 1, s.wave)]);
  function shift(dx, dy) {
    if (!s) return; for (const l of [s.mobs, s.shots, s.drops, s.bits, s.nums, s.fx, s.waves, s.ghosts]) for (const o of l) { o.x += dx; o.y += dy; for (const k of ['goal', 'from', 'to']) if (o[k]) { o[k].x += dx; o[k].y += dy; } if (o.fx !== undefined) { o.fx += dx; o.fy += dy; } if (o.tx !== undefined) { o.tx += dx; o.ty += dy; } }
    if (s.crown) { s.crown.x += dx; s.crown.y += dy; } s.gate.x += dx; s.gate.y += dy; s.box = { x0: s.box.x0 + dx, x1: s.box.x1 + dx, y0: s.box.y0 + dy, y1: s.box.y1 + dy, others: s.box.others.map((o) => ({ x0: o.x0 + dx, x1: o.x1 + dx, y0: o.y0 + dy, y1: o.y1 + dy })) }; s.fieldKey = '';
  }

  const safe = (fn, dflt) => (...a) => { if (broken) return dflt; try { return fn(...a); } catch (e) { broken = true; console.warn('[rush] 出错，先收掉守家门：' + (e && e.stack)); try { stop('broken'); } catch (x) { s = null; } return dflt; } };
  return {
    on: () => !!s, view: safe(view, { phase: 'off' }), start: safe(start, false), stop: safe(stop), enter: safe(() => { if (s) stop('left'); }), shift: safe(shift), control: safe(control, false), update: safe(update), draw: safe(draw),
    frozen: () => !!s && s.stop > 0, fence: safe(fence, false), choose: safe(choose, false), retry: safe(retry, false), mood: safe(mood, null),
    shake: () => (s && s.sh > 0 ? { x: Math.round((Math.random() * 2 - 1) * s.shA), y: Math.round((Math.random() * 2 - 1) * s.shA) } : { x: 0, y: 0 }),
    weapon: () => (s && s.phase !== 'lost' ? blade() : null), swinging: () => (s && s.swing && s.swing.show ? { t: s.swing.t, dir: s.swing.dir, tier: blade() } : null), swings: () => swingsN,
    hides: () => !!s && (!!s.roll || (s.inv > 0 && s.phase !== 'lost' && Math.floor(s.inv * 16) % 2 === 1)),
    at: safe(at, null), hint: safe(hint, null), use: safe(use), trophy: safe(trophy, null), debug: () => s, setBroken() { broken = true; },
  };
}
