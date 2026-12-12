# Database design (MongoDB / Mongoose)

All collections have `createdAt/updatedAt`. `b` = indexed by `branchId`.

| Collection | Key fields | Important indexes |
|---|---|---|
| **branches** | name, slug, code (booking-ID prefix), city, contactNumber, logo, active, `settings{duplicateRule, maxBookingsPerContact, confirmationMode, whatsappEnabled, notify{…}}` | `slug` unique, `code` unique |
| **users** | name, email, passwordHash, role, `branchId`, active, tokenVersion, failedLogins, lockUntil, resetTokenHash/Expiry | `email` unique |
| **events** | `branchId`, title, slug, eventType, date, venue, description, poster, bookingStart/End, totalSlots (0 = unlimited), bookedCount, status | `(branchId, slug)` unique, `(branchId, date)` |
| **packages** | `branchId`, `eventId`, name, price, inclusions[{label,itemType}], hasTshirt, active, sortOrder | `(eventId, active)` |
| **members** | `branchId`, fullName, mobile, whatsapp, notes | `(branchId, mobile)` unique |
| **bookings** | bookingCode, `branchId`, `eventId`, `memberId`, `packageId`, package snapshot, totalAmount, paidTotal, refundedTotal, paymentStatus, status, tshirtSize, fullName/mobile/whatsapp snapshot, paymentReference, adminNotes, source, distributions[] | `bookingCode` unique, `(branchId,eventId,status)`, `(eventId,mobile)` |
| **payments** | `branchId`, `eventId`, `bookingId`, `memberId`, type (payment/refund), amount, packageAmount, remainingAfter, method, transactionRef, paymentDate, status, receivedBy, voided | `(branchId,paymentDate)`, `bookingId` |
| **expenses** | `branchId`, `eventId`, title, category, quantity, unitPrice, totalAmount, `vendorId`, vendorName, method, expenseDate, receipt{}, notes, addedBy | `(branchId,eventId,expenseDate)` |
| **vendors** | `branchId`, name, phone, category, notes, active | `(branchId,name)` |
| **inventories** | `branchId`, `eventId`, itemType, name, size, vendorId, unitCost, ordered, received, distributed | unique `(eventId,itemType,name,size)` |
| **inventorytransactions** | `branchId`, `eventId`, `inventoryId`, type, quantity, `bookingId`, performedBy | `(inventoryId,createdAt)` |
| **notifications** | `branchId`, type, channel, audience, recipient, message, status, error, bookingId, readBy | `(branchId,createdAt)` |
| **auditlogs** | userId, userName, role, `branchId`, action, entity, entityId, summary, changes, ip | `(branchId,createdAt)`, `(entity,entityId)` |
| **counters** | `_id` = `booking:<branchId>`, seq (atomic `$inc`) | – |

## Atomicity without transactions
The app runs on a standalone `mongod` too (no replica set required). Race-prone steps use single-document
atomic updates with guards:
* slot reservation – `findOneAndUpdate({bookedCount < totalSlots}, {$inc})`
* payments – `updateOne({net + amount <= total}, {$inc})` before the payment row is written (rolled back on error)
* inventory – `distributed + qty <= received` guard on every distribution

## Backup strategy
`npm run backup` (server) wraps `mongodump --gzip` into `backups/<timestamp>` and prunes old dumps.
Schedule it daily with cron/systemd, copy dumps off-host, and back up `server/uploads/` too. For MongoDB
Atlas enable continuous cloud backups instead. Restore: `mongorestore --gzip --archive=<file>`.
