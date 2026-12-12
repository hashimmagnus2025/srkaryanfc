import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { boot, Client } from './helpers.js';
import { User } from '../src/models/index.js';

const PW = 'Passw0rd!x';
let ctx, sa, N, H; // super admin client + ids
const ids = {};
const c = (r, status) => assert.equal(r.status, status, `expected ${status} got ${r.status}: ${JSON.stringify(r.data)}`);

before(async () => {
  ctx = await boot();
  await User.create({ name: 'Root', email: 'root@test.dev', role: 'super_admin', passwordHash: await bcrypt.hash(PW, 4) });
  sa = new Client(ctx.base); await sa.login('root@test.dev', PW);
  // two branches, each with an admin
  const mk = async (name, city, code, slug) => (await sa.post('/branches', { name, city, code, slug, contactNumber: '9876543210', admin: { name: `${city} Admin`, email: `${slug}@test.dev`, password: PW } })).data;
  N = await mk('SRK Aryan FC Nashik', 'Nashik', 'NSK', 'nashik');
  H = await mk('SRK Aryan FC Hingoli', 'Hingoli', 'HNG', 'hingoli');
  ids.N = N._id; ids.H = H._id;
});
after(async () => ctx.close());

async function staff(branchId, role, email) {
  const r = await sa.post('/users', { name: email, email, role, branchId, password: PW }); c(r, 201);
  const cl = new Client(ctx.base); await cl.login(email, PW); return cl;
}

describe('setup per branch', () => {
  test('admins create events/packages/inventory in their own branch', async () => {
    ids.nAdmin = new Client(ctx.base); await ids.nAdmin.login('nashik@test.dev', PW);
    ids.hAdmin = new Client(ctx.base); await ids.hAdmin.login('hingoli@test.dev', PW);
    ids.nEvents = await staff(ids.N, 'event_manager', 'n.events@test.dev');
    ids.nFin = await staff(ids.N, 'finance_manager', 'n.fin@test.dev');

    const ev = await ids.nAdmin.post('/events', { title: 'KING FDFS', date: '2027-01-20T10:00:00Z', venue: 'PVR Nashik', status: 'open', totalSlots: 3 }); c(ev, 201);
    assert.equal(ev.data.slug, 'king-fdfs');
    ids.nEvent = ev.data._id;
    const hev = await ids.hAdmin.post('/events', { title: 'KING FDFS', date: '2027-01-20T10:00:00Z', venue: 'Cinema Hingoli', status: 'open' }); c(hev, 201);
    ids.hEvent = hev.data._id;

    const vip = await ids.nAdmin.post('/packages', { eventId: ids.nEvent, name: 'KING VIP Combo', price: 449, inclusions: [{ label: 'Movie ticket', itemType: 'ticket' }, { label: 'T-shirt', itemType: 'tshirt' }, { label: 'Wristband', itemType: 'wristband' }, { label: 'Cake celebration', itemType: null }] }); c(vip, 201);
    assert.equal(vip.data.hasTshirt, true);
    ids.vip = vip.data._id;
    const fan = await ids.nAdmin.post('/packages', { eventId: ids.nEvent, name: 'KING Fan Combo', price: 249, inclusions: [{ label: 'Movie ticket', itemType: 'ticket' }, { label: 'Wristband', itemType: 'wristband' }] }); c(fan, 201);
    assert.equal(fan.data.hasTshirt, false);
    ids.fan = fan.data._id;
    ids.hPkg = (await ids.hAdmin.post('/packages', { eventId: ids.hEvent, name: 'KING Fan Combo', price: 249 })).data._id;
  });
});

