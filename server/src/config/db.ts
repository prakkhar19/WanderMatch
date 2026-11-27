import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { env, isProd, isTest } from './env';
import { logger } from './logger';

let embedded: { stop: () => Promise<unknown> } | null = null;
let transactionsSupported = false;

/**
 * Connects to MONGODB_URI (MongoDB Atlas in production). When the URI is empty
 * in development, an embedded MongoDB is started with its data kept under
 * server/.data so the app runs with zero external setup. Never used in production.
 */
export async function connectDatabase(uriOverride?: string): Promise<void> {
  let uri = uriOverride ?? env.MONGODB_URI;
  if (!uri) {
    if (isProd) throw new Error('MONGODB_URI is required in production');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    if (isTest) {
      // Test / end-to-end runs get a throwaway in-memory database that never touches development data.
      const server = await MongoMemoryServer.create({ instance: { dbName: 'wandermatch_e2e' } });
      embedded = server;
      uri = server.getUri('wandermatch_e2e');
    } else {
      const here = path.dirname(fileURLToPath(import.meta.url));
      const dbPath = path.resolve(here, '../../.data/mongo');
      fs.mkdirSync(dbPath, { recursive: true });
      logger.warn(
        'MONGODB_URI is not set — starting the embedded development MongoDB (data in server/.data). The first run downloads a MongoDB binary.',
      );
      const server = await MongoMemoryServer.create({
        instance: { dbPath, storageEngine: 'wiredTiger', dbName: 'wandermatch' },
      });
      embedded = server;
      uri = server.getUri('wandermatch');
    }
  }
  mongoose.set('strictQuery', true);
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (err) => logger.error({ err }, 'MongoDB connection error'));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15_000, autoIndex: true });
  // Build every declared index up-front so unique constraints are enforced before traffic arrives.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  try {
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    transactionsSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    transactionsSupported = false;
  }
  logger.info({ transactions: transactionsSupported }, 'MongoDB connected');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (embedded) await embedded.stop();
  embedded = null;
}

export const dbReady = () => mongoose.connection.readyState === 1;

/**
 * Runs `work` in a transaction when the deployment supports it (replica set /
 * Atlas). On a standalone server it runs without one — callers must therefore
 * order their writes so a partial failure is recoverable.
 */
export async function withTransaction<T>(
  work: (session: mongoose.ClientSession | undefined) => Promise<T>,
): Promise<T> {
  if (!transactionsSupported) return work(undefined);
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
