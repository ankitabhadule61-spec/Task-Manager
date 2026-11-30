require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { computeStats } = require('../services/stats');

const now = new Date('2030-03-15T10:00:00Z');
const hours = (h) => new Date(now.getTime() + h * 3600000);

test('computes totals, overdue, streak and chart buckets', () => {
  const tasks = [
    { _id: 1, status: 'todo', priority: 'high', dueDate: hours(-30), tags: ['x'] },
    { _id: 2, status: 'in_progress', priority: 'low', dueDate: hours(2), tags: ['x', 'y'] },
    { _id: 3, status: 'done', priority: 'low', completedAt: hours(-1) },
    { _id: 4, status: 'done', priority: 'low', completedAt: hours(-25) },
    { _id: 5, status: 'todo', priority: 'medium', archived: true },
  ];
  const s = computeStats(tasks, { now, tzOffset: 0 });
  assert.equal(s.totals.all, 4);
  assert.equal(s.totals.done, 2);
  assert.equal(s.totals.overdue, 1);
  assert.equal(s.totals.dueToday, 1);
  assert.equal(s.streak, 2);
  assert.equal(s.completedByDay.length, 14);
  assert.equal(s.completedByDay[13].count, 1);
  assert.equal(s.topTags[0].tag, 'x');
  assert.equal(s.completionRate, 50);
});

test('handles an empty list', () => {
  const s = computeStats([], { now });
  assert.equal(s.totals.all, 0);
  assert.equal(s.streak, 0);
});