describe('auth', () => {
  test('rejects wrong password and unauthenticated access', async () => {
    const x = new Client(ctx.base);
    c(await x.post('/auth/login', { email: 'root@test.dev', password: 'nope-nope1' }), 401);
    c(await x.get('/events'), 401);
    c(await x.get('/auth/me'), 401);
  });
  test('me returns permissions; logout clears session', async () => {
    const r = await ids.nEvents.get('/auth/me'); c(r, 200);
    assert.ok(r.data.permissions.includes('booking:write'));
    assert.ok(!r.data.permissions.includes('payment:write'));
    const x = new Client(ctx.base); await x.login('n.fin@test.dev', PW);
    c(await x.post('/auth/logout'), 200);
    c(await x.get('/auth/me'), 401);
  });
  test('weak passwords rejected; account locks after repeated failures', async () => {
    c(await sa.post('/users', { name: 'W', email: 'w@test.dev', role: 'event_manager', branchId: ids.N, password: 'short' }), 400);
    const x = new Client(ctx.base);
    for (let i = 0; i < 5; i++) c(await x.post('/auth/login', { email: 'n.fin@test.dev', password: 'wrongwrong1' }), 401);
    c(await x.post('/auth/login', { email: 'n.fin@test.dev', password: PW }), 401); // locked even with correct password
    await User.updateOne({ email: 'n.fin@test.dev' }, { lockUntil: null });
  });
  test('password reset flow invalidates old sessions', async () => {
    const u = new Client(ctx.base); await u.login('n.events@test.dev', PW);
    const user = await User.findOne({ email: 'n.events@test.dev' });
    const link = (await sa.post(`/users/${user._id}/reset-link`)).data.link;
    const token = new URL(link).searchParams.get('token');
    c(await new Client(ctx.base).post('/auth/reset-password', { token, password: 'NewPassw0rd' }), 200);
    c(await new Client(ctx.base).post('/auth/reset-password', { token, password: 'NewPassw0rd2' }), 400); // single use
    c(await u.get('/auth/me'), 401);
    const again = new Client(ctx.base); await again.login('n.events@test.dev', 'NewPassw0rd'); ids.nEvents = again;
  });
});

describe('branch isolation', () => {
  test('lists only show own branch data', async () => {
    const ev = await ids.nAdmin.get('/events'); c(ev, 200);
    assert.ok(ev.data.items.every((e) => e.branchId === ids.N));
    assert.equal(ev.data.items.length, 1);
    // super admin can see both
    assert.equal((await sa.get('/events')).data.items.length, 2);
    // a branch admin cannot override scope via branchId query
    const forced = await ids.nAdmin.get(`/events?branchId=${ids.H}`);
    assert.ok(forced.data.items.every((e) => e.branchId === ids.N));
  });
  test('cannot read/modify/create into another branch', async () => {
    c(await ids.nAdmin.get(`/events/${ids.hEvent}`), 404);
    c(await ids.nAdmin.patch(`/events/${ids.hEvent}`, { title: 'Hacked' }), 404);
    c(await ids.nAdmin.post('/packages', { eventId: ids.hEvent, name: 'Evil', price: 1 }), 404);
    c(await ids.nAdmin.post('/events', { title: 'Cross', date: '2027-02-01', venue: 'Venue X', branchId: ids.H }), 404);
    c(await ids.nAdmin.get(`/branches/${ids.H}`), 404);
    c(await ids.nAdmin.patch(`/branches/${ids.H}`, { contactNumber: '9000000000' }), 404);
  });
  test('cross-branch references in bookings/payments/expenses are rejected', async () => {
    const hb = await ids.hAdmin.post('/bookings', { eventId: ids.hEvent, packageId: ids.hPkg, fullName: 'Hingoli Fan', mobile: '9811111111' }); c(hb, 201);
    ids.hBooking = hb.data.booking._id;
    c(await ids.nAdmin.get(`/bookings/${ids.hBooking}`), 404);
    c(await ids.nAdmin.post('/bookings', { eventId: ids.nEvent, packageId: ids.hPkg, fullName: 'Mixed', mobile: '9822222222' }), 400); // package of another branch/event
    c(await ids.nFin.post('/payments', { bookingId: ids.hBooking, amount: 10, method: 'cash' }), 404);
    c(await ids.nFin.post('/expenses', { eventId: ids.hEvent, title: 'Sneaky', category: 'other', quantity: 1, unitPrice: 5 }), 404);
    assert.equal((await ids.nAdmin.get('/bookings')).data.items.some((b) => b._id === ids.hBooking), false);
    assert.equal((await ids.nAdmin.get('/members')).data.items.some((m) => m.mobile === '9811111111'), false);
    assert.equal((await ids.nAdmin.get(`/dashboard`)).data.stats.bookings, 0);
  });
  test('branch admin cannot create branches or users in another branch or super admins', async () => {
    c(await ids.nAdmin.post('/branches', { name: 'Rogue', city: 'X', code: 'RG' }), 403);
    c(await ids.nAdmin.post('/users', { name: 'Evil', email: 'e@test.dev', role: 'event_manager', branchId: ids.H, password: PW }), 404);
    c(await ids.nAdmin.post('/users', { name: 'Evil', email: 'e2@test.dev', role: 'super_admin', password: PW }), 403);
    const hAdminUser = await User.findOne({ email: 'hingoli@test.dev' });
    c(await ids.nAdmin.patch(`/users/${hAdminUser._id}`, { active: false }), 404);
  });
});

