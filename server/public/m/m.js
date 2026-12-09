import { TYPE_LABEL, courseColorMap, isDone, formatDue, formatRelative, formatAgo, groupItems, groupOf, stats } from '/lib/format.js';
import { isDoneStatus } from '/lib/merge.js';
import { buildPlan } from '/lib/plan.js';
import { setLang, getLang, guessLang, translatePage } from '/lib/i18n.js';
import { letterFor, letterPoints } from '/lib/gpa.js';

// 语言：账号里存的 > 这台设备上次选的 > 浏览器语言
// 网址里的 ?lang= 优先：iPad / iPhone 添加到主屏幕后 localStorage 有时存不住，
// 以前"按账号语言刷新一次"会因此无限刷新，看起来就是一打开就闪退
const urlLang = new URLSearchParams(location.search).get('lang');
let savedLang = /^(zh|en)$/.test(urlLang || '') ? urlLang : null;
try { savedLang ||= localStorage.getItem('ch_lang'); } catch { /* ignore */ }
setLang(savedLang || guessLang());
translatePage(document.body);
async function switchLang(l) {
  try { localStorage.setItem('ch_lang', l); } catch { /* ignore */ }
  if (token) { try { await fetch('/api/me', { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ lang: l }) }); } catch { /* ignore */ } }
  reloadWithLang(l);
}
function reloadWithLang(l) {
  const u = new URL(location.href);
  u.searchParams.set('lang', l);
  location.replace(u.href);
}
for (const b of document.querySelectorAll('[data-lang]')) {
  b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
  b.addEventListener('click', () => switchLang(b.dataset.lang));
}

const $ = (id) => document.getElementById(id);
const KEY = 'ch_token';
let token = null;
try { token = localStorage.getItem(KEY); } catch { /* ignore */ }
let state = null;
let course = 'all';

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// 往一个节点里放内容：自动跳过 null / false（直接用 replaceChildren 会把 null 显示成 "null" 四个字）
function put(el, ...kids) {
  el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, 3000);
}

async function api(method, path, body) {
  const res = await fetch(path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/api/auth/')) { logout(data.error); throw new Error(data.error || '请重新登录'); }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function logout(msg = '') {
  token = null;
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  $('app').hidden = true;
  $('auth').hidden = false;
  $('authError').textContent = msg;
}

let mode = 'login';
let info = null;
function setMode(m) {
  mode = m;
  const reg = m === 'register';
  $('modeLogin').setAttribute('aria-selected', String(!reg));
  $('modeReg').setAttribute('aria-selected', String(reg));
  for (const el of document.querySelectorAll('.reg-only')) el.hidden = !reg;
  $('inviteField').hidden = !(reg && info?.registration === 'invite');
  $('authTitle').textContent = reg ? '创建账号' : '欢迎回来';
  $('pwLabel').textContent = reg ? '密码（至少 8 位）' : '密码';
  document.querySelector('#loginForm input[name=password]').autocomplete = reg ? 'new-password' : 'current-password';
  $('authBtn').textContent = reg ? '注册' : '登录';
  $('switchText').textContent = reg ? '已经有账号了？' : '还没有账号？';
  $('switchBtn').textContent = reg ? '去登录' : '立即注册';
  $('authError').textContent = '';
  if (reg && !info) api('GET', '/api/info').then((x) => { info = x; if (mode === 'register') $('inviteField').hidden = x.registration !== 'invite'; }).catch(() => {});
  (reg ? document.querySelector('input[name=firstName]') : document.querySelector('input[name=email]')).focus({ preventScroll: true });
}
$('modeLogin').addEventListener('click', () => setMode('login'));
$('modeReg').addEventListener('click', () => setMode('register'));
$('switchBtn').addEventListener('click', () => setMode(mode === 'login' ? 'register' : 'login'));
$('pwEye').addEventListener('click', () => {
  const i = document.querySelector('#loginForm input[name=password]');
  const show = i.type === 'password';
  i.type = show ? 'text' : 'password';
  $('pwEye').textContent = show ? '隐藏' : '显示';
});
if (location.hash === '#register') setTimeout(() => setMode('register'));

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const btn = $('authBtn');
  btn.disabled = true;
  try {
    if (mode === 'register') {
      if (!String(f.get('firstName')).trim() || !String(f.get('lastName')).trim()) throw new Error('First name 和 Last name 都要填，并且和 Brightspace 上的一致');
      if (String(f.get('password')).length < 8) throw new Error('密码至少 8 位');
      const r = await api('POST', '/api/auth/register', { firstName: f.get('firstName'), lastName: f.get('lastName'), email: f.get('email'), password: f.get('password'), invite: f.get('invite'), lang: getLang() });
      token = r.token;
      try { localStorage.setItem(KEY, token); } catch { /* ignore */ }
      e.target.hidden = true;
      document.querySelector('.tabs2').hidden = true;
      $('regDone').hidden = false;
      put($('regDone'), 
        h('strong', {}, `注册成功，${r.user.firstName}！${r.user.role === 'admin' ? '你是第一个注册的，已经是管理员。' : ''}`),
        h('p', {}, '最后一步：在电脑的 Chrome 里打开课程助手插件，用这个邮箱和密码登录。插件会读取 Brightspace 上的姓名核对，通过后这里就能看到你的截止时间。'),
        r.user.role === 'admin' ? h('a', { class: 'btn', href: '/admin/' }, '打开管理后台') : null,
        h('button', { type: 'button', class: 'btn primary', onClick: () => start() }, '我已经在插件里登录了，刷新'));
      return;
    }
    const r = await api('POST', '/api/auth/login', { email: f.get('email'), password: f.get('password') });
    token = r.token;
    try { localStorage.setItem(KEY, token); } catch { /* ignore */ }
    start();
  } catch (err) {
    $('authError').textContent = err.message;
    if (/邀请码/.test(err.message)) $('inviteField').hidden = false;
  } finally {
    btn.disabled = false;
  }
});
$('logoutBtn').addEventListener('click', async () => { await api('POST', '/api/auth/logout').catch(() => {}); logout(); });

