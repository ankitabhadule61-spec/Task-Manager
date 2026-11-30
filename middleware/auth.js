const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');

/** Verifies a JWT and returns the matching user, or null. Shared by REST and Socket.IO. */
async function userFromToken(token) {
  if (!token) return null;
  let decoded;
  try { decoded = jwt.verify(token, env.jwtSecret); } catch { return null; }
  if (!decoded || !decoded.id) return null;
  const user = await User.findById(decoded.id).select('+passwordChangedAt');
  if (!user) return null;
  // Tokens issued before the last password change are no longer valid
  if (user.passwordChangedAt && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) return null;
  return user;
}

function signToken(user) {
  return jwt.sign({ id: String(user._id) }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return res.status(401).json({ message: 'Please sign in to continue' });
  const user = await userFromToken(token);
  if (!user) return res.status(401).json({ message: 'Your session is invalid or has expired' });
  req.user = user;
  req.userId = String(user._id);
  next();
}

module.exports = auth;
module.exports.userFromToken = userFromToken;
module.exports.signToken = signToken;
