// 自动找每门课的 syllabus → 读出各部分权重 → 成绩页显示加权成绩。
// 读文件都在本机完成（PDF 用自带的 pdf.js，Word 直接解压），不上传任何内容。
import { htmlToPlain, gradeTone } from '../lib/extras.js';
import { syllabusCandidates, parseWeights, matchItems, neededFor, linksIn } from '../lib/syllabus.js';
import { h, icon, I, toast } from './ui.js';
import { courseWeighted } from '../lib/weighted.js';

export { courseWeighted };

// 读取逻辑每改进一次就加一：以前自动读到的结果会重新读一遍
const PARSER_V = 8;
const RETRY_MS = { needperm: 86400e3, found: 30 * 86400e3, unreadable: 7 * 86400e3, notfound: 3 * 86400e3, error: 6 * 3600e3 };

// ---------------- 把文件变成文字 ----------------
const b64Bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

let pdfLib = null;
function loadPdfJs() {
  pdfLib ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../../vendor/pdfjs/pdf.js', import.meta.url).href;
    s.onload = () => {
      const lib = globalThis.pdfjsLib;
      if (!lib) return reject(new Error('pdf.js 没加载出来'));
      lib.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.js', import.meta.url).href;
      resolve(lib);
    };
    s.onerror = () => reject(new Error('pdf.js 没加载出来'));
    document.head.append(s);
  });
  return pdfLib;
}

/** PDF → 按行排好的文字（同一行的表格单元格拼在一起，这样"Homework   30%"在一行里） */
export async function pdfText(bytes, maxPages = 40) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true }).promise;
  const lines = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = tc.items.filter((it) => it.str && it.str.trim()).map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, hgt: it.height || 10 }));
      items.sort((a, b) => b.y - a.y || a.x - b.x);
      let row = [];
      const flush = () => {
        if (!row.length) return;
        row.sort((a, b) => a.x - b.x);
        let out = '';
        let end = null;
        for (const it of row) {
          if (end != null && it.x - end > it.hgt * 0.18 && !out.endsWith(' ') && !it.s.startsWith(' ')) out += ' ';
          out += it.s;
          end = it.x + it.w;
        }
        lines.push(out);
        row = [];
      };
      for (const it of items) {
        if (row.length && Math.abs(row[0].y - it.y) > Math.max(2.5, it.hgt * 0.35)) flush();
        row.push(it);
      }
      flush();
      lines.push('');
    }
  } finally { doc.destroy(); }
  return lines.join('\n');
}

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** zip 里有哪些文件（只读目录，不解压） */
export function zipNames(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return [];
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = [];
  for (let i = 0; i < count && p + 46 <= bytes.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const nlen = dv.getUint16(p + 28, true);
    out.push(dec.decode(bytes.subarray(p + 46, p + 46 + nlen)));
    p += 46 + nlen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return out;
}

/** PowerPoint（.pptx）→ 文字：一页一段，带上演讲者备注 */
export async function pptxText(bytes, names = zipNames(bytes)) {
  const num = (n) => Number(/(\d+)\.xml$/.exec(n)?.[1] || 0);
  const slides = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
  const paras = (xml) => {
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml');
    return [...doc.getElementsByTagName('*')].filter((n) => n.localName === 'p')
      .map((p) => [...p.getElementsByTagName('*')].filter((n) => n.localName === 't').map((n) => n.textContent).join('').trim()).filter(Boolean);
  };
  const out = [];
  for (const name of slides) {
    const xml = await unzipOne(bytes, name);
    if (!xml) continue;
    const lines = paras(xml);
    const i = num(name);
    let notes = [];
    const nx = names.includes(`ppt/notesSlides/notesSlide${i}.xml`) ? await unzipOne(bytes, `ppt/notesSlides/notesSlide${i}.xml`) : null;
    if (nx) notes = paras(nx).filter((l) => !/^\d+$/.test(l));
    if (lines.length || notes.length) out.push(`[Slide ${i}]\n${lines.join('\n')}${notes.length ? `\n(Speaker notes) ${notes.join(' ')}` : ''}`);
  }
  return out.join('\n\n');
}

/** 从 zip（docx）里取出一个文件 */
export async function unzipOne(bytes, name) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < count && p + 46 <= bytes.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const fname = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    if (fname === name) {
      const ln = dv.getUint16(local + 26, true);
      const le = dv.getUint16(local + 28, true);
      const data = bytes.subarray(local + 30 + ln + le, local + 30 + ln + le + csize);
      return method === 0 ? data : method === 8 ? inflateRaw(data) : null;
    }
    p += 46 + nlen + elen + clen;
  }
  return null;
}

