import { Booking, Branch, Event, Expense, Member, Payment } from '../models/index.js';
import { financeBy } from './finance.js';

const TZ = 'Asia/Kolkata';
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD

function lastDays(n) {
  const days = [];
  const now = Date.now();
  for (let i = n - 1; i >= 0; i--) days.push(dayKey(new Date(now - i * 86400000)));
  return days;
}

export async function buildDashboard({ match, isSuper, showFinance, days = 30 }) {
  const since = new Date(Date.now() - (days + 1) * 86400000);
  const dayStr = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: field, timezone: TZ } });
  const bookingMatch = { ...match, status: { $ne: 'cancelled' } };

  const [fin, memberCount, byStatus, byPackage, dailyReg, dailyPay, expCats, recentBookings, recentPayments, upcoming] = await Promise.all([
    financeBy(match),
    match.eventId
      ? Booking.distinct('memberId', bookingMatch).then((a) => a.length)
      : Member.countDocuments(match.branchId ? { branchId: match.branchId } : {}),
    Booking.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Booking.aggregate([
      { $match: bookingMatch },
      { $group: { _id: '$packageName', count: { $sum: 1 }, revenue: { $sum: '$totalAmount' } } },
      { $sort: { count: -1 } },
    ]),
    Booking.aggregate([{ $match: { ...bookingMatch, createdAt: { $gte: since } } }, { $group: { _id: dayStr('$createdAt'), count: { $sum: 1 } } }]),
    showFinance
      ? Payment.aggregate([
          { $match: { ...match, voided: false, paymentDate: { $gte: since } } },
          { $group: { _id: dayStr('$paymentDate'), amount: { $sum: { $cond: [{ $eq: ['$type', 'refund'] }, { $multiply: ['$amount', -1] }, '$amount'] } } } },
        ])
      : [],
    showFinance ? Expense.aggregate([{ $match: match }, { $group: { _id: '$category', amount: { $sum: '$totalAmount' } } }, { $sort: { amount: -1 } }]) : [],
    Booking.find(match).sort({ createdAt: -1 }).limit(8).select('bookingCode fullName packageName totalAmount status paymentStatus createdAt eventId branchId'),
    showFinance ? Payment.find({ ...match, voided: false }).sort({ paymentDate: -1, _id: -1 }).limit(8) : [],
    Event.find({ ...(match.branchId ? { branchId: match.branchId } : {}), status: { $in: ['draft', 'open', 'closed'] }, date: { $gte: new Date(Date.now() - 86400000) } }).sort({ date: 1 }).limit(5).populate('branchId', 'name'),
  ]);

  const t = fin.get('all') ?? fin.values().next().value;
  const statusCounts = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  const regMap = new Map(dailyReg.map((r) => [r._id, r.count]));
  const payMap = new Map(dailyPay.map((r) => [r._id, r.amount]));
  const labels = lastDays(days);

  const branchIds = [...new Set([...recentBookings.map((b) => String(b.branchId))])];
  const result = {
    scope: { days },
    stats: {
      members: memberCount,
      bookings: t.bookings,
      bookingsByStatus: { pending: statusCounts.pending || 0, confirmed: statusCounts.confirmed || 0, cancelled: statusCounts.cancelled || 0 },
      packages: byPackage.map((p) => ({ name: p._id, count: p.count, revenue: showFinance ? p.revenue : undefined })),
      ...(showFinance ? { expectedRevenue: t.expected, receivedRevenue: t.received, pendingPayments: t.pending, totalExpenses: t.expenses, currentBalance: t.balance, profitLoss: t.profit, projectedProfit: t.projectedProfit } : {}),
    },
    charts: {
      dailyRegistrations: labels.map((d) => ({ date: d, count: regMap.get(d) || 0 })),
      packageDistribution: byPackage.map((p) => ({ name: p._id, value: p.count })),
      ...(showFinance ? {
        paymentCollection: labels.map((d) => ({ date: d, amount: payMap.get(d) || 0 })),
        expenseCategories: expCats.map((c) => ({ category: c._id, amount: c.amount })),
      } : {}),
    },
    recentRegistrations: recentBookings,
    recentTransactions: recentPayments,
    upcomingEvents: upcoming,
  };

  if (isSuper && !match.branchId) {
    const [byBranch, branches] = await Promise.all([financeBy({ ...(match.eventId ? { eventId: match.eventId } : {}) }, 'branchId'), Branch.find().sort({ name: 1 }).select('name city code active')]);
    result.charts.branchComparison = branches.map((b) => {
      const f = byBranch.get(String(b._id)) || { bookings: 0, expected: 0, received: 0, expenses: 0, pending: 0, profit: 0 };
      return { branchId: b._id, name: b.name, city: b.city, bookings: f.bookings, ...(showFinance ? { expected: f.expected, received: f.received, expenses: f.expenses, pending: f.pending, profit: f.profit } : {}) };
    });
  }
  void branchIds;
  return result;
}