const CHECK_SVG = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M20 6 9 17l-5-5');
  s.append(p);
  return s;
};

async function toggle(it) {
  const flip = (base) => {
    const ov = { ...(base || {}) };
    for (const id of it.ids || [it.id]) delete ov[id];
    if (done !== isDoneStatus(it.status)) ov[it.id] = done;
    return ov;
  };
  const done = !isDone(it, state.overrides || {});
  state.overrides = flip(state.overrides);
  state.overridesAt = Date.now();
  render();
  try {
    // 先拿服务器上最新的再改：电脑上刚打的勾不会被手机这边的旧数据盖掉
    const fresh = await api('GET', '/api/state');
    const ov = flip(fresh.overrides);
    const at = Math.max(Date.now(), (fresh.overridesAt || 0) + 1);
    await api('PUT', '/api/state', { overrides: ov, overridesAt: at });
    state = { ...state, ...fresh, overrides: ov, overridesAt: at, me: state.me };
    render();
  } catch (e) { toast(`没保存上：${e.message}`); }
}

// ---------------- 页面：待办 / 成绩 / 我的 ----------------
const L = (zh, en) => (getLang() === 'en' ? en : zh);
const PAGES = ['todo', 'news', 'grades', 'me'];
let page = 'todo';
try { const p = new URLSearchParams(location.search).get('page') || localStorage.getItem('ch_page'); if (PAGES.includes(p)) page = p; } catch { /* ignore */ }
// 点通知进来：service worker 告诉已经开着的页面该切到哪一页
try { navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'page' && PAGES.includes(e.data.page)) { setPage(e.data.page); if (token) refresh(); } }); } catch { /* ignore */ }
let doneOpen = false;      // "已完成"默认收起
const gradeOpen = new Set(); // 成绩页里展开了哪几门课
function setPage(p) {
  page = p;
  try { localStorage.setItem('ch_page', p); } catch { /* ignore */ }
  window.scrollTo(0, 0);
  render();
}
{
  const label = { todo: L('待办', 'To do'), news: L('通知', 'News'), grades: L('成绩', 'Grades'), me: L('我的', 'Me') };
  for (const b of document.querySelectorAll('#mtabs button')) {
    b.querySelector('span:not(.badge)').textContent = label[b.dataset.page];
    b.addEventListener('click', () => setPage(b.dataset.page));
  }
}

// 主题只管这台手机（不跟电脑同步）：存在这台设备上，没选过就按系统深浅
const THEMES = ['light', 'dark', 'sakura', 'ocean', 'midnight'];
const THEME_NAME = { light: '浅色', dark: '深色', sakura: '樱花', ocean: '海盐', midnight: '极夜' };
const THEME_SWATCH = { light: ['#F5F4F1', '#57068C'], dark: ['#1A191D', '#B98CEB'], sakura: ['#FBF2F5', '#BE185D'], ocean: ['#EEF4F8', '#0B62B8'], midnight: ['#0A1120', '#6CB6FF'] };
function applyTheme(t) {
  if (!THEMES.includes(t)) return;
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('ch_theme', t); } catch { /* ignore */ }
}

