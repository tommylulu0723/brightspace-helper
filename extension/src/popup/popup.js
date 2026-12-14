import { termView, termNotice } from '../lib/terms.js';
import { courseColorMap, isDone, formatDue, formatAgo, groupOf } from '../lib/format.js';
import { BASE_URL } from '../lib/api.js';
import { createStore } from '../store.js';
import { buildPlan } from '../lib/plan.js';
import { unreadCount } from '../lib/feed.js';
import { gateState, isBlocking } from '../lib/gate.js';
import { withCustom } from '../lib/custom.js';
import { REQUIRE_LOGIN } from '../config.js';
import { loadLang, loadTheme } from '../lang.js';
import { translatePage, getLang, setLang } from '../lib/i18n.js';

const store = createStore();
const $ = (id) => document.getElementById(id);
const MAX = 6;

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

async function render() {
  const got = await store.get(['data', 'status', 'overrides', 'settings', 'updates', 'seenAt', 'pendingUpdate', 'cloud']);
  const { status = {}, overrides = {}, settings = {}, updates = [], seenAt = 0, pendingUpdate, cloud } = got;
  const data = withCustom(got.data, settings);
  const now = new Date();
  const gate = store.demo ? { state: 'ok' } : gateState({ requireLogin: REQUIRE_LOGIN, cloud, data });
  document.body.classList.toggle('locked', gate.state !== 'ok');
  if (isBlocking(gate.state)) {
    const msg = {
      login: ['请先登录课程助手', '只有注册并通过 Brightspace 姓名校验的同学才能使用。'],
      needBrightspace: ['还差一步：登录 Brightspace', '课程助手要核对一下 Brightspace 上的姓名。'],
      checking: ['正在核对姓名…', '稍等几秒。'],
      mismatch: ['姓名和 Brightspace 不一致', gate.reason || '请联系管理员。'],
      taken: ['这个 Brightspace 账号已经被绑定', '请用之前注册的账号登录，或联系管理员。']
    }[gate.state];
    const btn = h('button', { class: 'btn primary', type: 'button' }, gate.state === 'login' ? '登录 / 注册' : '查看详情');
    btn.addEventListener('click', async () => { await store.openDashboard(''); window.close(); });
    $('gateBox').replaceChildren(h('strong', {}, msg[0]), h('p', {}, msg[1]), btn);
    return;
  }
  const syncing = status.state === 'syncing';

  $('syncBtn').disabled = syncing;
  $('syncIcon').classList.toggle('spin', syncing);
  $('syncText').textContent = syncing ? '正在同步…' : data?.lastSync ? `已同步 · ${formatAgo(data.lastSync, now)}` : '尚未同步';

  const banner = $('banner');
  if (status.state === 'error') {
    const auth = status.error?.code === 'AUTH_REQUIRED';
    banner.className = 'pbanner error';
    banner.replaceChildren(
      h('span', {}, auth ? 'Brightspace 没登录或登录已过期。' : `同步失败：${status.error?.message || ''}`),
      auth ? h('a', { class: 'btn small', href: `${BASE_URL}/d2l/home`, target: '_blank', rel: 'noopener' }, '去登录') : null
    );
    banner.hidden = false;
  } else if (pendingUpdate) {
    banner.className = 'pbanner update';
    const btn = h('button', { class: 'btn small primary', type: 'button' }, '立即更新');
    btn.addEventListener('click', () => { btn.disabled = true; btn.textContent = '正在更新…'; store.applyUpdate(); setTimeout(() => window.close(), 600); });
    banner.replaceChildren(
      h('strong', {}, `检测到更新 ${pendingUpdate.to}（当前 ${pendingUpdate.from}）`),
      pendingUpdate.notes?.length ? h('ul', { class: 'up-notes' }, ...((getLang() === 'en' && pendingUpdate.notesEn) || pendingUpdate.notes).slice(0, 3).map((x) => h('li', {}, x))) : null,
      btn);
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }

  const hiddenSet = new Set(settings.hiddenCourseIds || []);
  const view = termView(data, 'auto', settings.hiddenCourseIds, now);
  const visible = new Set(view.courses.map(c => c.id));
  for (const c of data?.courses || []) if (!visible.has(c.id)) hiddenSet.add(c.id);
  // 过了截止时间但查不到状态的不放这里（汇总页里有单独的"待确认"分组）
  const items = (data?.items || []).filter((it) => visible.has(it.courseId) && !isDone(it, overrides) && groupOf(it, now, false) !== 'unverified');
  const overdue = items.filter((it) => Date.parse(it.due) < now.getTime());
  const soon = items.filter((it) => {
    const d = Date.parse(it.due) - now.getTime();
    return d >= 0 && d <= 48 * 3600 * 1000;
  });

  $('summary').replaceChildren(
    h('div', { class: 'pill danger' }, h('b', {}, data ? overdue.length : '–'), h('span', {}, '已逾期')),
    h('div', { class: 'pill warn' }, h('b', {}, data ? soon.length : '–'), h('span', {}, '48 小时内')),
    h('div', { class: 'pill' }, h('b', {}, data ? items.length : '–'), h('span', {}, '未完成'))
  );

  const colors = courseColorMap(data?.courses || [], settings.courseColors);
  const names = Object.fromEntries((data?.courses || []).map((c) => [c.id, c.name]));
  // 优先显示今日计划；计划是空的就显示最近要到期的
  const plan = buildPlan(items, now, overrides);
  const next = plan.length ? plan.slice(0, MAX) : items.filter((it) => Date.parse(it.due) >= now.getTime()).slice(0, MAX);
  $('listTitle').textContent = plan.length ? `今日计划 · ${plan.length} 件` : '接下来';
  $('listTitle').hidden = !data || !next.length;
  const unread = data ? unreadCount(data, updates, seenAt, hiddenSet) : 0;
  $('updatesBtn').hidden = !unread;
  $('updatesBtn').textContent = `${unread} 条新动态：公告、新课件、截止时间改动、出分 →`;
  const list = $('list');
  if (!data) {
    list.replaceChildren(h('li', { class: 'empty' }, syncing ? '正在第一次同步…' : '还没有数据，先登录 Brightspace 再同步。'));
  } else if (!next.length) {
    list.replaceChildren(h('li', { class: 'empty' }, termNotice(view, getLang() === 'en') || '没有待办，休息一下。'));
  } else {
    list.replaceChildren(
      ...next.map((it) => {
        const g = groupOf(it, now, false);
        const tone = it.reason ? it.reason.tone : g === 'overdue' ? 'danger' : g === 'today' || g === 'tomorrow' ? 'warn' : 'neutral';
        return h('li', {},
          h('a', { href: it.url || `${BASE_URL}/d2l/home/${it.courseId}`, target: '_blank', rel: 'noopener' },
            h('span', { class: 'bar', style: `background:${colors[it.courseId] || 'var(--muted)'}` }),
            h('span', { class: 'body' }, h('span', { class: 't' }, it.title), h('span', { class: 'c' }, names[it.courseId] || '')),
            h('span', { class: `chip ${tone}` }, it.reason ? it.reason.text : formatDue(it.due, now))));
      })
    );
    fitList(list, plan.length ? plan.length : items.filter((it) => Date.parse(it.due) >= now.getTime()).length);
  }
}

