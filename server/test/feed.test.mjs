// 日历订阅：解析、并进快照、接口
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseIcs, feedItems, applyFeed, checkFeedUrl } from '../lib/feed.js';
import { createServer } from '../server.js';

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); } catch (e) { process.exitCode = 1; console.error(`  ✗ ${name}\n`, e); }
}

const NOW = Date.parse('2026-12-02T20:00:00-05:00');
const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//D2L//Calendar//EN',
  // 作业箱的截止（UTC 时间，描述里带课程和事件编号）
  'BEGIN:VEVENT', 'UID:9001@brightspace.nyu.edu', 'DTSTART:20261208T045900Z', 'DTEND:20261208T045900Z', 'SUMMARY:JavaScript-Behaviour - Due', 'LOCATION:Introduction to Web Design and Computer Principles',
  'DESCRIPTION:Submit on Brightspace\\n\\nView event - https://brightspace.nyu.edu/d2l/le/calendar/101/event/9001/detailsview#9001', 'END:VEVENT',
  // 老师新加的一份作业（插件还没见过），标题被折行
  'BEGIN:VEVENT', 'UID:9002@brightspace.nyu.edu', 'DTSTART;TZID=America/New_York:20261211T235900', 'DTEND;TZID=America/New_York:20261211T235900', 'SUMMARY:Final Project', '  Proposal - Due', 'LOCATION:Sociology of Sport',
  'DESCRIPTION:https://brightspace.nyu.edu/d2l/le/calendar/102/event/9002/detailsview', 'END:VEVENT',
  // "开始开放"不是截止；上课时间不是要交的；往年的课不认识
  'BEGIN:VEVENT', 'UID:9003@x', 'DTSTART:20261205T140000Z', 'DTEND:20261205T140000Z', 'SUMMARY:Quiz 9 - Availability Starts', 'DESCRIPTION:https://brightspace.nyu.edu/d2l/le/calendar/101/event/9003/detailsview', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:9004@x', 'DTSTART:20261207T150000Z', 'DTEND:20261207T161500Z', 'SUMMARY:Lecture 24', 'DESCRIPTION:https://brightspace.nyu.edu/d2l/le/calendar/101/event/9004/detailsview', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:9005@x', 'DTSTART:20261209T045900Z', 'DTEND:20261209T045900Z', 'SUMMARY:Old Homework - Due', 'DESCRIPTION:https://brightspace.nyu.edu/d2l/le/calendar/777/event/9005/detailsview', 'END:VEVENT',
  // 全天的考试，只有课程名
  'BEGIN:VEVENT', 'UID:9006@x', 'DTSTART;VALUE=DATE:20261213', 'DTEND;VALUE=DATE:20261214', 'SUMMARY:Final Oral Exam', 'LOCATION:Sociology of Sport', 'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n');
const courses = [{ id: '101', name: 'Introduction to Web Design and Computer Principles' }, { id: '102', name: 'Sociology of Sport' }];

await test('解析 iCal：折行、转义、UTC / 带时区 / 全天', () => {
  const ev = parseIcs(ICS);
  assert.equal(ev.length, 6);
  assert.equal(ev[1].summary, 'Final Project Proposal - Due');
  assert.equal(new Date(ev[0].end).toISOString(), '2026-12-08T04:59:00.000Z');
  assert.equal(new Date(ev[1].end).toISOString(), '2026-12-12T04:59:00.000Z'); // 纽约 23:59 = UTC 次日 04:59
  assert.equal(new Date(ev[5].start).toISOString(), '2026-12-14T04:59:00.000Z'); // 全天 → 当天 23:59（纽约）
  assert.match(ev[0].description, /\n\nView event/);
});

await test('日历事件 → 事项：只留要交的、认识的课，id 和插件的一致', () => {
  const items = feedItems(parseIcs(ICS), { courses, base: 'https://brightspace.nyu.edu', now: NOW });
  assert.deepEqual(items.map((i) => [i.id, i.title, i.type]), [
    ['calendar:101:9001', 'JavaScript-Behaviour', 'assignment'],
    ['calendar:102:9002', 'Final Project Proposal', 'assignment'],
    ['calendar:102:9006', 'Final Oral Exam', 'exam']
  ]);
  assert.equal(items[0].status, 'unknown');
});

await test('并进快照：已有的改时间，没有的加进去，重复跑不会越加越多', () => {
  const snap = { courses, items: [
    { id: 'dropbox:101:55', ids: ['dropbox:101:55', 'calendar:101:9001'], courseId: '101', title: 'JavaScript-Behaviour', type: 'assignment', due: '2026-12-07T16:00:00.000Z', status: 'open' },
    { id: 'dropbox:102:7', ids: ['dropbox:102:7'], courseId: '102', title: 'Final Oral Exam', type: 'exam', due: '2026-12-14T04:59:00.000Z', status: 'submitted' }
  ] };
  const items = feedItems(parseIcs(ICS), { courses, now: NOW });
  assert.deepEqual(applyFeed(snap, items, { now: NOW }), { added: 1, moved: 1 });
  assert.equal(snap.items.length, 3);
  assert.equal(snap.items.find((i) => i.id === 'dropbox:101:55').due, '2026-12-08T04:59:00.000Z'); // 老师把截止时间改晚了
  assert.equal(snap.items.find((i) => i.id === 'dropbox:101:55').status, 'open'); // 提交状态不动
  assert.equal(snap.items.find((i) => i.id === 'dropbox:102:7').status, 'submitted');
  assert.ok(snap.items.find((i) => i.id === 'calendar:102:9002').addedByFeed);
  assert.deepEqual(applyFeed(snap, items, { now: NOW }), { added: 0, moved: 0 });
});

