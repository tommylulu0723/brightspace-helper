import { termView, renderTermPicker, termNotice } from '../lib/terms.js';
import {
  TYPE_LABEL, courseColorMap, isDone, isManualDone, formatDue, formatRelative, formatAgo,
  groupItems, groupOf, stats
} from '../lib/format.js';
import { isDoneStatus } from '../lib/merge.js';
import { buildIcs } from '../lib/ics.js';
import { BASE_URL } from '../lib/api.js';
import { downloadPath } from '../lib/materials.js';
import { createStore, KEYS } from '../store.js';
import { h, fill, icon, I, toast, initials, shortDate, EXT_COLOR, confirmDialog, themeSwatch, fitZoom, uiZoom } from './ui.js';
import { renderSettingsView, setCourseSynced } from './settings.js';
import { buildPlan } from '../lib/plan.js';
import { buildFeed, FEED_FILTERS } from '../lib/feed.js';
import { UPDATE_KINDS } from '../lib/changes.js';
import { averagePct, gradeTone } from '../lib/extras.js';
import { gateState, isBlocking } from '../lib/gate.js';
import { withCustom, upsertCustom, removeCustom, pruneCustom, MINE, CUSTOM_TYPES } from '../lib/custom.js';
import { cloud as cloudApi } from '../lib/cloud.js';
import { renderGate, resetGate } from './gate.js';
import { openFeedback, buildDiagnostics } from './feedback.js';
import { startTour } from './tour.js';
import { openDetail } from './detail.js';
import { computeGpa, SCALE } from '../lib/gpa.js';
import { renderHistoryView } from './history.js';
import { heroCard, examCards, calendarView } from './focus.js';
import { pendingNews, zhAvailability, makeNewsZh } from '../lib/newszh.js';
import { exportList, readCourse, buildPack, saveText, saveBlob, safeFile } from './export.js';
import { zipParts } from '../lib/zip.js';
import { historyView } from '../lib/history.js';
import { autoReadSyllabi, courseWeighted, weightPanel, categoryPicker } from './syllabus.js';
import { REQUIRE_LOGIN } from '../config.js';
import { loadLang, loadTheme, applyTheme, normTheme, THEMES, THEME_NAME } from '../lang.js';
import { translatePage, getLang, setLang } from '../lib/i18n.js';

fitZoom();
window.addEventListener('resize', () => { fitZoom(); document.getElementById('themeMenu')?.remove(); });

const store = createStore();
const $ = (id) => document.getElementById(id);
const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const NEW_MS = 7 * 24 * 3600 * 1000;
let THEME = 'light'; // 外观：见 lang.js 的 THEMES
const VIEWS = ['deadlines', 'updates', 'materials', 'grades', 'history', 'settings'];

let state = { data: null, status: {}, overrides: {}, settings: {}, cloud: null, updates: [], seenAt: 0 };
let viewSeenAt = null; // 打开动态页时的"已读"时间点：这次打开期间，新的那几条一直高亮
let ui = loadUi();
const moduleOpen = new Map();

function loadUi() {
  const d = { view: 'deadlines', course: 'all', type: 'all', hideDone: false, lectureOnly: false, feed: 'all', planOpen: true, q: '', dview: 'list' };
  try { Object.assign(d, JSON.parse(localStorage.getItem('ui') || '{}')); } catch { /* ignore */ }
  const hash = location.hash.slice(1);
  if (VIEWS.includes(hash)) d.view = hash;
  d.q = '';
  return d;
}
function saveUi() {
  const { view, course, type, hideDone, lectureOnly, feed, planOpen, target, gpaOpen, dview } = ui;
  try { localStorage.setItem('ui', JSON.stringify({ view, course, type, hideDone, lectureOnly, feed, planOpen, target, gpaOpen, dview })); } catch { /* ignore */ }
}


// ---------------- 公共 ----------------
// 手动查看只影响本次打开的页面，避免下学期仍停在旧课。
let semester = 'auto';
let scope = termView(null);
function courses() { return scope.courses; }

$('semester').addEventListener('change', e => {
  semester = e.target.value;
  Object.assign(ui, { course: 'all', type: 'all', q: '', day: null, calDay: null, calWeek: 0, calMonth: 0 });
  $('q').value = '';
  saveUi();
  render();
});

function ctxFor(now) {
  const list = courses();
  const ids = new Set(list.map((c) => c.id));
  return {
    now,
    courses: list,
    colors: courseColorMap(state.data?.courses || [], state.settings?.courseColors),
    names: Object.fromEntries([...(state.data?.allCourses || []), ...(state.data?.courses || [])].map((c) => [c.id, c.name])),
    items: (state.data?.items || []).filter((it) => ids.has(it.courseId))
  };
}

const appCtx = () => ({
  state, store,
  startTour: () => maybeTour(true),
  openFeedback: () => openFeedback({ state, store, page: ui.view }),
  rerender: render,
  scheduleResync,
  copyDiagnostics,
  openSettings
});

function render() {
  const now = new Date();
  // 要求登录时：没登录 / 没通过 Brightspace 姓名校验，只显示登录页
  const gate = store.demo ? { state: 'ok' } : gateState({ requireLogin: REQUIRE_LOGIN, cloud: state.cloud, data: state.data });
  const locked = isBlocking(gate.state);
  ui.gate = gate;
  document.body.classList.toggle('locked', locked);
  $('gate').hidden = !locked;
  if (locked) {
    renderGate($('gate'), { state, store, rerender: render, openFeedback: () => openFeedback({ state, store, page: `gate:${gate.state}` }) }, gate);
    return;
  }
  resetGate();
  if (!VIEWS.includes(ui.view)) ui.view = 'deadlines';
  maybeTour();
  scope = termView(state.data, semester, state.settings?.hiddenCourseIds, now);
  semester = scope.mode;
  const en = getLang() === 'en';
  $('semester').hidden = !state.data || !scope.terms.length;
  renderTermPicker($('semester'), scope, en);
  const notice = termNotice(scope, en);
  $('termNotice').hidden = !notice || ui.view === 'settings' || state.status.state === 'error';
  $('termNotice').textContent = notice;
  const ctx = ctxFor(now);
  const ids = new Set(ctx.courses.map((c) => c.id));
  if (ui.course !== 'all' && !ids.has(ui.course)) ui.course = 'all';

  for (const [tab, view] of [['tabDeadlines', 'deadlines'], ['tabUpdates', 'updates'], ['tabMaterials', 'materials'], ['tabGrades', 'grades'], ['tabHistory', 'history']]) $(tab).setAttribute('aria-selected', String(ui.view === view));
  $('viewDeadlines').hidden = ui.view !== 'deadlines';
  $('viewUpdates').hidden = ui.view !== 'updates';
  $('viewMaterials').hidden = ui.view !== 'materials';
  $('viewGrades').hidden = ui.view !== 'grades';
  $('viewHistory').hidden = ui.view !== 'history';
  $('viewSettings').hidden = ui.view !== 'settings';
  $('side').hidden = ui.view === 'settings';
  $('searchBox').hidden = ui.view === 'settings' || ui.view === 'grades';
  document.body.dataset.view = ui.view;
  $('q').placeholder = ui.view === 'materials' ? '搜索课件…' : ui.view === 'updates' ? '搜索公告、动态…' : '搜索作业、测验…';
  const unread = feedFor(new Set()).filter((e) => e.unread && Date.parse(e.at) > (state.seenAt || 0)).length;
  $('unreadBadge').hidden = !unread || ui.view === 'updates';
  $('unreadBadge').textContent = unread > 99 ? '99+' : String(unread);

  renderTop(now);
  renderBanner();
  renderSide(ctx);
  if (ui.view === 'deadlines') renderDeadlines(ctx);
  else if (ui.view === 'updates') renderUpdates(ctx);
  else if (ui.view === 'materials') renderMaterials(ctx);
  else if (ui.view === 'grades') renderGrades(ctx);
  else if (ui.view === 'history') renderHistoryView($('historyBox'), $('hiSubtitle'), {
    state, courses: ctx.courses, colors: ctx.colors, names: ctx.names, course: ui.course, now,
    onOpen: (it) => showDetail(it, ctx), onDone: (it) => setDone(it, true),
    showAll: histAll, onShowAll: () => { histAll = true; render(); }
  });
  else renderSettingsView($('settingsRoot'), appCtx());
}

function renderTop(now) {
  const st = state.status || {};
  const syncing = st.state === 'syncing';
  $('syncBtn').disabled = syncing;
  $('syncIcon').classList.toggle('spin', syncing);
  $('syncText').textContent = syncing ? '正在同步…' : state.data?.lastSync ? `${formatAgo(state.data.lastSync, now)}同步` : '尚未同步';
  // 窄一点的屏幕上不显示同步时间文字，放到按钮的提示里
  $('syncBtn').title = `${$('syncText').textContent} · 点击立即从 Brightspace 同步`;
  const c = state.cloud;
  const btn = $('accountBtn');
  if (c?.token && c.user) {
    fill(btn, h('span', { class: 'avatar', style: '--cc:#57068C' }, initials(c.user.name)));
    btn.title = `${c.user.name} · 设置`;
    btn.classList.toggle('has-error', !!c.error);
  } else {
    fill(btn, icon(I.gear, 17), h('span', { class: 'account-label' }, c?.error ? '重新登录' : '设置'));
    btn.title = '设置与登录';
    btn.classList.toggle('has-error', !!c?.error);
  }
  btn.setAttribute('aria-pressed', String(ui.view === 'settings'));
}

