// 截止时间页上面的三块：
//   heroCard    —— "现在最该做"的那一件，做成一张大卡片
//   examCards   —— 考试倒计时，下面挂着这门课的讲义
//   calendarView —— 周视图（七列）/ 月历
import { TYPE_LABEL, isDone, formatDue } from '../lib/format.js';
import { getLang } from '../lib/i18n.js';
import { h, fill, icon, I } from './ui.js';

// 单个的小词（单位之类）不放进词典——太短，容易误伤别的句子——直接在这里按语言挑
const L = (zh, en) => (getLang() === 'en' ? en : zh);

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** 还剩多久 → [数字, 单位]，给大号数字用 */
export function bigSpan(ms) {
  const a = Math.abs(ms);
  if (a < HOUR) return [String(Math.max(1, Math.round(a / 60000))), L('分钟', 'min')];
  if (a < 48 * HOUR) { const n = Math.floor(a / HOUR); return [String(n), L('小时', n === 1 ? 'hour' : 'hours')]; }
  const d = Math.floor(a / DAY);
  return [String(d), L('天', d === 1 ? 'day' : 'days')];
}

/**
 * 现在最该做的那一件。
 * opts: { now, color, courseName, title（标题节点）, onDetail, onDone }
 */
export function heroCard(it, opts) {
  const { now } = opts;
  const ms = Date.parse(it.due) - now.getTime();
  const [n, unit] = bigSpan(ms);
  const tone = ms < 0 ? 'danger' : ms < 24 * HOUR ? 'warn' : 'calm';
  return h('div', { class: `hero ${tone}`, style: `--cc:${opts.color}` },
    h('div', { class: 'hero-main' },
      h('span', { class: 'hero-kicker' }, opts.kicker || '现在最该做'),
      h('h2', { class: 'hero-title' }, opts.title),
      h('div', { class: 'meta' },
        h('span', { class: 'course-tag', style: `--cc:${opts.color}` }, opts.courseName),
        h('span', {}, TYPE_LABEL[it.type] || '其他'),
        h('span', {}, `截止 ${formatDue(it.due, now)}`),
        it.reason ? h('span', { class: `chip ${it.reason.tone}` }, it.reason.text) : null),
      h('div', { class: 'hero-actions' },
        h('button', { type: 'button', class: 'btn primary', onClick: opts.onDetail }, it.custom ? '编辑' : '查看详情'),
        it.url && !it.custom ? h('a', { class: 'btn', href: it.url, target: '_blank', rel: 'noopener' }, icon(I.external, 15), '在 Brightspace 打开') : null,
        h('button', { type: 'button', class: 'btn', onClick: opts.onDone }, icon(I.check, 15), '标记完成'))),
    h('div', { class: 'hero-clock', 'aria-hidden': 'true' },
      h('span', { class: 'hero-clock-label', 'data-no-tr': '' }, ms < 0 ? L('已逾期', 'Overdue by') : L('还剩', 'Time left')),
      h('b', { 'data-no-tr': '' }, n),
      h('span', { class: 'hero-clock-unit', 'data-no-tr': '' }, unit)));
}

/** 这门课的讲义，最新的在前 */
function lecturesOf(materials, courseId) {
  const m = materials?.[courseId];
  if (!m) return [];
  const out = [];
  for (const mod of m.modules || []) for (const t of mod.topics || []) if (t.lecture) out.push(t);
  return out.map((t, i) => ({ t, i })).sort((a, b) => (Date.parse(b.t.modified || 0) || 0) - (Date.parse(a.t.modified || 0) || 0) || b.i - a.i).map((x) => x.t);
}

/**
 * 考试倒计时。
 * opts: { now, colors, names, overrides, materials, title(it), onLectures(courseId) }
 */
