import mongoose from 'mongoose';
import { ITEM_TYPES } from './constants.js';
const { ObjectId } = mongoose.Schema.Types;

const packageSchema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true, index: true },
    eventId: { type: ObjectId, ref: 'Event', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    price: { type: Number, required: true, min: 0 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    // itemType links an inclusion to tracked inventory (null = not tracked, e.g. cake celebration)
    inclusions: [{ _id: false, label: { type: String, required: true, trim: true, maxlength: 100 }, itemType: { type: String, enum: [...ITEM_TYPES, null], default: null } }],
    hasTshirt: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);
packageSchema.pre('save', function (next) {
  this.hasTshirt = this.inclusions.some((i) => i.itemType === 'tshirt');
  next();
});
packageSchema.index({ eventId: 1, active: 1 });
export default mongoose.model('Package', packageSchema);
