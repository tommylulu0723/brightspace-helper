// 看不见的后台页面：后台同步读到新公告时，在这里用 Chrome 自带的本地 AI 写中文概括。
// （这些 AI 接口只在页面里有，service worker 里没有，所以要借一个页面来跑。）
import { zhAvailability, makeNewsZh } from '../lib/newszh.js';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen' || msg.type !== 'zhMake') return undefined;
  (async () => {
    try {
      const a = await zhAvailability();
      // 翻译模型还没下载过：下载要用户亲手点一下，后台做不了，等他哪天打开汇总页点"开启"
      if (a !== 'ready') { sendResponse({ ok: false, reason: a }); return; }
      sendResponse({ ok: true, out: await makeNewsZh(msg.list || []) });
    } catch (e) { sendResponse({ ok: false, reason: String(e?.message || e) }); }
  })();
  return true;
});
