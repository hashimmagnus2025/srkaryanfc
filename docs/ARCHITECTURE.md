# SRK Aryan FC – Event Management System: Architecture

## Overview
One codebase, one database, many branches. Every business record carries a `branchId`
(and `eventId` where applicable). Branches are rows in the `branches` collection – no branch
name is hard-coded anywhere in the code.

```
client/  React 19 + Vite + Tailwind 4 SPA (react-router, react-hook-form, axios, recharts)
server/  Node 20+ / Express 4 / Mongoose 8 / MongoDB   (REST JSON API under /api)
docs/    architecture, database, risks, setup & deployment
```

In production the Express server also serves the built SPA (`client/dist`), so the app is
single-origin: cookies are `SameSite=Lax`, no CORS is needed, CSRF exposure is minimal.

## Layers (server)
| Layer | Responsibility |
|---|---|
| `routes/*` | HTTP, zod validation, permission check (`requirePerm`), branch scoping, audit call |
| `services/*` | Business rules: booking creation, payments, inventory, reports, dashboard, notifications |
| `models/*` | Mongoose schemas + indexes |
| `middleware/*` | auth (JWT in httpOnly cookie), RBAC, validation, uploads, rate limits, errors |

## Security model
* **Auth** – bcrypt (cost 12) password hashes; JWT in an `httpOnly`, `SameSite=Lax` (`Secure` in prod)
  cookie. `tokenVersion` on the user invalidates all tokens on password change/reset/deactivation.
  Account lockout after 5 failed logins (15 min) plus IP rate limit on `/auth/*`.
* **RBAC** – a single permission map (`middleware/permissions.js`) maps `resource:action` → roles.
  Routes call `requirePerm('payment:write')`. The same map is sent to the client only to hide UI.
* **Branch isolation** – non-super users are *forced* to their own `branchId` by `utils/scope.js`
  (query filter for lists, `docScope` for by-id loads → 404 for foreign records). Child references
  (event, package, vendor, inventory, booking) are verified to be in the same branch before use.
* **Validation** – every body/query/param is parsed with zod; unknown keys are stripped, so
  Mongo operator injection (`{"$gt":""}`) cannot reach a query. Regexes are escaped.
* **Files** – Multer, MIME + size whitelist, random file names. Receipts live in a private folder
  and are only served through an authenticated, branch-checked route. Posters/logos are public.
* **Transport/headers** – Helmet (CSP), compression, rate limits (global, auth, public registration).
* **Audit** – every create/update/delete of important entities and every login/password event writes
  an `AuditLog` row with actor, role, branch, IP and before/after diff.

## Money rules
* `Net Profit/Loss = actual received revenue − actual expenses`.
* *Expected revenue* (sum of booking totals, non-cancelled) is reported **separately** from
  *received revenue* (payments − refunds, non-voided).
* A booking's `paymentStatus` is **derived** from recorded payments only; it can never be set
  directly. Payments are validated atomically so a booking cannot be over-paid or over-refunded.
* Package price is snapshotted on the booking, so later price edits don't change old bookings.

## Booking lifecycle
`public form / admin` → **pending** → (configured confirmation process) → **confirmed** | **cancelled**.
Branch setting `confirmationMode`: `manual` · `on_first_payment` · `on_full_payment`.
The public page always says "received – awaiting confirmation" until status is really confirmed.

## Multi-branch comparison
Super Admin dashboard/reports aggregate across branches (`branchId` filter optional);
a Branch Admin's scope is pinned to their branch by the server.

## Phases (as implemented)
1. Architecture, models, auth, branches · 2. Dashboard, RBAC · 3. Events, members, bookings ·
4. Payments, expenses · 5. Inventory, vendors, distribution · 6. Reports, exports, notifications ·
7. Security hardening, tests, docs.
