import mongoose from 'mongoose';
import { EVENT_STATUS, EVENT_TYPES } from './constants.js';
const { ObjectId } = mongoose.Schema.Types;

const eventSchema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    eventType: { type: String, enum: EVENT_TYPES, default: 'fdfs' },
    date: { type: Date, required: true },
    venue: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 4000, default: '' },
    poster: { type: String, default: '' }, // public media path
    bookingStart: { type: Date, default: null },
    bookingEnd: { type: Date, default: null },
    totalSlots: { type: Number, min: 0, default: 0 }, // 0 = unlimited
    bookedCount: { type: Number, min: 0, default: 0 },
    status: { type: String, enum: EVENT_STATUS, default: 'draft' },
  },
  { timestamps: true }
);
eventSchema.index({ branchId: 1, slug: 1 }, { unique: true });
eventSchema.index({ branchId: 1, date: -1 });
export default mongoose.model('Event', eventSchema);
