// 提交记录：node test/history.test.mjs
import assert from 'node:assert/strict';
import { mergeHistory, historyView, fmtSpan } from '../src/lib/history.js';
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };
const now = new Date('2026-11-30T12:00:00Z');
const H = 3600e3, D = 24 * H;
const at = (ms) => new Date(now.getTime() + ms).toISOString();
const it = (id, due, status, extra = {}) => ({ id, ids: [id], courseId: '1', title: id, type: 'assignment', due: at(due), status, source: 'dropbox', ...extra });

test('记下已过期 / 已提交的，没到期又没交的不记；出了同步范围的还留着；一年多以前的清掉', () => {
  const prev = [it('old', -40 * D, 'submitted', { submittedAt: at(-41 * D) }), it('ancient', -500 * D, 'submitted')];
  const h = mergeHistory(prev, [it('a', -2 * D, 'open'), it('b', 3 * D, 'submitted', { submittedAt: at(-H) }), it('c', 3 * D, 'open'), { ...it('mine', -D, 'open'), custom: true }], now);
  assert.deepEqual(h.map((x) => x.id), ['b', 'a', 'old']);
});

test('以前确认交过的不会变回没交；提交时间保留；合并后换了 id 的还是同一项', () => {
  const h1 = mergeHistory([], [it('dropbox:1:7', -D, 'submitted', { submittedAt: at(-2 * D) })], now);
  const h2 = mergeHistory(h1, [{ ...it('calendar:1:9', -D, 'unknown'), ids: ['calendar:1:9', 'dropbox:1:7'] }], now);
  assert.equal(h2.length, 1);
  assert.equal(h2[0].status, 'submitted');
  assert.equal(h2[0].submittedAt, at(-2 * D));
});

test('整理：逾期没交、按时、迟交、没有提交时间的；按时率和提前量', () => {
  const history = [
    it('early', -10 * D, 'submitted', { submittedAt: at(-14 * D) }),   // 提前 4 天
    it('lastmin', -5 * D, 'submitted', { submittedAt: at(-5 * D - H) }), // 提前 1 小时
    it('late', -3 * D, 'submitted', { submittedAt: at(-3 * D + 5 * H) }), // 迟交 5 小时
    it('quiz', -2 * D, 'completed'),
    it('missed', -D, 'open'),
    it('unknown', -D, 'unknown')
  ];
  const items = [it('missed', -D, 'open'), it('manual', -4 * D, 'open'), it('future', 2 * D, 'open'), { ...it('custom:1', -H, 'open'), custom: true, courseId: '__mine' }];
  const v = historyView({ history, items, overrides: { manual: true }, now });
  assert.deepEqual(v.overdue.map((x) => x.id), ['custom:1', 'missed'], '确认没交的才算逾期，查不到状态的不算');
  assert.deepEqual(v.done.map((x) => x.id).sort(), ['early', 'lastmin', 'late', 'manual', 'quiz']);
  assert.equal(v.done.find((x) => x.id === 'late').lead, -5 * H);
  assert.equal(v.done.find((x) => x.id === 'manual').manual, true);
  assert.deepEqual(v.stats.buckets, { early3: 1, early1: 0, day: 0, last: 1, late: 1 });
  assert.equal(v.stats.onTime, 2);
  assert.equal(v.stats.late, 1);
  assert.equal(v.stats.untimed, 2);
  assert.equal(v.stats.onTimeRate, 40, '2 按时 / (2 + 1 迟交 + 2 逾期)');
  assert.equal(v.stats.medianLead, H);
  const one = historyView({ history, items, overrides: {}, now, courseIds: new Set(['__mine']) });
  assert.deepEqual([one.overdue.length, one.done.length], [1, 0], '按课程筛选');
});

test('时间跨度的写法', () => {
  assert.equal(fmtSpan(30 * 60e3), '30 分钟');
  assert.equal(fmtSpan(5 * H), '5 小时');
  assert.equal(fmtSpan(-(D + 10 * H)), '1 天 10 小时');
  assert.equal(fmtSpan(9 * D + 3 * H), '9 天');
});

console.log(`\n全部 ${n} 个测试通过`);
