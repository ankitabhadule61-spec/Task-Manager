require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { nextOccurrence, buildNextInstance } = require('../services/recurrence');

test('daily / weekly steps', () => {
  assert.equal(nextOccurrence(new Date(2030, 0, 1), 'daily', 1).getDate(), 2);
  assert.equal(nextOccurrence(new Date(2030, 0, 1), 'weekly', 2).getDate(), 15);
});

test('weekdays skips weekends', () => {
  const fri = new Date(2030, 0, 4); // Friday
  assert.equal(nextOccurrence(fri, 'weekdays').getDay(), 1); // Monday
});

test('monthly clamps to the end of shorter months', () => {
  const d = nextOccurrence(new Date(2030, 0, 31), 'monthly', 1);
  assert.equal(d.getMonth(), 1);
  assert.equal(d.getDate(), 28);
});

test('none returns null / no next instance', () => {
  assert.equal(nextOccurrence(new Date(), 'none'), null);
  assert.equal(buildNextInstance({ recurrence: { frequency: 'none' } }), null);
});

test('next instance resets subtasks and keeps the reminder offset', () => {
  const due = new Date(2035, 5, 10, 17, 0);
  const next = buildNextInstance({
    title: 'Weekly review', description: '', priority: 'high', tags: ['a'], estimateMinutes: 30,
    subtasks: [{ title: 'x', done: true }], recurrence: { frequency: 'weekly', interval: 1 },
    dueDate: due, reminderAt: new Date(due.getTime() - 3600000), userId: 'u1',
  });
  assert.equal(next.status, 'todo');
  assert.equal(next.subtasks[0].done, false);
  assert.equal(next.dueDate.getDate(), 17);
  assert.equal(next.dueDate.getTime() - next.reminderAt.getTime(), 3600000);
});

test('late completion skips to a future due date', () => {
  const next = buildNextInstance({ title: 't', recurrence: { frequency: 'daily', interval: 1 }, dueDate: new Date(2020, 0, 1), userId: 'u' });
  assert.ok(next.dueDate > new Date());
});
