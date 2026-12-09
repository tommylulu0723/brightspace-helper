// 手机通知：VAPID 签名、订阅、哪些变化会通知、service worker 取消息
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newVapidKeys, vapidAuth, checkEndpoint, diffSnapshots, pickCountdowns, deadlineNote, leftLabel, whenFor, fillDue, cleanLeads, cleanTz } from '../lib/push.js';
import { createServer } from '../server.js';

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); } catch (e) { process.exitCode = 1; console.error(`  ✗ ${name}\n`, e); }
}
const EP = 'https://web.push.apple.com/QGk3xyzSECRET';

await test('VAPID：公钥是 65 字节，签出来的 JWT 用公钥验得过，aud 是推送服务的域名', () => {
  const k = newVapidKeys();
  const raw = Buffer.from(k.publicKey, 'base64url');
  assert.equal(raw.length, 65);
  assert.equal(raw[0], 4);
  const auth = vapidAuth(EP, k, 'mailto:a@b.c', Date.parse('2026-12-05T00:00:00Z'));
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(auth);
  assert.ok(m);
  assert.equal(m[4], k.publicKey);
  assert.deepEqual(JSON.parse(Buffer.from(m[1], 'base64url')), { typ: 'JWT', alg: 'ES256' });
  const claims = JSON.parse(Buffer.from(m[2], 'base64url'));
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.sub, 'mailto:a@b.c');
  assert.ok(claims.exp - Date.parse('2026-12-05T00:00:00Z') / 1000 <= 24 * 3600);
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.equal(Buffer.from(m[3], 'base64url').length, 64);
  assert.ok(crypto.verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3], 'base64url')));
});

await test('只认真正的推送服务地址', () => {
  for (const ok of [EP, 'https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://wns2-by3p.notify.windows.com/w/?token=abc']) assert.ok(checkEndpoint(ok), ok);
  for (const bad of ['http://web.push.apple.com/x', 'https://evil.example/x', 'https://push.apple.com.evil.example/x', 'https://127.0.0.1/x', 'https://user:pw@fcm.googleapis.com/x', 'nope', '']) assert.equal(checkEndpoint(bad), null, bad);
});

const now = Date.parse('2026-12-05T12:00:00Z');
const base0 = {
  courses: [{ id: '1', name: 'Web Design' }, { id: '2', name: 'Sociology' }],
  news: [{ id: 'news:1:1', courseId: '1', title: 'Welcome', date: '2026-11-01T00:00:00Z' }],
  grades: { 1: { items: [{ id: 'g1', name: 'Lab 1', num: 9, den: 10, pct: 90 }, { id: 'g2', name: 'Lab 2', num: null, pct: null }] } },
  items: [{ id: 'a', ids: ['a'], courseId: '1', title: 'Essay', due: '2026-12-10T04:59:00Z' }]
};
await test('比较两份数据：新公告 / 出分 / 新作业 / 改期各出一条；第一次同步、旧公告、隐藏的课不通知', () => {
  assert.deepEqual(diffSnapshots(null, base0, { now }), []);
  assert.deepEqual(diffSnapshots(base0, structuredClone(base0), { now }), []);
  const next = structuredClone(base0);
  next.news.unshift({ id: 'news:1:2', courseId: '1', title: 'Class moved online', date: '2026-12-05T10:00:00Z' }, { id: 'news:1:0', courseId: '1', title: 'Old one', date: '2026-10-01T00:00:00Z' }, { id: 'news:2:9', courseId: '2', title: 'Hidden course news', date: '2026-12-05T10:00:00Z' });
  next.grades[1].items[1] = { id: 'g2', name: 'Lab 2', num: 18, den: 20, pct: 90 };
  next.items[0].due = '2026-12-12T04:59:00Z';
  next.items.push({ id: 'b', ids: ['b'], courseId: '1', title: 'Quiz 5', due: '2026-12-08T04:59:00Z' }, { id: 'c', ids: ['c'], courseId: '1', title: 'Past thing', due: '2026-12-01T04:59:00Z' });
  const notes = diffSnapshots(base0, next, { now, hidden: ['2'], fmtDue: (x) => x.slice(5, 10) });
  assert.deepEqual(notes.map((n) => [n.kind, n.page, n.title, n.body]), [
    ['news', 'news', '新通知', 'Web Design 收到了一条通知'],
    ['grade', 'grades', '出分了：Lab 2', 'Web Design · 18 / 20'],
    ['item', 'todo', '新作业：Quiz 5', 'Web Design · 截止 12-08'],
    ['item', 'todo', '截止时间改了：Essay', 'Web Design · 现在是 12-12']
  ]);
  // 老版本插件传的数据里没有公告 / 成绩：不会把全部当成"新的"
  assert.deepEqual(diffSnapshots({ courses: base0.courses, items: base0.items }, base0, { now }), []);
  assert.equal(diffSnapshots(base0, next, { now, lang: 'en', hidden: ['2'] })[0].title, 'New announcement');
});