let verifyTried = false;
function renderBanner() {
  const b = $('banner');
  const st = state.status || {};
  const g = ui.gate || { state: 'ok' };
  const syncing = st.state === 'syncing';
  // 登录了课程助手、但还没完成 Brightspace 姓名核对：照常使用，顶部提示进度
  if (g.state === 'needBrightspace' || g.state === 'checking') {
    const bsAuth = st.state === 'error' && st.error?.code === 'AUTH_REQUIRED';
    const vErr = state.cloud?.verifyError;
    const bs = state.data?.user;
    if (g.state === 'checking' && !verifyTried && !vErr) { verifyTried = true; store.verify(); }
    b.className = `banner ${bsAuth || vErr ? 'error' : 'info'}`;
    if (g.state === 'needBrightspace' && bsAuth) {
      fill(b, h('span', {}, h('b', {}, '还差一步：登录 Brightspace'), ' · 登录后课程助手会自动读取你的课程，并核对姓名。'),
        h('a', { class: 'btn small primary', href: `${BASE_URL}/d2l/home`, target: '_blank', rel: 'noopener' }, '打开 Brightspace 登录'));
    } else if (g.state === 'needBrightspace') {
      fill(b, h('span', {}, syncing ? '正在读取 Brightspace…' : '还没读取 Brightspace。确认 Chrome 里已经登录 Brightspace，然后点"读取"。'),
        syncing ? null : h('button', { type: 'button', class: 'btn small', onClick: () => doSync() }, '读取'));
    } else {
      fill(b, h('span', {}, vErr ? `核对姓名失败：${vErr}` : `正在核对姓名（Brightspace：${bs?.firstName || ''} ${bs?.lastName || ''}）…`),
        h('button', { type: 'button', class: 'btn small', onClick: async (e) => { e.currentTarget.disabled = true; await store.verify(); } }, '重试'));
    }
    b.hidden = false;
  } else if (st.state !== 'error') { b.hidden = true; fill(b, ); }
  else {
    b.className = 'banner error';
    if (st.error?.code === 'AUTH_REQUIRED') {
      fill(b, 
        h('span', {}, state.data?.lastSync ? '后台自动登录没成功：NYU 需要你输入密码或 Duo 验证。登录一次后会自动继续同步。' : 'Brightspace 还没登录或登录已过期，暂时同步不了。登录后会自动继续。'),
        h('a', { class: 'btn small', href: `${BASE_URL}/d2l/home`, target: '_blank', rel: 'noopener' }, '打开 Brightspace 登录'));
    } else {
      fill(b, 
        h('span', {}, st.error?.code === 'OFFLINE' ? st.error.message : `同步失败：${st.error?.message || '未知错误'}`),
        h('button', { type: 'button', class: 'btn small', onClick: () => doSync() }, '重试'));
    }
    b.hidden = false;
  }
  const ann = state.cloud?.token ? state.cloud.announcement : '';
  const up = state.pendingUpdate;
  const a = $('announce');
  if (up) {
    a.className = 'banner update';
    fill(a,
      h('span', { class: 'up-text' },
        h('strong', {}, `检测到更新：${up.from} → ${up.to}`),
        up.notes?.length ? h('span', {}, ((getLang() === 'en' && up.notesEn) || up.notes).slice(0, 3).join(getLang() === 'en' ? '; ' : '；')) : null),
      h('button', { type: 'button', class: 'btn small primary', onClick: (e) => { e.target.disabled = true; e.target.textContent = '正在更新…'; store.applyUpdate(); } }, '立即更新'));
    a.hidden = false;
  } else {
    a.className = 'banner info';
    a.hidden = !ann;
    a.textContent = ann ? `📣 ${ann}` : '';
  }
}

function renderSide(ctx) {
  if (ui.view === 'settings') return;
  const name = state.cloud?.user?.name || state.data?.user?.name?.split(' ')[0];
  const hour = ctx.now.getHours();
  const greet = hour < 5 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好';
  fill($('hello'), document.createTextNode(greet), h('strong', {}, name || '同学'));

  const count = (cid) => {
    if (ui.view === 'materials') {
      if (cid === 'all') return ctx.courses.reduce((n, c) => n + (state.data?.materials?.[c.id]?.files || 0), 0);
      return state.data?.materials?.[cid]?.files || 0;
    }
    if (ui.view === 'updates') {
      const seen = viewSeenAt ?? state.seenAt ?? 0;
      return feedFor(new Set()).filter((e) => (cid === 'all' || e.courseId === cid) && Date.parse(e.at) > seen).length || null;
    }
    if (ui.view === 'history') {
      const ids = new Set(cid === 'all' ? ctx.courses.map((c) => String(c.id)) : [String(cid)]);
      return historyView({ history: state.data?.history || [], items: state.data?.items || [], overrides: state.overrides, now: ctx.now, courseIds: ids }).stats.overdue || null;
    }
    if (ui.view === 'grades') {
      const g = state.data?.grades || {};
      if (cid === 'all') return null;
      const f = g[cid]?.final;
      const p = f?.pct ?? courseWeighted(state, cid, state.syllabus).result?.pct ?? averagePct(g[cid]?.items);
      return p == null ? null : `${Math.round(p)}%`;
    }
    return ctx.items.filter((it) => (cid === 'all' || it.courseId === cid) && !isDone(it, state.overrides) && groupOf(it, ctx.now, false) !== 'unverified').length;
  };
  const list = [{ id: 'all', name: '全部课程' }, ...ctx.courses];
  fill($('courseList'), ...list.map((c) => {
    const n = count(c.id);
    return h('div', { class: 'course-item' },
      h('button', {
        type: 'button', class: 'course-btn', 'aria-pressed': String(ui.course === c.id), title: c.name,
        onClick: () => { ui.course = c.id; saveUi(); render(); }
      },
      h('span', { class: `avatar${c.id === 'all' ? ' all' : ''}`, style: c.id === 'all' ? null : `--cc:${ctx.colors[c.id]}` }, c.id === 'all' ? '全' : initials(c.name)),
      h('span', { class: 'name' }, c.name),
      n == null ? null : h('span', { class: 'count' }, String(n))),
      c.id === 'all' || c.archived ? null : h('button', {
        type: 'button', class: 'course-x', 'aria-label': `移除课程：${c.name}`, title: '移除这门课',
        onClick: async () => {
          if (!(await confirmDialog({ title: `移除「${c.name}」？`, body: c.mine ? '你自己添加的、不属于某门课的事项不再显示，也不再提醒（事项本身不会删除）。之后可以在 设置 → 课程管理 里加回来。' : '不再同步这门课的截止时间和课件。之后可以在 设置 → 课程管理 里加回来。', ok: '移除', danger: true }))) return;
          await setCourseSynced(appCtx(), { ...c, auto: c.auto !== false }, false);
          toast(`已移除 ${c.name}`);
        }
      }, icon(I.x, 13)));
  }));
}

// ---------------- 截止时间 ----------------
function setDone(it, done) {
  const next = { ...state.overrides };
  for (const id of it.ids || [it.id]) delete next[id];
  if (done !== isDoneStatus(it.status)) next[it.id] = done;
  store.set({ overrides: next, overridesAt: Date.now() });
}

