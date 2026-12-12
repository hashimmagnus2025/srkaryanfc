# SRK Aryan FC – Multi-Branch Event Management System

One MERN application that runs every SRK Aryan FC branch (Nashik, Hingoli and any future branch) for
**KING FDFS** and other fan-club events: public registration, packages, payments, expenses, inventory,
distribution, reports and audit trail.

* **Frontend** – React 19, Vite, Tailwind 4, React Router, React Hook Form, Axios, Recharts
* **Backend** – Node 20+, Express 4, MongoDB + Mongoose 8, zod, JWT (httpOnly cookie), Multer, Helmet, rate limits
* Docs: [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Risks](docs/RISKS.md) · [Deployment](docs/DEPLOYMENT.md)

## The logo
Put the official logo at **`client/public/brand/logo.png`**. The app shows it untouched (never redrawn or
recoloured). Until the file exists, a plain text wordmark is displayed.

## Quick start (development)
Requirements: Node 20+, MongoDB 6+ running locally (or an Atlas URI).

```bash
cd server && cp .env.example .env      # then set JWT_SECRET (see comment in the file)
npm install
npm run seed:demo                      # DEV ONLY: sample branches, users, events, bookings
npm run dev                            # API on :5000
```
```bash
cd client && npm install && npm run dev   # app on http://localhost:5173 (proxies /api to :5000)
```

Demo logins (password `Demo@12345`, created only by `seed:demo`):
`super@srkaryanfc.test`, `nashik.admin@…`, `nashik.events@…`, `nashik.finance@…`, and the same for `hingoli`.
Public pages: `/register/srk-aryan-fc-nashik/king-fdfs` and `/register/srk-aryan-fc-hingoli/king-fdfs`.

For a real deployment do **not** run the demo seed; create the first Super Admin with
`SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` in `.env` and `npm run seed:admin`, then create branches in the UI.

## Roles
| Role | Scope | Can |
|---|---|---|
| Super Admin | all branches | everything, branch comparison, create branches/users |
| Branch Admin | own branch | events, packages, bookings, payments, expenses, inventory, users (event/finance), branch rules, audit log |
| Event Manager | own branch | events, packages, members, bookings, inventory & distribution, operational reports |
| Finance Manager | own branch | payments, expenses, vendors, financial reports; read-only bookings/inventory |

All of it is enforced in `server/src/middleware/permissions.js` + `utils/scope.js` (not just hidden in the UI).

## Business rules worth knowing
* Public registrations start **Pending**. Branch rule `confirmationMode` decides when they become Confirmed:
  *manual*, *on first payment*, or *on full payment*. The public page never says "confirmed" before that.
* A booking's payment status is **derived** from recorded payments; it can't be edited directly, and
  over-payment is rejected atomically. Refunds and voids keep a full ledger.
* `Net Profit/Loss = actual received revenue − actual expenses`; expected revenue is reported separately.
  ("Current balance" and "Profit/Loss" are the same figure by this definition; the dashboard also shows a projection.)
* Package price changes never alter existing bookings (price is snapshotted).
* Duplicate rule & per-contact limit are configurable per branch (Settings → Branch rules).
* WhatsApp is optional and off by default; credentials only come from server env vars.

## Tests
```bash
cd server && npm test     # 31 integration tests against a real MongoDB (TEST_MONGODB_URI, default srk_test)
```
Covers branch isolation, RBAC, auth/lockout/reset, public registration, payment races, slot races, refunds/voids,
inventory guards, reports/exports and input hardening.
