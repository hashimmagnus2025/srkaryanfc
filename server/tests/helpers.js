process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/srk_test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = './uploads-test';

const { connectDb, disconnectDb } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const mongoose = (await import('mongoose')).default;

export async function boot() {
  await connectDb();
  await mongoose.connection.dropDatabase();
  await connectDb();
  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  return { base, close: async () => { server.close(); await disconnectDb(); } };
}

export class Client {
  constructor(base) { this.base = base; this.cookie = ''; }
  async req(method, path, body, { raw = false } = {}) {
    const headers = {};
    if (this.cookie) headers.cookie = this.cookie;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(this.base + path, { method, headers, body: payload });
    const set = res.headers.getSetCookie?.() || [];
    for (const c of set) { const kv = c.split(';')[0]; if (kv.endsWith('=')) this.cookie = ''; else this.cookie = kv; }
    if (raw) return res;
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }
  get(p) { return this.req('GET', p); }
  post(p, b = {}) { return this.req('POST', p, b); }
  patch(p, b) { return this.req('PATCH', p, b); }
  del(p) { return this.req('DELETE', p); }
  async login(email, password) { const r = await this.post('/auth/login', { email, password }); if (r.status !== 200) throw new Error(`login failed ${r.status} ${JSON.stringify(r.data)}`); return r.data; }
}
