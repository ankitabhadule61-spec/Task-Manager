const mongoose = require('mongoose');
const Project = require('../models/Project');
const Task = require('../models/Task');

const isId = (v) => mongoose.isValidObjectId(v) && String(new mongoose.Types.ObjectId(String(v))) === String(v);

async function projectIdsFor(userId) {
  const ps = await Project.find({ $or: [{ owner: userId }, { members: userId }] }).select('_id').lean();
  return ps.map((p) => p._id);
}

/** Mongo filter matching every task the user may see: own, assigned, or inside a shared project. */
async function taskScope(userId) {
  const ids = await projectIdsFor(userId);
  return { $or: [{ userId }, { assignee: userId }, { project: { $in: ids } }] };
}

async function findAccessibleTask(id, userId) {
  if (!isId(id)) return null;
  const scope = await taskScope(userId);
  return Task.findOne({ $and: [{ _id: id }, scope] });
}

/** Everyone who should receive realtime updates about a task. */
async function audienceForTask(task) {
  const set = new Set([String(task.userId)]);
  if (task.assignee) set.add(String(task.assignee._id || task.assignee));
  if (task.project) {
    const p = await Project.findById(task.project._id || task.project).select('owner members').lean();
    if (p) { set.add(String(p.owner)); p.members.forEach((m) => set.add(String(m))); }
  }
  return [...set];
}

module.exports = { isId, projectIdsFor, taskScope, findAccessibleTask, audienceForTask };
