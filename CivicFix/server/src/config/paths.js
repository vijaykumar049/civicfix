import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SERVER_ROOT = path.resolve(__dirname, '..', '..');
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');
export const UPLOADS_DIR = path.join(SERVER_ROOT, 'uploads');
export const AUDIO_UPLOADS_DIR = path.join(UPLOADS_DIR, 'audio');
export const DEMO_UPLOADS_DIR = path.join(UPLOADS_DIR, 'demo');
export const CLIENT_DIST_DIR = path.join(PROJECT_ROOT, 'client', 'dist');
export const SERVER_ENV_PATH = path.join(SERVER_ROOT, '.env');
