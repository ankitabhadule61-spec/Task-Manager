/** Dashboard analytics. Pure function over lean task objects - covered by tests/stats.test.js */

function computeStats(tasks, { tzOffset = 0, now = new Date() } = {}) {
  // Convert instants to the user's local calendar day (tzOffset = Date#getTimezoneOffset minutes)
  const dayKey = (d) => new Date(new Date(d).getTime() - tzOffset * 60000).toISOString().slice(0, 10);
  const shiftKey = (key, days) => {
    const d = new Date(`${key}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  const today = dayKey(now);
  const weekEnd = shiftKey(today, 6);
  const live = tasks.filter((t) => !t.archived);

  const byStatus = { todo: 0, in_progress: 0, review: 0, done: 0 };
  const byPriority = { low: 0, medium: 0, high: 0, urgent: 0 };
  const tagCount = {};
  const projects = {};
  let overdue = 0, dueToday = 0, dueThisWeek = 0, tracked = 0;

  for (const t of live) {
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    tracked += t.timeSpent || 0;
    if (t.project) {
      const p = (projects[t.project._id] ||= { id: t.project._id, name: t.project.name, color: t.project.color, icon: t.project.icon, open: 0, done: 0 });
      t.status === 'done' ? (p.done += 1) : (p.open += 1);
    }
    if (t.status === 'done') continue;
    byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;
    (t.tags || []).forEach((g) => { tagCount[g] = (tagCount[g] || 0) + 1; });
    if (t.dueDate) {
      const k = dayKey(t.dueDate);
      if (new Date(t.dueDate) < now) overdue += 1;
      if (k === today) dueToday += 1;
      if (k >= today && k <= weekEnd) dueThisWeek += 1;
    }
  }

  // completions over the last 14 days
  const completedByDay = [];
  const doneKeys = new Set();
  const counts = {};
  tasks.forEach((t) => {
    if (t.status === 'done' && t.completedAt) {
      const k = dayKey(t.completedAt);
      counts[k] = (counts[k] || 0) + 1;
      doneKeys.add(k);
    }
  });
  for (let i = 13; i >= 0; i -= 1) {
    const k = shiftKey(today, -i);
    completedByDay.push({ date: k, count: counts[k] || 0 });
  }

  // streak = consecutive days with a completion (today may still be empty)
  let streak = 0;
  let cursor = doneKeys.has(today) ? today : shiftKey(today, -1);
  while (doneKeys.has(cursor)) { streak += 1; cursor = shiftKey(cursor, -1); }

  const total = live.length;
  const open = total - byStatus.done;
  const completedThisWeek = completedByDay.slice(-7).reduce((a, d) => a + d.count, 0);

  const upcoming = live
    .filter((t) => t.status !== 'done' && t.dueDate)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
    .slice(0, 6)
    .map((t) => ({ id: t._id, title: t.title, dueDate: t.dueDate, priority: t.priority, status: t.status }));

  return {
    totals: { all: total, open, done: byStatus.done, overdue, dueToday, dueThisWeek, completedThisWeek },
    completionRate: total ? Math.round((byStatus.done / total) * 100) : 0,
    byStatus, byPriority, completedByDay, streak,
    topTags: Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag, count]) => ({ tag, count })),
    byProject: Object.values(projects),
    timeTrackedSeconds: tracked,
    upcoming,
  };
}

module.exports = { computeStats };