export function examCards(items, opts) {
  const { now, colors, names } = opts;
  const t0 = now.getTime();
  const exams = items.filter((it) => it.type === 'exam' && !isDone(it, opts.overrides) && Date.parse(it.due) > t0)
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
  if (!exams.length) return null;
  const MAX = 4;
  const today = startOfDay(now).getTime();
  const card = (it) => {
    const due = new Date(it.due);
    const days = Math.round((startOfDay(due).getTime() - today) / DAY);
    const cc = colors[it.courseId] || '#888';
    const lec = lecturesOf(opts.materials, it.courseId);
    return h('div', { class: `exam-card${days <= 1 ? ' hot' : days <= 3 ? ' near' : ''}`, style: `--cc:${cc}` },
      h('div', { class: 'exam-top' },
        h('div', { class: 'exam-days' }, days <= 0 ? h('b', { class: 'word' }, '今天') : days === 1 ? h('b', { class: 'word' }, '明天') : h('b', { 'data-no-tr': '' }, String(days)),
          h('span', { 'data-no-tr': '' }, days <= 1 ? hm(due) : L('天后', 'days'))),
        h('div', { class: 'exam-body' }, opts.title(it),
          h('div', { class: 'meta' }, h('span', { class: 'course-tag', style: `--cc:${cc}` }, names[it.courseId] || ''), h('span', {}, formatDue(it.due, now))))),
      it.custom ? null : h('div', { class: 'exam-lec' },
        h('div', { class: 'exam-lec-head' },
          h('span', {}, lec.length ? `复习讲义 · ${lec.length} 份` : '这门课还没有读到讲义'),
          h('button', { type: 'button', class: 'link-btn', onClick: () => opts.onLectures(it.courseId, lec.length > 0) }, lec.length ? '全部讲义 →' : '打开课件库 →')),
        ...lec.slice(0, 3).map((t) => h('a', { class: 'exam-file', href: t.open, target: '_blank', rel: 'noopener', title: t.title, 'data-no-tr': '' }, icon(I.file, 14), h('span', {}, t.title)))));
  };
  return h('section', { class: 'exams', 'aria-label': '考试倒计时' },
    h('div', { class: 'group-head' }, h('h2', {}, '考试倒计时'), h('span', { class: 'n' }, `${exams.length} 场`),
      exams.length > MAX ? h('span', { class: 'hint' }, `· 只显示最近 ${MAX} 场`) : null),
    h('div', { class: 'exam-grid' }, ...exams.slice(0, MAX).map(card)));
}