function renderDeadlines(ctx) {
  const { now, names, colors } = ctx;
  const ov = state.overrides;
  const data = state.data;
  const byCourse = ctx.items.filter((it) => ui.course === 'all' || it.courseId === ui.course);
  const q = ui.q.trim().toLowerCase();
  const mode = ['week', 'month'].includes(ui.dview) ? ui.dview : 'list';
  const filtered = byCourse.filter((it) => {
    if (mode === 'list' && ui.day && dayKey(new Date(it.due)) !== ui.day) return false;
    if (ui.type !== 'all' && it.type !== ui.type) return false;
    if (ui.hideDone && isDone(it, ov)) return false;
    if (q && !`${it.title} ${names[it.courseId] || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const label = ui.course === 'all' ? `全部 ${ctx.courses.length} 门课` : names[ui.course];
  $('subtitle').textContent = `${now.getMonth() + 1} 月 ${now.getDate()} 日 ${WEEKDAY[now.getDay()]} · ${label}${ui.day ? ` · 只看 ${Number(ui.day.slice(5, 7))} 月 ${Number(ui.day.slice(8))} 日` : ''}`;
  const s = stats(byCourse, now, ov);
  $('statOpen').textContent = data ? s.open : '–';
  $('statSoon').textContent = data ? s.soon : '–';
  $('statOverdue').textContent = data ? s.overdue : '–';
  $('statUnverified').textContent = data ? s.unverified : '–';

  // 这次同步有些东西没从 Brightspace 读到：说清楚现在看到的有一部分是上次的，别让人以为作业凭空没了 / 都还在
  const part = data?.partial;
  fill($('partialBar'), part ? h('div', { class: 'partial-bar', role: 'status' },
    h('div', { class: 'body' }, h('strong', {}, part.all ? '这次同步没读全，先显示上次的数据' : `这次有 ${part.n} 项没从 Brightspace 读到，先保留上次的`),
      h('span', { class: 'muted' }, `${part.why?.length ? `${part.why.join('、')}。` : ''}可能是 Brightspace 暂时有问题，过一会儿再点"同步"；一直这样的话在设置里点"复制诊断信息"发给开发者。`)),
    h('button', { type: 'button', class: 'btn small', onClick: () => $('syncBtn')?.click() }, '再同步一次')) : null);
  renderFeedPrompt();
  renderPlan(byCourse, ctx);
  const exams = data ? examCards(byCourse, {
    now, colors, names, overrides: ov, materials: data.materials,
    title: (it) => (it.custom ? h('button', { type: 'button', class: 'title link-title', title: '编辑', onClick: () => customDialog(it) }, it.title) : it.url ? titleLink(it, ctx) : h('span', { class: 'title' }, it.title)),
    onLectures: (cid, has) => { ui.course = cid; ui.lectureOnly = !!has; ui.q = ''; $('q').value = ''; saveUi(); setView('materials'); }
  }) : null;
  fill($('examBox'), exams);
  renderWeek(byCourse, ctx);
  const onBreak = scope.waiting && !ctx.courses.length && state.status.state !== 'error';
  $('viewSeg').closest('.filters').hidden = onBreak;
  $('weekBox').hidden = onBreak || mode !== 'list';
  $('statsBox').hidden = onBreak || mode !== 'list';
  $('groups').hidden = mode !== 'list';
  $('calBox').hidden = onBreak || mode === 'list' || !data;
  if (onBreak) {
    $('subtitle').textContent = getLang() === 'en' ? 'Between semesters' : '假期中';
    fill($('feedPrompt'));
    fill($('groups'));
    return;
  }
  const en = getLang() === 'en';
  fill($('viewSeg'), ...[['list', en ? 'List' : '列表'], ['week', en ? 'Week' : '周'], ['month', en ? 'Month' : '月']].map(([k, label]) => h('button', {
    type: 'button', 'data-no-tr': '', 'aria-pressed': String(mode === k), onClick: () => { ui.dview = k; saveUi(); render(); }
  }, label)));

  const types = ['all', ...Object.keys(TYPE_LABEL).filter((t) => byCourse.some((it) => it.type === t))];
  if (!types.includes(ui.type)) ui.type = 'all';
  fill($('typeChips'), ...types.map((t) => h('button', {
    type: 'button', 'aria-pressed': String(ui.type === t),
    onClick: () => { ui.type = t; saveUi(); render(); }
  }, t === 'all' ? '全部' : TYPE_LABEL[t])));
  $('hideDone').checked = ui.hideDone;

  if (data && mode !== 'list') {
    // 周 / 月：把已经从 Brightspace 列表里消失的旧事项（记录里还留着）也画上去
    const have = new Set(filtered.flatMap((it) => it.ids || [it.id]));
    const cids = new Set(ctx.courses.map((c) => String(c.id)));
    const old = (data.history || []).filter((e) => !(e.ids || [e.id]).some((id) => have.has(id)) && cids.has(String(e.courseId))
      && (ui.course === 'all' || String(e.courseId) === String(ui.course)) && (ui.type === 'all' || e.type === ui.type)
      && !(ui.hideDone && isDone(e, ov)) && (!q || `${e.title} ${names[e.courseId] || ''}`.toLowerCase().includes(q)));
    calendarView($('calBox'), {
      mode, items: [...filtered, ...old], now, colors, names, overrides: ov,
      offset: (mode === 'week' ? ui.calWeek : ui.calMonth) || 0, day: ui.calDay,
      onOffset: (n) => { if (mode === 'week') ui.calWeek = n; else { ui.calMonth = n; ui.calDay = null; } render(); },
      onDay: (k) => { ui.calDay = k; render(); },
      onOpen: (it) => (it.custom ? customDialog(it) : showDetail(it, ctx)),
      row: (it) => renderRow(it, ctx)
    });
    return;
  }

  const groupsEl = $('groups');
  if (!data) {
    const syncing = state.status.state === 'syncing';
    fill(groupsEl, h('div', { class: 'empty' },
      h('strong', {}, syncing ? '正在第一次同步…' : '还没有数据'),
      h('span', {}, syncing ? '通常十几秒就好。' : '先在浏览器里登录 Brightspace，然后点"同步"。'),
      syncing ? null : h('a', { class: 'btn', href: `${BASE_URL}/d2l/home`, target: '_blank', rel: 'noopener' }, '打开 Brightspace 登录')));
    return;
  }
  if (!filtered.length) {
    fill(groupsEl, h('div', { class: 'empty' }, h('strong', {}, '这里没有待办'), h('span', {}, '换个筛选条件，或者休息一下。')));
    return;
  }
  const HINT = { overdue: 'Brightspace 上确认没有提交记录', unverified: '插件查不到这些的提交状态。交了的话点左边圆圈标记一下' };
  fill(groupsEl, ...groupItems(filtered, now, ov).map((g) => h('section', {},
    h('div', { class: 'group-head' },
      h('h2', { class: g.id === 'overdue' ? 'danger' : '' }, g.label),
      h('span', { class: 'n' }, `${g.items.length} 项`),
      HINT[g.id] ? h('span', { class: 'hint' }, `· ${HINT[g.id]}`) : null),
    h('div', { class: 'card-list' }, ...g.items.map((it) => renderRow(it, ctx))))));
}

// ---------------- 一周负担 ----------------
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const BIG = new Set(['exam', 'presentation']);

function renderWeek(items, { now, colors, names }) {
  const box = $('weekBox');
  if (!state.data) { fill(box); return; }
  const ov = state.overrides;
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const byDay = new Map(days.map((d) => [dayKey(d), []]));
  for (const it of items) {
    if (isDone(it, ov)) continue;
    const t = Date.parse(it.due);
    if (!Number.isFinite(t) || t < now.getTime()) continue;
    const k = dayKey(new Date(t));
    if (byDay.has(k)) byDay.get(k).push(it);
  }
  const counts = [...byDay.values()].map((l) => l.length);
  const max = Math.max(1, ...counts);
  const total = counts.reduce((a, b) => a + b, 0);
  const busiest = days[counts.indexOf(Math.max(...counts))];
  const heavyDays = days.filter((d) => { const l = byDay.get(dayKey(d)); return l.length >= 3 || l.some((it) => BIG.has(it.type)); });
  if (ui.day && !byDay.has(ui.day)) ui.day = null;
  const label = (d, i) => (i === 0 ? '今天' : i === 1 ? '明天' : WEEKDAY[d.getDay()]);
  const hint = !total ? '接下来 7 天没有截止的事项。'
    : heavyDays.length ? `${heavyDays.map((d) => label(d, days.indexOf(d))).join('、')}比较忙，提前安排一下。`
    : `最多的一天是${label(busiest, days.indexOf(busiest))}（${Math.max(...counts)} 项）。`;
  fill(box, h('section', { class: 'week' },
    h('div', { class: 'week-head' },
      h('strong', {}, '未来 7 天'),
      h('span', { class: 'muted' }, `${total} 项待完成 · ${hint}`),
      ui.day ? h('button', { type: 'button', class: 'link-btn', onClick: () => { ui.day = null; render(); } }, '显示全部日期') : null),
    h('div', { class: 'week-days' }, ...days.map((d, i) => {
      const k = dayKey(d);
      const list = byDay.get(k);
      const big = list.filter((it) => BIG.has(it.type));
      const heavy = list.length >= 3 || big.length;
      const tip = list.map((it) => `${it.title}（${names[it.courseId] || ''}）`).join('\n');
      return h('button', {
        type: 'button', class: `wday${i === 0 ? ' today' : ''}${heavy ? ' heavy' : ''}${list.length ? '' : ' empty'}${ui.day === k ? ' on' : ''}`,
        'aria-pressed': String(ui.day === k), title: tip || '这天没有截止的事项',
        onClick: () => { ui.day = ui.day === k ? null : k; render(); }
      },
        h('span', { class: 'wlabel long' }, label(d, i)),
        h('span', { class: 'wlabel short' }, WEEKDAY[d.getDay()]),
        h('span', { class: 'wdate' }, `${d.getMonth() + 1}/${d.getDate()}`),
        h('span', { class: 'wbar' }, h('i', { style: `height:${Math.round((list.length / max) * 100)}%` })),
        h('span', { class: 'wcount' }, list.length ? `${list.length} 项` : '—'),
        h('span', { class: 'wdots' }, ...list.slice(0, 6).map((it) => h('i', { style: `background:${colors[it.courseId] || '#888'}` })), list.length > 6 ? h('em', {}, `+${list.length - 6}`) : null),
        big.length ? h('span', { class: 'wbig' }, big.some((it) => it.type === 'exam') ? '考试' : '展示') : h('span', { class: 'wbig none' }, ''));
    }))));
}

function renderRow(it, { now, colors, names }) {
  const ov = state.overrides;
  const done = isDone(it, ov);
  const manual = isManualDone(it, ov);
  const g = groupOf(it, now, done);
  const tone = done ? 'neutral' : g === 'overdue' ? 'danger' : g === 'today' || g === 'tomorrow' ? 'warn' : 'neutral';
  const cc = colors[it.courseId] || '#888';
  let status = null;
  const mine = it.custom ? h('span', { class: 'chip accent' }, '我添加的') : null;
  if (done) status = h('span', { class: 'chip ok' }, manual ? '手动标记完成' : it.status === 'submitted' ? '已提交' : '已完成');
  else if (g === 'unverified') status = h('span', { class: 'chip neutral' }, '待确认');
  return h('div', { class: `row${done ? ' done' : ''}` },
    h('button', {
      type: 'button', class: 'check', style: `--cc:${cc}`, 'aria-pressed': String(done),
      'aria-label': `${done ? '标为未完成' : '标记完成'}：${it.title}`, title: done ? '标为未完成' : '标记完成',
      onClick: () => setDone(it, !done)
    }, icon(I.check, 14)),
    h('div', { class: 'body' },
      it.url && !it.custom ? titleLink(it, { colors, names })
        : it.custom ? h('button', { type: 'button', class: 'title link-title', title: '编辑', onClick: () => customDialog(it) }, it.title)
        : h('span', { class: 'title' }, it.title),
      h('div', { class: 'meta' },
        h('span', { class: 'course-tag', style: `--cc:${cc}` }, names[it.courseId] || ''),
        h('span', {}, TYPE_LABEL[it.type] || '其他'),
        mine, status),
      it.custom && it.note ? h('div', { class: 'note' }, it.note) : null),
    h('div', { class: 'due' },
      h('span', { class: `chip ${tone}` }, formatDue(it.due, now)),
      done || g === 'unverified' ? null : h('span', { class: 'rel' }, formatRelative(it.due, now))));
}

// 点标题：在旁边打开详情（要求、附件、评分标准）；按住 Ctrl / ⌘ 点还是直接去 Brightspace
function titleLink(it, ctx) {
  return h('a', {
    class: 'title', href: it.url, target: '_blank', rel: 'noopener', title: '查看详情（按住 Ctrl / ⌘ 点击直接在 Brightspace 打开）',
    onClick: (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      showDetail(it, ctx);
    }
  }, it.title);
}

function showDetail(it, { colors, names }) {
  openDetail(it, {
    store, colors, names,
    isDone: (x) => isDone(x, state.overrides),
    setDone: (x, done) => {
      setDone(x, done);
      state.overrides = { ...state.overrides }; // 抽屉里的按钮马上变（storage 回调稍后会再刷新一次）
      for (const id of x.ids || [x.id]) delete state.overrides[id];
      if (done !== isDoneStatus(x.status)) state.overrides[x.id] = done;
    }
  });
}

// ---------------- 自己添加截止事项 ----------------
const pad2 = (n) => String(n).padStart(2, '0');
function customDialog(existing = null) {
  const raw = existing ? (state.settings.customItems || []).find((x) => x.id === existing.id) : null;
  const d = raw ? new Date(raw.due) : (() => { const x = new Date(Date.now() + 24 * 3600e3); x.setHours(23, 59, 0, 0); return x; })();
  const courses = scope.courses.filter(c => c.id !== MINE && (!c.archived || c.id === existing?.courseId));
  const err = h('p', { class: 'form-error', role: 'alert' });
  const typeSel = h('select', { name: 'type' }, ...CUSTOM_TYPES.map((t) => h('option', { value: t, selected: (raw?.type || 'presentation') === t }, TYPE_LABEL[t])));
  const courseSel = h('select', { name: 'courseId' },
    h('option', { value: MINE }, '我的事项（不属于某门课）'),
    ...courses.map((c) => h('option', { value: c.id, selected: raw?.courseId === c.id || (!raw && ui.course === c.id) }, c.name)));
  const form = h('form', { method: 'dialog', class: 'custom-form' },
    h('h2', {}, raw ? '编辑截止事项' : '添加截止事项'),
    h('p', { class: 'hint' }, '比如 presentation、小组讨论、自己定的 deadline。会和 Brightspace 的截止时间一起显示、提醒，也会同步到手机和提醒邮件。'),
    h('label', { class: 'field' }, h('span', {}, '标题'), h('input', { name: 'title', required: true, maxlength: 120, value: raw?.title || '', placeholder: '例如 Final presentation' })),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, '类型'), typeSel),
      h('label', { class: 'field' }, h('span', {}, '课程'), courseSel)),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, '日期'), h('input', { name: 'date', type: 'date', required: true, value: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` })),
      h('label', { class: 'field' }, h('span', {}, '时间'), h('input', { name: 'time', type: 'time', required: true, value: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` }))),
    h('label', { class: 'field' }, h('span', {}, '备注（可选）'), h('textarea', { name: 'note', rows: 2, maxlength: 500, placeholder: '例如 第 3 组，10 分钟' }, raw?.note || '')),
    err,
    h('div', { class: 'dialog-actions' },
      raw ? h('button', { type: 'button', class: 'btn danger left', onClick: async () => {
        await saveCustom((list) => removeCustom(list, raw.id));
        dlg.close(); toast('已删除');
      } }, '删除') : null,
      h('button', { type: 'button', class: 'btn', onClick: () => dlg.close() }, '取消'),
      h('button', { type: 'submit', class: 'btn primary' }, '保存')));
  const dlg = h('dialog', { class: 'dialog' }, form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const title = String(f.get('title') || '').trim();
    const due = new Date(`${f.get('date')}T${f.get('time') || '23:59'}`);
    if (!title) { err.textContent = '先写个标题'; return; }
    if (!Number.isFinite(due.getTime())) { err.textContent = '日期或时间不对'; return; }
    await saveCustom((list) => upsertCustom(pruneCustom(list), { ...(raw || {}), title, type: f.get('type'), courseId: f.get('courseId'), due, note: f.get('note') }));
    dlg.close();
    toast(raw ? '已保存' : `已添加：${title}`);
  });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  form.querySelector('input[name=title]').focus();
}

async function saveCustom(change) {
  const { settings = {} } = await store.get(['settings']);
  const before = settings.customItems || [];
  const next = change(before);
  const patch = { customItems: next };
  // "我的事项"被收起来了，又往里面加 / 改了一项：自动重新显示，不然加了也看不见
  const touchedMine = next.some((x) => (x.courseId || MINE) === MINE && JSON.stringify(x) !== JSON.stringify(before.find((y) => y.id === x.id)));
  if (touchedMine && (settings.hiddenCourseIds || []).includes(MINE)) patch.hiddenCourseIds = settings.hiddenCourseIds.filter((id) => id !== MINE);
  await store.setSettings(patch);
}

// ---------------- 新手引导 ----------------
let tourChecked = false;
async function maybeTour(force = false) {
  if (!force && (tourChecked || store.demo && !new URLSearchParams(location.search).has('tour'))) return;
  if (!force && (!state.data || !(state.data.items || []).length)) return; // 有数据了再引导，不然没东西可指
  tourChecked = true;
  if (!force) {
    const { tourDoneAt } = await store.get(['tourDoneAt']);
    if (tourDoneAt) return;
  }
  if (ui.view !== 'deadlines') setView('deadlines');
  startTour(() => store.set({ tourDoneAt: Date.now() }));
}

// ---------------- 主页的外观切换（点一下弹出 5 套主题） ----------------
const PALETTE_ICON = ['M12 21a9 9 0 1 1 9-9c0 2.2-1.8 3-3.5 3H15a2 2 0 0 0-1.5 3.3c.6.7.2 2.7-1.5 2.7z', 'M7.5 11.5h.01', 'M10 7.5h.01', 'M14.5 7.5h.01', 'M17 11h.01'];
function paintThemeBtn() {
  const b = $('themeBtn');
  if (!b) return;
  fill(b, icon(PALETTE_ICON, 16));
  b.title = `外观：${THEME_NAME[THEME] || ''}`;
  b.setAttribute('aria-label', '外观');
}
async function setTheme(t) {
  THEME = applyTheme(t);
  paintThemeBtn();
  await store.setSettings({ theme: THEME });
}
function themeMenu() {
  const old = document.getElementById('themeMenu');
  if (old) { old.remove(); return; }
  const btn = $('themeBtn');
  const r = btn.getBoundingClientRect();
  const menu = h('div', { id: 'themeMenu', class: 'theme-menu', role: 'menu', style: `top:${Math.round(r.bottom / uiZoom() + 6)}px;right:${Math.max(8, Math.round((window.innerWidth - r.right) / uiZoom()))}px` },
    ...THEMES.map((t) => h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(t === THEME), onClick: () => { setTheme(t); menu.remove(); } },
      themeSwatch(t), h('span', {}, THEME_NAME[t]), t === THEME ? icon(I.check, 14) : null)));
  document.body.append(menu);
  // 窄窗口上按钮靠左，菜单往左伸会伸出屏幕：改成贴着左边放
  if (menu.getBoundingClientRect().left < 8) { menu.style.right = 'auto'; menu.style.left = '8px'; }
  const close = (e) => {
    if (e.type === 'keydown' ? e.key !== 'Escape' : (menu.contains(e.target) || btn.contains(e.target))) return;
    menu.remove();
    document.removeEventListener('pointerdown', close, true);
    document.removeEventListener('keydown', close, true);
  };
  document.addEventListener('pointerdown', close, true);
  document.addEventListener('keydown', close, true);
}

// ---------------- 主页的语言切换 ----------------
async function switchLang(l) {
  if (l === getLang()) return;
  await store.setSettings({ lang: l });
  const c = state.cloud;
  if (c?.token) { try { await cloudApi.updateProfile(c.server, c.token, { lang: l }); } catch { /* 下次同步再改 */ } }
  location.reload();
}

// ---------------- 课件库 ----------------
function filesFor(courseId, { lectureOnly = ui.lectureOnly, q = ui.q } = {}) {
  const m = state.data?.materials?.[courseId];
  if (!m) return [];
  const needle = q.trim().toLowerCase();
  const out = [];
  for (const mod of m.modules) {
    const topics = mod.topics.filter((t) => {
      if (lectureOnly && !t.lecture) return false;
      if (needle && !`${t.title} ${t.filename} ${mod.path.join(' ')}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    if (topics.length) out.push({ ...mod, topics });
  }
  return out;
}

// 下载原文件：整门课打成一个 zip（以前是一个一个存，一门课几十个文件会把"下载"刷屏）
const ZIP_MAX = 1500 * 1024 * 1024; // 一个包最多这么大，再大浏览器内存吃不消
async function startDownload(courseId, modules) {
  if (exporting) { toast('正在打包 / 导出，等这一门做完'); return; }
  const name = state.data?.courses?.find((c) => c.id === courseId)?.name || String(courseId);
  const files = [];
  for (const m of modules) for (const t of m.topics) if (t.kind === 'file' && t.download) files.push({ t, path: downloadPath(name, m.path, t).replace(/^Brightspace\//, '') });
  if (!files.length) { toast('没有可以下载的文件'); return; }
  if (!(await confirmDialog({
    title: `把 ${files.length} 个文件打成一个 zip？`,
    body: `「${name}」的课件原文件会打包成一个 zip 存到"下载"里（按章节分好文件夹）。大概要 ${Math.max(1, Math.round(files.length * 3 / 60))} 分钟，期间别关这个页面。`,
    ok: '开始打包'
  }))) return;
  exporting = { courseId, done: 0, total: files.length, title: '', stop: false, label: '正在打包' };
  render();
  const got = [];
  const failed = [];
  let size = 0;
  let auth = false;
  try {
    for (const f of files) {
      if (exporting.stop) break;
      exporting = { ...exporting, title: f.t.title }; renderExportBar();
      let res;
      try { res = await store.fetchFile(f.t.download); } catch (e) { res = { ok: false, error: e?.message }; }
      if (res?.ok) {
        const bytes = Uint8Array.from(atob(res.file.b64), (c) => c.charCodeAt(0));
        if (size + bytes.length > ZIP_MAX) { failed.push(`${f.t.title}（包已经太大）`); } else { got.push({ path: f.path, bytes }); size += bytes.length; }
      } else {
        if (res?.code === 'AUTH_REQUIRED') { auth = true; break; }
        failed.push(`${f.t.title}（${/太大/.test(res?.error || '') ? '超过 20MB，请单独下载' : '没读到'}）`);
      }
      exporting = { ...exporting, done: exporting.done + 1 }; renderExportBar();
    }
    if (!got.length) { toast(auth ? '要先登录 Brightspace：点右上角"同步"登录后再下载' : '一个文件都没读到'); return; }
    if (failed.length) got.push({ path: `${name.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60)}/没下载到的文件.txt`, bytes: new TextEncoder().encode(failed.join('\r\n')) });
    saveBlob(`${safeFile(name)} - 课件.zip`, new Blob(zipParts(got), { type: 'application/zip' }));
    toast(`打包好了：${got.length - (failed.length ? 1 : 0)} 个文件、${size < 10485760 ? Math.max(0.1, Math.round(size / 104857.6) / 10) : Math.round(size / 1048576)} MB${failed.length ? `；${failed.length} 个没下载到（包里有清单）` : ''}`);
  } catch (e) {
    toast(`打包出错：${e?.message || e}`);
  } finally {
    exporting = null;
    render();
  }
}

// 清理以前"一个一个下载"留在 下载/Brightspace/课程名/ 里的文件
async function cleanDownloads(courseId) {
  const name = state.data?.courses?.find((c) => c.id === courseId)?.name || String(courseId);
  const folder = downloadPath(name, [], { title: 'x' }).split('/').slice(0, 2).join('/');
  const found = await store.dlFind?.(folder);
  if (!found?.n) { toast('没找到课程助手下载过的这门课的文件'); return; }
  if (!(await confirmDialog({
    title: `删除 ${found.n} 个已下载的文件？`,
    body: `会从电脑上删掉课程助手下载到"下载/${folder}/"里的 ${found.n} 个文件（${Math.max(1, Math.round(found.bytes / 1024 / 1024))} MB）。删了不能恢复，需要的话可以重新下载。你自己放进去的文件、别处的文件不会动。`,
    ok: '删除', danger: true
  }))) return;
  const r = await store.dlRemove(folder);
  toast(r?.ok ? `删掉了 ${r.removed} 个文件（空文件夹要自己删一下）` : `没删成：${r?.error || ''}`);
}

// 导出整门课给 AI：把课件里的文字合成一个文件
let exporting = null; // { courseId, done, total, title, stop }
async function exportCourse(courseId, modules) {
  if (exporting) { toast('正在导出，等这一门做完'); return; }
  const name = state.data?.courses?.find((c) => c.id === courseId)?.name || String(courseId);
  const list = exportList(modules);
  const readable = list.filter((x) => !x.skip).length;
  if (!readable) { toast('这门课没有能读出文字的课件'); return; }
  if (!(await confirmDialog({
    title: `导出「${name}」的课件文字？`,
    body: `会读 ${readable} 份课件（PDF / Word / PPT），合成一个文件存到"下载"里，你可以直接上传给 AI。大概要 ${Math.max(1, Math.round(readable * 3 / 60))} 分钟，期间别关这个页面。图片和扫描页里的字读不出来。`,
    ok: '开始导出'
  }))) return;
  exporting = { courseId, done: 0, total: list.length, title: '', stop: false };
  render();
  try {
    const { docs, failed, auth } = await readCourse(store, list, {
      onProgress: (done, total, title) => { exporting = { ...exporting, done, total, title }; renderExportBar(); },
      shouldStop: () => exporting?.stop
    });
    if (!docs.length) { toast(auth ? '要先登录 Brightspace：点右上角"同步"登录后再导出' : '一份都没读出来'); return; }
    const parts = buildPack(name, docs, failed);
    for (const p of parts) { saveText(p.name, p.text); await new Promise((r) => setTimeout(r, 400)); }
    const chars = parts.reduce((n, p) => n + p.text.length, 0);
    toast(`导出好了：${docs.length} 份课件、约 ${Math.round(chars / 1000)}k 字${parts.length > 1 ? `，分成 ${parts.length} 个文件` : ''}${failed.length ? `；${failed.length} 份没读出来（文件末尾列着）` : ''}`);
  } catch (e) {
    toast(`导出出错：${e?.message || e}`);
  } finally {
    exporting = null;
    render();
  }
}
function renderExportBar() {
  const box = $('exportBar');
  if (!box) return;
  if (!exporting) { fill(box); return; }
  const pct = exporting.total ? Math.round((exporting.done / exporting.total) * 100) : 0;
  fill(box, h('div', { class: 'export-bar', role: 'status' },
    h('div', { class: 'body' }, h('strong', {}, `${exporting.label || '正在导出'} ${exporting.done} / ${exporting.total}`), h('span', { class: 'muted', 'data-no-tr': '' }, exporting.title || '')),
    h('div', { class: 'export-track' }, h('i', { style: `width:${pct}%` })),
    h('button', { type: 'button', class: 'btn small', onClick: () => { exporting.stop = true; toast('做完手上这份就停，已经读到的会照常保存'); } }, '停止')));
}

function renderMaterials(ctx) {
  const { now, colors } = ctx;
  $('lectureOnly').checked = ui.lectureOnly;
  const box = $('materials');
  const mats = state.data?.materials || {};
  const dlAll = $('matDownloadAll');
  const exBtn = $('matExport');
  renderExportBar();

  if (!state.data) {
    $('matTitle').textContent = '课件库';
    $('matSubtitle').textContent = '';
    dlAll.hidden = true;
    exBtn.hidden = true;
    $('matClean').hidden = true;
    fill(box, h('div', { class: 'empty' }, h('strong', {}, '还没有数据'), h('span', {}, '登录 Brightspace 并同步后，这里会按课程和章节列出所有课件。')));
    return;
  }

  if (ui.course === 'all') {
    $('matTitle').textContent = '课件库';
    const total = ctx.courses.reduce((n, c) => n + (mats[c.id]?.files || 0), 0);
    $('matSubtitle').textContent = `${ctx.courses.length} 门课 · ${total} 个文件 · 点课程查看章节`;
    dlAll.hidden = true;
    exBtn.hidden = true;
    $('matClean').hidden = true;
    fill(box, h('div', { class: 'course-cards' }, ...ctx.courses.map((c) => {
      const m = mats[c.id];
      const latest = m?.modules.flatMap((x) => x.topics).filter((t) => t.modified).sort((a, b) => Date.parse(b.modified) - Date.parse(a.modified))[0];
      const mods = filesFor(c.id, { q: '' });
      const n = mods.reduce((k, x) => k + x.topics.filter((t) => t.kind === 'file').length, 0);
      return h('div', { class: 'course-card' },
        h('div', { class: 'course-card-head' },
          h('span', { class: 'avatar', style: `--cc:${colors[c.id]}` }, initials(c.name)),
          h('span', { class: 'course-card-name' }, c.name)),
        m
          ? h('div', { class: 'course-card-nums' },
            h('span', {}, h('b', {}, m.files), '个文件'),
            h('span', {}, h('b', {}, m.lectures), '份讲义'),
            m.links ? h('span', {}, h('b', {}, m.links), '个链接') : null)
          : h('div', { class: 'course-card-nums' }, '还没读到课件'),
        latest ? h('div', { class: 'course-card-latest', title: latest.title }, `最近更新：${latest.title}（${shortDate(latest.modified)}）`) : null,
        h('div', { class: 'course-card-actions' },
          h('button', { type: 'button', class: 'btn', onClick: () => { ui.course = c.id; saveUi(); render(); } }, '查看章节'),
          h('button', { type: 'button', class: 'btn', disabled: !n || !!exporting, title: '原文件（PDF / PPT…）打成一个 zip，自己留着看', onClick: () => startDownload(c.id, mods) },
            icon(I.download, 15), ui.lectureOnly ? `讲义 zip（${n}）` : `原文件 zip（${n}）`),
          h('button', { type: 'button', class: 'btn', disabled: !n || !!exporting, title: '只要文字：把课件里的文字合成一个文件，上传给 AI 提问用', onClick: () => exportCourse(c.id, mods) }, icon(I.file, 15), '文字版给 AI')));
    })));
    return;
  }

  const c = ctx.courses.find((x) => x.id === ui.course);
  const m = mats[ui.course];
  $('matTitle').textContent = c?.name || '课件库';
  $('matSubtitle').textContent = m
    ? `${m.files} 个文件 · ${m.lectures} 份讲义${m.links ? ` · ${m.links} 个链接` : ''} · ${formatAgo(m.fetchedAt, now)}读取`
    : '还没读到这门课的课件，点"重新读取课件"试试';
  const mods = filesFor(ui.course);
  const fileCount = mods.reduce((k, x) => k + x.topics.filter((t) => t.kind === 'file').length, 0);
  dlAll.hidden = !fileCount;
  dlAll.textContent = ui.lectureOnly ? `讲义原文件 zip（${fileCount}）` : `原文件 zip（${fileCount}）`;
  dlAll.onclick = () => startDownload(ui.course, mods);
  exBtn.hidden = !fileCount;
  exBtn.disabled = !!exporting;
  exBtn.textContent = ui.lectureOnly ? '讲义文字版给 AI' : '文字版给 AI';
  exBtn.title = '只要文字：把课件里的文字合成一个文件，上传给 AI 提问用';
  const cl = $('matClean');
  cl.hidden = store.demo;
  cl.onclick = () => cleanDownloads(ui.course);
  dlAll.disabled = !!exporting;
  dlAll.title = '原文件（PDF / PPT…）打成一个 zip，自己留着看';
  exBtn.onclick = () => exportCourse(ui.course, mods);

  if (!mods.length) {
    fill(box, h('div', { class: 'empty' },
      h('strong', {}, m ? '没有符合条件的课件' : '暂无课件'),
      h('span', {}, ui.lectureOnly ? '关掉"只看讲义"可以看到全部文件。' : '老师可能还没上传，或者课件放在别的地方（比如 Google Drive 链接）。')));
    return;
  }

  fill(box, ...mods.map((mod, i) => {
    const files = mod.topics.filter((t) => t.kind === 'file').length;
    const crumbs = mod.path.slice(0, -1);
    const key = `${ui.course}:${mod.id}`;
    const open = ui.q ? true : moduleOpen.has(key) ? moduleOpen.get(key) : i < 8;
    const det = h('details', { class: 'module', open: open || null },
      h('summary', {},
        h('span', { class: 'chev' }, icon(I.chevron, 16)),
        h('span', { class: 'module-path' },
          crumbs.length ? h('span', { class: 'crumb' }, `${crumbs.join(' / ')} /`) : null,
          h('span', { class: 'leaf' }, mod.path[mod.path.length - 1])),
        h('span', { class: 'module-count' }, `${mod.topics.length} 项`),
        files ? h('button', { type: 'button', class: 'btn small', onClick: (e) => { e.preventDefault(); e.stopPropagation(); startDownload(ui.course, [mod]); } }, icon(I.download, 14), '下载本章') : null),
      ...mod.topics.map((t) => renderFile(t, mod, now)));
    det.addEventListener('toggle', () => { if (!ui.q) moduleOpen.set(key, det.open); });
    return det;
  }));
}

function renderFile(t, mod, now) {
  const isNew = t.modified && now.getTime() - Date.parse(t.modified) < NEW_MS;
  const xc = t.kind === 'link' ? '#0891B2' : EXT_COLOR[t.ext] || '#64748B';
  const label = t.kind === 'link' ? '链接' : t.ext || '文件';
  return h('div', { class: 'file' },
    h('span', { class: 'ext', style: `--xc:${xc}` }, label.slice(0, 4)),
    h('div', { class: 'body' },
      h('a', { class: 'fname', href: t.open, target: '_blank', rel: 'noopener' }, t.title),
      h('div', { class: 'fmeta' },
        t.kind === 'file' && t.filename && t.filename !== t.title ? h('span', {}, t.filename) : null,
        t.modified ? h('span', {}, `更新于 ${shortDate(t.modified)}`) : null,
        isNew ? h('span', { class: 'chip accent' }, '新') : null,
        t.lecture ? h('span', { class: 'chip neutral' }, '讲义') : null)),
    h('div', { class: 'actions' },
      h('a', { class: 'btn ghost icon small', href: t.open, target: '_blank', rel: 'noopener', 'aria-label': `在 Brightspace 打开：${t.title}`, title: '打开' }, icon(I.external, 15)),
      t.kind === 'file' && t.download
        ? h('button', { type: 'button', class: 'btn icon small', 'aria-label': `下载：${t.title}`, title: '下载', onClick: () => startDownload(ui.course, [{ ...mod, topics: [t] }]) }, icon(I.download, 15))
        : null));
}

// ---------------- 今日计划 ----------------
// 一键打开"电脑关着也更新"：登录了账号、还没开的人会在首页看到一次，点一下就好，不用自己去 Brightspace 复制链接
let feedBusy = false;
function renderFeedPrompt() {
  const box = $('feedPrompt');
  const c = state.cloud;
  let off = false;
  try { off = localStorage.getItem('feedPromptOff') === '1'; } catch { /* ignore */ }
  if (store.demo || !c?.token || c.user?.verify?.status !== 'ok' || c.feed?.on || off || !state.data?.courses?.length) { fill(box); return; }
  const dismiss = () => { try { localStorage.setItem('feedPromptOff', '1'); } catch { /* ignore */ } render(); };
  fill(box, h('div', { class: 'feed-prompt' },
    h('div', { class: 'body' }, h('strong', {}, '让手机在电脑关着的时候也能更新'),
      h('span', { class: 'muted' }, '点一下开启：会替你在 Brightspace 的日历设置里打开订阅，之后老师新加的作业、改了的截止时间，电脑关着也会到手机和提醒邮件里。')),
    h('button', { type: 'button', class: 'btn primary', disabled: feedBusy, onClick: async () => {
      feedBusy = true; render();
      const r = await store.findFeed?.();
      feedBusy = false;
      if (r?.ok) { toast(`已开启，读到 ${r.feed?.count ?? 0} 个要交的事项`); render(); return; }
      toast(r?.code === 'NOT_FOUND' ? '没能自动开启，在设置里可以手动贴链接' : `没开成：${r?.error || ''}`);
      openSettings('account');
    } }, feedBusy ? '正在开启…' : '开启'),
    h('button', { type: 'button', class: 'btn', onClick: dismiss }, '不用了')));
}

function renderPlan(byCourse, ctx) {
  const { now, colors, names } = ctx;
  const box = $('planBox');
  if (!state.data) { fill(box); return; }
  const plan = buildPlan(byCourse, now, state.overrides);
  const doneToday = byCourse.filter((it) => isManualDone(it, state.overrides) || (isDone(it, state.overrides) && Math.abs(Date.parse(it.due) - now.getTime()) < 24 * 3600 * 1000)).length;
  const MAX = 6;
  const shown = ui.planOpen ? plan : plan.slice(0, MAX);
  const head = h('div', { class: 'plan-head' },
    h('div', {},
      h('span', { class: 'plan-kicker' }, `${WEEKDAY[now.getDay()]} · 今日计划`),
      h('h2', { class: 'plan-title' }, plan.length ? `今天先做这 ${Math.min(plan.length, MAX)} 件事` : '这几天没有要赶的'),
      h('p', { class: 'plan-sub' }, plan.length
        ? '截止前 3 天开始出现，考试提前 7 天；越急、越重要的越靠前（考试 > 作业 > 讨论）。'
        : `接下来 3 天没有截止事项${doneToday ? `，今天已完成 ${doneToday} 件` : ''}。可以提前看看"之后"的作业，或者休息一下。`)),
    plan.length ? h('div', { class: 'plan-count' }, h('b', {}, String(plan.length)), h('span', {}, '件待办')) : h('span', { class: 'plan-done', 'aria-hidden': 'true' }, icon(I.check, 22)));
  const heroOf = (top, kicker) => heroCard(top, {
    now, kicker, color: colors[top.courseId] || '#888', courseName: names[top.courseId] || '',
    title: top.custom ? h('span', {}, top.title) : top.url ? titleLink(top, ctx) : h('span', {}, top.title),
    onDetail: () => (top.custom ? customDialog(top) : showDetail(top, ctx)),
    onDone: () => setDone(top, true)
  });
  // 大卡片放"最近要交的那一件"：今日计划按紧急 + 重要排，考试 / 展示会提前一周排进来，
  // 但卡片上写的是"现在最该做"，放一个比别的作业晚交的展示会让人以为看错了——所以这里只按截止时间挑
  const next = byCourse.filter((it) => !isDone(it, state.overrides) && Date.parse(it.due) > now.getTime()).sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0];
  const nearest = [...plan, ...(next ? [next] : [])].sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0] || null;
  if (!plan.length) {
    // 这几天没有要赶的：大卡片照样在，放"下一件要交的"，让人知道接下来是什么
    if (!next) { fill(box, h('section', { class: 'plan empty-plan', 'aria-label': '今日计划' }, head)); return; }
    fill(box, h('section', { class: 'plan has-hero', 'aria-label': '今日计划' }, heroOf(next, '不急 · 下一件要交的'),
      h('div', { class: 'plan-next' }, h('span', { class: 'plan-done small', 'aria-hidden': 'true' }, icon(I.check, 14)), h('strong', {}, '这几天没有要赶的'),
        h('span', { class: 'muted' }, `接下来 3 天没有截止事项${doneToday ? `，今天已完成 ${doneToday} 件` : ''}。`))));
    return;
  }
  const top = nearest;
  const inPlan = plan.some((it) => it.id === top.id);
  const hero = heroOf(inPlan ? plan.find((it) => it.id === top.id) : top, inPlan ? undefined : '最近要交的');
  const rest = plan.filter((it) => it.id !== top.id);
  const rows = (ui.planOpen ? rest : rest.slice(0, MAX - 1)).map((it, i) => {
    const cc = colors[it.courseId] || '#888';
    return h('div', { class: 'plan-row' },
      h('span', { class: 'plan-rank', 'aria-hidden': 'true' }, String(i + 2)),
      h('button', { type: 'button', class: 'check', style: `--cc:${cc}`, 'aria-pressed': 'false', 'aria-label': `标记完成：${it.title}`, title: '标记完成', onClick: () => setDone(it, true) }, icon(I.check, 14)),
      h('div', { class: 'body' },
        it.custom ? h('button', { type: 'button', class: 'title link-title', title: '编辑', onClick: () => customDialog(it) }, it.title)
          : it.url ? titleLink(it, ctx) : h('span', { class: 'title' }, it.title),
        h('div', { class: 'meta' }, h('span', { class: 'course-tag', style: `--cc:${cc}` }, names[it.courseId] || ''), h('span', {}, TYPE_LABEL[it.type] || '其他'))),
      h('span', { class: `chip ${it.reason.tone}` }, it.reason.text));
  });
  const more = rest.length > MAX - 1
    ? h('button', { type: 'button', class: 'link-btn plan-more', onClick: () => { ui.planOpen = !ui.planOpen; saveUi(); render(); } }, ui.planOpen ? '收起' : `还有 ${rest.length - (MAX - 1)} 件，全部展开`)
    : null;
  fill(box, h('section', { class: 'plan has-hero', 'aria-label': '今日计划' }, hero,
    rows.length ? h('div', { class: 'plan-next' }, h('strong', {}, '接下来'), h('span', { class: 'muted' }, `今日计划还有 ${rest.length} 件 · 越急、越重要的越靠前`)) : null,
    rows.length ? h('div', { class: 'plan-list' }, ...rows) : null, more));
}

// ---------------- 动态 ----------------
function feedFor(hiddenExtra) {
  const hidden = new Set([...(state.settings?.hiddenCourseIds || []), ...hiddenExtra]);
  const active = new Set(courses().map((c) => c.id));
  return buildFeed(state.data, state.updates, viewSeenAt ?? state.seenAt ?? 0, hidden).filter((e) => active.has(e.courseId));
}

function markFeedSeen() {
  viewSeenAt = state.seenAt || 0;
  store.set({ seenAt: Date.now() });
}

const KIND_ICON = { news: I.chat, 'material-new': I.file, 'material-updated': I.file, 'due-changed': I.clock, 'item-new': I.plus, 'grade-new': I.chart, 'grade-changed': I.chart };

function dayLabel(iso, now) {
  const d = new Date(iso);
  const a = new Date(now); a.setHours(0, 0, 0, 0);
  const b = new Date(d); b.setHours(0, 0, 0, 0);
  const diff = Math.round((a - b) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${WEEKDAY[d.getDay()]}`;
}

function feedDetail(e, now) {
  const d = e.detail || {};
  switch (e.kind) {
    case 'material-new': return `新上传 · ${d.path || ''}`;
    case 'material-updated': return `文件更新了 · ${d.path || ''}`;
    case 'due-changed': return `截止时间从 ${formatDue(d.from, now)} 改到 ${formatDue(d.to, now)}`;
    case 'item-new': return `新${d.typeLabel || '作业'} · ${formatDue(d.due, now)} 截止`;
    case 'grade-new': return d.displayed ? `出分了：${d.displayed}` : '出分了';
    case 'grade-changed': return `成绩从 ${d.from || '—'} 改为 ${d.displayed}`;
    default: return '';
  }
}

function renderUpdates(ctx) {
  const { now, colors, names } = ctx;
  if (viewSeenAt == null) markFeedSeen();
  const q = ui.q.trim().toLowerCase();
  const filter = FEED_FILTERS.find((f) => f.id === ui.feed) || FEED_FILTERS[0];
  const all = feedFor(new Set()).filter((e) => ui.course === 'all' || e.courseId === ui.course);
  const list = all.filter((e) => (!filter.kinds || filter.kinds.includes(e.kind)) && (!q || `${e.title} ${e.text || ''} ${names[e.courseId] || ''}`.toLowerCase().includes(q)));
  const unread = all.filter((e) => e.unread).length;
  $('updSubtitle').textContent = `${ui.course === 'all' ? `全部 ${ctx.courses.length} 门课` : names[ui.course]} · 最近的公告、新课件、截止时间改动和出分${unread ? ` · ${unread} 条新的` : ''}`;
  fill($('updChips'), ...FEED_FILTERS.map((f) => {
    const n = all.filter((e) => !f.kinds || f.kinds.includes(e.kind)).length;
    return h('button', { type: 'button', 'aria-pressed': String(ui.feed === f.id), onClick: () => { ui.feed = f.id; saveUi(); render(); } }, `${f.label}${n ? ` ${n}` : ''}`);
  }));
  const box = $('updList');
  if (!state.data) { fill(box, h('div', { class: 'empty' }, h('strong', {}, '还没有数据'), h('span', {}, '同步一次后这里会显示各门课的公告和变化。'))); return; }
  if (!list.length) {
    fill(box, h('div', { class: 'empty' }, h('strong', {}, '暂时没有动态'),
      h('span', {}, filter.id === 'all' || filter.id === 'news' ? '最近 45 天各门课都没有公告。之后有新课件、截止时间改动、出分也会出现在这里。' : '插件会在每次同步时对比，发现变化就记在这里并提醒你。')));
    return;
  }
  const groups = [];
  for (const e of list) {
    const label = dayLabel(e.at, now);
    if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
    groups[groups.length - 1].items.push(e);
  }
  fill(box, ...groups.map((g) => h('section', {},
    h('div', { class: 'group-head' }, h('h2', {}, g.label), h('span', { class: 'n' }, `${g.items.length} 条`)),
    h('div', { class: 'card-list' }, ...g.items.map((e) => feedRow(e, now, colors, names))))));
}

// ---------------- 公告的中文概括（Chrome 本地 AI） ----------------
let zhState = 'idle'; // idle / working / download（要用户点一下才能下载翻译模型）/ none
let zhProgress = '';
async function runNewsZh({ click = false } = {}) {
  if (store.demo || zhState === 'working' || !state.data?.news?.length) return;
  const todo = pendingNews(state.data.news, state.newsZh || {});
  if (!todo.length) { if (zhState !== 'idle') { zhState = 'idle'; renderZhBar(); } return; }
  const a = await zhAvailability();
  if (a === 'none') { zhState = 'none'; renderZhBar(); return; }
  if (a === 'download' && !click) { zhState = 'download'; renderZhBar(); return; }
  zhState = 'working'; zhProgress = `0 / ${todo.length}`; renderZhBar();
  try {
    const out = await makeNewsZh(todo, { download: click, onProgress: (i, n) => { zhProgress = `${i} / ${n}`; renderZhBar(); } });
    if (Object.keys(out).length) {
      const keep = new Set((state.data.news || []).map((n) => n.id));
      const next = Object.fromEntries(Object.entries({ ...(state.newsZh || {}), ...out }).filter(([id]) => keep.has(id)));
      await store.set({ newsZh: next });
      store.cloudSync?.(); // 传给手机
    }
    zhState = 'idle';
  } catch (e) { console.warn('newsZh', e); zhState = 'none'; }
  renderZhBar();
  render();
}
function renderZhBar() {
  const box = $('zhBar');
  if (!box) return;
  if (zhState === 'working') fill(box, h('div', { class: 'zh-bar' }, h('span', {}, `正在给公告写中文概括 ${zhProgress}`), h('span', { class: 'muted' }, '在这台电脑上用 Chrome 自带的 AI 算，内容不会发出去')));
  else if (zhState === 'download') fill(box, h('div', { class: 'zh-bar' }, h('span', {}, '给每条公告配一段中文概括'), h('span', { class: 'muted' }, '用 Chrome 自带的本地翻译，第一次要下载一个小模型'), h('button', { type: 'button', class: 'btn small primary', onClick: () => runNewsZh({ click: true }) }, '开启')));
  else fill(box);
}

function feedRow(e, now, colors, names) {
  const cc = colors[e.courseId] || '#888';
  const time = new Date(e.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const isNews = e.kind === 'news';
  let textEl = null;
  if (isNews && e.text) {
    const long = e.text.length > 220 || e.text.split('\n').length > 4;
    const p = h('p', { class: `feed-text${long ? ' clamp' : ''}` }, e.text);
    textEl = long
      ? h('div', {}, p, h('button', { type: 'button', class: 'link-btn', onClick: (ev) => { p.classList.toggle('clamp'); ev.currentTarget.textContent = p.classList.contains('clamp') ? '展开全文' : '收起'; } }, '展开全文'))
      : p;
  }
  const z = isNews ? state.newsZh?.[e.id] : null;
  const zhEl = z?.zh ? h('p', { class: 'feed-zh' }, h('b', {}, '中文概括'), h('span', { 'data-no-tr': '' }, z.zh)) : null;
  const link = isNews ? `${BASE_URL}/d2l/home/${e.courseId}` : e.ref;
  return h('div', { class: `feed-row${e.unread ? ' unread' : ''}` },
    h('span', { class: `feed-icon k-${e.kind}`, 'aria-hidden': 'true' }, icon(KIND_ICON[e.kind] || I.chat, 16)),
    h('div', { class: 'body' },
      h('div', { class: 'feed-top' },
        link ? h('a', { class: 'title', href: link, target: '_blank', rel: 'noopener' }, e.title) : h('span', { class: 'title' }, e.title),
        e.pinned ? h('span', { class: 'chip warn' }, '置顶') : null,
        e.unread ? h('span', { class: 'chip accent' }, '新') : null),
      h('div', { class: 'meta' },
        h('span', { class: 'course-tag', style: `--cc:${cc}` }, names[e.courseId] || ''),
        h('span', {}, isNews ? UPDATE_KINDS.news : feedDetail(e, now)),
        e.attachments ? h('span', {}, `${e.attachments} 个附件`) : null,
        h('span', { class: 'feed-time' }, time)),
      textEl, zhEl));
}

// ---------------- 成绩 ----------------
function scoreText(it) {
  if (it.num != null && it.den != null) return `${+it.num.toFixed(2)} / ${+it.den.toFixed(2)}`;
  return it.displayed || '—';
}

function renderGrades(ctx) {
  const { colors, names } = ctx;
  const g = state.data?.grades || {};
  const box = $('grades');
  if (!state.data) { $('grSubtitle').textContent = ''; fill(box, h('div', { class: 'empty' }, h('strong', {}, '还没有数据'), h('span', {}, '同步一次后这里会显示各门课的成绩。'))); return; }
  if (!state.data.grades) { $('grSubtitle').textContent = ''; fill(box, h('div', { class: 'empty' }, h('strong', {}, '还没读取成绩'), h('span', {}, '点右上角"同步"，这一版开始会顺便读取成绩。'))); return; }

  const courseCard = (c) => {
    const cg = g[c.id];
    const fin = cg?.final;
    // 有权重（老师在成绩册里设的 / 你确认的 / 从 syllabus 读到的）就显示加权成绩
    const w = fin ? null : courseWeighted(state, c.id, state.syllabus);
    const wp = w?.result?.pct ?? null;
    const avg = wp ?? averagePct(cg?.items);
    const main = fin ? (fin.pct != null ? `${fin.pct}%` : fin.displayed) : avg != null ? `${avg}%` : '—';
    const tone = gradeTone(fin?.pct ?? avg);
    const latest = cg?.items?.[0];
    return h('button', { type: 'button', class: 'course-card grade-card', onClick: () => { ui.course = c.id; saveUi(); render(); } },
      h('div', { class: 'course-card-head' }, h('span', { class: 'avatar', style: `--cc:${colors[c.id]}` }, initials(c.name)), h('span', { class: 'course-card-name' }, c.name)),
      h('div', { class: 'grade-main' },
        h('b', { class: `grade-num tone-${tone}` }, main),
        h('span', { class: 'muted' }, fin ? '期末成绩（老师已公布）' : wp != null ? (w.mode === 'syllabus' ? '加权成绩（按 syllabus，待确认）' : '加权成绩') : avg != null ? '已出分项目的得分率（没算权重）' : '还没有出分')),
      h('div', { class: 'grade-bar' }, h('span', { class: `tone-bg-${tone}`, style: `width:${Math.max(0, Math.min(100, fin?.pct ?? avg ?? 0))}%` })),
      h('div', { class: 'course-card-nums' }, h('span', {}, h('b', {}, cg?.items?.length || 0), '项已出分'), latest?.date ? h('span', {}, `最近 ${shortDate(latest.date)}`) : null));
  };

  if (ui.course === 'all') {
    $('grTitle').textContent = '成绩';
    $('grSubtitle').textContent = '课程助手会自动找每门课的 syllabus，读出各部分的权重来算加权成绩；点一门课可以核对和修改。没读到权重的课显示的是没算权重的得分率。';
    const recent = [];
    for (const c of ctx.courses) for (const it of g[c.id]?.items || []) recent.push({ ...it, courseId: c.id });
    recent.sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0));
    fill(box,
      gpaPanel(ctx),
      h('div', { class: 'course-cards' }, ...ctx.courses.filter((c) => !c.mine).map(courseCard)),
      h('section', {},
        h('div', { class: 'group-head' }, h('h2', {}, '最近出分'), h('span', { class: 'n' }, `${Math.min(recent.length, 15)} 项`)),
        recent.length
          ? h('div', { class: 'card-list' }, ...recent.slice(0, 15).map((it) => gradeRow(it, colors, names, true)))
          : h('div', { class: 'empty' }, h('span', {}, '还没有出分的项目。'))));
    return;
  }

  const c = ctx.courses.find((x) => x.id === ui.course);
  const cg = g[ui.course];
  const avg = averagePct(cg?.items);
  $('grTitle').textContent = c?.name || '成绩';
  $('grSubtitle').textContent = cg?.final
    ? `期末成绩：${cg.final.displayed || `${cg.final.pct}%`} · ${cg.items.length} 项已出分`
    : `${cg?.items?.length || 0} 项已出分${avg != null ? ` · 得分率 ${avg}%（未算权重，仅供参考）` : ''}`;
  fill(box,
    cg?.final ? null : weightPanel({ state, store, courseId: ui.course, syllabus: state.syllabus, target: ui.target || 90, onTarget: (v) => { ui.target = v; saveUi(); render(); } }),
    h('div', { class: 'grade-actions' }, h('a', { class: 'btn', href: `${BASE_URL}/d2l/lms/grades/my_grades/main.d2l?ou=${ui.course}`, target: '_blank', rel: 'noopener' }, icon(I.external, 15), '在 Brightspace 打开成绩册')),
    cg?.items?.length
      ? h('div', { class: 'card-list' }, ...cg.items.map((it) => gradeRow({ ...it, courseId: ui.course }, colors, names, false, cg.final ? null : categoryPicker({ state, store, courseId: ui.course, syllabus: state.syllabus, item: it }))))
      : h('div', { class: 'empty' }, h('strong', {}, '这门课还没有出分'), h('span', {}, '老师发布成绩后，下一次同步就会出现在这里，并提醒你。')));
}

// 预估 GPA：每门课现在的成绩（老师公布的 > 加权 > 没算权重的得分率）→ 字母 → 绩点，按学分加权
function gpaPanel(ctx) {
  const g = state.data?.grades || {};
  const cfg = state.settings?.gpa || {};
  const list = ctx.courses.filter((c) => !c.mine);
  const rows = list.map((c) => {
    const fin = g[c.id]?.final;
    const pct = fin?.pct ?? courseWeighted(state, c.id, state.syllabus).result?.pct ?? averagePct(g[c.id]?.items);
    return { id: c.id, pct: pct ?? null, displayed: fin?.displayed, credits: cfg.credits?.[c.id] ?? state.syllabus?.[c.id]?.credits ?? 4, off: !!cfg.exclude?.[c.id] };
  });
  const r = computeGpa(rows, cfg.prior);
  if (!r.rows.some((x) => x.letter)) return null;
  const save = async (patch) => {
    const { settings = {} } = await store.get(['settings']);
    const cur = settings.gpa || {};
    await store.setSettings({ gpa: { ...cur, ...patch, credits: { ...(cur.credits || {}), ...(patch.credits || {}) }, exclude: { ...(cur.exclude || {}), ...(patch.exclude || {}) } } });
  };
  const num = (value, attrs, onSave) => {
    const el = h('input', { type: 'number', value: value == null ? '' : String(value), ...attrs });
    el.addEventListener('change', () => onSave(el.value === '' ? null : Number(el.value)));
    return el;
  };
  const fmt = (v) => (v == null ? '—' : v.toFixed(2));
  // 每门课默认计入，可以选不计入（Pass/Fail 的课、不想算的课）
  const incSelect = (c, row, x) => {
    if (!x.letter) return h('span', { class: 'gpa-inc muted' }, '还没成绩');
    const sel = h('select', { class: `cat-pick gpa-inc${row.off ? ' none' : ''}`, 'aria-label': `算进 GPA：${c.name}` }, h('option', { value: '1' }, '计入'), h('option', { value: '0' }, '不计入'));
    sel.value = row.off ? '0' : '1';
    sel.addEventListener('change', () => save({ exclude: { [c.id]: sel.value === '0' } }));
    return sel;
  };
  const open = ui.gpaOpen !== false;
  return h('section', { class: 'gpa-panel' },
    h('div', { class: 'gpa-head' },
      h('div', { class: 'gpa-main' },
        h('h2', {}, r.hasPrior ? '预估累计 GPA' : '预估 GPA（本学期）'),
        h('b', { class: 'grade-num' }, fmt(r.cumulative)),
        h('span', { class: 'muted' }, r.hasPrior ? `本学期 ${fmt(r.term)} · ${r.termCredits} 学分；加上以前的共 ${r.totalCredits} 学分` : `按 ${r.termCredits} 学分算；填上以前的 GPA 和学分可以算累计`)),
      h('div', { class: 'gpa-prior' },
        h('label', {}, '以前的 GPA', num(cfg.prior?.gpa, { min: '0', max: '4', step: '0.001', placeholder: '3.50' }, (v) => save({ prior: { ...(cfg.prior || {}), gpa: v } }))),
        h('label', {}, '已修学分', num(cfg.prior?.credits, { min: '0', max: '300', step: '1', placeholder: '32' }, (v) => save({ prior: { ...(cfg.prior || {}), credits: v } }))))),
    h('button', { type: 'button', class: 'link-btn', 'aria-expanded': String(open), onClick: () => { ui.gpaOpen = !open; saveUi(); render(); } }, open ? '收起每门课的明细' : '看每门课的明细、改学分'),
    open ? h('div', { class: 'gpa-rows' },
      h('div', { class: 'gpa-row gpa-th' }, h('span', { class: 'gpa-name' }, '课程名'), h('span', { class: 'gpa-inc' }, '算进 GPA'), h('span', {}, '目前成绩'), h('span', {}, '等级'), h('span', {}, '绩点'), h('span', {}, '学分')),
      ...list.map((c, i) => {
        const x = r.rows[i];
        return h('div', { class: `gpa-row${x.counted ? '' : ' off'}` },
          h('span', { class: 'gpa-name', 'data-no-tr': '' }, c.name),
          incSelect(c, rows[i], x),
          h('span', {}, rows[i].pct == null ? '—' : `${rows[i].pct}%`),
          h('span', {}, h('b', {}, x.letter || '—')),
          h('span', {}, x.points == null ? '—' : x.points.toFixed(2)),
          num(x.credits, { min: '0', max: '12', step: '0.5', 'aria-label': `学分：${c.name}` }, (v) => save({ credits: { [c.id]: v == null || v < 0 ? 4 : v } })));
      })) : null,
    h('p', { class: 'muted small' }, `只是估算：学期没结束时按目前的成绩算；统一按 ${SCALE.slice(0, 5).map(([m, l]) => `${l} ≥ ${m}`).join('、')}… 换算，各门课的实际分数线和老师最后的调分可能不同。学分默认 4，不算 GPA 的课把学分改成 0。正式 GPA 以 Albert 为准。`));
}

function gradeRow(it, colors, names, showCourse, picker = null) {
  const tone = gradeTone(it.pct);
  return h('div', { class: 'row grade-row' },
    h('div', { class: 'body' },
      h('span', { class: 'title' }, it.name),
      h('div', { class: 'meta' },
        showCourse ? h('span', { class: 'course-tag', style: `--cc:${colors[it.courseId] || '#888'}` }, names[it.courseId] || '') : null,
        it.date ? h('span', {}, `${shortDate(it.date)} 出分`) : null,
        it.feedback ? h('span', { class: 'chip neutral' }, '有评语') : null)),
    h('div', { class: 'grade-score' },
      picker,
      h('b', {}, scoreText(it)),
      it.pct != null ? h('span', { class: `chip ${tone}` }, `${it.pct}%`) : it.displayed && it.num != null ? h('span', { class: 'muted' }, it.displayed) : null));
}

let sylTimer = null;
let histAll = false;

// ---------------- 其他 ----------------
let resyncTimer = null;
function scheduleResync() {
  clearTimeout(resyncTimer);
  resyncTimer = setTimeout(() => doSync(), 1200);
}

async function doSync(opts = {}) {
  state.status = { ...state.status, state: 'syncing' };
  render();
  await store.sync(opts);
}

function exportIcs() {
  const now = new Date();
  const ids = new Set(courses().map((c) => c.id));
  const items = (state.data?.items || []).filter((it) => ids.has(it.courseId) && !isDone(it, state.overrides) && Date.parse(it.due) > now.getTime());
  if (!items.length) { toast('没有未来的待办可以导出'); return; }
  const names = Object.fromEntries((state.data?.courses || []).map((c) => [c.id, c.name]));
  const blob = new Blob([buildIcs(items, names, now)], { type: 'text/calendar;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `brightspace-deadlines-${now.toISOString().slice(0, 10)}.ics` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast(`已导出 ${items.length} 项，打开文件即可导入日历`);
}

async function copyDiagnostics() {
  const report = buildDiagnostics(state, store);
  try {
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
    toast('诊断信息已复制，直接粘贴给我就行');
  } catch {
    toast('复制失败，请再点一次');
  }
}

function setView(v) {
  if (v === 'updates' && ui.view !== 'updates') markFeedSeen();
  if (v !== 'updates') viewSeenAt = null;
  ui.view = v;
  history.replaceState(null, '', `#${v}`);
  saveUi();
  render();
  window.scrollTo({ top: 0 });
}

function openSettings(sectionId) {
  setView('settings');
  if (sectionId) requestAnimationFrame(() => document.getElementById(`set-${sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

async function load() {
  $('brandVer').textContent = /^\d/.test(store.version()) ? `v${store.version()}` : store.version();
  const got = await store.get(KEYS);
  state = {
    data: withCustom(got.data || null, got.settings || {}), status: got.status || {}, overrides: got.overrides || {}, settings: got.settings || {},
    cloud: got.cloud || null, updates: got.updates || [], seenAt: got.seenAt || 0,
    pendingUpdate: got.pendingUpdate || null, syllabus: got.syllabus || {}, newsZh: got.newsZh || {}
  };
  render();
  // 自动找每门课的 syllabus、读权重（读过的不会重复读）
  clearTimeout(sylTimer);
  sylTimer = setTimeout(() => autoReadSyllabi(store, state), 2500);
}

$('tabDeadlines').addEventListener('click', () => setView('deadlines'));
$('tabMaterials').addEventListener('click', () => setView('materials'));
$('tabUpdates').addEventListener('click', () => setView('updates'));
$('tabGrades').addEventListener('click', () => setView('grades'));
$('tabHistory').addEventListener('click', () => setView('history'));
$('accountBtn').addEventListener('click', () => (ui.view === 'settings' ? setView('deadlines') : openSettings('account')));
$('manageCourses').addEventListener('click', () => openSettings('courses'));
$('syncBtn').addEventListener('click', () => doSync());
$('icsBtn').addEventListener('click', exportIcs);
$('addBtn').addEventListener('click', () => customDialog());
$('themeBtn').addEventListener('click', themeMenu);
$('fbBtn').addEventListener('click', () => openFeedback({ state, store, page: ui.view }));
for (const b of document.querySelectorAll('#langMini [data-lang]')) b.addEventListener('click', () => switchLang(b.dataset.lang));
$('matRefresh').addEventListener('click', () => { toast('正在重新读取所有课程的课件…'); doSync({ forceMaterials: true }); });
$('hideDone').addEventListener('change', (e) => { ui.hideDone = e.target.checked; saveUi(); render(); });
$('lectureOnly').addEventListener('change', (e) => { ui.lectureOnly = e.target.checked; saveUi(); render(); });
$('q').addEventListener('input', (e) => { ui.q = e.target.value; render(); });

window.addEventListener('hashchange', () => {
  const v = location.hash.slice(1);
  if (VIEWS.includes(v) && v !== ui.view) setView(v);
});

// 演示模式（直接打开 html）可以用 ?lang=en 预览英文
THEME = store.demo ? applyTheme(new URLSearchParams(location.search).get('theme') || localStorage.getItem('ch_theme')) : await loadTheme();
paintThemeBtn();
const LANG = store.demo ? (setLang(new URLSearchParams(location.search).get('lang') || 'zh'), getLang()) : await loadLang();
for (const b of document.querySelectorAll('#langMini [data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
translatePage(document.body);
store.onChanged((ch) => {
  const nt = ch?.settings?.newValue?.theme;
  if (nt && normTheme(nt) !== THEME) { THEME = applyTheme(nt); paintThemeBtn(); }
  // 在别处（比如另一个标签页）切换了语言：整页重新加载
  if (ch?.settings && (ch.settings.newValue?.lang || 'x') !== (ch.settings.oldValue?.lang || 'x') && ch.settings.newValue?.lang && ch.settings.newValue.lang !== LANG) { location.reload(); return; }
  load().then(() => runNewsZh());
});
store.checkUpdate?.();
store.maybeSync?.();
// 页面一直开着时：切回这个标签页也补一次
document.addEventListener('visibilitychange', () => { if (!document.hidden) store.maybeSync?.(); });
setInterval(() => { if (ui.view !== 'settings') render(); if (!document.hidden) store.cloudPull?.(); }, 60 * 1000);
load().then(() => runNewsZh());
