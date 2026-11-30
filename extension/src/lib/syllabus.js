// Syllabus 权重 → 加权成绩。全部是纯函数：
//   1. syllabusCandidates：在课件里找像 syllabus 的文件
//   2. parseWeights：从 syllabus 的文字里读出"Homework 30% / Midterm 25% / …"
//   3. matchItems：把成绩册里的每一项归到某个类别
//   4. weightedGrade / neededFor：算当前加权成绩、达到目标还需要多少
//   5. bsWeighted：老师在 Brightspace 成绩册里设了权重时，直接用它的

const norm = (s) => String(s || '')
  .replace(/[  -​　]/g, ' ')
  .replace(/％/g, '%')
  .replace(/[‐‑‒–—―]/g, '-')
  .replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

// ---------------- 1. 找 syllabus 文件 ----------------
const SYL_STRONG = /syllab|教学大纲|课程大纲|大纲/i;
const SYL_WEAK = /course\s*(outline|information|info|overview|guide|policies|policy|description)|grading\s*(policy|breakdown|scheme)|class\s*policies|getting\s*started|start\s*here|welcome|课程(介绍|信息|说明)/i;
const READABLE = new Set(['pdf', 'docx', 'html', 'htm', 'txt', 'md']);

/** materials: { modules: [{ path: [...], topics: [...] }] } → 按可能性排好的候选文件（最多 max 个） */
export function syllabusCandidates(materials, max = 6) {
  const out = [];
  const mods = materials?.modules || [];
  for (const m of mods) {
    const pathText = (m.path || []).join(' / ');
    for (const t of m.topics || []) {
      const own = `${t.title || ''} ${t.filename || ''}`;
      let score = 0;
      if (SYL_STRONG.test(own)) score = 100;
      else if (SYL_STRONG.test(pathText)) score = 60;
      else if (SYL_WEAK.test(own)) score = 40;
      else if (SYL_WEAK.test(pathText)) score = 15;
      if (!score) continue;
      const readable = t.kind === 'file' && READABLE.has(t.ext);
      if (t.kind === 'file' && !readable) score -= 30; // pptx / doc 等读不了，但可以告诉用户"在这"
      if (t.kind === 'link') score -= 20;
      if (t.ext === 'pdf' || t.ext === 'docx') score += 5;
      out.push({ id: t.id, title: t.title, filename: t.filename || '', ext: t.ext || '', kind: t.kind, open: t.open, download: t.download, readable, strong: SYL_STRONG.test(own) || SYL_STRONG.test(pathText), score });
    }
  }
  // 名字上看不出来：老师常把 syllabus 放在第一个章节里，前几个能读的文档也看一眼
  if (!out.some((c) => c.readable)) {
    let extra = 0;
    for (const m of mods.slice(0, 2)) {
      for (const t of m.topics || []) {
        if (extra >= 3 || t.kind !== 'file' || !READABLE.has(t.ext) || out.some((c) => c.id === t.id)) continue;
        out.push({ id: t.id, title: t.title, filename: t.filename || '', ext: t.ext || '', kind: t.kind, open: t.open, download: t.download, readable: true, strong: false, score: 5 - extra });
        extra++;
      }
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, max);
}

/** 说明文字（HTML 或纯文本）里的外部链接，去重，最多 max 个；Brightspace 自己的链接不算 */
export function linksIn(html, { base = 'https://brightspace.nyu.edu', max = 4 } = {}) {
  const out = [];
  const add = (raw) => {
    const u = String(raw || '').replace(/&amp;/g, '&').replace(/[)\].,;'"]+$/, '').trim();
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(u) || u.startsWith(`${base}/`) || out.includes(u)) return;
    if (/\.(png|jpe?g|gif|svg|css|js|mp4|zip)(\?|$)/i.test(u) || /zoom\.us|youtube\.com|youtu\.be|mailto:/i.test(u)) return;
    out.push(u);
  };
  const s = String(html || '');
  for (const m of s.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) add(m[1]);
  for (const m of s.replace(/<[^>]+>/g, ' ').matchAll(/https?:\/\/[^\s<>"']+/gi)) add(m[0]);
  return out.slice(0, max);
}

// ---------------- 2. 从文字里读权重 ----------------
const GRADING_RE = /grading|grade\s*(breakdown|distribution|composition|components?|calculation|weights?)|evaluation|assessment|course\s*requirements?|how\s*(you|your grade)|final\s*grade|weight|成绩(构成|组成|评定|比例)|评分|考核/i;
const KNOWN_RE = /home\s*work|\bhw\b|assignment|problem\s*set|quiz|exam|mid-?\s*term|final|project|participation|attendance|lab|paper|essay|presentation|discussion|reflection|journal|report|test|portfolio|case|reading|作业|考试|测验|期中|期末|出勤|参与|项目|论文|展示/i;
const TOTAL_RE = /^(total|sum|overall|合计|总计|总分)\b/i;

function cleanLabel(s) {
  let t = String(s || '')
    .replace(/\([^)]*\)/g, ' ')                       // 括号里的补充说明
    .replace(/(\s*\d+(?:\.\d+)?\s*%\s*(?:or|\/|either)?)+\s*$/i, ' ')   // "Midterm: 20% or" → "Midterm:"
    .replace(/\s+(either|or)\s*$/i, ' ')
    .replace(/^[\s•·●○▪■□◦*\-–>|]+/, '')
    .replace(/^(\(?\d{1,2}[.)]|[a-z][.)]|[ivx]{1,4}[.)])\s+/i, '')
    .replace(/\s*(?:[:=|\-.…·_]|\.{2,})+\s*$/, '')
    .replace(/(\s+(is|are|will be|worth|counts?( for)?|count( for)?|accounts? for|makes? up|comprises?|constitutes?|equals?|represents?|=))+\s*$/i, '')
    .replace(/^.*[:.;]\s+(?=\S)/, '')                 // "Your final grade: Homework" → "Homework"
    .replace(/,\s*(which|that|and they)\b.*$/i, '')
    .replace(/^there\s+(will be|are|is)\s+/i, '')
    .replace(/^(the|a|an|each|all|your|one|two|three|four|five)\s+/i, '')
    .replace(/^(of\s+(the|your)\s+(final\s+|course\s+|total\s+|overall\s+)?grade)\b[\s:,-]*/i, '')
    .replace(/\s*(?:[:=|\-.…·_])+\s*$/, '')
    .replace(/[|\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > 70) t = '';
  return /[a-z一-鿿]/i.test(t) ? t : '';
}

/** 一行里的"名称 + 数字"：unit 是 '%' 或 'pts' */
function pairsOf(lines, unit) {
  const re = unit === '%'
    ? /(\d{1,3}(?:\.\d+)?)\s*(?:%|percent\b)/gi
    : /(\d{1,4}(?:\.\d+)?)\s*(?:points?|pts?)\b/gi;
  const out = [];
  lines.forEach((line, li) => {
    const hits = [];
    for (const m of line.matchAll(re)) {
      const before = line.slice(0, m.index);
      const after = line.slice(m.index + m[0].length);
      const val = Number(m[1]);
      // 等级线（90-100%、93% - 96%、≥90%）、"每次 5%"、"4 x 5%"：不是类别权重
      if (/\d\s*(?:-|to)\s*$/i.test(before) || /^\s*(?:-|to\b)\s*\d/i.test(after)) continue;
      if (/(?:[x×*@]|[<>≥≤]=?|above|below|least|over|under)\s*$/i.test(before)) continue;
      if (/^\s*(?:each|apiece|per\b|\/|or\s+(?:above|higher|below|more|less))/i.test(after)) continue;
      if (unit === '%' && (val <= 0 || val > 100)) continue;
      if (unit === 'pts' && val <= 0) continue;
      hits.push({ val, before, after });
    }
    // "Midterm: 20% or 25%"：同一类给了两种权重，合成一项，另一个数记在 alt 里
    for (let i = hits.length - 1; i > 0; i--) {
      const between = hits[i].before.slice(line.length - hits[i - 1].after.length);
      if (/^\s*(or|\/)\s*$/i.test(between)) { hits[i - 1] = { ...hits[i - 1], after: hits[i].after, alt: [...(hits[i].alt || []), hits[i].val] }; hits.splice(i, 1); }
    }
    if (!hits.length) return;
    // 一行里写了好几项（"Problem Sets 30%, Quizzes 15%, Midterm 25%"）：每个数字配它前面（或后面）那一段
    if (hits.length > 1) {
      const seg = (i, side) => {
        const h = hits[i];
        if (side === 'before') { const prev = hits[i - 1]; return prev ? h.before.slice(line.length - prev.after.length) : h.before; }
        const next = hits[i + 1];
        return next ? h.after.slice(0, h.after.length - next.after.length).replace(re, ' ') : h.after;
      };
      const trim = (t) => cleanLabel(String(t).replace(/^[\s,;、，；/&]+(and\s+)?/i, '').replace(/[\s,;、，；/&]+(and)?\s*$/i, ''));
      const sides = ['before', 'after'].map((side) => hits.map((_, i) => trim(seg(i, side)))).filter((ls) => ls.every(Boolean));
      const known = (ls) => ls.filter((l) => KNOWN_RE.test(l)).length;
      const labels = sides.sort((x, y) => known(y) - known(x))[0];
      if (labels) { labels.forEach((label, i) => out.push({ label, val: hits[i].val, alt: hits[i].alt, line: li, total: TOTAL_RE.test(label) })); return; }
    }
    const h = hits[0];
    let label = cleanLabel(h.before) || cleanLabel(h.after.replace(re, ' '));
    // 表格被拆成两行：名称在上一行（或下一行）
    if (!label) {
      const prev = lines[li - 1] || '';
      const next = lines[li + 1] || '';
      if (prev && !re.test(prev)) label = cleanLabel(prev);
      re.lastIndex = 0;
      if (!label && next && !re.test(next)) label = cleanLabel(next);
      re.lastIndex = 0;
    }
    if (!label) return;
    out.push({ label, val: h.val, alt: h.alt, line: li, total: TOTAL_RE.test(label) });
  });
  return out;
}

// 像半句话的"名称"（评分标准里的 "clarity of the answer and the logic 25%"）：不是成绩类别
const FRAGMENT_RE = /^[a-z].*\s.*\s|[,;]|\b(the|and|of|to|a|an|or|with|in|is|are)$/;
const RUBRIC_RE = /rubric|criteria|criterion|will be (graded|evaluated|assessed) (on|based)|评分标准/i;

/** 有的类别给了两种权重（alt）：找一组加起来能过 okSum 的取法，返回每项用的数；找不到返回 null */
function pickVals(win, ok) {
  const alts = win.map((p, i) => (p.alt?.length ? i : -1)).filter((i) => i >= 0).slice(0, 5);
  const base = win.map((p) => p.val);
  const opts = (i) => [win[i].val, ...win[i].alt];
  // 先试"都取较大的"（最常见：考得好的那门占比高），再试其他组合
  const combos = [[]];
  for (const i of alts) { const next = []; for (const c of combos) for (const v of opts(i).sort((x, y) => y - x)) next.push([...c, v]); combos.splice(0, combos.length, ...next); }
  for (const c of combos) {
    const vals = [...base];
    alts.forEach((i, k) => { vals[i] = c[k]; });
    if (ok(vals.reduce((a, v) => a + v, 0))) return vals;
  }
  return null;
}

function bestWindow(pairs, lines, okSum, bonus = 0) {
  const list = pairs.filter((p) => !p.total);
  let best = null;
  for (let i = 0; i < list.length; i++) {
    for (let j = i; j < list.length && j - i < 16; j++) {
      if (j > i && list[j].line - list[j - 1].line > 8) break;
      const n = j - i + 1;
      if (n < 2) continue;
      const slice = list.slice(i, j + 1);
      const vals = pickVals(slice, (sum) => okSum(sum, list[i].line, list[j].line));
      if (!vals) continue;
      const win = slice.map((p, k) => ({ ...p, val: vals[k], alt: p.alt?.length ? [p.val, ...p.alt].filter((v) => v !== vals[k]) : undefined }));
      const sum = vals.reduce((a, v) => a + v, 0);
      const names = new Set(win.map((p) => p.label.toLowerCase()));
      if (names.size < n) continue; // 同一个名称出现两次：多半不是一张权重表
      const head = lines.slice(Math.max(0, list[i].line - 8), list[i].line + 1).join(' ');
      const known = win.filter((p) => KNOWN_RE.test(p.label)).length;
      const frag = win.filter((p) => FRAGMENT_RE.test(p.label)).length;
      const heading = GRADING_RE.test(head);
      const score = bonus + (heading ? 10 : 0) + known * 2 + n * 2 - frag * 3 - (RUBRIC_RE.test(head) ? 8 : 0) - (list[j].line - list[i].line) / 20;
      if (!best || score > best.score) best = { score, items: win, sum, known, heading, frag };
    }
  }
  return best;
}

/**
 * 表格里每行只写数字、百分号在表头的写法：
 *   Assessment Overview   % of total grade (100%)   Aligns with …
 *   MIDTERM EXAM          25                        1, 2
 *   TOTAL                 100
 * pick = 'first' | 'last'：一行末尾有好几个数字时，哪个是权重
 */
function bareRows(lines, pick) {
  const out = [];
  lines.forEach((line, li) => {
    const m = /^(.*?[A-Za-z\u4e00-\u9fff)\]:.]) *[\s|]((?:\d{1,3}(?:\.\d+)?\s*%?(?:\s*[,&]\s*|\s+|$))+)$/.exec(line);
    if (!m) return;
    // "25 1, 2" → ["25", "1,2"]；带逗号的是别的列（对应的教学目标之类）
    const toks = [];
    for (const t of m[2].trim().split(/\s+/)) { if (toks.length && /[,&]$/.test(toks[toks.length - 1])) toks[toks.length - 1] += t; else toks.push(t); }
    const pure = toks.map((t, i) => ({ t, i })).filter((x) => /^\d{1,3}(\.\d+)?%?$/.test(x.t));
    if (!pure.length) return;
    const chosen = pick === 'first' ? pure[0] : pure[pure.length - 1];
    const val = parseFloat(chosen.t);
    if (!(val > 0) || val > 100) return;
    // 权重前面的数字是名称的一部分（"Essay 1   20"）
    const raw = `${m[1]} ${toks.slice(0, chosen.i).join(' ')}`;
    const label = cleanLabel(raw);
    if (!label || /^(or|either|and)$/i.test(label)) return;
    const am = /(\d{1,3}(?:\.\d+)?)\s*%?\s*(?:or|\/)\s*$/i.exec(raw);
    out.push({ label, val, alt: am ? [parseFloat(am[1])] : undefined, line: li, total: TOTAL_RE.test(label) });
  });
  return out;
}

