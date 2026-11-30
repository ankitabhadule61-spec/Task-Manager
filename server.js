const http = require('http');
const mongoose = require('mongoose');
const env = require('./config/env');
const connectDB = require('./config/db');
const app = require('./app');
const realtime = require('./services/realtime');
const scheduler = require('./services/scheduler');

async function main() {
  await connectDB();
  const server = http.createServer(app);
  realtime.init(server);
  scheduler.start();

  server.listen(env.port, () => {
    console.log(`🚀 TaskFlow running at ${env.appUrl}  (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`\n${signal} received, shutting down…`);
    scheduler.stop();
    server.close(async () => { await mongoose.disconnect(); process.exit(0); });
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => { console.error('❌ Failed to start:', err); process.exit(1); });
