import { Complaint, Attachment, CommunityVote, StatusHistory } from '../models/index.js';
import { getValidationConfig } from '../config/validationConfig.js';
import { haversineMeters } from './locationVerificationService.js';
import { hammingDistanceHex } from './imageQualityService.js';
import { recordAudit } from './auditService.js';
import { notifyLinkedSupporters } from './notificationService.js';

const SYNONYM_CANON = {
  crater: 'pothole',
  pit: 'pothole',
  potholes: 'pothole',
  hole: 'pothole',
  trash: 'garbage',
  waste: 'garbage',
  rubbish: 'garbage',
  litter: 'garbage',
  dump: 'garbage',
  dustbin: 'garbage',
  sewer: 'drainage',
  drain: 'drainage',
  gutter: 'drainage',
  waterlogging: 'drainage',
  clogged: 'blocked',
  overflowing: 'overflow',
  burst: 'leak',
  leaking: 'leak',
  leakage: 'leak',
  pipeline: 'pipe',
  lamp: 'streetlight',
  bulb: 'streetlight',
  dark: 'unlit',
};

function hashFeature(token, dim = 128) {
  let h = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % dim;
}

/**
 * Computes a normalized 128-dim semantic embedding vector using normalized tokens,
 * synonym canonicalization, bigrams, and character 3-grams.
 */
export function computeTextEmbedding(text = '') {
  const dim = 128;
  const vec = new Float64Array(dim);
  const rawTokens = String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .map((w) => SYNONYM_CANON[w] || w);

  if (rawTokens.length === 0) return vec;

  // Unigrams (weight 2.0) & bigrams (weight 1.5)
  for (let i = 0; i < rawTokens.length; i += 1) {
    const tok = rawTokens[i];
    vec[hashFeature(`u:${tok}`, dim)] += 2.0;
    if (i + 1 < rawTokens.length) {
      vec[hashFeature(`b:${tok}_${rawTokens[i + 1]}`, dim)] += 1.5;
    }
    // Char trigrams (weight 0.6)
    if (tok.length >= 3) {
      for (let c = 0; c <= tok.length - 3; c += 1) {
        vec[hashFeature(`c:${tok.slice(c, c + 3)}`, dim)] += 0.6;
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < dim; i += 1) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dim; i += 1) vec[i] /= norm;
  }
  return vec;
}

export function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    dot += vecA[i] * vecB[i];
  }
  return Number(Math.max(0, Math.min(1, dot)).toFixed(3));
}

/**
 * Finds open complaints of the same category within radius (default 50m) & recent window (default 30d),
 * combining geo proximity, semantic text embedding similarity, and perceptual image similarity.
 */
export async function findSmartDuplicates({
  title = '',
  description = '',
  category = '',
  lat,
  lng,
  perceptualHashes = [],
  sha256Hashes = [],
  excludeComplaintId = null,
  radiusMeters = null,
  windowDays = null,
  configOverride = null,
}) {
  const config = configOverride || (await getValidationConfig());
  const radius = radiusMeters ?? config.duplicateRadiusMeters ?? 50;
  const days = windowDays ?? config.duplicateWindowDays ?? 30;
  const sinceDate = new Date(Date.now() - days * 24 * 3600 * 1000);

  const hasCoords = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const query = {
    status: { $nin: ['Resolved', 'Citizen Verified'] },
    mergedInto: null,
    'validationResult.status': { $in: ['AUTO_APPROVED','MANUALLY_APPROVED'] },
    createdAt: { $gte: sinceDate },
  };
  if (category) {
    query.category = category;
  }
  if (excludeComplaintId) {
    query._id = { $ne: excludeComplaintId };
  }
  if (hasCoords) {
    query.location = {
      $near: {
        $geometry: { type: 'Point', coordinates: [Number(lng), Number(lat)] },
        $maxDistance: radius,
      },
    };
  }

  let candidates = [];
  try {
    candidates = await Complaint.find(query)
      .select('complaintId title description category status location address wardName supportCount createdAt images isResidentialPrivacyProtected')
      .limit(25)
      .lean();
  } catch {
    // Fallback if 2dsphere index unavailable
    delete query.location;
    candidates = await Complaint.find(query)
      .select('complaintId title description category status location address wardName supportCount createdAt images isResidentialPrivacyProtected')
      .limit(50)
      .lean();
  }

  if (candidates.length === 0) return [];

  const candidateIds = candidates.map((c) => c._id);
  const candidateAttachments = await Attachment.find({ complaintId: { $in: candidateIds } })
    .select('complaintId perceptualHash sha256Hash')
    .lean();

  const attMap = new Map();
  for (const a of candidateAttachments) {
    const key = String(a.complaintId);
    if (!attMap.has(key)) attMap.set(key, []);
    attMap.get(key).push(a);
  }

  const inputVec = computeTextEmbedding(`${title} ${description}`);
  const matches = [];

  for (const item of candidates) {
    const [cLng, cLat] = item.location?.coordinates || [0, 0];
    const distanceMeters = hasCoords && cLat && cLng ? Math.round(haversineMeters(lat, lng, cLat, cLng)) : null;
    if (hasCoords && distanceMeters !== null && distanceMeters > radius) {
      continue;
    }

    const candVec = computeTextEmbedding(`${item.title} ${item.description}`);
    const textSimilarity = cosineSimilarity(inputVec, candVec);

    // Image similarity via SHA-256 exact match or perceptual dHash Hamming distance
    let imageSimilarity = 0;
    const candAtts = attMap.get(String(item._id)) || [];
    for (const ca of candAtts) {
      if (ca.sha256Hash && sha256Hashes.includes(ca.sha256Hash)) {
        imageSimilarity = 1.0;
        break;
      }
      if (ca.perceptualHash && perceptualHashes.length > 0) {
        for (const ph of perceptualHashes) {
          const dist = hammingDistanceHex(ph, ca.perceptualHash);
          const sim = Number(Math.max(0, 1 - dist / 64).toFixed(2));
          if (sim > imageSimilarity) imageSimilarity = sim;
        }
      }
    }

    const geoScore = distanceMeters !== null ? Math.max(0, 1 - distanceMeters / Math.max(1, radius)) : 0.5;
    const combinedScore = Number(
      Math.min(
        0.99,
        geoScore * 0.35 + textSimilarity * 0.45 + imageSimilarity * 0.2
      ).toFixed(2)
    );

    const textThresh = config.duplicateTextSimilarityThreshold ?? 0.25;
    if (
      (distanceMeters !== null && distanceMeters <= radius && (textSimilarity >= textThresh || imageSimilarity >= 0.8)) ||
      combinedScore >= 0.55
    ) {
      matches.push({
        complaintObjectId: item._id,
        complaintCode: item.complaintId,
        title: item.title,
        description: item.description,
        category: item.category,
        address: item.isResidentialPrivacyProtected ? item.wardName : item.address,
        wardName: item.wardName,
        status: item.status,
        supportCount: item.supportCount || 1,
        distanceMeters: distanceMeters ?? 0,
        textSimilarity,
        imageSimilarity,
        similarityScore: combinedScore,
        createdAt: item.createdAt,
      });
    }
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 5);
}

