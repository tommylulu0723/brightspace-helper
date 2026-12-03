// 在 Brightspace 的页面里找"日历订阅"链接（带 token 的 feed.ics）。
// 只能尽力而为：订阅对话框的地址各校、各版本不完全一样，找不到就让用户自己复制一次。

/** 从一段页面源码里抠出订阅链接（源码里的斜杠可能被转义成 \/，& 可能是 &amp;）。找不到返回 null */
export function feedUrlIn(text, base) {
  const s = String(text || '').replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/\\u0026/gi, '&');
  const m = /(?:(https?:)?\/\/[\w.-]+)?\/d2l\/le\/calendar\/feed\/[\w/.-]*?\.ics\?token=[\w-]{6,200}/i.exec(s);
  if (!m) return null;
  let url = m[0];
  if (url.startsWith('//')) url = `https:${url}`;
  else if (url.startsWith('/')) url = `${base}${url}`;
  return url.replace(/^http:/i, 'https:');
}

/** 依次试的地址：订阅对话框（两种写法）、日历设置、日历主页 */
export function feedPages(base, orgUnitId) {
  const ou = encodeURIComponent(orgUnitId);
  return [
    `${base}/d2l/le/calendar/${ou}/subscribe/subscribeDialogLaunch?subscriptionOptionId=-1`,
    `${base}/d2l/le/calendar/${ou}/subscribe/subscribeDialog?subscriptionOptionId=-1`,
    `${base}/d2l/le/calendar/${ou}/subscribe`,
    `${base}/d2l/le/calendar/${ou}/settings`,
    `${base}/d2l/le/calendar/${ou}`
  ];
}

/** fetchText(url) → 页面文本（拿不到就抛错或返回空）。返回 { url } 或 { url: null, tried } */
export async function findFeed({ base, orgUnitId, fetchText }) {
  let tried = 0;
  for (const page of feedPages(base, orgUnitId)) {
    tried++;
    let text = '';
    try { text = await fetchText(page); } catch { continue; }
    const url = feedUrlIn(text, base);
    if (url) return { url, tried };
  }
  return { url: null, tried };
}
