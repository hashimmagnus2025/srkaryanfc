import { Booking, Branch, Event, Expense, Inventory, Payment, User, Vendor } from '../models/index.js';
import { branchFilter } from '../utils/scope.js';
import { dayRange, oid } from '../utils/helpers.js';
import { badRequest } from '../utils/ApiError.js';
import { financeBy } from './finance.js';
import { buildBookingFilter } from './bookingQuery.js';

const col = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
const sum = (rows, k) => Math.round(rows.reduce((a, r) => a + (Number(r[k]) || 0), 0) * 100) / 100;
const label = (v) => (v ? String(v).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '');

async function maps(rows, { branch = true, event = true } = {}) {
  const [b, e] = await Promise.all([
    branch ? Branch.find({ _id: { $in: [...new Set(rows.map((r) => String(r.branchId)).filter((x) => x !== 'undefined'))] } }).select('name') : [],
    event ? Event.find({ _id: { $in: [...new Set(rows.map((r) => String(r.eventId)).filter((x) => x !== 'undefined'))] } }).select('title') : [],
  ]);
  return { branch: new Map(b.map((x) => [String(x._id), x.name])), event: new Map(e.map((x) => [String(x._id), x.title])) };
}

const base = (req, q) => {
  const m = { ...branchFilter(req) };
  if (q.eventId) m.eventId = oid(q.eventId);
  return m;
};

