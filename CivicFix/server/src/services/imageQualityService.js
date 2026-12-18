import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { localVision } from './localVision.js';

const STOCK_MARKERS = [
  /shutterstock/i,
  /istockphoto|istock/i,
  /gettyimages|getty\s*images/i,
  /dreamstime/i,
  /123rf/i,
  /alamy/i,
  /unsplash/i,
  /pexels/i,
  /depositphotos/i,
  /vecteezy/i,
  /adobe\s*stock/i,
];

const SCREENSHOT_MARKERS = [
  /screenshot/i,
  /screen[\s_-]?shot/i,
  /screen[\s_-]?capture/i,
  /snipping\s*tool/i,
  /lightshot/i,
  /greenshot/i,
  /sharex/i,
];

export const CATEGORY_VISUAL_EXPECTATIONS = {
  Potholes: 'a pothole, crater, or sunken hole in an asphalt or concrete road surface',
  'Damaged roads': 'cracked, broken, eroded, or severely damaged roadway pavement',
  'Garbage accumulation': 'piled up trash, litter, overflowing waste bins, or dumped garbage',
  'Drainage blockages': 'blocked storm drain, clogged gutter, overflowing sewage/drainage grate, or stagnant drain water',
  'Water leakage': 'leaking or burst water pipe, flowing water from broken main, or puddle from pipe leak',
  'Water supply problems': 'dry municipal tap, water tanker/standpost issue, contaminated water, or damaged water valve',
  'Damaged streetlights': 'broken, tilted, flickering, or unlit street lamp pole or electrical fixture',
  'Public sanitation': 'unsanitary public toilet, open waste hazard, or uncleaned public sanitation facility',
  'Damaged footpaths': 'broken sidewalk tiles, collapsed pavement slab, or obstructed/cracked pedestrian footpath',
  'Public infrastructure damage': 'damaged public bench, bus shelter, park railing, signage, or municipal structure',
  'Other civic issues': 'a real-world outdoor public infrastructure, municipal, or civic maintenance issue',
};

/**
 * Decodes JPEG or PNG buffer to RGBA pixel array. Returns null gracefully on synthetic/corrupt buffers.
 */