// 和电脑上一样的缩写规则（Introduction to Web Design → WD）
function initials(name) {
  const s = String(name || '').trim();
  if (/^[一-鿿]/.test(s)) return s.slice(0, 2);
  const stop = new Set(['to', 'and', 'of', 'the', 'in', 'for', 'a', 'an', 'introduction', 'intro', '&', '-', '–']);
  const words = s.split(/[\s:·,()/-]+/).filter((w) => w && !stop.has(w.toLowerCase()) && /[a-z]/i.test(w));
  return (words.slice(0, 2).map((w) => w[0]).join('') || s.slice(0, 2)).toUpperCase();
}
const fmtNum = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

function bigSpan(ms) {
  const a = Math.abs(ms);
  if (a < 3600e3) return [String(Math.max(1, Math.round(a / 60000))), L('分钟', 'min')];
  if (a < 48 * 3600e3) return [String(Math.floor(a / 3600e3)), L('小时', 'h')];
  return [String(Math.floor(a / 86400e3)), L('天', 'd')];
}

function render() {
  const now = new Date();
  const snap = state?.snapshot;
  const ov = state?.overrides || {};
  for (const b of document.querySelectorAll('#mtabs button')) b.setAttribute('aria-current', String(b.dataset.page === page));
  $('pageTodo').hidden = page !== 'todo';
  $('pageNews').hidden = page !== 'news';
  $('pageGrades').hidden = page !== 'grades';
  $('pageMe').hidden = page !== 'me';
  $('hello').textContent = `${snap?.user?.name?.split(' ')[0] || state.me.name}，${now.getHours() < 12 ? '早上好' : now.getHours() < 18 ? '下午好' : '晚上好'}`;
  // 电脑关着的时候，日历订阅还在更新：顶上把两个时间都写出来，知道哪部分是新的
  const feedAt = state.feed?.on && state.feed.okAt && (!snap?.lastSync || Date.parse(state.feed.okAt) > Date.parse(snap.lastSync) + 60000) ? state.feed.okAt : null;
  $('synced').textContent = snap?.lastSync ? (feedAt ? `插件 ${formatAgo(snap.lastSync, now)}同步 · 日历 ${formatAgo(feedAt, now)}更新` : `插件 ${formatAgo(snap.lastSync, now)}同步`) : '电脑上的插件还没同步过';
  renderMe();
  renderRemind();
  renderFeed();
  renderPush();
  if (!snap) {
    put($('stats'), );
    put($('courses'), );
    $('plan').hidden = true;
    const empty = () => h('div', { class: 'empty' }, '还没有数据。在电脑的 Chrome 插件里登录同一个账号并同步一次，这里就能看到了。');
    put($('list'), empty());
    put($('pageGrades'), empty());
    put($('pageNews'), empty());
    return;
  }
  const hidden = new Set(state.settings?.hiddenCourseIds || []);
  const courses = (snap.courses || []).filter((c) => !hidden.has(c.id));
  const colors = courseColorMap(snap.courses || [], state.settings?.courseColors);
  const names = Object.fromEntries(courses.map((c) => [c.id, c.name]));
  if (course !== 'all' && !names[course]) course = 'all';
  renderNews(snap, names, colors, now);
  if (page === 'grades') { renderGrades(snap, courses, colors); return; }
  if (page !== 'todo') return;

  const items = (snap.items || []).filter((it) => names[it.courseId] && (course === 'all' || it.courseId === course));
  const s = stats(items, now, ov);
  put($('stats'), 
    h('div', { class: 'mstat' }, h('b', {}, s.open), h('span', {}, '未完成')),
    h('div', { class: 'mstat warn' }, h('b', {}, s.soon), h('span', {}, '7 天内')),
    h('div', { class: `mstat${s.overdue ? ' danger' : ''}` }, h('b', {}, s.overdue), h('span', {}, '确认逾期')));
  // 课程筛选：一排缩写色块，全部一眼看得到、不用横着滑；点中的那门展开成全名
  put($('courses'), 
    h('button', { type: 'button', class: 'call', 'aria-pressed': String(course === 'all'), onClick: () => { course = 'all'; render(); } }, '全部'),
    ...courses.map((c) => h('button', { type: 'button', class: 'cc', 'aria-pressed': String(course === c.id), 'aria-label': c.name, title: c.name, style: `--cc:${colors[c.id]}`, 'data-no-tr': '', onClick: () => { course = course === c.id ? 'all' : c.id; render(); } },
      h('b', {}, initials(c.name)), course === c.id ? h('span', {}, c.name) : null)));
  renderPlan(items, now, ov, colors, names);

  const row = (it) => {
    const done = isDone(it, ov);
    const grp = groupOf(it, now, done);
    const tone = done ? '' : grp === 'overdue' ? 'danger' : grp === 'today' || grp === 'tomorrow' ? 'warn' : '';
    const cc = colors[it.courseId];
    return h('div', { class: `mrow${done ? ' done' : ''}` },
      h('button', { type: 'button', class: 'check', style: `--cc:${cc}`, 'aria-pressed': String(done), 'aria-label': `${done ? '标为未完成' : '标记完成'}：${it.title}`, onClick: () => toggle(it) }, CHECK_SVG()),
      h('div', { class: 'mbody' },
        it.url ? h('a', { class: 'mtitle', href: it.url, target: '_blank', rel: 'noopener', 'data-no-tr': '' }, it.title) : h('span', { class: 'mtitle', 'data-no-tr': '' }, it.title),
        h('div', { class: 'mmeta' },
          course === 'all' ? h('span', { class: 'mcourse', style: `--cc:${cc}`, 'data-no-tr': '' }, h('i', { class: 'dot' }), h('span', {}, names[it.courseId])) : null,
          h('span', { class: 'mtype' }, TYPE_LABEL[it.type] || ''))),
      h('div', { class: `mdue ${tone}` },
        h('b', {}, formatDue(it.due, now)),
        done || grp === 'unverified' ? null : h('span', {}, formatRelative(it.due, now))));
  };
  const open = items.filter((it) => !isDone(it, ov));
  const done = items.filter((it) => isDone(it, ov)).sort((a, b) => Date.parse(b.due) - Date.parse(a.due)).slice(0, 30);
  const groups = groupItems(open, now, ov);
  put($('list'), 
    ...(groups.length ? groups.map((g) => h('section', {},
      h('div', { class: 'ghead' }, h('h2', { class: g.id === 'overdue' ? 'danger' : '' }, g.label), h('span', {}, `${g.items.length} 项`)),
      h('div', { class: 'gcard' }, ...g.items.map(row)))) : [h('div', { class: 'empty' }, '没有待办')]),
    done.length ? h('section', {},
      h('button', { type: 'button', class: 'ghead gtoggle', 'aria-expanded': String(doneOpen), onClick: () => { doneOpen = !doneOpen; render(); } },
        h('h2', {}, '已完成'), h('span', {}, `${done.length} 项`), h('span', { class: 'chev', 'aria-hidden': 'true', 'data-no-tr': '' }, doneOpen ? '▾' : '▸')),
      doneOpen ? h('div', { class: 'gcard' }, ...done.map(row)) : null) : null);
}

