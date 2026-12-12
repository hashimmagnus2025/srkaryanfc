import mongoose from 'mongoose';
import { config } from './config.js';
import * as models from './models/index.js';

export async function connectDb(uri = config.MONGODB_URI) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  // make sure indexes exist (unique constraints are part of the business rules)
  await Promise.all(Object.values(models).filter((m) => m.syncIndexes).map((m) => m.init()));
}
export const disconnectDb = () => mongoose.disconnect();
