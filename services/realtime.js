const { Server } = require('socket.io');
const env = require('../config/env');
const { userFromToken } = require('../middleware/auth');

let io = null;

function init(server) {
  io = new Server(server, {
    cors: { origin: env.clientOrigins.length ? env.clientOrigins : false },
  });

  // Authenticate every socket with the same JWT used for the REST API
  io.use(async (socket, next) => {
    try {
      const user = await userFromToken(socket.handshake.auth && socket.handshake.auth.token);
      if (!user) return next(new Error('unauthorized'));
      socket.userId = String(user._id);
      next();
    } catch (e) { next(new Error('unauthorized')); }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.userId}`);
  });
  return io;
}

/** Send an event only to the given users (never broadcast to everyone). */
function emitToUsers(userIds, event, payload = {}) {
  if (!io) return;
  const rooms = [...new Set(userIds.map((id) => `user:${id}`))];
  if (rooms.length) io.to(rooms).emit(event, payload);
}

module.exports = { init, emitToUsers };
