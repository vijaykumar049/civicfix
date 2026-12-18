import crypto from 'crypto';
import { Attachment, Complaint } from '../models/index.js';
import { getValidationConfig } from '../config/validationConfig.js';
import {
  decodeImagePixels,
  computeDHashFromRgba,
  hammingDistanceHex,
  analyzeDecodedImagePixels,
  detectStockOrScreenshotMarkers,
  inspectImageWithVision,
} from './imageQualityService.js';

const AI_GENERATOR_SIGNATURES = [
  { pattern: /midjourney/i, label: 'Midjourney' },
  { pattern: /dall[-_\s]?e/i, label: 'DALL-E' },
  { pattern: /stable\s*diffusion|stablediffusion|automatic1111|a1111/i, label: 'Stable Diffusion' },
  { pattern: /comfyui/i, label: 'ComfyUI' },
  { pattern: /invokeai/i, label: 'InvokeAI' },
  { pattern: /adobe\s*firefly|firefly/i, label: 'Adobe Firefly' },
  { pattern: /imagen|gemini\s*image/i, label: 'Google Imagen' },
  { pattern: /leonardo\.ai/i, label: 'Leonardo AI' },
  { pattern: /ideogram/i, label: 'Ideogram' },
  { pattern: /c2pa.*trainedAlgorithmicMedia|trainedAlgorithmicMedia/i, label: 'C2PA AI Media' },
  { pattern: /ai[-_\s]?generated|synthetic\s*image|flux\s*dev|flux\.1/i, label: 'AI-Generated Signature' },
];

const EDITING_SOFTWARE_SIGNATURES = [
  { pattern: /adobe\s*photoshop|photoshop/i, label: 'Adobe Photoshop' },
  { pattern: /\bgimp\b/i, label: 'GIMP' },
  { pattern: /canva/i, label: 'Canva' },
  { pattern: /picsart/i, label: 'PicsArt' },
  { pattern: /snapseed/i, label: 'Snapseed' },
];

const CAMERA_CAPTURE_MARKERS = [
  /apple|iphone/i,
  /samsung|sm-[a-z0-9]/i,
  /xiaomi|redmi|poco/i,
  /oneplus/i,
  /vivo|oppo|realme|motorola|pixel/i,
  /canon|nikon|sony|fujifilm/i,
  /exif|fnumber|exposuretime|isospeed/i,
];

function extractAsciiChunks(buffer) {
  if (!buffer || buffer.length === 0) return '';
  // Read up to first 128KB for metadata/XMP/PNG text chunk inspection
  const slice = buffer.subarray(0, Math.min(buffer.length, 131072));
  return slice.toString('latin1').replace(/[^\x20-\x7E]/g, ' ');
}

function parseImageDimensions(buffer, mimeType) {
  if (!buffer || buffer.length < 24) return null;

  // PNG IHDR
  if (
    mimeType === 'image/png' ||
    (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47)
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    return { width, height };
  }

  // JPEG SOF0 / SOF2
  if (mimeType === 'image/jpeg' || (buffer[0] === 0xff && buffer[1] === 0xd8)) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const len = buffer.readUInt16BE(offset + 2);
      if (marker === 0xc0 || marker === 0xc2) {
        const height = buffer.readUInt16BE(offset + 5);
        const width = buffer.readUInt16BE(offset + 7);
        return { width, height };
      }
      if (len < 2) break;
      offset += 2 + len;
    }
  }
  return null;
}