/** Word（.docx）→ 文字；表格的一行拼成一行 */
export async function docxText(bytes) {
  const xml = await unzipOne(bytes, 'word/document.xml');
  if (!xml) return '';
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml');
  const textOf = (node) => {
    let out = '';
    for (const n of node.getElementsByTagName('*')) {
      if (n.localName === 't') out += n.textContent;
      else if (n.localName === 'tab') out += ' ';
      else if (n.localName === 'br') out += ' ';
    }
    return out;
  };
  const lines = [];
  const walk = (parent) => {
    for (const n of parent.children) {
      if (n.localName === 'p') lines.push(textOf(n));
      else if (n.localName === 'tbl') {
        for (const tr of n.children) {
          if (tr.localName !== 'tr') continue;
          lines.push([...tr.children].filter((c) => c.localName === 'tc').map((tc) => [...tc.getElementsByTagName('*')].filter((x) => x.localName === 'p').map(textOf).join(' ')).join('   '));
        }
      } else walk(n);
    }
  };
  const body = [...doc.getElementsByTagName('*')].find((n) => n.localName === 'body');
  if (body) walk(body);
  return lines.join('\n');
}

/** 网页：表格的一行拼成一行，再去掉标签 */
export function htmlText(html) {
  return htmlToPlain(String(html || '').replace(/<\/t[dh]>\s*/gi, '   ').replace(/<\/tr>/gi, '\n'));
}

/** maxPages：PDF 最多读几页（找 syllabus 时 40 页够了；导出整门课要读全） */
export async function fileText(file, { maxPages = 40 } = {}) {
  const bytes = b64Bytes(file.b64);
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return pdfText(bytes, maxPages);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const names = zipNames(bytes);
    if (names.some((n) => n.startsWith('ppt/slides/'))) return pptxText(bytes, names);
    return docxText(bytes);
  }
  const text = new TextDecoder().decode(bytes.subarray(0, 2_000_000));
  if (/<\s*(html|body|p|div|table|h\d)\b/i.test(text.slice(0, 5000)) || /html/i.test(file.contentType || '')) return htmlText(text);
  // 二进制文件（旧版 .doc、图片…）读不了
  return /[\x00-\x08]/.test(text.slice(0, 2000)) ? '' : text;
}

// ---------------- 找 + 读一门课的 syllabus ----------------
/**
 * 返回 { status: 'found' | 'unreadable' | 'notfound' | 'error', file?: { name, open }, cats?, kind?, at, code? }
 *   unreadable = 找到了像 syllabus 的文件，但没读出权重（扫描版、外部链接、写法特殊）
 */
