import { Complaint, User } from '../models/index.js';
import { getValidationConfig } from '../config/validationConfig.js';

function computeShannonEntropy(str = '') {
  if (!str) return 0;
  const freq = {};
  for (const ch of str) {
    freq[ch] = (freq[ch] || 0) + 1;
  }
  const len = str.length;
  let entropy = 0;
  for (const count of Object.values(freq)) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(2));
}

export function detectSpamOrGibberish(title = '', description = '', config = {}) {
  const combined = `${title} ${description}`.trim();
  const reasons = [];
  let score = 0;

  if (combined.length < 10) {
    score += 0.35;
    reasons.push('Extremely short complaint text.');
  }

  // Repeated characters (e.g. aaaaaa, !!!!!!)
  if (/(.)\1{4,}/.test(combined)) {
    score += 0.4;
    reasons.push('Repeated character spam pattern detected.');
  }

  // Keyboard mash / test gibberish (only check Latin sequences; skip Indic scripts)
  if (/^[a-zA-Z0-9\s.,!?-]+$/.test(combined)) {
    const entropy = computeShannonEntropy(combined.toLowerCase().replace(/\s+/g, ''));
    const minEntropy = config.spamGibberishMinEntropy ?? 1.8;
    if (combined.length >= 12 && entropy < minEntropy) {
      score += 0.45;
      reasons.push(`Low text information entropy (${entropy} < ${minEntropy}), suggesting gibberish or repeated input.`);
    }
    if (/(asdf|qwerty|zxcv|hjkl|aaaa|xxxx|test1234)/i.test(combined)) {
      score += 0.45;
      reasons.push('Keyboard-mash / placeholder gibberish detected.');
    }
    // Long consonant-only token >= 9 chars
    const words = combined.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.some((w) => w.length >= 9 && /^[bcdfghjklmnpqrstvwxyz]+$/.test(w))) {
      score += 0.4;
      reasons.push('Unreadable consonant-only gibberish word detected.');
    }
    const minRatio = config.spamMinUniqueWordRatio ?? 0.35;
    if (words.length >= 6) {
      const uniqueRatio = new Set(words).size / words.length;
      if (uniqueRatio < minRatio) {
        score += 0.35;
        reasons.push(`Repetitive word spam (unique word ratio ${(uniqueRatio * 100).toFixed(0)}%).`);
      }
    }
  }

  // Promo / phishing URLs
  if (/(https?:\/\/|www\.|bit\.ly|click here|buy now|whatsapp me|free money|crypto|casino)/i.test(combined)) {
    score += 0.55;
    reasons.push('Promotional link or commercial spam keywords detected.');
  }

  const clamped = Number(Math.min(1, score).toFixed(2));
  return {
    isSpamOrGibberish: clamped >= 0.4,
    score: clamped,
    reasons,
  };
}

/**
 * Combines validation trust score, repeated image hashes, user history,
 * submission rate, text spam/gibberish, and location mismatches into fakeProbability (0..1).
 */
