// 给老师的公告配一段中文概括。用的是 Chrome 自带的本地 AI（138 以上的桌面版）：
//   LanguageModel / Summarizer —— 把公告压成一两句"学生需要知道什么"（要比较好的电脑才有）
//   Translator —— 英文翻成中文（基本都有）
// 都在这台电脑上算，公告内容不会发给任何外部服务。
// 没有前两个的电脑也要像"概括"而不是"翻译全文"：先用规则去掉客套话、挑出有信息量的句子，再翻译。
// 只能在页面里用（汇总页），后台 service worker 里没有这些接口。

const VER = 'v3';     // 改了生成方式就加一，旧的概括会重新做
const MAX_IN = 5000;  // 太长的只取前面
const MAX_OUT = 340;  // 交给翻译的英文最多这么长

export const textKey = (n) => `${VER}:${(n.title || '').length}:${(n.text || '').length}:${(n.text || '').slice(0, 24)}`;
/** 本来就是中文的公告不用处理 */
export const mostlyChinese = (s) => { const t = String(s || '').replace(/\s/g, ''); return t.length > 0 && (t.match(/[一-鿿]/g) || []).length / t.length > 0.3; };

/** 哪些公告还没有中文概括（或者内容改过了） */
export function pendingNews(news, cache = {}, max = 25) {
  return (news || []).filter((n) => n && n.id && (n.text || n.title) && !mostlyChinese(`${n.title} ${n.text}`) && cache[n.id]?.k !== textKey(n)).slice(0, max);
}

