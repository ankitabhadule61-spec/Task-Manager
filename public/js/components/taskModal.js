/* Task drawer: create + edit with autosave */
import { api } from '../api.js';
import { state, findTask, upsertTask, createTask, removeTask, notifyChange, projectById, me, loadArchived } from '../store.js';
import { esc, icon, avatar, STATUSES, PRIORITIES, FREQ, toLocalInput, fromLocalInput, endOfDay, addDays, ago, fmtDuration, statusLabel, $ } from '../util.js';
import { openOverlay, toast, confirmDialog, registerActions } from '../ui.js';

let drawer = null, t = null, isNew = false, tick = null, current = null;
const opts = (list, val) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`).join('');

function assigneeOptions() {
  const p = t.project && projectById(t.project._id || t.project);
  const people = new Map([[me(), state.user]]);
  if (p) { people.set(p.owner._id, p.owner); p.members.forEach((m) => people.set(m._id, m)); }
  return [['', 'Unassigned'], ...[...people].map(([id, u]) => [id, id === me() ? `${u.username} (you)` : u.username])];
}

function elapsed() { return (t.timeSpent || 0) + (t.timerStartedAt ? (Date.now() - new Date(t.timerStartedAt)) / 1000 : 0); }

function html() {
  const subs = t.subtasks || [];
  const done = subs.filter((s) => s.done).length;
  const running = !!t.timerStartedAt;
  const pid = t.project && (t.project._id || t.project);
  return `<div class="drawer" role="dialog" aria-modal="true" aria-label="Task details">
    <div class="drawer-head">
      <span class="crumb">${isNew ? 'New task' : t.project ? `${esc(t.project.icon || '')} ${esc(t.project.name)}` : 'Task'}</span>
      <div class="sp">
        ${isNew ? '' : `<button class="btn sm ${t.status === 'done' ? '' : 'primary'}" data-t="toggle">${icon('check')}${t.status === 'done' ? 'Reopen' : 'Mark done'}</button>
        <button class="icon-btn" data-t="duplicate" title="Duplicate" aria-label="Duplicate task">${icon('copy')}</button>
        <button class="icon-btn" data-t="archive" title="${t.archived ? 'Restore' : 'Archive'}" aria-label="${t.archived ? 'Restore' : 'Archive'} task">${icon('archive')}</button>
        <button class="icon-btn" data-t="delete" title="Delete" aria-label="Delete task" style="color:var(--danger)">${icon('trash')}</button>`}
        <button class="icon-btn" data-t="close" aria-label="Close">${icon('x')}</button>
      </div></div>
    <div class="drawer-body">
      <div class="drawer-main">
        <input class="title-input" data-f="title" value="${esc(t.title || '')}" placeholder="What needs to be done?" maxlength="200" aria-label="Title">
        <textarea class="desc" data-f="description" placeholder="Add notes, links or details…" aria-label="Description">${esc(t.description || '')}</textarea>

        <div class="sec"><div class="sec-title">Subtasks ${subs.length ? `<small>${done} of ${subs.length} done</small>` : ''}</div>
          ${subs.length ? `<div class="progress" style="margin-bottom:8px"><i style="width:${(done / subs.length) * 100}%;--c:var(--ok)"></i></div>` : ''}
          ${subs.map((s, i) => `<div class="sub-row ${s.done ? 'done' : ''}"><button class="check ${s.done ? 'on' : ''}" data-t="sub-toggle" data-i="${i}" aria-label="Toggle subtask">${icon('check')}</button><span class="t">${esc(s.title)}</span><button class="icon-btn" data-t="sub-del" data-i="${i}" aria-label="Remove subtask">${icon('x', 14)}</button></div>`).join('')}
          <div class="inline-add"><input class="input sm" data-t-sub placeholder="Add a subtask and press Enter" maxlength="200"></div></div>

        ${isNew ? '' : `
        <div class="sec"><div class="sec-title">Time tracking ${t.estimateMinutes ? `<small>Estimate ${t.estimateMinutes}m</small>` : ''}</div>
          <div class="timer-box ${running ? 'running' : ''}"><div class="big" id="elapsed">${fmtDuration(elapsed())}</div>
            <button class="btn sm ${running ? '' : 'primary'}" data-t="timer">${icon(running ? 'pause' : 'play', 14)}${running ? 'Stop' : 'Start timer'}</button>
            <span class="muted" style="margin-left:auto">${running ? 'Tracking now' : 'Total time logged'}</span></div></div>

        <div class="sec"><div class="sec-title">Comments <small>${(t.comments || []).length}</small></div>
          ${(t.comments || []).map((c) => `<div class="comment">${avatar(c.user)}<div class="bubble"><span class="who">${esc(c.user ? c.user.username : 'Someone')}</span><span class="when">${ago(c.createdAt)}</span>
            ${c.user && c.user._id === me() ? `<button class="icon-btn" style="width:22px;height:22px;float:right" data-t="c-del" data-id="${c._id}" aria-label="Delete comment">${icon('x', 13)}</button>` : ''}<p>${esc(c.text)}</p></div></div>`).join('')}
          <div class="inline-add"><input class="input" data-t-comment placeholder="Write a comment…" maxlength="2000"><button class="btn" data-t="comment">Post</button></div></div>

        <div class="sec"><div class="sec-title">${icon('history', 16)} Activity</div>
          <div class="activity">${[...(t.activity || [])].reverse().slice(0, 8).map((a) => `<div>${avatar(a.user, 'sm')}<span><b>${esc(a.user ? a.user.username : 'Someone')}</b> ${esc(a.action)}${a.detail ? `: ${esc(a.detail)}` : ''}</span><time>${ago(a.at)}</time></div>`).join('') || '<span class="muted">No activity yet</span>'}</div></div>`}
        ${isNew ? `<div style="margin-top:28px;display:flex;gap:8px"><button class="btn primary" data-t="create">Create task</button><button class="btn" data-t="close">Cancel</button></div>` : ''}
      </div>

      <aside class="drawer-side">
        <div class="side-field"><span class="lbl">Status</span><select class="select" data-f="status">${opts(STATUSES.map((s) => [s.id, s.label]), t.status)}</select></div>
        <div class="side-field"><span class="lbl">Priority</span><select class="select" data-f="priority">${opts(PRIORITIES.map((p) => [p.id, p.label]), t.priority)}</select></div>
        <div class="side-field"><span class="lbl">Due</span><input class="input" type="datetime-local" data-f="dueDate" value="${toLocalInput(t.dueDate)}" aria-label="Due date">
          <div class="card-tags" style="margin-top:6px"><button class="chip" data-t="due" data-d="0">Today</button><button class="chip" data-t="due" data-d="1">Tomorrow</button><button class="chip" data-t="due" data-d="7">Next week</button>${t.dueDate ? '<button class="chip" data-t="due" data-d="x">Clear</button>' : ''}</div></div>
        <div class="side-field"><span class="lbl">Reminder</span><input class="input" type="datetime-local" data-f="reminderAt" value="${toLocalInput(t.reminderAt)}" aria-label="Reminder"></div>
        <div class="side-field"><span class="lbl">Project</span><select class="select" data-f="project"><option value="">No project</option>${state.projects.map((p) => `<option value="${p._id}" ${pid === p._id ? 'selected' : ''}>${esc(p.icon)} ${esc(p.name)}</option>`).join('')}</select></div>
        <div class="side-field"><span class="lbl">Assignee</span><select class="select" data-f="assignee">${opts(assigneeOptions(), t.assignee ? t.assignee._id || t.assignee : '')}</select></div>
        <div class="side-field"><span class="lbl">Tags</span><div class="tag-box">${(t.tags || []).map((g, i) => `<span class="chip tag">#${esc(g)}<button data-t="tag-del" data-i="${i}" aria-label="Remove tag ${esc(g)}">${icon('x')}</button></span>`).join('')}<input data-t-tag placeholder="${(t.tags || []).length ? '' : 'Add tag…'}" maxlength="30"></div></div>
        <div class="side-field"><span class="lbl">Repeat</span><select class="select" data-f="repeat">${opts(FREQ, (t.recurrence && t.recurrence.frequency) || 'none')}</select></div>
        <div class="side-field"><span class="lbl">Estimate (minutes)</span><input class="input" type="number" min="0" max="100000" data-f="estimateMinutes" value="${t.estimateMinutes || ''}" placeholder="0"></div>
      </aside>
    </div></div>`;
}

function render(focus) {
  if (!drawer) return;
  const scroll = drawer.el.querySelector('.drawer-body') && drawer.el.querySelector('.drawer-body').scrollTop;
  drawer.el.innerHTML = html();
  const body = drawer.el.querySelector('.drawer-body'); if (body && scroll) body.scrollTop = scroll;
  if (focus) { const el = drawer.el.querySelector(focus); if (el) el.focus(); }
  clearInterval(tick);
  if (t.timerStartedAt) tick = setInterval(() => { const e = $('#elapsed', drawer.el); if (e) e.textContent = fmtDuration(elapsed()); }, 1000);
}

/** Apply a change: saved immediately for existing tasks, kept in the draft for new ones. */
async function commit(patch, focus) {
  if (isNew) { Object.assign(t, patch); if (patch.project !== undefined) t.project = patch.project ? projectById(patch.project) : null; render(focus); return; }
  try {
    const { task } = await api.patch(`/tasks/${t._id}`, patch);
    t = task; upsertTask(task); notifyChange(); render(focus);
  } catch (e) { toast(e.message, 'error'); render(); }
}

async function call(path, method = 'post', body) {
  try {
    const { task } = await api[method](`/tasks/${t._id}${path}`, body);
    t = task; upsertTask(task); notifyChange(); render();
    return true;
  } catch (e) { toast(e.message, 'error'); return false; }
}

export async function openTask(idOrDraft) {
  closeTask();
  isNew = typeof idOrDraft === 'object';
  if (isNew) {
    t = { title: '', description: '', status: 'todo', priority: 'medium', tags: [], subtasks: [], recurrence: { frequency: 'none' }, ...idOrDraft };
    if (t.project && typeof t.project === 'string') t.project = projectById(t.project);
  } else {
    current = idOrDraft;
    try { t = (await api.get(`/tasks/${idOrDraft}`)).task; } catch (e) { toast(e.message, 'error'); return; }
  }
  drawer = openOverlay('', { kind: 'drawer', onClose: () => { clearInterval(tick); drawer = null; t = null; current = null; } });
  render(isNew ? '.title-input' : null);
  bind();
}

export function closeTask() { if (drawer) drawer.close(); }
export const isTaskOpen = (id) => !!drawer && !isNew && t && t._id === id;
export async function refreshOpenTask() {
  if (!drawer || isNew || !t) return;
  try { t = (await api.get(`/tasks/${t._id}`)).task; render(); } catch { closeTask(); }
}

function bind() {
  const el = drawer.el;
  el.addEventListener('change', (e) => {
    const f = e.target.dataset.f; if (!f) return;
    const v = e.target.value;
    if (f === 'title') return; // saved on blur
    if (f === 'repeat') return commit({ recurrence: { frequency: v, interval: 1 } });
    if (f === 'dueDate' || f === 'reminderAt') return commit({ [f]: fromLocalInput(v) });
    if (f === 'estimateMinutes') return commit({ estimateMinutes: parseInt(v, 10) || 0 });
    if (f === 'project') return commit({ project: v || null });
    if (f === 'assignee') return commit({ assignee: v || null });
    commit({ [f]: v });
  });
  el.addEventListener('focusout', (e) => { if (e.target.dataset.f === 'title' && !isNew) titleCommit(e.target.value); });
  el.addEventListener('input', (e) => { if (isNew && e.target.dataset.f === 'title') t.title = e.target.value; if (isNew && e.target.dataset.f === 'description') t.description = e.target.value; });

  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const a = e.target;
    if (a.matches('[data-t-sub]') && a.value.trim()) { e.preventDefault(); commit({ subtasks: [...t.subtasks, { title: a.value.trim() }] }, '[data-t-sub]'); }
    else if (a.matches('[data-t-tag]')) { e.preventDefault(); const v = a.value.trim().replace(/^#/, '').toLowerCase(); if (v && !(t.tags || []).includes(v)) commit({ tags: [...(t.tags || []), v] }, '[data-t-tag]'); else a.value = ''; }
    else if (a.matches('[data-t-comment]') && a.value.trim()) { e.preventDefault(); postComment(); }
    else if (a.matches('.title-input')) { e.preventDefault(); a.blur(); }
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const act = b.dataset.t, i = Number(b.dataset.i);
    switch (act) {
      case 'close': closeTask(); break;
      case 'toggle': commit({ status: t.status === 'done' ? 'todo' : 'done' }); break;
      case 'sub-toggle': commit({ subtasks: t.subtasks.map((s, k) => (k === i ? { ...s, done: !s.done } : s)) }); break;
      case 'sub-del': commit({ subtasks: t.subtasks.filter((_, k) => k !== i) }); break;
      case 'tag-del': commit({ tags: t.tags.filter((_, k) => k !== i) }); break;
      case 'due': { const d = b.dataset.d; commit({ dueDate: d === 'x' ? null : endOfDay(addDays(new Date(), Number(d))).toISOString() }); break; }
      case 'timer': await call(t.timerStartedAt ? '/timer/stop' : '/timer/start'); break;
      case 'comment': postComment(); break;
      case 'c-del': await call(`/comments/${b.dataset.id}`, 'del'); break;
      case 'duplicate': { try { const { task } = await api.post(`/tasks/${t._id}/duplicate`); upsertTask(task); notifyChange(); toast('Task duplicated'); openTask(task._id); } catch (err) { toast(err.message, 'error'); } break; }
      case 'archive': { const next = !t.archived; if (await call('', 'patch', { archived: next })) { toast(next ? 'Task archived' : 'Task restored'); if (state.scope.type === 'archived') await loadArchived(); closeTask(); } break; }
      case 'delete': if (await confirmDialog({ title: 'Delete this task?', text: 'This can’t be undone.', ok: 'Delete', danger: true })) { try { await removeTask(t._id); closeTask(); toast('Task deleted'); } catch (err) { toast(err.message, 'error'); } } break;
      case 'create': await create(); break;
      default:
    }
  });
}

function titleCommit(v) {
  v = v.trim();
  if (isNew) { t.title = v; return; }
  if (v === t.title) return;
  if (!v) { toast('Title can’t be empty', 'error'); render(); return; }
  commit({ title: v });
}
async function postComment() {
  const input = $('[data-t-comment]', drawer.el); const text = input.value.trim(); if (!text) return;
  input.disabled = true;
  if (await call('/comments', 'post', { text })) { const n = $('[data-t-comment]', drawer.el); if (n) n.focus(); } else input.disabled = false;
}
async function create() {
  const title = (t.title || '').trim();
  if (!title) { toast('Give your task a title first', 'error'); $('.title-input', drawer.el).focus(); return; }
  const body = {
    title, description: t.description, status: t.status, priority: t.priority, tags: t.tags, subtasks: t.subtasks.map((s) => ({ title: s.title, done: !!s.done })),
    dueDate: t.dueDate || null, reminderAt: t.reminderAt || null, recurrence: t.recurrence, estimateMinutes: t.estimateMinutes || 0,
    project: t.project ? t.project._id || t.project : null, assignee: t.assignee || null,
  };
  try { await createTask(body); closeTask(); toast('Task created'); } catch (e) { toast(e.message, 'error'); }
}

registerActions({ 'open-task': (el) => openTask(el.dataset.id) });
