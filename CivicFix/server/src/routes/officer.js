import { resolveEvidence } from '../services/liveEvidence.js';
import express from 'express';
import {
  Complaint,
  Assignment,
  User,
  StatusHistory,
  Department,
  Attachment,
} from '../models/index.js';
import { COMPLAINT_PRIORITIES, COMPLAINT_STATUSES } from '../models/Complaint.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { notifyUser, broadcastComplaintEvent, notifyLinkedSupporters } from '../services/notificationService.js';
import { recordAudit } from '../services/auditService.js';
import { verifyResolutionBeforeAfter } from '../services/resolutionVerificationService.js';

const router = express.Router();

const WORKER_TYPES = [
  'Road & Civil Crew',
  'Electrician',
  'Sanitation Crew',
  'Plumber / Water Technician',
  'Drainage Crew',
  'Emergency Response Team',
  'General Field Technician',
];

const CATEGORY_TO_WORKER_TYPE = {
  Potholes: 'Road & Civil Crew',
  'Damaged roads': 'Road & Civil Crew',
  'Damaged footpaths': 'Road & Civil Crew',
  'Public infrastructure damage': 'Road & Civil Crew',
  'Damaged streetlights': 'Electrician',
  'Garbage accumulation': 'Sanitation Crew',
  'Public sanitation': 'Sanitation Crew',
  'Water leakage': 'Plumber / Water Technician',
  'Water supply problems': 'Plumber / Water Technician',
  'Drainage blockages': 'Drainage Crew',
  'Other civic issues': 'General Field Technician',
};

router.use(authenticate, requireRole('officer'));

function buildOfficerScope(user) {
  // Single Municipal Officer oversees all departments and wards city-wide
  if (user.role === 'officer') return {};
  return { departmentId: { $exists: false } };
}

