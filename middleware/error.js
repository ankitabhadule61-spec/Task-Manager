const env = require('../config/env');

function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Server error';

  if (err.type === 'entity.parse.failed') { status = 400; message = 'Invalid JSON body'; }
  else if (err.type === 'entity.too.large') { status = 413; message = 'Request body too large'; }
  else if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  } else if (err.name === 'CastError') { status = 400; message = `Invalid ${err.path}`; }
  else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyPattern || {})[0] || 'value';
    message = `${field.charAt(0).toUpperCase() + field.slice(1)} is already taken`;
  }

  if (status >= 500) console.error('❌', err);
  res.status(status).json({ message: status >= 500 && env.isProd ? 'Internal server error' : message });
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

module.exports = { notFound, errorHandler, HttpError };
