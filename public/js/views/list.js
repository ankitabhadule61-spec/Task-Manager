import { state, visibleTasks, patchTask, notifyChange, projectById } from '../store.js';
import { esc, icon, avatar, STATUSES, PRIORITIES, priorityLabel, statusLabel } from '../util.js';
import { PRIO_COLOR, STATUS_COLOR, dueMeta, tagChips, subProgress, emptyState } from '../components/parts.js';
import { registerActions, toast } from '../ui.js';

const RANK = { urgent: 4, high: 3, medium: 2, low: 1 };
const sorters = {
  order: (a, b) => a.order - b.order,
  title: (a, b) => a.title.localeCompare(b.title),
  priority: (a, b) => RANK[a.priority] - RANK[b.priority],
  due: (a, b) => (a.dueDate ? +new Date(a.dueDate) : Infinity) - (b.dueDate ? +new Date(b.dueDate) : Infinity),
  created: (a, b) => +new Date(a.createdAt) - +new Date(b.createdAt),
};

function groupOf(t) {
  switch (state.listGroup) {
    case 'status': return [STATUSES.findIndex((s) => s.id === t.status), statusLabel(t.status), STATUS_COLOR[t.status]];
    case 'priority': return [4 - RANK[t.priority], `${priorityLabel(t.priority)} priority`, PRIO_COLOR[t.priority]];
    case 'project': return [t.project ? t.project.name : '~', t.project ? `${t.project.icon} ${t.project.name}` : 'No project', null];
    default: return [0, '', null];
  }
}

const th = (key, label, cls = '') => {
  const s = state.listSort;
  return `<button class="${cls} ${s.by === key ? 'sorted' : ''}" data-action="sort" data-by="${key}">${label}${s.by === key ? icon(s.dir === 'asc' ? 'up' : 'down', 13) : ''}</button>`;
};

function row(t) {
  const sp = subProgress(t);
  const done = t.status === 'done';
  return `<div class="trow ${done ? 'done' : ''}">
    <input type="checkbox" class="sel" data-sel="${t._id}" ${state.selected.has(t._id) ? 'checked' : ''} aria-label="Select ${esc(t.title)}">
    <button class="check ${done ? 'on' : ''}" data-action="toggle-done" data-id="${t._id}" aria-label="${done ? 'Mark as not done' : 'Mark as done'}">${icon('check')}</button>
    <button class="ttl" data-action="open-task" data-id="${t._id}"><b>${esc(t.title)}</b>${(t.tags || []).length ? `<small>${tagChips(t, 4)}</small>` : ''}</button>
    <span class="c-proj">${t.project ? `<span class="chip">${esc(t.project.icon)} ${esc(t.project.name)}</span>` : '<span class="muted">—</span>'}</span>
    <span class="c-prio"><span class="prio" style="--c:${PRIO_COLOR[t.priority]}">${priorityLabel(t.priority)}</span></span>
    <span class="c-due">${dueMeta(t) || '<span class="muted">—</span>'}</span>
    <span class="c-prog">${sp ? `<span class="meta-i muted">${icon('checkCircle')}${sp.done}/${sp.total}</span>` : ''}</span>
    <span>${avatar(t.assignee, 'sm')}</span>
  </div>`;
}

export function renderList() {
  const tasks = visibleTasks();
  const { by, dir } = state.listSort;
  const cmp = sorters[by] || sorters.order;
  tasks.sort((a, b) => (dir === 'asc' ? cmp(a, b) : -cmp(a, b)));

  const toolbar = `<div class="filters" style="margin-top:-6px"><label class="muted" for="grp">Group by</label>
    <select class="select sm" id="grp" data-group>${[['status', 'Status'], ['priority', 'Priority'], ['project', 'Project'], ['none', 'Nothing']].map(([v, l]) => `<option value="${v}" ${state.listGroup === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <span class="muted" style="margin-left:auto">${tasks.length} task${tasks.length === 1 ? '' : 's'}</span></div>`;

  if (!tasks.length) return toolbar + emptyState(state.scope.type === 'archived' ? 'Nothing archived' : 'No tasks here', 'Try a different filter, or add a new task.', `<button class="btn primary" data-action="new-task">${icon('plus')}New task</button>`);

  const groups = new Map();
  tasks.forEach((t) => { const [k, label, color] = groupOf(t); if (!groups.has(k)) groups.set(k, { label, color, items: [] }); groups.get(k).items.push(t); });
  const ordered = [...groups.entries()].sort((a, b) => (a[0] > b[0] ? 1 : -1));

  const head = `<div class="trow head"><span></span><span></span>${th('title', 'Task')}<span class="c-proj">Project</span>${th('priority', 'Priority', 'c-prio')}${th('due', 'Due', 'c-due')}<span class="c-prog">Subtasks</span><span></span></div>`;
  const body = ordered.map(([, g]) => (g.label ? `<div class="trow group">${g.color ? `<span class="status-dot" style="--c:${g.color};align-self:center"></span>` : ''}<span style="align-self:center">${esc(g.label)}</span><span class="n" style="align-self:center">${g.items.length}</span></div>` : '') + g.items.map(row).join('')).join('');
  return `${toolbar}<div class="table" role="table">${head}${body}</div>${bulkBar()}`;
}

export function bulkBar() {
  const n = state.selected.size;
  if (!n) return '';
  return `<div class="bulkbar" role="toolbar" aria-label="Bulk actions"><b>${n} selected</b>
    <button class="btn" data-bulk="done">${icon('check')}Complete</button>
    <select class="select" data-bulk-priority aria-label="Set priority"><option value="">Priority…</option>${PRIORITIES.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select>
    <button class="btn" data-bulk="archive">${icon('archive')}${state.scope.type === 'archived' ? 'Restore' : 'Archive'}</button>
    <button class="btn" data-bulk="delete">${icon('trash')}Delete</button>
    <button class="icon-btn" data-bulk="clear" aria-label="Clear selection" style="color:inherit">${icon('x')}</button></div>`;
}

registerActions({
  sort: (el) => {
    const by = el.dataset.by;
    state.listSort = state.listSort.by === by ? { by, dir: state.listSort.dir === 'asc' ? 'desc' : 'asc' } : { by, dir: 'asc' };
    notifyChange();
  },
  'toggle-done': async (el) => {
    const t = [...state.tasks, ...state.archived].find((x) => x._id === el.dataset.id);
    try { await patchTask(el.dataset.id, { status: t.status === 'done' ? 'todo' : 'done' }); } catch (e) { toast(e.message, 'error'); }
  },
});

// list view uses delegated listeners from app.js; nothing extra to bind
export function bindList() {}
