import { Complaint, Department, Ward, User } from '../models/index.js';
import { COMPLAINT_CATEGORIES } from '../models/Complaint.js';

function maskCoordinates(complaint, isAdminView) {
  let coords = complaint.location?.coordinates || [80.648, 16.5062];
  if (!isAdminView && complaint.isResidentialPrivacyProtected) {
    coords = coords.map(v => Number(v.toFixed(3)));
  }
  return { lng: Number(coords[0]), lat: Number(coords[1]) };
}

function escapeRegex(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds filtered Government Accountability metrics for Public or Admin views.
 * Public views strictly omit citizen PII (names, emails, phones, citizenId, exact residential addresses).
 */
export async function buildAccountabilityMetrics({
  startDate = '',
  endDate = '',
  area = '',
  departmentId = '',
  category = '',
  isAdminView = false,
} = {}) {
  const filter = { mergedInto: null };
  if (!isAdminView) filter['validationResult.status'] = { $in: ['AUTO_APPROVED','MANUALLY_APPROVED'] };

  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) {
      const sd = new Date(startDate);
      if (!Number.isNaN(sd.getTime())) filter.createdAt.$gte = sd;
    }
    if (endDate) {
      const ed = new Date(endDate);
      if (!Number.isNaN(ed.getTime())) {
        ed.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = ed;
      }
    }
    if (Object.keys(filter.createdAt).length === 0) delete filter.createdAt;
  }

  if (area && area !== 'all') {
    const rx = new RegExp(escapeRegex(area), 'i');
    filter.$or = [{ city: rx }, { wardName: rx }, { district: rx }];
  }
  if (departmentId && departmentId !== 'all') {
    filter.departmentId = departmentId;
  }
  if (category && category !== 'all') {
    filter.category = category;
  }

  const [complaints, departments, wards, officers] = await Promise.all([
    Complaint.find(filter)
      .populate('departmentId', 'name code slaHours')
      .populate('assignedOfficerId', isAdminView ? 'name email role departmentId' : 'name role departmentId')
      .sort({ createdAt: -1 })
      .lean(),
    Department.find({ isActive: true }).sort({ name: 1 }).lean(),
    Ward.find({ isActive: true }).sort({ city: 1, name: 1 }).lean(),
    User.find({ role: 'officer', isActive: true })
      .select(isAdminView ? 'name email departmentId city' : 'name departmentId city')
      .populate('departmentId', 'name code')
      .lean(),
  ]);

  const now = new Date();
  const totalComplaints = complaints.length;
  const resolvedList = complaints.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status));
  const resolvedComplaints = resolvedList.length;
  const pendingComplaints = totalComplaints - resolvedComplaints;
  const escalatedComplaints = complaints.filter((c) => c.escalated).length;

  const resolvedWithTime = resolvedList.filter((c) => c.resolvedAt && c.createdAt);
  const avgResolutionHours =
    resolvedWithTime.length > 0
      ? Number(
          (
            resolvedWithTime.reduce((sum, c) => sum + Math.max(0, (new Date(c.resolvedAt) - new Date(c.createdAt)) / 3600000), 0) /
            resolvedWithTime.length
          ).toFixed(1)
        )
      : 0;

  // SLA compliance: resolved on or before resolutionDeadline, or open and not yet past deadline
  const slaEligible = complaints.filter((c) => c.resolutionDeadline);
  const slaCompliantCount = slaEligible.filter((c) => {
    const deadline = new Date(c.resolutionDeadline);
    if (['Resolved', 'Citizen Verified'].includes(c.status)) {
      const doneAt = c.resolvedAt ? new Date(c.resolvedAt) : new Date(c.updatedAt);
      return doneAt <= deadline;
    }
    return now <= deadline;
  }).length;
  const slaCompliancePct = slaEligible.length > 0 ? Math.round((slaCompliantCount / slaEligible.length) * 100) : 100;

  // Emergency response times
  const emergencyList = complaints.filter((c) => ['Emergency', 'Critical'].includes(c.priority));
  const emergencyResolved = emergencyList.filter((c) => c.resolvedAt && c.createdAt);
  const emergencyAvgResponseHours =
    emergencyResolved.length > 0
      ? Number(
          (
            emergencyResolved.reduce(
              (sum, c) => sum + Math.max(0, (new Date(c.resolvedAt) - new Date(c.createdAt)) / 3600000),
              0
            ) / emergencyResolved.length
          ).toFixed(1)
        )
      : null;

  // Fake & duplicate rates
  const fakeFlaggedCount = complaints.filter(
    (c) =>
      c.fakeDetection?.isFlaggedFake ||
      c.validationResult?.status === 'REJECTED' ||
      c.imageVerification?.officerReviewStatus === 'Flagged Fake'
  ).length;
  const duplicateFlaggedCount = complaints.filter((c) => c.isDuplicateFlagged || c.duplicateOf).length;
  const fakeRatePct = totalComplaints > 0 ? Number(((fakeFlaggedCount / totalComplaints) * 100).toFixed(1)) : 0;
  const duplicateRatePct = totalComplaints > 0 ? Number(((duplicateFlaggedCount / totalComplaints) * 100).toFixed(1)) : 0;

  // Department-wise performance
  const departmentPerformance = departments.map((d) => {
    const items = complaints.filter((c) => String(c.departmentId?._id || c.departmentId) === String(d._id));
    const resItems = items.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status));
    const escItems = items.filter((c) => c.escalated);
    const slaItems = items.filter((c) => c.resolutionDeadline);
    const slaOk = slaItems.filter((c) => {
      const dl = new Date(c.resolutionDeadline);
      return ['Resolved', 'Citizen Verified'].includes(c.status) ? new Date(c.resolvedAt || c.updatedAt) <= dl : now <= dl;
    });
    const resTimed = resItems.filter((c) => c.resolvedAt && c.createdAt);
    const avgHrs =
      resTimed.length > 0
        ? Number(
            (resTimed.reduce((s, c) => s + Math.max(0, (new Date(c.resolvedAt) - new Date(c.createdAt)) / 3600000), 0) / resTimed.length).toFixed(1)
          )
        : 0;

    return {
      departmentId: d._id,
      code: d.code,
      name: d.name,
      total: items.length,
      resolved: resItems.length,
      pending: items.length - resItems.length,
      escalated: escItems.length,
      resolutionRatePct: items.length > 0 ? Math.round((resItems.length / items.length) * 100) : 100,
      slaCompliancePct: slaItems.length > 0 ? Math.round((slaOk.length / slaItems.length) * 100) : 100,
      avgResolutionHours: avgHrs,
    };
  });

  // Ward-wise performance
  const wardMap = new Map();
  for (const c of complaints) {
    const key = `${c.wardName || 'Unassigned'}__${c.city || ''}`;
    if (!wardMap.has(key)) {
      wardMap.set(key, {
        wardName: c.wardName || 'Unassigned',
        city: c.city || '',
        items: [],
      });
    }
    wardMap.get(key).items.push(c);
  }
  const wardPerformance = Array.from(wardMap.values())
    .map((w) => {
      const resItems = w.items.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status));
      const escItems = w.items.filter((c) => c.escalated);
      const slaItems = w.items.filter((c) => c.resolutionDeadline);
      const slaOk = slaItems.filter((c) => {
        const dl = new Date(c.resolutionDeadline);
        return ['Resolved', 'Citizen Verified'].includes(c.status) ? new Date(c.resolvedAt || c.updatedAt) <= dl : now <= dl;
      });
      return {
        wardName: w.wardName,
        city: w.city,
        total: w.items.length,
        resolved: resItems.length,
        pending: w.items.length - resItems.length,
        escalated: escItems.length,
        slaCompliancePct: slaItems.length > 0 ? Math.round((slaOk.length / slaItems.length) * 100) : 100,
      };
    })
    .sort((a, b) => b.total - a.total);

  // Officer rankings
  const officerRankings = officers
    .map((off) => {
      const assigned = complaints.filter((c) => String(c.assignedOfficerId?._id || c.assignedOfficerId) === String(off._id));
      const resolved = assigned.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status));
      const slaItems = assigned.filter((c) => c.resolutionDeadline);
      const slaOk = slaItems.filter((c) => {
        const dl = new Date(c.resolutionDeadline);
        return ['Resolved', 'Citizen Verified'].includes(c.status) ? new Date(c.resolvedAt || c.updatedAt) <= dl : now <= dl;
      });
      const timed = resolved.filter((c) => c.resolvedAt && c.createdAt);
      const avgHrs =
        timed.length > 0
          ? Number(
              (timed.reduce((s, c) => s + Math.max(0, (new Date(c.resolvedAt) - new Date(c.createdAt)) / 3600000), 0) / timed.length).toFixed(1)
            )
          : 0;
      const slaPct = slaItems.length > 0 ? Math.round((slaOk.length / slaItems.length) * 100) : 100;
      const resRate = assigned.length > 0 ? Math.round((resolved.length / assigned.length) * 100) : 0;
      return {
        officerId: off._id,
        name: off.name,
        ...(isAdminView ? { email: off.email } : {}),
        departmentName: off.departmentId?.name || 'General',
        city: off.city,
        assignedCount: assigned.length,
        resolvedCount: resolved.length,
        resolutionRatePct: resRate,
        slaCompliancePct: slaPct,
        avgResolutionHours: avgHrs,
        score: resolved.length * 10 + slaPct,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((o, idx) => ({ ...o, rank: idx + 1 }));

  // Heatmap points (strictly anonymized for public views — no citizen PII)
  const heatmapPoints = complaints.map((c) => {
    const { lat, lng } = maskCoordinates(c, isAdminView);
    return {
      _id: c._id,
      complaintId: c.complaintId,
      title: c.title,
      category: c.category,
      priority: c.priority,
      status: c.status,
      city: c.city,
      wardName: c.wardName,
      location: { type: 'Point', coordinates: [lng, lat] },
    };
  });

  // Category distribution
  const categoryBreakdown = COMPLAINT_CATEGORIES.map((cat) => ({
    category: cat,
    count: complaints.filter((c) => c.category === cat).length,
  })).filter((x) => x.count > 0);

  const areas = [...new Set([...wards.map((w) => w.city), ...complaints.map((c) => c.city)].filter(Boolean))].sort();

  return {
    scope: isAdminView ? 'admin' : 'public',
    privacyNotice: isAdminView
      ? 'Administrator governance scope.'
      : 'Public privacy active: Citizen personal details and sensitive residential locations are hidden.',
    kpis: {
      totalComplaints,
      resolvedComplaints,
      pendingComplaints,
      escalatedComplaints,
      avgResolutionHours,
      slaCompliancePct,
      emergencyCount: emergencyList.length,
      emergencyAvgResponseHours,
      fakeRatePct,
      duplicateRatePct,
    },
    departmentPerformance,
    wardPerformance,
    officerRankings,
    categoryBreakdown,
    heatmapPoints,
    filterOptions: {
      departments: departments.map((d) => ({ _id: d._id, code: d.code, name: d.name })),
      areas,
      categories: COMPLAINT_CATEGORIES,
    },
    exportRows: complaints.map((c) => ({
      complaintId: c.complaintId,
      title: c.title,
      category: c.category,
      city: c.city,
      wardName: c.wardName,
      department: c.departmentId?.name || '',
      priority: c.priority,
      status: c.status,
      escalated: c.escalated ? 'Yes' : 'No',
      escalationLevel: c.escalationLevelName || 'None',
      createdAt: new Date(c.createdAt).toISOString(),
      resolvedAt: c.resolvedAt ? new Date(c.resolvedAt).toISOString() : '',
    })),
  };
}