export async function readSyllabus(store, courseId, materials) {
  const at = Date.now();
  let file = null;       // 第一个像 syllabus 的东西，读不出权重时也告诉用户在哪
  // 所有像 syllabus 的地方都读一遍，挑最像"成绩构成"的那份（不是读到第一份就停）
  let best = null;
  // 读取记录：读不出来时可以复制给开发者看（哪一步、读到多少字、带百分号的是哪些行）
  const log = [];
  const note = (m) => { if (log.length < 60) log.push(String(m).slice(0, 300)); };
  const where = (u) => { try { const x = new URL(u); return x.host + x.pathname.slice(0, 60); } catch { return String(u).slice(0, 60); } };
  const tryText = (text, src, rank) => {
    const w = text ? parseWeights(text) : null;
    note(`  文字 ${text ? text.length : 0} 字 → ${w ? `读到 ${w.cats.map((c) => `${c.name} ${c.weight}`).join(' | ')}（${w.kind} ${w.score}）` : '没读出权重'}`);
    if (text && !w) for (const l of text.split('\n').filter((x) => /\d\s*%|percent|points|\bpts\b|grading|assessment|weight/i.test(x)).slice(0, 14)) note(`    > ${l.trim().slice(0, 140)}`);
    if (w && (!best || w.score + rank > best.rank)) best = { rank: w.score + rank, status: 'found', file: src, cats: w.cats, kind: w.kind, at, v: PARSER_V };
    // syllabus 上常写着学分（"Credits 4.0"）：算 GPA 时用
    const cm = text ? /\bcredits?\s*[:：]?\s*(\d(?:\.\d)?)\b|\b(\d(?:\.\d)?)\s*(?:credits|credit hours|points of credit)\b/i.exec(text) : null;
    const cr = cm ? Number(cm[1] ?? cm[2]) : null;
    if (cr != null && cr <= 8 && credits == null) credits = cr;
  };
  let credits = null;
  const done = (res) => ({ ...res, ...(credits != null ? { credits } : {}), log });
  // 外部链接：系里的网站、Google Docs…… 读网页（或链接指向的 PDF / Word）；没读到就再跟一层"grading / policies"之类的链接
  let needPerm = null;
  let srcTopics = [];
  const readIds = new Set();   // 已经当文件读过的课件
  const seen = new Set();
  const external = async (url, title, rank, depth = 0) => {
    if (seen.has(url) || seen.size >= 8) return;
    seen.add(url);
    let host = '';
    try { host = new URL(url).hostname; } catch { return; }
    const s = { name: title && title !== url ? title : host, open: url, where: 'link' };
    file ||= s;
    const r = await store.fetchExternal(url);
    note(`外部链接 ${where(url)}：${r?.ok ? `${r.file.contentType} ${r.file.size} 字节` : r?.code === 'NEED_PERMISSION' ? '需要授权' : r?.error || '失败'}`);
    if (!r?.ok) { if (r?.code === 'NEED_PERMISSION') needPerm ||= { origin: r.origin, host: r.host }; return; }
    const before = best;
    tryText(await fileText(r.file).catch(() => ''), s, rank);
    if (best !== before || depth > 0 || !/html/i.test(r.file.contentType || '')) return;
    const html = new TextDecoder().decode(b64Bytes(r.file.b64).subarray(0, 1_000_000));
    const next = [];
    for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      if (!/grad|polic|syllab|assess|evaluat|requirement/i.test(`${m[1]} ${m[2]}`)) continue;
      try { const u = new URL(m[1], r.file.url || url); if (u.origin === new URL(r.file.url || url).origin && !next.includes(u.href)) next.push(u.href); } catch { /* ignore */ }
    }
    for (const u of next.slice(0, 3)) await external(u, title, rank, 1);
  };
  try {
    const src = await store.syllabusSources(courseId);
    if (src && !src.ok && src.code === 'AUTH_REQUIRED') return { status: 'error', code: 'AUTH_REQUIRED', at };
    srcTopics = src?.topics || [];
    note(`概览 ${src?.ok ? `文字 ${(src.html || '').length} 字，附件 ${src.attachment ? src.attachment.name || '有' : '无'}，像 syllabus 的章节 ${(src.modules || []).map((m) => m.title).join(' / ') || '无'}，课件 ${srcTopics.map((t) => t.title).join(' / ') || '无'}` : `失败 ${src?.error || ''}`}`);
    note(`课件库候选 ${syllabusCandidates(materials).map((c) => `${c.title}[${c.kind}.${c.ext || '-'}]`).join(' / ') || '无'}`);
    if (src?.ok) {
      if (src.attachment) {
        const s = { name: src.attachment.name || 'Syllabus', where: 'overview' };
        file ||= s;
        tryText(await fileText(src.attachment).catch(() => ''), s, 3);
      }
      if (src.html) tryText(htmlText(src.html), { name: '', where: 'overview' }, 3);
      // 章节说明里直接写了权重，或者只贴了一个链接（syllabus 在别的网站上）
      for (const m of src.modules || []) {
        tryText(htmlText(m.html), { name: m.title, where: 'module' }, 3);
        for (const url of linksIn(m.html)) await external(url, m.title, 3);
      }
      for (const url of linksIn(src.html, { max: 2 })) await external(url, '', 1);
    }
    for (const c of syllabusCandidates(materials)) {
      const s = { name: c.title || c.filename, open: c.open, where: 'content' };
      if (c.kind === 'link') { if (c.strong && c.open) await external(c.open, c.title, 3); continue; }
      if (c.strong) file ||= s;
      if (!c.readable || !c.download) continue;
      const r = await store.fetchFile(c.download);
      if (r?.ok) readIds.add(String(c.id));
      note(`文件 ${c.title}：${r?.ok ? `${r.file.contentType} ${r.file.size} 字节` : r?.error || '失败'}`);
      if (!r?.ok) { if (r?.code === 'AUTH_REQUIRED') return { status: 'error', code: 'AUTH_REQUIRED', at }; continue; }
      tryText(await fileText(r.file).catch(() => ''), s, c.strong ? 3 : 0);
    }
    // 还没读到权重：名字像 syllabus 的课件可能是嵌在页面里的工具（Simple Syllabus）或者靠脚本加载的网页，
    // 在后台把页面打开、等内容出来再读（比较慢，所以放在最后）
    if (!best) {
      // 一个一个试：这个没有就换下一个。已经当文件读过、里面没有权重的（比如只是一页说明）不用再打开一遍；
      // 嵌入的工具排在前面
      const todo = (srcTopics || []).filter((t) => !readIds.has(t.id)).sort((a, b) => Number(!!b.launch) - Number(!!a.launch)).slice(0, 4);
      note(`要打开的页面 ${todo.map((t) => `${t.title}${t.launch ? '[工具]' : ''}`).join(' / ') || '无'}`);
      let toolFile = null;
      for (const t of todo) {
        const s = { name: t.title, open: t.view, where: 'content' };
        if (t.launch) toolFile ||= s;
        file ||= s;
        // 先打开 Brightspace 里的页面；里面那层没读到就直接打开工具自己的地址
        for (const url of [t.view, t.launch].filter(Boolean)) {
          const r = await store.renderText(url);
          note(`打开页面 ${t.title}${url === t.launch ? '（直接打开工具）' : ''}：${r?.ok ? `等了 ${Math.round((r.waited || 0) / 1000)} 秒，${(r.frames || []).length} 层 → ${(r.frames || []).map((f) => `${where(f.url)}(${f.text.length}字${f.iframes ? `,${f.iframes}个iframe` : ''})`).join('；')}` : r?.error || r?.code || '失败'}`);
          if (!r?.ok) { if (r?.code === 'AUTH_REQUIRED') return { status: 'error', code: 'AUTH_REQUIRED', at }; continue; }
          for (const f of r.frames || []) tryText(f.text, s, 3);
          if (best) break;
        }
        if (best) break;
      }
      // 没读出来时，"来源"指向真正的 syllabus（嵌入的那个），不是那页说明
      if (!best && toolFile) file = toolFile;
    }
    if (best) { delete best.rank; return done(best); }
  } catch (e) {
    if (best) { delete best.rank; return done(best); }
    note(`出错 ${e?.message || e}`);
    return done({ status: 'error', code: 'ERROR', error: e?.message || String(e), file, at, v: PARSER_V });
  }
  if (needPerm) return done({ status: 'needperm', file, perm: needPerm, at, v: PARSER_V });
  return done(file ? { status: 'unreadable', file, at, v: PARSER_V } : { status: 'notfound', at, v: PARSER_V });
}

