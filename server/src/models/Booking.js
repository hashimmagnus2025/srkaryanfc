import mongoose from 'mongoose';
import { BOOKING_STATUS, ITEM_TYPES, PAYMENT_STATUS, TSHIRT_SIZES } from './constants.js';
const { ObjectId } = mongoose.Schema.Types;

const bookingSchema = new mongoose.Schema(
  {
    bookingCode: { type: String, required: true, unique: true },
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    eventId: { type: ObjectId, ref: 'Event', required: true },
    memberId: { type: ObjectId, ref: 'Member', required: true, index: true },
    packageId: { type: ObjectId, ref: 'Package', required: true },
    packageName: { type: String, required: true }, // snapshot
    totalAmount: { type: Number, required: true, min: 0 }, // snapshot of price at booking time
    paidTotal: { type: Number, default: 0, min: 0 },
    refundedTotal: { type: Number, default: 0, min: 0 },
    paymentStatus: { type: String, enum: PAYMENT_STATUS, default: 'pending' },
    status: { type: String, enum: BOOKING_STATUS, default: 'pending' },
    fullName: { type: String, required: true, trim: true },
    mobile: { type: String, required: true },
    whatsapp: { type: String, default: '' },
    tshirtSize: { type: String, enum: [...TSHIRT_SIZES, ''], default: '' },
    bookingDate: { type: Date, default: Date.now },
    paymentReference: { type: String, trim: true, maxlength: 100, default: '' }, // reference *claimed* by member
    adminNotes: { type: String, trim: true, maxlength: 1000, default: '' },
    source: { type: String, enum: ['public', 'admin'], default: 'admin' },
    confirmedAt: Date,
    cancelledAt: Date,
    cancelReason: { type: String, default: '' },
    distributions: [{
      _id: false,
      itemType: { type: String, enum: ITEM_TYPES },
      inventoryId: ObjectId,
      transactionId: ObjectId,
      quantity: Number,
      label: String,
      at: Date,
      by: { type: ObjectId, ref: 'User' },
    }],
    createdBy: { type: ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
bookingSchema.virtual('outstanding').get(function () {
  return this.status === 'cancelled' ? 0 : Math.max(0, +(this.totalAmount - (this.paidTotal - this.refundedTotal)).toFixed(2));
});
bookingSchema.virtual('netPaid').get(function () { return +(this.paidTotal - this.refundedTotal).toFixed(2); });
bookingSchema.set('toJSON', { virtuals: true, transform: (_d, r) => { delete r.id; delete r.__v; return r; } });
bookingSchema.index({ branchId: 1, eventId: 1, status: 1 });
bookingSchema.index({ branchId: 1, createdAt: -1 });
bookingSchema.index({ eventId: 1, mobile: 1 });
bookingSchema.index({ branchId: 1, paymentStatus: 1 });
export default mongoose.model('Booking', bookingSchema);