export const REPORTS = {
  registrations: {
    title: 'Member Registration Report', perm: 'report:ops',
    async build(req, q) {
      const rows = await Booking.find(buildBookingFilter(req, q)).sort({ bookingDate: -1, _id: -1 }).limit(20000);
      const m = await maps(rows);
      const data = rows.map((b) => ({
        bookingCode: b.bookingCode, bookingDate: b.bookingDate, branch: m.branch.get(String(b.branchId)), event: m.event.get(String(b.eventId)),
        fullName: b.fullName, mobile: b.mobile, whatsapp: b.whatsapp, packageName: b.packageName, tshirtSize: b.tshirtSize,
        totalAmount: b.totalAmount, netPaid: b.netPaid, outstanding: b.outstanding,
        status: label(b.status), paymentStatus: label(b.paymentStatus), paymentReference: b.paymentReference, source: label(b.source), adminNotes: b.adminNotes,
      }));
      return {
        columns: [col('bookingCode', 'Booking ID'), col('bookingDate', 'Date', 'date'), col('branch', 'Branch', 'text', { pdf: false }), col('event', 'Event', 'text', { pdf: false }), col('fullName', 'Name', 'text', { wide: true }), col('mobile', 'Mobile'), col('whatsapp', 'WhatsApp', 'text', { pdf: false }),
          col('packageName', 'Package', 'text', { wide: true }), col('tshirtSize', 'Size'), col('totalAmount', 'Amount', 'money'), col('netPaid', 'Paid', 'money'), col('outstanding', 'Due', 'money'),
          col('status', 'Status'), col('paymentStatus', 'Payment'), col('paymentReference', 'Pay. Ref', 'text', { pdf: false }), col('source', 'Source', 'text', { pdf: false }), col('adminNotes', 'Notes', 'text', { pdf: false })],
        rows: data,
        summary: [{ label: 'Total bookings', value: data.length, type: 'number' }, { label: 'Total amount', value: sum(data, 'totalAmount'), type: 'money' }, { label: 'Total paid', value: sum(data, 'netPaid'), type: 'money' }],
      };
    },
  },

  'package-bookings': {
    title: 'Package-wise Booking Report', perm: 'report:ops',
    async build(req, q) {
      const g = await Booking.aggregate([
        { $match: { ...base(req, q), ...(dayRange(q.from, q.to) ? { bookingDate: dayRange(q.from, q.to) } : {}) } },
        { $group: {
          _id: { b: '$branchId', e: '$eventId', p: '$packageName' },
          active: { $sum: { $cond: [{ $ne: ['$status', 'cancelled'] }, 1, 0] } },
          confirmed: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          expected: { $sum: { $cond: [{ $ne: ['$status', 'cancelled'] }, '$totalAmount', 0] } },
          received: { $sum: { $subtract: ['$paidTotal', '$refundedTotal'] } } } },
        { $sort: { '_id.b': 1, '_id.e': 1, active: -1 } },
      ]);
      const m = await maps(g.map((x) => ({ branchId: x._id.b, eventId: x._id.e })));
      const rows = g.map((x) => ({ branch: m.branch.get(String(x._id.b)), event: m.event.get(String(x._id.e)), packageName: x._id.p, active: x.active, confirmed: x.confirmed, cancelled: x.cancelled, expected: x.expected, received: x.received, pending: Math.max(0, x.expected - x.received) }));
      return {
        columns: [col('branch', 'Branch'), col('event', 'Event', 'text', { wide: true }), col('packageName', 'Package', 'text', { wide: true }), col('active', 'Bookings', 'number'), col('confirmed', 'Confirmed', 'number'), col('cancelled', 'Cancelled', 'number'), col('expected', 'Expected', 'money'), col('received', 'Received', 'money'), col('pending', 'Pending', 'money')],
        rows, summary: [{ label: 'Total bookings (non-cancelled)', value: sum(rows, 'active'), type: 'number' }, { label: 'Expected revenue', value: sum(rows, 'expected'), type: 'money' }],
      };
    },
  },

  'payment-collection': {
    title: 'Payment Collection Report', perm: 'report:finance',
    async build(req, q) {
      const f = { ...base(req, q), voided: false };
      const r = dayRange(q.from, q.to); if (r) f.paymentDate = r;
      if (q.method) f.method = q.method;
      const pays = await Payment.find(f).sort({ paymentDate: -1, _id: -1 }).limit(20000);
      const [m, users] = await Promise.all([maps(pays), User.find({ _id: { $in: [...new Set(pays.map((p) => String(p.receivedBy)))] } }).select('name')]);
      const um = new Map(users.map((u) => [String(u._id), u.name]));
      const rows = pays.map((p) => ({ paymentDate: p.paymentDate, bookingCode: p.bookingCode, memberName: p.memberName, branch: m.branch.get(String(p.branchId)), event: m.event.get(String(p.eventId)), type: label(p.type), packageAmount: p.packageAmount, amount: p.type === 'refund' ? -p.amount : p.amount, remainingAfter: p.remainingAfter, method: label(p.method), transactionRef: p.transactionRef, status: label(p.status), receivedBy: um.get(String(p.receivedBy)) }));
      return {
        columns: [col('paymentDate', 'Date', 'date'), col('bookingCode', 'Booking ID'), col('memberName', 'Member', 'text', { wide: true }), col('branch', 'Branch', 'text', { pdf: false }), col('event', 'Event', 'text', { pdf: false }), col('type', 'Type'), col('packageAmount', 'Package', 'money'), col('amount', 'Amount', 'money'), col('remainingAfter', 'Remaining', 'money'), col('method', 'Method'), col('transactionRef', 'Reference'), col('status', 'Status'), col('receivedBy', 'Received by')],
        rows, summary: [{ label: 'Net collected', value: sum(rows, 'amount'), type: 'money' }, { label: 'Transactions', value: rows.length, type: 'number' }],
      };
    },
  },

  'pending-payments': {
    title: 'Pending Payment Report', perm: 'report:finance',
    async build(req, q) {
      const f = buildBookingFilter(req, { ...q, status: undefined, paymentStatus: undefined });
      f.status = { $ne: 'cancelled' };
      f.$expr = { $gt: [{ $subtract: ['$totalAmount', { $subtract: ['$paidTotal', '$refundedTotal'] }] }, 0.001] };
      const bk = await Booking.find(f).sort({ bookingDate: 1 }).limit(20000);
      const m = await maps(bk);
      const rows = bk.map((b) => ({ bookingCode: b.bookingCode, fullName: b.fullName, mobile: b.mobile, whatsapp: b.whatsapp || b.mobile, branch: m.branch.get(String(b.branchId)), event: m.event.get(String(b.eventId)), packageName: b.packageName, totalAmount: b.totalAmount, netPaid: b.netPaid, outstanding: b.outstanding, paymentStatus: label(b.paymentStatus), status: label(b.status), bookingDate: b.bookingDate }));
      return {
        columns: [col('bookingCode', 'Booking ID'), col('fullName', 'Name', 'text', { wide: true }), col('mobile', 'Mobile'), col('whatsapp', 'WhatsApp', 'text', { pdf: false }), col('branch', 'Branch', 'text', { pdf: false }), col('event', 'Event', 'text', { pdf: false }), col('packageName', 'Package', 'text', { wide: true }), col('totalAmount', 'Amount', 'money'), col('netPaid', 'Paid', 'money'), col('outstanding', 'Due', 'money'), col('paymentStatus', 'Payment'), col('status', 'Booking'), col('bookingDate', 'Booked', 'date')],
        rows, summary: [{ label: 'Total outstanding', value: sum(rows, 'outstanding'), type: 'money' }, { label: 'Members with dues', value: rows.length, type: 'number' }],
      };
    },
  },

  expenses: {
    title: 'Expense Report', perm: 'report:finance',
    async build(req, q) {
      const f = base(req, q);
      const r = dayRange(q.from, q.to); if (r) f.expenseDate = r;
      if (q.category) f.category = q.category;
      const ex = await Expense.find(f).sort({ expenseDate: -1 }).limit(20000);
      const [m, users] = await Promise.all([maps(ex), User.find({ _id: { $in: ex.map((e) => e.addedBy) } }).select('name')]);
      const um = new Map(users.map((u) => [String(u._id), u.name]));
      const rows = ex.map((e) => ({ expenseDate: e.expenseDate, title: e.title, category: label(e.category), branch: m.branch.get(String(e.branchId)), event: m.event.get(String(e.eventId)), quantity: e.quantity, unitPrice: e.unitPrice, totalAmount: e.totalAmount, vendorName: e.vendorName, paymentMethod: label(e.paymentMethod), addedBy: um.get(String(e.addedBy)), notes: e.notes }));
      const byCat = {};
      ex.forEach((e) => (byCat[label(e.category)] = (byCat[label(e.category)] || 0) + e.totalAmount));
      return {
        columns: [col('expenseDate', 'Date', 'date'), col('title', 'Title', 'text', { wide: true }), col('category', 'Category'), col('branch', 'Branch', 'text', { pdf: false }), col('event', 'Event', 'text', { pdf: false }), col('quantity', 'Qty', 'number'), col('unitPrice', 'Unit price', 'money'), col('totalAmount', 'Total', 'money'), col('vendorName', 'Vendor'), col('paymentMethod', 'Method'), col('addedBy', 'Added by', 'text', { pdf: false }), col('notes', 'Notes', 'text', { pdf: false })],
        rows, summary: [{ label: 'Total expenses', value: sum(rows, 'totalAmount'), type: 'money' }, ...Object.entries(byCat).map(([k, v]) => ({ label: `  ${k}`, value: Math.round(v * 100) / 100, type: 'money' }))],
      };
    },
  },

  'vendor-expenses': {
    title: 'Vendor Expense Report', perm: 'report:finance',
    async build(req, q) {
      const f = base(req, q);
      const r = dayRange(q.from, q.to); if (r) f.expenseDate = r;
      const g = await Expense.aggregate([{ $match: f }, { $group: { _id: { b: '$branchId', v: '$vendorId', n: '$vendorName' }, count: { $sum: 1 }, total: { $sum: '$totalAmount' }, last: { $max: '$expenseDate' }, cats: { $addToSet: '$category' } } }, { $sort: { total: -1 } }]);
      const vendors = await Vendor.find({ _id: { $in: g.map((x) => x._id.v).filter(Boolean) } }).select('name phone');
      const vm = new Map(vendors.map((v) => [String(v._id), v]));
      const m = await maps(g.map((x) => ({ branchId: x._id.b })), { event: false });
      const rows = g.map((x) => { const v = vm.get(String(x._id.v)); return { vendor: v?.name || x._id.n || '(No vendor)', phone: v?.phone || '', branch: m.branch.get(String(x._id.b)), count: x.count, categories: x.cats.map(label).join(', '), total: x.total, last: x.last }; });
      return {
        columns: [col('vendor', 'Vendor', 'text', { wide: true }), col('phone', 'Phone'), col('branch', 'Branch'), col('count', 'Expenses', 'number'), col('categories', 'Categories', 'text', { wide: true }), col('total', 'Total paid', 'money'), col('last', 'Last expense', 'date')],
        rows, summary: [{ label: 'Total vendor spend', value: sum(rows, 'total'), type: 'money' }],
      };
    },
  },

  inventory: {
    title: 'Inventory Report', perm: 'report:ops',
    async build(req, q) {
      const items = await Inventory.find(base(req, q)).sort({ eventId: 1, itemType: 1, name: 1, size: 1 });
      const [m, vendors] = await Promise.all([maps(items), Vendor.find({ _id: { $in: items.map((i) => i.vendorId).filter(Boolean) } }).select('name')]);
      const vm = new Map(vendors.map((v) => [String(v._id), v.name]));
      const rows = items.map((i) => ({ branch: m.branch.get(String(i.branchId)), event: m.event.get(String(i.eventId)), itemType: label(i.itemType), name: i.name + (i.size ? ` (${i.size})` : ''), vendor: vm.get(String(i.vendorId)) || '', ordered: i.ordered, received: i.received, distributed: i.distributed, remaining: i.remaining, unitCost: i.unitCost, totalCost: i.totalCost, status: label(i.distributionStatus) }));
      return {
        columns: [col('branch', 'Branch', 'text', { pdf: false }), col('event', 'Event', 'text', { wide: true }), col('itemType', 'Type'), col('name', 'Item', 'text', { wide: true }), col('vendor', 'Vendor'), col('ordered', 'Ordered', 'number'), col('received', 'Received', 'number'), col('distributed', 'Distributed', 'number'), col('remaining', 'Remaining', 'number'), col('unitCost', 'Unit cost', 'money'), col('totalCost', 'Total cost', 'money'), col('status', 'Status')],
        rows, summary: [{ label: 'Total inventory cost', value: sum(rows, 'totalCost'), type: 'money' }],
      };
    },
  },

  'branch-performance': {
    title: 'Branch-wise Performance Report', perm: 'report:finance',
    async build(req, q) {
      const bf = branchFilter(req);
      const [fin, branches, events] = await Promise.all([
        financeBy({ ...(q.eventId ? { eventId: oid(q.eventId) } : {}), ...bf }, 'branchId'),
        Branch.find(bf.branchId ? { _id: bf.branchId } : {}).sort({ name: 1 }),
        Event.aggregate([{ $match: bf }, { $group: { _id: '$branchId', n: { $sum: 1 } } }]),
      ]);
      const em = new Map(events.map((e) => [String(e._id), e.n]));
      const rows = branches.map((b) => { const f = fin.get(String(b._id)) || { bookings: 0, expected: 0, received: 0, pending: 0, expenses: 0, profit: 0 }; return { branch: b.name, city: b.city, events: em.get(String(b._id)) || 0, bookings: f.bookings, expected: f.expected, received: f.received, pending: f.pending, expenses: f.expenses, profit: f.profit }; });
      return {
        columns: [col('branch', 'Branch', 'text', { wide: true }), col('city', 'City'), col('events', 'Events', 'number'), col('bookings', 'Bookings', 'number'), col('expected', 'Expected revenue', 'money'), col('received', 'Received', 'money'), col('pending', 'Pending', 'money'), col('expenses', 'Expenses', 'money'), col('profit', 'Net profit/loss', 'money')],
        rows, summary: [{ label: 'Net profit/loss (all listed)', value: sum(rows, 'profit'), type: 'money' }],
      };
    },
  },

  'event-profit-loss': {
    title: 'Event Profit & Loss Report', perm: 'report:finance',
    async build(req, q) {
      const bf = branchFilter(req);
      const evFilter = { ...bf, ...(q.eventId ? { _id: oid(q.eventId) } : {}) };
      const [events, fin] = await Promise.all([Event.find(evFilter).sort({ date: -1 }), financeBy({ ...bf, ...(q.eventId ? { eventId: oid(q.eventId) } : {}) }, 'eventId')]);
      const m = await maps(events, { event: false });
      const rows = events.map((e) => { const f = fin.get(String(e._id)) || { bookings: 0, expected: 0, received: 0, pending: 0, expenses: 0, profit: 0, projectedProfit: 0 }; return { event: e.title, branch: m.branch.get(String(e.branchId)), date: e.date, status: label(e.status), bookings: f.bookings, expected: f.expected, received: f.received, pending: f.pending, expenses: f.expenses, profit: f.profit, projected: f.projectedProfit }; });
      return {
        columns: [col('event', 'Event', 'text', { wide: true }), col('branch', 'Branch'), col('date', 'Date', 'date'), col('status', 'Status'), col('bookings', 'Bookings', 'number'), col('expected', 'Expected revenue', 'money'), col('received', 'Received revenue', 'money'), col('pending', 'Pending', 'money'), col('expenses', 'Expenses', 'money'), col('profit', 'Net profit/loss', 'money'), col('projected', 'Projected P/L', 'money')],
        rows, summary: [{ label: 'Net profit/loss = received − expenses', value: sum(rows, 'profit'), type: 'money' }],
      };
    },
  },
};

export async function runReport(req, type, q) {
  const def = REPORTS[type];
  if (!def) throw badRequest('Unknown report type');
  const rep = await def.build(req, q);
  return { type, title: def.title, ...rep };
}
