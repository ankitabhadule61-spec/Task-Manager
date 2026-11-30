/* Seeds a demo account with realistic data:  npm run seed
   Login: demo@taskflow.dev / Demo@1234 */
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const env = require('../config/env');
const User = require('../models/User');
const Task = require('../models/Task');
const Project = require('../models/Project');
const Notification = require('../models/Notification');

const day = (n, h = 17) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d; };

(async () => {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 8000 });

  const old = await User.find({ email: { $in: ['demo@taskflow.dev', 'teammate@taskflow.dev'] } });
  const oldIds = old.map((u) => u._id);
  await Task.deleteMany({ userId: { $in: oldIds } });
  await Project.deleteMany({ owner: { $in: oldIds } });
  await Notification.deleteMany({ user: { $in: oldIds } });
  await User.deleteMany({ _id: { $in: oldIds } });

  const hash = await bcrypt.hash('Demo@1234', env.bcryptRounds);
  const me = await User.create({ username: 'demo', email: 'demo@taskflow.dev', password: hash, avatarColor: '#4f46e5' });
  const mate = await User.create({ username: 'priya', email: 'teammate@taskflow.dev', password: hash, avatarColor: '#059669' });

  const launch = await Project.create({ name: 'Website launch', description: 'Ship the new marketing site', color: '#4f46e5', icon: '🚀', owner: me._id, members: [mate._id] });
  const study = await Project.create({ name: 'Semester studies', color: '#d97706', icon: '📚', owner: me._id });
  const home = await Project.create({ name: 'Personal', color: '#db2777', icon: '🏡', owner: me._id });

  const mk = (o) => ({ userId: me._id, activity: [{ user: me._id, action: 'created', at: new Date() }], ...o });
  const sub = (...t) => t.map((x) => ({ title: x[0], done: !!x[1] }));
  let k = 0;
  const tasks = [
    mk({ title: 'Design hero section', description: 'Headline, illustration and primary call to action.', status: 'done', priority: 'high', project: launch._id, assignee: mate._id, tags: ['design'], completedAt: day(-1, 12), dueDate: day(-1), timeSpent: 5400 }),
    mk({ title: 'Write homepage copy', status: 'done', priority: 'medium', project: launch._id, tags: ['content'], completedAt: day(-2, 15), dueDate: day(-2) }),
    mk({ title: 'Set up analytics', status: 'done', priority: 'low', project: launch._id, tags: ['dev'], completedAt: day(-3, 11) }),
    mk({ title: 'Build pricing page', description: 'Three tiers with a monthly / yearly toggle.', status: 'in_progress', priority: 'high', project: launch._id, assignee: mate._id, tags: ['dev', 'design'], dueDate: day(2), subtasks: sub(['Wireframe', true], ['Tier cards', true], ['Toggle logic'], ['Mobile layout']), estimateMinutes: 240, timeSpent: 3600 }),
    mk({ title: 'Fix navbar on mobile', status: 'review', priority: 'urgent', project: launch._id, tags: ['bug', 'dev'], dueDate: day(0), comments: [{ user: mate._id, text: 'Menu overlaps the logo below 380px.' }] }),
    mk({ title: 'Prepare launch announcement', status: 'todo', priority: 'medium', project: launch._id, tags: ['content'], dueDate: day(6), reminderAt: day(5, 9) }),
    mk({ title: 'Cross-browser QA', status: 'todo', priority: 'medium', project: launch._id, tags: ['qa'], dueDate: day(4), subtasks: sub(['Chrome'], ['Firefox'], ['Safari']) }),
    mk({ title: 'Submit DBMS assignment', description: 'ER diagram + normalisation up to 3NF.', status: 'todo', priority: 'urgent', project: study._id, tags: ['college'], dueDate: day(-1) }),
    mk({ title: 'Revise operating systems notes', status: 'in_progress', priority: 'medium', project: study._id, tags: ['college', 'revision'], dueDate: day(1), subtasks: sub(['Scheduling', true], ['Memory management'], ['File systems']), estimateMinutes: 90 }),
    mk({ title: 'Read chapter 5: Networks', status: 'todo', priority: 'low', project: study._id, tags: ['college'], dueDate: day(3) }),
    mk({ title: 'Weekly review', description: 'Look back, plan the next week.', status: 'todo', priority: 'medium', project: home._id, tags: ['routine'], dueDate: day(2, 18), recurrence: { frequency: 'weekly', interval: 1 } }),
    mk({ title: 'Go for a run', status: 'done', priority: 'low', project: home._id, tags: ['health'], completedAt: day(0, 7), recurrence: { frequency: 'daily', interval: 1 }, dueDate: day(0, 7) }),
    mk({ title: 'Pay electricity bill', status: 'todo', priority: 'high', project: home._id, tags: ['bills'], dueDate: day(1), reminderAt: day(0, 20) }),
    mk({ title: 'Plan weekend trip', status: 'todo', priority: 'low', tags: ['ideas'] }),
    mk({ title: 'Call the bank', status: 'in_progress', priority: 'medium', dueDate: day(0, 18) }),
    mk({ title: 'Renew library card', status: 'done', priority: 'low', completedAt: day(-5, 10) }),
    mk({ title: 'Back up laptop', status: 'done', priority: 'medium', completedAt: day(-4, 20), tags: ['dev'] }),
    mk({ title: 'Update résumé', status: 'todo', priority: 'medium', dueDate: day(8), tags: ['career'], subtasks: sub(['Projects section'], ['Skills'], ['Proofread']) }),
  ];
  for (const t of tasks) { t.order = Date.now() + (k += 1); await Task.create(t); }

  await Notification.create([
    { user: me._id, type: 'assigned', message: 'priya assigned you “Fix navbar on mobile”' },
    { user: me._id, type: 'comment', message: 'priya commented on “Fix navbar on mobile”' },
  ]);

  console.log('🌱 Seeded.\n   Login:     demo@taskflow.dev / Demo@1234\n   Teammate:  teammate@taskflow.dev / Demo@1234');
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