// ---- 接口 ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-push-'));
const pings = [];
let pushStatus = 201;
const fetcher = async (url, opt) => { pings.push({ url, auth: opt?.headers?.authorization || '', method: opt?.method }); return { ok: pushStatus < 300, status: pushStatus, text: async () => '' }; };
const { server, runReminders } = createServer({ dataDir: dir, trustProxy: false, reminderEveryMs: 0, feedEveryMs: 0, mailer: async () => {}, fetcher });
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const api = async (m, p, token, body) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() }; };
const token = (await api('POST', '/api/auth/register', null, { email: 'a@nyu.edu', password: 'password123', firstName: 'Alex', lastName: 'Chen' })).data.token;
await api('POST', '/api/me/verify', token, { firstName: 'Alex', lastName: 'Chen', identifier: '1' });
await test('倒计时：按自己选的几档发，每档一次；已交的、隐藏的课不发；发晚了写实际还剩多久', () => {
  const t0 = Date.parse('2026-12-09T12:00:00Z');
  const at = (h) => new Date(t0 + h * 3600e3).toISOString();
  const snapshot = { courses: [{ id: '1', name: 'Writing' }, { id: '2', name: 'Hidden' }], items: [
    { id: 'a', courseId: '1', title: 'Essay 2', due: at(30) }, { id: 'b', courseId: '1', title: 'Quiz', due: at(11.9) }, { id: 'c', courseId: '1', title: 'Done', due: at(2), done: 1 },
    { id: 'd', courseId: '2', title: 'X', due: at(2) }, { id: 'e', courseId: '1', title: 'Late find', due: at(0.4) }, { id: 'f', courseId: '1', title: 'Past', due: at(-1) }] };
  const run = (hours, sent = {}, leads = [3, 12, 24]) => pickCountdowns({ snapshot, hiddenCourseIds: ['2'], sent, leads, now: new Date(t0 + hours * 3600e3), isDone: (it) => !!it.done }).map((p) => `${p.item.id}:${p.window}`);
  assert.deepEqual(run(0), ['e:3h', 'b:12h']);
  assert.deepEqual(run(0, { 'e|3h': at(0), 'b|12h': at(0) }), []);
  assert.deepEqual(run(6.1, { 'b|12h': at(0) }), ['a:24h']);
  assert.deepEqual(run(9, { 'b|12h': at(0), 'a|24h': at(6.1) }), ['b:3h']);
  assert.deepEqual(run(18.2, { 'a|24h': at(6.1) }), ['a:12h']);
  assert.deepEqual(run(27.1, { 'a|24h': at(6.1), 'a|12h': at(18.2) }), ['a:3h']);
  assert.deepEqual(run(27.1, { 'a|12h': at(27) }), []); // 上一档刚发过，不追着发
  assert.deepEqual(run(0, {}, []), []);
  assert.deepEqual(run(0, {}, [1]), ['e:1h']);
  assert.equal(leftLabel(24, 23.95 * 3600e3), '还有 24 小时');
  assert.equal(leftLabel(24, 13.2 * 3600e3), '还有不到 14 小时');
  assert.equal(leftLabel(3, 0.4 * 3600e3), '还有 24 分钟');
  assert.equal(leftLabel(1, 3590e3, 'en'), '1 hour left');
  const one = deadlineNote([{ item: { title: 'Essay 2', due: at(3) }, courseName: 'Writing', lead: 3, left: 2.98 * 3600e3 }]);
  assert.deepEqual([one.title, one.body, one.due], ['⏰ 还有 3 小时截止', 'Essay 2 · Writing · {due}', at(3)]);
  const two = deadlineNote([{ item: { title: 'A' }, lead: 3, left: 3 * 3600e3 }, { item: { title: 'B' }, lead: 24, left: 24 * 3600e3 }]);
  assert.deepEqual([two.title, two.body], ['⏰ 2 项快截止了', 'A（还有 3 小时）、B（还有 24 小时）']);
  assert.deepEqual(cleanLeads([24, '3', 5, 12, 12]), [3, 12, 24]);
  assert.equal(cleanLeads('x'), null);
});

