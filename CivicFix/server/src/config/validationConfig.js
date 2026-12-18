import { SystemSetting } from '../models/index.js';

export const DEFAULT_VALIDATION_CONFIG = {
  // Phase 1: Live capture & live location thresholds
  minPhotosPerComplaint: 1,
  maxPhotosPerComplaint: 1,
  requireLiveCamera: true,
  allowCameraInputFallback: false,
  maxGpsAccuracyMeters: 50,
  maxPhotoToSubmitDistanceMeters: 100,
  maxFallbackFileAgeMs: 5 * 60 * 1000,

  // Phase 2: Location verification, image quality & validation pipeline thresholds
  maxWardFallbackRadiusMeters: 12000,
  maxTravelSpeedKmh: 250,
  maxIpToGpsDistanceKm: 500,
  minImageBrightness: 22,
  maxImageBrightness: 245,
  minBlurVariance: 35,
  autoApproveMinTrustScore: 75,
  manualReviewMinTrustScore: 40,
  visionConfidenceThreshold: 0.6,
  screenDetectionConfidenceThreshold: 0.65,
  pHashDuplicateMaxDistance: 8,
  submissionRateLimitWindowMs: 15 * 60 * 1000,
  submissionRateLimitMax: 20,

  // Phase 3+: Duplicate, fake detection, emergency priority & resolution thresholds
  maxSubmissionsPerHour: 10,
  fakeProbabilityThreshold: 0.65,
  spamGibberishMinEntropy: 1.8,
  spamMinUniqueWordRatio: 0.35,
  duplicateRadiusMeters: 50,
  duplicateWindowDays: 30,
  duplicateTextSimilarityThreshold: 0.25,
  emergencySlaHours: 2,
  resolutionMaxDistanceMeters: 100,
  escalationCheckIntervalMs: 5 * 60 * 1000,
};

export const DEFAULT_SLA_MATRIX = {
  byPriority: {
    Emergency: 2,
    Critical: 12,
    High: 24,
    Medium: 48,
    Low: 96,
  },
  byCategory: {
    'Water leakage': { Emergency: 1.5, Critical: 6, High: 12, Medium: 24, Low: 48 },
    'Drainage blockages': { Emergency: 2, Critical: 8, High: 18, Medium: 36, Low: 72 },
    'Damaged streetlights': { Emergency: 2, Critical: 12, High: 24, Medium: 36, Low: 72 },
    'Garbage accumulation': { Emergency: 2, Critical: 8, High: 16, Medium: 24, Low: 48 },
    Potholes: { Emergency: 2, Critical: 12, High: 24, Medium: 48, Low: 96 },
  },
  escalationStepHours: {
    Emergency: 1,
    Critical: 4,
    High: 8,
    Medium: 16,
    Low: 24,
  },
};

const SETTING_KEY = 'validation_thresholds';
const SLA_MATRIX_KEY = 'escalation_sla_matrix';

/**
 * Loads validation thresholds from SystemSetting in DB, merged over defaults.
 */
export async function getValidationConfig() {
  try {
    const doc = await SystemSetting.findOne({ key: SETTING_KEY }).lean();
    if (doc && doc.value && typeof doc.value === 'object') {
      return { ...DEFAULT_VALIDATION_CONFIG, ...doc.value, minPhotosPerComplaint: 1, maxPhotosPerComplaint: 1,
        requireLiveCamera: true, allowCameraInputFallback: false };
    }
  } catch {
    // Fallback safely to defaults if DB is not ready
  }
  return { ...DEFAULT_VALIDATION_CONFIG };
}

/**
 * Loads configurable per-category & per-priority SLA hours from SystemSetting.
 */
export async function getSlaMatrixConfig() {
  try {
    const doc = await SystemSetting.findOne({ key: SLA_MATRIX_KEY }).lean();
    if (doc && doc.value && typeof doc.value === 'object') {
      return {
        byPriority: { ...DEFAULT_SLA_MATRIX.byPriority, ...(doc.value.byPriority || {}) },
        byCategory: { ...DEFAULT_SLA_MATRIX.byCategory, ...(doc.value.byCategory || {}) },
        escalationStepHours: { ...DEFAULT_SLA_MATRIX.escalationStepHours, ...(doc.value.escalationStepHours || {}) },
      };
    }
  } catch {
    // Fallback to defaults
  }
  return {
    byPriority: { ...DEFAULT_SLA_MATRIX.byPriority },
    byCategory: { ...DEFAULT_SLA_MATRIX.byCategory },
    escalationStepHours: { ...DEFAULT_SLA_MATRIX.escalationStepHours },
  };
}

export { SETTING_KEY as VALIDATION_SETTING_KEY, SLA_MATRIX_KEY };
