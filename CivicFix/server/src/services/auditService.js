import { AuditLog } from '../models/index.js';
import { notifyAdminsOfActivity } from './notificationService.js';

const pending = new Set();
export function recordAudit(event) {
  const operation = writeAudit(event);
  pending.add(operation);
  operation.finally(() => pending.delete(operation));
  return operation;
}
export const flushAudit = () => Promise.allSettled([...pending]);

async function writeAudit({
  actor = null,
  action,
  resourceType,
  resourceId = '',
  details = {},
  ipAddress = '',
}) {
  try {
    await AuditLog.create({
      actorId: actor?._id || null,
      actorEmail: actor?.email || 'system',
      actorRole: actor?.role || 'system',
      action,
      resourceType,
      resourceId: String(resourceId || ''),
      details,
      ipAddress,
    });
    await notifyAdminsOfActivity({ actor, action, resourceType, resourceId, details });
  } catch (err) {
    console.error('[AuditLog] Failed to write audit entry:', err.message);
  }
}
