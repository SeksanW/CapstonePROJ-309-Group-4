import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { PayPalButtons, PayPalScriptProvider } from "@paypal/react-paypal-js";
import ShippingPicker from "../components/ShippingPicker";
import { useCart, money } from "../context/CartContext";
import { useAuth, isVerified } from "../context/AuthContext";
import { api } from "../lib/api";
import { COUNTRIES, postalOk, postalRule } from "../lib/countries";
import { track, visitId, emailClick } from "../lib/analytics";
import { pendingCheckout, savePendingCheckout } from "../lib/pendingCheckout";

/* The checkout half of the one-page cart (Cart.jsx shows the items,
   promo code and totals on the left; this is the right-hand column):
   contact, shipping address, delivery option, then the way to pay.
   Everything is charged in CAD, and the total shown is exactly the total
   charged. Loaded only when the cart has items (it brings Stripe's and
   PayPal's libraries).

   Ways to pay (each shows only if its keys are set on order-service):
     Card / Apple Pay / Google Pay   Stripe's Payment Element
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

/* For the "still needed" popup: each problem's field and its name. */
const FIELD_IDS = { email: "co-email", name: "co-name", line1: "co-line1", city: "co-city", region: "co-region", postalCode: "co-postal", phone: "co-phone" };
function fieldLabel(field, country) {
  if (field === "region") return country === "CA" ? "Province" : "State";
  if (field === "postalCode") return postalRule(country).label.replace(" (optional)", "");
  return { email: "Email address", name: "Full name", line1: "Street address", city: "City", phone: "Phone number" }[field];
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

export default function CheckoutPanel() {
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
  const [missing, setMissing] = useState(null); // the "still needed" popup: { items, note }
  const [error, setError] = useState(null); // { message, details? }
  const [customerSession, setCustomerSession] = useState(undefined); // undefined = still asking
  // Times Stripe's payment form failed to load and was rebuilt (also its React key).
  const [payFormRetries, setPayFormRetries] = useState(0);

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

  /* Stripe's payment form couldn't load. Usually the saved-cards session
     expired (Stripe gives it 30 minutes, and a cart can stay open longer):
     the first time, get a fresh one and rebuild the form; after that,
     rebuild it without saved cards so the shopper can still type a card. */
  async function onPayFormError(event) {
    console.error("Stripe payment form didn't load:", event?.error?.message || event);
    const tries = payFormRetries + 1;
    setPayFormRetries(tries);
    if (tries > 1 || !customerSession || !user) {
      setCustomerSession(null);
      return;
    }
    try {
      const token = await user.getIdToken();
      const result = await api("/orders/checkout/customer-session", { method: "POST", token });
      setCustomerSession(result.clientSecret);
    } catch {
      setCustomerSession(null);
    }
  }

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

  /* Pay was clicked but the order can't go yet: highlight every problem and
     pop up the list of what's still needed. `extra` adds what only the
     payment form knows (e.g. the card details). */
  function askForMissing(extra = []) {
    setShowAllProblems(true);
    const items = Object.keys(problems).map((field) => ({ id: FIELD_IDS[field], label: fieldLabel(field, shipTo.country) }));
    if (!readyToCheckout && !checkingPrices && !problems.postalCode) items.push({ id: "co-delivery", label: "A delivery option" });
    items.push(...extra);
    setMissing({ items, note: items.length ? null : notReadyReason || "Your total is updating. Wait a second and try again." });
  }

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
          ...(offer && { offer: { id: offer.id, token: offer.token, ...(offer.from && { from: offer.from }) } }),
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

  const rule = postalRule(shipTo.country);
  const cents = Math.round(totals.total * 100);

  return (
    <div className="panel co-panel">
      <h2 className="h3" style={{ marginBottom: 22 }}>
        Checkout
      </h2>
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
                      Have an account? <Link to="/account/sign-in?next=/cart">Sign in</Link> to track orders and use saved cards and addresses.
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
          <section className="co-section" aria-labelledby="co-delivery" id="co-delivery-section">
            <h2 id="co-delivery" className="co-section__title" tabIndex={-1}>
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
                        // A new key rebuilds the form: Stripe can't swap the session on a live one.
                        key={`pay-${payFormRetries}`}
                        stripe={stripeFor(config.stripe.publishableKey)}
                        options={{
                          mode: "payment",
                          amount: cents,
                          currency: "cad",
                          ...(customerSession && { customerSessionClientSecret: customerSession }),
                          appearance: { theme: "stripe", variables: { colorPrimary: "#e93e3a", borderRadius: "6px", fontFamily: "inherit" } },
                        }}
                      >
                        <StripePay canPay={canPay} total={totals.total} onInvalid={askForMissing} formOk={formOk} startCheckout={startCheckout} finish={finish} setError={setError} onLoadError={onPayFormError} />
                      </Elements>
                    ) : null}
                  </PayChoice>
                )}
                {config.paypal && (
                  <PayChoice id="paypal" method={method} setMethod={setMethod} title="PayPal" hint="Pay with your PayPal account or Pay Later">
                    <PayPalScriptProvider options={{ clientId: config.paypal.clientId, currency: "CAD", intent: "capture", components: "buttons" }}>
                      <PayPalPay canPay={canPay} total={totals.total} formOk={formOk} onInvalid={askForMissing} startCheckout={startCheckout} finish={finish} setError={setError} />
                    </PayPalScriptProvider>
                  </PayChoice>
                )}
              </div>
            )}
            <p className="co-muted co-legal">
              By placing your order, you agree to our <Link to="/refund-policy">refund policy</Link> and{" "}
              <Link to="/privacy-policy">privacy policy</Link>. We use your details only to process and deliver your order.
            </p>
          </section>
        </div>

      {missing && <MissingInfo {...missing} onClose={() => setMissing(null)} />}
    </div>
  );
}

