import { Booking, Inventory, InventoryTransaction, Package } from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';

/** Items a booking is entitled to, derived from its package's tracked inclusions. */
export async function entitlements(booking, pkgCache = new Map()) {
  let pkg = pkgCache.get(String(booking.packageId));
  if (!pkg) { pkg = await Package.findById(booking.packageId).lean(); pkgCache.set(String(booking.packageId), pkg); }
  return (pkg?.inclusions || []).filter((i) => i.itemType).map((i) => ({ itemType: i.itemType, label: i.label }));
}

async function pickInventory(booking, itemType, inventoryId) {
  const base = { eventId: booking.eventId, branchId: booking.branchId, itemType };
  if (inventoryId) {
    const inv = await Inventory.findOne({ _id: inventoryId, ...base });
    if (!inv) throw badRequest('Selected inventory item does not match this booking/event');
    return inv;
  }
  if (itemType === 'tshirt') {
    const inv = await Inventory.findOne({ ...base, size: booking.tshirtSize });
    if (!inv) throw conflict(`No T-shirt inventory set up for size ${booking.tshirtSize}`);
    return inv;
  }
  const all = await Inventory.find(base);
  if (all.length === 0) throw conflict(`No ${itemType} inventory set up for this event`);
  if (all.length > 1) throw badRequest('Multiple inventory items match – choose one');
  return all[0];
}

export async function distribute({ booking, itemType, inventoryId, actor, note = '' }) {
  if (booking.status !== 'confirmed') throw conflict('Items can only be distributed for confirmed bookings');
  const ent = (await entitlements(booking)).find((e) => e.itemType === itemType);
  if (!ent) throw badRequest('This booking\'s package does not include that item');
  if (booking.distributions.some((d) => d.itemType === itemType)) throw conflict('Item already distributed to this member');
  const inv = await pickInventory(booking, itemType, inventoryId);

  const stock = await Inventory.findOneAndUpdate(
    { _id: inv._id, $expr: { $gte: [{ $subtract: ['$received', '$distributed'] }, 1] } },
    { $inc: { distributed: 1 } }, { new: true });
  if (!stock) throw conflict(`Out of stock: ${inv.name}${inv.size ? ' ' + inv.size : ''}`);

  const tx = await InventoryTransaction.create({
    branchId: booking.branchId, eventId: booking.eventId, inventoryId: inv._id, type: 'distribute', quantity: 1,
    bookingId: booking._id, memberId: booking.memberId, note, performedBy: actor._id,
  });
  const pushed = await Booking.updateOne(
    { _id: booking._id, 'distributions.itemType': { $ne: itemType } },
    { $push: { distributions: { itemType, inventoryId: inv._id, transactionId: tx._id, quantity: 1, label: ent.label, at: new Date(), by: actor._id } } });
  if (!pushed.modifiedCount) {
    await Inventory.updateOne({ _id: inv._id }, { $inc: { distributed: -1 } });
    await tx.deleteOne();
    throw conflict('Item already distributed to this member');
  }
  return { inventory: stock, transaction: tx };
}

export async function revertDistribution({ booking, itemType, actor, note = '' }) {
  const d = booking.distributions.find((x) => x.itemType === itemType);
  if (!d) throw notFound('Nothing distributed for that item');
  const pulled = await Booking.updateOne({ _id: booking._id, 'distributions.itemType': itemType }, { $pull: { distributions: { itemType } } });
  if (!pulled.modifiedCount) throw conflict('Already reverted');
  await Inventory.updateOne({ _id: d.inventoryId, distributed: { $gte: 1 } }, { $inc: { distributed: -1 } });
  await InventoryTransaction.updateOne({ _id: d.transactionId }, { reversed: true });
  await InventoryTransaction.create({
    branchId: booking.branchId, eventId: booking.eventId, inventoryId: d.inventoryId, type: 'return', quantity: 1,
    bookingId: booking._id, memberId: booking.memberId, note: note || 'Distribution reverted', performedBy: actor._id,
  });
}
