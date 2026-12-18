import express from 'express';
import { Complaint, CommunityVote, Feedback } from '../models/index.js';
import { authenticate, optionalAuthenticate, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();

const CIVIC_CAMPAIGNS = [
  {
    id: 'camp-ap-clean-wards',
    title: 'Swachh Andhra Ward Cleanliness Drive (Demo)',
    city: 'Vijayawada & Guntur',
    dateLabel: 'Every Saturday, 7:00 AM - 9:30 AM',
    participants: 342,
    description: 'Neighborhood volunteer clean-up and waste segregation awareness around local Rythu Bazaars.',
    badge: 'Sanitation',
  },
  {
    id: 'camp-monsoon-drains',
    title: 'Pre-Monsoon Storm Drain Audit (Demo)',
    city: 'Visakhapatnam & Ongole',
    dateLabel: 'Ongoing Community Check-ins',
    participants: 218,
    description: 'Citizens report choked stormwater grates before seasonal rains to prevent road waterlogging.',
    badge: 'Drainage',
  },
  {
    id: 'camp-safe-school-zones',
    title: 'Safe School Crossing & Streetlight Audit (Demo)',
    city: 'Tirupati',
    dateLabel: 'Monthly Civic Audit',
    participants: 165,
    description: 'Parents and students flag dark streetlights and potholes within 500m of school gates.',
    badge: 'Road Safety',
  },
];

// Community feed & stats
router.get('/feed', optionalAuthenticate, async (req, res, next) => {
  try {
    const { city, category } = req.query;
    const filter = { 'validationResult.status': { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] } };
    if (city && city !== 'all') filter.city = city;
    if (category && category !== 'all') filter.category = category;

    const complaints = await Complaint.find(filter)
      .populate('departmentId', 'name code')
      .sort({ supportCount: -1, createdAt: -1 })
      .limit(40)
      .lean();

    let userVotes = [];
    if (req.user) {
      userVotes = await CommunityVote.find({ userId: req.user._id }).lean();
    }

    const totalVotes = await CommunityVote.countDocuments();
    const resolvedCount = await Complaint.countDocuments({ status: { $in: ['Resolved', 'Citizen Verified'] } });
    const recentFeedback = await Feedback.find({ isModeratedApproved: true })
      .populate('complaintId', 'complaintId title city')
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    const safeComplaints = complaints.map((c) => ({
      _id: c._id,
      complaintId: c.complaintId,
      title: c.title,
      description: c.description,
      category: c.category,
      city: c.city,
      wardName: c.wardName,
      address: c.isResidentialPrivacyProtected ? `${c.wardName}, ${c.city}` : c.address,
      status: c.status,
      priority: c.priority,
      images: c.isResidentialPrivacyProtected ? [] : c.images.map(({ url, caption }) => ({ url, caption })),
      supportCount: c.supportCount,
      stillExistsConfirmations: c.stillExistsConfirmations,
      departmentName: c.departmentId?.name || 'Municipal Cell',
      isDemoData: c.isDemoData,
      createdAt: c.createdAt,
      userSupported: userVotes.some((v) => String(v.complaintId) === String(c._id) && v.voteType === 'support'),
      userConfirmedExists: userVotes.some((v) => String(v.complaintId) === String(c._id) && v.voteType === 'still_exists'),
    }));

    res.json({
      complaints: safeComplaints,
      campaigns: CIVIC_CAMPAIGNS,
      communityStats: {
        totalSupports: totalVotes,
        verifiedFixes: resolvedCount,
        activeCampaigns: CIVIC_CAMPAIGNS.length,
        participatingCities: 5,
      },
      recentFeedback,
    });
  } catch (err) {
    next(err);
  }
});

// Support or confirm issue still exists (prevents duplicate voting via unique index)
router.post('/complaints/:id/vote', authenticate, requireRole('citizen'), async (req, res, next) => {
  try {
    const { voteType, comment = '' } = req.body;
    if (!['support', 'still_exists'].includes(voteType)) {
      return res.status(400).json({ error: 'voteType must be "support" or "still_exists".' });
    }

    const complaint = await Complaint.findOne({ _id:req.params.id, 'validationResult.status': { $in: ['AUTO_APPROVED','MANUALLY_APPROVED'] } });
    if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

    const existing = await CommunityVote.findOne({
      complaintId: complaint._id,
      userId: req.user._id,
      voteType,
    });

    if (existing) {
      return res.status(409).json({ error: 'You have already recorded this community vote on this issue.' });
    }

    // Basic spam/harassment guard on comments
    const cleanComment = String(comment).replace(/<[^>]*>?/gm, '').trim().slice(0, 350);

    await CommunityVote.create({
      complaintId: complaint._id,
      userId: req.user._id,
      voteType,
      comment: cleanComment,
    });

    if (voteType === 'support') complaint.supportCount += 1;
    else complaint.stillExistsConfirmations += 1;

    await complaint.save();

    await recordAudit({
      actor: req.user,
      action: 'COMMUNITY_VOTE',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { voteType },
      ipAddress: req.ip,
    });

    res.status(201).json({
      supportCount: complaint.supportCount,
      stillExistsConfirmations: complaint.stillExistsConfirmations,
      message: voteType === 'support' ? 'Support added!' : 'Confirmed issue still exists.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