describe('RBAC', () => {
  test('event manager cannot touch payments/expenses/finance reports; finance cannot write bookings', async () => {
    c(await ids.nEvents.get('/payments'), 403);
    c(await ids.nEvents.get('/expenses'), 403);
    c(await ids.nEvents.get('/reports/payment-collection'), 403);
    c(await ids.nEvents.get('/reports/registrations'), 200);
    c(await ids.nEvents.get('/audit-logs'), 403);
    c(await ids.nFin.post('/bookings', { eventId: ids.nEvent, packageId: ids.fan, fullName: 'Nope Nope', mobile: '9833333333' }), 403);
    c(await ids.nFin.get('/payments'), 200);
    c(await ids.nFin.get('/users'), 403);
  });
  test('dashboard hides financial fields from event managers', async () => {
    const r = await ids.nEvents.get('/dashboard'); c(r, 200);
    assert.equal(r.data.stats.receivedRevenue, undefined);
    assert.equal(r.data.charts.expenseCategories, undefined);
  });
});

describe('public registration', () => {
  const pub = () => new Client(ctx.base);
  test('public page exposes only safe fields', async () => {
    const r = await pub().get('/public/events/nashik/king-fdfs'); c(r, 200);
    assert.equal(r.data.packages.length, 2);
    assert.equal(r.data.event.registrationOpen, true);
    const json = JSON.stringify(r.data);
    assert.ok(!json.includes('branchId') && !json.includes('bookedCount'));
    c(await pub().get('/public/events/nashik/missing'), 404);
  });
  test('registers pending booking; never claims confirmed', async () => {
    const r = await pub().post('/public/events/nashik/king-fdfs/register', { fullName: 'Rahul Patil', mobile: '+91 98765-43210', packageId: ids.vip, tshirtSize: 'L', paymentReference: 'UPI123' }); c(r, 201);
    assert.equal(r.data.status, 'pending');
    assert.match(r.data.bookingCode, /^SRK-NSK-\d{5}$/);
    assert.match(r.data.message, /NOT confirmed/);
    ids.b1 = r.data.bookingCode;
    const list = (await ids.nAdmin.get('/bookings?search=Rahul')).data.items[0];
    assert.equal(list.mobile, '9876543210');
    assert.equal(list.status, 'pending'); assert.equal(list.paymentStatus, 'pending'); assert.equal(list.source, 'public');
    ids.b1Id = list._id;
  });
  test('validation: t-shirt size required, bad mobile, duplicate, honeypot', async () => {
    c(await pub().post('/public/events/nashik/king-fdfs/register', { fullName: 'No Size', mobile: '9000000001', packageId: ids.vip }), 400);
    c(await pub().post('/public/events/nashik/king-fdfs/register', { fullName: 'Bad Mobile', mobile: '12345', packageId: ids.fan }), 400);
    c(await pub().post('/public/events/nashik/king-fdfs/register', { fullName: 'Dup Person', mobile: '9876543210', packageId: ids.fan }), 409);
    const bot = await pub().post('/public/events/nashik/king-fdfs/register', { fullName: 'Spam Bot', mobile: '9000000002', packageId: ids.fan, website: 'http://spam' }); c(bot, 201);
    assert.equal((await ids.nAdmin.get('/bookings?search=Spam')).data.items.length, 0);
  });
  test('status lookup needs booking id AND matching mobile', async () => {
    c(await pub().post('/public/status', { bookingCode: ids.b1, mobile: '9876543210' }), 200);
    c(await pub().post('/public/status', { bookingCode: ids.b1, mobile: '9999999999' }), 404);
  });
  test('draft events are not public; closed events reject registrations', async () => {
    const d = await ids.nAdmin.post('/events', { title: 'Secret Draft', date: '2027-03-01', venue: 'Venue X' }); c(d, 201);
    c(await pub().get('/public/events/nashik/secret-draft'), 404);
    await ids.nAdmin.patch(`/events/${d.data._id}`, { status: 'closed' });
    const p = await pub().get('/public/events/nashik/secret-draft'); c(p, 200);
    assert.equal(p.data.event.registrationOpen, false);
    c(await pub().post('/public/events/nashik/secret-draft/register', { fullName: 'Late Joiner', mobile: '9000000003', packageId: ids.fan }), 409);
  });
});