/* The popup after clicking Pay with something missing. Closing it jumps
   to the first missing field. */
function MissingInfo({ items, note, onClose }) {
  const okRef = useRef(null);
  const close = () => {
    onClose();
    const target = items.find((item) => item.id) && document.getElementById(items.find((item) => item.id).id);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.focus({ preventScroll: true });
    }
  };
  useEffect(() => {
    okRef.current?.focus();
    const onKeyDown = (event) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="co-popup__overlay" onClick={close}>
      <div className="co-popup" role="alertdialog" aria-modal="true" aria-labelledby="co-popup-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="co-popup-title" className="co-popup__title">
          {items.length ? "Almost there" : "One moment"}
        </h2>
        {items.length ? (
          <>
            <p className="co-muted">To place your order, please add:</p>
            <ul className="co-popup__list">
              {items.map((item) => (
                <li key={item.label}>{item.label}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="co-muted">{note}</p>
        )}
        <button ref={okRef} type="button" className="btn btn--grad btn--block" onClick={close}>
          {items.length ? "Fill these in" : "OK"}
        </button>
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
function StripePay({ canPay, formOk, total, onInvalid, startCheckout, finish, setError, onLoadError }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  // Which payment tab is open (card, google_pay, apple_pay, link…) and
  // whether it's filled in, from the Payment Element's change events.
  const [method, setMethod] = useState({ type: "card", complete: false });

  async function pay(event) {
    event.preventDefault();
    if (!stripe || !elements) return;
    // Our own fields first, before anything from Stripe: elements.submit()
    // opens the Google Pay / Apple Pay sheet straight away, so calling it
    // first showed the wallet before the "please add…" popup.
    if (!formOk || !canPay) {
      const cardMissing = method.type === "card" && !method.complete;
      onInvalid(cardMissing ? [{ id: null, label: "Card details (see the payment form)" }] : []);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Now Stripe: checks the card (marking what's wrong in red), or opens
      // the wallet sheet for Google Pay / Apple Pay.
      const { error: cardError } = await elements.submit();
      if (cardError) {
        onInvalid([{ id: null, label: "Card details (see the payment form)" }]);
        return;
      }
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
      <PaymentElement
        options={{ layout: "tabs", fields: { billingDetails: { address: "if_required" } } }}
        onChange={(change) => setMethod({ type: change.value?.type || "card", complete: change.complete })}
        onLoadError={onLoadError}
      />
      <button type="submit" className="btn btn--grad btn--block btn--lg" style={{ marginTop: 18 }} disabled={busy || !stripe}>
        {busy ? "Processing…" : `Pay ${money(total)} CAD`}
      </button>
    </form>
  );
}

/* PayPal: its button opens PayPal's window. The order is saved when the
   window opens (createOrder) and captured when the shopper approves. */
function PayPalPay({ canPay, formOk, total, onInvalid, startCheckout, finish, setError }) {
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
          if (!formOk || !canPay) {
            onInvalid();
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
