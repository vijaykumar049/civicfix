import express from 'express';
import {
  User,
  Complaint,
  Department,
  Ward,
  AuditLog,
  SystemSetting,
  Feedback,
  StatusHistory,
} from '../models/index.js';
import { COMPLAINT_CATEGORIES } from '../models/Complaint.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { accountEmail, accountPassword } from '../config/bootstrap.js';
import { getSocketIO, notifyUser, broadcastComplaintEvent, notifyLinkedSupporters } from '../services/notificationService.js';
import { emailConfigured } from '../services/emailService.js';
import { recordAudit } from '../services/auditService.js';
import { updateUserReputation } from '../services/fakeDetectionService.js';
import { runEscalationSweep } from '../services/escalationService.js';
import { getSlaMatrixConfig } from '../config/validationConfig.js';
import {
  buildAccountabilityMetrics,
  buildAccountabilityCsv,
  streamAccountabilityPdf,
} from '../services/accountabilityService.js';

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/overview', async (req, res, next) => {
  try {
    const [users, complaints, departments, wards, auditLogs, settings, feedbacks] = await Promise.all([
      User.find().select('-passwordHash').populate('departmentId', 'name code').populate('wardId', 'name code city').sort({ createdAt: -1 }).lean(),
      Complaint.find()
        .populate('departmentId', 'name code')
        .populate('wardId', 'name code city')
        .populate('assignedWorkerId', 'name phone workerType')
        .populate('assignedOfficerId', 'name')
        .populate('citizenId', 'name email city')
        .sort({ createdAt: -1 })
        .lean(),
      Department.find().sort({ name: 1 }).lean(),
      Ward.find().sort({ city: 1, name: 1 }).lean(),
      AuditLog.find().sort({ createdAt: -1 }).limit(50).lean(),
      SystemSetting.find().lean(),
      Feedback.find().lean(),
    ]);

    const resolved = complaints.filter((c) => c.resolvedAt && c.createdAt);
    const avgResolutionHours =
      resolved.length > 0
        ? Math.round(
            resolved.reduce((acc, c) => acc + (new Date(c.resolvedAt) - new Date(c.createdAt)) / 3600000, 0) /
              resolved.length
          )
        : 0;

    const deptPerformance = departments.map((d) => {
      const dItems = complaints.filter((c) => String(c.departmentId?._id || c.departmentId) === String(d._id));
      const dResolved = dItems.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status)).length;
      return {
        departmentId: d._id,
        code: d.code,
        name: d.name,
        total: dItems.length,
        resolved: dResolved,
        pending: dItems.length - dResolved,
        resolutionRate: dItems.length ? Math.round((dResolved / dItems.length) * 100) : 100,
      };
    });

    // Category trend & recurring hotspots
    const categoryMap = {};
    const wardHotspotMap = {};
    for (const c of complaints) {
      categoryMap[c.category] = (categoryMap[c.category] || 0) + 1;
      const wKey = `${c.wardName} (${c.city})`;
      if (!wardHotspotMap[wKey]) wardHotspotMap[wKey] = { ward: wKey, count: 0, topCategory: c.category };
      wardHotspotMap[wKey].count += 1;
    }

    const avgRating =
      feedbacks.length > 0
        ? Number((feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length).toFixed(1))
        : 0;

    res.json({
      isDemoLabelled: false,
      accountServices: {
        google: Boolean(process.env.GOOGLE_CLIENT_ID?.trim()),
        email: emailConfigured(),
      },
      kpis: {
        totalCitizens: users.filter((u) => u.role === 'citizen').length,
        totalOfficers: users.filter((u) => u.role === 'officer').length,
        totalWorkers: users.filter((u) => u.role === 'worker').length,
        totalAdmins: users.filter((u) => u.role === 'admin').length,
        totalComplaints: complaints.length,
        submittedComplaints: complaints.filter((c) => ['Submitted', 'Under Review'].includes(c.status)).length,
        approvedComplaints: complaints.filter((c) => ['Approved', 'Verified'].includes(c.status)).length,
        assignedComplaints: complaints.filter((c) => c.status === 'Assigned').length,
        inProgressComplaints: complaints.filter((c) => ['In Progress', 'Reopened'].includes(c.status)).length,
        pendingVerificationComplaints: complaints.filter((c) => c.status === 'Pending Verification').length,
        activeComplaints: complaints.filter((c) => !['Resolved', 'Citizen Verified', 'Rejected'].includes(c.status)).length,
        resolvedComplaints: complaints.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status)).length,
        rejectedComplaints: complaints.filter((c) => c.status === 'Rejected').length,
        overdueComplaints: complaints.filter(
          (c) => c.resolutionDeadline && new Date(c.resolutionDeadline) < new Date() && !['Resolved', 'Citizen Verified'].includes(c.status)
        ).length,
        manualReviewPending: complaints.filter(
          (c) =>
            ['NEEDS_MANUAL_REVIEW', 'MORE_INFO_REQUESTED'].includes(c.validationResult?.status) ||
            c.validationResult?.appeal?.status === 'Pending'
        ).length,
        avgResolutionHours,
        avgSatisfactionRating: avgRating,
      },
      deptPerformance,
      categoryDistribution: Object.entries(categoryMap).map(([name, count]) => ({ name, count })),
      recurringHotspots: Object.values(wardHotspotMap).sort((a, b) => b.count - a.count).slice(0, 6),
      users,
      departments,
      wards,
      auditLogs,
      settings,
      categories: COMPLAINT_CATEGORIES,
      flaggedComplaints: complaints.filter(
        (c) =>
          ['Needs Review', 'Suspicious'].includes(c.imageVerification?.verificationStatus) ||
          c.imageVerification?.officerReviewStatus === 'Flagged Fake'
      ),
      allComplaints: complaints.slice(0, 120),
    });
  } catch (err) {
    next(err);
  }
});