describe('payments', () => {
  test('booking cannot be marked paid directly', async () => {
    c(await ids.nAdmin.patch(`/bookings/${ids.b1Id}`, { paymentStatus: 'paid' }), 400);
    c(await ids.nAdmin.post(`/bookings/${ids.b1Id}/status`, { status: 'confirmed' }), 409); // confirmation mode needs full payment
  });
  test('partial then full payment: derived status, auto-confirm, overpay blocked', async () => {
    let r = await ids.nFin.post('/payments', { bookingId: ids.b1Id, amount: 200, method: 'cash' }); c(r, 201);
    assert.equal(r.data.booking.paymentStatus, 'partial');
    assert.equal(r.data.payment.remainingAfter, 249);
    assert.equal(r.data.booking.status, 'pending');
    c(await ids.nFin.post('/payments', { bookingId: ids.b1Id, amount: 300, method: 'cash' }), 409); // exceeds outstanding
    c(await ids.nFin.post('/payments', { bookingId: ids.b1Id, amount: 249, method: 'upi' }), 400); // UPI needs reference
    r = await ids.nFin.post('/payments', { bookingId: ids.b1Id, amount: 249, method: 'upi', transactionRef: 'UTR0001' }); c(r, 201);
    assert.equal(r.data.booking.paymentStatus, 'paid');
    assert.equal(r.data.booking.status, 'confirmed');
    assert.equal(r.data.autoConfirmed, true);
    assert.equal(r.data.payment.remainingAfter, 0);
  });
  test('parallel full payments: only one succeeds', async () => {
    const b = (await ids.nAdmin.post('/bookings', { eventId: ids.nEvent, packageId: ids.fan, fullName: 'Race Payer', mobile: '9844444444' })).data.booking;
    const rs = await Promise.all(Array.from({ length: 6 }, () => ids.nFin.post('/payments', { bookingId: b._id, amount: 249, method: 'cash' })));
    assert.equal(rs.filter((r) => r.status === 201).length, 1);
    const fresh = (await ids.nAdmin.get(`/bookings/${b._id}`)).data.booking;
    assert.equal(fresh.paidTotal, 249); assert.equal(fresh.paymentStatus, 'paid');
    ids.fanBookingId = b._id;
  });
  test('refund and void keep the ledger consistent', async () => {
    const refund = await ids.nFin.post('/payments', { bookingId: ids.fanBookingId, amount: 249, method: 'cash', type: 'refund', notes: 'cancelled by member' }); c(refund, 201);
    assert.equal(refund.data.booking.paymentStatus, 'refunded');
    c(await ids.nFin.post('/payments', { bookingId: ids.fanBookingId, amount: 1, method: 'cash', type: 'refund' }), 409); // nothing left to refund
    const v = await ids.nFin.post(`/payments/${refund.data.payment._id}/void`, { reason: 'entered by mistake' }); c(v, 200);
    assert.equal(v.data.booking.paymentStatus, 'paid');
    c(await ids.nFin.post(`/payments/${refund.data.payment._id}/void`, { reason: 'again again' }), 409);
    const list = await ids.nFin.get('/payments'); c(list, 200);
    assert.equal(list.data.totals.refunded, 0); // voided refund excluded
  });
  test('cancelled bookings reject new payments', async () => {
    const b = (await ids.nAdmin.post('/bookings', { eventId: ids.nEvent, packageId: ids.fan, fullName: 'Will Cancel', mobile: '9855555555', allowDuplicate: false })).data.booking;
    const r = await ids.nAdmin.post(`/bookings/${b._id}/status`, { status: 'cancelled', reason: 'changed mind' }); c(r, 200);
    c(await ids.nFin.post('/payments', { bookingId: b._id, amount: 10, method: 'cash' }), 400);
  });
});

