/* Application state, data access and derived selectors */
import { api } from './api.js';
import { startOfDay, addDays } from './util.js';

export const state = {
  user: null,
  tasks: [], archived: [], projects: [], stats: null,
  notifications: [], unread: 0,
  view: 'dashboard',
  scope: { type: 'all' },            // all | today | upcoming | overdue | completed | archived | project
  filters: { search: '', priority: '', tag: '', mine: false },
  listSort: { by: 'order', dir: 'asc' }, listGroup: 'status',
  calMonth: new Date(),
  selected: new Set(),
  loading: true,
};

const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const notifyChange = () => listeners.forEach((fn) => fn());

/* ---------- loading ---------- */
export async function loadTasks() {
  const { tasks } = await api.get('/tasks?limit=1000');
  state.tasks = tasks;
  if (state.scope.type === 'archived') await loadArchived(false);
}
export async function loadArchived(emit = true) {
  const { tasks } = await api.get('/tasks?archived=true&limit=1000');
  state.archived = tasks;
  if (emit) notifyChange();
}
export async function loadProjects() { state.projects = (await api.get('/projects')).projects; }
export async function loadStats() { state.stats = await api.get(`/stats?tzOffset=${new Date().getTimezoneOffset()}`); }
export async function loadNotifications() {
  const r = await api.get('/notifications');
  state.notifications = r.notifications; state.unread = r.unread;
}
export async function loadAll() {
  await Promise.all([loadTasks(), loadProjects(), loadNotifications()]);
  if (state.view === 'dashboard') await loadStats();
  state.loading = false;
}

/* ---------- mutations ---------- */
export function upsertTask(t) {
  const list = t.archived ? state.archived : state.tasks;
  const other = t.archived ? state.tasks : state.archived;
  const oi = other.findIndex((x) => x._id === t._id);
  if (oi > -1) other.splice(oi, 1);
  const i = list.findIndex((x) => x._id === t._id);
  if (i > -1) list[i] = { ...list[i], ...t }; else list.push(t);
}
export const findTask = (id) => state.tasks.find((t) => t._id === id) || state.archived.find((t) => t._id === id);

/** Optimistic PATCH: updates the UI immediately, rolls back on failure. */
export async function patchTask(id, patch) {
  const t = findTask(id);
  const backup = t ? { ...t } : null;
  if (t) Object.assign(t, optimistic(patch, t));
  notifyChange();
  try {
    const { task } = await api.patch(`/tasks/${id}`, patch);
    upsertTask(task);
    notifyChange();
    return task;
  } catch (e) {
    if (t && backup) Object.assign(t, backup);
    notifyChange();
    throw e;
  }
}
function optimistic(patch, t) {
  const p = { ...patch };
  if (p.status) { p.completed = p.status === 'done'; if (p.completed) p.completedAt = new Date().toISOString(); }
  if (t.dueDate !== undefined && p.dueDate !== undefined) p.isOverdue = false;
  return p;
}
export async function createTask(body) {
  const { task } = await api.post('/tasks', body);
  upsertTask(task); notifyChange();
  return task;
}
export async function removeTask(id) {
  await api.del(`/tasks/${id}`);
  state.tasks = state.tasks.filter((t) => t._id !== id);
  state.archived = state.archived.filter((t) => t._id !== id);
  state.selected.delete(id);
  notifyChange();
}

/* ---------- selectors ---------- */
export const me = () => state.user && state.user.id;
export const isMine = (t) => (t.assignee ? t.assignee._id === me() : t.userId === me());
const isOpen = (t) => t.status !== 'done';

export function scopeFilter(t, scope = state.scope) {
  const now = new Date();
  const today = startOfDay();
  const due = t.dueDate ? new Date(t.dueDate) : null;
  switch (scope.type) {
    case 'today': return isOpen(t) && due && due < addDays(today, 1);
    case 'upcoming': return isOpen(t) && due && due >= addDays(today, 1) && due < addDays(today, 8);
    case 'overdue': return isOpen(t) && due && due < now;
    case 'completed': return t.status === 'done';
    case 'project': return t.project && t.project._id === scope.id;
    default: return true;
  }
}

export function visibleTasks({ ignoreScope = false } = {}) {
  const f = state.filters;
  const q = f.search.trim().toLowerCase();
  const base = state.scope.type === 'archived' ? state.archived : state.tasks;
  return base.filter((t) => {
    if (!ignoreScope && state.scope.type !== 'archived' && !scopeFilter(t)) return false;
    if (f.priority && t.priority !== f.priority) return false;
    if (f.tag && !(t.tags || []).includes(f.tag)) return false;
    if (f.mine && !isMine(t)) return false;
    if (q && !(`${t.title} ${t.description || ''} ${(t.tags || []).join(' ')}`.toLowerCase().includes(q))) return false;
    return true;
  });
}

export function counts() {
  const c = { all: 0, today: 0, upcoming: 0, overdue: 0, completed: 0 };
  for (const t of state.tasks) {
    c.all += 1;
    for (const k of ['today', 'upcoming', 'overdue', 'completed']) if (scopeFilter(t, { type: k })) c[k] += 1;
  }
  return c;
}
export const allTags = () => [...new Set(state.tasks.flatMap((t) => t.tags || []))].sort();
export const projectById = (id) => state.projects.find((p) => p._id === id);
export const currentProject = () => (state.scope.type === 'project' ? projectById(state.scope.id) : null);
export const runningTimerTask = () => state.tasks.find((t) => t.timerStartedAt && t.timerUser === me());

export const SCOPES = {
  all: { label: 'All tasks', icon: 'inbox' }, today: { label: 'Today', icon: 'target' }, upcoming: { label: 'Upcoming', icon: 'calendar' },
  overdue: { label: 'Overdue', icon: 'alert' }, completed: { label: 'Completed', icon: 'checkCircle' }, archived: { label: 'Archive', icon: 'archive' },
};
