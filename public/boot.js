// Applies theme and language before the first paint, so neither one flashes.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('mj_prefs') || '{}');
    var th = s.v === 2 && ['light','dark','system'].includes(s.theme) ? s.theme : 'system';
    var d = th === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : th !== 'light';
    var fr = s.lang ? s.lang === 'fr' : /^fr/i.test(navigator.language);
    var h = document.documentElement;
    h.classList.toggle('dark', d); h.classList.toggle('light', !d); h.lang = fr ? 'fr' : 'ar'; h.dir = fr ? 'ltr' : 'rtl';
    document.querySelector('meta[name=theme-color]').content = d ? '#0D1117' : '#F7F9FA';
  } catch (e) {}
})();

// Capture the native installation prompt before the UI bundle is downloaded.
window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  window.mjInstallPrompt = event;
});
window.addEventListener('appinstalled', function () { window.mjInstallPrompt = null; });
