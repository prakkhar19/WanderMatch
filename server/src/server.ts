import http from 'node:http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { emailConfigured, env } from './config/env';
import { logger } from './config/logger';
import { startScheduler } from './jobs/scheduler';
import { ensureDestinations } from './services/destination.service';
import { setIo } from './sockets/hub';
import { initSockets } from './sockets';

async function main() {
  await connectDatabase();
  await ensureDestinations();

  const app = createApp();
  const server = http.createServer(app);
  const io = initSockets(server);
  const stopScheduler = startScheduler();

  server.listen(env.PORT, () => {
    logger.info(`WanderMatch API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
    logger.info(`API docs: http://localhost:${env.PORT}/api/docs`);
    if (!emailConfigured)
      logger.warn(
        env.NODE_ENV === 'production'
          ? 'No email provider is configured (BREVO_API_KEY or SMTP_*): emails will NOT be sent.'
          : `SMTP is not configured: emails are captured at http://localhost:${env.PORT}/api/dev/outbox instead of being sent.`,
      );
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down gracefully');
    const force = setTimeout(() => {
      logger.error('Graceful shutdown timed out — forcing exit');
      process.exit(1);
    }, 10_000);
    force.unref();
    try {
      stopScheduler();
      await io.close(); // also closes the HTTP server and stops accepting connections
      setIo(null);
      await disconnectDatabase();
      logger.info('Shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => logger.error({ err: reason }, 'Unhandled promise rejection'));
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    void shutdown('uncaughtException');
  });
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