// 最上面只放一件：现在最该做的；这几天没有要赶的就放下一件要交的
function renderPlan(items, now, ov, colors, names) {
  const plan = buildPlan(items, now, ov);
  // 放最近要交的那一件（和电脑上一样只按截止时间挑）
  const upcoming = items.filter((it) => !isDone(it, ov) && Date.parse(it.due) > now.getTime()).sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0];
  const next = [...plan, ...(upcoming ? [upcoming] : [])].sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0];
  const inPlan = !!next && plan.some((it) => it.id === next.id);
  const box = $('plan');
  box.hidden = !next;
  if (!next) return;
  const ms = Date.parse(next.due) - now.getTime();
  const [n, unit] = bigSpan(ms);
  const tone = ms < 0 ? 'danger' : ms < 24 * 3600e3 ? 'warn' : '';
  const cc = colors[next.courseId];
  put(box, h('div', { class: 'mhero', style: `--cc:${cc}` },
    h('div', { class: 'mbody' },
      h('span', { class: 'mkicker' }, inPlan ? (plan.length > 1 ? `现在最该做 · 今日计划共 ${plan.length} 件` : '现在最该做') : plan.length ? '最近要交的' : '不急 · 下一件要交的'),
      next.url ? h('a', { class: 'mhero-title', href: next.url, target: '_blank', rel: 'noopener', 'data-no-tr': '' }, next.title) : h('span', { class: 'mhero-title', 'data-no-tr': '' }, next.title),
      h('div', { class: 'mmeta' },
        h('span', { class: 'mcourse', style: `--cc:${cc}`, 'data-no-tr': '' }, h('i', { class: 'dot' }), h('span', {}, names[next.courseId])),
        h('span', {}, formatDue(next.due, now)))),
    h('div', { class: `mclock ${tone}`, 'data-no-tr': '' }, h('span', {}, ms < 0 ? L('已逾期', 'Overdue') : L('还剩', 'Left')), h('b', {}, n), h('span', {}, unit))));
}

