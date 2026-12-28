import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['citizen', 'officer', 'worker', 'admin'],
      default: 'citizen',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: 'Vijayawada',
    },
    wardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ward',
      default: null,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    workerType: {
      type: String,
      default: 'General Field Technician',
      trim: true,
    },
    preferredLanguage: {
      type: String,
      default: 'en',
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: '',
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    googleSub: {
      type: String,
      default: '',
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isVerified: {
      type: Boolean,
      default: true,
    },
    isDemoAccount: {
      type: Boolean,
      default: false,
    },
    reputationScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 80,
    },
    reputationStats: {
      totalSubmitted: { type: Number, default: 0 },
      approvedCount: { type: Number, default: 0 },
      rejectedCount: { type: Number, default: 0 },
      fakeFlaggedCount: { type: Number, default: 0 },
      verifiedResolutionCount: { type: Number, default: 0 },
    },
    // Keep recovery data out of user queries, including admin lists.
    passwordReset: {
      type: new mongoose.Schema({
        requestedAt: Date, expiresAt: Date, codeHash: String, attempts: Number, tokenHash: String,
      }, { _id: false }),
      select: false,
    },
    sessionVersion: { type: Number, default: 0 },
    mustChangePassword: { type: Boolean, default: false },
    passwordChangedAt: { type: Date, default: null },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: 'admin' }, name: 'only_one_admin' });
userSchema.index({ role: 1, departmentId: 1 });
userSchema.index({ city: 1, wardId: 1 });

// Revoke pending codes on ordinary or administrative credential changes.
userSchema.pre('save', function clearRecovery() {
  if (!this.isNew && ['passwordHash', 'email', 'role', 'isActive'].some(field => this.isModified(field))) {
    this.passwordReset = undefined;
    this.markModified('passwordReset');
  }
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

userSchema.statics.hashPassword = async function hashPassword(plainPassword) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(plainPassword, salt);
};

export default mongoose.model('User', userSchema);
