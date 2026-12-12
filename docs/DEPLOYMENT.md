# Deployment

## Option A – single Node service (simplest)
1. Provision MongoDB (MongoDB Atlas free/shared tier is fine) and note the URI.
2. On the server (Node 20+):
   ```bash
   git clone <repo> && cd srkaryanfc
   (cd client && npm ci && npm run build)         # creates client/dist
   cd server && npm ci --omit=dev
   cp .env.example .env                           # fill in the values below
   npm run seed:admin                             # creates the first Super Admin
   NODE_ENV=production npm start
   ```
3. Required `.env` for production:
   | Variable | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | your Atlas/self-hosted URI (with user + password) |
   | `JWT_SECRET` | 48+ random bytes (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
   | `CLIENT_URL` | the public https URL, e.g. `https://events.example.com` (used in reset links) |
   | `COOKIE_SECURE` | `true` (HTTPS only) |
   | `TRUST_PROXY` | `true` when behind nginx/Render/Railway so rate limits use the real client IP |
   | `UPLOAD_DIR` | a **persistent** disk path (receipts, posters, logos live here) |
   | `SMTP_*` | optional – enables password-reset emails |
   | `WHATSAPP_*` | optional – see below |
   The server serves the built SPA itself, so there is one origin, one domain and no CORS.
4. Put it behind HTTPS (nginx/Caddy/your PaaS) and keep it running with systemd/pm2:
   ```ini
   # /etc/systemd/system/srk.service
   [Service]
   WorkingDirectory=/opt/srkaryanfc/server
   ExecStart=/usr/bin/node src/index.js
   Environment=NODE_ENV=production
   EnvironmentFile=/opt/srkaryanfc/server/.env
   Restart=always
   ```

## Option B – Docker-less PaaS
Render/Railway/Fly: build command `cd client && npm ci && npm run build && cd ../server && npm ci`, start command
`cd server && npm start`, attach a persistent volume at `UPLOAD_DIR`, set the env vars above.

## WhatsApp (optional)
Set `WHATSAPP_PROVIDER` to `cloud_api` (Meta WhatsApp Cloud API: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TOKEN`) or
`webhook` (any gateway accepting `{ "to": "91XXXXXXXXXX", "message": "…" }`; `WHATSAPP_WEBHOOK_URL`,
optional `WHATSAPP_WEBHOOK_TOKEN`). Then enable it per branch in **Settings → Branch rules**. Failures never block bookings;
every message is logged (sent / failed / skipped) in the Notifications collection. Note: Meta only allows free-form text inside the
24-hour customer-service window – for production-scale outreach register message templates and adapt `services/whatsapp.js`.

## Backups
* Database: `npm run backup` in `server/` (needs MongoDB Database Tools) → `backups/*.archive.gz`, keeps the last 14.
  Schedule daily: `0 2 * * * cd /opt/srkaryanfc/server && npm run backup`. Copy dumps off the machine.
  Atlas users: enable Cloud Backup instead.
* Files: back up `UPLOAD_DIR` (receipts are financial records).
* Restore: `mongorestore --gzip --archive=<file> --nsInclude='<db>.*'`.

## Security checklist before going live
- [ ] `JWT_SECRET` is unique and secret; `.env` is not committed
- [ ] HTTPS on, `COOKIE_SECURE=true`, `TRUST_PROXY` matches your proxy
- [ ] Demo seed was **not** run (or the DB was wiped); change/disable any seeded accounts
- [ ] MongoDB is not exposed publicly (bind to localhost/VPC or Atlas IP allow-list)
- [ ] Backups scheduled and a restore has been tested
- [ ] Logo placed at `client/public/brand/logo.png` **before** `npm run build`

## Render (one service for frontend + backend)
`render.yaml` in the repo root defines it. Steps: MongoDB Atlas (user + password, Network Access → allow `0.0.0.0/0`
because Render has no fixed IPs) → Render "New → Blueprint" → pick this repo → fill `MONGODB_URI` and `CLIENT_URL`.
Then create the first admin **from your own computer** (works on every plan):
```bash
cd server && npm ci
MONGODB_URI="<atlas uri>" JWT_SECRET="any-32+-chars-placeholder-xxxxxxxxxxxx" SEED_ADMIN_EMAIL="you@example.com" SEED_ADMIN_PASSWORD="Strong#Pass1" npm run seed:admin
```
Free-tier caveat: Render's free web service has no persistent disk, so uploaded receipts/posters/logos disappear on every
redeploy/restart (the rest of the data is safe in Atlas). Use the `starter` plan with the disk, or leave uploads unused.

### First admin without a computer (Render)
Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (8+ chars, letters + numbers) in the service environment and redeploy.
On boot the server creates a Super Admin **only if none exists** (it never overwrites accounts). After logging in,
delete `SEED_ADMIN_PASSWORD` from the environment.
