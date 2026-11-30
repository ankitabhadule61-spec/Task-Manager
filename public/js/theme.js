export function applyTheme(pref) {
  try { localStorage.setItem('tf_theme', pref); } catch { /* ignore */ }
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}
export const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
