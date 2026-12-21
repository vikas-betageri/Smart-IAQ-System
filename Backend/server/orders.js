import { getModels } from './db.js';

const CHECKOUT_HOLD_MS = 15 * 60 * 1000;

export async function expirePendingOrders() {
  const { Order, Product } = getModels();
  const expiredOrders = await Order.find({
    status: 'awaiting_payment',
    paymentStatus: 'pending',
    checkoutExpiresAt: { $lte: new Date() },
  }).lean();

  for (const order of expiredOrders) {
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: 'awaiting_payment', paymentStatus: 'pending' },
      { $set: { status: 'cancelled', paymentStatus: 'cancelled' } },
      { new: true }
    );
    if (updated) {
      for (const item of order.items || []) {
        await Product.updateOne(
          { slug: item.slug },
          { $inc: { stock: Number(item.quantity) || 0 } }
        );
      }
    }
  }
}

export function getCheckoutExpiry() {
  return new Date(Date.now() + CHECKOUT_HOLD_MS);
}
