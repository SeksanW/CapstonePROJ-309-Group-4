import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CartSizePicker from "../components/CartSizePicker";
import ShippingPicker from "../components/ShippingPicker";
import { useCart, money as moneyCad, MAX_QTY_PER_LINE, BUNDLE_DEAL_ENABLED } from "../context/CartContext";
import { useCurrency } from "../context/CurrencyContext";
import { useProducts } from "../context/ProductsContext";
import { useAuth, isVerified } from "../context/AuthContext";
import { api } from "../lib/api";
import { track, visitId, emailClick } from "../lib/analytics";
import ShortsIcon from "../components/ShortsIcon";

/* SCRUM-5 — Cart.
   Checkout works signed in (a verified account: the order lands in
   their order history and Stripe offers their saved cards) or as a
   guest with just an email, no account needed. A signed-in shopper who
   hasn't verified their email yet checks out the guest way. Either way, order-service
   prices the cart and sends the shopper to Stripe's hosted payment page.
   The bundle discount is worked out in CartContext for
   display; the server recalculates them.

   API calls (order-service, through the gateway):
     POST /orders/checkout        on "Checkout": sends only productId, size
                                  and qty per line (+ promo code, email offer,
                                  email-link tag); answers with Stripe's URL,
                                  or 409 listing every problem to fix
     GET  /orders/reminders/:id/:token   "Complete your order" email link:
                                  puts that cart back (useResumeLink)
   The live totals come from POST /orders/quote, sent by CartContext on
   every cart change, not from this page. Shipping is chosen here too
   (ShippingPicker): where it ships, then a delivery option with its live
   price. Checkout sends that option and the price shown; Stripe then
   offers only that option at that price, in CAD, so the total the
   shopper saw is the total they pay. */

const EMAIL_RE = /^\S+@\S+\.\S+$/;

/* Turns order-service's 409 details into lines the shopper can act on. */
function describeProblem(problem, items) {
  const item = items.find((cartItem) => cartItem.productId === problem.productId && cartItem.size === problem.size);
  const name = item ? `${item.name} (size ${problem.size})` : `An item (size ${problem.size})`;
  if (problem.reason === "insufficient_stock") {
    return problem.available === 0
      ? `${name} is sold out — remove it to continue.`
      : `${name}: only ${problem.available} left — lower the quantity to continue.`;
  }
  return `${name} is no longer available — remove it to continue.`;
}

/* The "Complete your order" link in the abandoned-checkout email opens
   /cart?resume=<order>&t=<token>. The items still for sale are put back
   (anything already in the cart is left as it is), then the link is
   taken out of the address bar. */