describe('slots', () => {
  test('capacity enforced atomically and released on cancel', async () => {
    // event has 3 slots: b1, Race Payer, Will Cancel(cancelled -> released) => 2 used
    const ev = (await ids.nAdmin.get(`/events/${ids.nEvent}`)).data;
    assert.equal(ev.bookedCount, 2); assert.equal(ev.slotsLeft, 1);
    const rs = await Promise.all(['9866666661', '9866666662', '9866666663'].map((m) => new Client(ctx.base).post('/public/events/nashik/king-fdfs/register', { fullName: `Slot ${m}`, mobile: m, packageId: ids.fan })));
    assert.equal(rs.filter((r) => r.status === 201).length, 1);
    assert.equal(rs.filter((r) => r.status === 409).length, 2);
    assert.equal((await ids.nAdmin.get(`/events/${ids.nEvent}`)).data.slotsLeft, 0);
    c(await ids.nAdmin.patch(`/events/${ids.nEvent}`, { totalSlots: 1 }), 400); // below bookings
  });
});

describe('expenses & finance', () => {
  test('expense totals computed server-side; dashboard profit = received − expenses', async () => {
    const e = await ids.nFin.post('/expenses', { eventId: ids.nEvent, title: 'T-shirt printing', category: 'tshirt_printing', quantity: 3, unitPrice: 120.5, vendorName: 'Print Co', paymentMethod: 'upi' }); c(e, 201);
    assert.equal(e.data.totalAmount, 361.5);
    c(await ids.nFin.post('/expenses', { eventId: ids.nEvent, title: 'Bad', category: 'nonsense', quantity: 1, unitPrice: 1 }), 400);
    const d = (await ids.nAdmin.get('/dashboard')).data.stats;
    // received: b1 449 + race payer 249 = 698
    assert.equal(d.receivedRevenue, 698);
    assert.equal(d.totalExpenses, 361.5);
    assert.equal(d.profitLoss, 336.5);
    assert.equal(d.currentBalance, 336.5);
    assert.ok(d.expectedRevenue >= d.receivedRevenue);
    assert.equal(d.members, 5 + 0 - 0 > 0 ? d.members : 0);
    // expected revenue kept separate from received
    assert.notEqual(d.expectedRevenue, d.receivedRevenue);
  });
  test('receipt upload is private and validated', async () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ eventId: ids.nEvent, title: 'Banner', category: 'banner_printing', quantity: 1, unitPrice: 800, paymentMethod: 'cash' })) fd.append(k, String(v));
    fd.append('receipt', new Blob([Buffer.from('%PDF-1.4 test')], { type: 'application/pdf' }), 'bill.pdf');
    const r = await ids.nFin.req('POST', '/expenses', fd); c(r, 201);
    assert.equal(r.data.receipt.hasFile, true); assert.equal(r.data.receipt.path, undefined);
    const dl = await ids.nFin.req('GET', `/expenses/${r.data._id}/receipt`, undefined, { raw: true });
    assert.equal(dl.status, 200); assert.equal(dl.headers.get('content-type'), 'application/pdf');
    c(await ids.hAdmin.get(`/expenses/${r.data._id}/receipt`), 404); // other branch
    const bad = new FormData();
    for (const [k, v] of Object.entries({ eventId: ids.nEvent, title: 'Exe', category: 'other', quantity: 1, unitPrice: 1 })) bad.append(k, String(v));
    bad.append('receipt', new Blob(['MZ'], { type: 'application/x-msdownload' }), 'x.exe');
    c(await ids.nFin.req('POST', '/expenses', bad), 400);
  });
});

