import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useCart, money } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import { track, clearEmailClick } from "../lib/analytics";
import { clearPendingCheckout } from "../lib/pendingCheckout";

/* After paying on our checkout page (Checkout.jsx), or back from a card
   check / wallet that needed to leave the site, with
   ?order=<id>&token=<checkout token> (Stripe adds its own
   payment_intent=… and redirect_status=… when it redirected).
   order-service asks Stripe / PayPal and marks the order paid, so this
   page, not the redirect alone, is what confirms it. Asking again is
   safe: the server only takes the stock once.

   API calls (order-service):
     POST /orders/:id/confirm { token }   our checkout page's orders
     GET  /orders/checkout/:sessionId     an order started on the OLD hosted
                                          Stripe Checkout (?session_id=cs_…),
                                          kept until none are left pending
   The Stripe webhook also confirms card payments if this tab is closed. */

export default function CheckoutSuccess() {
  const [params] = useSearchParams();
  const sessionId = params.get("session_id");
  const orderId = params.get("order");
  const checkoutToken = params.get("token");
  const redirectFailed = params.get("redirect_status") === "failed";
  const known = Boolean(sessionId || (orderId && checkoutToken));
  const { user, ready } = useAuth();
  const { pathname, search } = useLocation();
  const { clear } = useCart();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!known || !ready || redirectFailed) return;
    let cancelled = false;
    setError(null);
    /* Our checkout: the checkout token in the link is the proof (a guest
       has no account). Old hosted checkout: signed in, fetch with the
       shopper's token; a guest's session id is proof enough. */
    const lookup = orderId
      ? api(`/orders/${encodeURIComponent(orderId)}/confirm`, { method: "POST", body: { token: checkoutToken } })
      : (user ? user.getIdToken() : Promise.resolve(null)).then((token) => api(`/orders/checkout/${encodeURIComponent(sessionId)}`, token ? { token } : {}));
    lookup
      .then((result) => {
        if (cancelled) return;
        setOrder(result);
        if (result.status === "paid") {
          clear();
          clearPendingCheckout();
          clearEmailClick();
          track("checkout_paid", { orderId: result.id, value: result.totals?.total });
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
    // `clear` is left out on purpose: it is recreated every render, so
    // listing it would refetch in a loop.
  }, [sessionId, orderId, checkoutToken, ready, user, known, redirectFailed]);

  let body;
  if (!known) {
    body = <Message title="No order to show" text="This page is opened from the payment page after checkout." />;
  } else if (redirectFailed) {
    body = (
      <Message
        title="The payment didn't go through"
        text="Nothing was charged. Go back to checkout to try again or choose another way to pay."
        action={
          <Link className="btn btn--grad" to="/checkout">
            Back to checkout
          </Link>
        }
      />
    );
  } else if (!ready || (!order && !error)) {
    body = <Message title="Confirming your payment…" />;
  } else if (error) {
    body = (
      <Message
        title="We couldn't confirm this order"
        text={user || orderId ? error : "If you checked out signed in, sign in with that account to see it."}
        action={
          user || orderId ? undefined : (
            <Link
              className="btn btn--grad"
              to={`/account/sign-in?next=${encodeURIComponent(pathname + search)}`}
            >
              Sign in
            </Link>
          )
        }
      />
    );
  } else if (order.status !== "paid") {
    body = (
      <Message
        title="Payment still processing"
        text={
          order.paymentStatus === "requires_payment_method" || order.paymentStatus === "not_paid"
            ? "This order hasn't been paid yet. Go back to checkout to finish paying."
            : "Your bank hasn't confirmed the payment yet. Refresh this page in a minute; you'll also get an email once it's confirmed."
        }
      />
    );
  } else {
    body = (
      <Message
        title="Thanks — your order is confirmed"
        text={`Total paid: ${money(order.totals.total)} CAD · ${order.email}`}
      >
        <div style={{ fontSize: 12.5, color: "var(--ink-faint)", marginTop: 6 }}>
          Order {order.id}
        </div>
      </Message>
    );
  }

  return (
    <div className="page" style={{ paddingBlock: 64 }}>
      <h1 className="h1" style={{ fontSize: "2rem", marginBottom: 8 }}>
        Checkout
      </h1>
      {body}
    </div>
  );
}

function Message({ title, text, action, children }) {
  return (
    <div className="panel empty" style={{ marginTop: 32 }}>
      <p style={{ fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>{title}</p>
      {text && <p style={{ fontSize: 13.5, marginBottom: 22 }}>{text}</p>}
      {children}
      <div style={{ marginTop: 18 }}>
        {action ?? (
          <Link to="/" className="btn btn--quiet">
            Back to the shop
          </Link>
        )}
      </div>
    </div>
  );
}
