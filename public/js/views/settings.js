import { state, notifyChange, loadAll } from '../store.js';
import { api, setToken } from '../api.js';
import { esc, icon, avatar } from '../util.js';
import { registerActions, toast } from '../ui.js';
import { applyTheme } from '../theme.js';

export function renderSettings() {
  const u = state.user;
  return `<div class="page-head"><div><h1>Settings</h1><p>Your profile, appearance and data.</p></div></div>
  <div class="settings">
    <section class="panel"><h3>Profile</h3><p class="sub">Shown to people you share projects with.</p>
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:16px">${avatar(u, 'lg')}<div><b>${esc(u.username)}</b><div class="muted">${esc(u.email)}</div></div></div>
      <form data-form="profile"><div class="field"><label for="un">Username</label><input class="input" id="un" name="username" value="${esc(u.username)}" minlength="3" maxlength="30" required></div>
      <button class="btn primary" type="submit">Save profile</button></form></section>

    <section class="panel"><h3>Appearance & defaults</h3><p class="sub">Saved to your account.</p>
      <div class="set-row"><div><p><b>Theme</b></p><p class="d">Match your device, or pick one.</p></div>
        <div class="seg" role="group" aria-label="Theme">${[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-action="set-theme" data-v="${v}" class="${u.preferences.theme === v ? 'active' : ''}">${l}</button>`).join('')}</div></div>
      <div class="set-row"><div><p><b>Start on</b></p><p class="d">The page you land on after signing in.</p></div>
        <select class="select sm" style="width:auto" data-pref="defaultView">${['dashboard', 'board', 'list', 'calendar'].map((v) => `<option value="${v}" ${u.preferences.defaultView === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}</select></div></section>

    <section class="panel"><h3>Password</h3><p class="sub">Changing it signs you out on other devices.</p>
      <form data-form="password"><div class="field"><label for="cp">Current password</label><input class="input" id="cp" type="password" name="currentPassword" autocomplete="current-password" required></div>
      <div class="field"><label for="np">New password</label><input class="input" id="np" type="password" name="newPassword" autocomplete="new-password" required></div>
      <button class="btn" type="submit">Change password</button></form></section>

    <section class="panel"><h3>Your data</h3><p class="sub">Take your tasks with you, or bring some in.</p>
      <div class="head-actions"><button class="btn" data-action="export" data-format="csv">${icon('download')}Export CSV</button>
      <button class="btn" data-action="export" data-format="json">${icon('download')}Export JSON</button>
      <label class="btn" tabindex="0">${icon('upload')}Import JSON<input type="file" accept="application/json,.json" data-import hidden></label></div></section>

    <section class="panel"><h3>Keyboard shortcuts</h3><p class="sub">Move faster without the mouse.</p>
      <div class="shortcuts">${[['New task', 'N'], ['Command palette', 'Ctrl K'], ['Search', '/'], ['Dashboard / Board', '1 / 2'], ['List / Calendar', '3 / 4'], ['Close panel', 'Esc']].map(([a, k]) => `<div><span>${a}</span><span class="kbd">${k}</span></div>`).join('')}</div></section>

    <div><button class="btn danger" data-action="logout">${icon('logout')}Sign out</button></div>
  </div>`;
}

export function bindSettings(root) {
  root.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-form]'); if (!form) return;
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    try {
      if (form.dataset.form === 'profile') {
        state.user = (await api.patch('/auth/me', { username: data.username })).user; toast('Profile saved');
      } else {
        const r = await api.post('/auth/change-password', data); setToken(r.token); form.reset(); toast('Password changed');
      }
      notifyChange();
    } catch (err) { toast(err.message, 'error'); }
  });
  root.addEventListener('change', async (e) => {
    if (e.target.matches('[data-pref]')) {
      try { state.user = (await api.patch('/auth/me', { preferences: { [e.target.dataset.pref]: e.target.value } })).user; toast('Saved'); } catch (err) { toast(err.message, 'error'); }
    }
    if (e.target.matches('[data-import]')) {
      const file = e.target.files[0]; if (!file) return;
      try {
        const json = JSON.parse(await file.text());
        const r = await api.post('/tasks/import', { tasks: Array.isArray(json) ? json : json.tasks });
        toast(`Imported ${r.imported} tasks`); await loadAll(); notifyChange();
      } catch (err) { toast(err.message.includes('JSON') ? 'That file is not valid JSON' : err.message, 'error'); }
      e.target.value = '';
    }
  });
}

registerActions({
  'set-theme': async (el) => {
    const v = el.dataset.v;
    applyTheme(v);
    try { state.user = (await api.patch('/auth/me', { preferences: { theme: v } })).user; } catch { state.user.preferences.theme = v; }
    notifyChange();
  },
  export: async (el) => {
    try {
      const res = await api.raw(`/tasks/export?format=${el.dataset.format}`);
      const blob = await res.blob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `taskflow-tasks.${el.dataset.format}`; a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) { toast(e.message, 'error'); }
  },
});
