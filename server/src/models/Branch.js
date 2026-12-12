import mongoose from 'mongoose';
import { CONFIRMATION_MODES, DUPLICATE_RULES, NOTIFY_TYPES } from './constants.js';

const notify = Object.fromEntries(NOTIFY_TYPES.map((t) => [t, { type: Boolean, default: true }]));

const branchSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, minlength: 2, maxlength: 5 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    contactNumber: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    logo: { type: String, default: '' }, // public media path (optional)
    active: { type: Boolean, default: true },
    settings: {
      duplicateRule: { type: String, enum: DUPLICATE_RULES, default: 'mobile' },
      maxBookingsPerContact: { type: Number, min: 1, max: 50, default: 1 },
      confirmationMode: { type: String, enum: CONFIRMATION_MODES, default: 'on_full_payment' },
      whatsappEnabled: { type: Boolean, default: false },
      notify,
    },
  },
  { timestamps: true }
);
export default mongoose.model('Branch', branchSchema);