await test('几点截止按设备自己的时区写', () => {
  const now = Date.parse('2026-12-09T20:00:00Z'); // 纽约 15:00，上海 12/10 04:00
  const due = '2026-12-10T04:59:00Z';
  assert.equal(whenFor(due, { now, tz: 'America/New_York' }), '今天 23:59');
  assert.equal(whenFor(due, { now, tz: 'Asia/Shanghai' }), '今天 12:59');
  assert.equal(whenFor(due, { now, tz: 'America/Los_Angeles', lang: 'en' }), 'today 8:59 PM');
  assert.equal(whenFor('2026-12-11T04:59:00Z', { now, tz: 'America/New_York' }), '明天 23:59');
  assert.match(whenFor('2026-12-15T04:59:00Z', { now, tz: 'America/New_York' }), /^12\/14 周一 23:59$/);
  assert.equal(whenFor(due, { now, tz: 'Not/AZone' }), '今天 23:59');
  assert.equal(cleanTz('Asia/Shanghai'), 'Asia/Shanghai');
  assert.equal(cleanTz('<script>'), '');
  assert.equal(fillDue('Web Design · 截止 {due}', due, { now, tz: 'Asia/Shanghai' }), 'Web Design · 截止 今天 12:59');
  assert.equal(fillDue('no placeholder', due, { now }), 'no placeholder');
});

const soon = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const snap = () => ({ lastSync: new Date().toISOString(), courses: [{ id: '1', name: 'Web Design' }], news: [], grades: { 1: { items: [] } }, items: [{ id: 'far', ids: ['far'], courseId: '1', title: 'Essay', type: 'assignment', due: soon(200), status: 'open' }] });
const pull = async () => (await api('POST', '/api/push/pull', null, { endpoint: EP })).data.notes;

await test('订阅、测试通知、service worker 取消息（每条只取一次）', async () => {
  assert.equal((await api('GET', '/api/push/key', null)).status, 401);
  const key = (await api('GET', '/api/push/key', token)).data.key;
  assert.equal(Buffer.from(key, 'base64url').length, 65);
  assert.equal((await api('POST', '/api/push/subscribe', token, { endpoint: 'https://evil.example/x' })).status, 400);
  assert.equal((await api('POST', '/api/push/test', token)).status, 400);
  const r = await api('POST', '/api/push/subscribe', token, { endpoint: EP });
  assert.deepEqual(r.data, { ok: true, devices: 1, prefs: { deadline: true, news: true, grade: true, item: true }, leads: [3, 24] });
  assert.equal((await api('POST', '/api/push/subscribe', token, { endpoint: EP })).data.devices, 1); // 重复订阅不会变成两台
  assert.equal((await api('POST', '/api/push/test', token)).data.sent, 1);
  assert.equal(pings.length, 1);
  assert.equal(pings[0].url, EP);
  assert.match(pings[0].auth, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
  const notes = await pull();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].title, '通知已经通了');
  assert.deepEqual(await pull(), []);
  assert.deepEqual((await api('POST', '/api/push/pull', null, { endpoint: 'https://web.push.apple.com/someone-else' })).data.notes, []);
  assert.ok(!JSON.stringify((await api('GET', '/api/me', token)).data).includes('QGk3xyzSECRET')); // 账号信息里不带推送地址
});

await test('插件传来新数据：出新公告就通知；关掉那一类就不通知', async () => {
  await api('PUT', '/api/state', token, { snapshot: snap(), snapshotAt: Date.now() });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(await pull(), []); // 第一份数据不通知
  const s2 = snap(); s2.news = [{ id: 'news:1:5', courseId: '1', title: 'Final review session Friday', date: new Date().toISOString() }];
  await api('PUT', '/api/state', token, { snapshot: s2, snapshotAt: Date.now() + 1 });
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual((await pull()).map((n) => [n.kind, n.page, n.title, n.body]), [['news', 'news', '新通知', 'Web Design 收到了一条通知']]);
  assert.deepEqual((await api('PATCH', '/api/me', token, { push: { news: false } })).data.push.prefs, { deadline: true, news: false, grade: true, item: true });
  const s3 = structuredClone(s2); s3.news.unshift({ id: 'news:1:6', courseId: '1', title: 'Another', date: new Date().toISOString() });
  s3.grades[1].items.push({ id: 'g9', name: 'Midterm', num: 88, den: 100, pct: 88 });
  const before = pings.length;
  await api('PUT', '/api/state', token, { snapshot: s3, snapshotAt: Date.now() + 2 });
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual((await pull()).map((n) => n.title), ['出分了：Midterm']);
  assert.equal(pings.length, before + 1);
});