let autoRunning = false;
/** 打开汇总页后自动跑：没读过（或该重试了）的课，一门一门读，结果存在本机 */
export async function autoReadSyllabi(store, state, { force = null } = {}) {
  if (autoRunning || !state.data?.courses?.length) return;
  if (state.status?.state === 'error' && state.status.error?.code === 'AUTH_REQUIRED' && !force) return;
  autoRunning = true;
  try {
    for (const c of state.data.courses) {
      if (c.archived || c.custom || String(c.id).startsWith('__')) continue;
      const { syllabus = {} } = await store.get(['syllabus']);
      const cur = syllabus[c.id];
      const due = !cur || cur.v !== PARSER_V || Date.now() - (cur.at || 0) > (RETRY_MS[cur.status] || RETRY_MS.error);
      if (force ? force !== c.id : !due) continue;
      const res = await readSyllabus(store, c.id, state.data.materials?.[c.id]);
      // 登录过期：这一轮都别试了，也不覆盖以前读到的结果
      if (res.code === 'AUTH_REQUIRED') { if (force) toast('需要先登录 Brightspace 才能读取 syllabus'); break; }
      // 这次没读到（比如临时出错）但以前用同一版逻辑读到过：留着以前的
      if (res.status !== 'found' && cur?.status === 'found' && cur.v === PARSER_V && !force) { res.cats = cur.cats; res.kind = cur.kind; res.file = cur.file; res.status = 'found'; }
      if (res.credits == null && cur?.credits != null) res.credits = cur.credits;
      const fresh = (await store.get(['syllabus'])).syllabus || {};
      await store.set({ syllabus: { ...fresh, [c.id]: res } });
    }
  } finally { autoRunning = false; }
}