export async function analyzeImageAuthenticity({
  buffer,
  mimeType = 'image/jpeg',
  filename = '',
  category = '',
  description = '',
  captureMethod = '',
}) {
  const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const asciiMeta = `${filename} ${extractAsciiChunks(buffer)}`;
  const dimensions = parseImageDimensions(buffer, mimeType);

  let score = 0.86;
  const signals = [];
  const detectedSignatures = [];
  let aiHits = 0;
  let hasCameraExif = false;

  // 1. Scan for AI generator signatures in metadata or filename
  for (const sig of AI_GENERATOR_SIGNATURES) {
    if (sig.pattern.test(asciiMeta)) {
      aiHits += 1;
      detectedSignatures.push(sig.label);
      signals.push(`AI generator signature detected in metadata/filename (${sig.label}).`);
    }
  }
  if (aiHits > 0) {
    score -= 0.55;
  }

  // 2. Scan for heavy editing software signatures
  for (const editSig of EDITING_SOFTWARE_SIGNATURES) {
    if (editSig.pattern.test(asciiMeta)) {
      detectedSignatures.push(editSig.label);
      score -= 0.16;
      signals.push(`Image editing tool signature detected (${editSig.label}).`);
      break;
    }
  }
  const detectedSoftware = detectedSignatures.join(', ');

  // 3. Check for real camera/smartphone EXIF capture indicators (or verified live browser camera capture)
  if (CAMERA_CAPTURE_MARKERS.some((rx) => rx.test(asciiMeta))) {
    hasCameraExif = true;
    score += 0.08;
    signals.push('Camera/device EXIF capture markers present (stripped before public storage).');
  } else if (captureMethod === 'getUserMedia' || captureMethod === 'camera_input') {
    signals.push('Live browser/device camera capture stream used.');
  } else {
    score -= 0.08;
    signals.push('No camera hardware EXIF tags found (may be downloaded, screenshot, or stripped image).');
  }

  // 4. Check common AI generation square resolutions (mild advisory indicator)
  if (
    dimensions &&
    ((dimensions.width === 1024 && dimensions.height === 1024) ||
      (dimensions.width === 512 && dimensions.height === 512) ||
      (dimensions.width === 768 && dimensions.height === 768))
  ) {
    score -= 0.12;
    signals.push(`Square AI-typical dimensions detected (${dimensions.width}x${dimensions.height}).`);
  }

  // 5. Check exact SHA-256 reuse across previous complaints/attachments
  const existingAttachments = await Attachment.find({
    sha256Hash,
    complaintId: { $ne: null },
  })
    .select('complaintId')
    .limit(5)
    .lean();

  let isDuplicateImage = false;
  let duplicateComplaintCodes = [];
  if (existingAttachments.length > 0) {
    const compIds = existingAttachments.map((a) => a.complaintId);
    const prevComplaints = await Complaint.find({ _id: { $in: compIds } })
      .select('complaintId')
      .lean();
    duplicateComplaintCodes = prevComplaints.map((c) => c.complaintId);
    if (duplicateComplaintCodes.length > 0) {
      isDuplicateImage = true;
      score -= 0.35;
      signals.push(`Exact image reuse detected from earlier complaint(s): ${duplicateComplaintCodes.join(', ')}.`);
    }
  } else {
    signals.push('No prior reuse of this image hash found in CivicFix database.');
  }

  // 6. Very small or suspiciously low-byte image check
  if (buffer.length < 4000) {
    score -= 0.15;
    signals.push('Very small image file size (<4KB) — low evidentiary detail.');
  }

  // 7. Pixel-level pHash duplicate, blurriness, darkness, stock, screen & problem-category checks
  const cfg = await getValidationConfig();
  const decoded = decodeImagePixels(buffer, mimeType);
  const perceptualHash = decoded ? computeDHashFromRgba(decoded) : '';
  const pixelMetrics = analyzeDecodedImagePixels(decoded, cfg);
  const markerResult = detectStockOrScreenshotMarkers(asciiMeta, filename);

  if (pixelMetrics.isDark) {
    score -= 0.18;
    signals.push(`Image is too dark (mean luminance ${pixelMetrics.meanBrightness}/255 < ${cfg.minImageBrightness}).`);
  }
  if (pixelMetrics.isOverexposed) {
    score -= 0.12;
    signals.push(`Image is overly bright/washed out (mean luminance ${pixelMetrics.meanBrightness}/255).`);
  }
  if (pixelMetrics.isBlurry) {
    score -= 0.18;
    signals.push(`Image appears blurry (sharpness variance ${pixelMetrics.blurVariance} < ${cfg.minBlurVariance}).`);
  }
  if (markerResult.isStockCandidate) {
    score -= 0.35;
    signals.push(markerResult.stockReason);
  }

  // Perceptual hash (dHash) near-duplicate check against prior complaint attachments
  let isPerceptualDuplicate = false;
  let perceptualDuplicateCodes = [];
  if (perceptualHash) {
    const priorWithHash = await Attachment.find({
      perceptualHash: { $ne: '' },
      complaintId: { $ne: null },
    })
      .select('complaintId perceptualHash')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const matchedCompIds = [];
    for (const prev of priorWithHash) {
      if (hammingDistanceHex(perceptualHash, prev.perceptualHash) <= cfg.pHashDuplicateMaxDistance) {
        matchedCompIds.push(prev.complaintId);
      }
    }
    if (matchedCompIds.length > 0) {
      const comps = await Complaint.find({ _id: { $in: matchedCompIds } }).select('complaintId').lean();
      perceptualDuplicateCodes = [...new Set(comps.map((c) => c.complaintId))];
      if (perceptualDuplicateCodes.length > 0) {
        isPerceptualDuplicate = true;
        isDuplicateImage = true;
        duplicateComplaintCodes = [...new Set([...duplicateComplaintCodes, ...perceptualDuplicateCodes])];
        score -= 0.3;
        signals.push(`Perceptual hash (pHash) near-duplicate detected from earlier complaint(s): ${perceptualDuplicateCodes.join(', ')}.`);
      }
    }
  }

  // 8. Problem-based category verification & Electronic Screen detection (Vision API or heuristic fallback)
  const visionResult = await inspectImageWithVision({
    decoded,
    buffer,
    mimeType,
    category,
    description,
    filename,
    pixelMetrics,
    markerResult,
  });

  if (markerResult.isScreenshotMarker || pixelMetrics.pixelScreenScore >= cfg.screenDetectionConfidenceThreshold) {
    visionResult.electronicScreenDetected = true;
    visionResult.screenConfidence = Math.max(visionResult.screenConfidence, pixelMetrics.pixelScreenScore, markerResult.isScreenshotMarker ? 0.9 : 0);
    visionResult.screenReason = markerResult.screenshotReason || 'Possible pixel grid or moiré pattern in this photo.';
  }
  if (visionResult.looksAiGenerated) {
    score -= 0.4;
    signals.push(`Vision model flagged synthetic/AI-generated artifacts: ${visionResult.reason}`);
  } else {
    signals.push(`Problem-category check (${visionResult.provider}): ${visionResult.reason}`);
  }

  if (!visionResult.matches) {
    score -= 0.25;
    signals.push(`Visual scene may not match "${category || 'selected category'}" (${Math.round(visionResult.confidence * 100)}% confidence).`);
  }

  if (visionResult.electronicScreenDetected) {
    score -= 0.32;
    signals.push(`Electronic screen / photo-of-screen detected (${Math.round(visionResult.screenConfidence * 100)}%): ${visionResult.screenReason}`);
  }

  const authenticityScore = Number(Math.max(0.05, Math.min(0.98, score)).toFixed(2));
  const aiGeneratedLikelihood =
    aiHits > 0 || visionResult.looksAiGenerated
      ? 'High'
      : authenticityScore < 0.72
      ? 'Medium'
      : 'Low';
  const verificationStatus =
    visionResult.matches && visionResult.confidence >= cfg.visionConfidenceThreshold && authenticityScore >= 0.72 && !isDuplicateImage && !visionResult.electronicScreenDetected
      ? 'Authentic'
      : authenticityScore >= 0.48
      ? 'Needs Review'
      : 'Suspicious';

  const explanation =
    verificationStatus === 'Authentic'
      ? `Advisory verification passed (${Math.round(authenticityScore * 100)}% authenticity). No AI-generator fingerprints, screen capture artifacts, or reused photo hashes detected.`
      : verificationStatus === 'Needs Review'
      ? `Advisory verification suggests officer review (${Math.round(authenticityScore * 100)}% authenticity). Check quality, category match, or reuse signals before approval.`
      : `Advisory warning: High risk of AI-generated, screen-captured, stock, or reused image (${Math.round(authenticityScore * 100)}% authenticity). Human verification required.`;

  return {
    sha256Hash,
    perceptualHash,
    authenticityScore,
    verificationStatus,
    aiGeneratedLikelihood,
    isDuplicateImage,
    isPerceptualDuplicate,
    duplicateComplaintCodes,
    detectedSoftware,
    hasCameraExif,
    dimensions,
    imageQuality: {
      meanBrightness: pixelMetrics.meanBrightness,
      blurVariance: pixelMetrics.blurVariance,
      isBlurry: pixelMetrics.isBlurry,
      isDark: pixelMetrics.isDark,
      isOverexposed: pixelMetrics.isOverexposed,
      isStockCandidate: markerResult.isStockCandidate,
      electronicScreenDetected: visionResult.electronicScreenDetected,
      screenConfidence: visionResult.screenConfidence,
      screenReason: visionResult.screenReason,
      problemMatch: {
        matches: visionResult.matches,
        confidence: visionResult.confidence,
        reason: visionResult.reason,
        provider: visionResult.provider,
      },
    },
    signals,
    explanation,
    isAdvisoryOnly: true,
  };
}
