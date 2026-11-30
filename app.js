const path = require('path');
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const mongoose = require('mongoose');

const env = require('./config/env');
const { securityHeaders, sanitizeBody } = require('./middleware/security');
const rateLimit = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();
app.disable('x-powered-by');
if (env.trustProxy) app.set('trust proxy', 1);

app.use(securityHeaders);
app.use(cors({
  origin: env.clientOrigins.length ? env.clientOrigins : false, // same-origin only unless CLIENT_ORIGIN is set
  credentials: false,
}));
app.use(bodyParser.json({ limit: '1mb' }));
app.use(sanitizeBody);

/* ---------- API ---------- */
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected', uptime: Math.round(process.uptime()) });
});

app.use('/api', rateLimit({ windowMs: env.rateLimitWindowMs, max: env.rateLimitMax }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/stats', require('./routes/stats'));
app.use('/api', notFound);

/* ---------- Frontend ---------- */
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: env.isProd ? '1h' : 0 }));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use(errorHandler);

module.exports = app;
