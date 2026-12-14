// 学期是查看范围，不修改订课设置。电脑、弹窗和手机版使用同一套规则。
// NYU New York 通用校历：开课首日、期末考试最后一天（短学期用结课日）。
// https://bulletins.nyu.edu/nyu/academic-calendar/  日期按纽约当地 YYYYMMDD。
const CALENDAR = {
  '2026-FA': [20260902, 20261222],
  '2027-JA': [20270104, 20270115],
  '2027-SP': [20270119, 20270512],
  '2027-SU': [20270517, 20270811]
};
// 未列出的年份：用相近的 Brightspace 日期，缺少数据时仅估算。

const SEASONS = {
  JA: ['January', '冬季', 104, 115],
  SP: ['Spring', '春季', 120, 512],
  SU: ['Summer', '夏季', 517, 811],
  FA: ['Fall', '秋季', 902, 1222]
};
const aliases = { JANUARY: 'JA', JAN: 'JA', JT: 'JA', WI: 'JA', WINTER: 'JA', SPRING: 'SP', SUMMER: 'SU', FALL: 'FA', AUTUMN: 'FA' };
const ny = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
export function nyDay(value) {
  if (!value) return 0;
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)) return Number(value.replaceAll('-', ''));
  const d = new Date(value);
  if (!Number.isFinite(+d)) return 0;
  const [m, date, y] = ny.format(d).split('/');
  return Number(y + m + date);
}

export function termKey(c) {
  if (c.mine || c.id === '__mine') return '';
  // NYU 的课程代码如 FA26_TCSM1-UC_1080_1_004_CRSE。下划线也是分隔符。
  for (const raw of [c.code, c.name]) {
    const s = String(raw || '').toUpperCase();
    const match = s.match(/(?:^|[^A-Z0-9])(FA|SP|SU|JA|JT|WI)[ _-]?((?:20)?\d{2})(?![A-Z0-9])/)
      || s.match(/(?:^|[^A-Z])(FALL|AUTUMN|SPRING|SUMMER|JANUARY|JAN|WINTER)(?: TERM)?[ _-]*(20\d\d)(?!\d)/);
    const rev = s.match(/(?:^|\D)(20\d\d)[ _-]*(FALL|AUTUMN|SPRING|SUMMER|JANUARY|JAN|WINTER)(?![A-Z])/);
    if (match || rev) {
      const season = match ? match[1] : rev[2];
      return '20' + (match ? match[2] : rev[1]).slice(-2) + '-' + (aliases[season] || season);
    }
  }
  const start = nyDay(c.start), end = nyDay(c.end);
  if (!start && !end) return '';
  // 长期开放的项目站点没有明确的学期。
  if (start && end && Date.parse(c.end) - Date.parse(c.start) > 220 * 86400e3) return '';
  // 没有课程代码时，春季课可能在上一年十二月就开放。
  if (start && end && start % 10000 >= 1201 && end % 10000 >= 401 && end % 10000 <= 531)
    return Math.floor(end / 10000) + '-SP';
  const date = start || end, md = date % 10000;
  const season = end && end % 10000 <= 131 && end % 10000 >= 101 && (!start || start % 10000 <= 131)
    ? 'JA' : md < (start ? 515 : 601) ? 'SP' : md < (start ? 820 : 901) ? 'SU' : 'FA';
  return Math.floor(date / 10000) + '-' + season;
}

