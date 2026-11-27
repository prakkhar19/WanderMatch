import mongoose from 'mongoose';
import { afterAll, beforeAll } from 'vitest';
import { connectDatabase } from '../../src/config/db';
import { ensureDestinations } from '../../src/services/destination.service';

// Every test file gets its own database, so files cannot interfere with each other.
beforeAll(async () => {
  const base = new URL(process.env.WM_TEST_MONGO_URI!);
  base.pathname = `/wm_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await connectDatabase(base.toString());
  await ensureDestinations();
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
