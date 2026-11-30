import { api, getToken, setToken } from './api.js';
import {
  state, subscribe, notifyChange, loadAll, loadTasks, loadProjects, loadStats, loadNotifications, loadArchived,
  counts, allTags, SCOPES, currentProject, runningTimerTask, findTask, patchTask,
} from './store.js';
import { esc, icon, avatar, debounce, fmtDuration, endOfDay, $, $$ } from './util.js';
import { actions, registerActions, toast, confirmDialog, closeTopOverlay, hasOverlay } from './ui.js';
import { applyTheme, isDark } from './theme.js';
import { renderDashboard } from './views/dashboard.js';
import { renderBoard, bindBoard } from './views/board.js';
import { renderList, bindList } from './views/list.js';
import { renderCalendar, bindCalendar } from './views/calendar.js';
import { renderSettings, bindSettings } from './views/settings.js';
import { openTask, closeTask, isTaskOpen, refreshOpenTask } from './components/taskModal.js';
import './components/projectModal.js';
import { openPalette } from './components/palette.js';
import { ago } from './util.js';

const root = document.getElementById('root');
const VIEWS = ['dashboard', 'board', 'list', 'calendar', 'settings'];
let notifOpen = false;

/* ------------------------------------------------------------------ routing */
function parseHash() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const [view, scope] = path.split('/');
  return { view: VIEWS.includes(view) ? view : null, scope: scope || 'all', query: new URLSearchParams(query || '') };
}
function scopeFromString(s) {
  if (s && s.startsWith('project:')) return { type: 'project', id: s.slice(8) };
  return { type: SCOPES[s] ? s : 'all' };
}
const scopeToString = (sc) => (sc.type === 'project' ? `project:${sc.id}` : sc.type);
export function go(view, scope = state.scope) {
  const next = `#/${view}${view === 'dashboard' || view === 'settings' ? '' : `/${scopeToString(scope)}`}`;
  if (location.hash === next) applyRoute(); else location.hash = next;
}

async function applyRoute() {
  const r = parseHash();
  const prevScope = scopeToString(state.scope), prevView = state.view;
  state.view = r.view || (state.user && state.user.preferences.defaultView) || 'dashboard';
  state.scope = scopeFromString(r.scope);
  state.selected.clear();
  document.getElementById('app')?.classList.remove('nav-open');
  try {
    if (state.scope.type === 'archived') await loadArchived(false);
    if (state.view === 'dashboard') await loadStats();
  } catch (e) { toast(e.message, 'error'); }
  notifyChange();
  if (r.query.get('new')) { history.replaceState(null, '', `#/${state.view}/${r.scope}`); openTask({ status: 'todo' }); }
  if (prevView !== state.view || prevScope !== scopeToString(state.scope)) window.scrollTo(0, 0);
}

/* ------------------------------------------------------------------ shell */
function shell() {
  root.innerHTML = `<div class="app" id="app">
    <aside class="sidebar" id="sidebar" aria-label="Main navigation"></aside>
    <div class="scrim" data-action="close-nav"></div>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" data-action="open-nav" aria-label="Open menu">${icon('menu')}</button>
        <label class="search">${icon('search')}<span class="sr-only">Search tasks</span><input id="search" type="search" placeholder="Search tasks, notes and tags" autocomplete="off"><span class="kbd hint">/</span></label>
        <div class="topbar-right">
          <div id="timerSlot"></div>
          <button class="btn primary" data-action="new-task">${icon('plus')}<span>New task</span></button>
          <button class="icon-btn" data-action="palette" aria-label="Command palette" title="Command palette (Ctrl K)">${icon('command')}</button>
          <button class="icon-btn" data-action="toggle-theme" id="themeBtn" aria-label="Toggle theme"></button>
          <div style="position:relative"><button class="icon-btn" data-action="notifs" id="bell" aria-label="Notifications" aria-haspopup="true"></button><div id="notifPop"></div></div>
        </div>
      </header>
      <main class="content" id="content" tabindex="-1"></main>
    </div></div>`;
  $('#search').addEventListener('input', debounce((e) => {
    state.filters.search = e.target.value;
    if ((state.view === 'dashboard' || state.view === 'settings') && e.target.value) go('list', { type: 'all' }); else renderContent();
  }, 120));
}

