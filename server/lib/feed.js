// Brightspace 的日历订阅（iCal）：一个带 token 的链接，不用登录就能读。
// 服务器定时拉它，电脑关着的时候，老师新加的作业 / 改了的截止时间也能出现在手机上、照样发提醒邮件。
// 它只有"什么时候截止"，没有提交状态和成绩——那两样还是靠电脑上的插件。
//
// 这个文件不依赖别的代码（后端零依赖）；标题清理的规则和插件的 lib/merge.js 保持一致。

const SUFFIX_RE = /\s*[-–—:：(（]\s*(due( date)?|deadline|availability (ends|end date)|ends?|end date|closes?|截止|到期)\s*[)）]?\s*$/i;
const START_RE = /\s*[-–—:：(（]\s*(availability (starts|start date)|starts?|start date|opens?|available|开放|开始)\s*[)）]?\s*$/i;
const KEEP_RE = /due|deadline|exam|mid-?term|final|quiz|test|presentation|project|paper|essay|submission|report|assignment|homework|lab\b|截止|考试|期中|期末|作业|测验/i;
const EXAM_RE = /\b(mid-?term|final exam|exam|examination)\b|期中考|期末考|考试/i;
const DAY = 24 * 3600 * 1000;

export const cleanTitle = (t) => String(t || '').replace(SUFFIX_RE, '').trim();
export const normTitle = (t) => cleanTitle(t).toLowerCase().replace(/[\s_\-–—:：·.,，。()（）[\]【】"'“”‘’]+/g, ' ').trim();

/** 只收 Brightspace 的日历订阅链接：https、指定的学校域名、固定的路径、带 token。别的一律不去抓。 */
export function checkFeedUrl(raw, hosts = ['brightspace.nyu.edu']) {
  let u;
  try { u = new URL(String(raw || '').trim().replace(/^webcal:/i, 'https:')); } catch { return { ok: false, error: '这不像一个链接' }; }
  if (u.protocol !== 'https:') return { ok: false, error: '链接要以 https:// 开头' };
  if (!hosts.includes(u.hostname.toLowerCase())) return { ok: false, error: `只支持 ${hosts.join(' / ')} 的日历订阅链接` };
  if (!/^\/d2l\/le\/calendar\/feed\/.+\.ics$/i.test(u.pathname) || !/^[\w-]{6,200}$/.test(u.searchParams.get('token') || '')) {
    return { ok: false, error: '不是日历订阅链接（应该长这样：…/d2l/le/calendar/feed/user/feed.ics?token=…）' };
  }
  return { ok: true, url: `https://${u.hostname.toLowerCase()}${u.pathname}?token=${u.searchParams.get('token')}`, base: `https://${u.hostname.toLowerCase()}` };
}

// 某个时区的"墙上时间" → UTC 毫秒（不用第三方库：先当成 UTC，再用 Intl 量出偏差修正两轮）
function zonedToUtc(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let fmt;
  try { fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch { return guess; }
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
    t -= Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess;
  }
  return t;
}

function parseDate(value, params, defaultTz) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value || '').trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h == null) return { t: zonedToUtc(+y, +mo, +d, 23, 59, 0, params.TZID || defaultTz), allDay: true }; // 只有日期：当天 23:59
  if (z) return { t: Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s || 0)), allDay: false };
  return { t: zonedToUtc(+y, +mo, +d, +h, +mi, +(s || 0), params.TZID || defaultTz), allDay: false };
}

const unesc = (v) => String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** 解析 iCal 文本 → [{ uid, summary, start, end, location, description, url }]（时间是毫秒） */
export function parseIcs(text, { tz = 'America/New_York' } = {}) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) { cur = {}; continue; }
    if (/^END:VEVENT$/i.test(line)) { if (cur && cur.summary) out.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(':');
    if (i < 1) continue;
    const [name, ...ps] = line.slice(0, i).split(';');
    const params = Object.fromEntries(ps.map((p) => { const j = p.indexOf('='); return [p.slice(0, j).toUpperCase(), p.slice(j + 1).replace(/^"|"$/g, '')]; }));
    const value = line.slice(i + 1);
    switch (name.toUpperCase()) {
      case 'UID': cur.uid = value.trim(); break;
      case 'SUMMARY': cur.summary = unesc(value).trim(); break;
      case 'LOCATION': cur.location = unesc(value).trim(); break;
      case 'DESCRIPTION': cur.description = unesc(value); break;
      case 'URL': cur.url = value.trim(); break;
      case 'DTSTART': { const d = parseDate(value, params, tz); if (d) { cur.start = d.t; cur.allDay = d.allDay; } break; }
      case 'DTEND': { const d = parseDate(value, params, tz); if (d) cur.end = d.t; break; }
      default:
    }
  }
  return out;
}

/**
 * 日历事件 → 和插件一样格式的事项。
 * courses: 插件同步过的课程 [{ id, name }]（不认识的课不要，订阅里常带着往年的课）
 */
