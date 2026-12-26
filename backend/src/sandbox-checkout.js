import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { calculateQuote } from "./catalog.js";
import { isolatedTestCheckout } from "./config.js";
import { ApiError, send } from "./http.js";
import { createRazorpayClient, verifyCheckoutSignature } from "./razorpay.js";

// Test payments never create a sale, reserve stock, redeem a coupon or send mail.
const TestCheckout = mongoose.model("TestCheckout", new mongoose.Schema({
  fingerprint: { type: String, required: true },
  amount: { type: Number, required: true },
  providerOrderId: String,
  paymentId: String,
  expiresAt: { type: Date, required: true, expires: 0 },
}));

function digest(data) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

export async function openTestCheckout(config, input, res) {
  const quote = await calculateQuote(config, input);
  if (!isolatedTestCheckout(config) || !quote.paymentsEnabled) throw new ApiError(503, "PAYMENTS_DISABLED", "Test checkout unavailable.");
  if (!quote.serviceable) throw new ApiError(422, "PIN_NOT_SERVICEABLE", "Delivery is unavailable for this PIN code.");
  if (quote.totalPaise !== input.expectedTotalPaise || quote.totalPaise < 100) {
    throw new ApiError(409, "QUOTE_CHANGED", "Check the total again before testing payment.");
  }

  // The unique _id blocks concurrent creation, even before secondary indexes exist.
  const id = digest([config.razorpayKeyId, input.idempotencyKey]).slice(0, 24);
  const reference = "TEST-" + id;
  const fingerprint = digest([quote.items, quote.totalPaise, input.pinCode, input.couponCode]);
  let row;
  try {
    row = await TestCheckout.create({ _id: id, fingerprint, amount: quote.totalPaise,
      expiresAt: new Date(Date.now() + 30 * 60_000) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    row = await TestCheckout.findById(id);
    if (!row?.providerOrderId || row.fingerprint !== fingerprint || row.paymentId || row.expiresAt <= new Date()) {
      throw new ApiError(409, "CHECKOUT_CLOSED", "Start a new test checkout.");
    }
  }
  const reused = Boolean(row.providerOrderId);
  if (!reused) {
    try {
      const order = await createRazorpayClient(config).createOrder({
        amountPaise: quote.totalPaise, currency: "INR", receipt: reference,
      });
      if (!/^order_[A-Za-z0-9_-]{1,154}$/.test(order?.id) || order.receipt !== reference ||
          order.amount !== quote.totalPaise || order.currency !== "INR" || order.status !== "created") {
        throw new ApiError(502, "INVALID_PROVIDER_ORDER", "Could not confirm the test payment order.");
      }
      row.providerOrderId = order.id;
      await row.save();
    } catch (error) {
      await TestCheckout.deleteOne({ _id: id, providerOrderId: null });
      throw error;
    }
  }
  return send(res, { orderId: id, reference, keyId: config.razorpayKeyId, isolated: true,
    razorpayOrderId: row.providerOrderId, amountPaise: row.amount, currency: "INR", expiresAt: row.expiresAt,
    prefill: { name: "PureCap Test", email: "checkout@example.com", contact: "9999999999" },
  }, { status: reused ? 200 : 201 });
}

export async function verifyTestCheckout(config, input, res) {
  const row = await TestCheckout.findOne({ _id: input.orderId, providerOrderId: input.razorpayOrderId,
    expiresAt: { $gt: new Date() } });
  if (!row) throw new ApiError(404, "ORDER_NOT_FOUND", "This test session is unavailable or expired.");
  if (!verifyCheckoutSignature(config, { ...input, razorpayOrderId: row.providerOrderId })) {
    throw new ApiError(400, "INVALID_PAYMENT_SIGNATURE", "Payment signature verification failed.");
  }
  const mismatch = () => new ApiError(422, "PAYMENT_MISMATCH", "Payment details do not match this test session.");
  if (row.paymentId && row.paymentId !== input.razorpayPaymentId) throw mismatch();
  if (!row.paymentId) {
    const payment = await createRazorpayClient(config).fetchPayment(input.razorpayPaymentId);
    if (payment?.id !== input.razorpayPaymentId || payment.order_id !== row.providerOrderId ||
        payment.amount !== row.amount || payment.currency !== "INR") throw mismatch();
    if (payment.status === "authorized") {
      return send(res, { isolated: true, paymentStatus: "pending", reference: "TEST-" + row.id }, { status: 202 });
    }
    if (payment.status !== "captured" || payment.captured === false) throw mismatch();
    const saved = await TestCheckout.updateOne({ _id: row._id, paymentId: { $in: [null, payment.id] } },
      { $set: { paymentId: payment.id } });
    if (!saved.matchedCount) throw mismatch();
  }
  return send(res, { isolated: true, paymentStatus: "paid", reference: "TEST-" + row.id });
}

// Signed events in hosted test mode must never affect fulfilment or refunds.
export async function applyTestEvent(event, payment, session) {
  if (!["order.paid", "payment.captured"].includes(event)) return;
  if (typeof payment?.order_id !== "string" || typeof payment.id !== "string" || !payment.id) {
    throw new ApiError(422, "PAYMENT_MISMATCH", "Missing test payment identifiers.");
  }
  const row = await TestCheckout.findOne({ providerOrderId: payment.order_id, expiresAt: { $gt: new Date() } }).session(session);
  if (!row) return;
  if (payment.status !== "captured" || payment.captured === false || payment.amount !== row.amount ||
      payment.currency !== "INR" || (row.paymentId && row.paymentId !== payment.id)) {
    throw new ApiError(422, "PAYMENT_MISMATCH", "Test payment details do not match.");
  }
  row.paymentId = payment.id;
  await row.save({ session });
}
