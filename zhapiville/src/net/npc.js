/* 小悠（自治 NPC）同步与交互控制器：
   - 联网且数据库已跑 zhapiville-npc.sql 时，走独立的 cz_npc_* RPC（乐观锁推进，不碰 auth.users / cz_players）；
   - 离线或尚未迁移 SQL 时，优雅回退到本地存储（town.npc.v1），保证单机和联机体验一致。 */
import { ITEMS, SOCIAL } from '../data/content.js';
import { cleanText } from '../rules/text.js';
import { cellView } from '../rules/farm.js';
import {
  NPC_ID, NPC_UID, NPC_NAME, NPC_TOWN, NPC_DEFAULT_SLOT, NPC_MAX_COINS,
  createNpcState, normalizeNpcState, tickNpc, buildNpcListings, npcPresenceAt, npcProfile,
} from '../rules/npc.js';

export const NPC_STORAGE_KEY = 'town.npc.v1';
const SYNC_INTERVAL_MS = 20000;
const PRESENCE_TICK_MS = 180;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const missingRpc = (err, status) => /^(PGRST202|42883|42501)$/.test(String((err && err.code) || '')) || status === 404;

export function isNpcUid(uid) {
  return uid === NPC_UID || uid === NPC_ID;
}

export function isNpcListingId(id) {
  return typeof id === 'string' && id.startsWith('npc:');
}

/**
 * opts: { db (Supabase client | null), store, clock, enabled, getPlayerState }
 */
