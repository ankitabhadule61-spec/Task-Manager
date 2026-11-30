const express = require('express');
const { param } = require('express-validator');
const Notification = require('../models/Notification');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();
router.use(auth);

router.get('/', async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.userId }).sort({ createdAt: -1 }).limit(50),
    Notification.countDocuments({ user: req.userId, read: false }),
  ]);
  res.json({ notifications: items, unread });
});

router.post('/read-all', async (req, res) => {
  await Notification.updateMany({ user: req.userId, read: false }, { $set: { read: true } });
  res.json({ message: 'All marked as read' });
});

router.post('/:id/read', param('id').isMongoId(), validate, async (req, res) => {
  await Notification.updateOne({ _id: req.params.id, user: req.userId }, { $set: { read: true } });
  res.json({ message: 'Marked as read' });
});

router.delete('/', async (req, res) => {
  await Notification.deleteMany({ user: req.userId });
  res.json({ message: 'Notifications cleared' });
});

module.exports = router;
