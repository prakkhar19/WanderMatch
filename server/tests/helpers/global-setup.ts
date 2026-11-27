import { MongoMemoryReplSet } from 'mongodb-memory-server';

/** One in-memory replica set (so transactions are exercised) shared by every test file. */
let replSet: MongoMemoryReplSet | undefined;

export async function setup() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.WM_TEST_MONGO_URI = replSet.getUri();
}

export async function teardown() {
  await replSet?.stop();
}
