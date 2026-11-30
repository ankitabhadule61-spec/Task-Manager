const Task = require('../models/Task');
const notify = require('./notify');
const { emitToUsers } = require('./realtime');
const env = require('../config/env');

let timer = null;

/** Sends reminder + overdue notifications. Exported so it can be triggered manually / in tests. */
async function tick() {
  const now = new Date();
  const open = { status: { $ne: 'done' }, archived: false };

  const reminders = await Task.find({ ...open, reminderAt: { $lte: now }, reminderSent: false }).limit(200);
  for (const t of reminders) {
    t.reminderSent = true;
    await t.save();
    await notify(t.assignee || t.userId, { type: 'reminder', message: `Reminder: “${t.title}”`, task: t._id });
    emitToUsers([t.assignee || t.userId], 'task:updated', { id: t._id });
  }

  const overdue = await Task.find({ ...open, dueDate: { $lt: now }, overdueNotified: false }).limit(200);
  for (const t of overdue) {
    t.overdueNotified = true;
    await t.save();
    await notify(t.assignee || t.userId, { type: 'overdue', message: `“${t.title}” is overdue`, task: t._id });
    emitToUsers([t.assignee || t.userId], 'task:updated', { id: t._id });
  }
  return { reminders: reminders.length, overdue: overdue.length };
}

function start() {
  if (timer) return;
  const run = () => tick().catch((e) => console.error('Scheduler error:', e.message));
  timer = setInterval(run, env.schedulerIntervalMs);
  timer.unref();
  setTimeout(run, 5000).unref();
}

function stop() { if (timer) clearInterval(timer); timer = null; }

module.exports = { start, stop, tick };
