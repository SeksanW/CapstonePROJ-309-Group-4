import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { PayPalButtons, PayPalScriptProvider } from "@paypal/react-paypal-js";
import ShippingPicker from "../components/ShippingPicker";
import ShortsIcon from "../components/ShortsIcon";
import { useCart, money } from "../context/CartContext";
import { useAuth, isVerified } from "../context/AuthContext";
import { api } from "../lib/api";
import { COUNTRIES, postalOk, postalRule } from "../lib/countries";
import { track, visitId, emailClick } from "../lib/analytics";
import { pendingCheckout, savePendingCheckout } from "../lib/pendingCheckout";

/* Our own checkout page, like a regular store: contact, shipping address,
   delivery option, then the way to pay. Everything is charged in CAD, and
   the total shown here is exactly the total charged.

   Ways to pay (each shows only if its keys are set on order-service):
     Card / Apple Pay / Google Pay   Stripe's Payment Element on this page
     PayPal                          PayPal's button, which opens its window

   API calls (order-service, through the gateway):
     GET  /orders/payment-config              which ways to pay are on (public keys)
     POST /orders/checkout/customer-session   signed in: their saved cards
     GET  /account/profile                    signed in: their saved addresses
     POST /orders/checkout                    prices everything again, saves a
                                              pending order, starts the payment;
                                              409 if anything changed (stock,
                                              discount, shipping price)
     POST /orders/:id/confirm                 after paying: the server asks
                                              Stripe / PayPal and marks it paid
   The live totals and shipping prices come from CartContext (POST
   /orders/quote), using the country and postal code typed here. */

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PHONE_OK = (value) => /^\+?[0-9 ().-]+$/.test(value.trim()) && value.replace(/\D/g, "").length >= 7;
const NEEDS_REGION = new Set(["CA", "US", "AU"]);
const PROVINCES = [
  ["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"],
  ["NL", "Newfoundland and Labrador"], ["NS", "Nova Scotia"], ["NT", "Northwest Territories"], ["NU", "Nunavut"],
  ["ON", "Ontario"], ["PE", "Prince Edward Island"], ["QC", "Quebec"], ["SK", "Saskatchewan"], ["YT", "Yukon"],
];

// One Stripe.js per publishable key, loaded once.
const stripeLoaders = new Map();
const stripeFor = (key) => {
  if (!stripeLoaders.has(key)) stripeLoaders.set(key, loadStripe(key));
  return stripeLoaders.get(key);
};

/* What's wrong with the form, field by field (same rules as the server's
   checkoutAddressSchema), or {} when it can be sent. */
function formProblems({ email, needEmail, address, shipTo }) {
  const problems = {};
  if (needEmail && !EMAIL_RE.test(email.trim())) problems.email = "Enter a valid email, like name@example.com";
  if (!address.name.trim()) problems.name = "Enter the name to ship to";
  if (!address.line1.trim()) problems.line1 = "Enter the street address";
  if (!address.city.trim()) problems.city = "Enter the city";
  if (NEEDS_REGION.has(shipTo.country) && !address.region.trim()) problems.region = shipTo.country === "CA" ? "Choose a province" : "Enter the state";
  if (!postalOk(shipTo.country, shipTo.postalCode)) problems.postalCode = postalRule(shipTo.country).hint;
  if (!PHONE_OK(address.phone)) problems.phone = "Enter a phone number for the delivery";
  return problems;
}

/* Turns order-service's 409 stock details into lines the shopper can act on. */
function describeProblem(problem, items) {
  const item = items.find((cartItem) => cartItem.productId === problem.productId && cartItem.size === problem.size);
  const name = item ? `${item.name} (size ${problem.size})` : `An item (size ${problem.size})`;
  if (problem.reason === "insufficient_stock") {
    return problem.available === 0 ? `${name} is sold out. Go back to your cart to remove it.` : `${name}: only ${problem.available} left. Lower the quantity in your cart.`;
  }
  return `${name} is no longer available. Go back to your cart to remove it.`;
}

