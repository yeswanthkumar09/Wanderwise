import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './database/connection.js';
import { logger } from './utils/logger.js';

let server;

async function startServer() {
  const env = getEnv();
  await connectDatabase(env.mongodbUri);

  const app = createApp();
  server = app.listen(env.port, () => {
    logger.info(
      { port: env.port, env: env.nodeEnv },
      'Wanderwise backend server listening'
    );
  });
}

async function shutdown(signal) {
  logger.info({ signal }, 'Shutdown signal received');
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => {
  shutdown('SIGINT').catch((err) => {
    logger.error({ errMessage: err.message }, 'Error during SIGINT shutdown');
    process.exit(1);
  });
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM').catch((err) => {
    logger.error({ errMessage: err.message }, 'Error during SIGTERM shutdown');
    process.exit(1);
  });
});

startServer().catch((error) => {
  logger.error({ errMessage: error.message }, 'Fatal startup failure');
  process.exit(1);
});
