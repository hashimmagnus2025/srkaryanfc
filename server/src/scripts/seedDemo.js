// DEVELOPMENT / DEMO ONLY. Fills the database with sample branches, users, events, bookings, payments, expenses and stock.
// Refuses to run in production. Demo password is printed – never use these accounts in a real deployment.
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { Branch, User, Event, Package, Booking, Vendor, Expense, Inventory, InventoryTransaction, Member, Payment, Counter, Notification, AuditLog } from '../models/index.js';
import { createBooking, setBookingStatus } from '../services/bookingService.js';
import { recordPayment } from '../services/paymentService.js';
import { distribute } from '../services/inventoryService.js';

if (config.NODE_ENV === 'production') { console.error('seed:demo refuses to run when NODE_ENV=production'); process.exit(1); }
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo@12345';
await connectDb();
if (process.argv.includes('--reset')) {
  await Promise.all([Branch, User, Event, Package, Booking, Vendor, Expense, Inventory, InventoryTransaction, Member, Payment, Counter, Notification, AuditLog].map((m) => m.deleteMany({})));
  console.log('Existing data cleared.');
} else if (await Branch.exists({})) { console.error('Database is not empty. Re-run with --reset to wipe it (demo only).'); process.exit(1); }

const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
const mkUser = (name, email, role, branchId = null) => User.create({ name, email, role, branchId, passwordHash: hash });
const superAdmin = await mkUser('Super Admin', 'super@srkaryanfc.test', 'super_admin');

const NAMES = ['Aarav Patil', 'Rohan Deshmukh', 'Vikram Jadhav', 'Sahil Pawar', 'Imran Shaikh', 'Kunal More', 'Aditya Kale', 'Nikhil Shinde', 'Prathamesh Gaikwad', 'Omkar Bhosale', 'Rahul Chavan', 'Siddharth Kulkarni', 'Yash Thakur', 'Pranav Joshi', 'Tejas Salunke', 'Akash Wagh', 'Mayur Sonawane', 'Harsh Mehta', 'Farhan Khan', 'Sandeep Rathod'];
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

