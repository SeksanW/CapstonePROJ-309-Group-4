/* The pending order this browser tab started on the checkout page
   ({ orderId, token }), so a retry (declined card, PayPal closed, another
   way to pay) reuses it instead of starting another. Cleared once paid. */

const PENDING_KEY = "natela.checkout";

export function pendingCheckout() {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING_KEY)) || null;
  } catch {
    return null;
  }
}
export const savePendingCheckout = (pending) => sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
export const clearPendingCheckout = () => sessionStorage.removeItem(PENDING_KEY);
