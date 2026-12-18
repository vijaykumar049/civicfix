import { getValidationConfig } from '../config/validationConfig.js';
import { verifyLocationSignals } from './locationVerificationService.js';

/**
 * Orchestrates all Phase 1 & Phase 2 validation checks for a complaint submission.
 * Outputs:
 *   { trustScore (0-100), checks: [{ name, passed, confidence, details, severity }],
 *     status: "AUTO_APPROVED" | "NEEDS_MANUAL_REVIEW" | "REJECTED",
 *     reasons: string[], friendlyExplanation: string }
 */
export async function runComplaintValidationPipeline({
  complaintInput,
  attachments = [],
  ward = null,
  user = null,
  clientIp = '',
  ipGeoHint = null,
  configOverride = null,
}) {
  const config = configOverride || (await getValidationConfig());
  const checks = [];
  const reasons = [];
  let hardFailure = false;

  const submissionMeta = complaintInput.submissionMetadata || {};
  const rawImages = Array.isArray(complaintInput.images) ? complaintInput.images : [];
  const loc = submissionMeta.submitLocation;
  hardFailure = submissionMeta.source !== 'live_camera' || submissionMeta.consentAccepted !== true ||
    rawImages.length !== 1 || attachments.length !== 1 || attachments[0]?.captureMethod !== 'getUserMedia' ||
    !Number.isFinite(loc?.lat) || !Number.isFinite(loc?.lng) || !Number.isFinite(loc?.accuracyMeters) || !loc?.capturedAt;
  checks.push({ name: 'live_capture_gate', passed: !hardFailure, confidence: 1, severity: hardFailure ? 'hard' : 'info',
    details: hardFailure ? 'Missing live camera evidence, GPS or consent.' : 'One camera photo, location and consent received.' });
  if (hardFailure) reasons.push(checks[0].details);

  // 2. Location Accuracy, Photo-to-Submit Distance, Ward Boundary, Spoofing Signals
  const submitLocation =
    submissionMeta.submitLocation && Number.isFinite(Number(submissionMeta.submitLocation.lat))
      ? submissionMeta.submitLocation
      : {
          lat: Number(complaintInput.lat),
          lng: Number(complaintInput.lng),
          accuracyMeters: submissionMeta.submitLocation?.accuracyMeters ?? null,
          capturedAt: submissionMeta.submitLocation?.capturedAt || new Date().toISOString(),
        };

  const captureLocations = (
    attachments.length > 0
      ? attachments.map((a) => a.geoTag)
      : rawImages.map((img) => img?.geoTag)
  ).filter((g) => g && Number.isFinite(Number(g.lat)) && Number.isFinite(Number(g.lng)));

  const locResult = await verifyLocationSignals({
    submitLocation,
    captureLocations,
    ward,
    userId: user?._id || null,
    clientIp,
    ipGeoHint,
    deviceInfo: submissionMeta.deviceInfo || attachments[0]?.deviceInfo || {},
    config,
  });

  checks.push(...locResult.checks);
  for (const lc of locResult.checks) {
    if (!lc.passed) reasons.push(lc.details);
  }

  // 3. Problem-Based Image Match Check
  if (attachments.length > 0) {
    const problemResults = attachments.map((a) => a.imageQuality?.problemMatch).filter(Boolean);
    const anyMismatch = problemResults.length !== attachments.length || problemResults.some((p) => p.matches === false);
    const avgConf =
      problemResults.length > 0
        ? Number((problemResults.reduce((s, p) => s + (p.confidence ?? 0.7), 0) / problemResults.length).toFixed(2))
        : 0.75;
    const lowConf = avgConf < (config.visionConfidenceThreshold ?? 0.6);

    const passed = !anyMismatch && !lowConf;
    const detailText =
      problemResults.map((p) => p.reason).filter(Boolean).join(' ') ||
      `Problem-category visual validation for ${complaintInput.category}.`;

    checks.push({
      name: 'problem_image_match',
      passed,
      confidence: avgConf,
      severity: 'soft',
      details: passed
        ? detailText
        : `Category visual match uncertain or mismatched for "${complaintInput.category}" (${Math.round(avgConf * 100)}% confidence). ${detailText}`,
    });
    if (!passed) {
      reasons.push(`Photo may not clearly depict "${complaintInput.category}".`);
    }

    // 4. Image Quality & Duplicate Reuse Check (blur, dark, stock, SHA-256 / pHash)
    const isBlurry = attachments.some((a) => a.imageQuality?.isBlurry);
    const isDark = attachments.some((a) => a.imageQuality?.isDark);
    const isStock = attachments.some((a) => a.imageQuality?.isStockCandidate);
    const hasAiGen = attachments.some((a) => a.aiGeneratedLikelihood === 'High');
    const isDup = attachments.some(
      (a) =>
        a.isDuplicateImage === true ||
        a.verificationSignals?.some((s) => /Exact image reuse detected|near-duplicate detected/i.test(s))
    );

    const qualityIssues = [];
    if (isBlurry) qualityIssues.push('blurry photo');
    if (attachments.some(a => a.imageQuality?.isOverexposed)) qualityIssues.push('overexposed photo');
    if (attachments.some(a => a.verificationStatus && a.verificationStatus !== 'Authentic')) qualityIssues.push('photo needs review');
    if (isDark) qualityIssues.push('very dark/low-light photo');
    if (isStock) qualityIssues.push('stock-photo signature');
    if (hasAiGen) qualityIssues.push('AI-generator signature');
    if (isDup) qualityIssues.push('previously submitted / pHash duplicate image');

    const avgAuth = Number(
      (attachments.reduce((s, a) => s + (a.authenticityScore ?? 0.8), 0) / attachments.length).toFixed(2)
    );
    const qualityPassed = qualityIssues.length === 0 && avgAuth >= 0.68;

    checks.push({
      name: 'image_quality_and_reuse',
      passed: qualityPassed,
      confidence: avgAuth,
      severity: 'soft',
      details: qualityPassed
        ? `Image quality & uniqueness passed (${Math.round(avgAuth * 100)}% trust).`
        : `Flagged image quality/uniqueness issues: ${qualityIssues.join(', ') || 'low authenticity score'}.`,
    });
    if (!qualityPassed) {
      reasons.push(`Image quality/authenticity check flagged: ${qualityIssues.join(', ') || 'review needed'}.`);
    }

    // 5. Electronic Screen Detection Check
    const screenHits = attachments.filter((a) => a.imageQuality?.electronicScreenDetected);
    const maxScreenConf = screenHits.reduce(
      (m, a) => Math.max(m, Number(a.imageQuality?.screenConfidence || 0)),
      0
    );
    const screenPassed = screenHits.length === 0;
    checks.push({
      name: 'electronic_screen_detection',
      passed: screenPassed,
      confidence: screenPassed ? 0.9 : Number(Math.max(0.6, maxScreenConf).toFixed(2)),
      severity: 'soft',
      details: screenPassed
        ? 'No phone, monitor, or TV screen artifacts detected.'
        : screenHits.map((a) => a.imageQuality?.screenReason).filter(Boolean).join(' ') ||
          'Possible photo of an electronic screen (moire/bezel/glare) detected.',
    });
    if (!screenPassed) {
      reasons.push('Photo appears to be taken of an electronic screen rather than the live scene.');
    }
  } else if (complaintInput.imageVerification) {
    // Fallback if verification summary was supplied without Attachment documents
    const iv = complaintInput.imageVerification;
    const passed = iv.verificationStatus === 'Authentic' && !iv.isDuplicateImage;
    checks.push({
      name: 'image_quality_and_reuse',
      passed,
      confidence: iv.authenticityScore ?? 0.8,
      severity: 'soft',
      details: iv.explanation || 'Image authenticity summary evaluated.',
    });
    if (!passed) reasons.push(iv.explanation || 'Image flagged for manual verification.');
  }

  // Compute Trust Score (0 - 100)
  let score = 96;
  const penalties = {
    live_capture_gate: 45,
    gps_accuracy: 16,
    photo_submit_distance: 22,
    ward_boundary: 18,
    spoofing_signals: 30,
    problem_image_match: 20,
    image_quality_and_reuse: 25,
    electronic_screen_detection: 28,
  };

  for (const chk of checks) {
    if (!chk.passed) {
      score -= penalties[chk.name] ?? 15;
    }
  }
  const trustScore = hardFailure ? 0 : Math.max(5, Math.min(100, Math.round(score)));

  let status = 'AUTO_APPROVED';
  if (hardFailure) {
    status = 'REJECTED';
  } else {
    const anySoftFailure = checks.some((c) => !c.passed && c.severity === 'soft');
    if (trustScore < config.autoApproveMinTrustScore || anySoftFailure) {
      // Never auto-reject or auto-ban on soft/AI/GPS checks alone -> route to manual review
      status = 'NEEDS_MANUAL_REVIEW';
    }
  }

  const uniqueReasons = [...new Set(reasons)];
  const friendlyExplanation =
    status === 'AUTO_APPROVED'
      ? `All automated live-capture, GPS, and photo authenticity checks passed (Trust Score: ${trustScore}/100).`
      : status === 'REJECTED'
      ? `Submission could not be accepted: ${uniqueReasons[0] || 'Required live camera and live GPS verification were missing.'}`
      : `Your complaint was saved and routed to a human municipal reviewer (Trust Score: ${trustScore}/100). Reason(s): ${
          uniqueReasons.join(' ') || 'Additional verification needed.'
        } Automated checks are advisory only—you can send an explanation from your report.`;

  return {
    trustScore,
    checks,
    status,
    reasons: uniqueReasons,
    friendlyExplanation,
  };
}
