// 注入到 Brightspace 日历页面里跑的两个函数（chrome.scripting.executeScript 要求它们不引用外面的任何东西）。
// 思路：不猜地址，直接像人一样用页面——找到 Subscribe 点开，在弹出来的对话框里读订阅链接。
// Brightspace 的按钮很多是自定义组件（d2l-button-subtle 之类，文字在 text 属性 / shadow DOM 里），所以要钻进 shadow DOM 找。

/** 看一眼这个 frame：有没有订阅链接、有哪些相关的按钮。返回的东西会写进"查找记录" */
export function scanCalendarFrame() {
  const all = (root, out = []) => { for (const el of root.querySelectorAll('*')) { out.push(el); if (el.shadowRoot) all(el.shadowRoot, out); } return out; };
  const els = all(document);
  const parts = [document.documentElement ? document.documentElement.outerHTML : ''];
  for (const el of els) {
    if (typeof el.value === 'string' && el.value) parts.push(el.value);
    if (el.shadowRoot) parts.push(el.shadowRoot.innerHTML);
  }
  const src = parts.join('\n').replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/\\u0026/gi, '&');
  const m = /(?:(?:https?:)?\/\/[\w.-]+)?\/d2l\/le\/calendar\/feed\/[\w/.-]*?\.ics\?token=[\w-]{6,200}/i.exec(src);
  const label = (el) => `${el.getAttribute('text') || ''} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.value && el.type !== 'checkbox' && el.tagName === 'INPUT' ? el.value : ''} ${el.textContent || ''}`.replace(/\s+/g, ' ').trim().slice(0, 60);
  const isCtl = (el) => /^(A|BUTTON|D2L-BUTTON|D2L-BUTTON-SUBTLE|D2L-BUTTON-ICON|D2L-LINK|D2L-MENU-ITEM)$/.test(el.tagName) || el.getAttribute('role') === 'button' || (el.tagName === 'INPUT' && /^(button|submit)$/.test(el.type));
  const ctl = els.filter(isCtl).map(label).filter(Boolean);
  const boxes = els.filter((el) => el.tagName === 'INPUT' && el.type === 'checkbox').map((el) => {
    const lab = (el.labels && el.labels[0] && el.labels[0].textContent) || el.getAttribute('aria-label') || (el.closest('label') || el.parentElement || el).textContent || '';
    return { label: lab.replace(/\s+/g, ' ').trim().slice(0, 60), checked: !!el.checked };
  });
  const feedBox = boxes.find((b) => /calendar feeds?|enable.*feeds?|日历订阅|日历源/i.test(b.label)) || null;
  return {
    path: location.pathname, top: window === window.top, iframes: document.querySelectorAll('iframe').length,
    feed: m ? m[0] : null,
    subscribe: ctl.some((t) => /^subscribe\b|^订阅/i.test(t)),
    settings: ctl.some((t) => /^settings\b|^设置/i.test(t)),
    save: ctl.some((t) => /^save\b|^保存/i.test(t)),
    feedBox,
    controls: ctl.filter((t) => /subscri|setting|save|feed|订阅|设置|保存/i.test(t)).slice(0, 12)
  };
}

/** 点一个按钮。kind: 'subscribe' | 'settings' | 'save' | 'enable'（勾上 Enable Calendar Feeds）。返回点了什么，没找到返回 null */
export function clickCalendarControl(kind) {
  const all = (root, out = []) => { for (const el of root.querySelectorAll('*')) { out.push(el); if (el.shadowRoot) all(el.shadowRoot, out); } return out; };
  const els = all(document);
  if (kind === 'enable') {
    for (const el of els) {
      if (el.tagName !== 'INPUT' || el.type !== 'checkbox') continue;
      const lab = (el.labels && el.labels[0] && el.labels[0].textContent) || el.getAttribute('aria-label') || (el.closest('label') || el.parentElement || el).textContent || '';
      if (!/calendar feeds?|enable.*feeds?|日历订阅|日历源/i.test(lab)) continue;
      if (el.checked) return 'already';
      el.click();
      return el.checked ? 'checked' : null;
    }
    return null;
  }
  const re = { subscribe: /^subscribe\b|^订阅/i, settings: /^settings\b|^设置/i, save: /^save\b|^保存/i }[kind];
  if (!re) return null;
  const label = (el) => `${el.getAttribute('text') || ''} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.value && el.tagName === 'INPUT' ? el.value : ''} ${el.textContent || ''}`.replace(/\s+/g, ' ').trim();
  const isCtl = (el) => /^(A|BUTTON|D2L-BUTTON|D2L-BUTTON-SUBTLE|D2L-BUTTON-ICON|D2L-LINK|D2L-MENU-ITEM)$/.test(el.tagName) || el.getAttribute('role') === 'button' || (el.tagName === 'INPUT' && /^(button|submit)$/.test(el.type));
  // 文字最短的那个最可能是按钮本身（而不是包着它的一大块）
  const hit = els.filter((el) => isCtl(el) && re.test(label(el))).sort((a, b) => label(a).length - label(b).length)[0];
  if (!hit) return null;
  hit.click();
  return label(hit).slice(0, 40);
}
