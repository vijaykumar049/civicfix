import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: [
        'complaint_submitted',
        'status_updated',
        'worker_assigned',
        'resolution_uploaded',
        'citizen_verified',
        'escalation',
        'system',
      ],
      default: 'system',
    },
    complaintRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
    },
    complaintCode: {
      type: String,
      default: '',
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    channel: {
      type: String,
      enum: ['in_app', 'email_simulated', 'socket'],
      default: 'in_app',
    },
    language: {
      type: String,
      default: 'en',
    },
    localized: {
      type: Map,
      of: new mongoose.Schema(
        {
          title: { type: String },
          message: { type: String },
        },
        { _id: false }
      ),
      default: undefined,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
