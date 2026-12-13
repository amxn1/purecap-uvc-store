type Status = {
  paymentStatus: string;
  fulfillmentStatus: string;
  isDevelopmentFixture?: boolean;
  refunds?: { status: string }[];
};

export function canFulfill(order: Status) {
  return Boolean(order.isDevelopmentFixture) ||
    (["paid", "partially_refunded"].includes(order.paymentStatus) &&
      !order.refunds?.some((refund) => refund.status === "pending"));
}

export function checkoutResult(order: Status) {
  if (order.paymentStatus === "paid") {
    if (order.fulfillmentStatus === "on_hold") {
      return { paid: true, title: "Payment received", detail: "We’re reviewing stock for your order. Please check tracking for updates." };
    }
    return { paid: true, title: "Thank you for your order", detail: "Your payment is confirmed." };
  }
  if (order.paymentStatus === "pending") {
    return { paid: false, title: "Waiting for payment confirmation", detail: "Please check your order status before trying to pay again. Your cart is saved." };
  }
  return { paid: false, title: "Order update", detail: "Payment status is " + order.paymentStatus.replaceAll("_", " ") + ". Check your order for details." };
}
