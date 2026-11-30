const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['assigned', 'comment', 'reminder', 'overdue', 'invite', 'info'], default: 'info' },
  message: { type: String, required: true, maxlength: 300 },
  task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task' },
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 }, // auto-delete after 30 days
});

module.exports = mongoose.model('Notification', NotificationSchema);
