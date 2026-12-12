import mongoose from 'mongoose';
import { PAYMENT_METHODS, PAYMENT_STATUS } from './constants.js';
const { ObjectId } = mongoose.Schema.Types;
const paymentSchema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    eventId: { type: ObjectId, ref: 'Event', required: true },
    bookingId: { type: ObjectId, ref: 'Booking', required: true, index: true },
    bookingCode: { type: String, required: true },
    memberId: { type: ObjectId, ref: 'Member', required: true },
    memberName: { type: String, required: true },
    type: { type: String, enum: ['payment', 'refund'], default: 'payment' },
    packageAmount: { type: Number, required: true }, // booking total at the time
    amount: { type: Number, required: true, min: 0.01 },
    remainingAfter: { type: Number, required: true }, // outstanding after this transaction
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    transactionRef: { type: String, trim: true, maxlength: 100, default: '' },
    paymentDate: { type: Date, required: true, default: Date.now },
    status: { type: String, enum: PAYMENT_STATUS, required: true }, // booking payment status after this txn
    receivedBy: { type: ObjectId, ref: 'User', required: true },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    voided: { type: Boolean, default: false },
    voidReason: { type: String, default: '' },
    voidedBy: { type: ObjectId, ref: 'User' },
    voidedAt: Date,
  },
  { timestamps: true }
);
paymentSchema.index({ branchId: 1, paymentDate: -1 });
paymentSchema.index({ eventId: 1, voided: 1 });
export default mongoose.model('Payment', paymentSchema);
