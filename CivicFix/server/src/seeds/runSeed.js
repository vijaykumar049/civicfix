import dotenv from 'dotenv';
import { SERVER_ENV_PATH } from '../config/paths.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { seedDatabase } from './seedData.js';

dotenv.config({ path: SERVER_ENV_PATH });

async function run() {
  try {
    await connectDatabase();
    await seedDatabase();
    console.log('Administrator and municipal records are ready.');
  } catch (err) {
    console.error('[Seed Runner] Failed:', err);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

run();
