// 预估 GPA：每门课的百分数 → 字母等级 → 绩点，按学分加权。
// 用的是最常见的一套分数线和 NYU 的绩点表；各门课实际分数线可能不同，正式 GPA 以 Albert 为准。
export const SCALE = [
  [93, 'A', 4.0], [90, 'A-', 3.667], [87, 'B+', 3.333], [83, 'B', 3.0], [80, 'B-', 2.667],
  [77, 'C+', 2.333], [73, 'C', 2.0], [70, 'C-', 1.667], [67, 'D+', 1.333], [60, 'D', 1.0], [-Infinity, 'F', 0]
];
const POINTS = Object.fromEntries(SCALE.map(([, l, p]) => [l, p]));

/** 百分数 → { letter, points }；89.5 算 90（常见的四舍五入） */
export function letterFor(pct) {
  if (pct == null || !Number.isFinite(pct)) return null;
  const v = Math.round(pct);
  const [, letter, points] = SCALE.find(([min]) => v >= min);
  return { letter, points };
}

/** 老师直接公布的字母成绩（"A-"、"B+ "）→ 绩点；不是字母就返回 null */
export function letterPoints(displayed) {
  const m = /^\s*([A-DF][+-]?)\s*$/i.exec(String(displayed || ''));
  const l = m ? m[1].toUpperCase() : '';
  return l in POINTS ? { letter: l, points: POINTS[l] } : null;
}

/**
 * rows: [{ id, pct, displayed, credits, off }]（off 或 credits 为 0 = 不计入）
 * prior: { gpa, credits }（以前学期的，可选）
 * 返回 { rows: [{ id, letter, points, credits, counted }], term, termCredits, cumulative, totalCredits }
 */
export function computeGpa(rows, prior = null) {
  let q = 0, c = 0;
  const out = rows.map((r) => {
    const g = letterPoints(r.displayed) || letterFor(r.pct);
    const credits = Number.isFinite(Number(r.credits)) && Number(r.credits) >= 0 ? Number(r.credits) : 4;
    const counted = !!g && credits > 0 && !r.off;
    if (counted) { q += g.points * credits; c += credits; }
    return { id: r.id, letter: g?.letter || null, points: g?.points ?? null, credits, counted };
  });
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const term = c ? r3(q / c) : null;
  const pg = Number(prior?.gpa), pc = Number(prior?.credits);
  const hasPrior = pg >= 0 && pg <= 4 && pc > 0;
  const total = c + (hasPrior ? pc : 0);
  const cumulative = total ? r3((q + (hasPrior ? pg * pc : 0)) / total) : null;
  return { rows: out, term, termCredits: c, cumulative: hasPrior ? cumulative : term, totalCredits: total, hasPrior };
}
