import { state, scopeFilter } from '../store.js';
import { esc, icon, fmtDue, fmtHours, STATUSES, PRIORITIES, statusLabel } from '../util.js';
import { PRIO_COLOR, STATUS_COLOR, emptyState } from '../components/parts.js';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function renderDashboard() {
  const s = state.stats;
  if (!s) return '<div class="empty muted">Loading your overview…</div>';
  if (!s.totals.all) {
    return `<div class="page-head"><div><h1>${greeting()}, ${esc(state.user.username)}</h1><p>Let’s get your first tasks down.</p></div></div>`
      + emptyState('Nothing to track yet', 'Create a task and this page turns into your progress overview.', `<button class="btn primary" data-action="new-task">${icon('plus')}New task</button>`);
  }
  const T = s.totals;
  const todayTotal = T.dueToday + (s.completedByDay[13] ? s.completedByDay[13].count : 0);
  const todayDone = s.completedByDay[13] ? s.completedByDay[13].count : 0;
  const pct = todayTotal ? Math.round((todayDone / todayTotal) * 100) : (T.overdue ? 0 : 100);
  const R = 48, C = 2 * Math.PI * R;
  const max = Math.max(1, ...s.completedByDay.map((d) => d.count));
  const total = Math.max(1, T.all);

  const headline = T.overdue ? `${T.overdue} overdue task${T.overdue > 1 ? 's' : ''} need attention`
    : T.dueToday ? `${T.dueToday} task${T.dueToday > 1 ? 's' : ''} due today` : 'You’re all caught up today';
  const sub = T.overdue ? 'Clear the overdue ones first, then move on to today.' : T.dueToday ? 'Pick one and start a timer to stay focused.' : `${T.dueThisWeek} more due in the next week.`;

  return `
  <div class="hello">
    <div class="focus-card">
      <div style="position:relative;z-index:1"><h2>${greeting()}, ${esc(state.user.username)}</h2><p>${esc(headline)}. ${esc(sub)}</p>
        <button class="btn" data-action="goto-scope" data-scope="${T.overdue ? 'overdue' : 'today'}">${icon('target')}${T.overdue ? 'Review overdue' : 'Open today'}</button></div>
      <div class="ring" style="margin-left:auto;position:relative;z-index:1" role="img" aria-label="${pct}% of today's tasks done">
        <svg width="112" height="112" viewBox="0 0 112 112"><circle cx="56" cy="56" r="${R}" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="9"/>
          <circle cx="56" cy="56" r="${R}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"/></svg>
        <div class="num"><div>${pct}%<small>today</small></div></div></div>
    </div>
    <div class="stat-grid">
      <button class="stat" data-action="goto-scope" data-scope="all"><div class="v">${T.open}</div><div class="l">Open tasks</div></button>
      <button class="stat ${T.overdue ? 'danger' : ''}" data-action="goto-scope" data-scope="overdue"><div class="v">${T.overdue}</div><div class="l">Overdue</div></button>
      <button class="stat ok" data-action="goto-scope" data-scope="completed"><div class="v">${T.completedThisWeek}</div><div class="l">Done this week</div></button>
      <div class="stat"><div class="v">${s.streak}${s.streak ? `<span style="color:#e8590c;display:inline-flex">${icon('flame', 22)}</span>` : ''}</div><div class="l">Day streak</div></div>
    </div>
  </div>

  <div class="grid-2">
    <section class="panel"><h3>Tasks completed</h3><p class="sub">Last 14 days · ${s.completedByDay.reduce((a, d) => a + d.count, 0)} in total</p>
      <div class="bars" role="img" aria-label="Completed tasks per day">${s.completedByDay.map((d, i) => `<div class="bar-col" title="${d.count} on ${d.date}"><em>${d.count || ''}</em><div class="bar ${i === 13 ? 'today' : ''}" style="height:${Math.max(3, (d.count / max) * 100)}%"></div><span>${new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></div>`).join('')}</div></section>
    <section class="panel"><h3>Coming up</h3><p class="sub">Your next deadlines</p>
      <div class="mini-list">${s.upcoming.length ? s.upcoming.map((u) => `<button class="mini-row" data-action="open-task" data-id="${u.id}"><span class="status-dot" style="--c:${PRIO_COLOR[u.priority]}"></span><span class="t">${esc(u.title)}</span><span class="chip ${new Date(u.dueDate) < new Date() ? 'danger' : ''}">${esc(fmtDue(u.dueDate))}</span></button>`).join('') : '<p class="muted">No deadlines set. Add a due date to a task to see it here.</p>'}</div></section>
  </div>

  <div class="grid-3">
    <section class="panel"><h3>By status</h3><p class="sub">${s.completionRate}% complete overall</p>
      <div class="stack">${STATUSES.map((st) => `<i style="--c:${STATUS_COLOR[st.id]};width:${(s.byStatus[st.id] / total) * 100}%"></i>`).join('')}</div>
      <div class="legend">${STATUSES.map((st) => `<div><span class="status-dot" style="--c:${STATUS_COLOR[st.id]}"></span>${st.label}<b>${s.byStatus[st.id] || 0}</b></div>`).join('')}</div></section>
    <section class="panel"><h3>Open by priority</h3><p class="sub">Where the pressure is</p>
      <div class="legend">${PRIORITIES.map((p) => { const n = s.byPriority[p.id] || 0; return `<div style="display:grid;grid-template-columns:70px 1fr 24px;gap:10px;align-items:center"><span>${p.label}</span><div class="progress" style="--c:${PRIO_COLOR[p.id]}"><i style="width:${T.open ? (n / T.open) * 100 : 0}%"></i></div><b style="text-align:right">${n}</b></div>`; }).join('')}</div>
      <p class="muted" style="margin:16px 0 0">${icon('clock', 14)} ${fmtHours(s.timeTrackedSeconds)} tracked in total</p></section>
    <section class="panel"><h3>Projects</h3><p class="sub">Progress per project</p>
      ${s.byProject.length ? s.byProject.map((p) => { const tot = p.open + p.done; return `<button class="proj-row" style="width:100%;text-align:left" data-action="goto-project" data-id="${p.id}"><div class="top"><span class="proj-emoji">${esc(p.icon)}</span>${esc(p.name)}<small>${p.done}/${tot}</small></div><div class="progress" style="--c:${esc(p.color)}"><i style="width:${tot ? (p.done / tot) * 100 : 0}%"></i></div></button>`; }).join('') : '<p class="muted">Group related tasks into a project from the sidebar.</p>'}
      ${s.topTags.length ? `<div class="card-tags" style="margin-top:14px">${s.topTags.map((t) => `<button class="chip tag" data-action="filter-tag" data-tag="${esc(t.tag)}">#${esc(t.tag)} · ${t.count}</button>`).join('')}</div>` : ''}</section>
  </div>`;
}
