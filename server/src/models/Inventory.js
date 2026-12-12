import mongoose from 'mongoose';
import { ITEM_TYPES, TSHIRT_SIZES } from './constants.js';
const { ObjectId } = mongoose.Schema.Types;
const inventorySchema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    eventId: { type: ObjectId, ref: 'Event', required: true },
    itemType: { type: String, enum: ITEM_TYPES, required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    size: { type: String, enum: [...TSHIRT_SIZES, ''], default: '' }, // only for t-shirts
    vendorId: { type: ObjectId, ref: 'Vendor', default: null },
    unitCost: { type: Number, min: 0, default: 0 },
    ordered: { type: Number, min: 0, default: 0 },
    received: { type: Number, min: 0, default: 0 },
    distributed: { type: Number, min: 0, default: 0 },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true }
);
inventorySchema.virtual('remaining').get(function () { return this.received - this.distributed; });
inventorySchema.virtual('pendingReceipt').get(function () { return Math.max(0, this.ordered - this.received); });
inventorySchema.virtual('totalCost').get(function () { return +(this.ordered * this.unitCost).toFixed(2); });
inventorySchema.virtual('distributionStatus').get(function () {
  if (this.received === 0) return 'not_received';
  if (this.distributed === 0) return 'not_distributed';
  return this.distributed >= this.received ? 'fully_distributed' : 'partially_distributed';
});
inventorySchema.set('toJSON', { virtuals: true, transform: (_d, r) => { delete r.id; delete r.__v; return r; } });
inventorySchema.index({ eventId: 1, itemType: 1, name: 1, size: 1 }, { unique: true });
inventorySchema.index({ branchId: 1, eventId: 1 });
export default mongoose.model('Inventory', inventorySchema);
