import type { HydratedDocument } from 'mongoose';
import type { UserRecord } from '../../types/backend';
type Account = HydratedDocument<UserRecord & { authSessions?: unknown[]; refreshToken?:string; mfa?:unknown; mfaEnabled?:boolean }>;
// backend/models/User.js - User Model
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  verifiedEmail: { type: String, lowercase: true, trim: true },
  emailVerifiedAt: Date,
  mfaEnabled: { type: Boolean, default: false },
  mfa: { type: mongoose.Schema.Types.Mixed, select: false },
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: 3
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true
  },
  password: {
    type: String,
    required: function(this: Account) {
      return !this.googleId && !this.githubId; // Only required if not using OAuth
    },
    minlength: 6
  },
  authSessions: {
    type: [{
      _id: false,
      sid: { type: String, required: true },
      digest: { type: String, required: true },
      expiresAt: { type: Date, required: true }
    }],
    select: false,
    default: undefined
  },
  // Kept only for migration of earlier installations.
  refreshToken: {
    type: String,
    index: true
  },
  googleId: {
    type: String,
    sparse: true,
    index: true
  },
  githubId: {
    type: String,
    sparse: true,
    index: true
  },
  authMethod: {
    type: String,
    enum: ['local', 'google', 'github'],
    default: 'local'
  },
  hasPassword: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

// Hash password before saving
userSchema.pre('save', async function(this: Account) {
  if (this.isModified('password') && this.password) {
    this.password = await bcrypt.hash(this.password, this.$locals.bcryptCost || 12);
  }
});

// Compare password method
userSchema.methods.comparePassword = async function(this: Account, candidatePassword: string) {
  if (!this.password) return false; // Can't login with password if none exists
  return bcrypt.compare(candidatePassword, this.password);
};

// Method to set password for OAuth users
userSchema.methods.setPassword = async function(this: Account, password: string) {
  this.password = password;
  this.hasPassword = true;
  this.refreshToken = undefined;
  this.authSessions = [];
  await this.save();
};

userSchema.statics.enrollPassword = async function(id: string, password: string, cost = 12) {
  const hash = await bcrypt.hash(password, cost);
  return this.updateOne(
    { _id: id, hasPassword: false },
    { $set: { password: hash, hasPassword: true }, $unset: { refreshToken: 1, authSessions: 1 } }
  );
};

// Method to check if user can use password login
userSchema.methods.canUsePasswordLogin = function(this: Account) {
  return this.hasPassword;
};

// Remove password from JSON output
userSchema.methods.toJSON = function(this: Account) {
  const user = this.toObject();
  delete user.password;
  delete user.mfa;
  delete user.refreshToken;
  delete user.authSessions;
  return user;
};

const User = mongoose.model('User', userSchema);

module.exports = User;
