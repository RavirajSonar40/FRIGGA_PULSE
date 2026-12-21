import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createApp } from './app.js';
import { monitoringEngine } from './monitoring/monitoringEngine.js';

try {
  await connectDatabase();
} catch (error) {
  console.error('MongoDB startup failed:', error.name);
  await disconnectDatabase();
  process.exit(1);
}

const server = createApp({ clientOrigin: env.CLIENT_ORIGIN }).listen(env.PORT, () => {
  console.log(`Pulse API listening on port ${env.PORT}`);
});
monitoringEngine.start();

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down`);
  const timeout = setTimeout(() => process.exit(1), env.MONITOR_SHUTDOWN_TIMEOUT_MS + 1000);
  timeout.unref();
  try {
    const closing = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await Promise.all([closing, monitoringEngine.stop()]);
    await disconnectDatabase();
    clearTimeout(timeout);
  } catch (error) {
    console.error('Shutdown failed:', error.message);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
server.on('error', async error => {
  console.error('HTTP server failed:', error.message);
  await monitoringEngine.stop().catch(() => {});
  await disconnectDatabase();
  process.exit(1);
});
