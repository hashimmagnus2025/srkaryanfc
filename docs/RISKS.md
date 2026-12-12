# Dependencies & risks

| Risk | Mitigation |
|---|---|
| **Official logo not supplied** | UI loads `client/public/brand/logo.png`; if absent a plain text wordmark shows. The logo is never redrawn or altered (`object-fit: contain`). |
| Double-booking / over-selling slots | Atomic slot counter; duplicate rule configurable per branch |
| Over-payment / double-click payments | Atomic guard on booking net paid; UI disables submit while pending |
| Cross-branch data leaks | Server-side scoping on every query; references verified; covered by integration tests |
| Public form abuse (spam, enumeration) | Rate limit, honeypot field, minimal response, status lookup requires booking ID **and** mobile |
| WhatsApp credentials / provider policies | Env-only credentials, optional, disabled by default; failures never block bookings |
| File upload abuse | MIME/size whitelist, random names, private receipts served via auth |
| Mongo standalone has no transactions | Atomic single-doc guards + compensation (see DATABASE.md) |
| Indian mobile numbers only | Validation is `^[6-9]\d{9}$` after stripping `+91`; change `utils/phone.js` for other countries |
| JWT in cookie (CSRF) | `SameSite=Lax`, JSON-only API, same-origin deployment, no state change on GET |
| Data loss | Backup script + docs; audit log is append-only from the app |