function renderSidebar() {
  const c = counts();
  const sc = state.scope;
  const active = (type, id) => (state.view !== 'dashboard' && state.view !== 'settings' && sc.type === type && (!id || sc.id === id) ? 'active' : '');
  const view = ['board', 'list', 'calendar'].includes(state.view) ? state.view : 'board';
  const smart = ['all', 'today', 'upcoming', 'overdue', 'completed'].map((k) => `<button class="nav-item ${active(k)}" data-action="goto-scope" data-scope="${k}">${icon(SCOPES[k].icon)}${SCOPES[k].label}<span class="count ${k === 'overdue' && c.overdue ? 'alert' : ''}">${c[k] || ''}</span></button>`).join('');
  $('#sidebar').innerHTML = `
    <div class="brand"><span class="brand-mark">TF</span><span class="brand-name">TaskFlow</span></div>
    <nav class="nav-group"><button class="nav-item ${state.view === 'dashboard' ? 'active' : ''}" data-action="goto-view" data-view="dashboard">${icon('dashboard')}Overview</button></nav>
    <div class="nav-title">Tasks</div><nav class="nav-group">${smart}
      <button class="nav-item ${active('archived')}" data-action="goto-scope" data-scope="archived">${icon('archive')}Archive</button></nav>
    <div class="nav-title">Projects <button class="icon-btn" style="width:24px;height:24px" data-action="new-project" aria-label="New project">${icon('plus', 16)}</button></div>
    <nav class="nav-group">${state.projects.map((p) => `<button class="nav-item ${active('project', p._id)}" data-action="goto-project" data-id="${p._id}"><span class="proj-emoji">${esc(p.icon)}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</span>${p.members.length ? `<span style="color:var(--ink-3)" title="Shared">${icon('users', 14)}</span>` : ''}<span class="count">${p.counts.open || ''}</span></button>`).join('')
      || '<p class="muted" style="padding:2px 10px;margin:0;font-size:13px">Group related tasks into projects.</p>'}</nav>
    <div class="sidebar-foot"><button class="user-card" data-action="goto-view" data-view="settings" aria-label="Settings">${avatar(state.user, 'lg')}<span><b>${esc(state.user.username)}</b><small>${esc(state.user.email)}</small></span><span style="margin-left:auto;color:var(--ink-3)">${icon('settings')}</span></button></div>`;
  $('#sidebar').dataset.view = view;
}

function renderChrome() {
  renderSidebar();
  $('#themeBtn').innerHTML = icon(isDark() ? 'sun' : 'moon');
  $('#bell').innerHTML = `${icon('bell')}${state.unread ? `<span class="badge-dot">${state.unread > 9 ? '9+' : state.unread}</span>` : ''}`;
  renderTimer();
  renderNotifs();
}

let timerInt = null;
function renderTimer() {
  const t = runningTimerTask();
  const slot = $('#timerSlot');
  clearInterval(timerInt);
  if (!t) { slot.innerHTML = ''; return; }
  const el = () => (t.timeSpent || 0) + (Date.now() - new Date(t.timerStartedAt)) / 1000;
  slot.innerHTML = `<div class="timer-pill"><span class="dot"></span><span class="t">${esc(t.title)}</span><b id="tpTime">${fmtDuration(el())}</b><button class="icon-btn" style="width:28px;height:28px;color:inherit" data-action="stop-timer" data-id="${t._id}" aria-label="Stop timer">${icon('pause', 15)}</button></div>`;
  timerInt = setInterval(() => { const n = $('#tpTime'); if (n) n.textContent = fmtDuration(el()); }, 1000);
}

