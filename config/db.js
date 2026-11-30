const mongoose = require('mongoose');
const env = require('./env');

async function migrateLegacyTasks() {
  // Tasks created by the first version only had `completed`; bring them up to date.
  const Task = require('../models/Task');
  const ops = [
    Task.updateMany({ status: { $exists: false }, completed: true }, { $set: { status: 'done' } }),
    Task.updateMany({ status: { $exists: false } }, { $set: { status: 'todo' } }),
    Task.updateMany({ priority: { $exists: false } }, { $set: { priority: 'medium' } }),
  ];
  for (const [p, r] of Object.entries(Task.PRIORITY_RANK)) {
    ops.push(Task.updateMany({ priority: p, priorityRank: { $exists: false } }, { $set: { priorityRank: r } }));
  }
  await Promise.all(ops);
}

async function connectDB() {
  mongoose.set('strictQuery', true);
  try {
    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 8000 });
  } catch (err) {
    console.error(`❌ Could not connect to MongoDB at ${env.mongoUri}\n   ${err.message}`);
    console.error('   Start MongoDB locally (or run `docker compose up -d`) or point MONGO_URI at MongoDB Atlas.');
    process.exit(1);
  }
  console.log('✅ MongoDB connected');
  await migrateLegacyTasks();
}

module.exports = connectDB;
