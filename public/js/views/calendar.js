import { state, visibleTasks, patchTask, notifyChange } from '../store.js';
import { esc, icon, monthName, addDays, sameDay, startOfDay } from '../util.js';
import { PRIO_COLOR } from '../components/parts.js';
import { registerActions, toast } from '../ui.js';

const key = (d) => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };

export function renderCalendar() {
  const m = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth(), 1);
  const gridStart = addDays(m, -m.getDay());
  const byDay = {};
  visibleTasks({ ignoreScope: false }).filter((t) => t.dueDate).forEach((t) => { (byDay[key(t.dueDate)] ||= []).push(t); });
  const weeks = Math.ceil((m.getDay() + new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()) / 7);
  const cells = [];
  for (let i = 0; i < weeks * 7; i += 1) {
    const d = addDays(gridStart, i);
    const items = (byDay[key(d)] || []).sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    const shown = items.slice(0, 3);
    cells.push(`<div class="cal-cell ${d.getMonth() !== m.getMonth() ? 'out' : ''} ${sameDay(d, new Date()) ? 'today' : ''}" data-day="${startOfDay(d).toISOString()}" data-action="cal-day">
      <span class="dn">${d.getDate()}</span>
      ${shown.map((t) => `<button class="cal-chip ${t.status === 'done' ? 'done' : ''}" draggable="true" data-action="open-task" data-id="${t._id}" style="--c:${PRIO_COLOR[t.priority]}" title="${esc(t.title)}">${esc(t.title)}</button>`).join('')}
      ${items.length > 3 ? `<span class="cal-more">+${items.length - 3} more</span>` : ''}
    </div>`);
  }
  return `<div class="filters"><div class="seg" role="group" aria-label="Month">
      <button data-action="cal-nav" data-dir="-1" aria-label="Previous month">${icon('left')}</button>
      <button data-action="cal-nav" data-dir="0">Today</button>
      <button data-action="cal-nav" data-dir="1" aria-label="Next month">${icon('right')}</button></div>
    <h2 style="font-size:20px;margin-left:6px">${esc(monthName(m))}</h2></div>
    <div class="cal"><div class="cal-head">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<div>${d}</div>`).join('')}</div><div class="cal-grid">${cells.join('')}</div></div>`;
}

export function bindCalendar(root) {
  let dragId = null;
  root.addEventListener('dragstart', (e) => { const c = e.target.closest('.cal-chip'); if (c) { dragId = c.dataset.id; e.dataTransfer.setData('text/plain', dragId); } });
  root.addEventListener('dragover', (e) => { const c = e.target.closest('.cal-cell'); if (c && dragId) { e.preventDefault(); c.classList.add('drag-over'); } });
  root.addEventListener('dragleave', (e) => { const c = e.target.closest('.cal-cell'); if (c && !c.contains(e.relatedTarget)) c.classList.remove('drag-over'); });
  root.addEventListener('drop', async (e) => {
    const c = e.target.closest('.cal-cell'); if (!c || !dragId) return;
    e.preventDefault();
    const t = state.tasks.find((x) => x._id === dragId); dragId = null;
    if (!t) return;
    const target = new Date(c.dataset.day), old = new Date(t.dueDate);
    target.setHours(old.getHours(), old.getMinutes(), 0, 0);
    try { await patchTask(t._id, { dueDate: target.toISOString() }); } catch (err) { toast(err.message, 'error'); }
  });
}

registerActions({
  'cal-nav': (el) => {
    const dir = Number(el.dataset.dir);
    state.calMonth = dir === 0 ? new Date() : new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + dir, 1);
    notifyChange();
  },
});