await test('截止提醒：邮件没配置也照样发手机通知，同一个窗口只发一次', async () => {
  const s = snap(); s.items.push({ id: 'due', ids: ['due'], courseId: '1', title: 'Problem Set 9', type: 'assignment', due: soon(20), status: 'open' }, { id: 'done', ids: ['done'], courseId: '1', title: 'Already in', type: 'assignment', due: soon(10), status: 'submitted' });
  s.news = [{ id: 'news:1:5', courseId: '1', title: 'x', date: new Date().toISOString() }, { id: 'news:1:6', courseId: '1', title: 'y', date: new Date().toISOString() }];
  s.grades[1].items.push({ id: 'g9', name: 'Midterm', num: 88, den: 100, pct: 88 });
  await api('PATCH', '/api/me', token, { push: { item: false } });
  await api('PUT', '/api/state', token, { snapshot: s, snapshotAt: Date.now() + 3 });
  await new Promise((r) => setTimeout(r, 50));
  const r = await runReminders();
  assert.equal(r.reason, 'MAIL_OFF');
  assert.equal(r.pushed, 1);
  const notes = await pull();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].title, '⏰ 还有不到 20 小时截止');
  assert.match(notes[0].body, /^Problem Set 9 · Web Design · (今天|明天) \d\d:\d\d$/);
  assert.equal((await runReminders()).pushed, 0);
  assert.deepEqual(await pull(), []);
});

await test('自己选提前多久；改档位不会一口气补发；同一条通知，不同时区的设备各按自己的时间写', async () => {
  const EP2 = 'https://fcm.googleapis.com/fcm/send/second-device';
  await api('POST', '/api/push/subscribe', token, { endpoint: EP, tz: 'America/New_York' });
  assert.equal((await api('POST', '/api/push/subscribe', token, { endpoint: EP2, tz: 'Asia/Shanghai' })).data.devices, 2);
  const s = snap(); s.items.push({ id: 'ps', ids: ['ps'], courseId: '1', title: 'Problem Set 10', type: 'assignment', due: soon(20), status: 'open' }, { id: 'far', ids: ['far'], courseId: '1', title: 'Paper', type: 'assignment', due: soon(60), status: 'open' });
  await api('PATCH', '/api/me', token, { push: { item: false, news: false, grade: false, leads: [] } });
  await api('PUT', '/api/state', token, { snapshot: s, snapshotAt: Date.now() + 9 });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await runReminders()).pushed, 0); // 一档都没选
  const out = await api('PATCH', '/api/me', token, { push: { leads: [1, 12, 99, 48] } });
  assert.deepEqual(out.data.push.leads, [1, 12, 48]);
  assert.deepEqual((await api('PATCH', '/api/me', token, { push: { news: false } })).data.push.leads, [1, 12, 48]); // 只改开关不动它
  assert.equal((await runReminders()).pushed, 0); // 20 小时那项已经在 48 小时档里面了：改设置不补发
  const later = (h) => new Date(Date.now() + h * 3600e3);
  assert.equal((await runReminders(later(8.2))).pushed, 1); // 过 8 个多小时：还剩不到 12 小时
  const a = await pull();
  const b = (await api('POST', '/api/push/pull', null, { endpoint: EP2 })).data.notes;
  assert.deepEqual([a.length, b.length, a[0].title, b[0].title], [1, 1, '⏰ 还有 12 小时截止', '⏰ 还有 12 小时截止']);
  const fmt = (tz) => new Intl.DateTimeFormat('zh-CN', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(s.items.at(-2).due));
  assert.ok(a[0].body.startsWith('Problem Set 10 · Web Design · ') && a[0].body.endsWith(fmt('America/New_York')) && b[0].body.endsWith(fmt('Asia/Shanghai')), `${a[0].body} | ${b[0].body}`);
  assert.notEqual(a[0].body, b[0].body);
  assert.equal((await runReminders(later(8.3))).pushed, 0);
  assert.equal((await runReminders(later(12.1))).pushed, 1); // 60 小时那项进 48 小时档
  assert.equal((await pull())[0].title, '⏰ 还有 48 小时截止');
  await api('POST', '/api/push/unsubscribe', token, { endpoint: EP2 });
});

await test('推送服务说订阅失效了（410）：自动摘掉这台设备', async () => {
  pushStatus = 410;
  const gone = await api('POST', '/api/push/test', token);
  assert.equal(gone.status, 502);
  assert.match(gone.data.error, /订阅已经失效/);
  assert.equal((await api('GET', '/api/me', token)).data.push.devices, 0);
  pushStatus = 201;
  await api('POST', '/api/push/subscribe', token, { endpoint: EP });
  assert.equal((await api('POST', '/api/push/unsubscribe', token, { endpoint: EP })).data.devices, 0);
});

server.close();
console.log(process.exitCode ? '\n有测试失败' : `\n全部 ${passed} 个测试通过`);
process.exit(process.exitCode || 0);