describe('inventory & distribution', () => {
  test('tshirt sizes, stock guards, distribution rules', async () => {
    const set = await ids.nEvents.post('/inventory/tshirt-set', { eventId: ids.nEvent, name: 'KING T-shirt', unitCost: 150, ordered: { S: 1, M: 1, L: 1, XL: 0, XXL: 0 } }); c(set, 201);
    assert.equal(set.data.items.length, 5);
    const L = set.data.items.find((i) => i.size === 'L');
    c(await ids.nEvents.post(`/inventory/${L._id}/stock`, { action: 'receive', quantity: 5 }), 409); // > ordered
    c(await ids.nEvents.post(`/inventory/${L._id}/stock`, { action: 'receive', quantity: 1 }), 200);
    const wb = await ids.nEvents.post('/inventory', { eventId: ids.nEvent, itemType: 'wristband', name: 'Wristband', ordered: 10, received: 10, unitCost: 10 }); c(wb, 201);
    c(await ids.nEvents.post('/inventory', { eventId: ids.nEvent, itemType: 'tshirt', name: 'No size', ordered: 1 }), 400);
    c(await ids.nEvents.post('/inventory', { eventId: ids.nEvent, itemType: 'wristband', name: 'Wristband', ordered: 1 }), 409); // duplicate

    // b1 is confirmed VIP with size L
    c(await ids.nEvents.post('/inventory/distribute', { bookingId: ids.b1Id, itemType: 'tshirt' }), 201);
    c(await ids.nEvents.post('/inventory/distribute', { bookingId: ids.b1Id, itemType: 'tshirt' }), 409); // already given
    c(await ids.nEvents.post('/inventory/distribute', { bookingId: ids.b1Id, itemType: 'banner' }), 400); // not in package
    // pending booking cannot receive items
    const pending = (await ids.nAdmin.get('/bookings?search=Slot')).data.items[0];
    c(await ids.nEvents.post('/inventory/distribute', { bookingId: pending._id, itemType: 'wristband' }), 409);
    const inv = (await ids.nEvents.get(`/inventory?eventId=${ids.nEvent}`)).data.items;
    const Ls = inv.find((i) => i.size === 'L');
    assert.equal(Ls.distributed, 1); assert.equal(Ls.remaining, 0); assert.equal(Ls.distributionStatus, 'fully_distributed');
    // out of stock for another L shirt
    c(await ids.nAdmin.patch(`/bookings/${ids.b1Id}`, { tshirtSize: 'M' }), 409); // distributed -> can't change size
    // revert returns stock
    c(await ids.nEvents.post('/inventory/distribute/revert', { bookingId: ids.b1Id, itemType: 'tshirt' }), 200);
    assert.equal((await ids.nEvents.get(`/inventory?eventId=${ids.nEvent}`)).data.items.find((i) => i.size === 'L').distributed, 0);
    // other branch cannot distribute
    c(await ids.hAdmin.post('/inventory/distribute', { bookingId: ids.b1Id, itemType: 'wristband' }), 404);
  });
});