// ---------------- 通知（老师发的公告） ----------------
const newsOpen = new Set();
let newsSeen = 0;
try { newsSeen = Number(localStorage.getItem('ch_news_seen')) || 0; } catch { /* ignore */ }
function renderNews(snap, names, colors, now) {
  const all = Array.isArray(snap.news) ? snap.news.filter((n) => names[n.courseId]).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)) : null;
  const unread = (all || []).filter((n) => Date.parse(n.date) > newsSeen).length;
  // 底部"通知"上的小红点：有没看过的公告
  const tab = document.querySelector('#mtabs button[data-page="news"] .badge');
  if (tab) { tab.hidden = !unread || page === 'news'; tab.textContent = unread > 9 ? '9+' : String(unread); }
  if (page !== 'news') return;
  const box = $('pageNews');
  if (!all) { put(box, h('div', { class: 'empty' }, h('b', {}, '公告还没传过来'), h('br'), '电脑上的插件更新到 1.14.0 以后同步一次，这里就能看到各门课的公告。')); return; }
  if (!all.length) { put(box, h('div', { class: 'empty' }, '最近 45 天各门课都没有公告。')); return; }
  const wasSeen = newsSeen;
  const card = (n) => {
    const open = newsOpen.has(n.id);
    const fresh = Date.parse(n.date) > wasSeen;
    return h('button', { type: 'button', class: `gcard mnews${open ? ' open' : ''}${fresh ? ' fresh' : ''}`, 'aria-expanded': String(open), onClick: () => { if (open) newsOpen.delete(n.id); else newsOpen.add(n.id); render(); } },
      h('span', { class: 'mmeta' }, h('span', { class: 'mcourse', style: `--cc:${colors[n.courseId]}`, 'data-no-tr': '' }, h('i', { class: 'dot' }), h('span', {}, names[n.courseId])), h('span', { class: 'mtype' }, formatAgo(n.date, now)), fresh ? h('span', { class: 'mtag ok' }, '新') : null),
      h('span', { class: 'mnews-title', 'data-no-tr': '' }, n.title),
      n.zh ? h('span', { class: 'mnews-zh', 'data-no-tr': '' }, h('b', {}, L('中文概括', 'In Chinese')), n.zh) : null,
      n.text ? h('span', { class: 'mnews-text', 'data-no-tr': '' }, n.text) : null);
  };
  put(box, h('div', { class: 'ghead' }, h('h2', {}, '课程公告'), h('span', {}, `${all.length} 条`)), ...all.slice(0, 60).map(card),
    h('p', { class: 'foot' }, '公告是电脑上的插件同步时读到的；点一条可以展开全文。'));
  // 看过了：下次打开就不再标"新"
  const latest = Math.max(...all.map((n) => Date.parse(n.date) || 0));
  if (latest > newsSeen) { newsSeen = latest; try { localStorage.setItem('ch_news_seen', String(latest)); } catch { /* ignore */ } }
}

// ---------------- 成绩 ----------------
function renderGrades(snap, courses, colors) {
  const box = $('pageGrades');
  const grades = snap.grades;
  const sum = snap.gradeSummary || {};
  if (!grades) {
    put(box, h('div', { class: 'empty' }, h('b', {}, '成绩还没传过来'), h('br'), '电脑上的插件更新到 1.12.2 以后同步一次，这里就能看到每门课的成绩。'));
    return;
  }
  const list = courses.filter((c) => !c.mine && c.id !== '__mine');
  const SRC = { final: '老师公布的总成绩', manual: '按你确认的权重', bs: '按成绩册的权重', syllabus: '按 syllabus 的权重', avg: '得分率（没算权重）' };
  const cards = list.map((c) => {
    const g = grades[c.id];
    const x = sum[c.id] || {};
    const pct = x.pct ?? g?.final?.pct ?? null;
    const letter = (letterPoints(g?.final?.displayed) || letterFor(pct))?.letter || null;
    const items = g?.items || [];
    const open = gradeOpen.has(c.id);
    const sub = !items.length && pct == null ? '还没有出分' : [SRC[x.src] || null, `${items.length} 项成绩`].filter(Boolean).join(' · ');
    return h('div', { class: `gcard mgrade${open ? ' open' : ''}` },
      h('button', { type: 'button', class: 'mgrade-head', 'aria-expanded': String(open), disabled: !items.length, onClick: () => { if (open) gradeOpen.delete(c.id); else gradeOpen.add(c.id); render(); } },
        h('span', { class: 'mavatar', style: `--cc:${colors[c.id]}`, 'data-no-tr': '' }, initials(c.name)),
        h('span', { class: 'mbody' }, h('span', { class: 'mtitle', 'data-no-tr': '' }, c.name), h('span', { class: 'mmeta' }, sub)),
        h('span', { class: 'mscore', 'data-no-tr': '' }, h('b', {}, pct == null ? '—' : `${Math.round(pct * 10) / 10}%`), letter ? h('span', {}, letter) : null),
        items.length ? h('span', { class: 'chev', 'aria-hidden': 'true', 'data-no-tr': '' }, open ? '▾' : '▸') : null),
      open ? h('div', { class: 'mgrade-items' }, ...items.map((it) => h('div', { class: 'mgi' },
        h('span', { class: 'mgi-name', 'data-no-tr': '' }, it.name),
        h('span', { class: 'mgi-score', 'data-no-tr': '' }, it.num != null && it.den ? `${fmtNum(it.num)} / ${fmtNum(it.den)}` : it.displayed || ''),
        h('b', { class: 'mgi-pct', 'data-no-tr': '' }, it.pct != null ? `${Math.round(it.pct)}%` : '')))) : null);
  });
  put(box, ...(cards.length ? cards : [h('div', { class: 'empty' }, '还没有课程')]));
}

