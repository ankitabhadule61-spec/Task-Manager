const express = require('express');
const { body, param } = require('express-validator');
const Project = require('../models/Project');
const Task = require('../models/Task');
const User = require('../models/User');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { HttpError } = require('../middleware/error');
const { emitToUsers } = require('../services/realtime');
const notify = require('../services/notify');

const router = express.Router();
router.use(auth);

const POPULATE = [
  { path: 'owner', select: 'username email avatarColor' },
  { path: 'members', select: 'username email avatarColor' },
];
const audience = (p) => [p.owner._id || p.owner, ...p.members.map((m) => m._id || m)];

async function getProject(req, { ownerOnly = false } = {}) {
  const p = await Project.findById(req.params.id).populate(POPULATE);
  if (!p || !p.hasAccess(req.userId)) throw new HttpError(404, 'Project not found');
  if (ownerOnly && String(p.owner._id) !== String(req.userId)) throw new HttpError(403, 'Only the project owner can do that');
  return p;
}

const fields = [
  body('name').trim().notEmpty().withMessage('Project name is required').isLength({ max: 60 }),
  body('description').optional({ nullable: true }).isLength({ max: 500 }),
  body('color').optional().matches(/^#[0-9a-fA-F]{6}$/).withMessage('Invalid color'),
  body('icon').optional().isLength({ max: 8 }),
];
const idParam = param('id').isMongoId().withMessage('Invalid project id');

router.get('/', async (req, res) => {
  const projects = await Project.find({ $or: [{ owner: req.userId }, { members: req.userId }] })
    .populate(POPULATE).sort({ createdAt: 1 });
  const tasks = await Task.find({ project: { $in: projects.map((p) => p._id) }, archived: false }).select('project status').lean();
  const counts = {};
  for (const t of tasks) {
    const c = (counts[t.project] ||= { open: 0, done: 0 });
    t.status === 'done' ? (c.done += 1) : (c.open += 1);
  }
  res.json({ projects: projects.map((p) => ({ ...p.toJSON(), counts: counts[p._id] || { open: 0, done: 0 } })) });
});

router.post('/', fields, validate, async (req, res) => {
  const { name, description, color, icon } = req.body;
  const p = await Project.create({ name, description, color, icon, owner: req.userId, members: [] });
  await p.populate(POPULATE);
  res.status(201).json({ project: { ...p.toJSON(), counts: { open: 0, done: 0 } } });
});

router.put('/:id', idParam, fields.map((f) => f.optional()), validate, async (req, res) => {
  const p = await getProject(req, { ownerOnly: true });
  for (const k of ['name', 'description', 'color', 'icon']) if (req.body[k] !== undefined) p[k] = req.body[k];
  await p.save();
  emitToUsers(audience(p), 'project:updated', { id: p._id });
  res.json({ project: p });
});

router.delete('/:id', idParam, validate, async (req, res) => {
  const p = await getProject(req, { ownerOnly: true });
  await Task.updateMany({ project: p._id }, { $set: { project: null } }); // keep the tasks, just detach them
  await p.deleteOne();
  emitToUsers(audience(p), 'project:updated', { id: p._id, deleted: true });
  res.json({ message: 'Project deleted' });
});

router.post('/:id/members', idParam, body('email').isEmail().normalizeEmail(), validate, async (req, res) => {
  const p = await getProject(req, { ownerOnly: true });
  const user = await User.findOne({ email: req.body.email });
  if (!user) throw new HttpError(404, 'No user with that email. Ask them to register first.');
  if (p.hasAccess(user._id)) throw new HttpError(400, 'That person is already in the project');
  p.members.push(user._id);
  await p.save();
  await p.populate(POPULATE);
  await notify(user._id, { type: 'invite', message: `${req.user.username} added you to “${p.name}”`, actor: req.userId });
  emitToUsers(audience(p), 'project:updated', { id: p._id });
  res.json({ project: p });
});

router.delete('/:id/members/:userId', idParam, param('userId').isMongoId(), validate, async (req, res) => {
  const p = await getProject(req);
  const isOwner = String(p.owner._id) === String(req.userId);
  const target = req.params.userId;
  if (!isOwner && target !== String(req.userId)) throw new HttpError(403, 'Only the owner can remove other members');
  if (target === String(p.owner._id)) throw new HttpError(400, 'The owner cannot be removed');
  const before = audience(p);
  p.members = p.members.filter((m) => String(m._id) !== target);
  await p.save();
  await Task.updateMany({ project: p._id, assignee: target }, { $set: { assignee: null } });
  await p.populate(POPULATE);
  emitToUsers([...before], 'project:updated', { id: p._id });
  res.json({ project: p });
});

module.exports = router;