const TABLE_HEAD_RE = /%|percent|weight|\bpoints?\b|\bpts\b|of (the |your )?(total|final|course) grade|占比|权重|比例|分值/i;

/**
 * 返回 { cats: [{ name, weight }], kind: 'percent' | 'table' | 'points', total, score } 或 null
 * 只认"加起来正好是 100%"（或一组分数）的一段，避免把迟交扣分、等级线、评分标准当成权重；
 * 一份文件里有好几段都像时，挑最像成绩构成的那段。
 */
export function parseWeights(text) {
  const lines = norm(text).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim());
  const cands = [];
  const pct = bestWindow(pairsOf(lines, '%'), lines, (s) => Math.abs(s - 100) <= 0.6);
  if (pct) cands.push({ kind: 'percent', ...pct });
  for (const pick of ['first', 'last']) {
    const rows = bareRows(lines, pick);
    const totals = rows.filter((r) => r.total);
    const rowLines = new Set(rows.map((r) => r.line));
    const ok = (s, first, last) => {
      if (Math.abs(s - 100) > 0.6) return false;
      const totalRow = totals.some((t) => t.line > last && t.line - last <= 4 && Math.abs(t.val - s) <= 0.6);
      // 表头要在这张表的上面，而且不能是表里的另一行（不然会把第一行当成表头，少读一类）
      const header = TABLE_HEAD_RE.test(lines.slice(Math.max(0, first - 8), first).filter((_, k) => !rowLines.has(Math.max(0, first - 8) + k)).join(' '));
      return totalRow || header;
    };
    const t = bestWindow(rows, lines, ok, 4);
    if (t) cands.push({ kind: 'table', ...t });
  }
  // 按分数给的（Midterm 100 points …）：要有"总分"对得上，或者加起来是个整数
  const ptsPairs = pairsOf(lines, 'pts');
  const ptTotals = new Set(ptsPairs.filter((p) => p.total).map((p) => p.val));
  const pts = bestWindow(ptsPairs, lines, (s) => ptTotals.has(s) || [100, 200, 300, 400, 500, 1000].includes(s));
  if (pts && pts.known >= 2 && pts.items.length >= 3) cands.push({ kind: 'points', ...pts, score: pts.score - 2 });
  // 至少要有一个认识的类别名（exam / assignment / project …），或者上面有"Grading"之类的标题，而且不能大半是半句话
  const usable = cands.filter((c) => (c.known >= 1 || c.heading) && c.frag * 2 <= c.items.length).sort((x, y) => y.score - x.score);
  let good = usable[0];
  // 另一种读法读到的类别完全包含这一种、还多出几类：用更全的那个（少读一类比多读更糟）
  for (const c of usable) {
    if (!good || c === good || c.items.length <= good.items.length) continue;
    const names = new Set(c.items.map((p) => p.label.toLowerCase()));
    if (good.items.every((p) => names.has(p.label.toLowerCase()))) good = c;
  }
  if (!good) return null;
  const total = good.kind === 'points' ? good.sum : 100;
  return {
    kind: good.kind, total, score: Math.round(good.score * 10) / 10,
    cats: good.items.map((p) => ({ name: p.label, weight: good.kind === 'points' ? Math.round((p.val / good.sum) * 1000) / 10 : p.val, ...(p.alt?.length && good.kind !== 'points' ? { alt: p.alt } : {}) }))
  };
}

