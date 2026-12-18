import mongoose from 'mongoose';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { SERVER_ROOT } from './paths.js';

let localServer;

export async function connectDatabase() {
  const test = !!process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === 'test';
  const temporary = test && process.env.USE_MEMORY_DB === 'true';
  if (!temporary && process.env.MONGODB_URI) {
    // Never silently create an empty database when the configured database is unavailable.
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    return { mode: 'mongodb' };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('Production requires MONGODB_URI.');
  if (!temporary && process.env.USE_MEMORY_DB === 'true') {
    throw new Error('Remove USE_MEMORY_DB or configure a persistent MONGODB_URI.');
  }
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const instance = { dbName: 'civicfix', launchTimeout: 60000, ip: '127.0.0.1', storageEngine: 'wiredTiger' };
  if (!temporary) {
    instance.dbPath = path.join(SERVER_ROOT, '.data', 'mongodb');
    await mkdir(instance.dbPath, { recursive: true, mode: 0o700 });
  }
  localServer = await MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION || '7.0.24' }, instance
  });
  await mongoose.connect(localServer.getUri('civicfix'));
  return { mode: temporary ? 'test' : 'local-disk' };
}

export async function disconnectDatabase() {
  const { flushAudit } = await import('../services/auditService.js');
  await flushAudit();
  await mongoose.disconnect();
  if (localServer) {
    await localServer.stop({ doCleanup: !localServer.opts.instance?.dbPath, force: false });
    localServer = null;
  }
}
