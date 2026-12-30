import express from 'express';
import { z } from 'zod';
import { Complaint, Ward } from '../models/index.js';

const router = express.Router();
const published = {
  'validationResult.status': { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] },
  status: { $ne: 'Rejected' },
};
const selection = z.object({
  city: z.string().trim().min(1).max(120),
  ward: z.string().trim().max(160).optional(),
  since: z.string().datetime().optional(),
});

// Areas can be followed before the first report is published there.
router.get('/areas', async (_req, res, next) => {
  try {
    const [wards, reported] = await Promise.all([
      Ward.find({ isActive: true }).select({ _id: 0, city: 1, name: 1 }).lean(),
      Complaint.aggregate([
        { $match: published },
        { $group: { _id: { city: '$city', name: '$wardName' } } },
        { $replaceRoot: { newRoot: '$_id' } },
      ]),
    ]);
    const byCity = new Map();
    for (const { city, name } of [...wards, ...reported]) {
      if (!city || city.length > 120) continue;
      if (!byCity.has(city)) byCity.set(city, new Set());
      if (name && name !== 'Unassigned' && name.length <= 160) byCity.get(city).add(name);
    }
    const areas = Array.from(byCity, ([city, names]) => ({ city, wards: [...names].sort((a,b) => a.localeCompare(b, 'en-IN', { numeric:true })) }));
    res.json({ areas: areas.sort((a,b) => a.city.localeCompare(b.city)) });
  } catch (err) { next(err); }
});

// Return only the public fields needed for a summary. Never send author or location metadata.
router.get('/area-updates', async (req, res, next) => {
  try {
    const parsed = selection.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Select a city and an optional ward.' });
    const { city, ward, since } = parsed.data;
    const asOf = new Date();
    const start = since ? new Date(since) : asOf;
    const match = { ...published, city, ...(ward && { wardName:ward }) };
    const [result] = await Complaint.aggregate([
      { $match: match },
      { $project: { _id: 0, complaintId: 1, title: 1, category: 1, status: 1, wardName: 1,
        updatedAt: 1, isDemoData: 1 } },
      { $facet: {
        counts: [{ $group: {
          _id: null,
          total: { $sum: 1 },
          resolved: { $sum: { $cond: [{ $in: ['$status', ['Resolved', 'Citizen Verified']] }, 1, 0] } },
          changed: { $sum: { $cond: [{ $gt: ['$updatedAt', start] }, 1, 0] } },
        } }],
        recent: [{ $sort: { updatedAt: -1, complaintId: 1 } }, { $limit: 5 }],
      } },
    ]);
    const { total = 0, resolved = 0, changed = 0 } = result.counts[0] || {};
    res.set('Cache-Control', 'private, no-store');
    res.json({ asOf, total, resolved, active:total - resolved, changed, recent:result.recent });
  } catch (err) { next(err); }
});

export default router;
