const mongoose = require('mongoose');
const { Schema } = mongoose;

const STATUSES = ['todo', 'in_progress', 'review', 'done'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const PRIORITY_RANK = { low: 1, medium: 2, high: 3, urgent: 4 };
const FREQUENCIES = ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'];

const SubtaskSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  done: { type: Boolean, default: false },
});

const CommentSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  createdAt: { type: Date, default: Date.now },
});

const ActivitySchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  action: { type: String, maxlength: 60 },
  detail: { type: String, maxlength: 200 },
  at: { type: Date, default: Date.now },
}, { _id: false });

const TaskSchema = new Schema({
  title: { type: String, required: [true, 'Title is required'], trim: true, maxlength: 200 },
  description: { type: String, trim: true, maxlength: 5000, default: '' },
  status: { type: String, enum: STATUSES },
  completed: { type: Boolean, default: false }, // kept in sync with status (v1 compatibility)
  completedAt: { type: Date },
  priority: { type: String, enum: PRIORITIES, default: 'medium' },
  priorityRank: { type: Number, default: 2 },
  dueDate: { type: Date },
  reminderAt: { type: Date },
  reminderSent: { type: Boolean, default: false },
  overdueNotified: { type: Boolean, default: false },
  tags: { type: [{ type: String, trim: true, lowercase: true, maxlength: 30 }], default: [] },
  subtasks: { type: [SubtaskSchema], default: [] },
  comments: { type: [CommentSchema], default: [] },
  activity: { type: [ActivitySchema], default: [] },
  recurrence: {
    frequency: { type: String, enum: FREQUENCIES, default: 'none' },
    interval: { type: Number, min: 1, max: 365, default: 1 },
  },
  estimateMinutes: { type: Number, min: 0, max: 100000, default: 0 },
  timeSpent: { type: Number, min: 0, default: 0 }, // seconds
  timerStartedAt: { type: Date },
  timerUser: { type: Schema.Types.ObjectId, ref: 'User' },
  order: { type: Number, default: () => Date.now() },
  archived: { type: Boolean, default: false },
  project: { type: Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
  assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true }, // creator
}, { timestamps: true });

TaskSchema.index({ userId: 1, status: 1, archived: 1 });
TaskSchema.index({ dueDate: 1 });

// Legacy documents (v1) have no `status`
TaskSchema.post('init', function () {
  if (!this.status) this.status = this.completed ? 'done' : 'todo';
});

TaskSchema.pre('validate', function () {
  if (!this.status) this.status = this.completed ? 'done' : 'todo';
  this.completed = this.status === 'done';
  if (this.completed && !this.completedAt) this.completedAt = new Date();
  if (!this.completed) this.completedAt = undefined;
  this.priorityRank = PRIORITY_RANK[this.priority] || 2;
  if (this.isModified('dueDate')) this.overdueNotified = false;
  if (this.isModified('reminderAt')) this.reminderSent = false;
  if (this.activity.length > 40) this.activity = this.activity.slice(-40);
});

TaskSchema.virtual('isOverdue').get(function () {
  if (!this.dueDate) return false;
  return !this.completed && new Date() > this.dueDate;
});
TaskSchema.virtual('subtaskProgress').get(function () {
  const total = this.subtasks.length;
  return { done: this.subtasks.filter((s) => s.done).length, total };
});
TaskSchema.virtual('timerRunning').get(function () { return !!this.timerStartedAt; });

TaskSchema.set('toObject', { virtuals: true });
TaskSchema.set('toJSON', { virtuals: true });

const Task = mongoose.model('Task', TaskSchema);
Task.STATUSES = STATUSES;
Task.PRIORITIES = PRIORITIES;
Task.PRIORITY_RANK = PRIORITY_RANK;
Task.FREQUENCIES = FREQUENCIES;
module.exports = Task;