/**
 * 成绩列表里每一项后面的"算在哪一类"下拉框：直接改，不用进弹窗。
 * 返回 null 表示这门课没有类别可选（没读到权重 / 用的是 Brightspace 成绩册的权重）。
 */
export function categoryPicker({ state, store, courseId, syllabus, item }) {
  const w = courseWeighted(state, courseId, syllabus);
  if (!w.cats || item.num == null || !item.den) return null;
  const cur = item.id in w.assign ? w.assign[item.id] : w.result?.used?.[item.id];
  const sel = h('select', { class: `cat-pick${cur == null ? ' none' : ''}`, 'aria-label': `归类：${item.name}`, title: '这一项算在哪一类' },
    cur == null ? h('option', { value: '' }, '未归类') : null,
    ...w.cats.map((c, i) => h('option', { value: String(i), 'data-no-tr': '' }, c.name)),
    h('option', { value: '-1' }, '不计入'));
  sel.value = cur == null ? '' : String(cur);
  sel.addEventListener('click', (e) => e.stopPropagation());
  sel.addEventListener('change', async () => {
    if (sel.value === '') return;
    const { settings = {} } = await store.get(['settings']);
    const prev = settings.weights?.[courseId];
    const base = w.mode === 'manual' && prev ? prev : { cats: w.cats.map((c) => ({ name: c.name, weight: c.weight })), assign: { ...w.assign }, confirmed: false };
    await store.setSettings({ weights: { ...(settings.weights || {}), [courseId]: { ...base, assign: { ...(base.assign || {}), [item.id]: Number(sel.value) }, at: Date.now() } } });
  });
  return sel;
}

const pct = (v) => (v == null ? '—' : `${v}%`);

