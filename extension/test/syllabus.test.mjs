// Syllabus 权重 → 加权成绩：node test/syllabus.test.mjs
import assert from 'node:assert/strict';
import { parseWeights, matchItems, weightedGrade, neededFor, bsWeighted, syllabusCandidates, linksIn } from '../src/lib/syllabus.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };
const W = (t) => parseWeights(t)?.cats.map((c) => `${c.name}=${c.weight}`).join(' | ');

test('表格式：名称在前，百分比在后；跳过等级线和迟交扣分', () => {
  const t = `Late work loses 10% per day.
Grading
Homework Assignments   30%
Quizzes (4 x 5% each)  20%
Midterm Exam           20%
Final Exam             30%
Total                  100%
Grade scale: A 93-100%  A- 90-92%  B+ 87-89%  below 60% F`;
  assert.equal(W(t), 'Homework Assignments=30 | Quizzes=20 | Midterm Exam=20 | Final Exam=30');
});

test('百分比在前、带冒号、写成句子', () => {
  assert.equal(W('Grade breakdown:\n• 25% - Participation\n• 35% - Papers\n• 40% - Final Project'), 'Participation=25 | Papers=35 | Final Project=40');
  assert.equal(W('Assessment\nAttendance and participation: 10%\nWeekly labs: 40 %\nMidterm: 20%\nFinal project: 30%'), 'Attendance and participation=10 | Weekly labs=40 | Midterm=20 | Final project=30');
  assert.equal(W('Your final grade: Homework is worth 40% of your grade.\nThe midterm counts for 25%.\nThe final exam accounts for 35%.'), 'Homework=40 | midterm=25 | final exam=35');
  assert.equal(W('Evaluation. Homework assignments are worth 30% of your grade. There will be two midterm exams, which together count for 35%. The final exam accounts for 35%. A grade of 70% or above is needed to pass.'), 'Homework assignments=30 | midterm exams=35 | final exam=35');
});

test('真实例子：表格每行只写数字、百分号在表头；后面的评分标准（4 个 25%）不能当成权重', () => {
  const t = `DEFINING PERFORMANCE
Course Learning Outcomes Assessment
Assessment Overview % of total Aligns with
grade Course
(100%) Learning
Outcome(s)
MIDTERM EXAM 25 1, 2
FINAL EXAM 25 1, 2
Scavenger Hunt 30 2, 3
Professional Sports Assignment 10 1, 2, 3
Consumer Behavior Assignment 10 1, 2, 3
TOTAL 100

Written assignments will be evaluated on four criteria:
how directly and completely the 25%
clarity of the answer and the logic 25%
quality, relevance, and 25%
depth, insight, and compelling 25%`;
  assert.equal(W(t), 'MIDTERM EXAM=25 | FINAL EXAM=25 | Scavenger Hunt=30 | Professional Sports Assignment=10 | Consumer Behavior Assignment=10');
  assert.equal(parseWeights(t.split('Written assignments')[1]), null, '只有评分标准时不认');
  const cats = parseWeights(t).cats;
  const m = matchItems(cats, [{ id: '1', name: 'PROFESSIONAL SPORTS ASSIGNMENT' }, { id: '2', name: 'MIDTERM DUE' }, { id: '3', name: 'Final Exam' }, { id: '4', name: 'Consumer Behavior' }, { id: '5', name: 'SCAVENGER HUNT PART 2' }]);
  assert.deepEqual(m, { 1: 3, 2: 0, 3: 1, 4: 4, 5: 2 });
});

test('只写数字的表格：名称带编号、权重在最后一列；没有表头也没有合计行的不认', () => {
  assert.equal(W('Assignment Weight\nEssay 1 20\nEssay 2 25\nEssay 3 30\nParticipation 25'), 'Essay 1=20 | Essay 2=25 | Essay 3=30 | Participation=25');
  assert.equal(W('Requirement Due\nPaper 40\nExam 60\nTotal 100'), 'Paper=40 | Exam=60');
  assert.equal(parseWeights('Room 40\nBuilding 60'), null);
  assert.equal(parseWeights('Class schedule\nWeek 10\nWeek 20\nWeek 30\nWeek 40'), null);
});

