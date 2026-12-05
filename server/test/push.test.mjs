// 手机通知：VAPID 签名、订阅、哪些变化会通知、service worker 取消息
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newVapidKeys, vapidAuth, checkEndpoint, diffSnapshots } from '../lib/push.js';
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
    ['news', 'news', 'Web Design 发了公告', 'Class moved online'],
    ['grade', 'grades', '出分了：Lab 2', 'Web Design · 18 / 20'],
    ['item', 'todo', '新作业：Quiz 5', 'Web Design · 截止 12-08'],
    ['item', 'todo', '截止时间改了：Essay', 'Web Design · 现在是 12-12']
  ]);
  // 老版本插件传的数据里没有公告 / 成绩：不会把全部当成"新的"
  assert.deepEqual(diffSnapshots({ courses: base0.courses, items: base0.items }, base0, { now }), []);
  assert.equal(diffSnapshots(base0, next, { now, lang: 'en', hidden: ['2'] })[0].title, 'New announcement in Web Design');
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
  assert.deepEqual(r.data, { ok: true, devices: 1, prefs: { deadline: true, news: true, grade: true, item: true } });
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
  assert.deepEqual((await pull()).map((n) => [n.kind, n.page, n.title, n.body]), [['news', 'news', 'Web Design 发了公告', 'Final review session Friday']]);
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
  assert.match(notes[0].title, /^24 小时内截止：Problem Set 9$/);
  assert.equal((await runReminders()).pushed, 0);
  assert.deepEqual(await pull(), []);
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
