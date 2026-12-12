import mongoose from 'mongoose';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from './constants.js';
const { ObjectId } = mongoose.Schema.Types;
const expenseSchema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    eventId: { type: ObjectId, ref: 'Event', required: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    quantity: { type: Number, required: true, min: 0.01, default: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    vendorId: { type: ObjectId, ref: 'Vendor', default: null },
    vendorName: { type: String, trim: true, maxlength: 120, default: '' },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'cash' },
    expenseDate: { type: Date, required: true, default: Date.now },
    receipt: { path: String, originalName: String, mimeType: String, size: Number },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    addedBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
expenseSchema.index({ branchId: 1, eventId: 1, expenseDate: -1 });
expenseSchema.index({ branchId: 1, category: 1 });
expenseSchema.index({ vendorId: 1 });
export default mongoose.model('Expense', expenseSchema);
