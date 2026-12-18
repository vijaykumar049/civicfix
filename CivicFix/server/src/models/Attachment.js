import mongoose from 'mongoose';

const attachmentSchema = new mongoose.Schema(
  {
    complaintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
      index: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    purpose: {
      type: String,
      enum: ['complaint_evidence', 'resolution_evidence', 'avatar', 'ai_preview'],
      default: 'complaint_evidence',
    },
    url: {
      type: String,
      required: true,
    },
    verifiedCategory: { type: String, default: '' },
    privacyProtected: { type: Boolean, default: false },
    publicId: {
      type: String,
      default: '',
    },
    storageProvider: {
      type: String,
      enum: ['cloudinary', 'local', 'demo_svg', 'gridfs'],
      default: 'local',
    },
    mimeType: {
      type: String,
      default: 'image/jpeg',
    },
    sizeBytes: {
      type: Number,
      default: 0,
    },
    exifStripped: {
      type: Boolean,
      default: true,
    },
    hasExifGeoTag: {
      type: Boolean,
      default: false,
    },
    captureMethod: {
      type: String,
      enum: ['getUserMedia', 'camera_input', 'legacy_upload', 'unknown'],
      default: 'unknown',
    },
    geoTag: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      accuracyMeters: { type: Number, default: null },
      capturedAt: { type: Date, default: null },
    },
    deviceInfo: {
      userAgent: { type: String, default: '' },
      platform: { type: String, default: '' },
      language: { type: String, default: '' },
      screenResolution: { type: String, default: '' },
    },
    sha256Hash: {
      type: String,
      default: '',
      index: true,
    },
    perceptualHash: {
      type: String,
      default: '',
      index: true,
    },
    imageQuality: {
      meanBrightness: { type: Number, default: null },
      blurVariance: { type: Number, default: null },
      isBlurry: { type: Boolean, default: false },
      isOverexposed: { type: Boolean, default: false },
      isDark: { type: Boolean, default: false },
      isStockCandidate: { type: Boolean, default: false },
      electronicScreenDetected: { type: Boolean, default: false },
      screenConfidence: { type: Number, default: 0 },
      screenReason: { type: String, default: '' },
      problemMatch: {
        matches: { type: Boolean, default: true },
        confidence: { type: Number, default: 0.75 },
        reason: { type: String, default: '' },
        provider: { type: String, default: 'heuristic' },
      },
    },
    authenticityScore: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.85,
    },
    verificationStatus: {
      type: String,
      enum: ['Authentic', 'Needs Review', 'Suspicious'],
      default: 'Authentic',
    },
    aiGeneratedLikelihood: {
      type: String,
      enum: ['Low', 'Medium', 'High'],
      default: 'Low',
    },
    detectedSoftware: {
      type: String,
      default: '',
    },
    isDuplicateImage: {
      type: Boolean,
      default: false,
    },
    verificationSignals: [{ type: String }],
  },
  { timestamps: true }
);

export default mongoose.model('Attachment', attachmentSchema);