export function decodeImagePixels(buffer, mimeType = '') {
  if (!buffer || buffer.length < 16) return null;
  try {
    const isPng =
      mimeType === 'image/png' ||
      (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47);
    if (isPng) {
      if (buffer.length < 24 || buffer.readUInt32BE(16) * buffer.readUInt32BE(20) > 5000000) return null;
      const parsed = PNG.sync.read(buffer);
      if (parsed && parsed.width > 0 && parsed.height > 0) {
        return { width: parsed.width, height: parsed.height, data: parsed.data };
      }
    }

    const isJpeg = mimeType === 'image/jpeg' || (buffer[0] === 0xff && buffer[1] === 0xd8);
    if (isJpeg) {
      const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, tolerantDecoding: false, maxResolutionInMP: 5, maxMemoryUsageInMB: 192 });
      if (decoded && decoded.width > 0 && decoded.height > 0 && decoded.data?.length) {
        return { width: decoded.width, height: decoded.height, data: decoded.data };
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Computes a 64-bit perceptual difference hash (dHash) returned as a 16-char hex string.
 */
export function computeDHashFromRgba(decoded) {
  if (!decoded || !decoded.width || !decoded.height || !decoded.data) return '';
  const { width, height, data } = decoded;
  const cols = 9;
  const rows = 8;
  const gray = new Float64Array(cols * rows);

  for (let y = 0; y < rows; y += 1) {
    const srcY = Math.min(height - 1, Math.floor(((y + 0.5) * height) / rows));
    for (let x = 0; x < cols; x += 1) {
      const srcX = Math.min(width - 1, Math.floor(((x + 0.5) * width) / cols));
      const idx = (srcY * width + srcX) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      gray[y * cols + x] = lum;
    }
  }

  let bits = 0n;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols - 1; x += 1) {
      const left = gray[y * cols + x];
      const right = gray[y * cols + x + 1];
      bits = (bits << 1n) | (left > right ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}

export function hammingDistanceHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return 64;
  try {
    let xor = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
    let dist = 0;
    while (xor > 0n) {
      dist += Number(xor & 1n);
      xor >>= 1n;
    }
    return dist;
  } catch {
    return 64;
  }
}

/**
 * Computes pixel-level brightness, blur (Laplacian variance), and screen-grid/glare heuristics.
 */
export function analyzeDecodedImagePixels(decoded, config = {}) {
  if (!decoded || !decoded.width || !decoded.height || !decoded.data) {
    return {
      decoded: false,
      meanBrightness: null,
      blurVariance: null,
      isDark: false,
      isOverexposed: false,
      isBlurry: false,
      pixelScreenScore: 0,
    };
  }

  const minBright = config.minImageBrightness ?? 22;
  const maxBright = config.maxImageBrightness ?? 245;
  const minBlur = config.minBlurVariance ?? 35;

  const { width, height, data } = decoded;
  const targetW = Math.min(128, width);
  const targetH = Math.min(128, height);
  const gray = new Float64Array(targetW * targetH);

  let lumSum = 0;
  for (let y = 0; y < targetH; y += 1) {
    const sy = Math.min(height - 1, Math.floor((y * height) / targetH));
    for (let x = 0; x < targetW; x += 1) {
      const sx = Math.min(width - 1, Math.floor((x * width) / targetW));
      const idx = (sy * width + sx) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      gray[y * targetW + x] = lum;
      lumSum += lum;
    }
  }

  const meanBrightness = Number((lumSum / (targetW * targetH)).toFixed(2));

  // Discrete Laplacian variance for blurriness
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  let alternatingSignCount = 0;
  let totalDeltaCount = 0;

  for (let y = 1; y < targetH - 1; y += 1) {
    let prevDx = 0;
    for (let x = 1; x < targetW - 1; x += 1) {
      const c = gray[y * targetW + x];
      const u = gray[(y - 1) * targetW + x];
      const d = gray[(y + 1) * targetW + x];
      const l = gray[y * targetW + (x - 1)];
      const r = gray[y * targetW + (x + 1)];
      const lap = 4 * c - u - d - l - r;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;

      const dx = r - c;
      if (Math.abs(dx) > 4 && Math.abs(prevDx) > 4) {
        totalDeltaCount += 1;
        if ((dx > 0 && prevDx < 0) || (dx < 0 && prevDx > 0)) {
          alternatingSignCount += 1;
        }
      }
      prevDx = dx;
    }
  }

  const meanLap = lapCount > 0 ? lapSum / lapCount : 0;
  const blurVariance = lapCount > 0 ? Number((lapSqSum / lapCount - meanLap * meanLap).toFixed(2)) : 0;

  // Periodic pixel-grid/moire oscillation ratio
  const oscillationRatio = totalDeltaCount > 20 ? alternatingSignCount / totalDeltaCount : 0;
  const pixelScreenScore = oscillationRatio > 0.72 ? Number(Math.min(0.95, oscillationRatio).toFixed(2)) : 0;

  return {
    decoded: true,
    meanBrightness,
    blurVariance,
    isDark: meanBrightness < minBright,
    isOverexposed: meanBrightness > maxBright,
    isBlurry: blurVariance < minBlur,
    pixelScreenScore,
  };
}

export function detectStockOrScreenshotMarkers(asciiMeta = '', filename = '') {
  const combined = `${filename} ${asciiMeta}`;
  const stockHit = STOCK_MARKERS.find((rx) => rx.test(combined));
  const screenshotHit = SCREENSHOT_MARKERS.find((rx) => rx.test(combined));
  return {
    isStockCandidate: Boolean(stockHit),
    stockReason: stockHit ? `Stock photo signature detected (${stockHit.source}).` : '',
    isScreenshotMarker: Boolean(screenshotHit),
    screenshotReason: screenshotHit ? `Screenshot/screen-capture marker detected (${screenshotHit.source}).` : '',
  };
}

// Keep evidence on this server. Do not manufacture a successful match if inference is unavailable.
export async function inspectImageWithVision({ decoded, category, markerResult, pixelMetrics, filename }) {
  try {
    return await localVision(decoded, category);
  } catch {
    const screenDetected = Boolean(markerResult?.isScreenshotMarker || pixelMetrics?.pixelScreenScore >= 0.72 ||
      /screen|monitor|moire/i.test(filename || ''));
    return {
      matches: false, confidence: 0,
      reason: 'Visual classification unavailable. A person must verify the problem category.',
      electronicScreenDetected: screenDetected, screenConfidence: screenDetected ? 0.8 : 0,
      screenReason: screenDetected ? 'Screen pattern or screenshot indicator found.' : 'Local screen checks only.',
      looksAiGenerated: false, provider: 'manual_review'
    };
  }
}