test('真实例子：同一类给了两种权重（Midterm: 20% or 25%）；名字看不出类型的成绩归到作业', () => {
  const t = 'Grading\nAssignments: 35%\nFinal project: 10%\nMidterm: 20% or 25%\nFinal exam: 25% or 30%\nWhichever exam you do better on counts more.';
  const r = parseWeights(t);
  assert.equal(r.cats.map((c) => `${c.name}=${c.weight}`).join(' | '), 'Assignments=35 | Final project=10 | Midterm=25 | Final exam=30');
  assert.deepEqual(r.cats[2].alt, [20]);
  // 两个都取大的加不到 100 时，换一种取法
  assert.equal(W('Grading\nHomework 40%\nMidterm 25% or 35%\nFinal 25% or 35%'), 'Homework=40 | Midterm=35 | Final=25');
  assert.equal(W('Grading\n35% Assignments\n10% Final project\n20% or 25% Midterm\n25% or 30% Final exam'), 'Assignments=35 | Final project=10 | Midterm=25 | Final exam=30');
  const items = [{ id: '1', name: 'Page Layout' }, { id: '2', name: 'Vector Graphics' }, { id: '3', name: 'Fall 2026 Midterm Exam- Requires Respondus LockDown Browser' }, { id: '4', name: 'CSS' }, { id: '5', name: 'HTML-Part I' }, { id: '6', name: 'Final Project Proposal' }, { id: '7', name: 'Final Exam' }];
  assert.deepEqual(matchItems(r.cats, items), { 1: 0, 2: 0, 3: 2, 4: 0, 5: 0, 6: 1, 7: 3 });
  // 没有唯一的"作业"类时不乱归；Brightspace 里是测验的归到 quiz 类
  assert.deepEqual(matchItems([{ name: 'Homework' }, { name: 'Assignments' }, { name: 'Quizzes' }], [{ id: 'a', name: 'CSS' }, { id: 'b', name: 'Week 3 check' }], { b: 'quiz' }), { b: 2 });
});

test('真实例子（Web Design）：第一行 Participation 不能丢；or 的两项取能凑满 100 的组合', () => {
  const body = 'Grading\n\nIn addition to the knowledge and experience attained from the course, each student will receive a grade based on the following rubric.\n\n';
  for (const rows of ['Participation: 5%\nAssignments: 35%\nFinal project: 10%\nMidterm exam: 20% or 25%\nFinal exam: 25% or 30%\n\nExams\nMidterm exam: TBA\nFinal exam: TBA',
    '• Participation: 5%\n• Assignments: 35%\n• Final project: 10%\n• Midterm exam: 20% or 25%\n• Final exam: 25% or 30%',
    'Participation: 5% Assignments: 35% Final project: 10% Midterm exam: 20% or 25% Final exam: 25% or 30%']) {
    const r = parseWeights(body + rows);
    assert.deepEqual(r.cats.map((c) => c.name), ['Participation', 'Assignments', 'Final project', 'Midterm exam', 'Final exam']);
    assert.deepEqual(r.cats.slice(0, 3).map((c) => c.weight), [5, 35, 10]);
    assert.equal(r.cats.reduce((a, c) => a + c.weight, 0), 100);
    assert.ok([20, 25].includes(r.cats[3].weight) && [25, 30].includes(r.cats[4].weight));
  }
});

test('一行里写了好几项', () => {
  assert.equal(W('Grade breakdown: Problem Sets 30%, Quizzes 15%, Midterm 25%, and Final Exam 30%.'), 'Problem Sets=30 | Quizzes=15 | Midterm=25 | Final Exam=30');
  assert.equal(W('Grading: 40% homework; 20% midterm; 40% final exam'), 'homework=40 | midterm=20 | final exam=40');
});

test('表格被拆成两行（名称一行、数字一行）', () => {
  assert.equal(W('Evaluation\nProblem Sets\n30%\nMidterm\n30%\nFinal Exam\n40%'), 'Problem Sets=30 | Midterm=30 | Final Exam=40');
});

test('按分数给的：换算成百分比', () => {
  const r = parseWeights('Grading\nHomework 200 points\nMidterm 300 points\nFinal Exam 400 pts\nParticipation 100 points\nTotal 1000 points');
  assert.equal(r.kind, 'points');
  assert.deepEqual(r.cats.map((c) => c.weight), [20, 30, 40, 10]);
});

test('加不到 100 的、只有等级线的：不认', () => {
  assert.equal(parseWeights('A: 93-100%\nB: 83-86%\nYou need 70% to pass. Late penalty 5% per day.'), null);
  assert.equal(parseWeights('Homework 30%\nMidterm 30%'), null);
  assert.equal(parseWeights(''), null);
});

test('中文 syllabus', () => {
  assert.equal(W('成绩构成\n平时作业 30%\n期中考试 30%\n期末考试 40%'), '平时作业=30 | 期中考试=30 | 期末考试=40');
});

const cats = [{ name: 'Labs', weight: 40 }, { name: 'Reading Quizzes', weight: 10 }, { name: 'Midterm Exam', weight: 20 }, { name: 'Final Project', weight: 30 }];
const items = [
  { id: '1', name: 'Lab 5: Flexbox', num: 18, den: 20 }, { id: '2', name: 'Lab 4: Forms', num: 19, den: 20 },
  { id: '3', name: 'Reading Quiz #11', num: 1, den: 1 }, { id: '4', name: 'Reading Quiz #10', num: 0, den: 1 },
  { id: '5', name: 'Midterm', num: 80, den: 100 }, { id: '6', name: 'Extra credit survey', num: 1, den: 1 }
];

