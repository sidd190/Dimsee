// backend/models/User.js - User Model
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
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
    required: function() {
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
userSchema.pre('save', async function() {
  if (this.isModified('password') && this.password) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  if (!this.password) return false; // Can't login with password if none exists
  return bcrypt.compare(candidatePassword, this.password);
};

// Method to set password for OAuth users
userSchema.methods.setPassword = async function(password) {
  this.password = password;
  this.hasPassword = true;
  this.refreshToken = undefined;
  this.authSessions = [];
  await this.save();
};

userSchema.statics.enrollPassword = async function(id, password) {
  const hash = await bcrypt.hash(password, 10);
  return this.updateOne(
    { _id: id, hasPassword: false },
    { $set: { password: hash, hasPassword: true }, $unset: { refreshToken: 1, authSessions: 1 } }
  );
};

// Method to check if user can use password login
userSchema.methods.canUsePasswordLogin = function() {
  return this.hasPassword;
};

// Remove password from JSON output
userSchema.methods.toJSON = function() {
  const user = this.toObject();
  delete user.password;
  delete user.refreshToken;
  delete user.authSessions;
  return user;
};

const User = mongoose.model('User', userSchema);

module.exports = User;