// ---------------- 我的 ----------------
function renderMe() {
  put($('meBox'), 
    h('span', { class: 'mavatar big', 'data-no-tr': '' }, initials(state.me.name)),
    h('div', { class: 'mbody' }, h('span', { class: 'mtitle', 'data-no-tr': '' }, state.me.name), h('span', { class: 'mmeta', 'data-no-tr': '' }, state.me.email)));
  const cur = document.documentElement.dataset.theme;
  put($('themeBox'), 
    h('div', { class: 'mset-row' }, h('b', {}, '外观'), h('span', { class: 'mmeta' }, '只在这台手机上生效')),
    h('div', { class: 'mthemes' }, ...THEMES.map((t) => h('button', { type: 'button', 'aria-pressed': String(cur === t), onClick: () => { applyTheme(t); renderMe(); } },
      h('i', { style: `background:${THEME_SWATCH[t][0]}` }, h('em', { style: `background:${THEME_SWATCH[t][1]}` })), h('span', {}, THEME_NAME[t])))));
}

// 日历订阅：电脑关着也更新截止时间
function renderFeed() {
  const f = state.feed;
  const box = $('feedBox');
  const set = async (calFeed, btn) => {
    if (btn) btn.disabled = true;
    try {
      const out = await api('PATCH', '/api/me', { calFeed });
      state.feed = out.feed || null;
      toast(calFeed ? `已开启，读到 ${out.feed?.count ?? 0} 个要交的事项` : '已关闭');
      if (calFeed) await refresh(); else render();
    } catch (e) { toast(`没开成：${e.message}`); if (btn) btn.disabled = false; }
  };
  const head = h('div', { class: 'mset-row' }, h('b', {}, '电脑关着也更新'),
    h('span', { class: `mtag${f?.on ? (f.ok === false ? ' danger' : ' ok') : ''}` }, !f?.on ? '没开启' : f.ok === false ? '读取出错' : '已开启'));
  if (f?.on) {
    put(box, head,
      h('span', { class: 'mmeta wrap' }, f.ok === false ? (f.error || '读不了') : `服务器每 15 分钟看一次 Brightspace 的日历，有 ${f.count ?? 0} 个要交的事项。交没交、成绩还是要等电脑同步。`),
      h('button', { type: 'button', class: 'btn small', onClick: (e) => set('', e.currentTarget) }, '关闭'));
    return;
  }
  const input = h('input', { type: 'url', class: 'input', placeholder: 'https://brightspace.nyu.edu/…/feed.ics?token=…', 'aria-label': '日历订阅链接', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  put(box, head,
    h('span', { class: 'mmeta wrap' }, '把 Brightspace 的日历订阅链接贴进来：老师新加的作业、改了的截止时间，电脑关着也会更新。'),
    h('span', { class: 'mmeta wrap' }, 'Brightspace → Calendar → Settings 勾上 Enable Calendar Feeds → Subscribe → 复制链接。电脑上的插件也会试着自动帮你开。'),
    h('div', { class: 'mfeed-row' }, input, h('button', { type: 'button', class: 'btn small', onClick: (e) => { const v = input.value.trim(); if (v) set(v, e.currentTarget); else toast('先把链接贴进来'); } }, '开启')));
}

// ---------------- 消息提醒（手机通知） ----------------
let pushInfo = { devices: 0, prefs: { deadline: true, news: true, grade: true, item: true }, leads: [3, 24] };
const LEADS = [1, 3, 6, 12, 24, 48, 72];
const myTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
let pushHere = null; // 这台设备开没开：null = 还在查
let pushBusy = false;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const keyBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
async function checkPush() {
  if (!pushSupported()) { pushHere = false; return; }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/m/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    pushHere = !!sub && Notification.permission === 'granted';
    // 浏览器偶尔会换推送地址：每次打开都报一次，服务器那边保持最新
    if (pushHere && token) api('POST', '/api/push/subscribe', { endpoint: sub.endpoint, tz: myTz() }).then((r) => { pushInfo = { devices: r.devices, prefs: r.prefs, leads: r.leads || pushInfo.leads }; if (state?.me) renderPush(); }).catch(() => {});
  } catch { pushHere = false; }
  if (state?.me) renderPush();
}
async function turnPush(on) {
  pushBusy = true; renderPush();
  try {
    if (on) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') throw new Error(L('你没有允许通知。到系统设置里给"课程助手"打开通知后再试', 'Notifications were not allowed. Enable them for Course Helper in system settings, then try again'));
      const reg = await navigator.serviceWorker.register('/m/sw.js', { scope: '/m/' });
      await navigator.serviceWorker.ready;
      const { key } = await api('GET', '/api/push/key');
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
      const r = await api('POST', '/api/push/subscribe', { endpoint: sub.endpoint, tz: myTz() });
      pushInfo = { devices: r.devices, prefs: r.prefs, leads: r.leads || pushInfo.leads };
      pushHere = true;
      toast('通知已打开');
    } else {
      const reg = await navigator.serviceWorker.getRegistration('/m/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) { await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
      pushHere = false;
      toast('通知已关闭');
    }
  } catch (e) { toast(e.message || String(e)); }
  pushBusy = false; renderPush();
}
function renderPush() {
  const box = $('pushBox');
  const sw = (on, label, sub, onChange, disabled) => h('label', { class: `mswitch${disabled ? ' off' : ''}` },
    h('span', { class: 'mbody' }, h('b', {}, label), sub ? h('span', { class: 'mmeta wrap' }, sub) : null),
    h('input', { type: 'checkbox', role: 'switch', checked: on ? '' : null, disabled: disabled ? '' : null, onChange: (e) => onChange(e.target.checked) }), h('i', { 'aria-hidden': 'true' }));
  if (!pushSupported()) {
    put(box, h('div', { class: 'mset-row' }, h('b', {}, '消息提醒'), h('span', { class: 'mtag' }, '这里开不了')),
      h('span', { class: 'mmeta wrap' }, isIos() && !isStandalone()
        ? 'iPhone / iPad 要先把这个页面"添加到主屏幕"，再从主屏幕上的图标打开，才能开通知（需要 iOS 16.4 以上）。'
        : '这个浏览器不支持网页通知。换 Safari（添加到主屏幕后）或 Chrome 打开试试。'));
    return;
  }
  const p = pushInfo.prefs || {};
  const setPref = async (k, v) => {
    pushInfo = { ...pushInfo, prefs: { ...p, [k]: v } };
    renderPush();
    try { const out = await api('PATCH', '/api/me', { push: { [k]: v } }); if (out.push) pushInfo = out.push; } catch (e) { toast(e.message); }
    renderPush();
  };
  const on = pushHere === true;
  const leads = pushInfo.leads || [3, 24];
  const setLeads = async (next) => {
    pushInfo = { ...pushInfo, leads: next };
    renderPush();
    try { const out = await api('PATCH', '/api/me', { push: { leads: next } }); if (out.push) pushInfo = out.push; } catch (e) { toast(e.message); }
    renderPush();
  };
  const leadRow = h('div', { class: `mleads${!on || p.deadline === false ? ' off' : ''}` },
    h('span', { class: 'mmeta' }, '提前多久提醒（可以多选）'),
    h('div', { class: 'mchips' }, ...LEADS.map((n) => h('button', { type: 'button', class: 'mchip', 'aria-pressed': String(leads.includes(n)), 'data-no-tr': '', onClick: () => setLeads(leads.includes(n) ? leads.filter((x) => x !== n) : [...leads, n].sort((a, b) => a - b)) },
      n <= 24 ? L(`${n} 小时`, `${n} h`) : L(`${n / 24} 天`, `${n / 24} d`)))),
    leads.length ? null : h('span', { class: 'mmeta wrap warn' }, '一个都没选，不会收到截止提醒'));
  put(box,
    sw(on, '消息提醒', on ? '这台手机会收到通知' : '打开后，下面勾选的事情会直接通知到这台手机', (v) => turnPush(v), pushBusy || pushHere === null),
    h('div', { class: 'mswitches' },
      sw(p.deadline !== false, '快截止了', '没交的作业 / 测验，按下面选的倒计时提醒', (v) => setPref('deadline', v), !on),
      leadRow,
      sw(p.news !== false, '老师发了公告', '只提示哪门课来了通知，内容点开再看', (v) => setPref('news', v), !on),
      sw(p.grade !== false, '出分了', null, (v) => setPref('grade', v), !on),
      sw(p.item !== false, '新作业 / 截止时间改了', null, (v) => setPref('item', v), !on)),
    on ? h('button', { type: 'button', class: 'btn small', onClick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await api('POST', '/api/push/test'); toast('发了一条测试通知，几秒内应该能收到'); } catch (x) { toast(x.message); } b.disabled = false; } }, '发一条测试通知') : null,
    h('span', { class: 'mmeta wrap' }, '通知里的时间按这台手机自己的时间写。公告、出分要等电脑上的插件同步到才知道；截止提醒和日历订阅里的新作业，电脑关着也会通知。'));
}