// Officer municipality-wide overview & KPIs
router.get('/overview', async (req, res, next) => {
  try {
    const scope = buildOfficerScope(req.user);
    const now = new Date();

    const [complaints, workers, assignments] = await Promise.all([
      Complaint.find(scope)
        .populate('departmentId', 'name code')
        .populate('wardId', 'name code city district')
        .populate('assignedWorkerId', 'name phone city wardId workerType')
        .populate('citizenId', 'name email city')
        .populate({ path: 'statusHistory', options: { sort: { createdAt: 1 } } })
        .sort({ createdAt: -1 })
        .lean(),
      User.find({
        role: 'worker',
        isActive: true,
      })
        .select('name email phone city departmentId wardId workerType')
        .populate('wardId', 'name code city district')
        .populate('departmentId', 'name code')
        .lean(),
      Assignment.find().sort({ createdAt: -1 }).lean(),
    ]);

    const latestAssignmentMap = {};
    for (const a of assignments) {
      const k = String(a.complaintId);
      if (!latestAssignmentMap[k]) latestAssignmentMap[k] = a;
    }

    const enrichedComplaints = complaints.map((c) => ({
      ...c,
      latestAssignment: latestAssignmentMap[String(c._id)] || null,
    }));

    const PRIORITY_RANK = { Emergency: 0, Critical: 1, High: 2, Medium: 3, Low: 4 };
    enrichedComplaints.sort((a, b) => {
      const ra = PRIORITY_RANK[a.priority] ?? 3;
      const rb = PRIORITY_RANK[b.priority] ?? 3;
      if (ra !== rb) return ra - rb;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const overdue = enrichedComplaints.filter(
      (c) => c.resolutionDeadline && new Date(c.resolutionDeadline) < now && !['Resolved', 'Citizen Verified', 'Rejected'].includes(c.status)
    );

    const wardStatsMap = {};
    for (const c of enrichedComplaints) {
      const key = c.wardName || 'Unassigned Ward';
      if (!wardStatsMap[key]) {
        wardStatsMap[key] = { ward: key, total: 0, resolved: 0, pending: 0 };
      }
      wardStatsMap[key].total += 1;
      if (['Resolved', 'Citizen Verified'].includes(c.status)) wardStatsMap[key].resolved += 1;
      else wardStatsMap[key].pending += 1;
    }

    const workerPerf = workers.map((w) => {
      const wComplaints = enrichedComplaints.filter((c) => String(c.assignedWorkerId?._id || c.assignedWorkerId) === String(w._id));
      const completed = wComplaints.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status)).length;
      return {
        workerId: w._id,
        name: w.name,
        city: w.city,
        workerType: w.workerType || 'General Field Technician',
        assignedCount: wComplaints.length,
        completedCount: completed,
        activeCount: wComplaints.length - completed,
      };
    });

    const enrichedWorkers = workers.map((w) => {
      const activeTasks = enrichedComplaints.filter(
        (c) =>
          String(c.assignedWorkerId?._id || c.assignedWorkerId) === String(w._id) &&
          !['Resolved', 'Citizen Verified', 'Rejected'].includes(c.status)
      ).length;
      return {
        ...w,
        activeTaskCount: activeTasks,
        isAvailable: activeTasks < 5,
      };
    });

    res.json({
      department: req.user.departmentId || null,
      stats: {
        total: enrichedComplaints.length,
        submitted: enrichedComplaints.filter((c) => ['Submitted', 'Under Review'].includes(c.status)).length,
        approved: enrichedComplaints.filter((c) => ['Approved', 'Verified'].includes(c.status)).length,
        verified: enrichedComplaints.filter((c) => ['Approved', 'Verified'].includes(c.status)).length,
        assigned: enrichedComplaints.filter((c) => c.status === 'Assigned').length,
        inProgress: enrichedComplaints.filter((c) => ['In Progress', 'Reopened'].includes(c.status)).length,
        pendingVerification: enrichedComplaints.filter((c) => c.status === 'Pending Verification').length,
        rejected: enrichedComplaints.filter((c) => c.status === 'Rejected').length,
        resolved: enrichedComplaints.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status)).length,
        overdueCount: overdue.length,
        emergencyCount: enrichedComplaints.filter((c) => c.priority === 'Emergency' && !['Resolved', 'Citizen Verified', 'Rejected'].includes(c.status)).length,
        duplicateFlagged: enrichedComplaints.filter((c) => c.isDuplicateFlagged).length,
        suspiciousImagesCount: enrichedComplaints.filter((c) =>
          ['Needs Review', 'Suspicious'].includes(c.imageVerification?.verificationStatus)
        ).length,
      },
      complaints: enrichedComplaints,
      overdueComplaints: overdue,
      workers: enrichedWorkers,
      wardStats: Object.values(wardStatsMap),
      workerPerformance: workerPerf,
      workerTypes: WORKER_TYPES,
      categoryWorkerTypeMap: CATEGORY_TO_WORKER_TYPE,
    });
  } catch (err) {
    next(err);
  }
});

