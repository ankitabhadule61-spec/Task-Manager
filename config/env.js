require('dotenv').config();

const num = (v, d) => {
  if (v === undefined || v === '') return d;
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

const nodeEnv = process.env.NODE_ENV || 'development';

const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  port: num(process.env.PORT, 5000),
  appUrl: process.env.APP_URL || `http://localhost:${num(process.env.PORT, 5000)}`,
  clientOrigins: (process.env.CLIENT_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: bool(process.env.TRUST_PROXY, false),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/task_manager',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  bcryptRounds: num(process.env.BCRYPT_ROUNDS, 10),
  maxLoginAttempts: num(process.env.MAX_LOGIN_ATTEMPTS, 5),
  lockTimeMinutes: num(process.env.LOCK_TIME_MINUTES, 15),
  exposeResetLink: bool(process.env.EXPOSE_RESET_LINK, !(nodeEnv === 'production')),
  rateLimitWindowMs: num(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  rateLimitMax: num(process.env.RATE_LIMIT_MAX, 600),
  authRateLimitMax: num(process.env.AUTH_RATE_LIMIT_MAX, 30),
  schedulerIntervalMs: num(process.env.SCHEDULER_INTERVAL_MS, 60 * 1000),
};

if (!env.jwtSecret || env.jwtSecret.length < 16) {
  console.error('❌ ERROR: JWT_SECRET is missing or too short (min 16 chars). Copy .env.example to .env and set it.');
  process.exit(1);
}

module.exports = env;
