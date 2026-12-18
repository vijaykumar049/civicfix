import mongoose from 'mongoose';

export const COMPLAINT_CATEGORIES = [
  'Potholes',
  'Damaged roads',
  'Garbage accumulation',
  'Drainage blockages',
  'Water leakage',
  'Water supply problems',
  'Damaged streetlights',
  'Public sanitation',
  'Damaged footpaths',
  'Public infrastructure damage',
  'Other civic issues',
];

export const COMPLAINT_STATUSES = [
  'Submitted',
  'Under Review',
  'Approved',
  'Verified',
  'Assigned',
  'In Progress',
  'Pending Verification',
  'Resolved',
  'Citizen Verified',
  'Reopened',
  'Rejected',
];

export const COMPLAINT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical', 'Emergency'];

const complaintSchema = new mongoose.Schema(
  {
    complaintId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    citizenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    language: {
      type: String,
      default: 'en',
      trim: true,
    },
    voiceMetadata: {
      hasVoiceRecording: { type: Boolean, default: false },
      audioUrl: { type: String, default: '' },
      audioMimeType: { type: String, default: '' },
      durationSeconds: { type: Number, default: null },
      originalLanguage: { type: String, default: 'en' },
      originalText: { type: String, default: '' },
      translatedEnglishText: { type: String, default: '' },
      translatedTitle: { type: String, default: '' },
      translationProvider: { type: String, default: '' },
    },
    category: {
      type: String,
      enum: COMPLAINT_CATEGORIES,
      required: true,
      index: true,
    },
    images: [
      {
        url: { type: String, required: true },
        caption: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
        attachmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attachment', default: null },
        captureMethod: { type: String, default: 'unknown' },
        hasExifGeoTag: { type: Boolean, default: false },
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
      },
    ],
    submissionMetadata: {
      source: { type: String, enum: ['live_camera', 'api', 'demo'], default: 'api' },
      consentAccepted: { type: Boolean, default: false },
      consentTimestamp: { type: Date, default: null },
      submitLocation: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        accuracyMeters: { type: Number, default: null },
        capturedAt: { type: Date, default: null },
      },
      captureLocations: [
        {
          photoIndex: { type: Number, default: 0 },
          lat: { type: Number, default: null },
          lng: { type: Number, default: null },
          accuracyMeters: { type: Number, default: null },
          capturedAt: { type: Date, default: null },
          captureMethod: { type: String, default: 'unknown' },
        },
      ],
      capturedPlace: {
        address: { type: String, default: '' },
        area: { type: String, default: '' },
        nearestLandmark: { type: String, default: '' },
        wardName: { type: String, default: '' },
        village: { type: String, default: '' },
        mandal: { type: String, default: '' },
        city: { type: String, default: '' },
        district: { type: String, default: '' },
        state: { type: String, default: '' },
        postcode: { type: String, default: '' },
        summary: { type: String, default: '' },
        source: { type: String, default: '' },
      },
      deviceInfo: {
        userAgent: { type: String, default: '' },
        platform: { type: String, default: '' },
        language: { type: String, default: '' },
        screenResolution: { type: String, default: '' },
      },
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
      },
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      default: 'Vijayawada',
      index: true,
    },
    village: {
      type: String,
      default: '',
      trim: true,
    },
    mandal: {
      type: String,
      default: '',
      trim: true,
    },
    district: {
      type: String,
      default: 'NTR',
      index: true,
    },
    state: {
      type: String,
      default: '',
      trim: true,
    },
    wardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ward',
      default: null,
      index: true,
    },
    wardName: {
      type: String,
      default: 'Ward 1 - Central',
    },
    isResidentialPrivacyProtected: {
      type: Boolean,
      default: false,
    },
    priority: {
      type: String,
      enum: COMPLAINT_PRIORITIES,
      default: 'Medium',
      index: true,
    },
    status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      default: 'Submitted',
      index: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true,
    },
    assignedOfficerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedWorkerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    requiredWorkerType: {
      type: String,
      default: '',
      trim: true,
    },
    officerVerification: {
      status: {
        type: String,
        enum: ['Pending', 'Approved', 'Verified', 'Rejected'],
        default: 'Pending',
      },
      requiredWorkerType: { type: String, default: '' },
      rejectionReason: { type: String, default: '' },
      note: { type: String, default: '' },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
    },
    completionVerification: {
      status: {
        type: String,
        enum: ['Pending', 'Approved', 'Rework Requested'],
        default: 'Pending',
      },
      note: { type: String, default: '' },
      reworkCount: { type: Number, default: 0 },
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      verifiedAt: { type: Date, default: null },
    },
    aiConfidenceScore: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.78,
    },
    imageVerification: {
      authenticityScore: { type: Number, min: 0, max: 1, default: 0.88 },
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
      isDuplicateImage: { type: Boolean, default: false },
      duplicateComplaintCodes: [{ type: String }],
      detectedSoftware: { type: String, default: '' },
      hasCameraExif: { type: Boolean, default: false },
      signals: [{ type: String }],
      explanation: { type: String, default: '' },
      officerReviewStatus: {
        type: String,
        enum: ['Pending', 'Approved Authentic', 'Flagged Fake'],
        default: 'Pending',
      },
      officerReviewNote: { type: String, default: '' },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
    },
    validationResult: {
      trustScore: { type: Number, min: 0, max: 100, default: 85 },
      status: {
        type: String,
        enum: ['AUTO_APPROVED', 'NEEDS_MANUAL_REVIEW', 'REJECTED', 'MANUALLY_APPROVED', 'MORE_INFO_REQUESTED'],
        default: 'AUTO_APPROVED',
        index: true,
      },
      checks: [
        {
          name: { type: String, required: true },
          passed: { type: Boolean, required: true },
          confidence: { type: Number, min: 0, max: 1, default: 1 },
          details: { type: String, default: '' },
          severity: { type: String, enum: ['info', 'soft', 'hard'], default: 'soft' },
        },
      ],
      reasons: [{ type: String }],
      friendlyExplanation: { type: String, default: '' },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      reviewerNote: { type: String, default: '' },
      appeal: {
        status: {
          type: String,
          enum: ['None', 'Pending', 'Reviewed'],
          default: 'None',
        },
        reason: { type: String, default: '' },
        submittedAt: { type: Date, default: null },
        evidenceUrls: [{ type: String }],
      },
    },
    aiAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AIAnalysis',
      default: null,
    },
    aiAdvisoryAccepted: {
      type: Boolean,
      default: true,
    },
    duplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
    },
    mergedInto: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
      index: true,
    },
    mergedDuplicates: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Complaint',
      },
    ],
    supporters: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    isDuplicateFlagged: {
      type: Boolean,
      default: false,
    },
    fakeDetection: {
      fakeProbability: { type: Number, min: 0, max: 1, default: 0 },
      isFlaggedFake: { type: Boolean, default: false },
      reasons: [{ type: String }],
      signals: [
        {
          name: { type: String },
          score: { type: Number },
          details: { type: String },
        },
      ],
    },
    priorityAnalysis: {
      aiSuggestedPriority: { type: String, default: 'Medium' },
      isEmergency: { type: Boolean, default: false },
      reasoning: { type: String, default: '' },
      signals: [{ type: String }],
      overriddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      overrideReason: { type: String, default: '' },
      overriddenAt: { type: Date, default: null },
    },
    resolutionDeadline: {
      type: Date,
      default: null,
      index: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolutionImages: [
      {
        url: { type: String, required: true },
        caption: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
        attachmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attachment', default: null },
        captureMethod: { type: String, default: 'unknown' },
        hasExifGeoTag: { type: Boolean, default: false },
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
      },
    ],
    resolutionNotes: {
      type: String,
      default: '',
    },
    resolutionVerification: {
      status: {
        type: String,
        enum: ['Pending', 'VERIFIED', 'NEEDS_REVIEW', 'FAILED'],
        default: 'Pending',
      },
      locationMatch: { type: Boolean, default: true },
      distanceMeters: { type: Number, default: null },
      visualFixed: { type: Boolean, default: true },
      confidence: { type: Number, min: 0, max: 1, default: 0.85 },
      reason: { type: String, default: '' },
      provider: { type: String, default: 'heuristic' },
      verifiedAt: { type: Date, default: null },
    },
    citizenVerification: {
      status: {
        type: String,
        enum: ['Pending', 'Verified', 'Disputed'],
        default: 'Pending',
      },
      verifiedAt: { type: Date, default: null },
      comment: { type: String, default: '' },
      reopenedCount: { type: Number, default: 0 },
    },
    statusHistory: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StatusHistory',
      },
    ],
    supportCount: {
      type: Number,
      default: 1,
    },
    stillExistsConfirmations: {
      type: Number,
      default: 0,
    },
    escalated: {
      type: Boolean,
      default: false,
    },
    escalatedAt: {
      type: Date,
      default: null,
    },
    escalationLevel: {
      type: Number,
      default: 0,
    },
    escalationLevelName: {
      type: String,
      enum: ['None', 'Officer', 'Senior Officer', 'Department Head', 'Higher Authority'],
      default: 'None',
    },
    nextEscalationAt: {
      type: Date,
      default: null,
    },
    escalationHistory: [
      {
        level: { type: Number, required: true },
        levelName: { type: String, required: true },
        escalatedAt: { type: Date, default: Date.now },
        reason: { type: String, default: '' },
        previousPriority: { type: String, default: '' },
        newPriority: { type: String, default: '' },
        notifiedRoles: [{ type: String }],
      },
    ],
    isDemoData: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

complaintSchema.index({ location: '2dsphere' });
// One complaint per uploaded photo, even when two submit requests race.
complaintSchema.index({ 'images.attachmentId': 1 }, { unique: true, partialFilterExpression: { 'images.attachmentId': { $type: 'objectId' } } });
complaintSchema.index({ status: 1, priority: 1, createdAt: -1 });
complaintSchema.index({ category: 1, city: 1, wardName: 1 });
complaintSchema.index(
  { title: 'text', description: 'text', address: 'text' },
  { language_override: 'textIndexLanguage' }
);

export default mongoose.model('Complaint', complaintSchema);