// ---------------- 3. 成绩项归类 ----------------
const GROUPS = [
  ['midterm', /mid-?\s*terms?|期中/i],
  ['final', /\bfinals?\b|期末/i],
  ['exam', /exams?|tests?\b|考试/i],
  ['quiz', /quiz(zes)?|测验/i],
  ['homework', /home\s*works?|\bhws?\b|assignments?|problem\s*sets?|\bpsets?\b|\bps\s*\d|exercises?|作业/i],
  ['lab', /\blabs?\b|laborator|实验/i],
  ['project', /projects?|项目/i],
  ['participation', /participat|attendance|engagement|in-?class|出勤|参与/i],
  ['discussion', /discussions?|forums?|posts?\b|讨论/i],
  ['paper', /papers?|essays?|writing|drafts?|论文|写作/i],
  ['reflection', /reflections?|journals?|responses?|反思/i],
  ['presentation', /presentations?|pitch|展示|演讲/i],
  ['reading', /readings?|阅读/i],
  ['case', /case\s*(stud|analys)|案例/i],
  ['report', /reports?|报告/i],
  ['peer', /peer/i],
  ['group', /group|team|小组/i]
];
const keysOf = (name) => new Set(GROUPS.filter(([, re]) => re.test(name)).map(([k]) => k));
const stem = (w) => w.toLowerCase().replace(/(zes|es|s)$/, '');
// 数字也算（"Essay 2 final draft" 要归到 "Essay 2"，不是 "Essay 1"）
const words = (name) => (String(name || '').toLowerCase().match(/[a-z\u4e00-\u9fff]+|\d+/g) || []).filter((w) => /^\d+$/.test(w) || (w.length > 2 && !/^(the|and|for|with|your)$/.test(w))).map((w) => (/^\d+$/.test(w) ? `#${Number(w)}` : stem(w)));

