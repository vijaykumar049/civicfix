import { Notification, User } from '../models/index.js';
import { sendEmail as dispatchEmail } from './emailService.js';
import { buildLocalizedNotifications } from './multilingualService.js';

let ioInstance = null;

export function setSocketIO(io) {
  ioInstance = io;
}

export function getSocketIO() {
  return ioInstance;
}

export async function notifyUser({
  userId,
  userEmail = null,
  title,
  message,
  type = 'system',
  complaintRef = null,
  complaintCode = '',
  sendEmail = false,
  language = null,
}) {
  let targetLang = language;
  let resolvedEmail = userEmail;
  if ((!targetLang || (sendEmail && !resolvedEmail)) && userId) {
    try {
      const u = await User.findById(userId).select('preferredLanguage email').lean();
      if (!targetLang) targetLang = u?.preferredLanguage || 'en';
      if (!resolvedEmail && u?.email) resolvedEmail = u.email;
    } catch {
      targetLang = targetLang || 'en';
    }
  }
  targetLang = targetLang || 'en';

  const localized = buildLocalizedNotifications({ type, complaintCode, title, message });
  const chosen = localized[targetLang] || localized.en;

  const notification = await Notification.create({
    userId,
    title: chosen.title || title,
    message: chosen.message || message,
    type,
    complaintRef,
    complaintCode,
    language: targetLang,
    localized,
    channel: ioInstance ? 'socket' : 'in_app',
  });

  if (ioInstance) {
    ioInstance.to(`user:${String(userId)}`).emit('notification:new', notification);
  }

  if (sendEmail && resolvedEmail) {
    try {
      await dispatchEmail({
        to: resolvedEmail,
        subject: `[CivicFix] ${title}`,
        text: `${message}\n\nComplaint ID: ${complaintCode || 'N/A'}`,
      });
    } catch (err) {
      console.warn('[Email] Send failed:', err.message);
    }
  }

  return notification;
}

export function broadcastComplaintEvent(eventName, payload) {
  if (ioInstance) {
    ioInstance.emit(eventName, { complaintId: payload.complaintId, status: payload.status });
  }
}

/**
 * Notifies the reporting citizen plus all linked duplicate supporters/upvoters on status updates.
 */
export async function notifyLinkedSupporters({
  complaint,
  title,
  message,
  type = 'status_updated',
  sendEmail = false,
}) {
  if (!complaint) return;
  const recipientIds = new Set();
  if (complaint.citizenId) recipientIds.add(String(complaint.citizenId?._id || complaint.citizenId));
  if (Array.isArray(complaint.supporters)) {
    for (const s of complaint.supporters) {
      if (s) recipientIds.add(String(s?._id || s));
    }
  }

  for (const uid of recipientIds) {
    await notifyUser({
      userId: uid,
      title,
      message,
      type,
      complaintRef: complaint._id,
      complaintCode: complaint.complaintId,
      sendEmail,
    });
  }
}

/**
 * Notifies all active Admin accounts whenever a platform activity occurs.
 */
export async function notifyAdminsOfActivity({
  actor = null,
  action,
  resourceType,
  resourceId = '',
  details = {},
}) {
  if (!action || action === 'SYSTEM_SEED_INITIALIZED' || action === 'SYSTEM_INITIALIZED') return;
  try {
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id preferredLanguage').lean();
    if (!admins.length) return;

    const actorLabel = actor?.email ? `${actor.email} (${actor.role || 'user'})` : 'System';
    const refPart = resourceId ? ` [${resourceType} ${resourceId}]` : ` [${resourceType}]`;
    const title = 'Admin Notice: ' + action.replace(/_/g, ' ');
    const outcome = details?.validationStatus || details?.status || details?.action;
    const message = (actorLabel + refPart + (outcome ? ' · ' + String(outcome).replace(/_/g, ' ') : '')).slice(0, 280);

    for (const admin of admins) {
      await notifyUser({
        userId: admin._id,
        title,
        message,
        type: 'system',
        complaintCode: details?.complaintId || (String(resourceId).startsWith('CFX-') ? resourceId : ''),
        language: admin.preferredLanguage || 'en',
      });
    }

    if (ioInstance) {
      ioInstance.to('role:admin').emit('admin:activity', {
        action,
        resourceType,
        resourceId: String(resourceId || ''),
        actorEmail: actor?.email || 'system',
        actorRole: actor?.role || 'system',
        details,
        createdAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn('[AdminActivityNotice] Failed:', err.message);
  }
}