const NOTIF_ICON = { assigned: 'users', comment: 'message', reminder: 'bell', overdue: 'alert', invite: 'users', info: 'bell' };
function renderNotifs() {
  const pop = $('#notifPop');
  if (!notifOpen) { pop.innerHTML = ''; return; }
  pop.innerHTML = `<div class="pop" role="menu"><div class="pop-head">Notifications<span style="display:flex;gap:4px"><button class="btn sm ghost" data-action="notif-read-all">Mark all read</button><button class="btn sm ghost" data-action="notif-clear">Clear</button></span></div>
    ${state.notifications.length ? state.notifications.map((n) => `<button class="notif ${n.read ? '' : 'unread'}" data-action="notif-open" data-id="${n._id}" data-task="${n.task || ''}"><span class="ic">${icon(NOTIF_ICON[n.type] || 'bell', 16)}</span><span><span>${esc(n.message)}</span><small>${ago(n.createdAt)}</small></span></button>`).join('')
      : '<div class="empty"><div style="font-size:28px">🔔</div><p style="margin:0">You’re all caught up.</p></div>'}</div>`;
}

/* ------------------------------------------------------------------ content */
function pageHead() {
  const p = currentProject();
  const sc = state.scope;
  const title = p ? `<span class="proj-emoji" style="font-size:26px;width:auto">${esc(p.icon)}</span>${esc(p.name)}` : esc(SCOPES[sc.type].label);
  const sub = p ? (p.description ? esc(p.description) : `${p.counts.open} open · ${p.counts.done} done`) : { all: 'Everything you’re working on', today: 'Due today, plus anything overdue', upcoming: 'Due in the next 7 days', overdue: 'Past their due date', completed: 'Finished tasks', archived: 'Tasks you’ve put away' }[sc.type];
  const f = state.filters;
  const hasFilter = f.priority || f.tag || f.mine || f.search;
  return `<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div>
    <div class="head-actions">
      ${p ? `<button class="btn sm" data-action="project-members" data-id="${p._id}">${icon('users', 16)}${p.members.length ? `${p.members.length + 1} people` : 'Share'}</button><button class="btn sm" data-action="edit-project" data-id="${p._id}">${icon('edit', 16)}Edit</button>` : ''}
      <div class="seg" role="tablist" aria-label="View">${[['board', 'Board'], ['list', 'List'], ['calendar', 'Calendar']].map(([v, l]) => `<button role="tab" aria-selected="${state.view === v}" class="${state.view === v ? 'active' : ''}" data-action="goto-view" data-view="${v}">${icon(v)}${l}</button>`).join('')}</div></div></div>
    <div class="filters"><select class="select sm" data-filter="priority" aria-label="Priority"><option value="">Any priority</option>${['urgent', 'high', 'medium', 'low'].map((x) => `<option value="${x}" ${f.priority === x ? 'selected' : ''}>${x[0].toUpperCase() + x.slice(1)}</option>`).join('')}</select>
      <select class="select sm" data-filter="tag" aria-label="Tag"><option value="">Any tag</option>${allTags().map((x) => `<option value="${esc(x)}" ${f.tag === x ? 'selected' : ''}>#${esc(x)}</option>`).join('')}</select>
      <button class="toggle ${f.mine ? 'on' : ''}" data-action="toggle-mine" aria-pressed="${f.mine}">${icon('users', 15)}Assigned to me</button>
      ${hasFilter ? `<button class="btn sm ghost" data-action="clear-filters">${icon('x', 14)}Clear filters</button>` : ''}</div>`;
}

function renderContent() {
  const c = $('#content');
  if (state.loading) { c.innerHTML = '<div class="empty muted">Loading…</div>'; return; }
  const v = state.view;
  const scrollY = window.scrollY;
  const boardScroll = $('.board', c) ? $('.board', c).scrollLeft : 0;
  if (v === 'dashboard') c.innerHTML = renderDashboard();
  else if (v === 'settings') c.innerHTML = renderSettings();
  else {
    const body = v === 'board' ? renderBoard() : v === 'list' ? renderList() : renderCalendar();
    c.innerHTML = state.tasks.length || state.scope.type === 'archived' || state.scope.type === 'project' ? pageHead() + body : body;
  }
  if (boardScroll && $('.board', c)) $('.board', c).scrollLeft = boardScroll;
  window.scrollTo(0, scrollY);
}

subscribe(() => { if (!state.user) return; renderChrome(); renderContent(); });

/* ------------------------------------------------------------------ actions */
registerActions({
  'goto-view': (el) => go(el.dataset.view, ['dashboard', 'settings'].includes(el.dataset.view) ? undefined : state.scope),
  'goto-scope': (el) => go(['board', 'list', 'calendar'].includes(state.view) ? state.view : 'board', { type: el.dataset.scope }),
  'goto-project': (el) => go(['board', 'list', 'calendar'].includes(state.view) ? state.view : 'board', { type: 'project', id: el.dataset.id }),
  'new-task': (el) => {
    const d = { status: (el && el.dataset && el.dataset.status) || 'todo' };
    const p = currentProject(); if (p) d.project = p._id;
    if (state.scope.type === 'today') d.dueDate = endOfDay().toISOString();
    openTask(d);
  },
  'cal-day': (el, e) => { if (e.target.closest('.cal-chip')) return; const d = new Date(el.dataset.day); d.setHours(23, 59, 0, 0); const p = currentProject(); openTask({ status: 'todo', dueDate: d.toISOString(), ...(p ? { project: p._id } : {}) }); },
  'toggle-theme': async () => {
    const next = isDark() ? 'light' : 'dark';
    applyTheme(next); state.user.preferences.theme = next; renderChrome();
    api.patch('/auth/me', { preferences: { theme: next } }).catch(() => {});
    if (state.view === 'settings') renderContent();
  },
  palette: () => openPalette(),
  'open-nav': () => $('#app').classList.add('nav-open'),
  'close-nav': () => $('#app').classList.remove('nav-open'),
  'toggle-mine': () => { state.filters.mine = !state.filters.mine; notifyChange(); },
  'clear-filters': () => { state.filters = { search: '', priority: '', tag: '', mine: false }; $('#search').value = ''; notifyChange(); },
  'filter-tag': (el) => { state.filters.tag = el.dataset.tag; go('list', { type: 'all' }); },
  'stop-timer': async (el) => { try { await api.post(`/tasks/${el.dataset.id}/timer/stop`); await loadTasks(); notifyChange(); } catch (e) { toast(e.message, 'error'); } },
  logout: async () => { if (await confirmDialog({ title: 'Sign out?', text: 'You’ll need to sign in again to see your tasks.', ok: 'Sign out' })) { setToken(null); location.href = '/login.html'; } },
  notifs: async () => { notifOpen = !notifOpen; if (notifOpen) await loadNotifications().catch(() => {}); renderChrome(); },
  'notif-read-all': async () => { await api.post('/notifications/read-all'); await loadNotifications(); renderChrome(); },
  'notif-clear': async () => { await api.del('/notifications'); await loadNotifications(); renderChrome(); },
  'notif-open': async (el) => {
    api.post(`/notifications/${el.dataset.id}/read`).then(loadNotifications).then(renderChrome).catch(() => {});
    notifOpen = false; renderNotifs();
    if (el.dataset.task) openTask(el.dataset.task);
  },
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) { if (el.tagName === 'A') e.preventDefault(); actions[el.dataset.action](el, e); }
  if (notifOpen && !e.target.closest('#notifPop') && !e.target.closest('#bell')) { notifOpen = false; renderNotifs(); }
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.card[data-action]')) { e.preventDefault(); e.target.click(); return; }
  if (e.key === 'Escape') { if (notifOpen) { notifOpen = false; renderNotifs(); } else closeTopOverlay(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if (e.target.matches('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || hasOverlay()) return;
  const k = e.key.toLowerCase();
  if (k === 'n') { e.preventDefault(); actions['new-task'](); }
  else if (k === '/') { e.preventDefault(); $('#search').focus(); }
  else if ('1234'.includes(k) && k) { const v = ['dashboard', 'board', 'list', 'calendar'][Number(k) - 1]; go(v, v === 'dashboard' ? undefined : state.scope); }
});

// filter selects + list bulk bar (delegated on #content)
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-filter]')) { state.filters[e.target.dataset.filter] = e.target.value; notifyChange(); }
  if (e.target.matches('[data-group]')) { state.listGroup = e.target.value; notifyChange(); }
  if (e.target.matches('[data-sel]')) { e.target.checked ? state.selected.add(e.target.dataset.sel) : state.selected.delete(e.target.dataset.sel); renderContent(); }
  if (e.target.matches('[data-bulk-priority]') && e.target.value) bulk('priority', e.target.value);
});
document.addEventListener('click', (e) => { const b = e.target.closest('[data-bulk]'); if (b) bulk(b.dataset.bulk); });

async function bulk(kind, value) {
  const ids = [...state.selected];
  if (!ids.length) return;
  try {
    if (kind === 'clear') { state.selected.clear(); return notifyChange(); }
    if (kind === 'delete' && !await confirmDialog({ title: `Delete ${ids.length} task${ids.length > 1 ? 's' : ''}?`, text: 'This can’t be undone.', ok: 'Delete', danger: true })) return;
    const body = { ids, action: kind === 'done' ? 'status' : kind };
    if (kind === 'done') body.value = 'done';
    if (kind === 'priority') body.value = value;
    if (kind === 'archive') body.value = state.scope.type !== 'archived';
    await api.post('/tasks/bulk', body);
    state.selected.clear();
    await Promise.all([loadTasks(), loadProjects(), state.scope.type === 'archived' ? loadArchived(false) : null]);
    notifyChange(); toast('Done');
  } catch (e) { toast(e.message, 'error'); }
}

/* ------------------------------------------------------------------ realtime */
function connectSocket() {
  if (!window.io) return;
  const socket = window.io({ auth: { token: getToken() } });
  const refresh = debounce(async (id) => {
    try {
      await Promise.all([loadTasks(), loadProjects(), loadNotifications(), state.view === 'dashboard' ? loadStats() : null]);
      notifyChange();
      if (!id || isTaskOpen(id)) refreshOpenTask();
    } catch { /* offline */ }
  }, 250);
  ['task:created', 'task:updated', 'task:deleted', 'project:updated'].forEach((ev) => socket.on(ev, (p) => refresh(p && p.id)));
  socket.on('notification', (n) => { toast(n.message); refresh(); });
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  if (!getToken()) { location.href = '/login.html'; return; }
  try { state.user = (await api.get('/auth/me')).user; } catch { setToken(null); location.href = '/login.html'; return; }
  applyTheme(state.user.preferences.theme || 'system');
  shell();
  bindBoard(root); bindCalendar(root); bindSettings(root); bindList(root);
  const r = parseHash();
  state.view = r.view || state.user.preferences.defaultView || 'dashboard';
  state.scope = scopeFromString(r.scope);
  renderChrome(); renderContent();
  try { await loadAll(); } catch (e) { toast(e.message, 'error'); state.loading = false; }
  await applyRoute();
  connectSocket();
  window.addEventListener('hashchange', applyRoute);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.user.preferences.theme === 'system') { applyTheme('system'); renderChrome(); } });
  // refresh "overdue" states and counters while the tab stays open
  setInterval(() => { if (!document.hidden && !hasOverlay()) notifyChange(); }, 5 * 60 * 1000);
}
boot();