export function feedItems(events, { courses = [], base = '', now = Date.now(), pastDays = 2, futureDays = 150 } = {}) {
  // 往期同名课程不能接收本学期的日历事项。
  courses = courses.filter(c => !c.archived);
  const byName = new Map(courses.map((c) => [String(c.name || '').trim().toLowerCase(), String(c.id)]));
  const ids = new Set(courses.map((c) => String(c.id)));
  const out = [];
  const seen = new Set();
  for (const ev of events) {
    const raw = ev.summary || '';
    if (!raw || START_RE.test(raw)) continue; // "开始开放"的事件不是截止
    const link = /https?:\/\/[^\s"'<>]+\/d2l\/le\/calendar\/(\d+)(?:\/event\/(\d+))?[^\s"'<>]*/i.exec(`${ev.url || ''}\n${ev.description || ''}`);
    let courseId = link && ids.has(link[1]) ? link[1] : null;
    if (!courseId) {
      const loc = String(ev.location || '').trim().toLowerCase();
      courseId = byName.get(loc) || [...byName.entries()].find(([n]) => loc && (n.includes(loc) || loc.includes(n)))?.[1] || null;
    }
    if (!courseId) continue;
    // 全天事件的 DTEND 是"第二天"，用开始那天的 23:59；其他的用结束时间
    const due = ev.allDay ? ev.start : (ev.end ?? ev.start);
    if (!Number.isFinite(due) || due < now - pastDays * DAY || due > now + futureDays * DAY) continue;
    const hadDue = SUFFIX_RE.test(raw);
    if (!hadDue && !KEEP_RE.test(raw)) continue; // 上课时间、office hour 这类不是要交的东西
    const title = cleanTitle(raw);
    const type = EXAM_RE.test(title) ? 'exam' : /\bquiz\b|测验/i.test(title) ? 'quiz' : hadDue || /assignment|homework|\blab\b|paper|essay|report|project|submission|作业/i.test(title) ? 'assignment' : 'event';
    const entity = link?.[2] || String(ev.uid || '').split('@')[0] || normTitle(raw);
    const id = `calendar:${courseId}:${entity}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, ids: [id], courseId, title, type, due: new Date(due).toISOString(), status: 'unknown',
      url: link?.[0] || (base ? `${base}/d2l/le/calendar/${courseId}` : null), source: 'calendar', sources: ['calendar'], feed: true
    });
  }
  return out.sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
}

/**
 * 把日历里的事项并进已有的快照（插件上次传上来的那份），直接改 snapshot.items。
 *   - 快照里已经有的（同一个事件 id，或者同一门课、同名、时间差不到 36 小时）：时间变了就更新时间
 *   - 没有的：加进去（状态"未知"，等插件下次同步再确认交没交）
 * 插件下次同步会用它自己读到的整份数据替换掉这些，所以这里不用操心清理。
 */
export function applyFeed(snapshot, items, { now = Date.now() } = {}) {
  const list = Array.isArray(snapshot?.items) ? snapshot.items : [];
  let added = 0;
  let moved = 0;
  const addedItems = [];
  const movedItems = [];
  for (const it of items) {
    const t = Date.parse(it.due);
    const key = normTitle(it.title);
    const same = list.find((m) => (m.ids || [m.id]).includes(it.id))
      || list.find((m) => String(m.courseId) === it.courseId && normTitle(m.title) === key && Math.abs(Date.parse(m.due) - t) <= 36 * 3600 * 1000);
    if (same) {
      if (Math.abs(Date.parse(same.due) - t) > 60 * 1000) { same.due = it.due; same.movedByFeed = new Date(now).toISOString(); moved++; if (t > now) movedItems.push(same); }
      continue;
    }
    if (t < now - DAY) continue; // 已经过去的、插件也没见过的，不补（没法知道交没交）
    list.push({ ...it, addedByFeed: new Date(now).toISOString() });
    added++;
    if (t > now) addedItems.push(it);
  }
  if (added || moved) {
    list.sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
    snapshot.items = list;
  }
  // addedItems / movedItems 不参与比较（Object.defineProperty 默认不可枚举），发通知用
  return Object.defineProperties({ added, moved }, { addedItems: { value: addedItems }, movedItems: { value: movedItems } });
}

/** 拉一次订阅。fetcher 可以换（测试用）。返回 { ok, text } 或 { ok:false, error } */
export async function fetchFeed(url, { fetcher = globalThis.fetch, timeoutMs = 15000, maxBytes = 3 * 1024 * 1024 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetcher(url, { signal: ctl.signal, redirect: 'error', headers: { accept: 'text/calendar, text/plain;q=0.8, */*;q=0.1', 'user-agent': 'CourseHelper-CalendarFeed/1.0' } });
    if (!res.ok) return { ok: false, error: res.status === 404 || res.status === 403 ? '链接失效了（可能在 Brightspace 里重新生成过），请重新复制一次' : `Brightspace 返回 ${res.status}` };
    const text = await res.text();
    if (text.length > maxBytes) return { ok: false, error: '日历太大了' };
    if (!/BEGIN:VCALENDAR/i.test(text)) return { ok: false, error: '拿到的不是日历（链接可能失效了，或者需要重新登录才能看）' };
    return { ok: true, text };
  } catch (e) {
    return { ok: false, error: e?.name === 'AbortError' ? '连 Brightspace 超时' : `连不上 Brightspace：${e?.message || e}` };
  } finally {
    clearTimeout(timer);
  }
}
