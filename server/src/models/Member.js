import mongoose from 'mongoose';
const { ObjectId } = mongoose.Schema.Types;
const memberSchema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    mobile: { type: String, required: true, trim: true },
    whatsapp: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { timestamps: true }
);
memberSchema.index({ branchId: 1, mobile: 1 }, { unique: true });
memberSchema.index({ branchId: 1, fullName: 1 });
export default mongoose.model('Member', memberSchema);
