const express = require('express');
const { body, param } = require('express-validator');
const Task = require('../models/Task');
const Project = require('../models/Project');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { HttpError } = require('../middleware/error');
const { isId, taskScope, findAccessibleTask, audienceForTask } = require('../services/access');
const { emitToUsers } = require('../services/realtime');
const { buildNextInstance } = require('../services/recurrence');
const notify = require('../services/notify');

const router = express.Router();
router.use(auth);

const POPULATE = [
  { path: 'assignee', select: 'username email avatarColor' },
  { path: 'project', select: 'name color icon' },
  { path: 'comments.user', select: 'username avatarColor' },
  { path: 'activity.user', select: 'username avatarColor' },
];
const LIST_POPULATE = POPULATE.slice(0, 2);

const SORTS = { dueDate: 'dueDate', priority: 'priorityRank', createdAt: 'createdAt', updatedAt: 'updatedAt', title: 'title', order: 'order' };
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const csvList = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
const label = (s) => String(s).replace('_', ' ');

/* ---------------------------------------------------------------- helpers */

function logActivity(task, userId, action, detail = '') {
  task.activity.push({ user: userId, action, detail: String(detail).slice(0, 200), at: new Date() });
}

/** Whitelists + normalises user input into a partial task document. Throws HttpError on bad values. */
async function cleanInput(input, userId, { partial = false } = {}) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);

  if (has('title')) {
    const t = String(input.title ?? '').trim();
    if (!t) throw new HttpError(400, 'Title is required');
    if (t.length > 200) throw new HttpError(400, 'Title cannot exceed 200 characters');
    out.title = t;
  } else if (!partial) throw new HttpError(400, 'Title is required');

  if (has('description')) out.description = String(input.description ?? '').slice(0, 5000);

  if (has('status')) {
    if (!Task.STATUSES.includes(input.status)) throw new HttpError(400, 'Invalid status');
    out.status = input.status;
  } else if (has('completed')) { // v1 compatibility
    out.status = input.completed ? 'done' : 'todo';
  }
  if (has('priority')) {
    if (!Task.PRIORITIES.includes(input.priority)) throw new HttpError(400, 'Invalid priority');
    out.priority = input.priority;
  }
  for (const k of ['dueDate', 'reminderAt']) {
    if (has(k)) {
      if (input[k] === null || input[k] === '') out[k] = null;
      else {
        const d = new Date(input[k]);
        if (Number.isNaN(d.getTime())) throw new HttpError(400, `Invalid ${k}`);
        out[k] = d;
      }
    }
  }
  if (has('tags')) {
    if (!Array.isArray(input.tags)) throw new HttpError(400, 'Tags must be a list');
    out.tags = [...new Set(input.tags.map((t) => String(t).trim().toLowerCase().replace(/^#/, '').slice(0, 30)).filter(Boolean))].slice(0, 10);
  }
  if (has('subtasks')) {
    if (!Array.isArray(input.subtasks)) throw new HttpError(400, 'Subtasks must be a list');
    out.subtasks = input.subtasks.slice(0, 50).map((s) => {
      const title = String(s.title || '').trim().slice(0, 200);
      if (!title) throw new HttpError(400, 'Subtask title cannot be empty');
      const sub = { title, done: !!s.done };
      if (s._id && isId(s._id)) sub._id = s._id;
      return sub;
    });
  }
  if (has('recurrence')) {
    const r = input.recurrence || {};
    const frequency = r.frequency || 'none';
    if (!Task.FREQUENCIES.includes(frequency)) throw new HttpError(400, 'Invalid recurrence');
    out.recurrence = { frequency, interval: Math.min(365, Math.max(1, parseInt(r.interval, 10) || 1)) };
  }
  if (has('estimateMinutes')) out.estimateMinutes = Math.min(100000, Math.max(0, parseInt(input.estimateMinutes, 10) || 0));
  if (has('order')) {
    const n = Number(input.order);
    if (!Number.isFinite(n)) throw new HttpError(400, 'Invalid order');
    out.order = n;
  }
  if (has('archived')) out.archived = !!input.archived;

  if (has('project')) {
    if (!input.project) out.project = null;
    else {
      if (!isId(input.project)) throw new HttpError(400, 'Invalid project');
      const p = await Project.findById(input.project);
      if (!p || !p.hasAccess(userId)) throw new HttpError(404, 'Project not found');
      out.project = p._id;
    }
  }
  if (has('assignee')) {
    if (!input.assignee) out.assignee = null;
    else if (!isId(input.assignee)) throw new HttpError(400, 'Invalid assignee');
    else out.assignee = input.assignee;
  }
  return out;
}

/** Assignee must be the current user or a member of the task's project. */
async function checkAssignee(assignee, projectId, userId) {
  if (!assignee || String(assignee) === String(userId)) return;
  if (!projectId) throw new HttpError(400, 'Put the task in a shared project before assigning it to someone else');
  const p = await Project.findById(projectId);
  if (!p || !p.hasAccess(assignee)) throw new HttpError(400, 'Assignee is not a member of this project');
}

function stopTimer(task) {
  if (task.timerStartedAt) {
    task.timeSpent += Math.max(0, Math.round((Date.now() - task.timerStartedAt.getTime()) / 1000));
    task.timerStartedAt = undefined;
    task.timerUser = undefined;
  }
}

async function broadcast(task, event, extra = {}) {
  emitToUsers(await audienceForTask(task), event, { id: task._id, ...extra });
}

async function loadFull(id) {
  return Task.findById(id).populate(POPULATE);
}

/** Applies cleaned changes to a task document, logging activity and handling side effects. */
async function applyChanges(task, changes, actorId, actorName) {
  const before = { status: task.status, priority: task.priority, assignee: String(task.assignee || ''), dueDate: task.dueDate && +task.dueDate };
  const wasDone = task.status === 'done';

  Object.assign(task, changes);
  if (changes.project !== undefined && changes.assignee === undefined && task.assignee) {
    // moving to another project: drop the assignee unless they are still allowed
    try { await checkAssignee(task.assignee, task.project, actorId); } catch { task.assignee = null; }
  } else if (changes.assignee !== undefined) {
    await checkAssignee(task.assignee, task.project, actorId);
  }

  if (task.status !== before.status) logActivity(task, actorId, 'status', `${label(before.status)} → ${label(task.status)}`);
  if (task.priority !== before.priority) logActivity(task, actorId, 'priority', `${before.priority} → ${task.priority}`);
  if (String(task.assignee || '') !== before.assignee) logActivity(task, actorId, 'assignee', task.assignee ? 'Assigned' : 'Unassigned');
  if ((task.dueDate && +task.dueDate) !== before.dueDate) logActivity(task, actorId, 'due date', task.dueDate ? task.dueDate.toISOString().slice(0, 10) : 'cleared');

  const nowDone = task.status === 'done';
  if (nowDone) stopTimer(task);
  await task.save();

  if (String(task.assignee || '') !== before.assignee && task.assignee) {
    await notify(task.assignee, { type: 'assigned', message: `${actorName} assigned you “${task.title}”`, task: task._id, actor: actorId });
  }

  // Recurring task completed -> create the next occurrence
  if (nowDone && !wasDone) {
    const next = buildNextInstance(task);
    if (next) {
      const created = await Task.create({ ...next, activity: [{ user: actorId, action: 'created', detail: 'Next occurrence', at: new Date() }] });
      await broadcast(created, 'task:created');
    }
  }
  return task;
}

/* ---------------------------------------------------------------- list */

router.get('/', async (req, res) => {
  const q = req.query;
  const scope = await taskScope(req.userId);
  const and = [scope];

  if (q.archived === 'true') and.push({ archived: true });
  else if (q.archived !== 'all') and.push({ archived: { $ne: true } });

  if (q.status) and.push({ status: { $in: csvList(q.status) } });
  if (q.priority) and.push({ priority: { $in: csvList(q.priority) } });
  if (q.tag) and.push({ tags: { $in: csvList(q.tag).map((t) => t.toLowerCase()) } });
  if (q.project === 'none') and.push({ project: null });
  else if (q.project && isId(q.project)) and.push({ project: q.project });
  if (q.assignee === 'me') and.push({ $or: [{ assignee: req.userId }, { assignee: null, userId: req.userId }] });
  else if (q.assignee === 'unassigned') and.push({ assignee: null });
  else if (q.assignee && isId(q.assignee)) and.push({ assignee: q.assignee });

  if (q.due === 'overdue') and.push({ dueDate: { $lt: new Date() }, status: { $ne: 'done' } });
  else if (q.due === 'none') and.push({ dueDate: null });
  const range = {};
  if (q.dueFrom && !Number.isNaN(new Date(q.dueFrom))) range.$gte = new Date(q.dueFrom);
  if (q.dueTo && !Number.isNaN(new Date(q.dueTo))) range.$lt = new Date(q.dueTo);
  if (Object.keys(range).length) and.push({ dueDate: range });

  if (q.search) {
    const rx = new RegExp(escapeRegex(String(q.search).slice(0, 100)), 'i');
    and.push({ $or: [{ title: rx }, { description: rx }, { tags: rx }] });
  }

  const sortField = SORTS[q.sort] || 'order';
  const dir = q.order === 'desc' ? -1 : 1;
  const limit = Math.min(1000, Math.max(1, parseInt(q.limit, 10) || 200));
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const filter = { $and: and };

  const [tasks, total] = await Promise.all([
    Task.find(filter).sort({ [sortField]: dir, _id: 1 }).skip((page - 1) * limit).limit(limit).populate(LIST_POPULATE),
    Task.countDocuments(filter),
  ]);
  res.json({ tasks, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

/* ---------------------------------------------------------------- export / import / bulk */

router.get('/export', async (req, res) => {
  const scope = await taskScope(req.userId);
  const tasks = await Task.find(scope).populate(LIST_POPULATE).sort({ createdAt: 1 });
  if (req.query.format === 'csv') {
    const esc = (v) => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formulas
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = ['Title', 'Description', 'Status', 'Priority', 'Due date', 'Project', 'Assignee', 'Tags', 'Subtasks done', 'Subtasks total', 'Time spent (min)', 'Created'];
    const rows = tasks.map((t) => [
      t.title, t.description, t.status, t.priority, t.dueDate ? t.dueDate.toISOString() : '',
      t.project ? t.project.name : '', t.assignee ? t.assignee.username : '', t.tags.join(' '),
      t.subtasks.filter((s) => s.done).length, t.subtasks.length, Math.round(t.timeSpent / 60), t.createdAt.toISOString(),
    ].map(esc).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="tasks.csv"');
    return res.send([header.map(esc).join(','), ...rows].join('\n'));
  }
  res.setHeader('Content-Disposition', 'attachment; filename="tasks.json"');
  res.json({ exportedAt: new Date(), tasks: tasks.map((t) => ({
    title: t.title, description: t.description, status: t.status, priority: t.priority, dueDate: t.dueDate,
    tags: t.tags, subtasks: t.subtasks.map((s) => ({ title: s.title, done: s.done })), recurrence: t.recurrence,
    estimateMinutes: t.estimateMinutes,
  })) });
});

router.post('/import', body('tasks').isArray({ min: 1, max: 500 }).withMessage('Provide between 1 and 500 tasks'), validate, async (req, res) => {
  const docs = [];
  for (const raw of req.body.tasks) {
    const { project, assignee, order, ...rest } = raw && typeof raw === 'object' ? raw : {};
    const c = await cleanInput(rest, req.userId);
    docs.push({ ...c, userId: req.userId, activity: [{ user: req.userId, action: 'created', detail: 'Imported', at: new Date() }] });
  }
  const created = await Task.create(docs);
  emitToUsers([req.userId], 'task:created', {});
  res.status(201).json({ imported: created.length });
});

router.post('/bulk', [
  body('ids').isArray({ min: 1, max: 200 }),
  body('action').isIn(['status', 'priority', 'project', 'archive', 'delete', 'assign']),
  validate,
], async (req, res) => {
  const { ids, action, value } = req.body;
  const scope = await taskScope(req.userId);
  const tasks = await Task.find({ $and: [{ _id: { $in: ids.filter(isId) } }, scope] });
  const audience = new Set();
  for (const t of tasks) {
    (await audienceForTask(t)).forEach((a) => audience.add(a));
    if (action === 'delete') { await t.deleteOne(); continue; }
    const patch = {
      status: { status: value }, priority: { priority: value }, project: { project: value || null },
      archive: { archived: value !== false }, assign: { assignee: value || null },
    }[action];
    await applyChanges(t, await cleanInput(patch, req.userId, { partial: true }), req.userId, req.user.username);
  }
  emitToUsers([...audience], 'task:updated', { bulk: true });
  res.json({ affected: tasks.length });
});

/* ---------------------------------------------------------------- CRUD */

router.post('/', async (req, res) => {
  const data = await cleanInput(req.body, req.userId);
  await checkAssignee(data.assignee, data.project, req.userId);
  const task = new Task({ ...data, userId: req.userId, activity: [{ user: req.userId, action: 'created', at: new Date() }] });
  await task.save();
  if (task.assignee) await notify(task.assignee, { type: 'assigned', message: `${req.user.username} assigned you “${task.title}”`, task: task._id, actor: req.userId });
  await broadcast(task, 'task:created');
  res.status(201).json({ task: await loadFull(task._id) });
});

router.get('/:id', param('id').isMongoId(), validate, async (req, res) => {
  const task = await findAccessibleTask(req.params.id, req.userId);
  if (!task) throw new HttpError(404, 'Task not found');
  await task.populate(POPULATE);
  res.json({ task });
});

async function updateTask(req, res) {
  const task = await findAccessibleTask(req.params.id, req.userId);
  if (!task) throw new HttpError(404, 'Task not found');
  const changes = await cleanInput(req.body, req.userId, { partial: true });
  await applyChanges(task, changes, req.userId, req.user.username);
  await broadcast(task, 'task:updated');
  res.json({ task: await loadFull(task._id) });
}
router.put('/:id', param('id').isMongoId(), validate, updateTask);
router.patch('/:id', param('id').isMongoId(), validate, updateTask);

router.delete('/:id', param('id').isMongoId(), validate, async (req, res) => {
  const task = await findAccessibleTask(req.params.id, req.userId);
  if (!task) throw new HttpError(404, 'Task not found');
  const audience = await audienceForTask(task);
  await task.deleteOne();
  emitToUsers(audience, 'task:deleted', { id: req.params.id });
  res.json({ message: 'Task deleted successfully' });
});

router.post('/:id/duplicate', param('id').isMongoId(), validate, async (req, res) => {
  const src = await findAccessibleTask(req.params.id, req.userId);
  if (!src) throw new HttpError(404, 'Task not found');
  const copy = await Task.create({
    title: `${src.title} (copy)`, description: src.description, priority: src.priority, tags: src.tags,
    subtasks: src.subtasks.map((s) => ({ title: s.title, done: false })), dueDate: src.dueDate,
    recurrence: src.recurrence, estimateMinutes: src.estimateMinutes, project: src.project, assignee: src.assignee,
    userId: req.userId, status: 'todo', activity: [{ user: req.userId, action: 'created', detail: 'Duplicated', at: new Date() }],
  });
  await broadcast(copy, 'task:created');
  res.status(201).json({ task: await loadFull(copy._id) });
});

/* ---------------------------------------------------------------- comments */

router.post('/:id/comments', param('id').isMongoId(), body('text').trim().notEmpty().withMessage('Comment cannot be empty').isLength({ max: 2000 }), validate, async (req, res) => {
  const task = await findAccessibleTask(req.params.id, req.userId);
  if (!task) throw new HttpError(404, 'Task not found');
  task.comments.push({ user: req.userId, text: req.body.text });
  await task.save();
  const others = (await audienceForTask(task)).filter((id) => id !== String(req.userId));
  await Promise.all(others.map((id) => notify(id, { type: 'comment', message: `${req.user.username} commented on “${task.title}”`, task: task._id, actor: req.userId })));
  await broadcast(task, 'task:updated');
  res.status(201).json({ task: await loadFull(task._id) });
});

router.delete('/:id/comments/:commentId', param('id').isMongoId(), param('commentId').isMongoId(), validate, async (req, res) => {
  const task = await findAccessibleTask(req.params.id, req.userId);
  if (!task) throw new HttpError(404, 'Task not found');
  const c = task.comments.id(req.params.commentId);
  if (!c) throw new HttpError(404, 'Comment not found');
  if (String(c.user) !== String(req.userId)) throw new HttpError(403, 'You can only delete your own comments');
  task.comments.pull({ _id: c._id });
  await task.save();
  await broadcast(task, 'task:updated');
  res.json({ task: await loadFull(task._id) });
});

/* ---------------------------------------------------------------- time tracking */

router.post('/:id/timer/start', param('id').isMongoId(), validate, async (req, res) => {
  const task = await findAccessibleTask(req.params.id, req.userId);
  if (!task) throw new HttpError(404, 'Task not found');
  if (task.status === 'done') throw new HttpError(400, 'Reopen the task before tracking time');
  // Only one running timer per user
  const running = await Task.find({ timerUser: req.userId, timerStartedAt: { $ne: null }, _id: { $ne: task._id } });
  for (const t of running) { stopTimer(t); await t.save(); await broadcast(t, 'task:updated'); }
  if (!task.timerStartedAt) {
    task.timerStartedAt = new Date();
    task.timerUser = req.userId;
    if (task.status === 'todo') { logActivity(task, req.userId, 'status', 'todo → in progress'); task.status = 'in_progress'; }
    logActivity(task, req.userId, 'timer', 'Started');
    await task.save();
  }
  await broadcast(task, 'task:updated');
  res.json({ task: await loadFull(task._id) });
});

router.post('/:id/timer/stop', param('id').isMongoId(), validate, async (req, res) => {
  const task = await findAccessibleTask(req.params.id, req.userId);
  if (!task) throw new HttpError(404, 'Task not found');
  if (task.timerStartedAt) {
    stopTimer(task);
    logActivity(task, req.userId, 'timer', 'Stopped');
    await task.save();
  }
  await broadcast(task, 'task:updated');
  res.json({ task: await loadFull(task._id) });
});

module.exports = router;
