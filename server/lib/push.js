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
    news1: (c, t) => [`${c} 发了公告`, t], newsN: (n) => [`${n} 条新公告`, ''],
    grade1: (c, t, s) => [`出分了：${t}`, [c, s].filter(Boolean).join(' · ')], gradeN: (n) => [`${n} 项新成绩`, ''],
    item1: (c, t, d) => [`新作业：${t}`, [c, d && `截止 ${d}`].filter(Boolean).join(' · ')], itemN: (n) => [`${n} 项新作业`, ''],
    moved1: (c, t, d) => [`截止时间改了：${t}`, [c, d && `现在是 ${d}`].filter(Boolean).join(' · ')], movedN: (n) => [`${n} 项截止时间有改动`, '']
  },
  en: {
    news1: (c, t) => [`New announcement in ${c}`, t], newsN: (n) => [`${n} new announcements`, ''],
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
    out.push({ kind, page, title, body: list.length === 1 ? body : list.slice(0, 3).map((x) => x.title || x.name).join('、') });
  };
  // 公告：以前没见过、而且是最近 3 天发的（老公告因为同步范围变了才冒出来的不算）
  if (Array.isArray(prev.news)) {
    const seen = new Set(prev.news.map((n) => n.id));
    const fresh = (next.news || []).filter((n) => !seen.has(n.id) && ok(n.courseId) && now - Date.parse(n.date) < 3 * 86400e3 && Date.parse(n.date) <= now + 3600e3);
    add('news', 'news', fresh, (n) => t.news1(name[n.courseId], n.title), t.newsN);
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
    out.push({ kind: 'item', page: 'todo', title, body: list.length === 1 ? body : list.slice(0, 3).map((x) => x.title).join('、') });
  };
  add(added, (i) => t.item1(name[i.courseId], i.title, fmtDue(i.due)), t.itemN);
  add(moved, (i) => t.moved1(name[i.courseId], i.title, fmtDue(i.due)), t.movedN);
  return out;
}

/** 截止提醒的通知文字 */
export function deadlineNote(picks, { lang = 'zh', fmtDue = (x) => x } = {}) {
  const en = lang === 'en';
  if (picks.length === 1) {
    const p = picks[0];
    const soon = p.window === '3h';
    return {
      kind: 'deadline', page: 'todo',
      title: en ? `${soon ? 'Due in under 3 hours' : 'Due within 24 hours'}: ${p.item.title}` : `${soon ? '不到 3 小时截止' : '24 小时内截止'}：${p.item.title}`,
      body: [p.courseName, fmtDue(p.item.due)].filter(Boolean).join(' · ')
    };
  }
  return {
    kind: 'deadline', page: 'todo',
    title: en ? `${picks.length} items due soon` : `${picks.length} 项快截止了`,
    body: picks.slice(0, 3).map((p) => p.item.title).join(en ? ', ' : '、')
  };
}
