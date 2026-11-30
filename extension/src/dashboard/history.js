// "记录"页：什么时候交的作业（提前 / 迟交多久）、逾期没交的汇总、提交习惯。
import { TYPE_LABEL, formatDue } from '../lib/format.js';
import { historyView, fmtSpan } from '../lib/history.js';
import { h, fill, icon, I } from './ui.js';

const BUCKET_LABEL = [['early3', '提前 3 天以上', 'ok'], ['early1', '提前 1–3 天', 'ok'], ['day', '最后一天', 'accent'], ['last', '最后 3 小时', 'warn'], ['late', '迟交', 'danger']];

function monthKey(ms) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return `${y} 年 ${m} 月`;
}
function clock(ms, now) {
  const d = new Date(ms);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getFullYear() === now.getFullYear() ? '' : `${d.getFullYear()}/`}${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

/**
 * opts: { state, courses, colors, names, course（'all' 或课程 id）, now, onOpen(item), onDone(item), showAll, onShowAll }
 */
export function renderHistoryView(box, subtitle, opts) {
  const { state, courses, colors, names, course, now } = opts;
  if (!state.data) { subtitle.textContent = ''; fill(box, h('div', { class: 'empty' }, h('strong', {}, '还没有数据'), h('span', {}, '同步一次后这里会显示你的提交记录。'))); return; }
  const ids = new Set(course === 'all' ? courses.map((c) => String(c.id)) : [String(course)]);
  const v = historyView({ history: state.data.history || [], items: state.data.items || [], overrides: state.overrides, now, courseIds: ids });
  const s = v.stats;
  subtitle.textContent = course === 'all' ? '所有课程：什么时候交的、有没有迟交、哪些过了截止时间还没交。' : `${names[course] || ''}：什么时候交的、有没有迟交、哪些过了截止时间还没交。`;

  const tag = (e) => (course === 'all' ? h('span', { class: 'course-tag', style: `--cc:${colors[e.courseId] || '#888'}` }, names[e.courseId] || '') : null);
  const title = (e) => (e.custom || !e.url
    ? h('span', { class: 'title', 'data-no-tr': '' }, e.title)
    : h('a', { class: 'title', href: e.url, target: '_blank', rel: 'noopener', 'data-no-tr': '', onClick: (ev) => { if (ev.button !== 0 || ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); opts.onOpen(e); } }, e.title));

  const stat = (label, value, tone = '', hint = '') => h('div', { class: `hstat ${tone}` }, h('b', {}, value), h('span', {}, label), hint ? h('small', {}, hint) : null);
  const total = BUCKET_LABEL.reduce((a, [k]) => a + s.buckets[k], 0);
  const habits = total ? h('section', { class: 'hist-habit' },
    h('h2', {}, '提交习惯'),
    h('p', { class: 'muted small' }, s.medianLead != null ? `按时交的作业里，一般提前 ${fmtSpan(s.medianLead)} 交（中位数）。` : '还没有带提交时间的记录。'),
    h('div', { class: 'hb-rows' }, ...BUCKET_LABEL.map(([k, label, tone]) => h('div', { class: 'hb-row' },
      h('span', { class: 'hb-label' }, label),
      h('span', { class: 'hb-bar' }, h('span', { class: `tone-bg-${tone}`, style: `width:${Math.round((s.buckets[k] / total) * 100)}%` })),
      h('span', { class: 'hb-n' }, String(s.buckets[k])))))) : null;

  const overdueRow = (e) => h('div', { class: 'row hist-row' },
    h('div', { class: 'body' }, title(e),
      h('div', { class: 'meta' }, tag(e), h('span', {}, TYPE_LABEL[e.type] || '其他'), h('span', {}, `截止 ${formatDue(e.due, now)}`))),
    h('div', { class: 'hist-side' },
      h('span', { class: 'chip danger' }, `逾期 ${fmtSpan(e.lateBy)}`),
      h('button', { type: 'button', class: 'btn small', title: '其实已经交了 / 不用交了', onClick: () => opts.onDone(e) }, icon(I.check, 14), '标记完成')));

  const doneRow = (e) => {
    const chip = e.lead == null ? h('span', { class: 'chip neutral' }, e.manual ? '手动标记完成' : '已完成')
      : e.lead >= 0 ? h('span', { class: `chip ${e.lead < 3 * 3600e3 ? 'warn' : 'ok'}` }, `提前 ${fmtSpan(e.lead)}`)
        : h('span', { class: 'chip danger' }, `迟交 ${fmtSpan(e.lead)}`);
    return h('div', { class: 'row hist-row' },
      h('div', { class: 'body' }, title(e),
        h('div', { class: 'meta' }, tag(e), h('span', {}, TYPE_LABEL[e.type] || '其他'),
          e.submittedAt ? h('span', {}, `${clock(Date.parse(e.submittedAt), now)} 提交`) : null,
          h('span', {}, `截止 ${formatDue(e.due, now)}`))),
      h('div', { class: 'hist-side' }, chip));
  };

  const shown = opts.showAll ? v.done : v.done.slice(0, 30);
  const months = [];
  for (const e of shown) {
    const k = monthKey(e.when);
    if (!months.length || months[months.length - 1][0] !== k) months.push([k, []]);
    months[months.length - 1][1].push(e);
  }

  fill(box,
    h('div', { class: 'hist-stats' },
      stat('按时提交', String(s.onTime), 'ok'),
      stat('迟交', String(s.late), s.late ? 'warn' : ''),
      stat('逾期未交', String(s.overdue), s.overdue ? 'danger' : ''),
      stat('按时率', s.onTimeRate == null ? '—' : `${s.onTimeRate}%`, '', s.untimed ? `另有 ${s.untimed} 项没有提交时间（测验等），没算进去` : '')),
    habits,
    h('section', {},
      h('div', { class: 'group-head' }, h('h2', {}, '逾期未交'), h('span', { class: 'n' }, `${v.overdue.length} 项`)),
      v.overdue.length
        ? h('div', { class: 'card-list' }, ...v.overdue.map(overdueRow))
        : h('div', { class: 'empty' }, h('strong', {}, '没有逾期未交的'), h('span', {}, '过了截止时间、确认还没交的事项会列在这里。'))),
    h('section', {},
      h('div', { class: 'group-head' }, h('h2', {}, '提交历史'), h('span', { class: 'n' }, `${v.done.length} 项`)),
      v.done.length
        ? h('div', { class: 'hist-months' }, ...months.map(([k, list]) => h('div', {}, h('div', { class: 'hist-month' }, monthLabel(k)), h('div', { class: 'card-list' }, ...list.map(doneRow)))),
          v.done.length > shown.length ? h('button', { type: 'button', class: 'btn', onClick: opts.onShowAll }, `显示全部 ${v.done.length} 项`) : null)
        : h('div', { class: 'empty' }, h('strong', {}, '还没有提交记录'), h('span', {}, '交了作业后，下一次同步就会出现在这里。'))),
    h('p', { class: 'muted small' }, '提交时间来自 Brightspace 的作业箱；测验和手动标记完成的没有准确时间。记录从你装上课程助手开始累积，再早的只能看到最近两周的。'));
}