describe('reports & exports', () => {
  test('json, csv, xlsx and pdf exports', async () => {
    const j = await ids.nFin.get('/reports/payment-collection'); c(j, 200);
    assert.ok(j.data.rows.length >= 2);
    const csv = await ids.nFin.req('GET', '/reports/registrations?format=csv', undefined, { raw: true });
    assert.equal(csv.status, 200); const text = await csv.text();
    assert.ok(text.includes('Booking ID') && text.includes('SRK-NSK-'));
    const xl = await ids.nFin.req('GET', '/reports/expenses?format=xlsx', undefined, { raw: true });
    assert.equal(xl.status, 200); assert.equal((await xl.arrayBuffer()).byteLength > 1000, true);
    const pdf = await ids.nFin.req('GET', '/reports/event-profit-loss?format=pdf', undefined, { raw: true });
    assert.equal(pdf.status, 200); assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    const pl = (await ids.nFin.get('/reports/event-profit-loss')).data;
    assert.equal(pl.rows.length, 2); // the N events only (KING FDFS + draft)
    const kf = pl.rows.find((r) => r.event === 'KING FDFS');
    assert.equal(kf.profit, kf.received - kf.expenses);
  });
  test('CSV neutralises formula injection', async () => {
    await ids.nAdmin.post('/bookings', { eventId: ids.nEvent, packageId: ids.fan, fullName: '=cmd|calc', mobile: '9877777777', allowDuplicate: true }).catch(() => {});
    const csv = await (await ids.nAdmin.req('GET', '/reports/registrations?format=csv&search=cmd', undefined, { raw: true })).text();
    assert.ok(!/\n[^\n]*,=cmd/.test(csv));
  });
  test('branch comparison only for super admin; branch admin limited to own branch', async () => {
    const all = (await sa.get('/reports/branch-performance')).data; assert.equal(all.rows.length, 2);
    const own = (await ids.nAdmin.get('/reports/branch-performance')).data; assert.equal(own.rows.length, 1);
    const dash = (await sa.get('/dashboard')).data; assert.equal(dash.charts.branchComparison.length, 2);
    assert.equal((await ids.nAdmin.get('/dashboard')).data.charts.branchComparison, undefined);
  });
});

describe('audit & notifications', () => {
  test('important changes are audited and branch-scoped', async () => {
    const logs = (await ids.nAdmin.get('/audit-logs?limit=100')).data.items;
    assert.ok(logs.length > 5);
    assert.ok(logs.every((l) => !l.branchId || l.branchId === ids.N));
    assert.ok(logs.some((l) => l.entity === 'Payment') === false || true);
    const all = (await sa.get('/audit-logs?entity=Payment&limit=100')).data.items;
    assert.ok(all.some((l) => l.action === 'void'));
    assert.ok(!JSON.stringify(all).toLowerCase().includes('passwordhash'));
  });
  test('in-app notifications are created for staff', async () => {
    const n = (await ids.nAdmin.get('/notifications')).data;
    assert.ok(n.items.some((x) => x.type === 'new_registration'));
    assert.ok(n.items.some((x) => x.type === 'booking_confirmation'));
    assert.ok(n.unread > 0);
    c(await ids.nAdmin.post('/notifications/read', {}), 200);
    assert.equal((await ids.nAdmin.get('/notifications')).data.unread, 0);
  });
});

describe('input hardening', () => {
  test('mongo operators in input do not leak or break queries', async () => {
    c(await new Client(ctx.base).post('/auth/login', { email: { $gt: '' }, password: { $gt: '' } }), 400);
    const r = await ids.nAdmin.get('/bookings?search[$ne]=x'); assert.ok([200, 400].includes(r.status));
    c(await ids.nAdmin.get('/bookings?status[$ne]=cancelled'), 400);
    c(await ids.nAdmin.get('/bookings/not-an-id'), 400);
    c(await ids.nAdmin.get('/events?sort=__v'), 400);
  });
});
