import { Booking, Payment, Expense } from '../models/index.js';

const NET_PAID = { $subtract: ['$paidTotal', '$refundedTotal'] };

/**
 * Financial totals grouped by `groupField` (e.g. 'branchId', 'eventId') or overall (null).
 * expected  = sum of totalAmount over non-cancelled bookings          (what we should collect)
 * received  = payments − refunds, non-voided                           (what we actually collected)
 * pending   = Σ max(0, total − net paid) over non-cancelled bookings
 * expenses  = Σ expense totals
 * profit    = received − expenses                                      (Net Profit/Loss)
 */
export async function financeBy(match, groupField = null, { dateFrom, dateTo } = {}) {
  const key = groupField ? `$${groupField}` : null;
  const payMatch = { ...match, voided: false };
  const expMatch = { ...match };
  if (dateFrom || dateTo) {
    const r = {};
    if (dateFrom) r.$gte = dateFrom;
    if (dateTo) r.$lte = dateTo;
    payMatch.paymentDate = r; expMatch.expenseDate = r;
  }
  const [bk, pay, exp] = await Promise.all([
    Booking.aggregate([
      { $match: { ...match, status: { $ne: 'cancelled' } } },
      { $group: { _id: key, bookings: { $sum: 1 }, expected: { $sum: '$totalAmount' }, pending: { $sum: { $max: [0, { $subtract: ['$totalAmount', NET_PAID] }] } } } },
    ]),
    Payment.aggregate([
      { $match: payMatch },
      { $group: { _id: key, received: { $sum: { $cond: [{ $eq: ['$type', 'refund'] }, { $multiply: ['$amount', -1] }, '$amount'] } } } },
    ]),
    Expense.aggregate([{ $match: expMatch }, { $group: { _id: key, expenses: { $sum: '$totalAmount' } } }]),
  ]);
  const out = new Map();
  const get = (id) => {
    const k = id == null ? 'all' : String(id);
    if (!out.has(k)) out.set(k, { key: id, bookings: 0, expected: 0, pending: 0, received: 0, expenses: 0 });
    return out.get(k);
  };
  bk.forEach((r) => Object.assign(get(r._id), { bookings: r.bookings, expected: r.expected, pending: r.pending }));
  pay.forEach((r) => (get(r._id).received = r.received));
  exp.forEach((r) => (get(r._id).expenses = r.expenses));
  const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  for (const v of out.values()) {
    for (const f of ['expected', 'pending', 'received', 'expenses']) v[f] = round(v[f]);
    v.profit = round(v.received - v.expenses);
    v.balance = v.profit;
    v.projectedProfit = round(v.expected - v.expenses);
  }
  if (!groupField && !out.size) get(null);
  return out;
}
