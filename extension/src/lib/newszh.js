// 给老师的公告配一段中文概括。用的是 Chrome 自带的本地 AI（138 以上的桌面版）：
//   Summarizer —— 把长公告压成两三句（要比较好的电脑才有）
//   Translator —— 英文翻成中文（基本都有）
// 都在这台电脑上算，公告内容不会发给任何外部服务。没有 Summarizer 的电脑就只翻译开头一段。
// 只能在页面里用（汇总页），后台 service worker 里没有这些接口。

const SHORT = 360;   // 这么短的公告不用概括，直接翻译
const HEAD = 700;    // 没有 Summarizer 时，只翻译开头这么多
const MAX_IN = 6000; // 太长的只取前面

export const textKey = (n) => `${(n.title || '').length}:${(n.text || '').length}:${(n.text || '').slice(0, 24)}`;
/** 本来就是中文的公告不用处理 */
export const mostlyChinese = (s) => { const t = String(s || '').replace(/\s/g, ''); return t.length > 0 && (t.match(/[一-鿿]/g) || []).length / t.length > 0.3; };

/** 哪些公告还没有中文概括（或者内容改过了） */
export function pendingNews(news, cache = {}, max = 25) {
  return (news || []).filter((n) => n && n.id && (n.text || n.title) && !mostlyChinese(`${n.title} ${n.text}`) && cache[n.id]?.k !== textKey(n)).slice(0, max);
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

/**
 * 给一批公告生成中文概括。返回 { [id]: { k, zh, mode } }（mode: 'sum' 概括过 / 'tr' 只是翻译）
 * 单条失败就跳过，不影响别的。
 */
export async function makeNewsZh(list, { env = globalThis, onProgress } = {}) {
  const translator = await env.Translator.create({ sourceLanguage: 'en', targetLanguage: 'zh' });
  let summarizer = null;
  try {
    if (env.Summarizer?.availability && (await env.Summarizer.availability()) === 'available') {
      summarizer = await env.Summarizer.create({ type: 'tldr', format: 'plain-text', length: 'short', expectedInputLanguages: ['en'], outputLanguage: 'en' });
    }
  } catch { summarizer = null; }
  const out = {};
  let done = 0;
  for (const n of list) {
    try {
      const body = String(n.text || '').replace(/\s+\n/g, '\n').trim().slice(0, MAX_IN);
      let en = body;
      let mode = 'tr';
      if (body.length > SHORT) {
        if (summarizer) { en = String(await summarizer.summarize(`${n.title}\n\n${body}`)).replace(/^[\s*•-]+/gm, '').trim() || body.slice(0, HEAD); mode = 'sum'; } else {
          // 没有概括模型：取开头几句（在句号处截断）
          const cut = body.slice(0, HEAD);
          const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
          en = `${stop > 200 ? cut.slice(0, stop + 1) : cut}…`;
        }
      }
      const src = en || n.title;
      const zh = String(await translator.translate(src)).trim();
      if (zh) out[n.id] = { k: textKey(n), zh: zh.slice(0, 600), mode };
    } catch { /* 这一条跳过 */ }
    done++;
    onProgress?.(done, list.length);
  }
  try { translator.destroy?.(); summarizer?.destroy?.(); } catch { /* ignore */ }
  return out;
}
