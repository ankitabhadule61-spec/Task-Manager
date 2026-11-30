require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Task = require('../models/Task');
const Project = require('../models/Project');

const uid = () => new mongoose.Types.ObjectId();

test('status drives completed / completedAt', async () => {
  const t = new Task({ title: 'x', userId: uid(), status: 'done' });
  await t.validate();
  assert.equal(t.completed, true);
  assert.ok(t.completedAt);
  t.status = 'in_progress';
  await t.validate();
  assert.equal(t.completed, false);
  assert.equal(t.completedAt, undefined);
});

test('legacy task (completed only) maps to a status', async () => {
  const t = new Task({ title: 'old', userId: uid(), completed: true });
  await t.validate();
  assert.equal(t.status, 'done');
});

test('priority rank is derived', async () => {
  const t = new Task({ title: 'x', userId: uid(), priority: 'urgent' });
  await t.validate();
  assert.equal(t.priorityRank, 4);
});

test('changing the due date re-arms overdue notifications', async () => {
  const t = new Task({ title: 'x', userId: uid(), dueDate: new Date() });
  t.overdueNotified = true;
  t.$locals = {};
  await t.validate();            // new doc: dueDate modified => reset
  assert.equal(t.overdueNotified, false);
});

test('title is required and length-limited', async () => {
  await assert.rejects(new Task({ userId: uid() }).validate());
  await assert.rejects(new Task({ title: 'x'.repeat(201), userId: uid() }).validate());
});

test('overdue + subtask virtuals', () => {
  const t = new Task({ title: 'x', userId: uid(), dueDate: new Date(Date.now() - 1000), subtasks: [{ title: 'a', done: true }, { title: 'b' }] });
  assert.equal(t.isOverdue, true);
  assert.deepEqual(t.subtaskProgress, { done: 1, total: 2 });
});

test('project access check', () => {
  const owner = uid(), member = uid();
  const p = new Project({ name: 'P', owner, members: [member] });
  assert.ok(p.hasAccess(owner));
  assert.ok(p.hasAccess(member));
  assert.ok(!p.hasAccess(uid()));
});
