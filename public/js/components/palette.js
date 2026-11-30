import { state, visibleTasks, SCOPES } from '../store.js';
import { esc, icon } from '../util.js';
import { openOverlay, actions } from '../ui.js';
import { go } from '../app.js';
import { isDark } from '../theme.js';

export function openPalette() {
  const items = () => {
    const nav = [
      { g: 'Go to', label: 'Overview', ic: 'dashboard', run: () => go('dashboard') },
      { g: 'Go to', label: 'Board', ic: 'board', run: () => go('board') },
      { g: 'Go to', label: 'List', ic: 'list', run: () => go('list') },
      { g: 'Go to', label: 'Calendar', ic: 'calendar', run: () => go('calendar') },
      { g: 'Go to', label: 'Settings', ic: 'settings', run: () => go('settings') },
      ...Object.entries(SCOPES).map(([k, v]) => ({ g: 'Lists', label: v.label, ic: v.icon, run: () => go(['board', 'list', 'calendar'].includes(state.view) ? state.view : 'board', { type: k }) })),
      ...state.projects.map((p) => ({ g: 'Projects', label: `${p.icon} ${p.name}`, ic: 'board', run: () => go(['board', 'list', 'calendar'].includes(state.view) ? state.view : 'board', { type: 'project', id: p._id }) })),
      { g: 'Actions', label: 'Create a new task', ic: 'plus', hint: 'N', run: () => actions['new-task']() },
      { g: 'Actions', label: 'Create a new project', ic: 'plus', run: () => actions['new-project']() },
      { g: 'Actions', label: isDark() ? 'Switch to light theme' : 'Switch to dark theme', ic: isDark() ? 'sun' : 'moon', run: () => actions['toggle-theme']() },
      { g: 'Actions', label: 'Sign out', ic: 'logout', run: () => actions.logout() },
    ];
    return nav;
  };
  const o = openOverlay(`<div class="palette" role="dialog" aria-modal="true" aria-label="Command palette"><input placeholder="Search tasks or type a command…" aria-label="Command"><ul></ul></div>`);
  const input = o.el.querySelector('input'), ul = o.el.querySelector('ul');
  let list = [], sel = 0;
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const cmds = items().filter((i) => !q || i.label.toLowerCase().includes(q));
    const tasks = q ? visibleTasks({ ignoreScope: true }).filter((t) => t.title.toLowerCase().includes(q)).slice(0, 6)
      .map((t) => ({ g: 'Tasks', label: t.title, ic: 'checkCircle', hint: t.status.replace('_', ' '), run: () => actions['open-task']({ dataset: { id: t._id } }) })) : [];
    list = [...tasks, ...cmds].slice(0, 14);
    sel = Math.min(sel, Math.max(0, list.length - 1));
    let last = '';
    ul.innerHTML = list.map((it, i) => { const head = it.g !== last ? `<li class="grp">${esc(it.g)}</li>` : ''; last = it.g; return `${head}<li class="${i === sel ? 'sel' : ''}"><button data-i="${i}">${icon(it.ic, 16)}${esc(it.label)}${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</button></li>`; }).join('') || '<li class="grp">No matches</li>';
  };
  const run = (i) => { const it = list[i]; if (!it) return; o.close(); setTimeout(it.run, 0); };
  input.addEventListener('input', () => { sel = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(list.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
  });
  ul.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) run(Number(b.dataset.i)); });
  draw(); input.focus();
}
