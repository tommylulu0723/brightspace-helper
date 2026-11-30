// 预估 GPA：node test/gpa.test.mjs
import assert from 'node:assert/strict';
import { letterFor, letterPoints, computeGpa } from '../src/lib/gpa.js';
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };

test('百分数换字母和绩点（统一分数线，89.5 进到 A-）', () => {
  assert.deepEqual(letterFor(95), { letter: 'A', points: 4 });
  assert.deepEqual(letterFor(89.5), { letter: 'A-', points: 3.667 });
  assert.deepEqual(letterFor(89.4), { letter: 'B+', points: 3.333 });
  assert.equal(letterFor(81.4).letter, 'B-');
  assert.equal(letterFor(66.3).letter, 'D');
  assert.equal(letterFor(59).letter, 'F');
  assert.equal(letterFor(null), null);
  assert.deepEqual(letterPoints(' b+ '), { letter: 'B+', points: 3.333 });
  assert.equal(letterPoints('85.7 %'), null);
});

test('按学分加权；没成绩和 0 学分的不算；老师公布的字母成绩优先', () => {
  const g = computeGpa([
    { id: 'a', pct: 95, credits: 4 },        // A   4.0
    { id: 'b', pct: 81.4, credits: 4 },      // B-  2.667
    { id: 'c', pct: 70, displayed: 'A-', credits: 2 }, // 字母优先 3.667
    { id: 'd', pct: null, credits: 4 },
    { id: 'e', pct: 100, credits: 0 }
  ]);
  assert.equal(g.termCredits, 10);
  assert.equal(g.term, Math.round(((4 * 4 + 2.667 * 4 + 3.667 * 2) / 10) * 1000) / 1000);
  assert.deepEqual(g.rows.map((r) => r.counted), [true, true, true, false, false]);
  assert.equal(g.cumulative, g.term);
  assert.equal(computeGpa([{ id: 'x', pct: 80 }]).rows[0].credits, 4, '默认 4 学分');
  const off = computeGpa([{ id: 'a', pct: 95, credits: 4 }, { id: 'b', pct: 60, credits: 4, off: true }]);
  assert.equal(off.term, 4, '选了"不计入"的课不算');
  assert.equal(off.termCredits, 4);
});

test('加上以前学期的 GPA 算累计', () => {
  const g = computeGpa([{ id: 'a', pct: 95, credits: 4 }, { id: 'b', pct: 85, credits: 4 }], { gpa: 3.2, credits: 32 });
  assert.equal(g.term, 3.5);
  assert.equal(g.cumulative, 3.26);
  assert.equal(g.totalCredits, 40);
  assert.equal(computeGpa([{ id: 'a', pct: 95, credits: 4 }], { gpa: 5, credits: 10 }).hasPrior, false, '不合理的输入不算');
  assert.equal(computeGpa([], null).term, null);
});

console.log(`\n全部 ${n} 个测试通过`);
