import mongoose from 'mongoose';
const schema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } });
export const nextSeq = async (key) => (await mongoose.model('Counter').findByIdAndUpdate(key, { $inc: { seq: 1 } }, { new: true, upsert: true })).seq;
export default mongoose.model('Counter', schema);
