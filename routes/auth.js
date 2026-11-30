const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { body } = require('express-validator');
const User = require('../models/User');
const env = require('../config/env');
const auth = require('../middleware/auth');
const { signToken } = auth;
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const { HttpError } = require('../middleware/error');

const router = express.Router();
// Strict limiter only on the endpoints that can be brute-forced (not on /me, which runs on every page load)
const strict = rateLimit({ windowMs: env.rateLimitWindowMs, max: env.authRateLimitMax, message: 'Too many attempts. Please wait a few minutes and try again.' });

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const emailRule = () => body('email').isEmail().withMessage('Enter a valid email address').bail().normalizeEmail({ gmail_remove_dots: false });
const passwordRule = (field = 'password') => body(field)
  .isString().withMessage('Password is required').bail()
  .isLength({ min: 8, max: 128 }).withMessage('Password must be 8–128 characters')
  .matches(/[A-Z]/).withMessage('Password needs an uppercase letter')
  .matches(/[a-z]/).withMessage('Password needs a lowercase letter')
  .matches(/[0-9]/).withMessage('Password needs a number')
  .matches(/[@$!%*?&]/).withMessage('Password needs a special character (@$!%*?&)');

const session = (user) => ({ token: signToken(user), user: user.toPublic() });

/* ---------------------------------------------------------------- register */
router.post('/register', strict, [
  body('username').isString().trim().isLength({ min: 3, max: 30 }).withMessage('Username must be 3–30 characters'),
  emailRule(),
  passwordRule(),
  validate,
], async (req, res) => {
  const { username, email, password } = req.body;
  if (await User.findOne({ email })) throw new HttpError(409, 'That email is already registered');
  if (await User.findOne({ username })) throw new HttpError(409, 'That username is already taken');
  const user = await User.create({ username, email, password: await bcrypt.hash(password, env.bcryptRounds), lastLoginAt: new Date() });
  res.status(201).json(session(user));
});

/* ---------------------------------------------------------------- login (with lockout) */
router.post('/login', strict, [emailRule(), body('password').isString().notEmpty().withMessage('Password is required'), validate], async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password +failedLoginAttempts +lockUntil');
  const fail = () => new HttpError(401, 'Invalid email or password');
  if (!user) { await bcrypt.compare(password, '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv'); throw fail(); }

  if (user.lockUntil && user.lockUntil > new Date()) {
    const mins = Math.ceil((user.lockUntil - Date.now()) / 60000);
    throw new HttpError(423, `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`);
  }
  if (!(await bcrypt.compare(password, user.password))) {
    user.failedLoginAttempts = (user.lockUntil && user.lockUntil <= new Date() ? 0 : user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= env.maxLoginAttempts) {
      user.lockUntil = new Date(Date.now() + env.lockTimeMinutes * 60000);
      user.failedLoginAttempts = 0;
    }
    await user.save();
    throw fail();
  }
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  res.json(session(user));
});

/* ---------------------------------------------------------------- profile */
router.get('/me', auth, (req, res) => res.json({ user: req.user.toPublic() }));

router.patch('/me', auth, [
  body('username').optional().isString().trim().isLength({ min: 3, max: 30 }).withMessage('Username must be 3–30 characters'),
  body('preferences.theme').optional().isIn(['light', 'dark', 'system']).withMessage('Invalid theme'),
  body('preferences.defaultView').optional().isIn(['dashboard', 'board', 'list', 'calendar']).withMessage('Invalid default view'),
  validate,
], async (req, res) => {
  const { username, preferences } = req.body;
  if (username && username !== req.user.username) {
    if (await User.findOne({ username, _id: { $ne: req.userId } })) throw new HttpError(409, 'That username is already taken');
    req.user.username = username;
  }
  if (preferences) {
    if (preferences.theme) req.user.preferences.theme = preferences.theme;
    if (preferences.defaultView) req.user.preferences.defaultView = preferences.defaultView;
  }
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

router.post('/change-password', auth, [
  body('currentPassword').isString().notEmpty().withMessage('Enter your current password'),
  passwordRule('newPassword'),
  validate,
], async (req, res) => {
  const user = await User.findById(req.userId).select('+password');
  if (!(await bcrypt.compare(req.body.currentPassword, user.password))) throw new HttpError(400, 'Current password is incorrect');
  user.password = await bcrypt.hash(req.body.newPassword, env.bcryptRounds);
  user.passwordChangedAt = new Date();
  await user.save();
  res.json({ message: 'Password changed', token: signToken(user) });
});

/* ---------------------------------------------------------------- password reset */
router.post('/forgot-password', strict, [emailRule(), validate], async (req, res) => {
  const generic = 'If that email is registered, a reset link has been generated.';
  const user = await User.findOne({ email: req.body.email });
  if (!user) return res.json({ message: generic });
  const raw = crypto.randomBytes(32).toString('hex');
  user.resetTokenHash = sha256(raw);
  user.resetTokenExpires = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();
  const link = `${env.appUrl}/reset.html?token=${raw}`;
  // No email provider is wired up: in development the link is printed here and returned to the page.
  console.log(`🔑 Password reset link for ${user.email}: ${link}`);
  res.json({ message: generic, ...(env.exposeResetLink ? { resetLink: link } : {}) });
});

router.post('/reset-password', strict, [
  body('token').isString().matches(/^[a-f0-9]{64}$/).withMessage('This reset link is invalid'),
  passwordRule(),
  validate,
], async (req, res) => {
  const user = await User.findOne({ resetTokenHash: sha256(req.body.token), resetTokenExpires: { $gt: new Date() } }).select('+resetTokenHash +resetTokenExpires');
  if (!user) throw new HttpError(400, 'This reset link is invalid or has expired');
  user.password = await bcrypt.hash(req.body.password, env.bcryptRounds);
  user.resetTokenHash = undefined;
  user.resetTokenExpires = undefined;
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.passwordChangedAt = new Date();
  await user.save();
  res.json({ message: 'Password updated. You can sign in now.' });
});

module.exports = router;
