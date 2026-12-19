import { resolveEvidence } from '../services/liveEvidence.js';
import express from 'express';
import { Complaint, Assignment, StatusHistory, Attachment, User } from '../models/index.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { notifyUser, broadcastComplaintEvent, notifyLinkedSupporters } from '../services/notificationService.js';
import { verifyResolutionBeforeAfter } from '../services/resolutionVerificationService.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();

router.use(authenticate, requireRole('worker'));

// Worker assigned tasks & completion history
router.get('/tasks', async (req, res, next) => {
  try {
    const filter = req.user.role === 'worker' ? { assignedWorkerId: req.user._id } : { assignedWorkerId: { $ne: null } };
    const tasks = await Complaint.find(filter)
      .populate('departmentId', 'name code')
      .populate('wardId', 'name code city district')
      .populate('assignedOfficerId', 'name phone email')
      .sort({ resolutionDeadline: 1, createdAt: -1 })
      .lean();

    const PRIORITY_RANK = { Emergency: 0, Critical: 1, High: 2, Medium: 3, Low: 4 };
    tasks.sort((a, b) => {
      const ra = PRIORITY_RANK[a.priority] ?? 3;
      const rb = PRIORITY_RANK[b.priority] ?? 3;
      if (ra !== rb) return ra - rb;
      return new Date(a.resolutionDeadline || a.createdAt) - new Date(b.resolutionDeadline || b.createdAt);
    });

    const assignments = await Assignment.find(
      req.user.role === 'worker' ? { workerId: req.user._id } : {}
    )
      .sort({ createdAt: -1 })
      .lean();

    const assignmentMap = Object.fromEntries(assignments.slice().reverse().map((a) => [String(a.complaintId), a]));

    res.json({
      tasks: tasks.map((t) => ({
        ...t,
        assignment: assignmentMap[String(t._id)] || null,
      })),
      stats: {
        total: tasks.length,
        needsAcknowledge: tasks.filter((t) => ['Approved', 'Verified'].includes(t.status)).length,
        pending: tasks.filter((t) => ['Assigned', 'Reopened'].includes(t.status)).length,
        inProgress: tasks.filter((t) => t.status === 'In Progress').length,
        pendingVerification: tasks.filter((t) => t.status === 'Pending Verification').length,
        completed: tasks.filter((t) => ['Resolved', 'Citizen Verified'].includes(t.status)).length,
      },
    });
  } catch (err) {
    next(err);
  }
});

async function notifyResponsibleOfficers(complaint, { title, message, type = 'status_updated', sendEmail = false }) {
  const officerIds = new Set();
  if (complaint.assignedOfficerId) officerIds.add(String(complaint.assignedOfficerId?._id || complaint.assignedOfficerId));
  const activeOfficers = await User.find({ role: 'officer', isActive: true }).select('_id email').lean();
  for (const off of activeOfficers) officerIds.add(String(off._id));

  for (const oid of officerIds) {
    await notifyUser({
      userId: oid,
      title,
      message,
      type,
      complaintRef: complaint._id,
      complaintCode: complaint.complaintId,
      sendEmail,
    });
  }
}

// Worker acknowledges assignment -> transitions status to 'Assigned'
router.patch('/tasks/:id/acknowledge', async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Task complaint not found.' });

    if (req.user.role === 'worker' && String(complaint.assignedWorkerId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'This task is not assigned to you.' });
    }
    if (['Rejected', 'Resolved', 'Citizen Verified', 'Pending Verification', 'In Progress'].includes(complaint.status)) {
      return res.status(409).json({ error: `Cannot acknowledge a task in "${complaint.status}" status.` });
    }

    const prevStatus = complaint.status;
    complaint.status = 'Assigned';
    const noteText = String(req.body?.note || '').trim() || `Assignment acknowledged by field worker ${req.user.name}.`;

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: 'Assigned',
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: noteText,
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    const assignment = await Assignment.findOne({ complaintId: complaint._id, workerId: req.user._id }).sort({ createdAt: -1 });
    if (assignment) {
      assignment.status = 'Accepted';
      assignment.acknowledgedAt = new Date();
      assignment.workerNotes.push({
        authorId: req.user._id,
        authorName: req.user.name,
        authorRole: req.user.role,
        message: noteText,
      });
      await assignment.save();
    }

    await Promise.all([
      notifyLinkedSupporters({
        complaint,
        title: `Worker Acknowledged Task (${complaint.complaintId})`,
        message: `Field worker ${req.user.name} acknowledged the assignment and will begin field work shortly.`,
        type: 'worker_assigned',
        sendEmail: true,
      }),
      notifyResponsibleOfficers(complaint, {
        title: `Assignment Acknowledged (${complaint.complaintId})`,
        message: `${req.user.name} acknowledged task ${complaint.complaintId} (${complaint.status}).`,
        type: 'status_updated',
      }),
    ]);

    broadcastComplaintEvent('complaint:updated', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
    });

    await recordAudit({
      actor: req.user,
      action: 'WORKER_ACKNOWLEDGED_ASSIGNMENT',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { fromStatus: prevStatus, toStatus: 'Assigned' },
    });

    res.json({ complaint, assignment });
  } catch (err) {
    next(err);
  }
});

