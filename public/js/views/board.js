import { state, visibleTasks, patchTask, createTask, currentProject } from '../store.js';
import { esc, icon, STATUSES, endOfDay } from '../util.js';
import { cardHtml, STATUS_COLOR, emptyState } from '../components/parts.js';
import { registerActions, toast } from '../ui.js';

export function renderBoard() {
  const tasks = visibleTasks().sort((a, b) => a.order - b.order);
  if (!state.tasks.length) {
    return emptyState('Your board is empty', 'Add your first task to start planning. Press N anywhere to create one.',
      `<button class="btn primary" data-action="new-task">${icon('plus')}New task</button>`);
  }
  const inProject = state.scope.type === 'project';
  return `<div class="board">${STATUSES.map((s) => {
    const col = tasks.filter((t) => t.status === s.id);
    return `<section class="col" data-status="${s.id}" aria-label="${s.label}">
      <header class="col-head"><span class="status-dot" style="--c:${STATUS_COLOR[s.id]}"></span>${s.label}<span class="n">${col.length}</span>
        <button class="icon-btn" data-action="new-task" data-status="${s.id}" aria-label="Add task to ${s.label}">${icon('plus')}</button></header>
      <div class="col-body" data-status="${s.id}">${col.map((t) => cardHtml(t, { showProject: !inProject })).join('') || `<div class="empty muted">${s.id === 'done' ? 'Finished tasks land here' : 'Drop tasks here'}</div>`}</div>
      <div class="col-add"><input data-quick-add="${s.id}" placeholder="+ Add a task" aria-label="Quick add to ${s.label}" maxlength="200"></div>
    </section>`;
  }).join('')}</div>`;
}

export function bindBoard(root) {
  let dragId = null;
  root.addEventListener('dragstart', (e) => {
    const c = e.target.closest('.card'); if (!c) return;
    dragId = c.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId);
    requestAnimationFrame(() => c.classList.add('dragging'));
  });
  root.addEventListener('dragend', () => { dragId = null; root.querySelectorAll('.dragging').forEach((n) => n.classList.remove('dragging')); root.querySelectorAll('.drag-over').forEach((n) => n.classList.remove('drag-over')); });
  root.addEventListener('dragover', (e) => {
    const col = e.target.closest('.col'); if (!col || !dragId) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    root.querySelectorAll('.col.drag-over').forEach((n) => { if (n !== col) n.classList.remove('drag-over'); });
    col.classList.add('drag-over');
  });
  root.addEventListener('drop', async (e) => {
    const col = e.target.closest('.col'); if (!col || !dragId) return;
    e.preventDefault();
    const status = col.dataset.status;
    const body = col.querySelector('.col-body');
    const cards = [...body.querySelectorAll('.card')].filter((c) => c.dataset.id !== dragId);
    const idx = cards.findIndex((c) => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    const at = (c) => state.tasks.find((t) => t._id === c.dataset.id);
    const prev = idx === -1 ? cards[cards.length - 1] : cards[idx - 1];
    const next = idx === -1 ? null : cards[idx];
    const p = prev && at(prev), n = next && at(next);
    const order = p && n ? (p.order + n.order) / 2 : p ? p.order + 1000 : n ? n.order - 1000 : Date.now();
    const id = dragId; dragId = null;
    col.classList.remove('drag-over');
    try { await patchTask(id, { status, order }); } catch (err) { toast(err.message, 'error'); }
  });

  // quick add
  root.addEventListener('keydown', async (e) => {
    const input = e.target.closest('[data-quick-add]');
    if (!input || e.key !== 'Enter' || !input.value.trim()) return;
    const body = { title: input.value.trim(), status: input.dataset.quickAdd };
    const proj = currentProject(); if (proj) body.project = proj._id;
    if (state.scope.type === 'today') body.dueDate = endOfDay().toISOString();
    input.value = ''; input.disabled = true;
    try { await createTask(body); } catch (err) { toast(err.message, 'error'); }
    input.disabled = false;
    const again = document.querySelector(`[data-quick-add="${body.status}"]`); if (again) again.focus();
  });
}
registerActions({});
