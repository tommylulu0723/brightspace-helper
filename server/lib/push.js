// 手机通知（Web Push），零依赖。
//
// 做法：推送本身不带内容（"敲一下门"），手机上的 service worker 被叫醒后回来问服务器"有什么新消息"再显示。
// 这样不用实现推送内容的加密（RFC 8291），只要 VAPID 签名（RFC 8292）——Node 自带的 crypto 就够。
// 消息内容走我们自己的 HTTPS 接口，推送服务商（Apple / Google / Mozilla）看不到通知写了什么。
import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');

/** 生成一对 VAPID 密钥：{ publicKey（给浏览器订阅用，65 字节的 base64url）, privateKey（JWK，自己留着） } */
export function newVapidKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { publicKey: b64u(raw), privateKey: privateKey.export({ format: 'jwk' }) };
}

/** 给某个推送地址签一张 VAPID 通行证（12 小时内有效） */
export function vapidAuth(endpoint, keys, subject, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject }));
  const key = crypto.createPrivateKey({ key: keys.privateKey, format: 'jwk' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.publicKey}`;
}

// 只往真正的推送服务商发（订阅地址是浏览器给的，别让人拿它当跳板去打别的地址）
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /^android\.googleapis\.com$/];
export function checkEndpoint(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (!PUSH_HOSTS.some((re) => re.test(u.hostname.toLowerCase()))) return null;
  return u.href.length <= 1000 ? u.href : null;
}

/** 敲一下门。返回 { ok } / { ok:false, gone:true }（订阅已经失效，该删了） / { ok:false, error } */
export async function ping(endpoint, { keys, subject, fetcher = globalThis.fetch, ttl = 24 * 3600, timeoutMs = 10000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetcher(endpoint, { method: 'POST', signal: ctl.signal, headers: { authorization: vapidAuth(endpoint, keys, subject), ttl: String(ttl), urgency: 'normal' } });
    if (res.status === 404 || res.status === 410) return { ok: false, gone: true, status: res.status };
    if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
    // 把推送服务说的原因带上（比如 Apple 的 BadJwtToken），不然只知道"没成"不知道为什么
    let why = '';
    try { why = String(await res.text()).replace(/\s+/g, ' ').slice(0, 160); } catch { /* ignore */ }
    return { ok: false, status: res.status, error: `${new URL(endpoint).hostname} 返回 ${res.status}${why ? `：${why}` : ''}` };
  } catch (e) {
    return { ok: false, error: e?.name === 'AbortError' ? `连 ${new URL(endpoint).hostname} 超时（服务器可能连不上它）` : `连不上 ${new URL(endpoint).hostname}：${e?.cause?.code || e?.cause?.message || e?.message || e}` };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------- 哪些事值得通知 ----------------
export const PUSH_KINDS = ['deadline', 'news', 'grade', 'item'];
/** 没设置过的类型默认开 */
export const prefsOf = (u) => Object.fromEntries(PUSH_KINDS.map((k) => [k, u?.pushPrefs?.[k] !== false]));

const T = {
  zh: {
    news: (cs, n) => ['新通知', `${cs} 收到了${n === 1 ? '一' : ` ${n} `}条通知`],
    grade1: (c, t, s) => [`出分了：${t}`, [c, s].filter(Boolean).join(' · ')], gradeN: (n) => [`${n} 项新成绩`, ''],
    item1: (c, t, d) => [`新作业：${t}`, [c, d && `截止 ${d}`].filter(Boolean).join(' · ')], itemN: (n) => [`${n} 项新作业`, ''],
    moved1: (c, t, d) => [`截止时间改了：${t}`, [c, d && `现在是 ${d}`].filter(Boolean).join(' · ')], movedN: (n) => [`${n} 项截止时间有改动`, '']
  },
  en: {
    news: (cs, n) => ['New announcement', n === 1 ? `${cs} has a new announcement` : `${n} new announcements in ${cs}`],
    grade1: (c, t, s) => [`Graded: ${t}`, [c, s].filter(Boolean).join(' · ')], gradeN: (n) => [`${n} new grades`, ''],
    item1: (c, t, d) => [`New assignment: ${t}`, [c, d && `due ${d}`].filter(Boolean).join(' · ')], itemN: (n) => [`${n} new assignments`, ''],
    moved1: (c, t, d) => [`Deadline changed: ${t}`, [c, d && `now ${d}`].filter(Boolean).join(' · ')], movedN: (n) => [`${n} deadlines changed`, '']
  }
};

/**
 * 插件传了新的一份数据：和上一份比，挑出值得通知的（新公告 / 新成绩 / 新作业 / 截止时间改了）。
 * 没有上一份（第一次同步）不通知——不然会把整个学期的东西一口气全弹出来。
 * fmtDue(iso) 把时间写成人话；返回 [{ kind, title, body, page }]
 */
export function diffSnapshots(prev, next, { lang = 'zh', hidden = [], now = Date.now(), fmtDue = (x) => x } = {}) {
  if (!prev || !next) return [];
  const t = T[lang === 'en' ? 'en' : 'zh'];
  const skip = new Set((hidden || []).map(String));
  const name = Object.fromEntries((next.courses || []).map((c) => [String(c.id), c.name || '']));
  const ok = (cid) => name[String(cid)] != null && !skip.has(String(cid));
  const out = [];
  const add = (kind, page, list, one, many) => {
    if (!list.length) return;
    const [title, body] = list.length === 1 ? one(list[0]) : many(list.length);
    out.push({ kind, page, title, body: list.length === 1 ? body : list.slice(0, 3).map((x) => x.title || x.name).join('、'), ...(list.length === 1 && list[0].due ? { due: list[0].due } : {}) });
  };
  // 公告：以前没见过、而且是最近 3 天发的（老公告因为同步范围变了才冒出来的不算）
  if (Array.isArray(prev.news)) {
    const seen = new Set(prev.news.map((n) => n.id));
    const fresh = (next.news || []).filter((n) => !seen.has(n.id) && ok(n.courseId) && now - Date.parse(n.date) < 3 * 86400e3 && Date.parse(n.date) <= now + 3600e3);
    if (fresh.length) {
      // 只说哪门课来了通知，不带内容（锁屏上别人也看得到）；点开进"通知"页看
      const cs = [...new Set(fresh.map((n) => name[n.courseId]))];
      const [title, body] = t.news(cs.slice(0, 3).join(lang === 'en' ? ', ' : '、') + (cs.length > 3 ? (lang === 'en' ? ' and more' : ' 等') : ''), fresh.length);
      out.push({ kind: 'news', page: 'news', title, body });
    }
  }
  // 成绩：以前没有这一项，或者以前没分、现在有分
  if (prev.grades) {
    const fresh = [];
    for (const [cid, g] of Object.entries(next.grades || {})) {
      if (!ok(cid)) continue;
      const old = new Map((prev.grades[cid]?.items || []).map((i) => [i.id, i]));
      for (const it of g.items || []) {
        const scored = it.pct != null || it.num != null;
        const before = old.get(it.id);
        if (scored && (!before || (before.pct == null && before.num == null))) fresh.push({ ...it, title: it.name, cid });
      }
    }
    add('grade', 'grades', fresh, (g) => t.grade1(name[g.cid], g.name, g.num != null && g.den ? `${g.num} / ${g.den}` : g.pct != null ? `${Math.round(g.pct)}%` : ''), t.gradeN);
  }
  // 作业：新出现的、还没过期的；以及截止时间变了的
  if (Array.isArray(prev.items)) {
    const old = new Map();
    for (const it of prev.items) for (const id of it.ids || [it.id]) old.set(id, it);
    const fresh = [];
    const moved = [];
    for (const it of next.items || []) {
      if (!ok(it.courseId) || it.custom) continue;
      const due = Date.parse(it.due);
      if (!Number.isFinite(due) || due < now) continue;
      const before = (it.ids || [it.id]).map((id) => old.get(id)).find(Boolean);
      if (!before) { if (!it.addedByFeed) fresh.push(it); } // 日历订阅加进来的那批，加的时候已经通知过了
      else if (Math.abs(Date.parse(before.due) - due) > 60e3 && !it.movedByFeed) moved.push(it);
    }
    add('item', 'todo', fresh, (i) => t.item1(name[i.courseId], i.title, fmtDue(i.due)), t.itemN);
    add('item', 'todo', moved, (i) => t.moved1(name[i.courseId], i.title, fmtDue(i.due)), t.movedN);
  }
  return out;
}

/** 日历订阅加了 / 改了几项时的通知 */
export function feedNotes({ added = [], moved = [] }, { lang = 'zh', courses = [], fmtDue = (x) => x } = {}) {
  const t = T[lang === 'en' ? 'en' : 'zh'];
  const name = Object.fromEntries(courses.map((c) => [String(c.id), c.name || '']));
  const out = [];
  const add = (list, one, many) => {
    if (!list.length) return;
    const [title, body] = list.length === 1 ? one(list[0]) : many(list.length);
    out.push({ kind: 'item', page: 'todo', title, body: list.length === 1 ? body : list.slice(0, 3).map((x) => x.title).join('、'), ...(list.length === 1 && list[0].due ? { due: list[0].due } : {}) });
  };
  add(added, (i) => t.item1(name[i.courseId], i.title, fmtDue(i.due)), t.itemN);
  add(moved, (i) => t.moved1(name[i.courseId], i.title, fmtDue(i.due)), t.movedN);
  return out;
}

// ---------------- 截止倒计时 ----------------
/** 可以选的"提前多久提醒"（小时） */
export const LEAD_CHOICES = [1, 3, 6, 12, 24, 48, 72];
export const LEAD_DEFAULT = [3, 24];
export function cleanLeads(v) {
  if (!Array.isArray(v)) return null;
  return LEAD_CHOICES.filter((h) => v.map(Number).includes(h));
}
export const leadsOf = (u) => (Array.isArray(u?.pushLeads) ? cleanLeads(u.pushLeads) : LEAD_DEFAULT);

const HOUR = 3600e3;
/**
 * 挑出现在该发倒计时通知的事项。leads: 提前几小时提醒（可以好几个）。
 * 每一项落进哪个最紧的档就发哪个档，每档只发一次；sent: { [itemKey|24h]: ISO }
 * 返回 [{ item, courseName, lead, left, window }]
 */
export function pickCountdowns({ snapshot, overrides = {}, hiddenCourseIds = [], sent = {}, leads = LEAD_DEFAULT, now = new Date(), isDone, itemKey = (it) => String(it.id) }) {
  if (!snapshot || !Array.isArray(snapshot.items) || !leads.length) return [];
  const hidden = new Set((hiddenCourseIds || []).map(String));
  const courses = new Map((snapshot.courses || []).map((c) => [String(c.id), c]));
  const sorted = [...leads].sort((a, b) => a - b);
  const t = now.getTime();
  const out = [];
  for (const it of snapshot.items) {
    if (!it || !it.due) continue;
    const course = courses.get(String(it.courseId));
    if (!course || course.hidden || hidden.has(String(it.courseId))) continue;
    const left = Date.parse(it.due) - t;
    if (!Number.isFinite(left) || left <= 0) continue;
    if (isDone && isDone(it, overrides)) continue;
    const lead = sorted.find((h) => left <= h * HOUR);
    if (!lead) continue;
    const key = itemKey(it);
    if (sent[`${key}|${lead}h`]) continue;
    // 刚发过更早那一档（半小时内），这一档就不追着再发了
    if (sorted.some((h) => h > lead && sent[`${key}|${h}h`] && t - Date.parse(sent[`${key}|${h}h`]) < HOUR / 2)) continue;
    out.push({ item: it, courseName: course.name || '', lead, left, window: `${lead}h` });
  }
  return out.sort((a, b) => Date.parse(a.item.due) - Date.parse(b.item.due));
}

/** "还有 3 小时"：到点发的就写整数档；发晚了（比如刚冒出来的作业）写实际还剩多久 */
export function leftLabel(lead, left, lang = 'zh') {
  const en = lang === 'en';
  if (left > (lead - 0.75) * HOUR) return en ? `${lead} hour${lead === 1 ? '' : 's'} left` : `还有 ${lead} 小时`;
  if (left < HOUR) { const m = Math.max(1, Math.round(left / 60e3)); return en ? `${m} min left` : `还有 ${m} 分钟`; }
  const h = Math.ceil(left / HOUR);
  return en ? `Under ${h} hours left` : `还有不到 ${h} 小时`;
}

/** 截止提醒的通知文字：标题是倒计时，下面是哪一项、哪门课、几点（{due} 在取的时候按那台设备的时间写） */
export function deadlineNote(picks, { lang = 'zh' } = {}) {
  const en = lang === 'en';
  if (picks.length === 1) {
    const p = picks[0];
    const label = leftLabel(p.lead, p.left, lang);
    return { kind: 'deadline', page: 'todo', title: en ? `⏰ ${label}` : `⏰ ${label}截止`, body: [p.item.title, p.courseName, '{due}'].filter(Boolean).join(' · '), due: p.item.due };
  }
  return {
    kind: 'deadline', page: 'todo',
    title: en ? `⏰ ${picks.length} items due soon` : `⏰ ${picks.length} 项快截止了`,
    body: picks.slice(0, 4).map((p) => (en ? `${p.item.title} (${leftLabel(p.lead, p.left, lang)})` : `${p.item.title}（${leftLabel(p.lead, p.left, lang)}）`)).join(en ? ', ' : '、')
  };
}

// ---------------- 按设备自己的时间写"几点截止" ----------------
export function cleanTz(tz) {
  const v = String(tz || '').slice(0, 64);
  if (!v) return '';
  try { new Intl.DateTimeFormat('en-US', { timeZone: v }); return v; } catch { return ''; }
}
/** 今天 23:59 / 明天 09:00 / 12/11 周五 23:59（用 tz 那个时区的钟） */
export function whenFor(iso, { now = Date.now(), lang = 'zh', tz = 'America/New_York' } = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const en = lang === 'en';
  const zone = cleanTz(tz) || 'America/New_York';
  const day = (x) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(x);
  const time = new Intl.DateTimeFormat(en ? 'en-US' : 'zh-CN', { timeZone: zone, hour: en ? 'numeric' : '2-digit', minute: '2-digit', hour12: en }).format(d);
  const diff = Math.round((Date.parse(`${day(d)}T00:00:00Z`) - Date.parse(`${day(new Date(now))}T00:00:00Z`)) / 86400e3);
  if (diff === 0) return en ? `today ${time}` : `今天 ${time}`;
  if (diff === 1) return en ? `tomorrow ${time}` : `明天 ${time}`;
  const f = (o) => new Intl.DateTimeFormat(en ? 'en-US' : 'zh-CN', { timeZone: zone, ...o }).format(d);
  return en ? `${f({ weekday: 'short' })}, ${f({ month: 'short', day: 'numeric' })}, ${time}` : `${f({ month: 'numeric', day: 'numeric' })} ${f({ weekday: 'short' })} ${time}`;
}
/** 取通知的时候把 {due} 换成这台设备的时间 */
export function fillDue(text, due, opts) {
  const s = String(text || '');
  return s.includes('{due}') ? s.replace(/\{due\}/g, due ? whenFor(due, opts) : '').replace(/ · $/, '') : s;
}
