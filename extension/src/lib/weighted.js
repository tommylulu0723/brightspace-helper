// 每门课"现在的成绩"是怎么来的：手动填的权重 > Brightspace 成绩册自带的权重 > 从 syllabus 读到的权重。
// 纯计算，不碰页面：汇总页、后台同步（传给手机网页）都用这一份。
import { weightedGrade, bsWeighted } from './syllabus.js';
import { averagePct } from './extras.js';

// ---------------- 算这门课的加权成绩 ----------------
/**
 * 返回 { result, mode, cats, assign, confirmed, syl }
 *   mode: 'manual'（你确认 / 改过的权重）| 'bs'（Brightspace 成绩册自带权重）| 'syllabus'（自动读到、待确认）| null
 */
export function courseWeighted(state, courseId, syllabus = {}) {
  const items = state.data?.grades?.[courseId]?.items || [];
  const saved = state.settings?.weights?.[courseId];
  const syl = syllabus[courseId] || null;
  const hints = gradeHints(state, courseId, items);
  // 你只改了某几项的归类、还没确认权重：权重继续跟着 syllabus 走
  const auto = syl?.status === 'found' && syl.cats?.length ? syl.cats : null;
  if (saved?.cats?.length && (saved.confirmed !== false || !auto)) return { mode: 'manual', cats: saved.cats, assign: saved.assign || {}, confirmed: saved.confirmed !== false, syl, hints, result: weightedGrade(saved.cats, items, saved.assign || {}, hints) };
  const bs = bsWeighted(items);
  if (bs && !saved) return { mode: 'bs', cats: null, assign: {}, confirmed: true, syl, hints, result: bs };
  if (auto) {
    // 类别没变（名字一样）时，之前手动改的归类继续有效
    const same = saved?.cats?.length === auto.length && saved.cats.every((c, i) => c.name === auto[i].name);
    const assign = same ? saved.assign || {} : {};
    return { mode: 'syllabus', cats: auto, assign, confirmed: false, syl, hints, result: weightedGrade(auto, items, assign, hints) };
  }
  return { mode: null, cats: null, assign: {}, confirmed: false, syl, hints, result: null };
}

/** 成绩册里的每一项，在 Brightspace 里是作业箱还是测验（按名字对上的才算） */
function gradeHints(state, courseId, items) {
  const key = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
  const kinds = new Map();
  for (const it of state.data?.items || []) {
    if (String(it.courseId) !== String(courseId)) continue;
    const src = it.source || String(it.id || '').split(':')[0];
    if (src === 'dropbox') kinds.set(key(it.title), 'assignment');
    else if (src === 'quiz' && !kinds.has(key(it.title))) kinds.set(key(it.title), 'quiz');
  }
  const out = {};
  for (const g of items) { const k = kinds.get(key(g.name)); if (k) out[g.id] = k; }
  return out;
}

/**
 * 给手机网页用的成绩小结：每门课现在的百分数、是怎么算出来的、学分。
 * src: 'final' 老师公布的总成绩 / 'manual' 你确认过的权重 / 'bs' 成绩册权重 / 'syllabus' syllabus 权重 / 'avg' 没算权重的得分率
 */
export function gradeSummary(state, syllabus = {}) {
  const out = {};
  const g = state.data?.grades || {};
  const cfg = state.settings?.gpa || {};
  for (const c of state.data?.courses || []) {
    const cg = g[c.id];
    const fin = cg?.final;
    const w = fin ? null : courseWeighted(state, c.id, syllabus);
    const wp = w?.result?.pct ?? null;
    const avg = averagePct(cg?.items);
    const pct = fin?.pct ?? wp ?? avg ?? null;
    out[c.id] = {
      pct, displayed: fin?.displayed || '',
      src: fin ? 'final' : wp != null ? w.mode : avg != null ? 'avg' : null,
      coverage: wp != null ? w.result.coverage ?? null : null,
      credits: cfg.credits?.[c.id] ?? syllabus?.[c.id]?.credits ?? 4,
      n: cg?.items?.length || 0
    };
  }
  return out;
}
