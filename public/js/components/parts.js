/* Reusable task fragments shared by board, list, calendar and dashboard */
import { esc, icon, avatar, fmtDue, sameDay, hasTime, priorityLabel, statusLabel } from '../util.js';

export const PRIO_COLOR = { urgent: 'var(--p-urgent)', high: 'var(--p-high)', medium: 'var(--p-medium)', low: 'var(--p-low)' };
export const STATUS_COLOR = { todo: 'var(--s-todo)', in_progress: 'var(--s-in_progress)', review: 'var(--s-review)', done: 'var(--s-done)' };

export const dueEnd = (t) => { const d = new Date(t.dueDate); if (!hasTime(d)) d.setHours(23, 59, 59, 999); return d; };
export const isOverdue = (t) => !!t.dueDate && t.status !== 'done' && dueEnd(t) < new Date();

export function dueMeta(t) {
  if (!t.dueDate) return '';
  const cls = isOverdue(t) ? 'danger' : t.status !== 'done' && sameDay(t.dueDate, new Date()) ? 'warn' : '';
  return `<span class="meta-i ${cls}" title="Due ${esc(new Date(t.dueDate).toLocaleString())}">${icon('clock')}${esc(fmtDue(t.dueDate))}</span>`;
}

export const subProgress = (t) => {
  const total = (t.subtasks || []).length;
  return total ? { done: t.subtasks.filter((s) => s.done).length, total } : null;
};

export function metaIcons(t) {
  const sp = subProgress(t);
  return [
    dueMeta(t),
    sp ? `<span class="meta-i" title="Subtasks">${icon('checkCircle')}${sp.done}/${sp.total}</span>` : '',
    (t.comments || []).length || t.commentCount ? `<span class="meta-i" title="Comments">${icon('message')}${(t.comments || []).length}</span>` : '',
    t.recurrence && t.recurrence.frequency !== 'none' ? `<span class="meta-i" title="Repeats ${esc(t.recurrence.frequency)}">${icon('repeat')}</span>` : '',
    t.timerStartedAt ? `<span class="meta-i run" title="Timer running">${icon('play')}Tracking</span>` : '',
  ].join('');
}

export const tagChips = (t, max = 3) => (t.tags || []).slice(0, max).map((g) => `<span class="chip tag">#${esc(g)}</span>`).join('')
  + ((t.tags || []).length > max ? `<span class="chip">+${t.tags.length - max}</span>` : '');

export function cardHtml(t, { showProject = true } = {}) {
  return `<article class="card ${t.status === 'done' ? 'done' : ''}" draggable="true" tabindex="0" role="button" data-action="open-task" data-id="${t._id}" style="--c:${PRIO_COLOR[t.priority] || PRIO_COLOR.medium}" aria-label="${esc(t.title)}">
    <div class="card-title">${esc(t.title)}</div>
    ${(t.tags || []).length ? `<div class="card-tags">${tagChips(t)}</div>` : ''}
    <div class="card-meta">
      ${metaIcons(t)}
      <span class="sp">
        ${showProject && t.project ? `<span class="chip" title="${esc(t.project.name)}"><span class="proj-emoji" style="width:auto;font-size:12px">${esc(t.project.icon)}</span></span>` : ''}
        ${avatar(t.assignee, 'sm')}
      </span>
    </div>
  </article>`;
}

export const emptyState = (title, text, action = '') => `<div class="empty"><div style="font-size:34px">✨</div><h3>${esc(title)}</h3><p style="margin:0;max-width:38ch">${esc(text)}</p>${action}</div>`;
export { priorityLabel, statusLabel };
