import { Complaint, User, StatusHistory } from '../models/index.js';
import { getSlaMatrixConfig, getValidationConfig } from '../config/validationConfig.js';
import { notifyUser, broadcastComplaintEvent, notifyLinkedSupporters } from './notificationService.js';
import { recordAudit } from './auditService.js';

export const ESCALATION_LEVELS = [
  'None',
  'Officer',
  'Senior Officer',
  'Department Head',
  'Higher Authority',
];

let schedulerTimer = null;

/**
 * Computes SLA deadline from configurable per-category & per-priority SLA matrix.
 */
export async function computeSlaDeadline({
  category = '',
  priority = 'Medium',
  departmentSlaHours = 48,
  createdAt = new Date(),
  slaMatrixOverride = null,
}) {
  const matrix = slaMatrixOverride || (await getSlaMatrixConfig());
  const catRow = matrix.byCategory?.[category];
  let hours =
    (catRow && Number.isFinite(Number(catRow[priority])) ? Number(catRow[priority]) : null) ??
    (Number.isFinite(Number(matrix.byPriority?.[priority])) ? Number(matrix.byPriority[priority]) : null);

  if (hours === null) {
    const mult =
      priority === 'Emergency'
        ? 0.05
        : priority === 'Critical'
        ? 0.25
        : priority === 'High'
        ? 0.5
        : priority === 'Medium'
        ? 1
        : 1.5;
    hours = (departmentSlaHours || 48) * mult;
  }

  return new Date(new Date(createdAt).getTime() + hours * 3600 * 1000);
}

/**
 * Checks overdue open complaints and escalates level by level:
 * Officer (1) -> Senior Officer (2) -> Department Head (3) -> Higher Authority (4).
 */
export async function runEscalationSweep({ now = new Date(), actor = null } = {}) {
  const matrix = await getSlaMatrixConfig();
  const overdueCandidates = await Complaint.find({
    resolutionDeadline: { $lt: now },
    status: { $nin: ['Resolved', 'Citizen Verified'] },
    'validationResult.status': { $in: ['AUTO_APPROVED','MANUALLY_APPROVED'] },
    mergedInto: null,
    $or: [
      { escalationLevel: { $exists: false } },
      { escalationLevel: 0 },
      { escalationLevel: { $lt: 4 }, nextEscalationAt: { $lte: now } },
      { escalationLevel: { $lt: 4 }, nextEscalationAt: null },
    ],
  });

  const escalatedComplaints = [];

  for (const c of overdueCandidates) {
    const currentLevel = Number(c.escalationLevel || 0);
    if (currentLevel >= 4) continue;
    if (currentLevel > 0 && c.nextEscalationAt && new Date(c.nextEscalationAt) > now) {
      continue;
    }

    const nextLevel = currentLevel + 1;
    const nextLevelName = ESCALATION_LEVELS[nextLevel] || 'Higher Authority';
    const prevPriority = c.priority;

    if (c.priority === 'Low') c.priority = 'Medium';
    else if (c.priority === 'Medium') c.priority = 'High';
    else if (c.priority === 'High' && nextLevel >= 2) c.priority = 'Critical';

    const stepHours = Number(matrix.escalationStepHours?.[c.priority] ?? 12);
    c.escalated = true;
    c.escalatedAt = now;
    c.escalationLevel = nextLevel;
    c.escalationLevelName = nextLevelName;
    c.nextEscalationAt = nextLevel < 4 ? new Date(now.getTime() + stepHours * 3600 * 1000) : null;

    const reason = `SLA deadline (${new Date(c.resolutionDeadline).toLocaleString()}) exceeded. Escalated to Level ${nextLevel}: ${nextLevelName}.`;
    const notifiedRoles = nextLevel === 1 ? ['officer'] : nextLevel === 2 ? ['officer', 'senior_officer'] : ['department_head', 'admin'];

    c.escalationHistory = c.escalationHistory || [];
    c.escalationHistory.push({
      level: nextLevel,
      levelName: nextLevelName,
      escalatedAt: now,
      reason,
      previousPriority: prevPriority,
      newPriority: c.priority,
      notifiedRoles,
    });

    const hist = await StatusHistory.create({
      complaintId: c._id,
      fromStatus: c.status,
      toStatus: c.status,
      changedBy: actor?._id || c.citizenId,
      changedByRole: actor?.role || 'system',
      changedByName: actor?.name || 'SLA Escalation Scheduler',
      note: reason,
    });
    c.statusHistory.push(hist._id);
    await c.save();

    // Notify responsible officer(s), admins, and linked citizen supporters
    const recipientUsers = [];
    if (c.assignedOfficerId) recipientUsers.push(c.assignedOfficerId);
    if (nextLevel >= 2 && c.departmentId) {
      const deptOfficers = await User.find({ role: 'officer', departmentId: c.departmentId, isActive: true }).select('_id');
      recipientUsers.push(...deptOfficers.map((u) => u._id));
    }
    if (nextLevel >= 3) {
      const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
      recipientUsers.push(...admins.map((u) => u._id));
    }

    const uniqueStaff = [...new Set(recipientUsers.map(String))];
    for (const uid of uniqueStaff) {
      await notifyUser({
        userId: uid,
        title: `SLA Escalation L${nextLevel} → ${nextLevelName} (${c.complaintId})`,
        message: reason,
        type: 'escalation',
        complaintRef: c._id,
        complaintCode: c.complaintId,
        sendEmail: nextLevel >= 3 || c.priority === 'Emergency',
      });
    }

    await notifyLinkedSupporters({
      complaint: c,
      title: `Complaint Escalated to ${nextLevelName} (${c.complaintId})`,
      message: `Your complaint exceeded its SLA target and has been escalated to ${nextLevelName} for faster action.`,
      type: 'escalation',
    });

    broadcastComplaintEvent('complaint:escalated', {
      _id: c._id,
      complaintId: c.complaintId,
      escalationLevel: nextLevel,
      escalationLevelName: nextLevelName,
      priority: c.priority,
    });

    await recordAudit({
      actor,
      action: 'AUTO_ESCALATION_TRIGGERED',
      resourceType: 'Complaint',
      resourceId: c.complaintId,
      details: {
        level: nextLevel,
        levelName: nextLevelName,
        previousPriority: prevPriority,
        newPriority: c.priority,
      },
    });

    escalatedComplaints.push({
      _id: c._id,
      complaintId: c.complaintId,
      escalationLevel: nextLevel,
      escalationLevelName: nextLevelName,
      priority: c.priority,
    });
  }

  return {
    checkedCount: overdueCandidates.length,
    escalatedCount: escalatedComplaints.length,
    escalatedComplaints,
  };
}

export async function startEscalationScheduler() {
  if (schedulerTimer || process.env.NODE_ENV === 'test') return null;
  const cfg = await getValidationConfig();
  const intervalMs = Math.max(30000, Number(cfg.escalationCheckIntervalMs || 5 * 60 * 1000));
  schedulerTimer = setInterval(() => {
    runEscalationSweep().catch((err) => console.error('[EscalationScheduler] Sweep failed:', err.message));
  }, intervalMs);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
  return schedulerTimer;
}

export function stopEscalationScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
