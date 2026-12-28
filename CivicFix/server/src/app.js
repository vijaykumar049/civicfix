import path from 'path';
import mongoose from 'mongoose';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { authenticate } from './middleware/auth.js';
import { recordAudit } from './services/auditService.js';
import { Attachment, Complaint } from './models/index.js';
import authRoutes from './routes/auth.js';
import complaintRoutes from './routes/complaints.js';
import aiRoutes from './routes/ai.js';
import officerRoutes from './routes/officer.js';
import workerRoutes from './routes/worker.js';
import adminRoutes from './routes/admin.js';
import communityRoutes from './routes/community.js';
import publicRoutes from './routes/public.js';
import notificationRoutes from './routes/notifications.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { UPLOADS_DIR, CLIENT_DIST_DIR } from './config/paths.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim());

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
          return cb(null, true);
        }
        return cb(new Error('CORS policy blocked origin'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  // Media requests are authenticated separately so normal image tags work without query-string tokens.
  app.use(['/api', '/uploads'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  app.use('/uploads', authenticate, async (req, res, next) => {
    try {
      const key = '/uploads' + req.path;
      const att = await Attachment.findOne({ url: key }).lean();
      req.civicfixAttachment = att;
      // Match the role protections used by the dashboards themselves.
      if (req.user.mustChangePassword) return res.status(403).json({ error: 'Change your temporary password first.' });
      const elevated = req.user.role === 'admin';
      if (att && (elevated || String(att.uploadedBy) === String(req.user._id))) return next();
      const query = att?.complaintId ? { _id: att.complaintId } : { 'voiceMetadata.audioUrl': key };
      const report = await Complaint.findOne(query).select('citizenId assignedWorkerId departmentId isResidentialPrivacyProtected validationResult.status').lean();
      const member = report && (elevated || String(report.citizenId) === String(req.user._id) ||
        String(report.assignedWorkerId) === String(req.user._id) ||
        // The single municipal officer oversees all complaints, regardless of department.
        req.user.role === 'officer');
      if (member || (att && report && !report.isResidentialPrivacyProtected &&
        ['AUTO_APPROVED','MANUALLY_APPROVED'].includes(report.validationResult?.status))) return next();
      return res.sendStatus(404);
    } catch (error) { next(error); }
  }, async (req, res, next) => {
    // This runs only after the existing attachment/complaint access checks.
    const att = req.civicfixAttachment;
    if (att?.storageProvider !== 'gridfs') return next();
    if (!['GET', 'HEAD'].includes(req.method)) return res.sendStatus(405);
    try {
      if (!mongoose.mongo.ObjectId.isValid(att.publicId)) return res.sendStatus(404);
      const id = new mongoose.mongo.ObjectId(att.publicId);
      const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'civicfixEvidence' });
      const file = await bucket.find({ _id: id }).limit(1).next();
      if (!file) return res.sendStatus(404);
      res.set('Content-Type', att.mimeType || 'application/octet-stream');
      res.set('Content-Length', String(file.length));
      res.set('Cache-Control', 'private, no-store');
      if (req.method === 'HEAD') return res.end();
      const stream = bucket.openDownloadStream(id);
      stream.once('error', (err) => {
        if (res.headersSent) res.destroy(err);
        else next(err);
      });
      res.once('close', () => stream.destroy());
      stream.pipe(res);
    } catch (error) { next(error); }
  }, express.static(UPLOADS_DIR, { dotfiles: 'deny', index: false }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'CivicFix API',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes, notFoundHandler);
  app.use('/api', authenticate);
  // Audit actions not already recorded in domain services. Never log headers, passwords, photos or message content.
  app.use('/api', (req, res, next) => {
    const path = req.path;
    const method = req.method;
    const actions = [
      [/^\/complaints\/upload$/, 'LIVE_PHOTO_UPLOADED'],
      [/^\/complaints\/[^/]+\/upvote-duplicate$/, 'DUPLICATE_SUPPORTED'],
      [/^\/officer\/complaints\/[^/]+\/assign$/, 'WORKER_ASSIGNED'],
      [/^\/worker\/tasks\/[^/]+\/progress$/, 'FIELD_PROGRESS_UPDATED'],
      [/^\/ai\/(voice-intake|verify-image|analyze|civicbot)$/, 'AI_TOOL_USED'],
      [/^\/(admin|officer)\/.*export\//, 'REPORT_EXPORTED'],
      [/^\/admin\/(wards|departments)$/, 'MUNICIPAL_DATA_UPDATED'],
    ];
    const match = actions.find(([rx]) => rx.test(path));
    res.on('finish', () => {
      const denied = res.statusCode === 403;
      const failedComplaint = res.statusCode >= 400 && method === 'POST' && /^\/complaints(\/upload)?\/?$/.test(path);
      const action = denied ? 'ACCESS_DENIED' : failedComplaint ? 'SUBMISSION_BLOCKED' : res.statusCode < 400 && match?.[1];
      if (action) void recordAudit({ actor: req.user, action, resourceType: path.split('/')[1],
        details: { method, operation: req.route?.path || '', status: res.statusCode } });
    });
    next();
  });
  app.use('/api/complaints', complaintRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/officer', officerRoutes);
  app.use('/api/worker', workerRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/community', communityRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/notifications', notificationRoutes);

  // Serve built React frontend in production if present
  // Google Identity Services needs popup communication on the React sign-in page.
  const allowLoginPopup = res => res.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  app.use(express.static(CLIENT_DIST_DIR, {
    setHeaders(res, file) { if (file.endsWith('index.html')) allowLoginPopup(res); },
  }));
  app.get(/^(?!\/api|\/uploads).*/, (req, res, next) => {
    allowLoginPopup(res);
    const indexPath = path.join(CLIENT_DIST_DIR, 'index.html');
    res.sendFile(indexPath, (err) => {
      if (err) next();
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
