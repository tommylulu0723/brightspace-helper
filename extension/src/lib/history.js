// 提交记录：每次同步把"已经过了截止时间的 / 已经交了的"事项记下来（同步只看最近两周，
// 不记下来的话更早的就看不到了），再整理成"逾期没交"和"提交历史"。
import { isDone } from './format.js';

const DAY = 24 * 3600 * 1000;
const KEEP_DAYS = 400;
const MAX = 800;
const DONE = new Set(['submitted', 'completed']);

/** 把这次同步到的事项并进历史记录。返回新的数组（按截止时间从新到旧）。 */
export function mergeHistory(prev = [], items = [], now = new Date()) {
  const t = now.getTime();
  const map = new Map();
  const byAlias = new Map();
  for (const h of prev || []) {
    if (!h || !h.id || !h.due || t - Date.parse(h.due) > KEEP_DAYS * DAY) continue;
    map.set(h.id, h);
    for (const id of h.ids || [h.id]) byAlias.set(id, h.id);
  }
  for (const it of items || []) {
    if (!it || it.custom || !it.due) continue;
    const past = Date.parse(it.due) < t;
    if (!past && !DONE.has(it.status)) continue;
    const ids = it.ids || [it.id];
    const oldId = ids.map((id) => byAlias.get(id)).find(Boolean);
    const old = oldId ? map.get(oldId) : null;
    if (oldId && oldId !== it.id) map.delete(oldId);
    const entry = {
      id: it.id, ids, courseId: String(it.courseId), title: it.title, type: it.type, due: it.due,
      // 以前确认交过的，不会因为某次读不到就变回"没交"
      status: old && DONE.has(old.status) && !DONE.has(it.status) ? old.status : it.status,
      submittedAt: it.submittedAt || old?.submittedAt || null,
      // 没有提交时间的（测验、手动完成）：记下第一次发现它"已完成"是什么时候，至少知道大概
      doneSeenAt: old?.doneSeenAt || (DONE.has(it.status) ? now.toISOString() : null),
      url: it.url || old?.url || null, source: it.source
    };
    map.set(entry.id, entry);
    for (const id of ids) byAlias.set(id, entry.id);
  }
  return [...map.values()].sort((a, b) => Date.parse(b.due) - Date.parse(a.due)).slice(0, MAX);
}

const BUCKETS = [
  { id: 'early3', min: 3 * DAY },          // 提前 3 天以上
  { id: 'early1', min: DAY },              // 提前 1–3 天
  { id: 'day', min: 3 * 3600 * 1000 },     // 最后一天
  { id: 'last', min: 0 },                  // 最后 3 小时
  { id: 'late', min: -Infinity }           // 迟交
];

/**
 * history: mergeHistory 的结果；items: 现在的事项（含自己添加的）
 * 返回 { overdue, done, stats }
 *   overdue: 过了截止时间、确认没交的（最近的在前）
 *   done: 已提交 / 已完成的（最近提交的在前），每项带 lead（提前了多少毫秒，负数 = 迟交；没有提交时间时为 null）
 */
export function historyView({ history = [], items = [], overrides = {}, now = new Date(), courseIds = null }) {
  const t = now.getTime();
  const map = new Map();
  const alias = new Map();
  const put = (e) => {
    const ids = e.ids || [e.id];
    const hit = ids.map((id) => alias.get(id)).find(Boolean);
    const merged = hit ? { ...map.get(hit), ...e, submittedAt: e.submittedAt || map.get(hit).submittedAt || null, doneSeenAt: map.get(hit).doneSeenAt || e.doneSeenAt || null } : e;
    if (hit && hit !== e.id) map.delete(hit);
    map.set(e.id, merged);
    for (const id of ids) alias.set(id, e.id);
  };
  for (const h of history) put(h);
  for (const it of items) if (it && it.due) put(it);

  const overdue = [];
  const done = [];
  for (const e of map.values()) {
    if (courseIds && !courseIds.has(String(e.courseId))) continue;
    const due = Date.parse(e.due);
    const finished = isDone(e, overrides);
    if (finished) {
      const at = e.submittedAt ? Date.parse(e.submittedAt) : null;
      // 还没到截止时间、也没有提交时间的手动完成项：不放进历史（没什么可说的）
      if (at == null && due > t && !DONE.has(e.status)) continue;
      done.push({ ...e, lead: at == null ? null : due - at, when: at ?? (e.doneSeenAt ? Date.parse(e.doneSeenAt) : Math.min(due, t)), manual: !DONE.has(e.status) });
    } else if (due < t && (e.status === 'open' || e.custom)) {
      overdue.push({ ...e, lateBy: t - due });
    }
  }
  overdue.sort((a, b) => Date.parse(b.due) - Date.parse(a.due));
  done.sort((a, b) => b.when - a.when);

  const timed = done.filter((d) => d.lead != null);
  const onTime = timed.filter((d) => d.lead >= 0);
  const late = timed.filter((d) => d.lead < 0);
  const buckets = Object.fromEntries(BUCKETS.map((b) => [b.id, 0]));
  for (const d of timed) buckets[BUCKETS.find((b) => d.lead >= b.min).id]++;
  const leads = onTime.map((d) => d.lead).sort((a, b) => a - b);
  const median = leads.length ? leads[Math.floor((leads.length - 1) / 2)] : null;
  const judged = onTime.length + late.length + overdue.length;
  return {
    overdue, done,
    stats: {
      onTime: onTime.length, late: late.length, overdue: overdue.length, untimed: done.length - timed.length,
      onTimeRate: judged ? Math.round((onTime.length / judged) * 100) : null,
      medianLead: median, buckets
    }
  };
}

/** 123456789 毫秒 → "1 天 10 小时"；小于 1 小时用分钟 */
export function fmtSpan(ms) {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m < 60) return `${Math.max(1, m)} 分钟`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时`;
  const d = Math.floor(h / 24);
  return h % 24 && d < 7 ? `${d} 天 ${h % 24} 小时` : `${d} 天`;
}