function useResumeLink() {
  const { items, addItem, setOffer } = useCart();
  const [params, setParams] = useSearchParams();
  const [note, setNote] = useState(null); // { text, tone }
  const done = useRef(false);
  const id = params.get("resume");
  const token = params.get("t");

  useEffect(() => {
    if (!id || !token || done.current) return;
    done.current = true;
    setNote({ text: "Bringing back your cart…", tone: "info" });
    api(`/orders/reminders/${encodeURIComponent(id)}/${encodeURIComponent(token)}`)
      .then(({ items: saved, soldOut, offer }) => {
        for (const savedItem of saved) {
          if (items.some((item) => item.productId === savedItem.productId && item.size === savedItem.size)) continue;
          addItem({ id: savedItem.productId, name: savedItem.name, price: savedItem.price, sport: savedItem.sport, image: savedItem.image }, savedItem.size, savedItem.qty, { openDrawer: false });
        }
        // The email's discount (if any) comes with the cart.
        if (offer) setOffer({ id, token, ...offer });
        if (!saved.length) setNote({ text: "Sorry, everything from that cart has sold out since.", tone: "warn" });
        else if (soldOut) setNote({ text: "Your cart is back. Some items sold out since, so they aren't included.", tone: "ok" });
        else setNote({ text: "Your cart is back, right where you left it.", tone: "ok" });
      })
      .catch(() => setNote({ text: "That link has expired. Your cart is shown as it is.", tone: "warn" }))
      .finally(() => setParams({}, { replace: true }));
    // Runs once per link; `items` is only read to skip lines already there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  if (!note) return null;
  return (
    <div className={`notice resume-note resume-note--${note.tone}`} role="status" style={{ marginBottom: 24 }}>
      {note.text}
    </div>
  );
}

/* "30% off" / "$15 off". */
const offerLabel = (offer) => (offer.kind === "percent" ? `${offer.value}% off` : `$${offer.value} off`);
const offerEnds = (offer) => new Date(offer.expiresAt).toLocaleDateString("en-CA", { month: "long", day: "numeric" });

/* The welcome-back discount from the email: applied, or how many more
   pairs it needs. Also says when one was dropped (expired, used). */
function OfferBanner() {
  const { offer, clearOffer, offerNotice, dismissOfferNotice } = useCart();
  if (!offer && !offerNotice) return null;
  if (!offer) {
    return (
      <div className="notice offer-banner offer-banner--gone" role="status">
        <div style={{ flex: 1 }}>{offerNotice}, so it's been removed from your cart.</div>
        <button className="offer-banner__x" onClick={dismissOfferNotice} aria-label="Dismiss">
          ×
        </button>
      </div>
    );
  }
  return (
    <div className={`notice offer-banner${offer.applied ? " is-applied" : ""}`} role="status">
      <div className="offer-banner__tag">{offerLabel(offer)}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600 }}>
          {offer.applied
            ? "Your welcome-back discount is applied"
            : `Add ${offer.missingPairs} more ${offer.missingPairs === 1 ? "pair" : "pairs"} to get your discount`}
        </div>
        <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
          From our email: {offerLabel(offer)} {offer.minPairs > 1 ? `${offer.minPairs}+ pairs` : "your order"}, until {offerEnds(offer)}. Checkout with the
          same email it was sent to.
        </div>
      </div>
      <button className="offer-banner__x" onClick={clearOffer} aria-label="Remove discount" title="Remove discount">
        ×
      </button>
    </div>
  );
}

/* "Promo code" under the order summary: type a code, Apply. The server
   checks it with the cart's next quote; the result shows here. */
function PromoField() {
  const { promo, applyPromo, removePromo, promoError, setPromoError, totals } = useCart();
  const { money } = useCurrency();
  const [code, setCode] = useState("");

  if (promo) {
    const label = promo.kind === "percent" ? `${promo.value}% off` : promo.kind ? `${money(promo.value)} off` : "";
    let note;
    if (!promo.checked) note = "Checking…";
    else if (promo.applied) note = promo.description || `${label} applied`;
    else if (promo.spendMore > 0) note = `Spend ${money(promo.spendMore)} more to use this code`;
    else if (totals.offerDiscount > 0 || totals.bundleDiscount > 0) note = "You already have a bigger discount, so that one is used";
    else note = label;
    return (
      <div className={`promo-applied${promo.applied ? " is-on" : ""}`} role="status">
        <div>
          <strong className="promo-applied__code">{promo.code}</strong>
          {label && <span className="promo-applied__label"> · {label}</span>}
          <div className="promo-applied__note">{note}</div>
        </div>
        <button type="button" className="link-btn" onClick={removePromo}>
          Remove
        </button>
      </div>
    );
  }

  return (
    <form
      className="promo-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.trim()) applyPromo(code);
        setCode("");
      }}
    >
      <label htmlFor="promo-code" className="promo-form__label">
        Promo code
      </label>
      <div className="promo-form__row">
        <input
          id="promo-code"
          className="fld"
          value={code}
          onChange={(event) => (setCode(event.target.value), promoError && setPromoError(null))}
          placeholder="Enter code"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={40}
        />
        <button type="submit" className="btn btn--outline" disabled={!code.trim()}>
          Apply
        </button>
      </div>
      {promoError && (
        <div className="promo-form__error" role="alert">
          {promoError}.
        </div>
      )}
    </form>
  );
}