export function buildAccountabilityCsv(metrics) {
  const header = [
    'Complaint ID',
    'Title',
    'Category',
    'City',
    'Ward',
    'Department',
    'Priority',
    'Status',
    'Escalated',
    'Escalation Level',
    'Created At',
    'Resolved At',
  ];
  const rows = (metrics.exportRows || []).map((r) => [
    r.complaintId,
    `"${String(r.title).replace(/"/g, '""')}"`,
    `"${r.category}"`,
    `"${r.city}"`,
    `"${r.wardName}"`,
    `"${r.department}"`,
    r.priority,
    r.status,
    r.escalated,
    `"${r.escalationLevel}"`,
    r.createdAt,
    r.resolvedAt,
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export async function streamAccountabilityPdf(res, metrics, title = 'CivicFix Government Accountability Report') {
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({ margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="civicfix-accountability-report.pdf"');
  doc.pipe(res);

  doc.fontSize(18).fillColor('#2563EB').text(title);
  doc.fontSize(9).fillColor('#475569').text(`Generated: ${new Date().toLocaleString()} | ${metrics.privacyNotice}`);
  doc.moveDown(0.8);

  const k = metrics.kpis;
  doc
    .fontSize(11)
    .fillColor('#0F172A')
    .text(
      `Total: ${k.totalComplaints} | Resolved: ${k.resolvedComplaints} | Pending: ${k.pendingComplaints} | Escalated: ${k.escalatedComplaints}`
    )
    .text(
      `Avg Resolution: ${k.avgResolutionHours}h | SLA Compliance: ${k.slaCompliancePct}% | Fake Rate: ${k.fakeRatePct}% | Duplicate Rate: ${k.duplicateRatePct}%`
    );
  doc.moveDown();

  doc.fontSize(12).fillColor('#2563EB').text('Department Performance');
  doc.moveDown(0.3);
  for (const d of metrics.departmentPerformance || []) {
    doc
      .fontSize(9)
      .fillColor('#0F172A')
      .text(
        `- ${d.name}: Total ${d.total}, Resolved ${d.resolved}, Pending ${d.pending}, Escalated ${d.escalated}, SLA ${d.slaCompliancePct}%, Avg ${d.avgResolutionHours}h`
      );
  }

  doc.moveDown();
  doc.fontSize(12).fillColor('#2563EB').text('Top Officer Rankings');
  doc.moveDown(0.3);
  for (const o of (metrics.officerRankings || []).slice(0, 10)) {
    doc
      .fontSize(9)
      .fillColor('#0F172A')
      .text(
        `#${o.rank} ${o.name} (${o.departmentName}) — Resolved ${o.resolvedCount}/${o.assignedCount}, SLA ${o.slaCompliancePct}%, Avg ${o.avgResolutionHours}h`
      );
  }

  doc.end();
}
