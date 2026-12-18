import mongoose from 'mongoose';

const aiAnalysisSchema = new mongoose.Schema(
  {
    complaintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
      index: true,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    inputText: {
      type: String,
      default: '',
    },
    detectedLanguage: {
      type: String,
      enum: ['en', 'te', 'hi', 'unknown'],
      default: 'en',
    },
    suggestedCategory: {
      type: String,
      required: true,
    },
    suggestedPriority: {
      type: String,
      enum: ['Low', 'Medium', 'High', 'Critical'],
      default: 'Medium',
    },
    suggestedDepartmentCode: {
      type: String,
      default: 'ROADS',
    },
    suggestedDepartmentName: {
      type: String,
      default: 'Roads & Infrastructure Department',
    },
    generatedTitle: {
      type: String,
      default: '',
    },
    generatedDescription: {
      type: String,
      default: '',
    },
    confidenceScore: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.78,
    },
    explanation: {
      type: String,
      default: '',
    },
    potentialDuplicates: [
      {
        complaintObjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Complaint' },
        complaintCode: String,
        title: String,
        distanceMeters: Number,
        similarityScore: Number,
        status: String,
      },
    ],
    provider: {
      type: String,
      enum: ['gemini', 'civicfix_local_nlp'],
      default: 'civicfix_local_nlp',
    },
    isAdvisoryOnly: {
      type: Boolean,
      default: true,
    },
    userCorrectedCategory: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.model('AIAnalysis', aiAnalysisSchema);
