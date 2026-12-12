import mongoose from 'mongoose';
import { NOTIFY_TYPES } from './constants.js';
const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    branchId: { type: ObjectId, ref: 'Branch', required: true },
    type: { type: String, enum: NOTIFY_TYPES, required: true },
    channel: { type: String, enum: ['in_app', 'whatsapp'], required: true },
    audience: { type: String, enum: ['staff', 'member'], required: true },
    recipient: { type: String, default: '' },
    message: { type: String, required: true },
    status: { type: String, enum: ['unread', 'read', 'queued', 'sent', 'failed', 'skipped'], default: 'queued' },
    error: { type: String, default: '' },
    bookingId: { type: ObjectId, ref: 'Booking', default: null },
    eventId: { type: ObjectId, ref: 'Event', default: null },
    readBy: [{ type: ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);
schema.index({ branchId: 1, createdAt: -1 });
schema.index({ channel: 1, status: 1 });
export default mongoose.model('Notification', schema);
