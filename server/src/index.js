import { config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { bootstrapAdmin } from './bootstrapAdmin.js';

await connectDb();
await bootstrapAdmin();
const app = createApp();
const server = app.listen(config.PORT, () => console.log(`SRK Aryan FC API listening on :${config.PORT} (${config.NODE_ENV})`));
const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