function renderRemind() {
  $('remind').hidden = false;
  const r = state.me.reminders || { h24: true, h3: true };
  const set = async (patch) => {
    try {
      const out = await api('PATCH', '/api/me', { reminders: { ...r, ...patch } });
      state.me = out.user;
      renderRemind();
      toast('已保存');
    } catch (e) { toast(e.message); }
  };
  const chip = (key, label) => h('button', { type: 'button', 'aria-pressed': String(r[key] !== false), onClick: () => set({ [key]: r[key] === false }) }, label);
  put($('remind'), 
    h('div', {}, h('b', {}, '邮件提醒'), h('span', {}, ` · 发到 ${state.me.email}`)),
    h('div', { class: 'mcourses' }, chip('h24', '截止前 24 小时'), chip('h3', '截止前 3 小时')));
}

function showLocked(msg) {
  $('auth').hidden = true;
  $('app').hidden = false;
  for (const id of ['stats', 'courses', 'list', 'remind', 'pageGrades']) $(id).replaceChildren();
  $('remind').hidden = true;
  $('plan').hidden = true;
  // 还不能用的时候只留"我的"（里面有退出登录）
  $('pageTodo').hidden = true;
  $('pageGrades').hidden = true;
  $('pageNews').hidden = true;
  $('pageMe').hidden = false;
  $('mtabs').hidden = true;
  if (state?.me) renderMe();
  $('hello').textContent = state?.me?.name || '课程助手';
  $('synced').textContent = '';
  const l = $('locked');
  l.hidden = false;
  put(l, h('strong', {}, '还不能使用'), h('p', {}, msg), h('p', { class: 'muted' }, '在电脑的 Chrome 里打开课程助手插件，登录 Brightspace 后会自动核对姓名。核对通过后刷新这个页面。'));
}