// Worker updates task progress ('Assigned', 'In Progress') or submits completion photos ('Pending Verification')
router.patch('/tasks/:id/progress', async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Task complaint not found.' });

    if (req.user.role === 'worker' && String(complaint.assignedWorkerId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'This task is not assigned to you.' });
    }

    const { status, note = '', resolutionImages = [], attachmentIds = [], resolutionNotes = '' } = req.body;
    if (status === 'Resolved') {
      return res.status(403).json({
        error: 'Only the Municipal Officer can mark a complaint as Resolved after verifying completion photos. Submit completion proof with status "Pending Verification".',
      });
    }
    const allowedWorkerStatuses = ['Assigned', 'In Progress', 'Pending Verification'];
    if (status && !allowedWorkerStatuses.includes(status)) {
      return res.status(400).json({ error: 'Workers can update status to "Assigned", "In Progress", or "Pending Verification".' });
    }
    if (['Resolved', 'Citizen Verified', 'Rejected'].includes(complaint.status)) {
      return res.status(409).json({ error: `Task in "${complaint.status}" state cannot be modified by worker.` });
    }
    if (complaint.status === 'Pending Verification' && status === 'In Progress') {
      return res.status(409).json({ error: 'Task is awaiting Municipal Officer verification.' });
    }

    if (!Array.isArray(resolutionImages) || !Array.isArray(attachmentIds)) {
      return res.status(400).json({ error: 'Invalid completion evidence.' });
    }
    const hasEvidence = resolutionImages.length > 0 || attachmentIds.length > 0;
    // A retry of exactly the already-saved receipt never creates duplicate evidence.
    if (status === 'Pending Verification' && attachmentIds.length === 1 &&
      ['Pending Verification', 'Reopened'].includes(complaint.status) &&
      String(complaint.resolutionImages.at(-1)?.attachmentId) === String(attachmentIds[0])) {
      return res.json({ complaint });
    }
    if (complaint.status === 'Pending Verification') {
      return res.status(409).json({ error: 'Task is awaiting Municipal Officer verification.' });
    }
    if (status === 'Pending Verification' && !hasEvidence) {
      return res.status(400).json({ error: 'A new live after-repair completion photo is required.' });
    }
    if (hasEvidence && status !== 'Pending Verification') {
      return res.status(400).json({ error: 'Completion evidence must accompany a Pending Verification update.' });
    }
    const prevStatus = complaint.status;
    if (status) complaint.status = status;

    const uploadedAfterAtts = [];
    const normalizedAfter = [];
    if (resolutionImages.length || attachmentIds.length) {
      const { att, image } = await resolveEvidence({
        body: { attachmentIds, images: resolutionImages },
        user: req.user,
        purpose: 'resolution_evidence',
        category: complaint.category,
      });
      const linked = await Attachment.updateOne({ _id: att._id, complaintId: null }, { complaintId: complaint._id });
      if (!linked.modifiedCount) return res.status(409).json({ error: 'Photo already in use.' });
      uploadedAfterAtts.push(att);
      normalizedAfter.push(image);
      complaint.resolutionImages.push(image);
    }

    if (resolutionNotes) {
      complaint.resolutionNotes = String(resolutionNotes).trim();
    }

    if (complaint.status === 'Pending Verification') {
      if (complaint.resolutionImages.length === 0) {
        return res.status(400).json({ error: 'A live after-repair completion photo is required.' });
      }

      const resVerify = await verifyResolutionBeforeAfter({
        complaint,
        afterAttachments: uploadedAfterAtts,
        afterImages: normalizedAfter.length > 0 ? normalizedAfter : complaint.resolutionImages,
        resolutionNotes: complaint.resolutionNotes,
      });
      complaint.resolutionVerification = resVerify;

      if (resVerify.status === 'FAILED') {
        complaint.status = 'Reopened';
        complaint.resolvedAt = null;
      } else {
        complaint.status = 'Pending Verification';
        complaint.resolvedAt = null;
        complaint.completionVerification = {
          ...(complaint.completionVerification?.toObject?.() || complaint.completionVerification || {}),
          status: 'Pending',
          verifiedBy: null,
          verifiedAt: null,
        };
      }

      await recordAudit({
        actor: req.user,
        action:
          resVerify.status === 'FAILED'
            ? 'RESOLUTION_VERIFICATION_FAILED'
            : 'COMPLETION_EVIDENCE_SUBMITTED',
        resourceType: 'Complaint',
        resourceId: complaint.complaintId,
        details: resVerify,
      });
    }

    const histNote =
      complaint.resolutionVerification?.status === 'FAILED' && complaint.status === 'Reopened'
        ? `Auto-reopened: Before/after verification failed — ${complaint.resolutionVerification.reason}`
        : complaint.status === 'Pending Verification'
        ? `Completion evidence submitted by ${req.user.name}. Awaiting Municipal Officer verification.${resolutionNotes || note ? ` Note: ${resolutionNotes || note}` : ''}`
        : note || resolutionNotes || `Worker updated status to ${complaint.status}.`;

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: complaint.status,
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: histNote,
      evidenceImages: complaint.resolutionImages.map((i) => i.url),
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    const assignment = await Assignment.findOne({ complaintId: complaint._id }).sort({ createdAt: -1 });
    if (assignment) {
      if (complaint.status === 'Assigned') {
        assignment.status = 'Accepted';
        if (!assignment.acknowledgedAt) assignment.acknowledgedAt = new Date();
      } else if (complaint.status === 'Pending Verification') {
        assignment.status = 'Pending Verification';
      } else {
        assignment.status = 'In Progress';
      }
      if (note || resolutionNotes) {
        assignment.workerNotes.push({
          authorId: req.user._id,
          authorName: req.user.name,
          authorRole: req.user.role,
          message: note || resolutionNotes,
        });
      }
      await assignment.save();
    }

    // Notify citizen, linked duplicate supporters & Municipal Officer
    await notifyLinkedSupporters({
      complaint,
      title:
        complaint.status === 'Pending Verification'
          ? `Work Completed — Pending Officer Verification (${complaint.complaintId})`
          : complaint.status === 'Reopened'
          ? `Resolution Verification Failed — Reopened (${complaint.complaintId})`
          : `Work Update (${complaint.complaintId})`,
      message:
        complaint.status === 'Pending Verification'
          ? `Field worker ${req.user.name} submitted completion photos. The Municipal Officer will verify the repair shortly.`
          : complaint.status === 'Reopened'
          ? `Automated before/after verification reopened this task: ${complaint.resolutionVerification?.reason || 'Verification check failed.'}`
          : `Field technician ${req.user.name} updated status to ${complaint.status}.`,
      type: complaint.status === 'Pending Verification' ? 'resolution_uploaded' : 'status_updated',
      sendEmail: complaint.status === 'Pending Verification',
    });

    await notifyResponsibleOfficers(complaint, {
      title:
        complaint.status === 'Pending Verification'
          ? `Verification Required (${complaint.complaintId})`
          : `Worker Update (${complaint.complaintId})`,
      message:
        complaint.status === 'Pending Verification'
          ? `${req.user.name} uploaded completion photos for ${complaint.complaintId}. Review and approve resolution or send back for rework.`
          : `${req.user.name} updated task ${complaint.complaintId} to ${complaint.status}.`,
      type: complaint.status === 'Pending Verification' ? 'resolution_uploaded' : 'status_updated',
      sendEmail: complaint.status === 'Pending Verification',
    });

    broadcastComplaintEvent('complaint:updated', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
    });

    res.json({ complaint, assignment });
  } catch (err) {
    next(err);
  }
});

// Add officer-worker communication note
router.post('/tasks/:id/message', async (req, res, next) => {
  try {
    const { message } = req.body;
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Message text is required.' });
    }
    const assignment = await Assignment.findOne({ complaintId: req.params.id, workerId: req.user._id }).sort({ createdAt: -1 });
    if (!assignment) return res.status(404).json({ error: 'Assignment record not found.' });

    assignment.workerNotes.push({
      authorId: req.user._id,
      authorName: req.user.name,
      authorRole: req.user.role,
      message: String(message).trim(),
    });
    await assignment.save();
    await recordAudit({ actor: req.user, action: 'WORKER_MESSAGE', resourceType: 'Assignment', resourceId: assignment._id });
    res.json({ assignment });
  } catch (err) {
    next(err);
  }
});

export default router;
