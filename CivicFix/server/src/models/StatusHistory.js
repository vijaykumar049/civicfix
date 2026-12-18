import mongoose from 'mongoose';

const statusHistorySchema = new mongoose.Schema(
  {
    complaintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      required: true,
      index: true,
    },
    fromStatus: {
      type: String,
      default: null,
    },
    toStatus: {
      type: String,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    changedByRole: {
      type: String,
      enum: ['citizen', 'officer', 'worker', 'admin', 'system'],
      required: true,
    },
    changedByName: {
      type: String,
      default: 'System',
    },
    note: {
      type: String,
      default: '',
    },
    evidenceImages: [{ type: String }],
  },
  { timestamps: true }
);

export default mongoose.model('StatusHistory', statusHistorySchema);
