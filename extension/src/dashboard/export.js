// 导出整门课：把一门课所有课件里的文字读出来，合成一个文件，直接上传给 AI 用。
// 全部在这台电脑上做（文件从 Brightspace 读、文字在浏览器里提取），不经过课程助手的服务器。
import { fileText } from './syllabus.js';

const PER_FILE = 250_000;   // 单个课件最多留这么多字（再长多半是整本教材）
const PART = 600_000;       // 合成的文件超过这么多字就拆成几份（太大的文件 AI 读不全）
const SKIP_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'svg', 'mp4', 'mov', 'm4v', 'mp3', 'm4a', 'wav', 'zip', 'rar', '7z', 'xlsx', 'xls', 'csv', 'key', 'pages', 'numbers', 'psd', 'ai']);

export const safeFile = (s) => String(s || '').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'course';
const tidy = (t) => String(t || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();

/** 要读哪些：这门课里所有"文件"类的课件（按章节顺序），图片 / 视频 / 压缩包这类读不出文字的先排除 */
export function exportList(mods) {
  const out = [];
  for (const m of mods) {
    for (const t of m.topics) {
      if (t.kind !== 'file' || !(t.download || t.open)) continue;
      const ext = String(t.ext || (/\.([a-z0-9]{2,5})$/i.exec(t.filename || t.title || '')?.[1] ?? '')).toLowerCase();
      out.push({ t, path: (m.path || []).join(' / '), ext, skip: SKIP_EXT.has(ext) });
    }
  }
  return out;
}

/**
 * 把读到的东西拼成 Markdown。docs: [{ title, path, ext, modified, text }]，failed: [{ title, why }]
 * 返回 [{ name, text }]（太长会拆成几份，每份都带目录说明）
 */
export function buildPack(course, docs, failed, { now = new Date(), part = PART } = {}) {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const sec = (d, i) => `\n\n---\n\n## ${i + 1}. ${d.title}\n\n${[d.path && `Module: ${d.path}`, d.ext && `File type: ${d.ext}`, d.modified && `Updated: ${String(d.modified).slice(0, 10)}`].filter(Boolean).join(' · ')}\n\n${d.text}`;
  const sections = docs.map(sec);
  // 按字数分份：一份课件不拆开
  const groups = [[]];
  let size = 0;
  sections.forEach((s, i) => {
    if (size && size + s.length > part) { groups.push([]); size = 0; }
    groups[groups.length - 1].push(i);
    size += s.length;
  });
  const total = docs.reduce((n, d) => n + d.text.length, 0);
  return groups.map((idx, g) => {
    const many = groups.length > 1;
    const head = [
      `# ${course} — course materials (text export)`,
      '',
      `Exported ${date} by Course Helper from Brightspace. This file contains the plain text of the course materials listed below${many ? ` — part ${g + 1} of ${groups.length}` : ''}. Images, charts and scanned pages are not included.`,
      `这是「${course}」课件的文字合集（${date} 导出${many ? `，第 ${g + 1} / ${groups.length} 份` : ''}）：共 ${docs.length} 份课件、约 ${total.toLocaleString('en-US')} 字。图片、图表和扫描页里的内容不在里面。`,
      '',
      '## Contents',
      '',
      ...docs.map((d, i) => `${i + 1}. ${d.title}${d.path ? ` — ${d.path}` : ''}${many ? ` (part ${groups.findIndex((x) => x.includes(i)) + 1})` : ''}`),
      ...(failed.length ? ['', '## Not included', '', ...failed.map((f) => `- ${f.title} — ${f.why}`)] : [])
    ].join('\n');
    return { name: `${safeFile(course)} - 课件合集${many ? ` (${g + 1} of ${groups.length})` : ''}.md`, text: head + idx.map((i) => sections[i]).join('') + '\n' };
  });
}

/**
 * 读一门课的全部课件。onProgress(done, total, title)；shouldStop() 返回 true 就中止。
 * 返回 { docs, failed, auth }（auth = 中途发现要重新登录 Brightspace）
 */
export async function readCourse(store, list, { onProgress, shouldStop } = {}) {
  const docs = [];
  const failed = [];
  let auth = false;
  let i = 0;
  for (const { t, path, ext, skip } of list) {
    if (shouldStop?.()) break;
    onProgress?.(i++, list.length, t.title);
    if (skip) { failed.push({ title: t.title, why: `${ext} 文件没有可读的文字` }); continue; }
    let res;
    try { res = await store.fetchFile(t.download || t.open); } catch (e) { res = { ok: false, error: e?.message }; }
    if (!res?.ok) {
      if (res?.code === 'AUTH_REQUIRED') { auth = true; failed.push({ title: t.title, why: '要先登录 Brightspace' }); break; }
      failed.push({ title: t.title, why: /太大/.test(res?.error || '') ? '文件太大（超过 20MB）' : '没读到文件' });
      continue;
    }
    let text = '';
    try { text = tidy(await fileText(res.file, { maxPages: 400 })); } catch { text = ''; }
    if (text.replace(/\s/g, '').length < 40) { failed.push({ title: t.title, why: '没读出文字（可能是扫描版或全是图片）' }); continue; }
    docs.push({ title: t.title, path, ext, modified: t.modified, text: text.length > PER_FILE ? `${text.slice(0, PER_FILE)}\n\n[…truncated: this file is longer than ${PER_FILE.toLocaleString('en-US')} characters]` : text });
  }
  onProgress?.(list.length, list.length, '');
  return { docs, failed, auth };
}

/** 存成文件（浏览器的"下载"） */
export function saveText(name, text) { saveBlob(name, new Blob([text], { type: 'text/markdown;charset=utf-8' })); }
export function saveBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
