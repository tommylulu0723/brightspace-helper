// 主题：用上次选的（手机网页会跟账号里的设置），没选过就按系统深浅。放在 <head> 里先跑，避免闪一下白色。
(function () {
  var ok = ['light', 'dark', 'sakura', 'ocean', 'midnight'];
  var t = null;
  try { t = localStorage.getItem('ch_theme'); } catch (e) { /* ignore */ }
  if (ok.indexOf(t) < 0) {
    var dark = false;
    try { dark = window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { /* ignore */ }
    t = dark ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', t);
})();