/** 成绩页（单门课）顶部的"加权成绩"面板 */
export function weightPanel({ state, store, courseId, syllabus, target, onTarget }) {
  const w = courseWeighted(state, courseId, syllabus);
  const items = state.data?.grades?.[courseId]?.items || [];
  const syl = w.syl;
  const pending = !!w.cats && !w.confirmed;
  const edit = () => weightsDialog({ state, store, courseId, cats: w.cats || [], assign: w.assign, items, hints: w.hints, fromSyllabus: pending });
  const reread = async (e) => {
    e.currentTarget.disabled = true;
    toast('正在重新读取 syllabus…');
    await autoReadSyllabi(store, state, { force: courseId });
  };
  const source = syl?.file?.name || syl?.file?.where
    ? h('span', { class: 'muted small wp-src' }, h('span', {}, '来源：'),
      syl.file.open ? h('a', { href: syl.file.open, target: '_blank', rel: 'noopener', 'data-no-tr': '' }, syl.file.name)
        : syl.file.name ? h('span', { 'data-no-tr': '' }, syl.file.name) : null,
      syl.file.where === 'overview' ? (syl.file.name ? '（课程概览）' : '课程概览') : null)
    : null;
  const tools = h('div', { class: 'wp-tools' },
    h('button', { type: 'button', class: `btn small${pending ? ' primary' : ''}`, onClick: edit }, pending ? '确认 / 修改权重' : w.cats ? '修改权重' : '手动填写权重'),
    h('button', { type: 'button', class: 'btn small ghost', onClick: reread }, icon(I.refresh, 14), '重新读取 syllabus'),
    syl?.log?.length ? h('button', { type: 'button', class: 'btn small ghost', title: '读得不对时，把这份记录发给开发者', onClick: async () => {
      const text = [`课程助手 syllabus 读取记录 · ${state.data?.courses?.find((c) => c.id === courseId)?.name || courseId} · ${syl.status} · v${syl.v}`, ...syl.log].join('\n');
      try { await navigator.clipboard.writeText(text); toast('读取记录已复制，粘贴发给开发者就行'); } catch { toast('复制失败'); }
    } }, '复制读取记录') : null);

  if (!w.result) {
    const allow = syl?.status === 'needperm' && syl.perm ? h('button', { type: 'button', class: 'btn small primary', onClick: async (e) => {
      e.currentTarget.disabled = true;
      if (await store.allowSite(syl.perm.origin)) { toast('正在读取 syllabus…'); await autoReadSyllabi(store, state, { force: courseId }); } else e.currentTarget.disabled = false;
    } }, `允许读取 ${syl.perm.host}`) : null;
    const why = !syl ? '正在找这门课的 syllabus…'
      : syl.status === 'needperm' ? `这门课的 syllabus 是一个外部网页（${syl.perm?.host || ''}）。Chrome 要你同意一次，课程助手才能读这个网站；只用来读 syllabus。`
      : syl.status === 'unreadable' ? '找到了 syllabus，但没能从里面读出各部分的百分比（可能是扫描版、外部链接，或者写法比较特殊）。可以打开看一眼，手动填一次。'
        : syl.status === 'error' ? '读取 syllabus 时出错了，稍后会自动重试。'
          : '没在这门课的 Brightspace 里找到 syllabus（老师可能是用邮件或别的网站发的）。可以手动填一次各部分的权重。';
    return h('section', { class: 'weight-panel empty-wp' },
      h('div', { class: 'wp-head' }, h('div', {}, h('h2', {}, '加权成绩'), h('p', { class: 'muted' }, why), source), h('div', { class: 'wp-tools' }, allow, ...tools.children)));
  }

  const r = w.result;
  const tone = gradeTone(r.pct);
  const label = w.mode === 'bs' ? '按 Brightspace 成绩册里老师设的权重计算' : pending ? '按 syllabus 里的权重估算' : '按你确认的权重计算';
  const alts = (r.cats || []).filter((c) => c.alt?.length);
  const need = r.pct == null ? null : neededFor(r, target);
  const remaining = Math.round((r.totalWeight - r.coverage) * 10) / 10;
  const input = h('input', { type: 'number', min: '0', max: '100', step: '1', value: String(target), 'aria-label': '目标成绩（%）' });
  input.addEventListener('change', () => { const v = Number(input.value); if (v > 0 && v <= 100) onTarget(v); });
  const needText = need == null ? null
    : need <= 0 ? '剩下的部分不管拿多少分都能达到。'
      : need > 100 ? `剩下的部分要平均拿到 ${need}%，已经超过满分，达不到了。`
        : `剩下的部分（占总成绩 ${remaining}%）要平均拿到 ${need}%。`;

  return h('section', { class: 'weight-panel' },
    h('div', { class: 'wp-head' },
      h('div', { class: 'wp-main' },
        h('h2', {}, '加权成绩', pending ? h('span', { class: 'chip warn' }, '待确认') : null),
        h('b', { class: `grade-num tone-${tone}` }, pct(r.pct)),
        h('p', { class: 'muted' }, r.pct == null ? '权重读到了，但还没有能算进去的成绩。' : `${label} · 已出分的部分占总成绩 ${r.coverage}%`),
        source),
      tools),
    pending ? h('p', { class: 'wp-note' }, '这些权重是自动从 syllabus 里读出来的，可能读错或归错类。核对一下，点"确认 / 修改权重"后就一直按这个算。') : null,
    r.cats ? h('div', { class: 'wp-cats' }, ...r.cats.map((c) => h('div', { class: `wp-cat${c.pct == null ? ' pending' : ''}` },
      h('span', { class: 'wp-name', 'data-no-tr': '' }, c.name),
      h('span', { class: 'wp-weight' }, c.alt?.length ? `${c.weight}%*` : `${c.weight}%`),
      h('span', { class: 'wp-bar' }, h('span', { class: `tone-bg-${gradeTone(c.pct)}`, style: `width:${Math.max(0, Math.min(100, c.pct ?? 0))}%` })),
      h('span', { class: 'wp-score' }, c.pct == null ? '还没出分' : `${c.pct}%`),
      h('span', { class: 'muted small wp-n' }, c.n ? `${c.n} 项` : '')))) : null,
    alts.length ? h('p', { class: 'wp-note' }, h('span', {}, '* syllabus 给了两种权重：'), h('span', { 'data-no-tr': '' }, alts.map((c) => `${c.name} ${[c.weight, ...c.alt].sort((x, y) => x - y).join('% / ')}%`).join('，')), h('span', {}, '。这里先按加起来是 100% 的那一组算，实际用哪个看 syllabus 的说明，可以在"修改权重"里改。')) : null,
    r.unassigned ? h('p', { class: 'wp-note warn' }, `有 ${r.unassigned} 项成绩还没归类，没算进去。在下面的成绩列表里，给它选一个类别就行。`) : null,
    r.cats && Math.abs(r.totalWeight - 100) > 0.6 ? h('p', { class: 'wp-note warn' }, `各部分权重加起来是 ${r.totalWeight}%，不是 100%，请检查一下。`) : null,
    r.pct != null && need != null ? h('div', { class: 'wp-target' }, h('label', {}, '目标总成绩', input, '%'), h('span', {}, needText)) : null,
    h('p', { class: 'muted small' }, '只是估算：去掉最低分、加分、出勤等特殊规则没有算进去，最终成绩以老师公布的为准。'));
}