export default function Checkout() {
  const cart = useCart();
  const { items, totals, checkingPrices, cartProblems, offer, promo, shipTo, setShipTo, shipping, shippingMethod, readyToCheckout } = cart;
  const { user, ready } = useAuth();
  const accountCheckout = isVerified(user);
  const navigate = useNavigate();

  const [config, setConfig] = useState(null); // { stripe, paypal } or { error }
  const [method, setMethod] = useState(null); // "stripe" | "paypal"
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState({ name: "", line1: "", line2: "", city: "", region: "", phone: "" });
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [touched, setTouched] = useState({});
  const [showAllProblems, setShowAllProblems] = useState(false);
  const [error, setError] = useState(null); // { message, details? }
  const [customerSession, setCustomerSession] = useState(undefined); // undefined = still asking

  useEffect(() => {
    track("checkout_view");
    api("/orders/payment-config")
      .then((result) => {
        setConfig(result);
        setMethod(result.stripe ? "stripe" : result.paypal ? "paypal" : null);
      })
      .catch((err) => setConfig({ error: err.message }));
  }, []);

  // Not verified yet (or a guest): their email goes in the contact box.
  useEffect(() => {
    if (user?.email && !accountCheckout) setEmail((prevEmail) => prevEmail || user.email);
  }, [user, accountCheckout]);

  // Signed in: fill in their default saved address, and their saved cards.
  useEffect(() => {
    if (!ready) return;
    if (!accountCheckout) {
      setCustomerSession(null);
      return;
    }
    let cancelled = false;
    user
      .getIdToken()
      .then((token) =>
        Promise.all([
          api("/account/profile", { token })
            .then((profile) => {
              if (cancelled) return;
              setSavedAddresses(profile.addresses || []);
              const first = profile.addresses?.[0];
              if (first) applySaved(first, { onlyIfEmpty: true });
            })
            .catch(() => {}),
          api("/orders/checkout/customer-session", { method: "POST", token })
            .then((result) => !cancelled && setCustomerSession(result.clientSecret))
            .catch(() => !cancelled && setCustomerSession(null)),
        ])
      )
      .catch(() => !cancelled && setCustomerSession(null));
    return () => {
      cancelled = true;
    };
    // applySaved only reads the setters; run once per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, accountCheckout, user?.uid]);

  function applySaved(saved, { onlyIfEmpty = false } = {}) {
    setAddress((prev) => {
      if (onlyIfEmpty && (prev.name || prev.line1)) return prev;
      return { name: saved.name || "", line1: saved.line1 || "", line2: saved.line2 || "", city: saved.city || "", region: saved.region || "", phone: saved.phone || prev.phone };
    });
    if (!onlyIfEmpty || !shipTo.postalCode) setShipTo({ country: saved.country, postalCode: saved.postalCode || "" });
  }

  const problems = formProblems({ email, needEmail: !accountCheckout, address, shipTo });
  const formOk = Object.keys(problems).length === 0;
  const show = (field) => (showAllProblems || touched[field]) && problems[field];
  const canPay = ready && formOk && readyToCheckout && !checkingPrices && cartProblems.length === 0;
  // Why paying can't start yet, for the PayPal button (it can't be greyed out).
  const notReadyReason = !ready
    ? "Still loading your account. Try again in a second."
    : cartProblems.length > 0
      ? "Something in your cart is no longer available. Go back to your cart to fix it."
      : checkingPrices
        ? "Your total is updating. Wait a second and click PayPal again."
        : !readyToCheckout
          ? "Choose a delivery option above first."
          : null;

  const update = (field) => (event) => setAddress((prev) => ({ ...prev, [field]: event.target.value }));
  const blur = (field) => () => setTouched((prev) => ({ ...prev, [field]: true }));

  /* Saves the pending order and starts the payment with `provider`.
     Returns { orderId, token, clientSecret? | paypalOrderId? }. */
  async function startCheckout(provider) {
    setError(null);
    const token = accountCheckout ? await user.getIdToken() : undefined;
    const pending = pendingCheckout();
    try {
      const started = await api("/orders/checkout", {
        method: "POST",
        token,
        body: {
          items: items.map(({ productId, size, qty }) => ({ productId, size, qty })),
          ...(!accountCheckout && { guestEmail: email.trim() }),
          ...(offer && { offer: { id: offer.id, token: offer.token } }),
          ...(promo && { promoCode: promo.code }),
          ...(emailClick() && { marketing: emailClick() }),
          analyticsSessionId: visitId(),
          address: { ...address, country: shipTo.country, postalCode: shipTo.postalCode.trim() },
          shippingMethod,
          shippingPrice: totals.shipping,
          provider,
          ...(pending && { resume: { orderId: pending.orderId, token: pending.token } }),
        },
      });
      savePendingCheckout({ orderId: started.orderId, token: started.token });
      track("checkout_start", { orderId: started.orderId, value: started.total, provider });
      return started;
    } catch (err) {
      const reason = err.details?.[0]?.reason;
      // Anything that changed the total: price it again and let the
      // shopper look before paying.
      if (reason === "shipping") cart.refreshQuote();
      if (reason === "offer") cart.clearOffer();
      if (reason === "promo") {
        cart.removePromo();
        cart.setPromoError(err.message);
      }
      setError({ message: reason === "offer" || reason === "promo" ? `${err.message}. It's been removed; check your total and try again.` : err.message, details: err.status === 409 && !reason ? err.details : null });
      throw err;
    }
  }

  /* Paid: the server checks with Stripe / PayPal and marks the order paid,
     then the success page shows it. */
  async function finish({ orderId, token }) {
    const order = await api(`/orders/${encodeURIComponent(orderId)}/confirm`, { method: "POST", body: { token } });
    navigate(`/checkout/success?order=${encodeURIComponent(orderId)}&token=${encodeURIComponent(token)}`, { state: { order } });
  }

  if (items.length === 0) {
    return (
      <div className="page" style={{ paddingBlock: 64 }}>
        <h1 className="h1" style={{ fontSize: "2rem", marginBottom: 8 }}>
          Checkout
        </h1>
        <div className="panel empty" style={{ marginTop: 32 }}>
          <p style={{ fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>Your cart is empty</p>
          <Link to="/" className="btn btn--grad" style={{ marginTop: 16 }}>
            Shop all shorts
          </Link>
        </div>
      </div>
    );
  }

  const rule = postalRule(shipTo.country);
  const cents = Math.round(totals.total * 100);

  return (
    <div className="page" style={{ paddingBlock: 44 }}>
      <Link to="/cart" className="co-back">
        ← Back to cart
      </Link>
      <h1 className="h1" style={{ fontSize: "2rem", margin: "10px 0 30px" }}>
        Checkout
      </h1>

      <div className="cart-split">
        {/* ---------- LEFT: DETAILS AND PAYMENT ---------- */}
        <div>
          {/* Contact */}
          <section className="co-section" aria-labelledby="co-contact">
            <h2 id="co-contact" className="co-section__title">
              Contact
            </h2>
            {accountCheckout ? (
              <p className="co-muted">
                Signed in as <strong>{user.email}</strong>. Your receipt and order updates go here.
              </p>
            ) : (
              <>
                <Field label="Email for your receipt and order updates" error={show("email")} id="co-email">
                  <input id="co-email" type="email" className="fld" value={email} onChange={(event) => setEmail(event.target.value)} onBlur={blur("email")} autoComplete="email" placeholder="you@example.com" />
                </Field>
                <p className="co-muted" style={{ marginTop: 8 }}>
                  {user ? (
                    <>
                      Your email isn't verified yet, so this goes through as a guest order. <Link to="/account">Verify your email</Link> to save orders to your account.
                    </>
                  ) : (
                    <>
                      Have an account? <Link to="/account/sign-in?next=/checkout">Sign in</Link> to track orders and use saved cards and addresses.
                    </>
                  )}
                </p>
              </>
            )}
          </section>

          {/* Shipping address */}
          <section className="co-section" aria-labelledby="co-address">
            <h2 id="co-address" className="co-section__title">
              Shipping address
            </h2>
            {savedAddresses.length > 1 && (
              <Field label="Use a saved address" id="co-saved">
                <select id="co-saved" className="fld" defaultValue="" onChange={(event) => event.target.value && applySaved(savedAddresses.find((saved) => saved.id === event.target.value))}>
                  <option value="">Choose…</option>
                  {savedAddresses.map((saved) => (
                    <option key={saved.id} value={saved.id}>
                      {[saved.label, saved.line1, saved.city].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className="co-grid">
              <Field label="Country" id="co-country" wide>
                <select
                  id="co-country"
                  className="fld"
                  value={shipTo.country}
                  onChange={(event) => {
                    // Postal formats and provinces differ by country: start them fresh.
                    setShipTo({ country: event.target.value, postalCode: "" });
                    setAddress((prev) => ({ ...prev, region: "" }));
                  }}
                  autoComplete="shipping country"
                >
                  {COUNTRIES.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Full name" id="co-name" error={show("name")} wide>
                <input id="co-name" className="fld" value={address.name} onChange={update("name")} onBlur={blur("name")} autoComplete="shipping name" maxLength={120} />
              </Field>
              <Field label="Street address" id="co-line1" error={show("line1")} wide>
                <input id="co-line1" className="fld" value={address.line1} onChange={update("line1")} onBlur={blur("line1")} autoComplete="shipping address-line1" maxLength={200} />
              </Field>
              <Field label="Apartment, suite, etc. (optional)" id="co-line2" wide>
                <input id="co-line2" className="fld" value={address.line2} onChange={update("line2")} autoComplete="shipping address-line2" maxLength={200} />
              </Field>
              <Field label="City" id="co-city" error={show("city")}>
                <input id="co-city" className="fld" value={address.city} onChange={update("city")} onBlur={blur("city")} autoComplete="shipping address-level2" maxLength={100} />
              </Field>
              <Field label={shipTo.country === "CA" ? "Province" : NEEDS_REGION.has(shipTo.country) ? "State" : "Region (optional)"} id="co-region" error={show("region")}>
                {shipTo.country === "CA" ? (
                  <select id="co-region" className="fld" value={address.region} onChange={update("region")} onBlur={blur("region")} autoComplete="shipping address-level1">
                    <option value="">Choose…</option>
                    {PROVINCES.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input id="co-region" className="fld" value={address.region} onChange={update("region")} onBlur={blur("region")} autoComplete="shipping address-level1" maxLength={100} />
                )}
              </Field>
              <Field label={rule.label} id="co-postal" error={show("postalCode")}>
                <input id="co-postal" className="fld" value={shipTo.postalCode} placeholder={rule.placeholder} onChange={(event) => setShipTo({ postalCode: event.target.value })} onBlur={blur("postalCode")} autoComplete="shipping postal-code" maxLength={12} />
              </Field>
              <Field label="Phone (for the courier)" id="co-phone" error={show("phone")}>
                <input id="co-phone" type="tel" className="fld" value={address.phone} onChange={update("phone")} onBlur={blur("phone")} autoComplete="shipping tel" maxLength={30} />
              </Field>
            </div>
          </section>

          {/* Delivery */}
          <section className="co-section" aria-labelledby="co-delivery">
            <h2 id="co-delivery" className="co-section__title">
              Delivery
            </h2>
            <ShippingPicker money={money} fields={false} />
          </section>

          {/* Payment */}
          <section className="co-section" aria-labelledby="co-payment">
            <h2 id="co-payment" className="co-section__title">
              Payment
            </h2>
            <p className="co-muted" style={{ marginBottom: 14 }}>
              All payments are secure and charged in Canadian dollars. Natela Fit never sees or stores your card details.
            </p>

            {error && (
              <div role="alert" className="notice co-error">
                {error.details?.length ? error.details.map((problem) => <div key={`${problem.productId}__${problem.size}`}>{describeProblem(problem, items)}</div>) : error.message}
              </div>
            )}
            {cartProblems.length > 0 && !error && (
              <div role="alert" className="notice co-error">
                {cartProblems.map((problem) => (
                  <div key={`${problem.productId}__${problem.size}`}>{describeProblem(problem, items)}</div>
                ))}
              </div>
            )}

            {!config ? (
              <p className="co-muted">Loading payment options…</p>
            ) : config.error || (!config.stripe && !config.paypal) ? (
              <p className="account-error">Payments aren't available right now. Please try again shortly.</p>
            ) : (
              <div className="pay-choices" role="radiogroup" aria-label="Payment method">
                {config.stripe && (
                  <PayChoice id="stripe" method={method} setMethod={setMethod} title="Card, Apple Pay or Google Pay" hint="Visa, Mastercard, Amex and wallets">
                    {customerSession === undefined ? (
                      <p className="co-muted">Loading…</p>
                    ) : cents > 0 ? (
                      <Elements
                        stripe={stripeFor(config.stripe.publishableKey)}
                        options={{
                          mode: "payment",
                          amount: cents,
                          currency: "cad",
                          ...(customerSession && { customerSessionClientSecret: customerSession }),
                          appearance: { theme: "stripe", variables: { colorPrimary: "#e93e3a", borderRadius: "6px", fontFamily: "inherit" } },
                        }}
                      >
                        <StripePay canPay={canPay} total={totals.total} onInvalid={() => setShowAllProblems(true)} formOk={formOk} startCheckout={startCheckout} finish={finish} setError={setError} />
                      </Elements>
                    ) : null}
                  </PayChoice>
                )}
                {config.paypal && (
                  <PayChoice id="paypal" method={method} setMethod={setMethod} title="PayPal" hint="Pay with your PayPal account or Pay Later">
                    <PayPalScriptProvider options={{ clientId: config.paypal.clientId, currency: "CAD", intent: "capture", components: "buttons" }}>
                      <PayPalPay canPay={canPay} notReadyReason={notReadyReason} total={totals.total} formOk={formOk} onInvalid={() => setShowAllProblems(true)} startCheckout={startCheckout} finish={finish} setError={setError} />
                    </PayPalScriptProvider>
                  </PayChoice>
                )}
              </div>
            )}
          </section>
        </div>

        {/* ---------- RIGHT: ORDER SUMMARY ---------- */}
        <OrderSummary />
      </div>
    </div>
  );
}

function Field({ label, id, error, wide, children }) {
  return (
    <div className={`co-field${wide ? " co-field--wide" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p className="account-error co-field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/* One way to pay: a radio row; its payment form opens under it. */
function PayChoice({ id, method, setMethod, title, hint, children }) {
  const chosen = method === id;
  return (
    <div className={`pay-choice${chosen ? " is-chosen" : ""}`}>
      <label className="pay-choice__head">
        <input type="radio" name="pay-method" checked={chosen} onChange={() => setMethod(id)} />
        <span className="pay-choice__text">
          <span className="pay-choice__title">{title}</span>
          <span className="pay-choice__hint">{hint}</span>
        </span>
      </label>
      {/* Kept mounted (just hidden) so switching back doesn't reload it. */}
      <div className="pay-choice__body" hidden={!chosen}>
        {children}
      </div>
    </div>
  );
}

/* Card / Apple Pay / Google Pay: Stripe's Payment Element. On "Pay":
   check the form, save the order and get its PaymentIntent, then let
   Stripe confirm it (a bank's card check may open; some wallets redirect
   and come back to the success page). */
function StripePay({ canPay, formOk, total, onInvalid, startCheckout, finish, setError }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);

  async function pay(event) {
    event.preventDefault();
    if (!formOk) return onInvalid();
    if (!stripe || !elements || !canPay) return;
    setBusy(true);
    setError(null);
    try {
      const { error: formError } = await elements.submit(); // checks the card fields first
      if (formError) return;
      const started = await startCheckout("stripe");
      const back = `${window.location.origin}/checkout/success?order=${encodeURIComponent(started.orderId)}&token=${encodeURIComponent(started.token)}`;
      const { error: payError, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret: started.clientSecret,
        confirmParams: { return_url: back },
        redirect: "if_required",
      });
      if (payError) {
        // Declined, card check failed…: the shopper can fix it and press Pay again.
        setError({ message: payError.message || "The payment didn't go through. Please try again." });
        return;
      }
      if (paymentIntent && ["succeeded", "processing"].includes(paymentIntent.status)) await finish(started);
    } catch (err) {
      if (!err?.status) setError({ message: err?.message || "The payment didn't go through. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={pay}>
      <PaymentElement options={{ layout: "tabs", fields: { billingDetails: { address: "if_required" } } }} />
      <button type="submit" className="btn btn--grad btn--block btn--lg" style={{ marginTop: 18 }} disabled={busy || !stripe || (formOk && !canPay)}>
        {busy ? "Processing…" : `Pay ${money(total)} CAD`}
      </button>
    </form>
  );
}

/* PayPal: its button opens PayPal's window. The order is saved when the
   window opens (createOrder) and captured when the shopper approves. */
function PayPalPay({ canPay, notReadyReason, formOk, total, onInvalid, startCheckout, finish, setError }) {
  const started = useRef(null);
  const [busy, setBusy] = useState(false);
  // Redraw the button when the amount changes, so PayPal shows the right total.
  const forceReRender = useMemo(() => [total], [total]);

  if (busy) return <p className="co-muted">Confirming your PayPal payment…</p>;
  return (
    <>
      {!canPay && formOk && <p className="co-muted" style={{ marginBottom: 10 }}>Choose a delivery option to continue.</p>}
      <PayPalButtons
        style={{ layout: "vertical", shape: "rect", label: "pay", height: 46 }}
        forceReRender={forceReRender}
        /* PayPal opens its window the moment the button is clicked, then asks
           this. Rejecting closes the window again, so always say why. */
        onClick={(_data, actions) => {
          if (!formOk) {
            onInvalid();
            setError({ message: "Fill in the highlighted fields above, then click PayPal again." });
            return actions.reject();
          }
          if (!canPay) {
            setError({ message: notReadyReason || "Your total is still updating. Wait a second and click PayPal again." });
            return actions.reject();
          }
          setError(null);
          return actions.resolve();
        }}
        createOrder={async () => {
          try {
            started.current = await startCheckout("paypal");
          } catch (err) {
            console.error("[checkout] PayPal: starting the order failed", err);
            throw err; // startCheckout already put the reason on the page
          }
          if (!started.current?.paypalOrderId) {
            setError({ message: "PayPal couldn't start (no PayPal order came back). Please try again or pay by card." });
            throw new Error("No PayPal order id");
          }
          return started.current.paypalOrderId;
        }}
        onApprove={async () => {
          setBusy(true);
          try {
            await finish(started.current);
          } catch (err) {
            setBusy(false);
            setError({ message: err?.message || "PayPal didn't take the payment. Please try again or choose another way to pay." });
          }
        }}
        onCancel={() => setError({ message: "PayPal was closed before paying. Nothing was charged." })}
        onError={(err) => {
          console.error("[checkout] PayPal error", err);
          // startCheckout already showed its own message (stock, shipping…).
          if (!err?.status) setError({ message: `PayPal couldn't start${err?.message ? ` (${err.message})` : ""}. Please try again or choose another way to pay.` });
        }}
      />
    </>
  );
}

/* The right-hand column: what's in the order and the total charged. */
function OrderSummary() {
  const { items, totals, promo, shipping, shippingMethod, checkingPrices } = useCart();
  const chosen = shipping?.options.find((option) => option.id === shippingMethod) ?? null;
  return (
    <div>
      <div className="panel co-summary">
        <h2 className="h3" style={{ marginBottom: 18 }}>
          Order summary
        </h2>
        <div className="co-lines">
          {items.map((item) => (
            <div key={item.key} className="co-line">
              <div className="co-line__thumb">
                {item.image ? <img src={item.image} alt="" /> : <ShortsIcon size={30} stroke={2} />}
                <span className="co-line__qty">{item.qty}</span>
              </div>
              <div className="co-line__text">
                <div className="co-line__name">{item.name}</div>
                <div className="co-muted">Size {item.size}</div>
              </div>
              <div className="co-line__price">{money(item.price * item.qty)}</div>
            </div>
          ))}
        </div>
        <div className="co-rows">
          <div className="summary-row">
            <span>Subtotal</span>
            <span>{money(totals.subtotal)}</span>
          </div>
          {totals.bundleDiscount > 0 && (
            <div className="summary-row co-discount">
              <span>Bundle discount</span>
              <span>−{money(totals.bundleDiscount)}</span>
            </div>
          )}
          {totals.offerDiscount > 0 && (
            <div className="summary-row co-discount">
              <span>Welcome-back discount</span>
              <span>−{money(totals.offerDiscount)}</span>
            </div>
          )}
          {totals.promoDiscount > 0 && (
            <div className="summary-row co-discount">
              <span>Promo code {promo?.code}</span>
              <span>−{money(totals.promoDiscount)}</span>
            </div>
          )}
          <div className="summary-row">
            <span>Shipping{chosen ? ` (${[chosen.carrier, chosen.service].filter(Boolean).join(" ")})` : ""}</span>
            <span>{totals.shippingChosen ? (totals.shipping === 0 ? "Free" : money(totals.shipping)) : "Enter your address"}</span>
          </div>
        </div>
        <div className="co-total">
          <span>Total</span>
          <span>
            <small>CAD</small> {money(totals.total)}
          </span>
        </div>
        {checkingPrices && (
          <div className="co-muted" aria-live="polite">
            Checking prices…
          </div>
        )}
      </div>
    </div>
  );
}
