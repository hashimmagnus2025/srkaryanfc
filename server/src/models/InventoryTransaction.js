import mongoose from 'mongoose';
const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    eventId: { type: ObjectId, ref: 'Event', required: true },
    inventoryId: { type: ObjectId, ref: 'Inventory', required: true },
    type: { type: String, enum: ['order', 'receive', 'distribute', 'return', 'adjust'], required: true },
    quantity: { type: Number, required: true },
    bookingId: { type: ObjectId, ref: 'Booking', default: null },
    memberId: { type: ObjectId, ref: 'Member', default: null },
    note: { type: String, trim: true, maxlength: 300, default: '' },
    reversed: { type: Boolean, default: false },
    performedBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
schema.index({ inventoryId: 1, createdAt: -1 });
schema.index({ bookingId: 1 });
export default mongoose.model('InventoryTransaction', schema);