// Create authorized staff account (single-admin policy enforced)
router.post('/users', async (req, res, next) => {
  try {
    const { name, email, role, departmentId, wardId, workerType, city, phone } = req.body;
    const tempPassword = req.body.temporaryPassword ?? req.body.password;
    if (role === 'admin') {
      return res.status(403).json({ error: 'Only one Administrator login is permitted in the system.' });
    }
    if (typeof name !== 'string' || !name.trim() || !accountEmail.safeParse(email).success || !accountPassword.safeParse(tempPassword).success || !['citizen', 'officer', 'worker'].includes(role)) {
      return res.status(400).json({ error: 'Name, email, temporary password (8+ chars), and valid role (citizen, officer, worker) are required.' });
    }
    const exists = await User.findOne({ email: String(email).toLowerCase() });
    if (exists) return res.status(409).json({ error: 'Email already registered.' });

    const passwordHash = await User.hashPassword(tempPassword);
    const mustChangePassword = ['officer', 'worker'].includes(role) || Boolean(req.body.mustChangePassword);
    const user = await User.create({
      name: String(name).trim(),
      email: String(email).toLowerCase(),
      passwordHash,
      role,
      mustChangePassword,
      departmentId: departmentId || null,
      wardId: wardId || null,
      workerType: workerType ? String(workerType).trim() : 'General Field Technician',
      city: city || 'Vijayawada',
      phone: phone || '',
    });

    await recordAudit({
      actor: req.user,
      action: 'ADMIN_CREATED_USER',
      resourceType: 'User',
      resourceId: user._id,
      details: { role, email: user.email, mustChangePassword },
    });

    res.status(201).json({
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        city: user.city,
        isActive: user.isActive,
        mustChangePassword: user.mustChangePassword,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/users/:id/reset-password', async (req, res, next) => {
  try {
    const tempPassword = req.body.temporaryPassword ?? req.body.password;
    if (!accountPassword.safeParse(tempPassword).success) {
      return res.status(400).json({ error: 'Temporary password must be 8 to 72 bytes.' });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.role === 'admin') {
      return res.status(403).json({ error: 'Cannot reset the primary Administrator password from this endpoint.' });
    }
    user.passwordHash = await User.hashPassword(tempPassword);
    user.mustChangePassword = true;
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    await user.save();
    getSocketIO()?.in('user:' + user._id).disconnectSockets(true);

    await recordAudit({
      actor: req.user,
      action: 'ADMIN_RESET_USER_PASSWORD',
      resourceType: 'User',
      resourceId: user._id,
      details: { email: user.email, role: user.role },
    });

    res.json({
      message: 'Temporary password has been reset. User must change it on next login.',
      userId: user._id,
      mustChangePassword: true,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', async (req, res, next) => {
  try {
    const { role, departmentId, wardId, workerType, city, name, isActive } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    if (role === 'admin' && user.role !== 'admin') {
      return res.status(403).json({ error: 'Only one Administrator login is permitted in the system.' });
    }
    if (user.role === 'admin' && role && role !== 'admin') {
      return res.status(400).json({ error: 'Cannot downgrade the primary Administrator account.' });
    }
    if (user.role === 'admin' && isActive === false) {
      return res.status(400).json({ error: 'Cannot deactivate the primary Administrator account.' });
    }
    if (role && ['citizen', 'officer', 'worker'].includes(role)) user.role = role;
    if (departmentId !== undefined) user.departmentId = departmentId || null;
    if (wardId !== undefined) user.wardId = wardId || null;
    if (workerType !== undefined) user.workerType = String(workerType || 'General Field Technician').trim();
    if (city) user.city = String(city).trim();
    if (name) user.name = String(name).trim();
    if (typeof isActive === 'boolean') user.isActive = isActive;
    const changed = user.isModified('isActive') || user.isModified('role');
    if (changed) user.sessionVersion += 1;
    await user.save();
    if (changed) getSocketIO()?.in('user:' + user._id).disconnectSockets(true);

    await recordAudit({
      actor: req.user,
      action: 'ADMIN_UPDATED_USER',
      resourceType: 'User',
      resourceId: user._id,
      details: { role: user.role, isActive: user.isActive, city: user.city },
    });

    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.delete('/users/:id', async (req, res, next) => {
  try {
    if (String(req.params.id) === String(req.user._id)) {
      return res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    }
    const deleted = await User.findOneAndDelete({ _id: req.params.id, role: { $ne: 'admin' } });
    if (deleted) getSocketIO()?.in('user:' + deleted._id).disconnectSockets(true);
    if (!deleted) return res.status(404).json({ error: 'User not found.' });

    await recordAudit({
      actor: req.user,
      action: 'ADMIN_DELETED_USER',
      resourceType: 'User',
      resourceId: deleted._id,
      details: { email: deleted.email, role: deleted.role },
    });
    res.json({ message: 'User removed.', deletedId: deleted._id });
  } catch (err) {
    next(err);
  }
});

// Manual Verification Queue listing flagged complaints with images, map, AI checks & appeals
router.get('/verification-queue', async (req, res, next) => {
  try {
    const filterKey = String(req.query.filter || 'pending');
    const query = {};
    if (filterKey === 'pending') {
      query.$or = [
        { 'validationResult.status': { $in: ['NEEDS_MANUAL_REVIEW', 'MORE_INFO_REQUESTED'] } },
        { 'validationResult.appeal.status': 'Pending' },
        { 'imageVerification.verificationStatus': { $in: ['Needs Review', 'Suspicious'] }, 'imageVerification.officerReviewStatus': 'Pending' },
      ];
    } else if (filterKey === 'appeals') {
      query['validationResult.appeal.status'] = 'Pending';
    } else if (filterKey === 'more_info') {
      query['validationResult.status'] = 'MORE_INFO_REQUESTED';
    } else if (filterKey === 'rejected') {
      query['validationResult.status'] = 'REJECTED';
    } else if (filterKey === 'approved') {
      query['validationResult.status'] = { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] };
    }

    const [queue, pendingCount, appealCount, moreInfoCount, rejectedCount, approvedCount] = await Promise.all([
      Complaint.find(query)
        .populate('citizenId', 'name email city')
        .populate('departmentId', 'name code')
        .populate('wardId', 'name code city district center boundary')
        .sort({ 'validationResult.appeal.submittedAt': -1, createdAt: -1 })
        .limit(100)
        .lean(),
      Complaint.countDocuments({
        $or: [
          { 'validationResult.status': { $in: ['NEEDS_MANUAL_REVIEW', 'MORE_INFO_REQUESTED'] } },
          { 'validationResult.appeal.status': 'Pending' },
        ],
      }),
      Complaint.countDocuments({ 'validationResult.appeal.status': 'Pending' }),
      Complaint.countDocuments({ 'validationResult.status': 'MORE_INFO_REQUESTED' }),
      Complaint.countDocuments({ 'validationResult.status': 'REJECTED' }),
      Complaint.countDocuments({ 'validationResult.status': { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] } }),
    ]);

    res.json({
      queue,
      stats: { pendingCount, appealCount, moreInfoCount, rejectedCount, approvedCount },
    });
  } catch (err) {
    next(err);
  }
});

// Admin Manual Verification Decision: Approve | Reject | Request More Info
router.patch('/complaints/:id/verification-decision', async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

    const { action, note = '' } = req.body;
    if (!['approve', 'reject', 'request_more_info'].includes(action)) {
      return res.status(400).json({ error: 'action must be "approve", "reject", or "request_more_info".' });
    }

    const cleanNote = String(note).trim().slice(0,1000);
    const prevValidationStatus = complaint.validationResult?.status || 'NEEDS_MANUAL_REVIEW';
    const prevStatus = complaint.status;
    const vr = complaint.validationResult?.toObject?.() || complaint.validationResult || {};

    let nextValidationStatus = 'MANUALLY_APPROVED';
    let nextComplaintStatus = complaint.status;
    let notifTitle = '';
    let notifMsg = '';

    if (action === 'approve') {
      nextValidationStatus = 'MANUALLY_APPROVED';
      if (complaint.status === 'Under Review') nextComplaintStatus = 'Submitted';
      complaint.imageVerification = {
        ...(complaint.imageVerification?.toObject?.() || complaint.imageVerification || {}),
        officerReviewStatus: 'Approved Authentic',
        officerReviewNote: cleanNote || 'Approved in Manual Verification Queue.',
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      };
      notifTitle = `Complaint Approved (${complaint.complaintId})`;
      notifMsg = cleanNote || 'Your complaint passed human verification and has been forwarded to the department.';
    } else if (action === 'reject') {
      nextValidationStatus = 'REJECTED';
      nextComplaintStatus = 'Under Review';
      complaint.imageVerification = {
        ...(complaint.imageVerification?.toObject?.() || complaint.imageVerification || {}),
        officerReviewStatus: 'Flagged Fake',
        officerReviewNote: cleanNote || 'Rejected in Manual Verification Queue.',
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      };
      notifTitle = `Verification Rejected (${complaint.complaintId})`;
      notifMsg = cleanNote || 'Your submission did not pass verification. You may submit a written explanation.';
    } else {
      nextValidationStatus = 'MORE_INFO_REQUESTED';
      nextComplaintStatus = 'Under Review';
      notifTitle = `More Information Requested (${complaint.complaintId})`;
      notifMsg = cleanNote || 'Please send an explanation from the tracking page.';
    }

    complaint.status = nextComplaintStatus;
    complaint.validationResult = {
      ...vr,
      status: nextValidationStatus,
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
      reviewerNote: cleanNote,
      friendlyExplanation:
        action === 'approve'
          ? `Approved by human reviewer${cleanNote ? `: ${cleanNote}` : '.'}`
          : action === 'reject'
          ? `Rejected after manual review${cleanNote ? `: ${cleanNote}` : '.'} You can still submit a written explanation.`
          : `Reviewer requested additional information${cleanNote ? `: ${cleanNote}` : '.'}`,
      appeal: vr.appeal?.status === 'Pending' ? { ...vr.appeal, status: 'Reviewed' } : vr.appeal || { status: 'None' },
    };

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: nextComplaintStatus,
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: `Manual verification decision: ${action.toUpperCase()}${cleanNote ? ` — ${cleanNote}` : ''}`,
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    if (action === 'approve') {
      await updateUserReputation(complaint.citizenId, { delta: 2, incrementField: 'approvedCount' });
    } else if (action === 'reject') {
      await updateUserReputation(complaint.citizenId, { delta: -8, incrementField: 'rejectedCount' });
    }

    if (complaint.citizenId) {
      await notifyLinkedSupporters({
        complaint,
        title: notifTitle,
        message: notifMsg,
        type: 'status_updated',
      });
    }

    broadcastComplaintEvent('complaint:updated', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
      validationResult: complaint.validationResult,
    });

    await recordAudit({
      actor: req.user,
      action: 'ADMIN_VERIFICATION_DECISION',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: {
        action,
        previousValidationStatus: prevValidationStatus,
        newValidationStatus: nextValidationStatus,
        note: cleanNote,
      },
      ipAddress: req.ip,
    });

    res.json({ complaint });
  } catch (err) {
    next(err);
  }
});

router.patch('/complaints/:id/verify-authenticity', async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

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
    await complaint.save();

    await recordAudit({
      actor: req.user,
      action: 'ADMIN_IMAGE_VERIFICATION',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { decision, note },
    });
    res.json({ complaint });
  } catch (err) {
    next(err);
  }
});

// Department CRUD
router.post('/departments', async (req, res, next) => {
  try {
    const { code, name, description, slaHours, categories } = req.body;
    if (!code || !name) return res.status(400).json({ error: 'Department code and name are required.' });
    const dept = await Department.create({
      code: String(code).toUpperCase().trim(),
      name: String(name).trim(),
      description: description || '',
      slaHours: Number(slaHours) || 48,
      categories: Array.isArray(categories) ? categories : [],
      isSimulated: true,
    });
    res.status(201).json({ department: dept });
  } catch (err) {
    next(err);
  }
});

// Ward creation
router.post('/wards', async (req, res, next) => {
  try {
    const { code, name, city, district, lat = 16.5062, lng = 80.648 } = req.body;
    if (!code || !name || !city || !district) {
      return res.status(400).json({ error: 'Ward code, name, city, and district are required.' });
    }
    const ward = await Ward.create({
      code: String(code).toUpperCase().trim(),
      name: String(name).trim(),
      city: String(city).trim(),
      district: String(district).trim(),
      center: { type: 'Point', coordinates: [Number(lng), Number(lat)] },
    });
    res.status(201).json({ ward });
  } catch (err) {
    next(err);
  }
});

// System settings update
router.put('/settings/:key', async (req, res, next) => {
  try {
    const { value, description } = req.body;
    const setting = await SystemSetting.findOneAndUpdate(
      { key: req.params.key },
      { value, ...(description ? { description } : {}), updatedBy: req.user._id },
      { new: true, upsert: true }
    );
    await recordAudit({
      actor: req.user,
      action: 'ADMIN_UPDATED_SETTING',
      resourceType: 'SystemSetting',
      resourceId: req.params.key,
      details: { value },
    });
    res.json({ setting });
  } catch (err) {
    next(err);
  }
});

// Escalate overdue complaints level-by-level (Officer -> Senior Officer -> Department Head -> Higher Authority)
router.post('/escalate-overdue', async (req, res, next) => {
  try {
    const result = await runEscalationSweep({ now: new Date(), actor: req.user });

    await recordAudit({
      actor: req.user,
      action: 'ADMIN_ESCALATED_OVERDUE',
      resourceType: 'Complaint',
      details: { escalatedCount: result.escalatedCount, checkedCount: result.checkedCount },
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Get escalation history & configurable SLA matrix
router.get('/escalation-history', async (_req, res, next) => {
  try {
    const [escalatedComplaints, slaMatrix] = await Promise.all([
      Complaint.find({ escalated: true })
        .populate('departmentId', 'name code')
        .select('complaintId title category priority status escalationLevel escalationLevelName escalatedAt resolutionDeadline nextEscalationAt escalationHistory')
        .sort({ escalatedAt: -1 })
        .limit(50)
        .lean(),
      getSlaMatrixConfig(),
    ]);
    res.json({ escalatedComplaints, slaMatrix });
  } catch (err) {
    next(err);
  }
});

// Export CSV report
router.get('/export/csv', async (_req, res, next) => {
  try {
    const complaints = await Complaint.find().populate('departmentId', 'name').sort({ createdAt: -1 }).lean();
    const header = ['Complaint ID', 'Title', 'Category', 'City', 'District', 'Ward', 'Priority', 'Status', 'Department', 'AI Confidence', 'Demo Data', 'Created At'];
    const rows = complaints.map((c) => [
      c.complaintId,
      `"${String(c.title).replace(/"/g, '""')}"`,
      `"${c.category}"`,
      c.city,
      c.district,
      `"${c.wardName}"`,
      c.priority,
      c.status,
      `"${c.departmentId?.name || ''}"`,
      c.aiConfidenceScore,
      c.isDemoData ? 'Yes' : 'No',
      new Date(c.createdAt).toISOString(),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="civicfix-admin-report.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

// Export PDF summary report
router.get('/export/pdf', async (_req, res, next) => {
  try {
    const complaints = await Complaint.find().populate('departmentId', 'name').sort({ createdAt: -1 }).limit(30).lean();
    const { default: PDFDocument } = await import('pdfkit');
    const doc = new PDFDocument({ margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="civicfix-governance-report.pdf"');
    doc.pipe(res);

    doc.fontSize(20).fillColor('#2563EB').text('CivicFix - Public Grievance Report', { align: 'left' });
    doc.fontSize(10).fillColor('#475569').text(`Generated: ${new Date().toLocaleString()} | Simulated & Demo Civic Data Included`);
    doc.moveDown();

    const resolved = complaints.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status)).length;
    doc.fontSize(12).fillColor('#0F172A').text(`Total Listed Complaints: ${complaints.length} | Resolved/Verified: ${resolved}`);
    doc.moveDown(0.8);

    complaints.forEach((c, idx) => {
      doc
        .fontSize(10)
        .fillColor('#0F172A')
        .text(`${idx + 1}. [${c.complaintId}] ${c.title}`)
        .fontSize(9)
        .fillColor('#475569')
        .text(`   Category: ${c.category} | City: ${c.city} | Priority: ${c.priority} | Status: ${c.status}`);
      doc.moveDown(0.4);
    });

    doc.end();
  } catch (err) {
    next(err);
  }
});

// Admin Government Accountability Dashboard
router.get('/accountability', async (req, res, next) => {
  try {
    const { startDate, endDate, area, departmentId, category } = req.query;
    const metrics = await buildAccountabilityMetrics({
      startDate,
      endDate,
      area,
      departmentId,
      category,
      isAdminView: true,
    });
    res.json(metrics);
  } catch (err) {
    next(err);
  }
});

router.get('/accountability/export/csv', async (req, res, next) => {
  try {
    const { startDate, endDate, area, departmentId, category } = req.query;
    const metrics = await buildAccountabilityMetrics({
      startDate,
      endDate,
      area,
      departmentId,
      category,
      isAdminView: true,
    });
    const csv = buildAccountabilityCsv(metrics);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="civicfix-admin-accountability.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

router.get('/accountability/export/pdf', async (req, res, next) => {
  try {
    const { startDate, endDate, area, departmentId, category } = req.query;
    const metrics = await buildAccountabilityMetrics({
      startDate,
      endDate,
      area,
      departmentId,
      category,
      isAdminView: true,
    });
    await streamAccountabilityPdf(res, metrics, 'CivicFix Admin Accountability Report');
  } catch (err) {
    next(err);
  }
});

export default router;
