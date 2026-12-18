import express from 'express';
import { Complaint, Department, Ward, Feedback } from '../models/index.js';
import { COMPLAINT_CATEGORIES } from '../models/Complaint.js';
import {
  buildAccountabilityMetrics,
  buildAccountabilityCsv,
  streamAccountabilityPdf,
} from '../services/accountabilityService.js';

const router = express.Router();

// Client-side Google Maps JavaScript API configuration.
// Browser keys are inherently public; restrict them by HTTP referrer in Google Cloud.
router.get('/maps-config', (_req, res) => {
  const apiKey = (process.env.GOOGLE_MAPS_BROWSER_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
  res.json({
    provider: apiKey ? 'google' : 'none',
    apiKey,
  });
});

// Public transparency & homepage summary
router.get('/summary', async (_req, res, next) => {
  try {
    const [complaints, departments, wards, feedbacks] = await Promise.all([
      Complaint.find({ 'validationResult.status': { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] } }).populate('departmentId', 'name code').sort({ createdAt: -1 }).lean(),
      Department.find({ isActive: true }).sort({ name: 1 }).lean(),
      Ward.find({ isActive: true }).sort({ city: 1, name: 1 }).lean(),
      Feedback.find({ isModeratedApproved: true }).lean(),
    ]);

    const resolvedItems = complaints.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status));
    const avgHours =
      resolvedItems.filter((c) => c.resolvedAt).length > 0
        ? Math.round(
            resolvedItems
              .filter((c) => c.resolvedAt)
              .reduce((acc, c) => acc + (new Date(c.resolvedAt) - new Date(c.createdAt)) / 3600000, 0) /
              resolvedItems.filter((c) => c.resolvedAt).length
          )
        : 0;

    const categoryCounts = COMPLAINT_CATEGORIES.map((cat) => ({
      category: cat,
      count: complaints.filter((c) => c.category === cat).length,
    }));

    const deptPerformance = departments.map((d) => {
      const items = complaints.filter((c) => String(c.departmentId?._id || c.departmentId) === String(d._id));
      const resCount = items.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status)).length;
      return {
        code: d.code,
        name: d.name,
        total: items.length,
        resolved: resCount,
        rate: items.length ? Math.round((resCount / items.length) * 100) : 100,
        slaHours: d.slaHours,
        isSimulated: d.isSimulated,
      };
    });

    const beforeAfterShowcase = resolvedItems
      .filter((c) => !c.isResidentialPrivacyProtected && c.images?.length > 0 && c.resolutionImages?.length > 0)
      .slice(0, 4)
      .map((c) => ({
        _id: c._id,
        complaintId: c.complaintId,
        title: c.title,
        category: c.category,
        city: c.city,
        wardName: c.wardName,
        beforeImage: c.images[0].url,
        afterImage: c.resolutionImages[0].url,
        resolutionNotes: c.resolutionNotes,
        status: c.status,
        resolvedAt: c.resolvedAt,
        isDemoData: c.isDemoData,
      }));

    // Trend analysis by city
    const cityStatsMap = {};
    for (const c of complaints) {
      if (!cityStatsMap[c.city]) cityStatsMap[c.city] = { city: c.city, total: 0, resolved: 0, open: 0 };
      cityStatsMap[c.city].total += 1;
      if (['Resolved', 'Citizen Verified'].includes(c.status)) cityStatsMap[c.city].resolved += 1;
      else cityStatsMap[c.city].open += 1;
    }

    const avgRating =
      feedbacks.length > 0
        ? Number((feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length).toFixed(1))
        : 0;

    res.json({
      demoDisclaimer: 'Demonstration metrics & simulated Andhra Pradesh civic records are clearly labelled.',
      stats: {
        totalComplaints: complaints.length,
        resolvedComplaints: resolvedItems.length,
        verifiedComplaints: complaints.filter((c) => c.status === 'Citizen Verified').length,
        activeComplaints: complaints.length - resolvedItems.length,
        avgResolutionHours: avgHours,
        citizenSatisfaction: avgRating,
        citiesCovered: Object.keys(cityStatsMap).length || 5,
      },
      categories: COMPLAINT_CATEGORIES,
      categoryCounts,
      deptPerformance,
      cityStats: Object.values(cityStatsMap),
      beforeAfterShowcase,
      recentlyResolved: resolvedItems.slice(0, 6).map((c) => ({
        _id: c._id,
        complaintId: c.complaintId,
        title: c.title,
        category: c.category,
        city: c.city,
        wardName: c.wardName,
        status: c.status,
        resolvedAt: c.resolvedAt,
        departmentName: c.departmentId?.name || 'Municipal Dept',
        isDemoData: c.isDemoData,
      })),
      departments,
      wards,
    });
  } catch (err) {
    next(err);
  }
});

// Public Government Accountability Dashboard (strictly hides citizen PII)
router.get('/accountability', async (req, res, next) => {
  try {
    const { startDate, endDate, area, departmentId, category } = req.query;
    const metrics = await buildAccountabilityMetrics({
      startDate,
      endDate,
      area,
      departmentId,
      category,
      isAdminView: false,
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
      isAdminView: false,
    });
    const csv = buildAccountabilityCsv(metrics);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="civicfix-public-accountability.csv"');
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
      isAdminView: false,
    });
    streamAccountabilityPdf(res, metrics, 'CivicFix Public Accountability Report');
  } catch (err) {
    next(err);
  }
});

export default router;
