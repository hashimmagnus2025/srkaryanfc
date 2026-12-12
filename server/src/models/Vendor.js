import mongoose from 'mongoose';
const { ObjectId } = mongoose.Schema.Types;
const vendorSchema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, default: '' },
    category: { type: String, trim: true, maxlength: 60, default: '' },
    address: { type: String, trim: true, maxlength: 300, default: '' },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
vendorSchema.index({ branchId: 1, name: 1 });
export default mongoose.model('Vendor', vendorSchema);