test('成绩项自动归类；猜不出来的不算', () => {
  const m = matchItems(cats, items);
  assert.deepEqual(m, { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2 });
  const m2 = matchItems([{ name: 'Final Exam', weight: 30 }, { name: 'Final Project', weight: 20 }, { name: 'Homework', weight: 50 }],
    [{ id: 'a', name: 'Final Project Proposal' }, { id: 'b', name: 'Final Exam' }, { id: 'c', name: 'Problem Set 4' }, { id: 'd', name: 'HW 2' }]);
  assert.deepEqual(m2, { a: 1, b: 0, c: 2, d: 2 });
  const m3 = matchItems([{ name: 'Essay 1' }, { name: 'Essay 2' }, { name: 'Essay 3' }], [{ id: 'x', name: 'Essay 2 final draft' }, { id: 'y', name: 'Essay 3' }]);
  assert.deepEqual(m3, { x: 1, y: 2 });
});

test('加权成绩、覆盖比例、达到目标还需要多少', () => {
  const r = weightedGrade(cats, items);
  // Labs 37/40 = 92.5%，Quizzes 50%，Midterm 80% → (40*.925 + 10*.5 + 20*.8) / 70 = 82.9%
  assert.equal(r.pct, 82.9);
  assert.equal(r.coverage, 70);
  assert.equal(r.unassigned, 1);
  assert.deepEqual(r.cats.map((c) => c.pct), [92.5, 50, 80, null]);
  // 目标 90：剩下 30% 要拿 (90 - 58) / 30 = 106.7% → 做不到；目标 80：73.3%
  assert.equal(neededFor(r, 90), 106.7);
  assert.equal(neededFor(r, 80), 73.3);
  // 手动改归类：把 extra credit 算进 quizzes，不计入用 -1
  const r2 = weightedGrade(cats, items, { 6: 1, 5: -1 });
  assert.equal(r2.cats[1].pct, 66.7);
  assert.equal(r2.cats[2].pct, null);
  assert.equal(r2.unassigned, 0);
  assert.equal(neededFor(weightedGrade([{ name: 'Labs', weight: 100 }], items), 90), null);
});

test('Brightspace 成绩册自带权重', () => {
  const r = bsWeighted([{ num: 18, den: 20, wn: 9, wd: 10 }, { num: 80, den: 100, wn: 16, wd: 20 }, { num: 1, den: 1 }]);
  assert.equal(r.pct, 83.3);
  assert.equal(r.coverage, 30);
  assert.equal(neededFor(r, 90), 92.9);
  assert.equal(bsWeighted([{ num: 18, den: 20, wn: 18, wd: 20 }]), null, '按分数算的成绩册不算');
  assert.equal(bsWeighted([{ num: 18, den: 20 }]), null);
});

test('在课件里找 syllabus：文件名优先，读不了的格式排后面', () => {
  const c = syllabusCandidates({ modules: [
    { path: ['Week 1'], topics: [{ id: '1', title: 'Lecture 1', kind: 'file', ext: 'pdf', filename: 'lec1.pdf' }] },
    { path: ['Course Information'], topics: [{ id: '2', title: 'Schedule', kind: 'file', ext: 'pdf', filename: 'schedule.pdf' }, { id: '3', title: 'Syllabus (slides)', kind: 'file', ext: 'pptx', filename: 's.pptx' }] },
    { path: ['Start Here'], topics: [{ id: '4', title: 'CSCI-UA 4 Syllabus Fall 2026', kind: 'file', ext: 'pdf', filename: 'syllabus_f26.pdf' }, { id: '5', title: 'Syllabus (Google Doc)', kind: 'link', ext: '' }] }
  ] });
  assert.deepEqual(c.map((x) => x.id), ['4', '5', '3', '2']);
  assert.equal(c[0].readable, true);
  assert.equal(c[2].readable, false);
});

test('syllabus 只是一个链接：从章节说明里找出外部链接；网页里的列表能读出权重', () => {
  const html = '<p><a href="https://cs.nyu.edu/courses/fall26/X/syllabus/index.html">https://cs.nyu.edu/courses/fall26/X/syllabus/index.html</a></p> Zoom: https://nyu.zoom.us/j/1 and https://brightspace.nyu.edu/d2l/home, doc (https://docs.google.com/document/d/abc/edit).';
  assert.deepEqual(linksIn(html), ['https://cs.nyu.edu/courses/fall26/X/syllabus/index.html', 'https://docs.google.com/document/d/abc/edit']);
  assert.deepEqual(linksIn('no links here'), []);
  assert.equal(W('Grading\n• Assignments (10): 40%\n• Midterm Exam: 20%\n• Final Project: 25%\n• Quizzes & Participation: 15%\nLate policy\n10% off per day late.'), 'Assignments=40 | Midterm Exam=20 | Final Project=25 | Quizzes & Participation=15');
});

console.log(`\n全部 ${n} 个测试通过`);