async function start() {
  if (!token) { logout(); return; }
  let me;
  try {
    me = await api('GET', '/api/me');
  } catch {
    return;
  }
  state = { ...(state || {}), me: me.user };
  pushInfo = me.push || pushInfo;
  // 账号里的语言和这台设备不一样时，以账号为准（换设备也是同一种语言）
  // 网址里已经带了语言就不再刷新（最多刷新一次，不会循环）
  if (me.user.lang && me.user.lang !== getLang() && !savedLang && !urlLang) { try { localStorage.setItem('ch_lang', me.user.lang); } catch { /* ignore */ } reloadWithLang(me.user.lang); return; }
  const ann = me.announcement;
  $('announce').hidden = !ann;
  $('announce').textContent = ann || '';
  try {
    const st = await api('GET', '/api/state');
    state = { ...st, me: me.user };
  } catch (e) {
    showLocked(e.message);
    return;
  }
  $('locked').hidden = true;
  $('auth').hidden = true;
  $('app').hidden = false;
  $('mtabs').hidden = false;
  render();
  checkPush();
}

// 已经"添加到主屏幕"打开的，不再显示安装提示
if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('installTip').hidden = true;

document.addEventListener('visibilitychange', () => { if (!document.hidden && token) start(); });
async function refresh() {
  try {
    const st = await api('GET', '/api/state');
    state = { ...st, me: state.me };
    render();
  } catch { /* 下次再说 */ }
}
// 开着的时候每分钟拿一次最新的：电脑上打的勾、新同步的作业会自己出现
setInterval(() => { if (!state || document.hidden || !token || $('app').hidden) return; refresh(); }, 60000);
start();
