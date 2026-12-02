// 插件的界面语言：设置里选的 > 安装时选的（lang.local.json）> Chrome 的语言
import { setLang, guessLang } from './lib/i18n.js';

export async function loadLang() {
  let l;
  try { const { settings = {} } = await chrome.storage.local.get('settings'); l = settings.lang; } catch { /* 演示模式 */ }
  if (!l) {
    try {
      const r = await fetch(chrome.runtime.getURL('lang.local.json'), { cache: 'no-store' });
      if (r.ok) l = (await r.json()).lang;
    } catch { /* 没有这个文件 */ }
  }
  if (!l) l = guessLang(globalThis.chrome?.i18n?.getUILanguage?.());
  setLang(l);
  return l === 'en' ? 'en' : 'zh';
}

// 外观：浅色 / 深色 + 三套配色。以前的"跟随系统"取消了：老用户第一次按系统当时的深浅定下来
export const THEMES = ['light', 'dark', 'sakura', 'ocean', 'midnight'];
export const THEME_NAME = { light: '浅色', dark: '深色', sakura: '樱花', ocean: '海盐', midnight: '极夜' };
// 每套主题的预览色：[背景, 卡片, 主色, 文字]
export const THEME_SWATCH = {
  light: ['#F5F4F1', '#FFFFFF', '#57068C', '#18171A'],
  dark: ['#111013', '#1A191D', '#B98CEB', '#EEECF1'],
  sakura: ['#FBF2F5', '#FFFFFF', '#BE185D', '#2B1A21'],
  ocean: ['#EEF4F8', '#FFFFFF', '#0B62B8', '#102030'],
  midnight: ['#0A1120', '#111B2E', '#6CB6FF', '#E8EEF9']
};
export function normTheme(t) {
  if (THEMES.includes(t)) return t;
  let dark = false;
  try { dark = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches; } catch { /* ignore */ }
  return dark ? 'dark' : 'light';
}
export function applyTheme(t) {
  const v = normTheme(t);
  document.documentElement.dataset.theme = v;
  try { localStorage.setItem('ch_theme', v); } catch { /* ignore */ }
  return v;
}
export async function loadTheme() {
  let t;
  try { const { settings = {} } = await chrome.storage.local.get('settings'); t = settings.theme; } catch { /* 演示模式 */ }
  if (!t) { try { t = localStorage.getItem('ch_theme'); } catch { /* ignore */ } }
  return applyTheme(t);
}
// 页面刚打开时先用上次的选择，避免先闪一下白色再变黑
try { document.documentElement.dataset.theme = normTheme(localStorage.getItem('ch_theme')); } catch { /* ignore */ }
