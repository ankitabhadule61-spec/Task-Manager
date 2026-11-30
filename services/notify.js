const Notification = require('../models/Notification');
const { emitToUsers } = require('./realtime');

/** Creates a notification and pushes it live. Never notifies the actor about their own action. */
async function notify(userId, { type, message, task, actor }) {
  if (!userId || (actor && String(actor) === String(userId))) return null;
  const n = await Notification.create({ user: userId, type, message, task: task || undefined });
  emitToUsers([userId], 'notification', { id: n._id, type, message, task: task || null, createdAt: n.createdAt });
  return n;
}

module.exports = notify;
