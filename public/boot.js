// Applies theme and language before the first paint, so neither one flashes.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('mj_prefs') || '{}');
    var d = s.theme === 'dark' || (s.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    var fr = s.lang ? s.lang === 'fr' : /^fr/i.test(navigator.language);
    var h = document.documentElement;
    h.classList.toggle('dark', d); h.lang = fr ? 'fr' : 'ar'; h.dir = fr ? 'ltr' : 'rtl';
    document.querySelector('meta[name=theme-color]').content = d ? '#141019' : '#ffffff';
  } catch (e) {}
})();