/**
 * Upvotes/supports an existing complaint and links the citizen to receive all status notifications.
 */
export async function upvoteAndLinkDuplicate({ complaintId, userId, comment = '' }) {
  let target = await Complaint.findById(complaintId);
  if (!target) return null;

  // Follow merged parent if target was already merged
  if (target.mergedInto) {
    const parent = await Complaint.findById(target.mergedInto);
    if (parent) target = parent;
  }

  const uidStr = String(userId);
  const alreadyLinked =
    String(target.citizenId) === uidStr ||
    (target.supporters || []).some((s) => String(s) === uidStr);

  if (!alreadyLinked) {
    target.supporters = [...(target.supporters || []), userId];
    target.supportCount = (target.supportCount || 1) + 1;
    await target.save();

    await CommunityVote.findOneAndUpdate(
      { complaintId: target._id, userId, voteType: 'support' },
      { $setOnInsert: { comment: String(comment || 'Supported duplicate issue report').trim() } },
      { upsert: true, new: true }
    ).catch(() => {});

    await recordAudit({
      actor: { _id: userId, role: 'citizen', email: '' },
      action: 'DUPLICATE_COMPLAINT_UPVOTED',
      resourceType: 'Complaint',
      resourceId: target.complaintId,
      details: { supportCount: target.supportCount },
    });
  }

  return { complaint: target, alreadySupported: alreadyLinked };
}

/**
 * Merges a child duplicate complaint under a parent complaint and links all supporters.
 */
export async function mergeDuplicateComplaint({ childId, parentId, actorUser = null }) {
  const [child, parent] = await Promise.all([
    Complaint.findById(childId),
    Complaint.findById(parentId),
  ]);
  if (!child || !parent) return null;
  if (String(child._id) === String(parent._id)) return null;

  child.mergedInto = parent._id;
  child.duplicateOf = parent._id;
  child.isDuplicateFlagged = true;

  const existingSupporters = new Set((parent.supporters || []).map((s) => String(s)));
  if (child.citizenId && !existingSupporters.has(String(child.citizenId)) && String(child.citizenId) !== String(parent.citizenId)) {
    parent.supporters.push(child.citizenId);
    existingSupporters.add(String(child.citizenId));
  }
  for (const sup of child.supporters || []) {
    if (!existingSupporters.has(String(sup)) && String(sup) !== String(parent.citizenId)) {
      parent.supporters.push(sup);
      existingSupporters.add(String(sup));
    }
  }

  if (!(parent.mergedDuplicates || []).some((id) => String(id) === String(child._id))) {
    parent.mergedDuplicates.push(child._id);
    parent.supportCount = (parent.supportCount || 1) + 1;
  }

  const hist = await StatusHistory.create({
    complaintId: child._id,
    fromStatus: child.status,
    toStatus: child.status,
    changedBy: actorUser?._id || child.citizenId,
    changedByRole: actorUser?.role || 'system',
    changedByName: actorUser?.name || 'Smart Duplicate Merger',
    note: `Merged as duplicate under parent complaint ${parent.complaintId}. Linked citizen will receive updates from ${parent.complaintId}.`,
  });
  child.statusHistory.push(hist._id);

  await Promise.all([child.save(), parent.save()]);

  await notifyLinkedSupporters({
    complaint: parent,
    title: `Duplicate Linked (${parent.complaintId})`,
    message: `Report ${child.complaintId} was merged with ${parent.complaintId}. All linked citizens will receive live status updates.`,
    type: 'status_updated',
  });

  await recordAudit({
    actor: actorUser,
    action: 'DUPLICATE_COMPLAINT_MERGED',
    resourceType: 'Complaint',
    resourceId: parent.complaintId,
    details: { childComplaintId: child.complaintId, supportCount: parent.supportCount },
  });

  return { child, parent };
}