export default function Cart() {
  const {
    items,
    removeItem,
    setQty,
    totals,
    checkingPrices,
    cartProblems,
    offer,
    clearOffer,
    promo,
    removePromo,
    setPromoError,
    shipTo,
    shipping,
    shippingMethod,
    readyToCheckout,
    refreshQuote,
  } = useCart();
  const chosenShipping = shipping?.options.find((option) => option.id === shippingMethod) ?? null;
  const resumeNote = useResumeLink();
  const { money, currency, ratesDate } = useCurrency();
  const { products } = useProducts();
  const { user, ready } = useAuth();
  const accountCheckout = isVerified(user);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);
  const [guestEmail, setGuestEmail] = useState("");
  const guestEmailValid = EMAIL_RE.test(guestEmail.trim());
  // The email box only complains once the shopper has left it, not while
  // they're still typing the first letters (D-GS-033).
  const [guestEmailTouched, setGuestEmailTouched] = useState(false);
  const guestEmailError = !guestEmailTouched || guestEmailValid
    ? null
    : guestEmail.trim()
      ? "Please enter a valid email, like name@example.com."
      : "Enter your email to check out as a guest.";

  /* The problems listed are about the cart as it was — clear them once
     the shopper changes it. */
  useEffect(() => setCheckoutError(null), [items]);

  useEffect(() => {
    track("cart_view");
  }, []);

  // Not verified yet: fill in their email for the guest checkout.
  useEffect(() => {
    if (user?.email && !accountCheckout) setGuestEmail((prevGuestEmail) => prevGuestEmail || user.email);
  }, [user, accountCheckout]);

  async function proceedToCheckout() {
    setCheckoutError(null);
    setCheckingOut(true);
    try {
      const token = accountCheckout ? await user.getIdToken() : undefined;
      const { url, orderId } = await api("/orders/checkout", {
        method: "POST",
        token,
        body: {
          items: items.map(({ productId, size, qty }) => ({ productId, size, qty })),
          ...(!accountCheckout && { guestEmail: guestEmail.trim() }),
          ...(offer && { offer: { id: offer.id, token: offer.token } }),
          ...(promo && { promoCode: promo.code }),
          // The marketing email they came from, so the sale counts for it.
          ...(emailClick() && { marketing: emailClick() }),
          analyticsSessionId: visitId(),
          // Where it ships, the delivery option and the price the cart
          // showed: checkout refuses if that price has changed since.
          shipTo: { country: shipTo.country, postalCode: shipTo.postalCode.trim() },
          shippingMethod,
          shippingPrice: totals.shipping,
        },
      });
      track("checkout_start", { orderId, value: totals.total });
      window.location.assign(url); // Stripe's payment page
    } catch (err) {
      // The discount can't be used (wrong email, expired…): say why and
      // drop it, so the next try shows the real total.
      if (err.details?.[0]?.reason === "shipping") {
        // The delivery option or its price changed since the cart showed
        // it: price it again and let the shopper look before paying.
        refreshQuote();
        setCheckoutError({ status: err.status, message: err.message });
      } else if (err.details?.[0]?.reason === "offer") {
        clearOffer();
        setCheckoutError({ status: err.status, message: `${err.message}. It's been removed; check your total and try again.` });
      } else if (err.details?.[0]?.reason === "promo") {
        // Same for a promo code (already used by this email, just ended…).
        removePromo();
        setPromoError(err.message);
        setCheckoutError({ status: err.status, message: `${err.message}, so it's been removed. Check your total and try again.` });
      } else {
        setCheckoutError(err);
      }
      setCheckingOut(false);
    }
  }

  /* Stand-in for the AI recommendation service (course Requirement 05).
     Today it just suggests live products that are not already in the
     cart. Swap this for a call to ai-service when it exists. */
  const inCart = new Set(items.map((item) => item.productId));
  const recommendations = products
    .filter((product) => product.status === "live" && !inCart.has(product.id))
    .slice(0, 3);

  if (items.length === 0) {
    return (
      <div className="page" style={{ paddingBlock: 64 }}>
        <h1 className="h1" style={{ fontSize: "2rem", marginBottom: 8 }}>
          Your cart
        </h1>
        {resumeNote}
        <div className="panel empty" style={{ marginTop: 32 }}>
          <div style={{ marginBottom: 18, display: "flex", justifyContent: "center" }}>
            <ShortsIcon size={64} />
          </div>
          <p style={{ fontWeight: 500, marginBottom: 6, color: "var(--ink)" }}>
            Nothing in your cart yet
          </p>
          <p style={{ fontSize: 13.5, marginBottom: 22 }}>
            Pick a pair and a size to get started.
          </p>
          <Link to="/" className="btn btn--grad">
            Shop all shorts
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ paddingBlock: 44 }}>
      <h1 className="h1" style={{ fontSize: "2rem", marginBottom: 4 }}>
        Your cart
      </h1>
      <p className="muted" style={{ marginBottom: 34 }}>
        {totals.count} {totals.count === 1 ? "item" : "items"} · prices in
        Canadian dollars
      </p>
      {resumeNote}
      <OfferBanner />

      <div className="cart-split">
        {/* ---------- LEFT: ITEMS ---------- */}
        <div>
          {items.map((item) => (
            <div key={item.key} className="cart-item">
              {/* The photo opens that product's page. */}
              <Link to={`/product/${item.productId}`} className="cart-thumb cart-thumb--link" aria-label={`View ${item.name}`}>
                {item.image ? (
                  <img src={item.image} alt="" />
                ) : (
                  <ShortsIcon size={52} stroke={2} />
                )}
              </Link>

              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 16,
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{item.name}</span>
                  <span style={{ fontSize: 15, fontWeight: 600, whiteSpace: "nowrap" }}>
                    {money(item.price * item.qty)}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: "var(--ink-muted)", marginBottom: "auto" }}>
                  {item.sport}
                </div>

                {/* Change the size here, just above the quantity. */}
                <div style={{ marginTop: 14 }}>
                  <CartSizePicker item={item} />
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginTop: 12,
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div className="qty">
                    <button
                      onClick={() => setQty(item.key, item.qty - 1)}
                      aria-label="Decrease quantity"
                    >
                      −
                    </button>
                    <span>{item.qty}</span>
                    <button
                      onClick={() => setQty(item.key, item.qty + 1)}
                      disabled={item.qty >= MAX_QTY_PER_LINE}
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>
                  <button
                    onClick={() => removeItem(item.key)}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      fontSize: 12.5,
                      color: "var(--ink-muted)",
                      textDecoration: "underline",
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* Bundle deal messages — hidden while the deal is switched off. */}
          {BUNDLE_DEAL_ENABLED && (
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 22 }}>
            {totals.bundleDiscount > 0 ? (
              <div className="notice">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="var(--brand-red)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 2 }}>
                    Bundle deal applied — {money(totals.bundleDiscount)} off
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
                    Any two pairs. Already included in your total.
                  </div>
                </div>
              </div>
            ) : (
              <div className="notice" style={{ background: "#fff", borderColor: "var(--line)" }}>
                <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>
                  Add one more pair to save {money(30)} with the bundle deal.
                </div>
              </div>
            )}
          </div>
          )}

          <div style={{ marginTop: 26 }}>
            <Link to="/" style={{ fontSize: 13.5, fontWeight: 500, borderBottom: "1px solid var(--ink)" }}>
              ← Continue shopping
            </Link>
          </div>
        </div>

        {/* ---------- RIGHT: SUMMARY ---------- */}
        <div>
          <div className="panel" style={{ padding: 26 }}>
            <h2 className="h3" style={{ marginBottom: 22 }}>
              Order summary
            </h2>

            <PromoField />

            <ShippingPicker money={money} />

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                paddingBottom: 18,
                borderBottom: "1px solid var(--line)",
              }}
            >
              <div className="summary-row">
                <span>Subtotal</span>
                <span>{money(totals.subtotal)}</span>
              </div>
              {totals.bundleDiscount > 0 && (
                <div className="summary-row" style={{ color: "var(--brand-red)" }}>
                  <span>Bundle discount</span>
                  <span style={{ fontWeight: 500 }}>
                    −{money(totals.bundleDiscount)}
                  </span>
                </div>
              )}
              {totals.offerDiscount > 0 && (
                <div className="summary-row" style={{ color: "var(--brand-red)" }}>
                  <span>Welcome-back discount</span>
                  <span style={{ fontWeight: 500 }}>−{money(totals.offerDiscount)}</span>
                </div>
              )}
              {totals.promoDiscount > 0 && (
                <div className="summary-row" style={{ color: "var(--brand-red)" }}>
                  <span>Promo code {promo?.code}</span>
                  <span style={{ fontWeight: 500 }}>−{money(totals.promoDiscount)}</span>
                </div>
              )}
              <div className="summary-row">
                <span>Shipping{chosenShipping ? ` (${[chosenShipping.carrier, chosenShipping.service].filter(Boolean).join(" ")})` : ""}</span>
                <span>{totals.shippingChosen ? (totals.shipping === 0 ? "Free" : money(totals.shipping)) : "Choose above"}</span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                padding: "18px 0 4px",
              }}
            >
              <span style={{ fontSize: 15, fontWeight: 600 }}>Total</span>
              <span style={{ fontSize: "1.5rem", fontWeight: 700, letterSpacing: "-0.02em" }}>
                {money(totals.total)}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-faint)", marginBottom: 24 }}>
              {checkingPrices && <div aria-live="polite">Checking prices…</div>}
              {currency === "CAD"
                ? "Canadian dollars. This is the total you'll pay at checkout."
                : `Approximate ${currency} prices${ratesDate ? ` (exchange rate of ${ratesDate})` : ""}. You'll be charged exactly ${moneyCad(totals.total)} CAD at checkout.`}
              {shipTo.country !== "CA" && " Import duties or taxes, if any, are collected by the carrier on delivery."}
            </div>

            {/* The server's quote found lines that can't be ordered (sold
                out, removed). Shown before checkout so the shopper can fix
                the cart first; checkout would refuse with the same list. */}
            {cartProblems.length > 0 && !checkoutError && (
              <div
                role="alert"
                className="notice"
                style={{ marginBottom: 14, flexDirection: "column", alignItems: "flex-start", gap: 4 }}
              >
                {cartProblems.map((problem) => (
                  <div key={`${problem.productId}__${problem.size}`} style={{ fontSize: 13, color: "var(--brand-red)" }}>
                    {describeProblem(problem, items)}
                  </div>
                ))}
              </div>
            )}

            {checkoutError && (
              <div
                role="alert"
                className="notice"
                style={{ marginBottom: 14, flexDirection: "column", alignItems: "flex-start", gap: 4 }}
              >
                {/* Only a 409 lists cart problems; other errors (e.g. a 400)
                    have a differently shaped `details`, so show the message. */}
                {checkoutError.status === 409 && checkoutError.details?.length ? (
                  checkoutError.details.map((problem) => (
                    <div key={`${problem.productId}__${problem.size}`} style={{ fontSize: 13, color: "var(--brand-red)" }}>
                      {describeProblem(problem, items)}
                    </div>
                  ))
                ) : (
                  <div style={{ fontSize: 13, color: "var(--brand-red)" }}>
                    {checkoutError.message || "Checkout didn't start. Please try again."}
                  </div>
                )}
              </div>
            )}

            {!accountCheckout && (
              <div style={{ marginBottom: 14 }}>
                <label
                  htmlFor="guestEmail"
                  style={{ display: "block", fontSize: 12.5, fontWeight: 500, marginBottom: 6 }}
                >
                  Email for your receipt and order updates
                </label>
                <input
                  id="guestEmail"
                  type="email"
                  className="fld"
                  placeholder="you@example.com"
                  value={guestEmail}
                  onChange={(event) => setGuestEmail(event.target.value)}
                  onBlur={() => setGuestEmailTouched(true)}
                  autoComplete="email"
                  aria-invalid={Boolean(guestEmailError)}
                  aria-describedby={guestEmailError ? "guestEmailError" : undefined}
                />
                {guestEmailError && (
                  <p id="guestEmailError" className="account-error" role="alert" style={{ fontSize: 12.5, marginTop: 6 }}>
                    {guestEmailError}
                  </p>
                )}
              </div>
            )}

            <button
              className="btn btn--grad btn--block btn--lg"
              onClick={proceedToCheckout}
              /* Until Firebase has restored the session, `user` is null even
                 for a signed-in shopper, and it'd wrongly ask for an email. */
              disabled={checkingOut || !ready || !readyToCheckout || checkingPrices || (!accountCheckout && !guestEmailValid)}
            >
              {checkingOut ? "Starting checkout…" : accountCheckout ? "Proceed to checkout" : "Checkout as guest"}
            </button>
            <div
              style={{
                textAlign: "center",
                fontSize: 12,
                color: "var(--ink-faint)",
                margin: "10px 0 0",
              }}
            >
              {accountCheckout ? (
                `Signed in as ${user.email}`
              ) : user ? (
                <>
                  Signed in as {user.email}, not verified yet, so this goes through as a guest order.{" "}
                  <Link to="/account" style={{ textDecoration: "underline" }}>
                    Verify your email
                  </Link>{" "}
                  to save orders to your account.
                </>
              ) : (
                <>
                  Have an account?{" "}
                  <Link to="/account/sign-in?next=/cart" style={{ textDecoration: "underline" }}>
                    Sign in
                  </Link>{" "}
                  or{" "}
                  <Link to="/account/sign-in?mode=create&next=/cart" style={{ textDecoration: "underline" }}>
                    create one
                  </Link>{" "}
                  to track orders and save cards.
                </>
              )}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                marginTop: 20,
                paddingTop: 18,
                borderTop: "1px solid var(--line)",
                fontSize: 11.5,
                color: "var(--ink-faint)",
                lineHeight: 1.5,
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
              Secure checkout. Card details are handled by our payment provider
              and never stored by Natela Fit.
            </div>
          </div>
        </div>
      </div>

      {/* ---------- RECOMMENDATIONS (AI slot) ---------- */}
      {recommendations.length > 0 && (
        <div style={{ marginTop: 64, paddingTop: 44, borderTop: "1px solid var(--line)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 5 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--brand-red)" aria-hidden="true">
              <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2z" />
            </svg>
            <h2 className="h3">Complete your kit</h2>
          </div>
          <p className="muted" style={{ marginBottom: 24 }}>
            Matched to what's in your cart.
          </p>
          <div className="grid grid--3">
            {recommendations.map((product) => (
              <div
                key={product.id}
                className="panel"
                style={{ display: "flex", gap: 16, padding: 14, alignItems: "center" }}
              >
                <div
                  style={{
                    width: 78,
                    height: 92,
                    flexShrink: 0,
                    background: "var(--surface-grey)",
                    borderRadius: "var(--radius)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ShortsIcon size={38} stroke={2.4} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 500, marginBottom: 4 }}>
                    {product.name}
                  </div>
                  <div style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 11 }}>
                    {money(product.price)}
                  </div>
                  <Link to="/" className="btn btn--quiet">
                    View
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