await test('只收学校 Brightspace 的日历订阅链接', () => {
  assert.equal(checkFeedUrl('https://brightspace.nyu.edu/d2l/le/calendar/feed/user/feed.ics?token=abc123def456').ok, true);
  assert.equal(checkFeedUrl('webcal://brightspace.nyu.edu/d2l/le/calendar/feed/user/feed.ics?token=abc123def456').url, 'https://brightspace.nyu.edu/d2l/le/calendar/feed/user/feed.ics?token=abc123def456');
  for (const bad of ['http://brightspace.nyu.edu/d2l/le/calendar/feed/user/feed.ics?token=abc123def456', 'https://evil.example/d2l/le/calendar/feed/user/feed.ics?token=abc123def456',
    'https://brightspace.nyu.edu/d2l/home', 'https://brightspace.nyu.edu/d2l/le/calendar/feed/user/feed.ics', 'https://brightspace.nyu.edu@evil.example/d2l/le/calendar/feed/user/feed.ics?token=abc123def456', 'http://127.0.0.1/x.ics?token=abcdefgh', '']) {
    assert.equal(checkFeedUrl(bad).ok, false, bad);
  }
});

// ---- 接口 ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-feed-'));
let feedText = ICS;
const asked = [];
const fetcher = async (url) => { asked.push(url); return feedText == null ? { ok: false, status: 403, text: async () => '' } : { ok: true, status: 200, text: async () => feedText }; };
const { server, runFeeds } = createServer({ dataDir: dir, trustProxy: false, reminderEveryMs: 0, feedEveryMs: 0, mailer: async () => {}, fetcher });
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const api = async (m, p, token, body) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() }; };
const token = (await api('POST', '/api/auth/register', null, { email: 'a@nyu.edu', password: 'password123', firstName: 'Alex', lastName: 'Chen' })).data.token;
await api('POST', '/api/me/verify', token, { firstName: 'Alex', lastName: 'Chen', identifier: '1' });
const FEED = 'https://brightspace.nyu.edu/d2l/le/calendar/feed/user/feed.ics?token=abc123def456';

await test('填链接：不对的当场拒绝，对的马上读一次', async () => {
  assert.equal((await api('PATCH', '/api/me', token, { calFeed: 'https://evil.example/feed.ics?token=abcdefgh' })).status, 400);
  assert.equal(asked.length, 0); // 不合规的链接根本不会去抓
  await api('PUT', '/api/state', token, { snapshot: { lastSync: new Date().toISOString(), courses, items: [] }, snapshotAt: Date.now() });
  const r = await api('PATCH', '/api/me', token, { calFeed: FEED });
  assert.equal(r.status, 200);
  assert.equal(r.data.feed.ok, true);
  assert.deepEqual(asked, [FEED]);
  assert.ok(!JSON.stringify(r.data.user).includes('abc123def456')); // 账号信息里不回显 token
});

await test('电脑关着：服务器定时拉，新作业出现在手机的数据里；插件再同步后不会重复', async () => {
  // 把日期挪到"从现在起几天后"，测试不依赖今天是几号
  const d = (n) => new Date(Date.now() + n * 86400e3).toISOString().replace(/[-:]|\.\d{3}/g, '');
  feedText = ICS.replace('20261208T045900Z', d(3)).replace('20261208T045900Z', d(3)).replace(/TZID=America\/New_York:20261211T235900/g, `:${d(5)}`).replace('DTSTART;VALUE=DATE:20261213', `DTSTART:${d(8)}`).replace('DTEND;VALUE=DATE:20261214', `DTEND:${d(8)}`).replace(/DTSTART;:/g, 'DTSTART:').replace(/DTEND;:/g, 'DTEND:');
  assert.deepEqual(await runFeeds(), { checked: 1 });
  let st = (await api('GET', '/api/state', token)).data;
  assert.deepEqual(st.snapshot.items.map((i) => i.title), ['JavaScript-Behaviour', 'Final Project Proposal', 'Final Oral Exam']);
  assert.equal(st.feed.ok, true);
  assert.equal(st.feed.added + st.feed.moved, 3); // 第一次填链接时可能已经加过，这次就算成"改了时间"
  // 插件醒了，传上来它自己读到的一份（其中一项就是日历里那个）
  const mine = [{ id: 'dropbox:101:55', ids: ['dropbox:101:55', 'calendar:101:9001'], courseId: '101', title: 'JavaScript-Behaviour', type: 'assignment', due: st.snapshot.items[0].due, status: 'submitted' }];
  await api('PUT', '/api/state', token, { snapshot: { lastSync: new Date().toISOString(), courses, items: mine }, snapshotAt: Date.now() + 10 });
  await runFeeds();
  st = (await api('GET', '/api/state', token)).data;
  assert.deepEqual(st.snapshot.items.map((i) => [i.title, i.status]), [['JavaScript-Behaviour', 'submitted'], ['Final Project Proposal', 'unknown'], ['Final Oral Exam', 'unknown']]);
});

await test('链接失效：记下原因，数据不动；清空链接就停', async () => {
  feedText = null;
  await runFeeds();
  let st = (await api('GET', '/api/state', token)).data;
  assert.equal(st.feed.ok, false);
  assert.match(st.feed.error, /失效/);
  assert.equal(st.snapshot.items.length, 3);
  assert.equal((await api('PATCH', '/api/me', token, { calFeed: '' })).data.feed, null);
  const n = asked.length;
  assert.deepEqual(await runFeeds(), { checked: 0 });
  assert.equal(asked.length, n);
  assert.equal((await api('GET', '/api/state', token)).data.feed, null);
});

server.close();
console.log(process.exitCode ? '\n有测试失败' : `\n全部 ${passed} 个测试通过`);
process.exit(process.exitCode || 0);