// Review / update complaint status, priority, deadline, or duplicate flag
router.patch('/complaints/:id/review', async (req, res, next) => {
  try {
    const scope = buildOfficerScope(req.user);
    const complaint = await Complaint.findOne({ _id: req.params.id, ...scope });
    if (complaint && !['AUTO_APPROVED','MANUALLY_APPROVED'].includes(complaint.validationResult?.status)) {
      return res.status(409).json({ error: 'An administrator must verify this report first.' });
    }
    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found in your authorized department.' });
    }

    const {
      status,
      priority,
      resolutionDeadline,
      category,
      note,
      overrideReason = '',
      isDuplicateFlagged,
      duplicateOf,
      resolutionImages = [],
      attachmentIds = [],
      resolutionNotes = '',
    } = req.body;
    const prevStatus = complaint.status;
    const prevPriority = complaint.priority;

    if (
      status === 'Resolved' &&
      complaint.resolutionImages.length === 0 &&
      resolutionImages.length === 0 &&
      attachmentIds.length === 0
    ) {
      return res.status(400).json({ error: 'Completion photo evidence is required before marking a complaint as Resolved.' });
    }
    if (status && COMPLAINT_STATUSES.includes(status)) complaint.status = status;
    if (priority && COMPLAINT_PRIORITIES.includes(priority)) {
      complaint.priority = priority;
      if (priority !== prevPriority) {
        complaint.priorityAnalysis = {
          ...(complaint.priorityAnalysis?.toObject?.() || complaint.priorityAnalysis || {}),
          overriddenBy: req.user._id,
          overrideReason: String(overrideReason || note || 'Officer priority override').trim(),
          overriddenAt: new Date(),
        };
      }
    }
    if (resolutionDeadline) complaint.resolutionDeadline = new Date(resolutionDeadline);
    if (category) complaint.category = category;
    if (typeof isDuplicateFlagged === 'boolean') complaint.isDuplicateFlagged = isDuplicateFlagged;
    if (duplicateOf !== undefined) complaint.duplicateOf = duplicateOf || null;
    if (resolutionNotes) complaint.resolutionNotes = String(resolutionNotes).trim();
    complaint.assignedOfficerId = req.user._id;

    const uploadedAfterAtts = [];
    const normalizedAfter = [];
    if (resolutionImages.length || attachmentIds.length) {
      const { att, image } = await resolveEvidence({ body: { attachmentIds, images: resolutionImages }, user: req.user,
        purpose: 'resolution_evidence', category: complaint.category });
      const linked = await Attachment.updateOne({ _id: att._id, complaintId: null }, { complaintId: complaint._id });
      if (!linked.modifiedCount) return res.status(409).json({ error: 'Photo already in use.' });
      uploadedAfterAtts.push(att);
      normalizedAfter.push(image);
      complaint.resolutionImages.push(image);
    }

    if (complaint.status === 'Resolved') {
      if (complaint.resolutionImages.length === 0 && !complaint.isDemoData) {
        return res.status(400).json({
          error: 'An "after" photo taken live with geo-tag is required when marking a complaint Resolved.',
        });
      }
      if (complaint.resolutionImages.length > 0) {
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
        } else if (resVerify.status === 'NEEDS_REVIEW') {
          complaint.status = 'Under Review';
          complaint.resolvedAt = null;
        } else if (!complaint.resolvedAt) {
          complaint.resolvedAt = new Date();
        }
      } else if (!complaint.resolvedAt) {
        complaint.resolvedAt = new Date();
      }
    }

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: complaint.status,
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: note || `Reviewed by officer (${complaint.status}, priority: ${complaint.priority}).`,
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    await notifyLinkedSupporters({
      complaint,
      title: `Complaint ${complaint.complaintId} Updated`,
      message: `Status is now "${complaint.status}" (Priority: ${complaint.priority}).`,
      type: 'status_updated',
    });

    broadcastComplaintEvent('complaint:updated', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
      priority: complaint.priority,
    });

    if (priority && priority !== prevPriority) {
      await recordAudit({
        actor: req.user,
        action: 'OFFICER_PRIORITY_OVERRIDE',
        resourceType: 'Complaint',
        resourceId: complaint.complaintId,
        details: { previousPriority: prevPriority, newPriority: priority, overrideReason: overrideReason || note || '' },
      });
    }

    await recordAudit({
      actor: req.user,
      action: 'OFFICER_REVIEW_COMPLAINT',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { status: complaint.status, priority: complaint.priority },
    });

    res.json({ complaint });
  } catch (err) {
    next(err);
  }
});

