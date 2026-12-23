import mongoose from 'mongoose';

const OrganizationMemberSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  role: {
    type: String,
    enum: ['member', 'admin', 'owner'],
    default: 'member',
    required: true
  },
  joinedAt: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const OrganizationSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  members: [OrganizationMemberSchema],
  invitations: {
    type: [{
      _id: false,
      email: { type: String, required: true },
      hash: { type: String, required: true },
      role: { type: String, enum: ['member', 'admin'], required: true },
      expiresAt: { type: Date, required: true }
    }],
    select: false,
    default: undefined
  }
}, { timestamps: true });

// Note: slug index is uniquely created by { unique: true } on field definition
OrganizationSchema.index({ 'members.userId': 1 });
OrganizationSchema.index({ 'invitations.hash': 1 }, { sparse: true });

type OrganizationRecord = mongoose.InferSchemaType<typeof OrganizationSchema>;
const Organization: mongoose.Model<OrganizationRecord> = (mongoose.models.Organization as mongoose.Model<OrganizationRecord> | undefined)
  || mongoose.model<OrganizationRecord>('Organization', OrganizationSchema);
export = Organization;
