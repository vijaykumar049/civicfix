import mongoose from 'mongoose';

const communityVoteSchema = new mongoose.Schema(
  {
    complaintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    voteType: {
      type: String,
      enum: ['support', 'still_exists'],
      required: true,
    },
    comment: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
  },
  { timestamps: true }
);

// Prevent duplicate voting per user per complaint and voteType
communityVoteSchema.index({ complaintId: 1, userId: 1, voteType: 1 }, { unique: true });

export default mongoose.model('CommunityVote', communityVoteSchema);
