// 课程助手后端：账号、云同步、管理后台、手机版查看页。零依赖，Node 20+。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createDb } from './lib/db.js';
import {
  hashPassword, verifyPassword, newToken, tokenHash, newId, newInviteCode, tempPassword,
  validEmail, passwordProblem, rateLimiter
} from './lib/auth.js';
import { namesMatch, displayName } from './lib/names.js';
import { sendMail, smtpConfigured } from './lib/mailer.js';
import { pickReminders, pruneSent, buildReminderEmail, itemKey } from './lib/reminders.js';
import { staleCheck, upcomingFrom, buildStaleEmail } from './lib/stale.js';
import { checkFeedUrl, parseIcs, feedItems, applyFeed, fetchFeed } from './lib/feed.js';
import { newVapidKeys, checkEndpoint, ping, PUSH_KINDS, prefsOf, diffSnapshots, feedNotes, deadlineNote, pickCountdowns, leadsOf, cleanLeads, cleanTz, fillDue } from './lib/push.js';

// 和插件共用"是否已完成"的判断：Docker 里在 ./shared/lib，源码里在 ../extension/src/lib
const __here = path.dirname(fileURLToPath(import.meta.url));
const FORMAT_JS = [path.join(__here, 'shared/lib/format.js'), path.join(__here, '../extension/src/lib/format.js')].find((f) => fs.existsSync(f));
const { isDone } = await import(FORMAT_JS);

export const SERVER_VERSION = '1.5.1';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSION_IDLE_DAYS = 60;
const DAY = 24 * 3600 * 1000;

const today = (d = new Date()) => d.toISOString().slice(0, 10);
const num = (v, max = 1e9) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(max, Math.round(Number(v)))) : 0);
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);