// ---------------- 规则：去掉没用的话 ----------------
const GREETING = /^\s*(dear|hi|hello|hey|good (morning|afternoon|evening)|greetings)\b[^.!?\n]{0,40}[,!:.]?\s*$/i;
const GREETING_INLINE = /^\s*(dear|hi|hello|hey|good (morning|afternoon|evening)|greetings)\s+(all|everyone|every one|class|students?|folks|team|scholars)\b\s*[,!:.-]*\s*/i;
const SIGNOFF = /^\s*(best|best regards|regards|kind regards|warm regards|warmly|sincerely|cheers|thanks|thank you|many thanks|all the best|take care|see you( all)?( soon| in class)?|yours)\b[^.!?\n]{0,30}[,!.]?\s*$/i;
const FILLER = /^\s*(\(?\s*(see\s+)?attach(ed|ment)s?\s*\)?\.?|i hope (you|this|everyone|all)[^.!?]*[.!]?|hope (you|this|everyone|all)[^.!?]*[.!]?|please (let me know|reach out|feel free|do not hesitate|don'?t hesitate)[^.!?]*[.!]?|(many )?thanks( so much| a lot| everyone| all)?[.!]*|thank you( so much| all| everyone)?[.!]*|let me know if you have any questions[.!]?|have a (great|good|nice|wonderful)[^.!?]*[.!]?|happy [a-z]+day[.!]?|as always[,.]?)\s*$/i;

/** 去掉称呼、落款、"见附件"这类不带信息的行；正文开头重复了一遍标题的也去掉。返回一句一行的数组 */
export function usefulSentences(title, text) {
  let body = String(text || '').replace(/\r/g, '').slice(0, MAX_IN).trim();
  const t = String(title || '').trim();
  if (t && body.toLowerCase().startsWith(t.toLowerCase())) body = body.slice(t.length).replace(/^[\s:.\-–—]+/, '');
  const lines = body.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  // 落款：从"Best,"那一行开始往后都不要（后面跟着的是老师名字、头衔）
  const end = lines.findIndex((l, i) => i > 0 && SIGNOFF.test(l));
  const kept = (end > 0 ? lines.slice(0, end) : lines).filter((l) => !GREETING.test(l));
  // 最后一行只是个名字（老师署名）：不要
  if (kept.length > 1 && /^[-–—\s]*(?:(?:Dr|Prof|Professor)\.?\s+)?[A-Z][\w'’.-]*(?:\s+[A-Z][\w'’.-]*){0,3}$/.test(kept[kept.length - 1]) && kept[kept.length - 1].length < 40) kept.pop();
  const out = [];
  for (const line of kept) {
    const clean = line.replace(GREETING_INLINE, '');
    // 按句号拆开（缩写 Dr. / Prof. / e.g. 后面不拆）
    for (const s of clean.replace(/\b(Dr|Prof|Mr|Mrs|Ms|St|vs|etc|e\.g|i\.e|a\.m|p\.m|No)\.\s/g, '$1.\u0001').split(/(?<=[.!?])\s+(?=[A-Z0-9"'(\[])/)) {
      const x = s.replace(/\u0001/g, ' ').trim();
      if (x && !FILLER.test(x) && !GREETING.test(x) && !SIGNOFF.test(x)) out.push(x);
    }
  }
  return out;
}

// 一句话有没有"学生要知道的东西"：时间、地点、要交什么、分数、变动
const KEY_RE = /\b(write|read|complete|attend|prepare|review|watch|post|respond|email|due|deadline|submit|submission|turn in|upload|exam|midterm|final|quiz|test|presentation|paper|essay|project|assignment|homework|required|must|need to|have to|remember|reminder|cancel(l?ed)?|moved?|postponed?|rescheduled?|changed?|extended?|extension|instead|no class|room|zoom|online|in[- ]person|office hours?|points?|grade[ds]?|extra credit|bonus|bring|register|sign up|by|before|until|tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan(uary)?|feb(ruary)?|march|apr(il)?|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b|\d/i;
// 铺垫的话（"随着学期接近尾声，我想……"）信息量低
const FLUFF_RE = /^(as we (approach|near|head|wrap)|i hope|i (just )?(wanted|want) to|i would like to|i am writing|i'm writing|just a (quick|friendly)|this is a|it has been|it's been|congratulations)/i;

/** 没有概括模型时的"精炼"：留下最有信息量的一两句，按原来的顺序 */
export function pickKey(sentences, max = MAX_OUT) {
  if (!sentences.length) return '';
  const scored = sentences.map((s, i) => ({ s, i, score: (s.match(new RegExp(KEY_RE.source, 'gi')) || []).length + (i === 0 ? 1 : 0) - (s.length > 220 ? 1 : 0) - (FLUFF_RE.test(s) ? 3 : 0) }));
  const picked = [];
  let len = 0;
  for (const x of [...scored].sort((a, b) => b.score - a.score || a.i - b.i)) {
    if (picked.length >= 3) break;
    if (picked.length && (len + x.s.length > max || x.score <= 0)) continue;
    picked.push(x);
    len += x.s.length;
  }
  return picked.sort((a, b) => a.i - b.i).map((x) => (x.s.length > max ? `${x.s.slice(0, max)}…` : x.s)).join(' ');
}

// ---------------- 人名保留英文 ----------------
// 翻译前把人名换成不会被翻译的记号，翻完再换回来（不然 Harry Edwards 会变成"哈里·爱德华兹"）
const NOT_NAME = new Set(['Dear', 'Please', 'Extra', 'Credit', 'Final', 'Exam', 'Midterm', 'Reading', 'Quiz', 'Lab', 'Week', 'Chapter', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'Brightspace', 'Zoom', 'Google', 'New', 'York', 'University', 'The', 'This', 'That', 'These', 'We', 'You', 'Your', 'Our', 'Opportunity',
  'Introduction', 'Sports', 'Management', 'Sociology', 'Sport', 'Web', 'Design', 'Writing', 'Seminar', 'Advanced', 'Office', 'Hours', 'Problem', 'Set', 'Essay', 'Project', 'Paper', 'Assignment', 'Discussion', 'Presentation', 'Letter', 'Class', 'Section', 'Unit', 'Part', 'Spring', 'Fall', 'Summer', 'Winter']);
export function protectNames(text) {
  const names = [];
  const hold = (name) => { let i = names.indexOf(name); if (i < 0) { names.push(name); i = names.length - 1; } return `ZQ${i}X`; };
  let out = String(text || '')
    // 头衔 + 名字：Dr. Harry Edwards / Professor Smith
    .replace(/\b(Dr|Prof|Professor|Mr|Mrs|Ms)\.?\s+((?:[A-Z][a-z'’-]+\s?){1,3})/g, (m, title, nm) => { const t = nm.trimEnd(); return `${title}${/^(Dr|Prof|Mr|Mrs|Ms)$/.test(title) ? '.' : ''} ${hold(t)}${nm.slice(t.length)}`; });
  // 连着两三个首字母大写的词（不在句首、不是常见词）
  out = out.replace(/(?<![.!?]\s|^)(?<=\s|\()([A-Z][a-z'’-]+(?:\s[A-Z][a-z'’-]+){1,2})(?=[\s,.;:!?)]|$)/gm, (m) => (m.split(/\s/).some((w) => NOT_NAME.has(w)) ? m : hold(m)));
  return { text: out, names };
}
export function restoreNames(zh, names) {
  let ok = true;
  const out = String(zh || '').replace(/Z\s?Q\s?(\d+)\s?X/gi, (m, i) => { if (names[+i] == null) { ok = false; return m; } return ` ${names[+i]} `; }).replace(/ {2,}/g, ' ').replace(/\s+([，。；：！？、）,.;:!?)])/g, '$1').replace(/([（])\s+/g, '$1').trim();
  // 有记号没回来（被翻译器吃掉了）就算失败，调用的人会改用不保护的版本
  return { text: out, ok: ok && names.every((n) => out.includes(n)) };
}

/**
 * 这台电脑能不能做：'ready'（直接能用）/ 'download'（要先下载翻译模型，得用户点一下）/ 'none'（不支持）
 * env 默认是 globalThis，测试时可以换
 */
export async function zhAvailability(env = globalThis) {
  if (!env.Translator?.availability) return 'none';
  let a;
  try { a = await env.Translator.availability({ sourceLanguage: 'en', targetLanguage: 'zh' }); } catch { return 'none'; }
  if (a === 'available') return 'ready';
  return a === 'downloadable' || a === 'downloading' ? 'download' : 'none';
}

const LM_OPTS = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
const SYSTEM = 'You condense course announcements for a busy student. Reply with at most two short plain sentences that state only what the student needs to know or do: what it is, deadlines, dates, times, places, requirements, points. Leave out greetings, thanks, encouragement and background. Keep people\'s names exactly as written. No bullet points, no preamble.';

/** 找一个能写概括的本地模型：优先 LanguageModel（能按要求写），其次 Summarizer。都没有返回 null */
async function condenser(env, { download = false } = {}) {
  const usable = (a) => a === 'available' || (download && (a === 'downloadable' || a === 'downloading'));
  try {
    if (env.LanguageModel?.availability && usable(await env.LanguageModel.availability(LM_OPTS))) {
      const base = await env.LanguageModel.create({ ...LM_OPTS, initialPrompts: [{ role: 'system', content: SYSTEM }] });
      return { kind: 'lm', run: async (title, body) => { const s = base.clone ? await base.clone() : base; try { return await s.prompt(`Title: ${title}\n\n${body}`); } finally { if (s !== base) s.destroy?.(); } }, destroy: () => base.destroy?.() };
    }
  } catch { /* 换下一个 */ }
  try {
    if (env.Summarizer?.availability && usable(await env.Summarizer.availability())) {
      const sm = await env.Summarizer.create({ type: 'tldr', format: 'plain-text', length: 'short', expectedInputLanguages: ['en'], outputLanguage: 'en', sharedContext: 'A course announcement from an instructor. Keep only what the student must know or do: deadlines, dates, places, requirements, points.' });
      return { kind: 'sum', run: (title, body) => sm.summarize(`${title}\n\n${body}`), destroy: () => sm.destroy?.() };
    }
  } catch { /* 没有 */ }
  return null;
}

/**
 * 给一批公告生成中文概括。返回 { [id]: { k, zh, mode } }（mode: 'sum' 模型写的概括 / 'key' 规则挑的要点）
 * download：允许顺便下载概括用的大模型（用户点了"开启"才行）。单条失败就跳过，不影响别的。
 */
export async function makeNewsZh(list, { env = globalThis, onProgress, download = false } = {}) {
  const translator = await env.Translator.create({ sourceLanguage: 'en', targetLanguage: 'zh' });
  const model = await condenser(env, { download });
  const toZh = async (en) => {
    const p = protectNames(en);
    if (p.names.length) {
      const r = restoreNames(await translator.translate(p.text), p.names);
      if (r.ok) return r.text;
    }
    return String(await translator.translate(en)).trim();
  };
  const out = {};
  let done = 0;
  for (const n of list) {
    try {
      const sentences = usefulSentences(n.title, n.text);
      const body = sentences.join(' ');
      let en = '';
      let mode = 'key';
      // 一两句话的短公告不用模型：去掉客套话就已经是概括了
      if (model && body.length > 160) {
        try { en = String(await model.run(n.title || '', body.slice(0, MAX_IN))).replace(/^[\s*•-]+/gm, '').replace(/\s+/g, ' ').trim(); mode = 'sum'; } catch { en = ''; }
      }
      if (!en) { en = pickKey(sentences); mode = 'key'; }
      if (!en) en = String(n.title || '').trim();
      const zh = en ? (await toZh(en.slice(0, 600))).trim() : '';
      if (zh) out[n.id] = { k: textKey(n), zh: zh.slice(0, 400), mode };
    } catch { /* 这一条跳过 */ }
    done++;
    onProgress?.(done, list.length);
  }
  try { translator.destroy?.(); model?.destroy?.(); } catch { /* ignore */ }
  return out;
}