// ---------------- 周视图 / 月历 ----------------
function bucket(items) {
  const map = new Map();
  for (const it of items) {
    const t = Date.parse(it.due);
    if (!Number.isFinite(t)) continue;
    const k = dayKey(new Date(t));
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  for (const l of map.values()) l.sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
  return map;
}
const BIG = new Set(['exam', 'presentation']);
const isHeavy = (list, ov) => { const open = list.filter((it) => !isDone(it, ov)); return open.length >= 3 || open.some((it) => BIG.has(it.type)); };

function navBar(label, { onPrev, onNext, onToday, atToday, todayLabel }) {
  return h('div', { class: 'cal-nav' },
    h('button', { type: 'button', class: 'btn icon small', 'aria-label': '往前', title: '往前', onClick: onPrev }, '‹'),
    h('strong', { class: 'cal-range' }, label),
    h('button', { type: 'button', class: 'btn icon small', 'aria-label': '往后', title: '往后', onClick: onNext }, '›'),
    atToday ? null : h('button', { type: 'button', class: 'btn small', onClick: onToday }, todayLabel));
}

/**
 * opts: { mode: 'week'|'month', items, now, colors, names, overrides,
 *         offset（第几周 / 第几个月，0 = 现在）, day（月历里选中的那天）,
 *         onOffset(n), onDay(key), onOpen(it), row(it)（月历下面那天的列表用） }
 */
export function calendarView(box, opts) {
  const { now, colors, names, overrides: ov } = opts;
  const byDay = bucket(opts.items);
  const todayK = dayKey(now);
  const ev = (it) => {
    const done = isDone(it, ov);
    const late = !done && Date.parse(it.due) < now.getTime() && (it.status === 'open' || it.custom);
    return h('button', {
      type: 'button', class: `cal-ev${done ? ' done' : ''}${late ? ' late' : ''}${BIG.has(it.type) ? ' big' : ''}`, style: `--cc:${colors[it.courseId] || '#888'}`,
      title: `${it.title}\n${names[it.courseId] || ''} · ${formatDue(it.due, now)}`, onClick: () => opts.onOpen(it)
    },
      h('span', { class: 't', 'data-no-tr': '' }, it.title),
      h('span', { class: 's' }, h('span', { 'data-no-tr': '' }, hm(new Date(it.due))), h('span', {}, TYPE_LABEL[it.type] || '其他'), done ? h('span', {}, '已完成') : late ? h('span', { 'data-no-tr': '' }, L('逾期', 'Overdue')) : null));
  };

  if (opts.mode === 'week') {
    const base = startOfDay(now);
    const monday = addDays(base, -((base.getDay() + 6) % 7) + opts.offset * 7);
    const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    const last = days[6];
    const label = monday.getMonth() === last.getMonth()
      ? `${monday.getMonth() + 1} 月 ${monday.getDate()} 日 – ${last.getDate()} 日`
      : `${monday.getMonth() + 1} 月 ${monday.getDate()} 日 – ${last.getMonth() + 1} 月 ${last.getDate()} 日`;
    const total = days.reduce((n, d) => n + (byDay.get(dayKey(d)) || []).filter((it) => !isDone(it, ov)).length, 0);
    const heavy = days.filter((d) => isHeavy(byDay.get(dayKey(d)) || [], ov));
    const note = !total ? '这一周没有待完成的事项。' : heavy.length ? `${total} 项待完成 · ${heavy.map((d) => WEEKDAY[d.getDay()]).join('、')}扎堆` : `${total} 项待完成`;
    fill(box, h('section', { class: 'cal' },
      h('div', { class: 'cal-head' },
        navBar(label, { onPrev: () => opts.onOffset(opts.offset - 1), onNext: () => opts.onOffset(opts.offset + 1), onToday: () => opts.onOffset(0), atToday: opts.offset === 0, todayLabel: '回到本周' }),
        h('span', { class: 'muted' }, note)),
      h('div', { class: 'cal-week' }, ...days.map((d) => {
        const k = dayKey(d);
        const list = byDay.get(k) || [];
        return h('div', { class: `cal-col${k === todayK ? ' today' : ''}${isHeavy(list, ov) ? ' heavy' : ''}${list.length ? '' : ' no-items'}` },
          h('div', { class: 'cal-col-head' },
            h('span', { class: 'wd' }, WEEKDAY[d.getDay()]),
            h('span', { class: 'dt', 'data-no-tr': '' }, `${d.getMonth() + 1}/${d.getDate()}`),
            list.length ? h('span', { class: 'cnt', 'data-no-tr': '' }, String(list.length)) : null),
          h('div', { class: 'cal-col-body' }, ...(list.length ? list.map(ev) : [h('span', { class: 'cal-none' }, '—')])));
      }))));
    return;
  }

  // 月历
  const first = new Date(now.getFullYear(), now.getMonth() + opts.offset, 1);
  const gridStart = addDays(first, -((first.getDay() + 6) % 7));
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + daysInMonth) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));
  const inMonth = (d) => d.getMonth() === first.getMonth();
  const sel = opts.day && cells.some((d) => dayKey(d) === opts.day) ? opts.day : (cells.some((d) => dayKey(d) === todayK) ? todayK : dayKey(first));
  const selDate = cells.find((d) => dayKey(d) === sel);
  const selList = byDay.get(sel) || [];
  fill(box, h('section', { class: 'cal' },
    h('div', { class: 'cal-head' },
      navBar(`${first.getFullYear()} 年 ${first.getMonth() + 1} 月`, { onPrev: () => opts.onOffset(opts.offset - 1), onNext: () => opts.onOffset(opts.offset + 1), onToday: () => opts.onOffset(0), atToday: opts.offset === 0, todayLabel: '回到本月' }),
      h('span', { class: 'muted' }, '点某一天，下面会列出那天的事项。')),
    h('div', { class: 'cal-dow' }, ...[1, 2, 3, 4, 5, 6, 0].map((i) => h('span', {}, WEEKDAY[i]))),
    h('div', { class: 'cal-month' }, ...cells.map((d) => {
      const k = dayKey(d);
      const list = byDay.get(k) || [];
      return h('button', {
        type: 'button', class: `cal-cell${inMonth(d) ? '' : ' out'}${k === todayK ? ' today' : ''}${k === sel ? ' on' : ''}${isHeavy(list, ov) ? ' heavy' : ''}`,
        'aria-pressed': String(k === sel), title: list.map((it) => `${hm(new Date(it.due))} ${it.title}`).join('\n'), onClick: () => opts.onDay(k)
      },
        h('span', { class: 'num', 'data-no-tr': '' }, String(d.getDate())),
        h('span', { class: 'cal-chips' }, ...list.slice(0, 3).map((it) => h('span', { class: `cal-chip${isDone(it, ov) ? ' done' : ''}`, style: `--cc:${colors[it.courseId] || '#888'}`, 'data-no-tr': '' }, it.title)),
          list.length > 3 ? h('span', { class: 'cal-more', 'data-no-tr': '' }, `+${list.length - 3}`) : null),
        h('span', { class: 'cal-dots' }, ...list.slice(0, 5).map((it) => h('i', { class: isDone(it, ov) ? 'done' : '', style: `background:${colors[it.courseId] || '#888'}` }))));
    })),
    h('div', { class: 'cal-day' },
      h('div', { class: 'group-head' },
        h('h2', {}, `${selDate.getMonth() + 1} 月 ${selDate.getDate()} 日 ${WEEKDAY[selDate.getDay()]}`),
        h('span', { class: 'n' }, `${selList.length} 项`)),
      selList.length ? h('div', { class: 'card-list' }, ...selList.map(opts.row)) : h('div', { class: 'empty small-empty' }, h('span', {}, '这天没有截止的事项。')))));
}