class HttpError extends Error {
  constructor(status, message, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8'
};

export function createServer({ dataDir = process.env.DATA_DIR || path.join(__dirname, 'data'), adminEmails = process.env.ADMIN_EMAILS || '', trustProxy = process.env.TRUST_PROXY !== '0', siteName = process.env.SITE_NAME || '课程助手', reminderEveryMs = 5 * 60 * 1000, mailer = sendMail, feedEveryMs = Number(process.env.FEED_EVERY_MIN || 15) * 60 * 1000, feedHosts = (process.env.FEED_HOSTS || 'brightspace.nyu.edu').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean), fetcher = (...a) => globalThis.fetch(...a) } = {}) {
  const db = createDb(dataDir);
  const D = () => db.data;
  const admins = new Set(adminEmails.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const authLimit = rateLimiter({ windowMs: 15 * 60 * 1000, max: 20 });
  const PUBLIC = path.join(__dirname, 'public');
  // 手机网页这一版的"指纹"：每个接口的回应都带上；手机发现和自己打开时的不一样，就自己重新加载拿新版
  const WEB_BUILD = (() => {
    const hsh = createHash('sha1');
    for (const f of ['m/index.html', 'm/m.js', 'm/m.css', 'm/sw.js', 'theme.js']) { try { hsh.update(fs.readFileSync(path.join(PUBLIC, f))); } catch { /* 没有就算了 */ } }
    return hsh.digest('hex').slice(0, 12);
  })();
  const SHARED_LIB = [path.join(__dirname, 'shared'), path.join(__dirname, '..', 'extension', 'src')];

  // ---------------- 工具 ----------------
  const publicUser = (u) => ({
    id: u.id, email: u.email, name: u.name, firstName: u.firstName || '', lastName: u.lastName || '', role: u.role, createdAt: u.createdAt,
    verify: u.verify || { status: 'pending' },
    reminders: { h24: u.reminders?.h24 !== false, h3: u.reminders?.h3 !== false, stale: u.reminders?.stale !== false },
    lang: u.lang === 'en' ? 'en' : 'zh',
    mustChangePassword: !!u.mustChangePassword
  });
  const verified = (u) => u.verify?.status === 'ok';
  const mailCfg = () => D().settings.mail || {};
  const siteUrl = (req) => D().settings.siteUrl || (req ? `https://${req.headers.host}` : '');

  function clientIp(req) {
    if (trustProxy) {
      const xf = req.headers['x-forwarded-for'];
      if (xf) return String(xf).split(',')[0].trim();
    }
    return req.socket.remoteAddress || '';
  }

  function send(res, status, body, headers = {}) {
    const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, {
      'content-type': typeof body === 'string' || Buffer.isBuffer(body) ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-web-build': WEB_BUILD,
      ...headers
    });
    res.end(data);
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > limit) {
          reject(new HttpError(413, '数据太大'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        if (!chunks.length) return resolve({});
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new HttpError(400, '请求格式不对')); }
      });
      req.on('error', reject);
    });
  }

  function cors(req, res) {
    const origin = req.headers.origin;
    if (!origin) return;
    const host = req.headers.host;
    const ok = origin.startsWith('chrome-extension://') || origin.startsWith('moz-extension://') || origin === `https://${host}` || origin === `http://${host}`;
    if (ok) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
      res.setHeader('access-control-allow-headers', 'authorization, content-type');
      res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('access-control-max-age', '600');
    }
  }

  function authenticate(req, { required = true, admin = false } = {}) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
    if (!token) {
      if (required) throw new HttpError(401, '请先登录', 'NO_TOKEN');
      return null;
    }
    const th = tokenHash(token);
    const s = D().sessions.find((x) => x.tokenHash === th);
    if (!s || Date.now() - Date.parse(s.lastUsedAt) > SESSION_IDLE_DAYS * DAY) throw new HttpError(401, '登录已过期，请重新登录', 'EXPIRED');
    const u = D().users.find((x) => x.id === s.userId);
    if (!u) throw new HttpError(401, '账号不存在', 'NO_USER');
    if (u.disabled) throw new HttpError(401, '账号已被管理员停用', 'DISABLED');
    if (admin && u.role !== 'admin') throw new HttpError(403, '需要管理员权限');
    const now = new Date().toISOString();
    if (Date.now() - Date.parse(s.lastUsedAt) > 60 * 1000) {
      s.lastUsedAt = now;
      u.lastSeenAt = now;
      db.save();
    }
    return { user: u, session: s };
  }

  function createSession(u, req) {
    const token = newToken();
    const now = new Date().toISOString();
    D().sessions.push({ tokenHash: tokenHash(token), userId: u.id, createdAt: now, lastUsedAt: now, ua: str(req.headers['user-agent'], 160), ip: clientIp(req) });
    // 每人最多保留 10 个登录设备
    const mine = D().sessions.filter((s) => s.userId === u.id).sort((a, b) => Date.parse(b.lastUsedAt) - Date.parse(a.lastUsedAt));
    if (mine.length > 10) {
      const drop = new Set(mine.slice(10).map((s) => s.tokenHash));
      D().sessions = D().sessions.filter((s) => !drop.has(s.tokenHash));
    }
    u.lastSeenAt = now;
    db.save();
    return token;
  }

  function publicSettingsAdmin() {
    const s = D().settings;
    const { pass, ...mail } = s.mail || {};
    return { ...s, mail: { ...mail, hasPass: !!pass, configured: smtpConfigured(s.mail) } };
  }

  // ---------------- 发信 ----------------
  async function deliver(to, msg, { kind = 'reminder', userId = null } = {}) {
    const cfg = mailCfg();
    const day = today();
    const st = ((D().mailStats ||= {})[day] ||= { sent: 0, failed: 0 });
    for (const k of Object.keys(D().mailStats)) if (Date.now() - Date.parse(k) > 30 * DAY) delete D().mailStats[k];
    const log = (D().mailLog ||= []);
    try {
      await mailer(cfg, { to, ...msg });
      st.sent += 1;
      log.unshift({ at: new Date().toISOString(), to, subject: msg.subject, kind, ok: true, userId });
    } catch (e) {
      st.failed += 1;
      log.unshift({ at: new Date().toISOString(), to, subject: msg.subject, kind, ok: false, error: e.message, userId });
      throw e;
    } finally {
      if (log.length > 200) log.length = 200;
      db.save();
    }
  }

  let reminderRunning = false;
  async function runReminders(now = new Date()) {
    if (reminderRunning) return { skipped: true };
    const mailOn = smtpConfigured(mailCfg());
    reminderRunning = true;
    let sent = 0;
    let failed = 0;
    let stale = 0;
    let pushed = 0;
    try {
      for (const u of D().users) {
        if (u.disabled || !verified(u)) continue;
        // 手机通知：和邮件各记各的"发过没有"，邮件没配置也照发
        try { if (await pushDeadlines(u, now)) pushed += 1; } catch (e) { console.error('手机通知出错', u.email, e); }
        if (!mailOn) continue;
        // 好久没同步：单独一封，和截止提醒互不影响
        try { if (await runStale(u, now)) stale += 1; } catch { failed += 1; }
        if (u.reminders?.h24 === false && u.reminders?.h3 === false) continue;
        const st = db.readState(u.id);
        if (!st.snapshot) continue;
        const picks = pickReminders({
          snapshot: st.snapshot, overrides: st.overrides || {}, hiddenCourseIds: st.settings?.hiddenCourseIds || [],
          sent: st.reminded || {}, prefs: u.reminders || {}, now, isDone
        });
        if (!picks.length) continue;
        const mail = buildReminderEmail({ name: u.firstName || u.name, picks, now, siteUrl: siteUrl(), snapshotAt: st.snapshotAt || 0, lang: u.lang });
        try {
          await deliver(u.email, mail, { kind: 'reminder', userId: u.id });
          const fresh = db.readState(u.id); // 发信期间插件可能刚上传过，重新读一次再写
          const reminded = pruneSent(fresh.reminded || {}, now);
          for (const p of picks) reminded[`${itemKey(p.item)}|${p.window}`] = now.toISOString();
          fresh.reminded = reminded;
          db.writeState(u.id, fresh);
          u.reminderCount = (u.reminderCount || 0) + 1;
          u.lastReminderAt = now.toISOString();
          sent += 1;
        } catch {
          failed += 1; // 下一轮（5 分钟后）再试；失败原因记在发信记录里
        }
      }
    } finally {
      reminderRunning = false;
      db.save();
    }
    if (!mailOn) return { ok: false, reason: 'MAIL_OFF', sent: 0, pushed };
    return { ok: true, sent, failed, stale, pushed };
  }

  // ---------------- 手机通知（Web Push） ----------------
  const vapid = () => {
    const set = D().settings;
    if (!set.vapid?.publicKey) { set.vapid = newVapidKeys(); db.save(); }
    return set.vapid;
  };
  // VAPID 里的联系方式：Apple 要求是真实的 mailto: 或 https 地址，随便填的会被拒（BadJwtToken）
  const pushSubject = () => {
    const a = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.exec(D().settings.mail?.from || '')?.[0] || D().users.find((u) => u.role === 'admin' && !u.disabled)?.email || D().users[0]?.email;
    return a ? `mailto:${a}` : (D().settings.siteUrl || 'https://example.com');
  };
  // 通知里的时间先留个 {due}，手机来取的时候再按那台设备自己的时区写
  const fmtDueFor = () => () => '{due}';
  /** 给一个用户发通知：按他的开关筛掉不要的类型，写进他的待取队列，再挨个设备"敲门" */
  let lastPushError = '';
  async function notify(u, notes, now = Date.now()) {
    const prefs = prefsOf(u);
    const list = (notes || []).filter((n) => n && (n.kind === 'test' || prefs[n.kind]));
    if (!list.length || !u.pushSubs?.length) return 0;
    const st = db.readState(u.id);
    const q = st.pushQueue || [];
    let seq = st.pushSeq || 0;
    for (const n of list) q.push({ seq: ++seq, at: new Date(now).toISOString(), kind: n.kind, title: String(n.title || '').slice(0, 120), body: String(n.body || '').slice(0, 240), page: n.page || 'todo', ...(n.due ? { due: n.due } : {}) });
    st.pushQueue = q.slice(-40);
    st.pushSeq = seq;
    db.writeState(u.id, st);
    let okN = 0;
    for (const sub of [...u.pushSubs]) {
      const r = await ping(sub.endpoint, { keys: vapid(), subject: pushSubject(), fetcher });
      sub.lastAt = new Date(now).toISOString();
      sub.lastOk = !!r.ok;
      if (r.ok) okN += 1;
      else if (r.gone) u.pushSubs = u.pushSubs.filter((x) => x.endpoint !== sub.endpoint);
      else sub.lastError = r.error || '';
      if (!r.ok) lastPushError = r.gone ? '这台设备的订阅已经失效，请把通知关掉再重新打开一次' : (r.error || '');
    }
    u.pushCount = (u.pushCount || 0) + okN;
    db.save();
    return okN;
  }
  const pushInfoOf = (u) => ({ devices: u.pushSubs?.length || 0, prefs: prefsOf(u), leads: leadsOf(u) });
  async function pushDeadlines(u, now) {
    if (!u.pushSubs?.length || !prefsOf(u).deadline) return false;
    const st = db.readState(u.id);
    if (!st.snapshot) return false;
    const picks = pickCountdowns({ snapshot: st.snapshot, overrides: st.overrides || {}, hiddenCourseIds: st.settings?.hiddenCourseIds || [], sent: st.pushed || {}, leads: leadsOf(u), now, isDone, itemKey });
    if (!picks.length) return false;
    // 先记"发过了"再发：推送服务偶尔慢，免得下一轮又发一遍
    const fresh = db.readState(u.id);
    const done = pruneSent(fresh.pushed || {}, now);
    for (const p of picks) done[`${itemKey(p.item)}|${p.window}`] = now.toISOString();
    fresh.pushed = done;
    db.writeState(u.id, fresh);
    await notify(u, [deadlineNote(picks, { lang: u.lang })], now.getTime());
    return true;
  }

  function pushRoutes() {
  route('GET', '/api/push/key', ({ req }) => {
    authenticate(req);
    return { key: vapid().publicKey };
  });
  route('POST', '/api/push/subscribe', ({ req, body }) => {
    const { user } = authenticate(req);
    requireVerified(user);
    const endpoint = checkEndpoint(body.endpoint || body.subscription?.endpoint);
    if (!endpoint) throw new HttpError(400, '这个设备的推送地址不认识');
    // 同一个地址只属于一个账号（换账号登录时从旧账号上摘掉）
    for (const o of D().users) if (o.pushSubs?.some((x) => x.endpoint === endpoint) && o.id !== user.id) o.pushSubs = o.pushSubs.filter((x) => x.endpoint !== endpoint);
    const had = (user.pushSubs || []).find((x) => x.endpoint === endpoint);
    const subs = (user.pushSubs || []).filter((x) => x.endpoint !== endpoint);
    const st = db.readState(user.id);
    // tz：这台设备自己的时区（通知里的"几点截止"按它写）；每次打开手机页面都会报一次，出门旅行也跟着变
    const tz = cleanTz(body.tz) || had?.tz || '';
    subs.push({ ...(had || { at: new Date().toISOString(), cursor: st.pushSeq || 0 }), endpoint, ua: str(req.headers['user-agent'], 160), ...(tz ? { tz } : {}) });
    user.pushSubs = subs.slice(-5);
    db.save();
    return { ok: true, ...pushInfoOf(user) };
  });
  route('POST', '/api/push/unsubscribe', ({ req, body }) => {
    const { user } = authenticate(req);
    const endpoint = String(body.endpoint || '');
    user.pushSubs = (user.pushSubs || []).filter((x) => x.endpoint !== endpoint);
    db.save();
    return { ok: true, devices: user.pushSubs.length };
  });
  route('POST', '/api/push/test', async ({ req }) => {
    const { user } = authenticate(req);
    if (!user.pushSubs?.length) throw new HttpError(400, '这个账号还没有打开通知的设备');
    const en = user.lang === 'en';
    const n = await notify(user, [{ kind: 'test', page: 'me', title: en ? 'Notifications are working' : '通知已经通了', body: en ? 'This is what a Course Helper notification looks like.' : '以后课程助手的提醒就长这样。' }]);
    if (!n) throw new HttpError(502, `推送服务没收下：${lastPushError || '原因不明'}`);
    return { ok: true, sent: n };
  });
  // 手机上的 service worker 被"敲门"叫醒后来这里取内容。它拿不到登录状态，凭推送地址认人（那个地址本身就是一串别人猜不到的密钥）
  const pullLimit = rateLimiter({ windowMs: 60 * 1000, max: 60 });
  route('POST', '/api/push/pull', ({ req, body }) => {
    if (!pullLimit(`pull:${clientIp(req)}`)) throw new HttpError(429, '太频繁了');
    const endpoint = String(body.endpoint || '');
    const user = endpoint ? D().users.find((u) => u.pushSubs?.some((x) => x.endpoint === endpoint)) : null;
    if (!user || user.disabled) return { notes: [] };
    const sub = user.pushSubs.find((x) => x.endpoint === endpoint);
    const st = db.readState(user.id);
    const notes = (st.pushQueue || []).filter((n) => n.seq > (sub.cursor || 0)).slice(-4);
    if (notes.length) { sub.cursor = notes[notes.length - 1].seq; db.save(); }
    const o = { now: Date.now(), lang: user.lang || 'zh', tz: sub.tz };
    return { notes: notes.map(({ seq, at, kind, title, body: b, page, due }) => ({ id: seq, at, kind, title: fillDue(title, due, o), body: fillDue(b, due, o), page })), lang: user.lang || 'zh' };
  });
  }

  // 插件超过 48 小时没读到 Brightspace：发邮件提醒（同一次断档最多 2 封）
  async function runStale(u, now) {
    const st = db.readState(u.id);
    const hit = staleCheck({ user: u, state: st, now });
    if (!hit) return false;
    const upcoming = upcomingFrom({ snapshot: st.snapshot, overrides: st.overrides || {}, hiddenCourseIds: st.settings?.hiddenCourseIds || [], now, isDone });
    const mail = buildStaleEmail({ name: u.firstName || u.name, hours: hit.hours, reason: hit.reason, upcoming, siteUrl: siteUrl(), lang: u.lang });
    try {
      await deliver(u.email, mail, { kind: 'stale', userId: u.id });
    } finally {
      // 发失败也记一次，免得每 5 分钟重试轰炸（失败原因在发信记录里）
      const fresh = db.readState(u.id);
      if ((fresh.snapshotAt || 0) === (st.snapshotAt || 0)) {
        fresh.staleNotice = { for: st.snapshotAt, count: hit.stage, lastAt: now.toISOString(), reason: hit.reason };
        db.writeState(u.id, fresh);
      }
      u.staleNotice = { at: now.toISOString(), stage: hit.stage, reason: hit.reason };
    }
    return true;
  }

  function flagsFor() {
    return { sync: D().settings.flags.sync !== false };
  }

  // ---------------- 路由 ----------------
  const routes = [];
  const route = (method, pattern, handler, opts = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    routes.push({ method, re, keys, handler, limit: opts.limit || 64 * 1024 });
  };

  route('GET', '/healthz', () => ({ ok: true, version: SERVER_VERSION }));

  route('GET', '/api/info', () => ({
    name: siteName,
    version: SERVER_VERSION,
    registration: D().users.length === 0 ? 'open' : D().settings.registration,
    firstUser: D().users.length === 0,
    announcement: D().settings.announcement || ''
  }));

  route('POST', '/api/auth/register', async ({ req, body }) => {
    if (!authLimit(`auth:${clientIp(req)}`)) throw new HttpError(429, '尝试次数太多，过 15 分钟再试');
    const email = str(body.email, 120).toLowerCase();
    const firstName = str(body.firstName, 40);
    const lastName = str(body.lastName, 40);
    const password = String(body.password || '');
    if (!firstName || !lastName) throw new HttpError(400, '请填写 First name 和 Last name（要和 Brightspace 上的一致）');
    const name = displayName(firstName, lastName);
    if (!validEmail(email)) throw new HttpError(400, '邮箱格式不对');
    const pp = passwordProblem(password);
    if (pp) throw new HttpError(400, pp);
    if (D().users.some((u) => u.email === email)) throw new HttpError(409, '这个邮箱已经注册过了，直接登录就行');

    const first = D().users.length === 0;
    const mode = D().settings.registration;
    let invite = null;
    if (!first && !admins.has(email)) {
      if (mode === 'closed') throw new HttpError(403, '管理员暂时关闭了注册');
      if (mode === 'invite') {
        const code = str(body.invite, 20).toUpperCase();
        invite = D().invites.find((i) => i.code === code);
        if (!code) throw new HttpError(400, '需要邀请码，找管理员要一个', 'INVITE_REQUIRED');
        if (!invite || invite.usesLeft <= 0) throw new HttpError(400, '邀请码不对或已经用完了', 'INVITE_INVALID');
      }
    }
    const now = new Date().toISOString();
    const u = {
      id: newId('u'), email, name, firstName, lastName, role: first || admins.has(email) ? 'admin' : 'user',
      verify: { status: 'pending' }, reminders: { h24: true, h3: true }, lang: body.lang === 'en' ? 'en' : 'zh',
      passwordHash: hashPassword(password), disabled: false, createdAt: now, lastSeenAt: now, lastSyncAt: null,
      invitedWith: invite ? invite.code : null
    };
    D().users.push(u);
    if (invite) {
      invite.usesLeft -= 1;
      invite.usedBy.push({ userId: u.id, email, at: now });
    }
    db.audit('register', email, first ? '第一个用户，自动成为管理员' : invite ? `邀请码 ${invite.code}` : '');
    const token = createSession(u, req);
    return { token, user: publicUser(u), flags: flagsFor() };
  });

  route('POST', '/api/auth/login', async ({ req, body }) => {
    if (!authLimit(`auth:${clientIp(req)}`)) throw new HttpError(429, '尝试次数太多，过 15 分钟再试');
    const email = str(body.email, 120).toLowerCase();
    const u = D().users.find((x) => x.email === email);
    if (!u || !verifyPassword(String(body.password || ''), u.passwordHash)) throw new HttpError(401, '邮箱或密码不对', 'BAD_LOGIN');
    if (u.disabled) throw new HttpError(403, '账号已被管理员停用', 'DISABLED');
    const token = createSession(u, req);
    return { token, user: publicUser(u), flags: flagsFor() };
  });

  route('POST', '/api/auth/logout', ({ req }) => {
    const a = authenticate(req);
    D().sessions = D().sessions.filter((s) => s !== a.session);
    db.save();
    return { ok: true };
  });

  // ---------- 日历订阅：电脑关着的时候，服务器自己去 Brightspace 的日历订阅里看有没有新作业 / 改了的截止时间 ----------
  const feedInfo = (user) => (user.calFeed ? { on: true, ...(db.readState(user.id).feed || {}) } : null);
  async function refreshFeed(user, now = Date.now()) {
    const chk = checkFeedUrl(user.calFeed, feedHosts);
    const r = chk.ok ? await fetchFeed(chk.url, { fetcher }) : { ok: false, error: chk.error };
    // 上面那一步要等网络；等完再读状态、改完马上写回，中间不再等别的，免得把插件刚传上来的数据盖掉
    const st = db.readState(user.id);
    const prev = st.feed || {};
    const meta = { at: new Date(now).toISOString(), ok: r.ok, okAt: prev.okAt || null, count: prev.count || 0, added: 0, moved: 0 };
    let notes = [];
    if (!r.ok) {
      meta.error = r.error;
      meta.fails = (prev.fails || 0) + 1;
    } else {
      const events = parseIcs(r.text);
      meta.okAt = meta.at;
      meta.events = events.length;
      if (st.snapshot) {
        const items = feedItems(events, { courses: st.snapshot.courses || [], base: chk.base, now });
        const res = applyFeed(st.snapshot, items, { now });
        meta.count = items.length;
        meta.added = res.added;
        meta.moved = res.moved;
        if (res.added || res.moved) meta.changedAt = meta.at;
        // 第一次接上订阅时一口气加进来的不通知（那是补旧账），之后新出现的才通知
        if (prev.okAt && (res.addedItems.length || res.movedItems.length)) notes = feedNotes({ added: res.addedItems, moved: res.movedItems }, { lang: user.lang, courses: st.snapshot.courses || [], fmtDue: fmtDueFor(user) });
        else if (prev.changedAt) meta.changedAt = prev.changedAt;
      }
    }
    st.feed = meta;
    db.writeState(user.id, st);
    if (notes.length) notify(user, notes, now).catch((e) => console.error('手机通知出错', e));
    return meta;
  }
  let feedsRunning = false;
  async function runFeeds(now = Date.now()) {
    if (feedsRunning) return { skipped: true };
    feedsRunning = true;
    let n = 0;
    try {
      for (const u of D().users) {
        if (!u.calFeed || u.disabled || !verified(u)) continue;
        try { await refreshFeed(u, now); n++; } catch (e) { console.error('日历订阅出错', u.email, e); }
      }
    } finally { feedsRunning = false; }
    return { checked: n };
  }

  pushRoutes();

  route('GET', '/api/me', ({ req }) => {
    const { user } = authenticate(req);
    return { user: publicUser(user), feed: feedInfo(user), push: pushInfoOf(user), flags: flagsFor(), announcement: D().settings.announcement || '' };
  });

  route('PATCH', '/api/me', async ({ req, body }) => {
    const { user } = authenticate(req);
    // 校验通过后不能自己改名字（要改找管理员），没通过时可以改正拼写
    if ((body.firstName != null || body.lastName != null) && !verified(user)) {
      const f = str(body.firstName ?? user.firstName, 40);
      const l = str(body.lastName ?? user.lastName, 40);
      if (!f || !l) throw new HttpError(400, 'First name 和 Last name 都要填');
      user.firstName = f;
      user.lastName = l;
      user.name = displayName(f, l);
      user.verify = { status: 'pending' };
    }
    if (body.lang === 'en' || body.lang === 'zh') user.lang = body.lang;
    if (body.reminders && typeof body.reminders === 'object') {
      const r = body.reminders;
      const old = user.reminders || {};
      user.reminders = { h24: (r.h24 ?? old.h24) !== false, h3: (r.h3 ?? old.h3) !== false, stale: (r.stale ?? old.stale) !== false };
    }
    if (body.push && typeof body.push === 'object') {
      const cur = prefsOf(user);
      user.pushPrefs = Object.fromEntries(PUSH_KINDS.map((k) => [k, (body.push[k] ?? cur[k]) !== false]));
      const leads = cleanLeads(body.push.leads);
      if (leads) {
        user.pushLeads = leads;
        // 刚改了档位：已经在新档位里面的那些事项算"提醒过了"，不然一改设置就会一口气弹一串
        const st = db.readState(user.id);
        if (st.snapshot) {
          const now = new Date();
          const done = pruneSent(st.pushed || {}, now);
          for (const p of pickCountdowns({ snapshot: st.snapshot, overrides: st.overrides || {}, hiddenCourseIds: st.settings?.hiddenCourseIds || [], sent: done, leads, now, isDone, itemKey })) done[`${itemKey(p.item)}|${p.window}`] = now.toISOString();
          st.pushed = done;
          db.writeState(user.id, st);
        }
      }
    }
    if (body.calFeed != null) {
      requireVerified(user);
      const raw = str(body.calFeed, 600);
      if (!raw) {
        delete user.calFeed;
        const st = db.readState(user.id);
        if (st.feed) { delete st.feed; db.writeState(user.id, st); }
      } else {
        const chk = checkFeedUrl(raw, feedHosts);
        if (!chk.ok) throw new HttpError(400, chk.error);
        const before = user.calFeed;
        user.calFeed = chk.url;
        // 马上试一次：链接不对当场就告诉你，不用等十几分钟才发现
        const meta = await refreshFeed(user);
        if (!meta.ok) {
          if (before) user.calFeed = before; else delete user.calFeed;
          throw new HttpError(400, meta.error || '这个链接读不了');
        }
      }
    }
    db.save();
    return { user: publicUser(user), feed: feedInfo(user), push: pushInfoOf(user) };
  });

  // 插件读到 Brightspace 上的姓名后调用：一致才放行，并把这个 Brightspace 账号绑定到这个注册账号
  route('POST', '/api/me/verify', ({ req, body }) => {
    const { user } = authenticate(req);
    const bs = { firstName: str(body.firstName, 60), lastName: str(body.lastName, 60) };
    const bsId = str(body.identifier, 40);
    const uniqueName = str(body.uniqueName, 60);
    if (!bs.firstName && !bs.lastName) throw new HttpError(400, '没读到 Brightspace 上的姓名');
    const prev = user.verify || {};
    const now = new Date().toISOString();
    const bsName = displayName(bs.firstName, bs.lastName);
    let status;
    let reason = '';
    const other = bsId && D().users.find((u) => u.id !== user.id && u.verify?.bsId === bsId && verified(u));
    if (other) {
      status = 'taken';
      reason = '这个 Brightspace 账号已经绑定了另一个课程助手账号';
    } else if (prev.bsId && bsId && prev.bsId !== bsId) {
      status = 'mismatch';
      reason = '现在登录的 Brightspace 账号和之前绑定的不是同一个人';
    } else if (prev.manual || namesMatch(user, bs)) {
      status = 'ok';
    } else {
      status = 'mismatch';
      reason = `注册的姓名（${user.name}）和 Brightspace 上的姓名（${bsName}）不一致`;
    }
    const changed = prev.status !== status;
    user.verify = { status, reason, bsName, bsId: status === 'ok' ? bsId || prev.bsId || '' : prev.bsId || '', uniqueName, checkedAt: now, manual: !!prev.manual };
    if (changed) db.audit(`verify-${status}`, user.email, status === 'ok' ? bsName : reason);
    db.save();
    return { user: publicUser(user) };
  });

  const testLimit = rateLimiter({ windowMs: 60 * 60 * 1000, max: 3 });
  route('POST', '/api/me/test-email', async ({ req }) => {
    const { user } = authenticate(req);
    if (!verified(user)) throw new HttpError(403, '先完成 Brightspace 姓名校验', 'NOT_VERIFIED');
    if (!smtpConfigured(mailCfg())) throw new HttpError(503, '管理员还没设置发信邮箱，暂时发不了邮件', 'MAIL_OFF');
    if (!testLimit(`test:${user.id}`)) throw new HttpError(429, '一小时最多发 3 封测试邮件');
    const en = user.lang === 'en';
    const safe = user.name.replace(/[<>&]/g, '');
    await deliver(user.email, en ? {
      subject: 'Course Helper: test email',
      text: `Hi ${user.name},\n\nIf you got this, deadline reminders can reach this inbox. Course Helper emails you 24 hours and 3 hours before anything you haven't submitted.\n\n— Course Helper`,
      html: `<div style="font-family:sans-serif;font-size:15px;line-height:1.6"><p>Hi ${safe},</p><p>If you got this, deadline reminders can reach this inbox. Course Helper emails you 24 hours and 3 hours before anything you haven't submitted.</p><p style="color:#6b7280">— Course Helper</p></div>`
    } : {
      subject: '课程助手：测试邮件',
      text: `${user.name}，你好：\n\n收到这封邮件说明截止提醒能正常发到这个邮箱。截止前 24 小时和 3 小时，课程助手会把还没交的作业 / 测验发到这里。\n\n—— 课程助手`,
      html: `<div style="font-family:sans-serif;font-size:15px;line-height:1.6"><p>${safe}，你好：</p><p>收到这封邮件说明截止提醒能正常发到这个邮箱。截止前 24 小时和 3 小时，课程助手会把还没交的作业 / 测验发到这里。</p><p style="color:#6b7280">—— 课程助手</p></div>`
    }, { kind: 'test', userId: user.id });
    return { ok: true };
  });

  route('POST', '/api/me/password', ({ req, body }) => {
    const { user, session } = authenticate(req);
    if (!verifyPassword(String(body.oldPassword || ''), user.passwordHash)) throw new HttpError(400, '原密码不对');
    const pp = passwordProblem(body.newPassword);
    if (pp) throw new HttpError(400, pp);
    user.passwordHash = hashPassword(body.newPassword);
    user.mustChangePassword = false;
    D().sessions = D().sessions.filter((s) => s.userId !== user.id || s === session); // 其他设备都退出
    db.save();
    return { ok: true };
  });

  function requireVerified(user) {
    if (!verified(user)) {
      const v = user.verify || {};
      throw new HttpError(403, v.status === 'mismatch' || v.status === 'taken' ? v.reason : '请先在电脑上的课程助手插件里登录 Brightspace，完成姓名校验', 'NOT_VERIFIED');
    }
  }

  route('GET', '/api/state', ({ req }) => {
    const { user } = authenticate(req);
    requireVerified(user);
    const s = db.readState(user.id);
    return {
      overrides: s.overrides || {}, overridesAt: s.overridesAt || 0,
      settings: s.settings || {}, settingsAt: s.settingsAt || 0,
      snapshot: s.snapshot || null, snapshotAt: s.snapshotAt || 0,
      feed: user.calFeed ? { on: true, ...(s.feed || {}) } : null
    };
  });

  route('PUT', '/api/state', async ({ req, body }) => {
    const { user } = authenticate(req);
    requireVerified(user);
    // 快照里的 Brightspace 账号必须是绑定的那个
    const snapId = str(body.snapshot?.user?.id, 40);
    if (snapId && user.verify?.bsId && snapId !== user.verify.bsId) throw new HttpError(403, '现在登录的 Brightspace 账号和绑定的不是同一个人', 'NOT_VERIFIED');
    if (D().settings.flags.sync === false) throw new HttpError(403, '管理员暂时关闭了云同步', 'SYNC_OFF');
    const s = db.readState(user.id);
    let changed = false;
    let newSnap = false;
    let snapNotes = [];
    // 插件每次连上来都报告一下自己的同步状态（"好久没同步"提醒靠它判断原因）
    user.pingAt = new Date().toISOString();
    if (body.health && typeof body.health === 'object') {
      user.health = { state: str(body.health.state, 12), code: str(body.health.code, 24), at: user.pingAt, lastAttempt: str(body.health.lastAttempt, 30), version: str(body.health.version, 16) };
    }
    if (body.overrides && typeof body.overrides === 'object' && num(body.overridesAt, 1e14) >= (s.overridesAt || 0)) {
      const clean = {};
      for (const [k, v] of Object.entries(body.overrides).slice(0, 5000)) if (typeof v === 'boolean') clean[str(k, 120)] = v;
      s.overrides = clean;
      s.overridesAt = num(body.overridesAt, 1e14);
      changed = true;
    }
    if (body.settings && typeof body.settings === 'object' && num(body.settingsAt, 1e14) >= (s.settingsAt || 0)) {
      s.settings = body.settings;
      s.settingsAt = num(body.settingsAt, 1e14);
      changed = true;
    }
    if (body.snapshot && typeof body.snapshot === 'object' && num(body.snapshotAt, 1e14) >= (s.snapshotAt || 0)) {
      if (user.pushSubs?.length) { try { snapNotes = diffSnapshots(s.snapshot, body.snapshot, { lang: user.lang, hidden: s.settings?.hiddenCourseIds || [], fmtDue: fmtDueFor(user) }); } catch (e) { console.error('比较快照出错', e); } }
      s.snapshot = body.snapshot;
      s.snapshotAt = num(body.snapshotAt, 1e14);
      user.lastSyncAt = new Date().toISOString();
      user.dataAt = new Date(s.snapshotAt).toISOString();
      const act = ((D().activity ||= {})[today()] ||= { syncs: 0, users: [] });
      act.syncs += 1;
      if (!act.users.includes(user.id)) act.users.push(user.id);
      for (const k of Object.keys(D().activity)) if (Date.now() - Date.parse(k) > 60 * DAY) delete D().activity[k];
      user.stats = {
        courses: Array.isArray(body.snapshot.courses) ? body.snapshot.courses.length : 0,
        items: Array.isArray(body.snapshot.items) ? body.snapshot.items.length : 0,
        files: Object.values(body.snapshot.materials || {}).reduce((n, m) => n + (m.files || 0), 0)
      };
      db.save();
      changed = true;
      newSnap = true;
    }
    if (changed) db.writeState(user.id, s);
    else db.save();
    if (snapNotes.length) notify(user, snapNotes).catch((e) => console.error('手机通知出错', e));
    // 插件传了新的一份：把日历订阅里的再并一次（两分钟内刚拉过就不重复拉）
    if (newSnap && user.calFeed && Date.now() - (Date.parse(s.feed?.at) || 0) > 2 * 60 * 1000) refreshFeed(user).catch((e) => console.error('日历订阅出错', e));
    return { ok: true, overridesAt: s.overridesAt || 0, settingsAt: s.settingsAt || 0, snapshotAt: s.snapshotAt || 0 };
  }, { limit: 8 * 1024 * 1024 });

  // ---------------- 管理后台 ----------------
  route('GET', '/api/admin/overview', ({ req }) => {
    authenticate(req, { admin: true });
    const users = D().users;
    const now = Date.now();
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const key = today(new Date(now - i * DAY));
      const a = D().activity?.[key];
      days.push({ date: key, users: a ? a.users.length : 0, syncs: a ? a.syncs : 0 });
    }
    const t = days[days.length - 1];
    return {
      version: SERVER_VERSION,
      users: users.length,
      admins: users.filter((u) => u.role === 'admin').length,
      disabled: users.filter((u) => u.disabled).length,
      active7d: users.filter((u) => u.lastSeenAt && now - Date.parse(u.lastSeenAt) < 7 * DAY).length,
      synced24h: users.filter((u) => u.lastSyncAt && now - Date.parse(u.lastSyncAt) < DAY).length,
      newUsers7d: users.filter((u) => now - Date.parse(u.createdAt) < 7 * DAY).length,
      today: t,
      days,
      settings: publicSettingsAdmin(),
      invitesActive: D().invites.filter((i) => i.usesLeft > 0).length,
      verified: users.filter(verified).length,
      unverified: users.filter((u) => !verified(u)).length,
      mail: { configured: smtpConfigured(mailCfg()), today: D().mailStats?.[today()] || { sent: 0, failed: 0 }, lastError: (D().mailLog || []).find((m) => !m.ok)?.error || '' },
      feedbackOpen: (D().feedback || []).filter((f) => f.status === 'open').length,
      remindersOn: users.filter((u) => verified(u) && (u.reminders?.h24 !== false || u.reminders?.h3 !== false)).length,
      // 数据超过 48 小时没更新的人（只算 30 天内同步过的）
      stale: users.filter((u) => verified(u) && !u.disabled && u.dataAt && now - Date.parse(u.dataAt) > 2 * DAY && now - Date.parse(u.dataAt) < 30 * DAY).length,
      staleMailed7d: (D().mailLog || []).filter((m) => m.kind === 'stale' && m.ok && now - Date.parse(m.at) < 7 * DAY).length,
      sessions: D().sessions.length,
      serverTime: new Date().toISOString()
    };
  });

  route('GET', '/api/admin/users', ({ req }) => {
    authenticate(req, { admin: true });
    return {
      users: D().users.map((u) => ({
        ...publicUser(u),
        disabled: !!u.disabled,
        lastSeenAt: u.lastSeenAt,
        lastSyncAt: u.lastSyncAt,
        dataAt: u.dataAt || null,
        pingAt: u.pingAt || null,
        health: u.health || null,
        staleNotice: u.staleNotice || null,
        stats: u.stats || { courses: 0, items: 0, files: 0 },
        invitedWith: u.invitedWith,
        reminderCount: u.reminderCount || 0,
        lastReminderAt: u.lastReminderAt || null,
        sessions: D().sessions.filter((s) => s.userId === u.id).length,
        storageBytes: db.stateSize(u.id)
      }))
    };
  });

  function targetUser(id, me) {
    const u = D().users.find((x) => x.id === id);
    if (!u) throw new HttpError(404, '用户不存在');
    return u;
  }

  route('PATCH', '/api/admin/users/:id', ({ req, body, params }) => {
    const { user: me } = authenticate(req, { admin: true });
    const u = targetUser(params.id, me);
    if (u.id === me.id && (body.disabled === true || body.role === 'user')) throw new HttpError(400, '不能停用或降级你自己');
    if (body.disabled != null) {
      u.disabled = !!body.disabled;
      if (u.disabled) D().sessions = D().sessions.filter((s) => s.userId !== u.id);
      db.audit(u.disabled ? 'disable' : 'enable', me.email, u.email);
    }
    if (body.role === 'admin' || body.role === 'user') {
      if (u.role !== body.role) db.audit('role', me.email, `${u.email} → ${body.role}`);
      u.role = body.role;
    }
    if (body.firstName != null || body.lastName != null) {
      u.firstName = str(body.firstName ?? u.firstName, 40) || u.firstName;
      u.lastName = str(body.lastName ?? u.lastName, 40) || u.lastName;
      u.name = displayName(u.firstName, u.lastName);
      db.audit('rename', me.email, `${u.email} → ${u.name}`);
    }
    if (body.verify === 'approve') {
      // 姓名拼法和 Brightspace 不一样但确认是本人：手动通过，下次插件校验时绑定 Brightspace 账号
      u.verify = { ...(u.verify || {}), status: 'ok', manual: true, reason: '', checkedAt: new Date().toISOString() };
      db.audit('verify-approve', me.email, u.email);
    }
    if (body.verify === 'reset') {
      u.verify = { status: 'pending' };
      db.audit('verify-reset', me.email, u.email);
    }
    db.save();
    return { ok: true };
  });

  route('POST', '/api/admin/users/:id/reset-password', ({ req, params }) => {
    const { user: me } = authenticate(req, { admin: true });
    const u = targetUser(params.id, me);
    const pw = tempPassword();
    u.passwordHash = hashPassword(pw);
    u.mustChangePassword = true;
    D().sessions = D().sessions.filter((s) => s.userId !== u.id);
    db.audit('reset-password', me.email, u.email);
    return { password: pw };
  });

  route('POST', '/api/admin/users/:id/logout', ({ req, params }) => {
    const { user: me } = authenticate(req, { admin: true });
    const u = targetUser(params.id, me);
    D().sessions = D().sessions.filter((s) => s.userId !== u.id || (u.id === me.id && s.tokenHash === tokenHash((req.headers.authorization || '').slice(7))));
    db.audit('logout-all', me.email, u.email);
    return { ok: true };
  });

  route('DELETE', '/api/admin/users/:id', ({ req, params }) => {
    const { user: me } = authenticate(req, { admin: true });
    const u = targetUser(params.id, me);
    if (u.id === me.id) throw new HttpError(400, '不能删除你自己');
    D().users = D().users.filter((x) => x.id !== u.id);
    D().sessions = D().sessions.filter((s) => s.userId !== u.id);
    db.deleteState(u.id);
    db.audit('delete-user', me.email, u.email);
    return { ok: true };
  });

  route('GET', '/api/admin/invites', ({ req }) => {
    authenticate(req, { admin: true });
    return { invites: D().invites };
  });

  route('POST', '/api/admin/invites', ({ req, body }) => {
    const { user: me } = authenticate(req, { admin: true });
    let code;
    do { code = newInviteCode(); } while (D().invites.some((i) => i.code === code));
    const inv = { code, uses: num(body.uses, 200) || 1, usesLeft: num(body.uses, 200) || 1, note: str(body.note, 60), createdAt: new Date().toISOString(), createdBy: me.email, usedBy: [] };
    D().invites.unshift(inv);
    db.audit('invite', me.email, `${code} × ${inv.uses}`);
    return { invite: inv };
  });

  route('DELETE', '/api/admin/invites/:code', ({ req, params }) => {
    const { user: me } = authenticate(req, { admin: true });
    D().invites = D().invites.filter((i) => i.code !== params.code);
    db.audit('delete-invite', me.email, params.code);
    return { ok: true };
  });

  route('PUT', '/api/admin/settings', ({ req, body }) => {
    const { user: me } = authenticate(req, { admin: true });
    const s = D().settings;
    const before = JSON.stringify(s);
    if (['open', 'invite', 'closed'].includes(body.registration)) s.registration = body.registration;
    if (body.flags && typeof body.flags === 'object') {
      if (typeof body.flags.sync === 'boolean') s.flags.sync = body.flags.sync;
    }
    if (body.announcement != null) s.announcement = str(body.announcement, 300);
    if (body.siteUrl != null) s.siteUrl = str(body.siteUrl, 200).replace(/\/+$/, '');
    if (body.mail && typeof body.mail === 'object') {
      const m = { ...(s.mail || {}) };
      for (const k of ['host', 'user', 'from', 'fromName']) if (body.mail[k] != null) m[k] = str(body.mail[k], 120);
      if (body.mail.port != null) m.port = num(body.mail.port, 65535) || 465;
      if (['ssl', 'starttls'].includes(body.mail.secure)) m.secure = body.mail.secure;
      if (body.mail.pass) m.pass = String(body.mail.pass).replace(/\s+/g, '').slice(0, 200); // Gmail 应用专用密码带空格，去掉
      if (body.mail.clear === true) delete m.pass;
      s.mail = m;
    }
    if (JSON.stringify(s) !== before) db.audit('settings', me.email, JSON.stringify({ registration: s.registration, flags: s.flags, mail: s.mail?.host ? `${s.mail.user}@${s.mail.host}` : '' }));
    db.save();
    return { settings: publicSettingsAdmin() };
  });

  route('POST', '/api/admin/test-email', async ({ req, body }) => {
    const { user: me } = authenticate(req, { admin: true });
    const to = str(body.to, 120) || me.email;
    if (!validEmail(to)) throw new HttpError(400, '收件邮箱格式不对');
    try {
      await deliver(to, { subject: '课程助手：发信测试', text: '这是一封测试邮件，收到说明发信邮箱设置正确。\n\n—— 课程助手管理后台' }, { kind: 'admin-test' });
    } catch (e) {
      throw new HttpError(502, e.message, 'MAIL_FAILED');
    }
    return { ok: true, to };
  });

  route('GET', '/api/admin/mail-log', ({ req }) => {
    authenticate(req, { admin: true });
    return { log: (D().mailLog || []).slice(0, 50) };
  });

  route('POST', '/api/admin/run-reminders', async ({ req }) => {
    authenticate(req, { admin: true });
    return await runReminders();
  });

  // ---------------- 反馈 / 报告问题 ----------------
  // 列表存在 db.json（不含诊断信息）；诊断信息比较大，单独存在 data/feedback/<id>.json
  const FB_DIR = path.join(dataDir, 'feedback');
  fs.mkdirSync(FB_DIR, { recursive: true });
  const fbFile = (id) => path.join(FB_DIR, `${String(id).replace(/[^\w-]/g, '')}.json`);
  const fbLimit = rateLimiter({ windowMs: 60 * 60 * 1000, max: 10 });
  const FB_KINDS = ['bug', 'idea', 'other'];
  const publicFb = (f) => ({ id: f.id, at: f.at, kind: f.kind, message: f.message, status: f.status, reply: f.reply || '', repliedAt: f.repliedAt || null, version: f.version });

  route('POST', '/api/feedback', async ({ req, body }) => {
    const a = authenticate(req, { required: false });
    if (!fbLimit(`fb:${a?.user.id || clientIp(req)}`)) throw new HttpError(429, '一小时最多提交 10 条反馈，稍后再试');
    const message = str(body.message, 2000);
    if (message.length < 2) throw new HttpError(400, '写一句话说说遇到了什么问题');
    const id = newId('fb');
    const u = a?.user;
    const f = {
      id, at: new Date().toISOString(), kind: FB_KINDS.includes(body.kind) ? body.kind : 'bug', message,
      userId: u?.id || null, name: u?.name || '', email: u?.email || str(body.contact, 120),
      version: str(body.version, 20), lang: body.lang === 'en' ? 'en' : 'zh', page: str(body.page, 40),
      ua: str(req.headers['user-agent'], 200), status: 'open', hasDiag: false
    };
    if (body.diagnostics && typeof body.diagnostics === 'object') {
      try { fs.writeFileSync(fbFile(id), JSON.stringify(body.diagnostics)); f.hasDiag = true; } catch { /* 存不下就算了 */ }
    }
    (D().feedback ||= []).unshift(f);
    if (D().feedback.length > 500) for (const old of D().feedback.splice(500)) { try { fs.unlinkSync(fbFile(old.id)); } catch { /* ignore */ } }
    db.audit('feedback', u?.email || f.email || '匿名', message.slice(0, 60));
    db.save();
    return { ok: true, id };
  }, { limit: 512 * 1024 });

  route('GET', '/api/me/feedback', ({ req }) => {
    const { user } = authenticate(req);
    return { feedback: (D().feedback || []).filter((f) => f.userId === user.id).slice(0, 30).map(publicFb) };
  });

  route('GET', '/api/admin/feedback', ({ req }) => {
    authenticate(req, { admin: true });
    const list = D().feedback || [];
    return { feedback: list.slice(0, 200), open: list.filter((f) => f.status === 'open').length };
  });

  route('GET', '/api/admin/feedback/:id', ({ req, params }) => {
    authenticate(req, { admin: true });
    const f = (D().feedback || []).find((x) => x.id === params.id);
    if (!f) throw new HttpError(404, '反馈不存在');
    let diagnostics = null;
    try { diagnostics = JSON.parse(fs.readFileSync(fbFile(f.id), 'utf8')); } catch { /* 没有 */ }
    return { feedback: f, diagnostics };
  });

  route('PATCH', '/api/admin/feedback/:id', ({ req, params, body }) => {
    const { user: me } = authenticate(req, { admin: true });
    const f = (D().feedback || []).find((x) => x.id === params.id);
    if (!f) throw new HttpError(404, '反馈不存在');
    if (body.status === 'open' || body.status === 'done') f.status = body.status;
    if (body.reply != null) { f.reply = str(body.reply, 1000); f.repliedAt = new Date().toISOString(); f.repliedBy = me.email; }
    db.save();
    return { feedback: f };
  });

  route('DELETE', '/api/admin/feedback/:id', ({ req, params }) => {
    authenticate(req, { admin: true });
    D().feedback = (D().feedback || []).filter((x) => x.id !== params.id);
    try { fs.unlinkSync(fbFile(params.id)); } catch { /* ignore */ }
    db.save();
    return { ok: true };
  });

  route('GET', '/api/admin/audit', ({ req }) => {
    authenticate(req, { admin: true });
    return { audit: D().audit.slice(0, 100) };
  });

  // ---------------- 静态文件 ----------------
  function serveStatic(req, res, pathname) {
    let rel;
    let roots;
    if (pathname.startsWith('/lib/') || pathname === '/shared.css') {
      rel = pathname === '/shared.css' ? 'shared.css' : pathname.slice(1);
      roots = SHARED_LIB;
    } else {
      if (pathname === '/' || pathname === '') { res.writeHead(302, { location: '/m/' }); res.end(); return true; }
      if (pathname === '/admin' || pathname === '/m' || pathname === '/install') { res.writeHead(302, { location: `${pathname}/` }); res.end(); return true; }
      rel = pathname === '/favicon.ico' ? 'favicon.svg' : pathname.endsWith('/') ? `${pathname.slice(1)}index.html` : pathname.slice(1);
      roots = [PUBLIC];
    }
    for (const root of roots) {
      const file = path.resolve(root, rel);
      if (!file.startsWith(path.resolve(root) + path.sep)) continue;
      let stat;
      try { stat = fs.statSync(file); } catch { continue; }
      if (!stat.isFile()) continue;
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': ['.html', '.js', '.css', '.webmanifest'].includes(ext) ? 'no-cache' : 'public, max-age=86400', // 页面和脚本每次都检查更新，避免新页面配旧脚本
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        ...(ext === '.html' ? { 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'" } : {})
      });
      fs.createReadStream(file).pipe(res);
      return true;
    }
    return false;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const pathname = decodeURIComponent(url.pathname);
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    try {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = pathname.match(r.re);
        if (!m) continue;
        const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
        const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req, r.limit) : {};
        const out = await r.handler({ req, res, body, params, url });
        send(res, 200, out);
        return;
      }
      if (pathname.startsWith('/api/')) throw new HttpError(404, '接口不存在');
      if ((req.method === 'GET' || req.method === 'HEAD') && serveStatic(req, res, pathname)) return;
      send(res, 404, 'Not found');
    } catch (e) {
      if (e instanceof HttpError) {
        send(res, e.status, { error: e.message, code: e.code });
      } else {
        console.error(e);
        send(res, 500, { error: '服务器出错了' });
      }
    }
  });

  // 定期清理过期会话
  const cleaner = setInterval(() => {
    const before = D().sessions.length;
    D().sessions = D().sessions.filter((s) => Date.now() - Date.parse(s.lastUsedAt) < SESSION_IDLE_DAYS * DAY);
    if (D().sessions.length !== before) db.save();
  }, 6 * 3600 * 1000);
  cleaner.unref();
  const ticker = reminderEveryMs > 0 ? setInterval(() => { runReminders().catch((e) => console.error('提醒邮件出错', e)); }, reminderEveryMs) : null;
  ticker?.unref();
  const feeder = feedEveryMs > 0 ? setInterval(() => { runFeeds().catch((e) => console.error('日历订阅出错', e)); }, feedEveryMs) : null;
  feeder?.unref();
  server.on('close', () => { clearInterval(cleaner); clearInterval(ticker); clearInterval(feeder); db.flush(); });

  return { server, db, runReminders, runFeeds };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3100);
  const { server, db } = createServer();
  server.listen(port, () => console.log(`课程助手后端 v${SERVER_VERSION} 已启动：http://0.0.0.0:${port}`));
  const stop = () => { db.flush(); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
