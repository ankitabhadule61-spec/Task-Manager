/** Date maths for recurring tasks. Pure functions - covered by tests/recurrence.test.js */

function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}

function nextOccurrence(date, frequency, interval = 1) {
  const n = Math.max(1, Number(interval) || 1);
  const d = new Date(date);
  switch (frequency) {
    case 'daily': d.setDate(d.getDate() + n); return d;
    case 'weekdays':
      for (let i = 0; i < n; i += 1) {
        do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
      }
      return d;
    case 'weekly': d.setDate(d.getDate() + 7 * n); return d;
    case 'monthly': return addMonths(d, n);
    case 'yearly': return addMonths(d, 12 * n);
    default: return null;
  }
}

/** Builds the plain-object payload for the next instance of a recurring task. */
function buildNextInstance(task) {
  const { frequency, interval } = task.recurrence || {};
  if (!frequency || frequency === 'none') return null;
  const base = task.dueDate || new Date();
  let due = nextOccurrence(base, frequency, interval);
  // If the task was completed very late, skip forward so the next due date is in the future
  let guard = 0;
  while (task.dueDate && due < new Date() && guard < 20000) { due = nextOccurrence(due, frequency, interval); guard += 1; }

  let reminderAt;
  if (task.reminderAt && task.dueDate) {
    reminderAt = new Date(due.getTime() - (task.dueDate.getTime() - task.reminderAt.getTime()));
  }
  return {
    title: task.title,
    description: task.description,
    priority: task.priority,
    tags: task.tags,
    subtasks: (task.subtasks || []).map((s) => ({ title: s.title, done: false })),
    recurrence: { frequency, interval },
    estimateMinutes: task.estimateMinutes,
    project: task.project,
    assignee: task.assignee,
    userId: task.userId,
    dueDate: due,
    reminderAt,
    status: 'todo',
  };
}

module.exports = { nextOccurrence, buildNextInstance, addMonths };
