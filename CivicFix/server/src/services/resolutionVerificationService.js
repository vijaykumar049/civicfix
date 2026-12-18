import fs from 'fs';
import path from 'path';
import { getGeminiModel } from '../config/gemini.js';
import { Attachment } from '../models/index.js';
import { getValidationConfig } from '../config/validationConfig.js';
import { haversineMeters } from './locationVerificationService.js';
import { hammingDistanceHex } from './imageQualityService.js';
import { SERVER_ROOT, UPLOADS_DIR } from '../config/paths.js';

function loadLocalImageBase64(url = '') {
  if (!url || !url.startsWith('/uploads/')) return null;
  try {
    const filePath = path.resolve(SERVER_ROOT, url.replace(/^\/+/, ''));
    if (!filePath.startsWith(UPLOADS_DIR + path.sep)) return null;
    if (!fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return null;
    const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const data = fs.readFileSync(filePath).toString('base64');
    return { data, mimeType };
  } catch {
    return null;
  }
}

/**
 * Verifies a resolution "after" photo against the original complaint:
 * 1. Geo-tag proximity check (after photo GPS within threshold of original complaint)
 * 2. Before vs After image comparison (blocks reusing the before-photo, checks quality,
 *    and uses Vision AI when configured to confirm the issue is visibly fixed).
 */
export async function verifyResolutionBeforeAfter({
  complaint,
  afterAttachments = [],
  afterImages = [],
  resolutionNotes = '',
  configOverride = null,
}) {
  const config = configOverride || (await getValidationConfig());
  const maxDistance = config.resolutionMaxDistanceMeters ?? 100;

  const isDemoAfterSvg =
    afterAttachments.length === 0 &&
    afterImages.length > 0 &&
    afterImages.every((img) => String(img?.url || '').startsWith('/uploads/demo/'));

  // 1. Geo-tag Location Verification
  const origLng = complaint.location?.coordinates?.[0];
  const origLat = complaint.location?.coordinates?.[1];
  const afterGeo = afterAttachments[0]?.geoTag || afterImages[0]?.geoTag || null;

  let locationMatch = true;
  let distanceMeters = null;
  let locationReason = '';

  const hasValidAfterGeo =
    afterGeo &&
    afterGeo.lat !== null &&
    afterGeo.lat !== undefined &&
    afterGeo.lat !== '' &&
    afterGeo.lng !== null &&
    afterGeo.lng !== undefined &&
    afterGeo.lng !== '' &&
    Number.isFinite(Number(afterGeo.lat)) &&
    Number.isFinite(Number(afterGeo.lng));

  if (hasValidAfterGeo && Number.isFinite(origLat) && Number.isFinite(origLng)) {
    distanceMeters = Math.round(haversineMeters(origLat, origLng, Number(afterGeo.lat), Number(afterGeo.lng)));
    if (distanceMeters > maxDistance) {
      locationMatch = false;
      locationReason = `Resolution photo GPS is ${distanceMeters}m away from original complaint location (max allowed ${maxDistance}m).`;
    } else {
      locationReason = `Resolution photo GPS verified ${distanceMeters}m from original site (within ${maxDistance}m).`;
    }
  } else if (isDemoAfterSvg) {
    locationReason = 'Demonstration resolution photo accepted in demo workflow.';
  } else {
    locationMatch = false;
    locationReason = 'Resolution "after" photo is missing live GPS geo-tag coordinates.';
  }

  // 2. Before vs After Image Reuse & Visual Fix Comparison
  const beforeAttachments = await Attachment.find({
    complaintId: complaint._id,
    purpose: 'complaint_evidence',
  })
    .select('sha256Hash perceptualHash url')
    .lean();

  let visualFixed = true;
  let confidence = 0.82;
  let visualReason = '';
  let provider = 'heuristic';

  const afterAtt = afterAttachments[0] || null;
  if (afterAtt) {
    // Check if worker/officer uploaded the exact same or perceptually identical BEFORE photo
    const reusedExact = beforeAttachments.some((b) => b.sha256Hash && b.sha256Hash === afterAtt.sha256Hash);
    const reusedPerceptual = beforeAttachments.some(
      (b) => b.perceptualHash && afterAtt.perceptualHash && hammingDistanceHex(b.perceptualHash, afterAtt.perceptualHash) <= 3
    );

    if (reusedExact || reusedPerceptual) {
      visualFixed = false;
      confidence = 0.94;
      visualReason = 'After photo matches the original before photo (no visible change or reused evidence).';
    } else if (afterAtt.imageQuality?.isDark || afterAtt.imageQuality?.isBlurry) {
      visualFixed = false;
      confidence = 0.45;
      visualReason = 'Resolution photo is too dark or blurry to confirm the issue is fixed.';
    } else if (afterAtt.imageQuality?.electronicScreenDetected) {
      visualFixed = false;
      confidence = 0.85;
      visualReason = 'Resolution photo appears to be taken of an electronic screen.';
    } else if (process.env.GEMINI_API_KEY) {
      const beforeImg = loadLocalImageBase64(complaint.images?.[0]?.url || beforeAttachments[0]?.url);
      const afterImg = loadLocalImageBase64(afterAtt.url);
      const model = beforeImg && afterImg ? getGeminiModel() : null;
      if (model) {
        try {
          const prompt = `Compare the BEFORE photo and AFTER photo for this civic complaint (${complaint.category}: "${complaint.title}").
Resolution note: "${resolutionNotes || 'N/A'}"
Has the reported issue been visibly fixed in the AFTER photo?
Return strict JSON ONLY:
{ "fixed": boolean, "confidence": number (0 to 1), "reason": "1 concise sentence" }`;
          const res = await model.generateContent([
            prompt,
            { inlineData: { data: beforeImg.data, mimeType: beforeImg.mimeType } },
            { inlineData: { data: afterImg.data, mimeType: afterImg.mimeType } },
          ]);
          const parsed = JSON.parse(res.response.text().replace(/```json|```/g, '').trim());
          visualFixed = Boolean(parsed.fixed);
          confidence = Number(Math.max(0.1, Math.min(0.99, Number(parsed.confidence ?? 0.8))).toFixed(2));
          visualReason = String(parsed.reason || 'Gemini Vision before/after comparison completed.');
          provider = 'gemini_vision';
        } catch (err) {
          console.warn('[ResolutionVerify] Gemini comparison skipped:', err.message);
        }
      }
    }

    if (!visualReason) {
      visualFixed = true;
      confidence = 0.78;
      visualReason = 'Live after photo is distinct from before evidence and meets clarity checks.';
    }
  } else if (isDemoAfterSvg) {
    const beforeUrl = complaint.images?.[0]?.url || '';
    const afterUrl = afterImages[0]?.url || '';
    if (beforeUrl && afterUrl && beforeUrl === afterUrl) {
      visualFixed = false;
      confidence = 0.92;
      visualReason = 'After image URL is identical to before image.';
    } else {
      visualFixed = true;
      confidence = 0.85;
      visualReason = 'Demonstration before/after comparison verified.';
      provider = 'demo_comparison';
    }
  } else {
    visualFixed = false;
    confidence = 0.2;
    visualReason = 'No resolution photo uploaded for verification.';
  }

  let status = 'VERIFIED';
  if (!locationMatch || (provider !== 'gemini_vision' && !visualFixed && confidence >= 0.7)) {
    status = 'FAILED';
  } else if (!visualFixed || confidence < (config.visionConfidenceThreshold ?? 0.6)) {
    status = 'NEEDS_REVIEW';
  }

  const combinedReason = [locationReason, visualReason].filter(Boolean).join(' ');

  return {
    status,
    locationMatch,
    distanceMeters,
    visualFixed,
    confidence,
    reason: combinedReason,
    provider,
    verifiedAt: new Date(),
  };
}
