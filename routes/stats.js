const express = require('express');
const Task = require('../models/Task');
const auth = require('../middleware/auth');
const { taskScope } = require('../services/access');
const { computeStats } = require('../services/stats');

const router = express.Router();
router.use(auth);

router.get('/', async (req, res) => {
  const scope = await taskScope(req.userId);
  const tasks = await Task.find(scope)
    .select('title status priority dueDate completedAt tags timeSpent project archived estimateMinutes')
    .populate({ path: 'project', select: 'name color icon' })
    .lean();
  const tzOffset = parseInt(req.query.tzOffset, 10);
  res.json(computeStats(tasks, { tzOffset: Number.isFinite(tzOffset) ? tzOffset : 0 }));
});

module.exports = router;