// 弹窗最高 600px：放不下就少显示几项（底下注明还有几件），保证一页看完、不出滚动条
const POPUP_MAX = 590;
function fitList(list, total) {
  let more = null;
  const rows = () => [...list.children].filter((li) => li !== more);
  const note = () => {
    const left = total - rows().length;
    if (left <= 0) { more?.remove(); more = null; return; }
    if (!more) { more = h('li', { class: 'more' }); list.append(more); }
    more.textContent = `还有 ${left} 件，在完整汇总里`;
  };
  note();
  while (document.body.offsetHeight > POPUP_MAX && rows().length > 1) { rows().pop().remove(); note(); }
}

$('syncBtn').addEventListener('click', async () => {
  $('syncBtn').disabled = true;
  $('syncIcon').classList.add('spin');
  await store.sync();
  render();
});
$('openBtn').addEventListener('click', async () => {
  await store.openDashboard('deadlines');
  window.close();
});
$('updatesBtn').addEventListener('click', async () => {
  await store.openDashboard('updates');
  window.close();
});
$('matBtn').addEventListener('click', async () => {
  await store.openDashboard('materials');
  window.close();
});

if (!store.demo) { await loadLang(); await loadTheme(); } else setLang(new URLSearchParams(location.search).get('lang') || 'zh');
translatePage(document.body);
store.onChanged(render);
render();
store.checkUpdate?.();
store.maybeSync?.();