/**
 * 返回 { [itemId]: 类别下标 }；猜不出来的不放进去
 * hints: { [itemId]: 'assignment' | 'quiz' }——这一项在 Brightspace 里是作业箱还是测验（名字看不出来时用）
 * 名字里什么线索都没有的（"Page Layout"、"CSS"）：成绩册里绝大多数是作业，归到唯一的"作业"类
 */
export function matchItems(cats, items, hints = {}) {
  const info = cats.map((c) => ({ keys: keysOf(c.name), words: new Set(words(c.name)) }));
  const only = (key) => { const idx = info.map((c, i) => (c.keys.has(key) ? i : -1)).filter((i) => i >= 0); return idx.length === 1 ? idx[0] : -1; };
  const hw = only('homework') >= 0 ? only('homework') : only('lab') >= 0 ? only('lab') : only('project');
  const out = {};
  for (const it of items || []) {
    const ik = keysOf(it.name);
    const iw = words(it.name);
    let best = -1, bestScore = 0;
    info.forEach((c, i) => {
      let s = 0;
      for (const k of ik) if (c.keys.has(k)) s += 2;
      for (const w of iw) if (c.words.has(w)) s += 1;
      // "Final Project" 不该归到 "Final Exam"：类别里有、这一项没有的关键词要扣分
      for (const k of c.keys) if (!ik.has(k)) s -= 0.5;
      if (s > bestScore) { bestScore = s; best = i; }
    });
    if (best >= 0 && bestScore >= 1) { out[it.id] = best; continue; }
    // 名字对不上：按它在 Brightspace 里的类型，再不行就当作业
    const hint = hints[it.id];
    const byHint = hint === 'quiz' ? only('quiz') : -1;
    const isExam = ik.has('exam') || ik.has('midterm') || ik.has('final');
    if (byHint >= 0) out[it.id] = byHint;
    else if (hw >= 0 && !isExam && !/extra\s*credit|bonus|survey|加分/i.test(it.name) && (hint === 'assignment' || ik.size === 0)) out[it.id] = hw;
  }
  return out;
}