export function createNpcController(opts = {}) {
  const enabled = !!opts.enabled;
  if (!enabled) {
    return {
      enabled: false,
      uid: NPC_UID,
      name: NPC_NAME,
      isNpcUid,
      isNpcListingId,
      sync: async () => false,
      start() {},
      stop() {},
      destroy() {},
    };
  }

  const db = opts.db || null;
  const store = opts.store;
  const clock = opts.clock || (() => Date.now());
  const getPlayerState = opts.getPlayerState || (() => null);

  let remoteAvailable = db ? null : false;
  let version = 1;
  let lastSyncAt = 0;
  let syncing = null;
  let greetUntil = 0;
  let greetTurn = 0;
  let dead = false;
  let syncTimer = null;
  let presenceTimer = null;

  // 从本地缓存加载初始快照
  const cached = store ? store.get(NPC_STORAGE_KEY) : null;
  let state = normalizeNpcState(cached && cached.state, clock(), (cached && cached.slot) || NPC_DEFAULT_SLOT);
  let signs = Array.isArray(cached && cached.signs) ? cached.signs.slice(0, 30) : [];
  let helps = Array.isArray(cached && cached.helps) ? cached.helps.slice(0, 120) : [];
  let listings = Array.isArray(cached && cached.listings) && cached.listings.length
    ? cached.listings.slice(0, 6)
    : buildNpcListings(state, clock()).map((l, i) => ({ id: i + 1, ...l }));

  function saveLocal() {
    if (!store) return;
    store.set(NPC_STORAGE_KEY, {
      version,
      slot: state.slot,
      state,
      signs: signs.slice(0, 30),
      helps: helps.slice(0, 120),
      listings: listings.slice(0, 6),
    });
  }

  function applyRemoteBundle(data) {
    if (!data || !data.ok || !data.npc) return false;
    const now = Number.isFinite(data.now) ? data.now : clock();
    const npc = data.npc;
    version = Number.isFinite(Number(npc.version)) ? Number(npc.version) : 1;
    const slot = Number.isInteger(npc.slot) ? npc.slot : NPC_DEFAULT_SLOT;
    const rawState = npc.state && typeof npc.state === 'object' && Object.keys(npc.state).length ? npc.state : null;
    state = rawState ? normalizeNpcState({ ...rawState, slot, town: npc.town || NPC_TOWN }, now, slot) : createNpcState(now, slot);
    signs = Array.isArray(data.signs) ? data.signs : [];
    helps = Array.isArray(data.helps) ? data.helps : [];
    listings = Array.isArray(data.listings) ? data.listings : [];
    saveLocal();
    return { now, wasEmpty: !rawState };
  }

  async function sync(force = false) {
    if (dead) return false;
    const nowLocal = clock();
    if (!force && lastSyncAt && nowLocal - lastSyncAt < 4000) return true;
    if (syncing) return syncing;
    syncing = (async () => {
      try {
        if (db && remoteAvailable !== false) {
          const got = await db.rpc('cz_npc_get', { p_id: NPC_ID });
          if (got && got.error) {
            if (missingRpc(got.error, got.status)) {
              remoteAvailable = false;
            } else {
              return false;
            }
          } else if (got && got.data && got.data.ok) {
            remoteAvailable = true;
            const info = applyRemoteBundle(got.data);
            const now = info ? info.now : clock();
            const pendingHelps = helps.slice();
            const { state: nextState, changed } = tickNpc(state, now, pendingHelps);
            const needInit = info && info.wasEmpty;
            const needListings = !listings.length && buildNpcListings(nextState, now).length > 0;
            if (changed || needInit || needListings) {
              const nextListings = buildNpcListings(nextState, now);
              const clearIds = pendingHelps.map((h) => Number(h.id)).filter((n) => Number.isFinite(n));
              const put = await db.rpc('cz_npc_sync', {
                p_id: NPC_ID,
                p_expected_version: version,
                p_state: nextState,
                p_listings: nextListings,
                p_clear_helps: clearIds,
              });
              if (put && !put.error && put.data && put.data.ok) {
                state = nextState;
                version = Number(put.data.version) || (version + 1);
                helps = [];
                // 重新读取一次以拿到数据库生成的挂单自增 ID
                const refreshed = await db.rpc('cz_npc_get', { p_id: NPC_ID });
                if (refreshed && !refreshed.error && refreshed.data && refreshed.data.ok) {
                  applyRemoteBundle(refreshed.data);
                } else {
                  listings = nextListings.map((l, i) => ({ id: i + 1, ...l }));
                  saveLocal();
                }
              } else if (put && !put.error && put.data && put.data.code === 'conflict') {
                // 别的玩家刚刚先一步同步了：直接拉取最新共享状态
                const refreshed = await db.rpc('cz_npc_get', { p_id: NPC_ID });
                if (refreshed && !refreshed.error && refreshed.data && refreshed.data.ok) applyRemoteBundle(refreshed.data);
              }
            }
            lastSyncAt = clock();
            return true;
          }
        }

        // 本地模式或 SQL 尚未迁移：本地确定性推进并持久化
        const now = clock();
        const pendingHelps = helps.slice();
        const { state: nextState, changed } = tickNpc(state, now, pendingHelps);
        if (changed || !listings.length) {
          state = nextState;
          helps = [];
          const built = buildNpcListings(state, now);
          listings = built.map((l, i) => ({ id: i + 1, ...l }));
          saveLocal();
        }
        lastSyncAt = now;
        return true;
      } catch (e) {
        return false;
      } finally {
        syncing = null;
      }
    })();
    return syncing;
  }

  function resolveSlot(occupiedSlots) {
    const used = occupiedSlots instanceof Set ? occupiedSlots : new Set(occupiedSlots || []);
    if (!used.has(state.slot)) return state.slot;
    for (const s of [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]) {
      if (!used.has(s)) return s;
    }
    for (let s = 10; s <= 409; s++) {
      if (!used.has(s)) return s;
    }
    return state.slot;
  }

  function memberView(now, myUid, occupiedSlots) {
    const t = Number.isFinite(now) ? now : clock();
    const slot = resolveSlot(occupiedSlots);
    const helped = helps
      .filter((h) => myUid && String(h.from) === String(myUid))
      .map((h) => h.x + ',' + h.y);
    return {
      uid: NPC_UID,
      name: NPC_NAME,
      slot,
      look: state.look,
      online: true,
      town: state.town || NPC_TOWN,
      plot: state.plot,
      helped,
      isNpc: true,
    };
  }

  function homeView() {
    return {
      uid: NPC_UID,
      name: NPC_NAME,
      look: state.look,
      items: (state.home && Array.isArray(state.home.items) ? state.home.items : []).slice(),
      plot: state.plot,
      mine: false,
      isNpc: true,
    };
  }

  function guestbook(myUid) {
    return signs
      .map((x) => ({
        uid: String(x.from || ''),
        name: String(x.name || '邻居'),
        look: null,
        town: null,
        text: String(x.text || ''),
        at: Number(x.at) || 0,
        mine: !!myUid && String(x.from) === String(myUid),
      }))
      .filter((x) => x.text)
      .sort((a, b) => b.at - a.at)
      .slice(0, 30);
  }

  async function sign(myUid, myName, text, day) {
    const clean = cleanText(text, SOCIAL.signLen);
    if (!clean) return { ok: false, code: 'empty' };
    if (signs.some((s) => String(s.from) === String(myUid) && Number(s.day) === Number(day))) {
      return { ok: false, code: 'signed_today' };
    }
    if (db && remoteAvailable === true) {
      try {
        const r = await db.rpc('cz_npc_sign', { p_id: NPC_ID, p_name: myName || '邻居', p_text: clean, p_day: day });
        if (r && r.error) return { ok: false, code: 'offline' };
        if (!r || !r.data || !r.data.ok) return { ok: false, code: (r && r.data && r.data.code) || 'no_home' };
      } catch (e) {
        return { ok: false, code: 'offline' };
      }
    }
    signs.unshift({ from: myUid, name: myName || '邻居', text: clean, day, at: clock() });
    signs = signs.slice(0, 30);
    saveLocal();
    return { ok: true };
  }

  async function helpWater(myUid, myName, x, y, now) {
    if (!Number.isInteger(x) || !Number.isInteger(y)) return { ok: false, code: 'no_cell' };
    const v = cellView({ plot: state.plot }, x, y, now);
    if (!v.tilled) return { ok: false, code: 'no_cell' };
    if (v.wet) return { ok: false, code: 'not_dry' };
    if (helps.some((h) => String(h.from) === String(myUid) && h.x === x && h.y === y)) {
      return { ok: false, code: 'helped_cell' };
    }
    if (db && remoteAvailable === true) {
      try {
        const r = await db.rpc('cz_npc_help_water', { p_id: NPC_ID, p_x: x, p_y: y, p_by: myName || '邻居' });
        if (r && r.error) return { ok: false, code: 'offline' };
        if (!r || !r.data || !r.data.ok) return { ok: false, code: (r && r.data && r.data.code) || 'no_home' };
      } catch (e) {
        return { ok: false, code: 'offline' };
      }
    }
    const rec = { id: Date.now(), from: myUid, by: myName || '邻居', x, y, at: now };
    helps.push(rec);
    // 本地立刻让这一格湿润，玩家马上看到视觉反馈
    const key = x + ',' + y;
    if (state.plot && state.plot.cells && has(state.plot.cells, key)) {
      state.plot.cells[key].wetUntil = now + 4 * 60 * 60 * 1000;
    }
    saveLocal();
    return { ok: true };
  }

  function marketRows() {
    return listings
      .filter((l) => l && has(ITEMS, l.item) && l.qty > 0 && l.price > 0)
      .map((l) => ({
        id: 'npc:' + l.id,
        item: l.item,
        qty: l.qty | 0,
        price: l.price | 0,
        seller: NPC_UID,
        sellerName: NPC_NAME,
        at: Number(l.at) || 0,
        mine: false,
        isNpc: true,
      }));
  }

  async function buyListing(listingId, qty, op) {
    const rawId = Number(String(listingId).replace(/^npc:/, ''));
    if (!Number.isFinite(rawId)) return { ok: false, code: 'no_listing' };
    const row = listings.find((l) => Number(l.id) === rawId);
    if (!row) return { ok: false, code: 'no_listing' };
    if (row.qty < qty) return { ok: false, code: 'sold_out' };

    if (db && remoteAvailable === true) {
      try {
        const r = await db.rpc('cz_npc_buy', { p_id: NPC_ID, p_listing_id: rawId, p_qty: qty, p_op: op || null });
        if (r && r.error) return { ok: false, code: 'offline' };
        if (!r || !r.data || !r.data.ok) return { ok: false, code: (r && r.data && r.data.code) || 'no_listing' };
        row.qty -= qty;
        if (row.qty <= 0) listings = listings.filter((l) => Number(l.id) !== rawId);
        state.coins = Math.min(NPC_MAX_COINS, (state.coins || 0) + row.price * qty);
        saveLocal();
        return { ok: true, item: r.data.item, qty: r.data.qty, price: r.data.price };
      } catch (e) {
        return { ok: false, code: 'offline' };
      }
    }

    row.qty -= qty;
    if (row.qty <= 0) listings = listings.filter((l) => Number(l.id) !== rawId);
    state.coins = Math.min(NPC_MAX_COINS, (state.coins || 0) + row.price * qty);
    if (state.inv && state.inv[row.item]) {
      state.inv[row.item] = Math.max(0, state.inv[row.item] - qty);
      if (state.inv[row.item] === 0) delete state.inv[row.item];
    }
    saveLocal();
    return { ok: true, item: row.item, qty, price: row.price };
  }

  function presenceEntry(now = clock()) {
    return npcPresenceAt(state, now, greetUntil);
  }

  function playerContext(extra = {}) {
    const ps = getPlayerState();
    const myUid = ps && ps.uid;
    return {
      playerName: (ps && ps.name) || '邻居',
      helpedMe: !!myUid && helps.some((h) => String(h.from) === String(myUid)),
      signedMe: !!myUid && signs.some((s) => String(s.from) === String(myUid)),
      turn: greetTurn,
      ...extra,
    };
  }

  function greet(extra = {}) {
    const now = clock();
    greetUntil = now + 2600;
    greetTurn += 1;
    notifyPresence();
    return npcProfile(state, now, playerContext(extra));
  }

  function profile(extra = {}) {
    return npcProfile(state, clock(), playerContext(extra));
  }

  // ---- Presence 包装器：把小悠的实时位置与真人玩家合并交由世界渲染
  let activeScene = '';
  let watchedScenes = [];
  let lastHumanPeers = new Map();
  const wrappedSubs = new Set();

  function visibleIn(at) {
    return at && (at === activeScene || watchedScenes.includes(at));
  }

  function notifyPresence() {
    if (dead || !wrappedSubs.size) return;
    const merged = new Map(lastHumanPeers);
    const entry = presenceEntry(clock());
    if (visibleIn(entry.at)) {
      merged.set(NPC_UID, entry);
    }
    for (const fn of [...wrappedSubs]) {
      try { fn(new Map(merged)); } catch (e) { /* ignore */ }
    }
  }

  function wrapPresence(basePresence) {
    if (!basePresence) return basePresence;
    let unsubBase = null;
    const ensureListening = () => {
      if (unsubBase) return;
      unsubBase = basePresence.onPeers((map) => {
        lastHumanPeers = map instanceof Map ? new Map(map) : new Map();
        notifyPresence();
      });
    };
    return {
      join(key, info) {
        activeScene = String(key || '');
        basePresence.join(key, info);
        notifyPresence();
      },
      move(key, info) {
        activeScene = String(key || '');
        if (basePresence.move) basePresence.move(key, info);
        else basePresence.join(key, info);
        notifyPresence();
      },
      watch(keys) {
        watchedScenes = Array.isArray(keys) ? keys.slice() : [];
        if (basePresence.watch) basePresence.watch(keys);
        notifyPresence();
      },
      update(p) {
        basePresence.update(p);
      },
      onPeers(fn) {
        ensureListening();
        wrappedSubs.add(fn);
        notifyPresence();
        return () => wrappedSubs.delete(fn);
      },
      leave() {
        activeScene = '';
        watchedScenes = [];
        lastHumanPeers = new Map();
        basePresence.leave();
        notifyPresence();
      },
    };
  }

  function start() {
    if (dead) return;
    sync(true);
    if (!syncTimer && typeof setInterval === 'function') {
      syncTimer = setInterval(() => { sync(false); }, SYNC_INTERVAL_MS);
      if (syncTimer.unref) syncTimer.unref();
    }
    if (!presenceTimer && typeof setInterval === 'function') {
      presenceTimer = setInterval(() => { notifyPresence(); }, PRESENCE_TICK_MS);
      if (presenceTimer.unref) presenceTimer.unref();
    }
  }

  function stop() {
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
  }

  function destroy() {
    dead = true;
    stop();
    wrappedSubs.clear();
  }

  return {
    enabled: true,
    id: NPC_ID,
    uid: NPC_UID,
    name: NPC_NAME,
    get state() { return state; },
    get version() { return version; },
    get remote() { return remoteAvailable; },
    isNpcUid,
    isNpcListingId,
    sync,
    resolveSlot,
    memberView,
    homeView,
    guestbook,
    sign,
    helpWater,
    marketRows,
    buyListing,
    presenceEntry,
    greet,
    profile,
    wrapPresence,
    start,
    stop,
    destroy,
  };
}