// ---------------- 确认 / 修改权重 ----------------
function weightsDialog({ state, store, courseId, cats, assign, items, hints = {}, fromSyllabus }) {
  const rows = (cats.length ? cats : [{ name: '', weight: '' }, { name: '', weight: '' }]).map((c) => ({ name: c.name, weight: c.weight }));
  const picked = { ...assign };
  const list = h('div', { class: 'wd-rows' });
  const sum = h('span', { class: 'wd-sum' });
  const itemsBox = h('div', { class: 'wd-items' });
  const graded = items.filter((it) => it.num != null && it.den);

  const paintItems = () => {
    const names = rows.map((r) => r.name.trim());
    const guess = matchItems(rows.map((r) => ({ name: r.name, weight: Number(r.weight) || 0 })), graded, hints);
    itemsBox.replaceChildren(...(graded.length ? graded.map((it) => {
      const cur = it.id in picked ? picked[it.id] : guess[it.id] ?? '';
      const sel = h('select', { 'aria-label': `归类：${it.name}` },
        h('option', { value: '' }, '（自动）没猜出来'),
        ...names.map((n, i) => h('option', { value: String(i), 'data-no-tr': '' }, n || `类别 ${i + 1}`)),
        h('option', { value: '-1' }, '不计入'));
      sel.value = String(cur);
      sel.addEventListener('change', () => { if (sel.value === '') delete picked[it.id]; else picked[it.id] = Number(sel.value); });
      return h('label', { class: 'wd-item' }, h('span', { 'data-no-tr': '' }, it.name), sel);
    }) : [h('p', { class: 'muted small' }, '这门课还没有出分的项目，出分后会自动归类。')]));
  };
  const paintSum = () => {
    const t = Math.round(rows.reduce((a, r) => a + (Number(r.weight) || 0), 0) * 10) / 10;
    sum.textContent = `合计 ${t}%`;
    sum.classList.toggle('bad', Math.abs(t - 100) > 0.6);
  };
  const paintRows = () => {
    list.replaceChildren(...rows.map((r, i) => {
      const name = h('input', { type: 'text', value: r.name, placeholder: '例如 Homework', maxlength: '60', 'aria-label': '类别名称' });
      const weight = h('input', { type: 'number', value: String(r.weight), min: '0', max: '100', step: '0.5', placeholder: '%', 'aria-label': '权重（%）' });
      name.addEventListener('input', () => { r.name = name.value; });
      name.addEventListener('change', paintItems);
      weight.addEventListener('input', () => { r.weight = weight.value; paintSum(); });
      return h('div', { class: 'wd-row' }, name, weight, h('span', {}, '%'),
        h('button', { type: 'button', class: 'btn ghost icon small', title: '删除这一类', 'aria-label': '删除这一类', onClick: () => {
          rows.splice(i, 1);
          for (const k of Object.keys(picked)) { if (picked[k] === i) delete picked[k]; else if (picked[k] > i) picked[k]--; }
          paintRows(); paintItems(); paintSum();
        } }, icon(I.x, 14)));
    }));
  };
  paintRows(); paintItems(); paintSum();

  const saved = !!state.settings?.weights?.[courseId];
  // 弹窗一打开就把"自动猜的归类"填进去，保存后归类就固定下来，不会因为以后规则变了而悄悄改掉
  for (const [id, idx] of Object.entries(matchItems(cats, graded, hints))) if (!(id in picked)) picked[id] = idx;
  const dlg = h('dialog', { class: 'dialog wide' },
    h('form', { class: 'custom-form wd', onSubmit: async (e) => {
      e.preventDefault();
      const out = rows.map((r) => ({ name: r.name.trim().slice(0, 60), weight: Math.round((Number(r.weight) || 0) * 100) / 100 }));
      // 空行直接去掉；归类的下标跟着挪
      const keep = out.map((c) => c.name && c.weight > 0);
      if (!keep.some(Boolean)) { toast('至少填一类（名称 + 权重）'); return; }
      const remap = []; let k = 0;
      keep.forEach((ok, i) => { remap[i] = ok ? k++ : null; });
      const a = {};
      for (const [id, idx] of Object.entries(picked)) { if (idx === -1) a[id] = -1; else if (remap[idx] != null) a[id] = remap[idx]; }
      const { settings = {} } = await store.get(['settings']);
      await store.setSettings({ weights: { ...(settings.weights || {}), [courseId]: { cats: out.filter((_, i) => keep[i]), assign: a, confirmed: true, at: Date.now() } } });
      dlg.close();
      toast('权重已保存，之后一直按这个算');
    } },
    h('h2', {}, fromSyllabus ? '确认 syllabus 里的权重' : '各部分权重'),
    h('p', { class: 'muted hint' }, fromSyllabus ? '这是自动从 syllabus 读出来的，对照 syllabus 核对一下，不对的地方直接改。' : '按 syllabus 里写的填，比如 Homework 30%、Midterm 30%、Final 40%。'),
    list,
    h('div', { class: 'wd-add' }, h('button', { type: 'button', class: 'btn small', onClick: () => { rows.push({ name: '', weight: '' }); paintRows(); paintItems(); } }, icon(I.plus || I.check, 14), '加一类'), sum),
    h('h3', {}, '每项成绩算在哪一类'),
    itemsBox,
    h('div', { class: 'dialog-actions' },
      saved ? h('button', { type: 'button', class: 'btn danger left', onClick: async () => {
        const { settings = {} } = await store.get(['settings']);
        const next = { ...(settings.weights || {}) };
        delete next[courseId];
        await store.setSettings({ weights: next });
        dlg.close();
        toast('已恢复成自动读取的权重');
      } }, '恢复自动') : null,
      h('button', { type: 'button', class: 'btn', onClick: () => dlg.close() }, '取消'),
      h('button', { type: 'submit', class: 'btn primary' }, '保存'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