// 用日历日做偏移，跨年、夏令时或人在境外都不会多算/少算一天。
function offset(date, days) {
  const d = new Date(Date.UTC(Math.floor(date / 10000), Math.floor(date / 100) % 100 - 1, date % 100 + days));
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

export function termBounds(key, course = {}) {
  if (CALENDAR[key]) return CALENDAR[key];
  const [year, season] = key.split('-');
  const [, , start, end] = SEASONS[season];
  let first = year * 10000 + start;
  const last = year * 10000 + end;
  if (season === 'SP') {
    // 没有可靠日期时，估算为一月第三个周一的次日。
    first = year * 10000 + 116 + (8 - new Date(Date.UTC(+year, 0, 15)).getUTCDay()) % 7;
  }
  const from = nyDay(course.start), to = nyDay(course.end);
  // 站点可能提前几个月开放，或结课很久才关闭。
  return [
    from >= offset(first, -14) && from <= offset(first, 14) ? from : first,
    to >= offset(last, -14) && to <= offset(last, 14) ? to : last
  ];
}

export function termLabel(key, en = false) {
  const [year, season] = key.split('-');
  return year + ' ' + SEASONS[season][en ? 0 : 1];
}

export function termView(data, selection = 'auto', hiddenIds = [], now = new Date()) {
  const hidden = new Set(hiddenIds);
  const courses = (data?.courses || []).filter(c => !c.hidden && !hidden.has(c.id));
  const details = new Map((data?.allCourses || []).map(c => [c.id, c]));
  const today = nyDay(now);
  const groups = new Map(), keys = new Map();
  for (const course of courses) {
    const c = { ...details.get(course.id), ...course };
    const key = termKey(c);
    if (!key) continue;
    keys.set(c.id, key);
    const [first, last] = termBounds(key, c);
    if (!groups.has(key)) groups.set(key, { key, first, end: 0 });
    const group = groups.get(key);
    if (c.archived) continue;
    group.first = Math.min(group.first, first);
    group.end = Math.max(group.end, last);
  }
  const terms = [...groups.values()].sort((a, b) => b.first - a.first);
  // 只考虑用户实际选修的学期。假如预览周与在读学期的考试冲突，先保留在读学期。
  const live = terms.filter(g => g.end >= today);
  const current = live.find(g => g.first <= today);
  const next = live.at(-1);
  const switchDay = next && offset(next.first, -7);
  const auto = (current || (next && switchDay <= today ? next : null))?.key || '';
  const mode = selection === 'all' || groups.has(selection) ? selection : 'auto';
  const key = mode === 'auto' ? auto : mode;
  const visible = courses.filter(c => key === 'all' || c.mine || c.id === '__mine' ||
    (keys.has(c.id) ? keys.get(c.id) === key : mode === 'auto'));
  return {
    courses: visible, terms: terms.map(g => g.key), mode, auto,
    next: next?.key, switchDay,
    waiting: mode === 'auto' && !auto && !!data?.lastSync && (terms.length > 0 || !courses.some(c => !c.mine)),
    archived: mode !== 'auto' && mode !== 'all' && !groups.get(mode)?.end
  };
}

// 同一个原生选择器，保留键盘操作、手机系统菜单和刷新时的焦点。
export function renderTermPicker(select, view, en) {
  const auto = en ? 'Auto' : '自动';
  const options = [
    ['auto', view.auto ? auto + ' · ' + termLabel(view.auto, en) : auto],
    ...view.terms.map(key => [key, termLabel(key, en)]),
    ['all', en ? 'All semesters' : '全部学期']
  ];
  select.setAttribute('aria-label', en ? 'Semester' : '选择学期');
  const signature = JSON.stringify(options);
  if (select.dataset.options !== signature) {
    select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    select.dataset.options = signature;
  }
  select.value = view.mode;
}

export function termNotice(view, en) {
  if (view.waiting && view.next) {
    const date = String(view.switchDay);
    const label = termLabel(view.next, en);
    return en ? label + ' will appear on ' + date.slice(0, 4) + '-' + date.slice(4, 6) + '-' + date.slice(6) + ' (New York time). You can preview it now.'
      : '纽约时间 ' + Number(date.slice(4, 6)) + ' 月 ' + Number(date.slice(6)) + ' 日自动切换到 ' + label + '。也可以现在手动查看。';
  }
  if (view.waiting) return en ? 'Waiting for Brightspace. Courses appear from one week before classes start, once synced.' : '正在等待 Brightspace 更新。开课前一周起，同步到的新课程会自动显示。';
  if (view.archived) return en ? 'Saved semester · See History for past submissions on desktop.' : '已归档学期 · 往期提交记录可在电脑端「记录」中查看。';
  return '';
}
