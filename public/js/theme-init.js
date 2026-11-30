// Runs before first paint (loaded synchronously in <head>) to avoid a theme flash.
(function () {
  try {
    var pref = localStorage.getItem('tf_theme') || 'system';
    var dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  } catch (e) {}
})();