// Approve or reject a complaint and specify required worker type
router.patch('/complaints/:id/verify', async (req, res, next) => {
  try {
    const scope = buildOfficerScope(req.user);
    const complaint = await Complaint.findOne({ _id: req.params.id, ...scope });
    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }
    if (['Resolved', 'Citizen Verified'].includes(complaint.status)) {
      return res.status(409).json({ error: 'Resolved complaints cannot be re-approved or rejected.' });
    }

    const { decision, requiredWorkerType = '', rejectionReason = '', note = '' } = req.body;
    if (!['approve', 'verify', 'reject'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be approve, verify, or reject.' });
    }

    const prevStatus = complaint.status;
    const cleanNote = String(note || '').trim();

    if (decision === 'reject') {
      const cleanReason = String(rejectionReason || cleanNote || '').trim();
      if (cleanReason.length < 5) {
        return res.status(400).json({ error: 'Please provide a valid rejection reason (at least 5 characters).' });
      }
      complaint.status = 'Rejected';
      complaint.assignedOfficerId = req.user._id;
      complaint.officerVerification = {
        status: 'Rejected',
        requiredWorkerType: '',
        rejectionReason: cleanReason,
        note: cleanNote,
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      };
      if (complaint.validationResult) {
        complaint.validationResult.status = 'REJECTED';
      }

      const hist = await StatusHistory.create({
        complaintId: complaint._id,
        fromStatus: prevStatus,
        toStatus: 'Rejected',
        changedBy: req.user._id,
        changedByRole: req.user.role,
        changedByName: req.user.name,
        note: `Complaint rejected by ${req.user.name}. Reason: ${cleanReason}`,
      });
      complaint.statusHistory.push(hist._id);
      await complaint.save();

      await notifyLinkedSupporters({
        complaint,
        title: `Complaint Rejected (${complaint.complaintId})`,
        message: `Your complaint was rejected by the Municipal Officer. Reason: ${cleanReason}`,
        type: 'status_updated',
        sendEmail: true,
      });

      broadcastComplaintEvent('complaint:updated', {
        _id: complaint._id,
        complaintId: complaint.complaintId,
        status: complaint.status,
      });

      await recordAudit({
        actor: req.user,
        action: 'OFFICER_COMPLAINT_REJECTED',
        resourceType: 'Complaint',
        resourceId: complaint.complaintId,
        details: { fromStatus: prevStatus, rejectionReason: cleanReason },
        ipAddress: req.ip,
      });

      return res.json({ complaint });
    }

    const resolvedWorkerType = String(
      requiredWorkerType ||
        complaint.requiredWorkerType ||
        CATEGORY_TO_WORKER_TYPE[complaint.category] ||
        'General Field Technician'
    ).trim();

    complaint.status = 'Approved';
    complaint.requiredWorkerType = resolvedWorkerType;
    complaint.assignedOfficerId = req.user._id;
    complaint.officerVerification = {
      status: 'Approved',
      requiredWorkerType: resolvedWorkerType,
      rejectionReason: '',
      note: cleanNote,
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
    };
    if (complaint.validationResult?.status === 'NEEDS_MANUAL_REVIEW') {
      complaint.validationResult.status = 'MANUALLY_APPROVED';
    }

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: 'Approved',
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: `Approved by officer ${req.user.name}. Required worker type: ${resolvedWorkerType}.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    await notifyLinkedSupporters({
      complaint,
      title: `Complaint Approved (${complaint.complaintId})`,
      message: `Your complaint has been approved and queued for ${resolvedWorkerType} assignment.`,
      type: 'status_updated',
      sendEmail: true,
    });

    broadcastComplaintEvent('complaint:updated', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
    });

    await recordAudit({
      actor: req.user,
      action: 'OFFICER_COMPLAINT_APPROVED',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { fromStatus: prevStatus, requiredWorkerType: resolvedWorkerType },
      ipAddress: req.ip,
    });

    res.json({ complaint });
  } catch (err) {
    next(err);
  }
});

// Assign field worker to complaint (worker must acknowledge to move status to 'Assigned')
router.post('/complaints/:id/assign', async (req, res, next) => {
  try {
    const scope = buildOfficerScope(req.user);
    const complaint = await Complaint.findOne({ _id: req.params.id, ...scope });
    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }
    if (complaint.status === 'Rejected') {
      return res.status(409).json({ error: 'Rejected complaints cannot be assigned to a worker.' });
    }
    if (['Resolved', 'Citizen Verified', 'Pending Verification'].includes(complaint.status)) {
      return res.status(409).json({ error: `Complaints in "${complaint.status}" state cannot be reassigned.` });
    }
    if (!['AUTO_APPROVED', 'MANUALLY_APPROVED'].includes(complaint.validationResult?.status)) {
      return res.status(409).json({ error: 'An administrator must verify this report first.' });
    }
    if (!['Approved', 'Verified', 'Reopened', 'Assigned'].includes(complaint.status)) {
      return res.status(409).json({ error: 'Please approve this complaint before assigning a field worker.' });
    }

    const {
      workerId,
      instructions = '',
      deadline,
      priority,
      workerType = '',
      requiredWorkerType = '',
      allowCrossWard = false,
      awaitAcknowledgement = true,
    } = req.body;
    if (!workerId) return res.status(400).json({ error: 'Please select a municipal worker.' });

    const worker = await User.findOne({ _id: workerId, role: 'worker', isActive: true });
    if (!worker) return res.status(404).json({ error: 'Worker account not found.' });

    if (
      complaint.wardId &&
      worker.wardId &&
      String(complaint.wardId) !== String(worker.wardId) &&
      !allowCrossWard
    ) {
      return res.status(409).json({
        error: 'Selected worker belongs to a different ward. Select an available worker from this ward or enable cross-ward override.',
      });
    }

    const finalWorkerType = String(
      workerType ||
        requiredWorkerType ||
        complaint.requiredWorkerType ||
        CATEGORY_TO_WORKER_TYPE[complaint.category] ||
        'General Field Technician'
    ).trim();

    const prevStatus = complaint.status;
    complaint.assignedOfficerId = req.user._id;
    complaint.assignedWorkerId = worker._id;
    complaint.requiredWorkerType = finalWorkerType;
    if (!complaint.officerVerification || complaint.officerVerification.status === 'Pending') {
      complaint.officerVerification = {
        status: 'Approved',
        requiredWorkerType: finalWorkerType,
        rejectionReason: '',
        note: String(instructions || '').trim(),
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      };
    }
    if (priority && COMPLAINT_PRIORITIES.includes(priority)) complaint.priority = priority;
    if (deadline) complaint.resolutionDeadline = new Date(deadline);

    // Worker acknowledges assignment to transition complaint status to 'Assigned'
    const nextComplaintStatus = awaitAcknowledgement ? (['Approved', 'Verified'].includes(prevStatus) ? prevStatus : 'Approved') : 'Assigned';
    const nextAssignmentStatus = awaitAcknowledgement ? 'Pending Acknowledgement' : 'Assigned';
    complaint.status = nextComplaintStatus;

    const assignment = await Assignment.create({
      complaintId: complaint._id,
      departmentId: complaint.departmentId || worker.departmentId || req.user.departmentId,
      officerId: req.user._id,
      workerId: worker._id,
      workerType: finalWorkerType,
      priority: complaint.priority,
      instructions: String(instructions).trim(),
      deadline: complaint.resolutionDeadline || new Date(Date.now() + 24 * 3600 * 1000),
      status: nextAssignmentStatus,
      acknowledgedAt: awaitAcknowledgement ? null : new Date(),
    });

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: nextComplaintStatus,
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: awaitAcknowledgement
        ? `Dispatched to ${worker.name} (${finalWorkerType}) — awaiting worker acknowledgement.${instructions ? ` Instructions: ${instructions}` : ''}`
        : `Assigned to ${worker.name} (${finalWorkerType}). ${instructions ? `Instructions: ${instructions}` : ''}`.trim(),
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    await Promise.all([
      notifyUser({
        userId: worker._id,
        userEmail: worker.email,
        title: `New Field Assignment (${complaint.complaintId})`,
        message: `Please acknowledge task (${finalWorkerType}): ${complaint.title} at ${complaint.address} (${complaint.wardName || 'Ward N/A'}). Priority: ${complaint.priority}.`,
        type: 'worker_assigned',
        complaintRef: complaint._id,
        complaintCode: complaint.complaintId,
        sendEmail: true,
      }),
      notifyLinkedSupporters({
        complaint,
        title: `Worker Dispatched (${complaint.complaintId})`,
        message: `Field worker ${worker.name} (${finalWorkerType}) has been selected and notified for your complaint.`,
        type: 'worker_assigned',
        sendEmail: true,
      }),
    ]);

    broadcastComplaintEvent('complaint:updated', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
    });

    await recordAudit({
      actor: req.user,
      action: 'WORKER_ASSIGNED',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { workerId: String(worker._id), workerName: worker.name, workerType: finalWorkerType, awaitAcknowledgement: Boolean(awaitAcknowledgement) },
      ipAddress: req.ip,
    });

    res.status(201).json({ complaint, assignment });
  } catch (err) {
    next(err);
  }
});

// Officer reviews worker completion evidence: mark 'Resolved' OR send back for rework ('Reopened')
router.patch('/complaints/:id/verify-completion', async (req, res, next) => {
  try {
    const scope = buildOfficerScope(req.user);
    const complaint = await Complaint.findOne({ _id: req.params.id, ...scope });
    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }
    if (complaint.status !== 'Pending Verification') {
      return res.status(409).json({ error: 'Only complaints in "Pending Verification" status can be reviewed for completion.' });
    }

    const { decision, note = '', reason = '' } = req.body;
    if (!['resolve', 'rework'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be "resolve" or "rework".' });
    }

    const prevStatus = complaint.status;
    const prevReworkCount = complaint.completionVerification?.reworkCount || 0;
    const assignment = await Assignment.findOne({ complaintId: complaint._id }).sort({ createdAt: -1 });

    if (decision === 'rework') {
      const cleanReason = String(reason || note || '').trim();
      if (cleanReason.length < 5) {
        return res.status(400).json({ error: 'Please provide a clear rework reason (at least 5 characters).' });
      }
      complaint.status = 'Reopened';
      complaint.resolvedAt = null;
      complaint.completionVerification = {
        status: 'Rework Requested',
        note: cleanReason,
        reworkCount: prevReworkCount + 1,
        verifiedBy: req.user._id,
        verifiedAt: new Date(),
      };

      const hist = await StatusHistory.create({
        complaintId: complaint._id,
        fromStatus: prevStatus,
        toStatus: 'Reopened',
        changedBy: req.user._id,
        changedByRole: req.user.role,
        changedByName: req.user.name,
        note: `Sent back for rework by officer ${req.user.name}. Reason: ${cleanReason}`,
        evidenceImages: complaint.resolutionImages.map((i) => i.url),
      });
      complaint.statusHistory.push(hist._id);
      await complaint.save();

      if (assignment) {
        assignment.status = 'Rework Requested';
        assignment.workerNotes.push({
          authorId: req.user._id,
          authorName: req.user.name,
          authorRole: req.user.role,
          message: `Rework requested: ${cleanReason}`,
        });
        await assignment.save();
      }

      const notifyTasks = [
        notifyLinkedSupporters({
          complaint,
          title: `Rework Ordered (${complaint.complaintId})`,
          message: `Municipal Officer requested rework after reviewing completion photos: ${cleanReason}`,
          type: 'status_updated',
          sendEmail: true,
        }),
      ];
      if (complaint.assignedWorkerId) {
        notifyTasks.push(
          notifyUser({
            userId: complaint.assignedWorkerId,
            title: `Rework Required (${complaint.complaintId})`,
            message: `Officer ${req.user.name} sent task back for rework: ${cleanReason}`,
            type: 'status_updated',
            complaintRef: complaint._id,
            complaintCode: complaint.complaintId,
            sendEmail: true,
          })
        );
      }
      await Promise.all(notifyTasks);

      broadcastComplaintEvent('complaint:updated', {
        _id: complaint._id,
        complaintId: complaint.complaintId,
        status: complaint.status,
      });

      await recordAudit({
        actor: req.user,
        action: 'OFFICER_REWORK_REQUESTED',
        resourceType: 'Complaint',
        resourceId: complaint.complaintId,
        details: { fromStatus: prevStatus, reworkCount: prevReworkCount + 1, reason: cleanReason },
        ipAddress: req.ip,
      });

      return res.json({ complaint, assignment });
    }

    const cleanNote = String(note || reason || 'Completion evidence verified by Municipal Officer.').trim();
    complaint.status = 'Resolved';
    complaint.resolvedAt = new Date();
    complaint.completionVerification = {
      status: 'Approved',
      note: cleanNote,
      reworkCount: prevReworkCount,
      verifiedBy: req.user._id,
      verifiedAt: new Date(),
    };

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: 'Resolved',
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: `Work verified and marked Resolved by officer ${req.user.name}. ${cleanNote}`,
      evidenceImages: complaint.resolutionImages.map((i) => i.url),
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    if (assignment) {
      assignment.status = 'Completed';
      assignment.completedAt = new Date();
      assignment.workerNotes.push({
        authorId: req.user._id,
        authorName: req.user.name,
        authorRole: req.user.role,
        message: `Verified & Resolved: ${cleanNote}`,
      });
      await assignment.save();
    }

    const notifyTasks = [
      notifyLinkedSupporters({
        complaint,
        title: `Work Done — Resolved (${complaint.complaintId})`,
        message: `Completed work verified by ${req.user.name} and moved to Resolved. Please confirm or rate the repair!`,
        type: 'resolution_uploaded',
        sendEmail: true,
      }),
      notifyUser({
        userId: req.user._id,
        title: `Work Done — Resolved (${complaint.complaintId})`,
        message: `Complaint ${complaint.complaintId} (${complaint.title}) completed work verified and placed in Resolved.`,
        type: 'status_updated',
        complaintRef: complaint._id,
        complaintCode: complaint.complaintId,
      }),
    ];
    if (complaint.assignedWorkerId) {
      notifyTasks.push(
        notifyUser({
          userId: complaint.assignedWorkerId,
          title: `Work Done — Moved to Resolved (${complaint.complaintId})`,
          message: `Officer ${req.user.name} verified your repair work as Done and moved ${complaint.complaintId} to Resolved.`,
          type: 'resolution_uploaded',
          complaintRef: complaint._id,
          complaintCode: complaint.complaintId,
          sendEmail: true,
        })
      );
    }
    await Promise.all(notifyTasks);

    broadcastComplaintEvent('complaint:updated', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
    });

    await recordAudit({
      actor: req.user,
      action: 'OFFICER_COMPLETION_VERIFIED',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { fromStatus: prevStatus, status: 'Done / Resolved', note: cleanNote },
      ipAddress: req.ip,
    });

    res.json({ complaint, assignment });
  } catch (err) {
    next(err);
  }
});

// Officer verifies or flags AI fake-image authenticity check
router.patch('/complaints/:id/verify-authenticity', async (req, res, next) => {
  try {
    const scope = buildOfficerScope(req.user);
    const complaint = await Complaint.findOne({ _id: req.params.id, ...scope });
    if (complaint && !['AUTO_APPROVED','MANUALLY_APPROVED'].includes(complaint.validationResult?.status)) {
      return res.status(409).json({ error: 'An administrator must verify this report first.' });
    }
    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found in your authorized department.' });
    }

    const { decision, note = '' } = req.body;
    if (!['Approved Authentic', 'Flagged Fake'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be "Approved Authentic" or "Flagged Fake".' });
    }

    complaint.imageVerification = {
      ...(complaint.imageVerification?.toObject?.() || complaint.imageVerification || {}),
      officerReviewStatus: decision,
      officerReviewNote: String(note).trim(),
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
    };

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: complaint.status,
      toStatus: complaint.status,
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: `Image authenticity marked "${decision}" by officer. ${note}`.trim(),
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    await notifyUser({
      userId: complaint.citizenId,
      title: `Complaint Image Verification (${complaint.complaintId})`,
      message: `Municipal officer marked evidence as "${decision}". ${note}`.trim(),
      type: 'status_updated',
      complaintRef: complaint._id,
      complaintCode: complaint.complaintId,
    });

    await recordAudit({
      actor: req.user,
      action: 'OFFICER_IMAGE_VERIFICATION',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { decision, note },
    });

    res.json({ complaint });
  } catch (err) {
    next(err);
  }
});

// Export department CSV report
router.get('/export/csv', async (req, res, next) => {
  try {
    const scope = buildOfficerScope(req.user);
    const items = await Complaint.find(scope)
      .populate('departmentId', 'name')
      .populate('assignedWorkerId', 'name')
      .sort({ createdAt: -1 })
      .lean();

    const header = ['Complaint ID', 'Title', 'Category', 'City', 'Ward', 'Priority', 'Status', 'Department', 'Worker', 'Created At'];
    const rows = items.map((c) => [
      c.complaintId,
      `"${String(c.title).replace(/"/g, '""')}"`,
      `"${c.category}"`,
      c.city,
      `"${c.wardName}"`,
      c.priority,
      c.status,
      `"${c.departmentId?.name || ''}"`,
      `"${c.assignedWorkerId?.name || 'Unassigned'}"`,
      new Date(c.createdAt).toISOString(),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="civicfix-department-report.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

export default router;