export async function evaluateFakeComplaint({
  user = null,
  title = '',
  description = '',
  attachments = [],
  validationResult = null,
  configOverride = null,
}) {
  const config = configOverride || (await getValidationConfig());
  const signals = [];
  const reasons = [];

  // 1. Validation trust score deficit (weight 0.25)
  const trustScore = validationResult?.trustScore ?? 85;
  const trustDeficit = Number(Math.max(0, (100 - trustScore) / 100).toFixed(2));
  signals.push({
    name: 'validation_trust_deficit',
    score: trustDeficit,
    details: `Validation trust score is ${trustScore}/100.`,
  });
  if (trustDeficit >= 0.35) {
    reasons.push(`Low validation trust score (${trustScore}/100).`);
  }

  // 2. Repeated image hashes (weight 0.20)
  const hasRepeatedHash = attachments.some(
    (a) => a.isDuplicateImage === true || a.verificationSignals?.some((s) => /Exact image reuse|near-duplicate/i.test(s))
  );
  const hashScore = hasRepeatedHash ? 0.9 : 0;
  signals.push({
    name: 'repeated_image_hashes',
    score: hashScore,
    details: hasRepeatedHash ? 'Uploaded image matches a previously submitted hash.' : 'Image hashes are unique.',
  });
  if (hasRepeatedHash) {
    reasons.push('Reused or duplicate image hash from an earlier complaint.');
  }

  // 3. User history & reputation (weight 0.15)
  let historyScore = 0;
  if (user?._id) {
    const rejectedHistoryCount = await Complaint.countDocuments({
      citizenId: user._id,
      $or: [
        { 'validationResult.status': 'REJECTED' },
        { 'imageVerification.officerReviewStatus': 'Flagged Fake' },
      ],
    });
    const rep = user.reputationScore ?? 80;
    if (rejectedHistoryCount >= 3 || rep < 40) {
      historyScore = 0.85;
      reasons.push(`User has ${rejectedHistoryCount} past rejected/fake complaint(s) (reputation ${rep}/100).`);
    } else if (rejectedHistoryCount >= 1 || rep < 60) {
      historyScore = 0.45;
      reasons.push(`User history shows ${rejectedHistoryCount} prior rejected complaint(s).`);
    }
  }
  signals.push({
    name: 'user_history_reputation',
    score: historyScore,
    details: `User reputation score: ${user?.reputationScore ?? 80}/100.`,
  });

  // 4. Submission rate spike (weight 0.12)
  let rateScore = 0;
  if (user?._id) {
    const oneHourAgo = new Date(Date.now() - 3600 * 1000);
    const recentCount = await Complaint.countDocuments({
      citizenId: user._id,
      createdAt: { $gte: oneHourAgo },
    });
    const limit = config.maxSubmissionsPerHour ?? 10;
    if (recentCount >= limit) {
      rateScore = 0.95;
      reasons.push(`High submission burst (${recentCount} complaints in the last hour, limit ${limit}).`);
    } else if (recentCount >= Math.max(3, Math.floor(limit * 0.7))) {
      rateScore = 0.45;
    }
  }
  signals.push({
    name: 'submission_rate',
    score: rateScore,
    details: rateScore > 0 ? 'Elevated recent submission rate.' : 'Normal submission frequency.',
  });

  // 5. Text spam / gibberish detection (weight 0.16)
  const spamCheck = detectSpamOrGibberish(title, description, config);
  signals.push({
    name: 'text_spam_gibberish',
    score: spamCheck.score,
    details: spamCheck.reasons.join(' ') || 'Text appears coherent and relevant.',
  });
  if (spamCheck.isSpamOrGibberish) {
    reasons.push(...spamCheck.reasons);
  }

  // 6. Location mismatches (weight 0.12)
  const locCheckNames = new Set(['gps_accuracy', 'photo_submit_distance', 'ward_boundary', 'spoofing_signals']);
  const failedLoc = (validationResult?.checks || []).filter((c) => locCheckNames.has(c.name) && !c.passed);
  const locScore = failedLoc.length >= 2 ? 0.9 : failedLoc.length === 1 ? 0.5 : 0;
  signals.push({
    name: 'location_mismatches',
    score: locScore,
    details: failedLoc.length > 0 ? failedLoc.map((c) => c.details).join(' ') : 'Location checks consistent.',
  });
  if (failedLoc.length > 0) {
    reasons.push('Location accuracy, ward boundary, or spoofing check flagged.');
  }

  const weighted =
    trustDeficit * 0.25 +
    hashScore * 0.20 +
    historyScore * 0.15 +
    rateScore * 0.12 +
    spamCheck.score * 0.16 +
    locScore * 0.12;

  const fakeProbability = Number(Math.min(0.99, Math.max(0.01, weighted)).toFixed(2));
  const threshold = config.fakeProbabilityThreshold ?? 0.65;
  const isFlaggedFake = fakeProbability >= threshold || spamCheck.isSpamOrGibberish;

  return {
    fakeProbability,
    isFlaggedFake,
    threshold,
    reasons: [...new Set(reasons)],
    signals,
  };
}

/**
 * Updates user reputation score safely (clamped 5-100; never auto-bans).
 */
export async function updateUserReputation(userId, { delta = 0, incrementField = null } = {}) {
  if (!userId) return null;
  const user = await User.findById(userId);
  if (!user) return null;

  const current = user.reputationScore ?? 80;
  user.reputationScore = Math.max(5, Math.min(100, Math.round(current + delta)));
  if (!user.reputationStats) {
    user.reputationStats = {
      totalSubmitted: 0,
      approvedCount: 0,
      rejectedCount: 0,
      fakeFlaggedCount: 0,
      verifiedResolutionCount: 0,
    };
  }
  if (incrementField && typeof user.reputationStats[incrementField] === 'number') {
    user.reputationStats[incrementField] += 1;
  }
  await user.save();
  return user.reputationScore;
}
