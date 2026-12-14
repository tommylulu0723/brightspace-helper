import test from 'node:test';
import assert from 'node:assert/strict';
import { termKey, termLabel, termView, termNotice } from '../src/lib/terms.js';
import { runSync, pickCurrentCourses } from '../src/lib/sync.js';
import { compactSnapshot } from '../src/lib/cloud.js';

const fall = { id: '11', name: 'Seminar', code: 'FA26_TCSM1-UC_1080_1_004_CRSE' };
const spring = { id: '12', name: 'Economics', code: 'SP27_ECON-UA_1' };
const data = {
  courses: [fall, spring], allCourses: [{ ...fall, end: '2027-01-31' }, { ...spring, start: '2026-12-01' }],
  items: [{ courseId: '12', due: '2027-01-26' }], lastSync: '2026-12-14',
  news: [{ courseId: '12', date: '2026-12-11' }], materials: { 12: { files: 4 } }
};
const show = (date, d = data, mode = 'auto', hidden = []) => termView(d, mode, hidden, new Date(date));
const ids = v => v.courses.map(c => c.id);

test('NYU codes, names, access dates and personal items', () => {
  assert.equal(termKey(fall), '2026-FA');
  assert.equal(termKey({ name: '2027 Spring' }), '2027-SP');
  assert.equal(termKey({ name: 'January Term 2027' }), '2027-JA');
  assert.equal(termKey({ code: 'SU27_X' }), '2027-SU');
  assert.equal(termKey({ start: '2026-09-02', end: '2026-12-20' }), '2026-FA');
  assert.equal(termKey({ start: '2026-12-12', end: '2027-05-12' }), '2027-SP');
  assert.equal(termKey({ name: '_Project Sites' }), '');
  assert.equal(termLabel('2027-SP', true), '2027 Spring');
});
test('New York midnight after finals and seven days before classes, even with early uploads', () => {
  assert.equal(show('2026-12-23T04:59:59Z').auto, '2026-FA');
  const gap = show('2026-12-23T05:00:00Z');
  assert.ok(gap.waiting);
  assert.deepEqual(ids(gap), []);
  assert.equal(gap.switchDay, 20270112);
  assert.match(termNotice(gap, true), /2027-01-12/);
  assert.equal(show('2027-01-12T04:59:59Z').auto, '');
  assert.equal(show('2027-01-12T05:00:00Z').auto, '2027-SP');
  assert.deepEqual(ids(show('2027-01-12T05:00:00Z', compactSnapshot(data))), ['12']);
});
test('waiting survives late publication and never reverts to old courses', () => {
  const old = { ...data, courses: [fall] };
  assert.ok(show('2027-01-23', old).waiting);
  assert.deepEqual(ids(show('2027-01-23', old)), []);
  assert.deepEqual(ids(show('2027-01-23')), ['12']);
  assert.equal(show('2027-01-23', null).waiting, false);
});
test('manual preview, return to auto, hidden courses, no mutation', () => {
  const snapshot = JSON.stringify(data);
  assert.deepEqual(ids(show('2026-12-25', data, '2027-SP')), ['12']);
  assert.deepEqual(ids(show('2026-12-25', data, '2026-FA')), ['11']);
  assert.deepEqual(ids(show('2026-12-25', data, 'all')), ['11', '12']);
  assert.deepEqual(ids(show('2026-12-25', data, 'all', ['12'])), ['11']);
  assert.ok(show('2026-12-25', data, '2027-SP', ['12']).waiting);
  assert.equal(JSON.stringify(data), snapshot);
  const mine = { ...data, courses: [fall, { id: '__mine', mine: true }] };
  assert.deepEqual(ids(show('2026-12-25', mine)), ['__mine']);
});
test('January and summer previews do not preempt ongoing exams', () => {
  const d = { ...data, courses: [...data.courses, { id: '13', code: 'JA27_X' }, { id: '14', code: 'SU27_Y' }] };
  assert.equal(show('2026-12-28T05:00Z', d).auto, '2027-JA');
  assert.equal(show('2027-01-12T05:00Z', d).auto, '2027-JA');
  assert.equal(show('2027-01-16T05:00Z', d).auto, '2027-SP');
  assert.equal(show('2027-05-12T19:00Z', d).auto, '2027-SP');
  assert.equal(show('2027-05-13T04:00Z', d).auto, '2027-SU');
});
test('future calendar uses course dates, allowing a seven-day preview', () => {
  const d = { courses: [{ id: '1', code: 'FA28_MATH', start: '2028-09-06', end: '2028-12-21' }], lastSync: '2028-08-20' };
  assert.equal(show('2028-08-30T03:59:59Z', d).auto, '');
  assert.equal(show('2028-08-30T04:00:00Z', d).auto, '2028-FA');
  assert.ok(show('2028-12-22T05:00:00Z', d).waiting);
  assert.equal(show('2028-01-11T05:00Z', { courses: [{ id: '2', code: 'SP28_X' }] }).auto, '2028-SP');
});
test('current courses take priority under the sync cap, inaccessible sites stay out', () => {
  const enroll = (Id, Code, CanAccess = true) => ({ OrgUnit: { Id, Code }, Access: { CanAccess } });
  const choices = Array.from({ length: 18 }, (_, i) => enroll(30 + i, 'SP27_' + i));
  choices.push(enroll(1, fall.code), enroll(2, fall.code, false), enroll(3, 'FA24_Old'));
  const synced = pickCurrentCourses(choices, new Date('2026-12-14'));
  assert.equal(synced[0].id, '1');
  assert.equal(synced.length, 15);
  assert.ok(!synced.some(c => ['2', '3'].includes(c.id)));
});
test('archive survives multiple syncs without fetching old courses or crossing accounts', async () => {
  const client = { init: async () => ({ Identifier: 7 }), myEnrollments: async () => [] };
  const prev = { ...data, user: { id: '7' }, courses: [fall], grades: { 11: { final: { pct: 92 } } } };
  const sync = (prev, settings) => runSync({ client, prev, settings, now: new Date('2027-02-01') });
  const saved = await sync(await sync(prev));
  assert.equal(saved.grades['11'].final.pct, 92);
  assert.ok(show('2027-02-01', saved, '2026-FA').archived);
  assert.ok(show('2027-02-01', saved).waiting);
  assert.deepEqual((await sync(prev, { hiddenCourseIds: ['11'] })).courses, []);
  assert.deepEqual((await sync({ ...prev, user: { id: '8' } })).courses, []);
});