async function seedBranch({ name, city, code, slug, phone, startMobile, count }) {
  const branch = await Branch.create({ name, city, code, slug, contactNumber: phone, settings: { confirmationMode: 'on_full_payment', whatsappEnabled: false } });
  const admin = await mkUser(`${city} Admin`, `${slug.split('-').pop()}.admin@srkaryanfc.test`, 'branch_admin', branch._id);
  const evMgr = await mkUser(`${city} Event Manager`, `${slug.split('-').pop()}.events@srkaryanfc.test`, 'event_manager', branch._id);
  const fin = await mkUser(`${city} Finance`, `${slug.split('-').pop()}.finance@srkaryanfc.test`, 'finance_manager', branch._id);

  const event = await Event.create({
    branchId: branch._id, title: 'KING FDFS Celebration', slug: 'king-fdfs', eventType: 'fdfs', date: new Date(Date.now() + 20 * 86400000), venue: `${city} Multiplex, Screen 1`,
    description: 'First Day First Show celebration with the SRK Aryan FC family – cake, banners, music and a full house!', status: 'open', totalSlots: 120,
    bookingStart: new Date(Date.now() - 10 * 86400000), bookingEnd: new Date(Date.now() + 15 * 86400000),
  });
  const vip = await Package.create({ branchId: branch._id, eventId: event._id, name: 'KING VIP Combo', price: 449, sortOrder: 1, inclusions: [
    { label: 'Movie ticket', itemType: 'ticket' }, { label: 'KING FDFS T-shirt', itemType: 'tshirt' }, { label: 'Wristband', itemType: 'wristband' }, { label: 'Cake celebration' }, { label: 'KING banner celebration', itemType: 'banner' }] });
  const fan = await Package.create({ branchId: branch._id, eventId: event._id, name: 'KING Fan Combo', price: 249, sortOrder: 2, inclusions: [
    { label: 'Movie ticket', itemType: 'ticket' }, { label: 'Wristband', itemType: 'wristband' }, { label: 'Cake celebration' }, { label: 'KING banner celebration', itemType: 'banner' }] });

  const [printer, bakery] = await Vendor.create([{ branchId: branch._id, name: `${city} Print House`, phone: '9800000001', category: 'Printing' }, { branchId: branch._id, name: `${city} Cake Studio`, phone: '9800000002', category: 'Bakery' }]);

  // inventory
  const mkInv = (itemType, name, size, ordered, received, unitCost, vendorId) => Inventory.create({ branchId: branch._id, eventId: event._id, itemType, name, size, ordered, received, unitCost, vendorId });
  const stock = {};
  for (const s of SIZES) stock[s] = await mkInv('tshirt', 'KING FDFS T-shirt', s, 10, 10, 160, printer._id);
  await mkInv('wristband', 'KING Wristband', '', 130, 130, 12, printer._id);
  await mkInv('ticket', 'Movie ticket', '', 120, 100, 150, null);
  await mkInv('banner', 'KING banner', '', 2, 2, 1500, printer._id);

  const actor = admin;
  let made = 0;
  for (let i = 0; i < count; i++) {
    const pkg = i % 3 === 0 ? fan : vip;
    const b = await createBooking({
      branch, event, actor, source: i % 2 ? 'public' : 'admin',
      data: { packageId: pkg._id, fullName: NAMES[i % NAMES.length] + (i >= NAMES.length ? ` ${i}` : ''), mobile: String(startMobile + i), whatsapp: '', tshirtSize: pkg.hasTshirt ? rnd(SIZES) : undefined, paymentReference: i % 2 ? `UPI${100000 + i}` : '', bookingDate: new Date(Date.now() - (i % 12) * 86400000) },
    });
    const mode = i % 5;
    const when = new Date(Date.now() - (i % 12) * 86400000);
    if (mode <= 1) await recordPayment({ booking: b, actor: fin, amount: pkg.price, method: mode ? 'upi' : 'cash', transactionRef: mode ? `UPITXN${900000 + i}` : '', paymentDate: when }); // paid → auto-confirmed
    else if (mode === 2) await recordPayment({ booking: b, actor: fin, amount: 100, method: 'cash', paymentDate: when }); // partial
    else if (mode === 4 && i % 10 === 4) await setBookingStatus(await Booking.findById(b._id), 'cancelled', { reason: 'Member unavailable' });
    made++;
  }
  // a few distributions for confirmed bookings
  const confirmed = await Booking.find({ eventId: event._id, status: 'confirmed' }).limit(4);
  for (const b of confirmed) {
    await distribute({ booking: b, itemType: 'wristband', actor: evMgr });
    if (b.tshirtSize) await distribute({ booking: b, itemType: 'tshirt', actor: evMgr });
  }
  const exp = (title, category, quantity, unitPrice, vendor, days) => Expense.create({ branchId: branch._id, eventId: event._id, title, category, quantity, unitPrice, totalAmount: quantity * unitPrice, vendorId: vendor?._id, vendorName: vendor?.name || '', paymentMethod: 'upi', expenseDate: new Date(Date.now() - days * 86400000), addedBy: fin._id });
  await exp('T-shirt printing', 'tshirt_printing', 50, 160, printer, 8);
  await exp('Wristbands', 'wristband_printing', 130, 12, printer, 7);
  await exp('Banner printing', 'banner_printing', 2, 1500, printer, 6);
  await exp('Celebration cake', 'cake', 1, 2200, bakery, 2);
  await exp('Movie tickets (bulk)', 'movie_tickets', 100, 150, null, 5);
  await exp('Instagram promotion', 'marketing', 1, 1500, null, 9);
  return { branch, admin, made };
}

const nsk = await seedBranch({ name: 'SRK Aryan FC Nashik', city: 'Nashik', code: 'NSK', slug: 'srk-aryan-fc-nashik', phone: '9800011111', startMobile: 9100000000, count: 30 });
const hng = await seedBranch({ name: 'SRK Aryan FC Hingoli', city: 'Hingoli', code: 'HNG', slug: 'srk-aryan-fc-hingoli', phone: '9800022222', startMobile: 9200000000, count: 16 });
console.log(`Seeded ${nsk.made + hng.made} bookings.`);
console.log(`\nDemo logins (password: ${DEMO_PASSWORD})\n  super@srkaryanfc.test\n  nashik.admin@ / nashik.events@ / nashik.finance@srkaryanfc.test\n  hingoli.admin@ / hingoli.events@ / hingoli.finance@srkaryanfc.test`);
console.log(`\nPublic registration links:\n  /register/srk-aryan-fc-nashik/king-fdfs\n  /register/srk-aryan-fc-hingoli/king-fdfs`);
void superAdmin;
await disconnectDb();
