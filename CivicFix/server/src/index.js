import dotenv from 'dotenv';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';

import { SERVER_ENV_PATH } from './config/paths.js';
import { resolveSession, getJwtSecret } from './middleware/auth.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { generateCivicBotReply } from './services/aiService.js';
import { seedDatabase } from './seeds/seedData.js';
import { createApp } from './app.js';
import { setSocketIO } from './services/notificationService.js';
import { startEscalationScheduler } from './services/escalationService.js';

dotenv.config({ path: SERVER_ENV_PATH });

const PORT = Number(process.env.PORT || 5000);

async function startServer() {
  getJwtSecret();
  await connectDatabase();
  await seedDatabase();

  const app = createApp();
  const server = http.createServer(app);

  const io = new SocketIOServer(server, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const session = await resolveSession(socket.handshake.auth?.token);
      if (!session || session.user.mustChangePassword) return next(new Error('Sign in required.'));
      socket.data.userId = String(session.user._id);
      socket.data.role = session.user.role;
      socket.data.expiresAt = session.expiresAt;
      return next();
    } catch { return next(new Error('Sign in required.')); }
  });

  io.on('connection', socket => {
    socket.join('user:' + socket.data.userId);
    socket.join('role:' + socket.data.role);
    const timer = setTimeout(() => socket.disconnect(true),
      Math.max(0, Math.min(2147483647, socket.data.expiresAt - Date.now())));
    socket.once('disconnect', () => clearTimeout(timer));
  });

  for (const event of ['SIGTERM', 'SIGINT']) process.once(event, async () => {
    io.close();
    await disconnectDatabase();
    process.exit(0);
  });

  setSocketIO(io);

  server.listen(PORT, () => {
    console.log(`[CivicFix Server] Listening on http://localhost:${PORT}`);
    generateCivicBotReply({ message: 'How to report a complaint?', language: 'en' })
      .then(result => {
        if (result.provider !== 'civicfix_local_nlp' || !result.reply) throw new Error('Missing local reply');
        console.info('[LocalAI] CivicBot local processing check passed.');
      })
      .catch(() => console.warn('[LocalAI] CivicBot local processing check failed.'));
    startEscalationScheduler().catch((err) => console.warn('[EscalationScheduler] Init failed:', err.message));
  });
}

startServer().catch((err) => {
  console.error('[CivicFix Server] Fatal startup error:', err.message);
  process.exit(1);
});