// ---------------- 4. 计算 ----------------
const r1 = (x) => Math.round(x * 10) / 10;

/**
 * cats: [{ name, weight }]；assign: { itemId: 下标 }（没有的用 matchItems 猜）
 * 返回 { pct, coverage, totalWeight, earned, cats: [{ name, weight, pct, n }], unassigned }
 *   pct = 已出分部分的加权成绩；coverage = 已出分的类别占总成绩多少
 */
export function weightedGrade(cats, items, assign = {}, hints = {}) {
  const guess = matchItems(cats, items, hints);
  const acc = cats.map(() => ({ num: 0, den: 0, n: 0 }));
  const used = {};      // 每一项最后算在哪一类（界面上显示 / 修改用）
  let unassigned = 0;
  for (const it of items || []) {
    if (it.num == null || !it.den) continue;
    const idx = it.id in assign ? assign[it.id] : guess[it.id];
    if (idx == null || idx < 0 || !acc[idx]) { if (idx !== -1) unassigned++; continue; }
    acc[idx].num += it.num;
    acc[idx].den += it.den;
    acc[idx].n++;
    used[it.id] = idx;
  }
  let earned = 0, coverage = 0, totalWeight = 0;
  const outCats = cats.map((c, i) => {
    const w = Number(c.weight) || 0;
    totalWeight += w;
    const p = acc[i].den ? acc[i].num / acc[i].den : null;
    if (p != null) { earned += w * p; coverage += w; }
    return { name: c.name, weight: w, alt: c.alt, pct: p == null ? null : r1(p * 100), n: acc[i].n };
  });
  return { used, pct: coverage ? r1((earned / coverage) * 100) : null, coverage: r1(coverage), totalWeight: r1(totalWeight), earned, cats: outCats, unassigned };
}

/** 要让总成绩达到 target（百分数），还没出分的部分平均要拿到多少（百分数）；没有剩余部分时返回 null */
export function neededFor(result, target) {
  const remaining = result.totalWeight - result.coverage;
  if (remaining <= 0.05) return null;
  return r1(((target / 100) * result.totalWeight - result.earned) / remaining * 100);
}

/** 老师在 Brightspace 成绩册里设了权重：每一项自带"加权后的分数"，直接加起来 */
export function bsWeighted(items) {
  let n = 0, d = 0, used = 0, differs = false;
  for (const it of items || []) {
    if (it.wn == null || !it.wd) continue;
    n += it.wn; d += it.wd; used++;
    if (it.den && Math.abs(it.wd - it.den) > 1e-6) differs = true;
  }
  // 加权分母和原始分母完全一样：成绩册是按分数算的，不算"设了权重"
  if (!used || !d || !differs) return null;
  return { pct: r1((n / d) * 100), coverage: r1(d), totalWeight: 100, earned: n, n: used };
}
