import mongoose from 'mongoose';
const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', default: null },
    userName: { type: String, default: 'system' },
    role: { type: String, default: '' },
    branchId: { type: ObjectId, ref: 'Branch', default: null },
    action: { type: String, required: true }, // e.g. create, update, delete, login, void
    entity: { type: String, required: true },
    entityId: { type: String, default: '' },
    summary: { type: String, default: '' },
    changes: { type: mongoose.Schema.Types.Mixed, default: null },
    ip: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
schema.index({ branchId: 1, createdAt: -1 });
schema.index({ entity: 1, entityId: 1 });
schema.index({ createdAt: -1 });
export default mongoose.model('AuditLog', schema);
