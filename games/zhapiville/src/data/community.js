/* 邻里互助和每日共作（纯数据与解析，零数据库迁移）：
   - 留言板里的求购/互换字条采用可读的短格式：[求购:wood×10] 想做新书架
     就算老版本网页打开，也一眼看得懂；新版本则把它画成带图标和快捷交易按钮的互助卡片。
   - 每日共作目标按「镇名 + 日期」确定性轮换，全镇同一天看见同一个共作主题。 */

export const REQ_RE = /^\[(求购|互换):([a-z0-9_]+)×([1-9]\d{0,2})\](?:\s*(.*))?$/;

export const COOP_GOALS = [
  { id: 'help',    name: '邻里互浇', desc: '去邻居院子里帮忙浇浇地，让庄稼长得更快', action: '看邻居', panel: 'friends', icon: 'friends' },
  { id: 'party',   name: '广场敲钟', desc: '去镇中心敲响大钟，邀大家一起玩一局',   action: '去广场', panel: 'party',   icon: 'pix:bell' },
  { id: 'project', name: '共建小镇', desc: '给当前小镇工程添一份木头、石头或铜板',   action: '去捐献', panel: 'project', icon: 'project' },
  { id: 'visit',   name: '串门做客', desc: '逛逛邻居的家，看看大家的装潢和留言本',   action: '去串门', panel: 'friends', icon: 'home' },
  { id: 'trade',   name: '集市互助', desc: '把多余的作物、材料或手艺品挂到交易行',   action: '交易行', panel: 'market',  icon: 'market' },
];

export const REQUEST_ITEMS = [
  'wood', 'stone', 'fiber', 'hardwood', 'amber', 'silk', 'dye', 'honey',
  'ore_copper', 'ore_iron', 'ore_gold', 'cloth', 'thread',
  'turnip', 'potato', 'wheat', 'cabbage', 'tomato', 'cotton', 'corn', 'pumpkin',
  'crucian', 'carp', 'trout', 'eel', 'bread', 'pumpkin_pie', 'fish_soup',
  'f_bookshelf', 'f_teatable', 'f_lantern', 'f_tapestry',
  'acc_glasses', 'acc_scarf', 'acc_bow', 'acc_pack',
];

export function parseRequest(text) {
  if (typeof text !== 'string') return null;
  const m = REQ_RE.exec(text.trim());
  if (!m) return null;
  const n = Number(m[3]);
  if (!Number.isInteger(n) || n < 1 || n > 999) return null;
  return { kind: m[1], item: m[2], n, note: (m[4] || '').trim() };
}

export function formatRequest(kind, item, n, note = '') {
  const k = kind === '互换' ? '互换' : '求购';
  const id = String(item || '').trim().toLowerCase();
  const qty = Math.max(1, Math.min(99, Math.floor(Number(n) || 1)));
  const head = '[' + k + ':' + id + '×' + qty + ']';
  const clean = String(note || '').replace(/[\r\n]/g, ' ').trim();
  const full = clean ? head + ' ' + clean : head;
  return [...full].slice(0, 60).join('');
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dailyCoopGoal(town, day) {
  const idx = hashStr(String(town || 'T1') + ':' + String(day | 0)) % COOP_GOALS.length;
  return COOP_GOALS[idx];
}
