import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { load, save } from "../lib/localStore";
import { track } from "../lib/analytics";
import { api } from "../lib/api";

const STORAGE_KEY = "natela.cart";
/* The discount from an abandoned-checkout email, when the shopper came
   back through its link: { id, token, kind, value, minPairs, expiresAt }.
   Only the id + token go to the server, which decides whether it applies
   (it also checks the email at checkout). */
const OFFER_KEY = "natela.offer";
/* A promo code typed in the cart: { code } at first, then filled in from
   the server's answer { kind, value, minSubtotal, description, endsOn }.
   The server checks it on every quote and again at checkout. */
const PROMO_KEY = "natela.promo";

/* ---------------------------------------------------------
   CartContext — the cart, and the money maths.

   Rules that came from the client brief:
     · Bundle deal: buy any 2 pairs, take $30 off (switched off for now,
       see BUNDLE_DEAL_ENABLED below)
     · Shipping is a flat $14, free once the order reaches $150
     · No sales tax (GST was removed 2026-11-29), prices in CAD
     · A promo code (dated, set by the owners) or an email offer: only
       the biggest discount applies, the same as the server

   The totals the cart shows come from the server: every change to the
   cart asks order-service (POST /orders/quote) to price it with the
   real prices from the database, the same way checkout does. Until
   that answer arrives (or if it can't be reached) the cart shows a
   local estimate using the same rules. Checkout itself always
   re-prices on the server, so what Stripe charges is never the
   browser's number.
   --------------------------------------------------------- */

const CartContext = createContext(null);

/* "Any 2 pairs, $30 off". No deal is running right now, so it's switched
   off: no discount, and nothing about it shows on the site. To run it,
   set this to true AND set BUNDLE_DEAL_ENABLED=true for order-service
   (backend), so checkout charges the same as the cart shows. */
export const BUNDLE_DEAL_ENABLED = false;

const BUNDLE_MIN_ITEMS = 2;
const BUNDLE_DISCOUNT = 30;
const FLAT_SHIPPING = 14;
const FREE_SHIPPING_OVER = 150;
const QUOTE_DELAY_MS = 300; // quick +/− clicks send one quote, not several
const NO_PROBLEMS = [];

/* order-service rejects more than this per cart line. */
export const MAX_QTY_PER_LINE = 20;

/* One cart line is identified by product + size, not product alone,
   so a medium and a large of the same shorts are separate lines. */
const lineKey = (productId, size) => `${productId}__${size}`;

export function CartProvider({ children }) {
  /* Kept in the browser so it survives a refresh and the trip to
     Stripe and back. Shoppers can fill it before signing in. */
  const [items, setItems] = useState(() => load(STORAGE_KEY, []));
  const [offer, setOffer] = useState(() => {
    const saved = load(OFFER_KEY, null);
    return saved && Date.parse(saved.expiresAt) > Date.now() ? saved : null;
  });
  // Why the offer was dropped (expired, used…), for the cart to show once.
  const [offerNotice, setOfferNotice] = useState(null);
  const [promo, setPromo] = useState(() => load(PROMO_KEY, null));
  // Why a promo code was refused ("That promo code has expired"…).
  const [promoError, setPromoError] = useState(null);

  useEffect(() => {
    save(PROMO_KEY, promo);
  }, [promo]);

  useEffect(() => {
    save(OFFER_KEY, offer);
  }, [offer]);
  // Slide-over cart (CartDrawer), opened automatically whenever something
  // is added.
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    save(STORAGE_KEY, items);
  }, [items]);

  /* The server's price for the current cart: { key, totals, problems }.
     `key` says which cart it priced, so an answer for an older cart is
     never shown against a newer one. */
  const [quote, setQuote] = useState(null);
  const linesKey = JSON.stringify([items.map((item) => [item.productId, item.size, item.qty]), offer?.token ?? null, promo?.code ?? null]);

  useEffect(() => {
    if (items.length === 0) {
      setQuote(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api("/orders/quote", {
        method: "POST",
        body: {
          items: items.map(({ productId, size, qty }) => ({ productId, size, qty })),
          ...(offer && { offer: { id: offer.id, token: offer.token } }),
          ...(promo && { promoCode: promo.code }),
        },
      })
        .then((data) => {
          if (cancelled) return;
          // The server says the offer can't be used any more: drop it.
          if (data.offer && !data.offer.valid) {
            setOffer(null);
            setOfferNotice(data.offer.problem);
            return;
          }
          // Same for a promo code that isn't valid (or not right now).
          if (data.promo && !data.promo.valid) {
            setPromo(null);
            setPromoError(data.promo.problem);
            return;
          }
          if (data.promo) {
            const { code, kind, value, minSubtotal, description, endsOn } = data.promo;
            setPromo((prevPromo) => (prevPromo?.code === code ? { code, kind, value, minSubtotal, description, endsOn } : prevPromo));
          }
          setQuote({ key: linesKey, totals: data.totals, problems: [], offer: data.offer ?? null, promo: data.promo ?? null });
        })
        .catch((err) => {
          // 409 lists what can't be ordered (sold out, removed); anything
          // else (offline…) just leaves the local estimate showing.
          if (!cancelled) {
            setQuote({ key: linesKey, totals: null, problems: err.status === 409 ? err.details ?? [] : [] });
          }
        });
    }, QUOTE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // linesKey covers every change to items that affects the price.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesKey]);

  /* The item just added, for the small "Added to cart" card under the
     header (AddedToast) — set when addItem is called with `notify`. `id`
     changes on every add, so adding the same thing twice shows it again. */
  const [lastAdded, setLastAdded] = useState(null);

  /* `openDrawer: false` from the full cart page itself — popping the
     drawer open there would just cover the cart it's already showing.
     `notify: true` (product-card quick add) shows the small "Added to
     cart" card instead of opening the drawer. */
  function addItem(product, size, qty = 1, { openDrawer = true, notify = false } = {}) {
    track("add_to_cart", { productId: product.id, name: product.name, price: product.price, value: product.price * qty });
    const key = lineKey(product.id, size);
    setItems((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        return prev.map((item) =>
          item.key === key ? { ...item, qty: Math.min(MAX_QTY_PER_LINE, item.qty + qty) } : item
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          name: product.name,
          price: product.price,
          size,
          sport: product.sport,
          image: product.image,
          qty,
        },
      ];
    });
    if (openDrawer) setDrawerOpen(true);
    if (notify) {
      setLastAdded({ id: Date.now(), productId: product.id, name: product.name, image: product.image, size, qty });
    }
  }

  function removeItem(key) {
    setItems((prev) => prev.filter((item) => item.key !== key));
  }

  function setQty(key, qty) {
    if (qty < 1) return removeItem(key);
    const capped = Math.min(MAX_QTY_PER_LINE, qty);
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, qty: capped } : item)));
  }

  /* A different size for a cart line (the size picker in the cart). It
     keeps its place in the list; if that size is already in the cart the
     two lines become one. `stock` (if known) caps the quantity. */
  function changeSize(key, size, stock) {
    setItems((prev) => {
      const line = prev.find((item) => item.key === key);
      if (!line || line.size === size) return prev;
      const newKey = lineKey(line.productId, size);
      const cap = (requested) => Math.max(1, Math.min(MAX_QTY_PER_LINE, stock > 0 ? stock : MAX_QTY_PER_LINE, requested));
      const existing = prev.find((item) => item.key === newKey);
      if (existing) {
        return prev
          .filter((item) => item.key !== key)
          .map((item) => (item.key === newKey ? { ...item, qty: cap(item.qty + line.qty) } : item));
      }
      return prev.map((item) => (item.key === key ? { ...item, key: newKey, size, qty: cap(item.qty) } : item));
    });
  }

  function clear() {
    setItems([]);
    setOffer(null);
    setPromo(null);
  }

  /* Local estimate, same rules as order-service's pricing.js. */
  const estimate = useMemo(() => {
    const count = items.reduce((sum, item) => sum + item.qty, 0);
    const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    const bundleDeal = BUNDLE_DEAL_ENABLED && count >= BUNDLE_MIN_ITEMS ? BUNDLE_DISCOUNT : 0;
    // Same rule as the server: one discount, whichever is bigger.
    const fromOffer =
      offer && count >= offer.minPairs
        ? Math.min(subtotal, offer.kind === "percent" ? Math.round(subtotal * offer.value) / 100 : offer.value)
        : 0;
    // A promo code the server has already checked (kind/value known).
    const fromPromo =
      promo?.kind && subtotal > 0 && subtotal >= (promo.minSubtotal || 0)
        ? Math.min(subtotal, promo.kind === "percent" ? Math.round(subtotal * promo.value) / 100 : promo.value)
        : 0;
    const options = { offer: fromOffer, promo: fromPromo, bundle: bundleDeal };
    const best = Object.keys(options).reduce((bestKey, candidateKey) => (options[candidateKey] > options[bestKey] ? candidateKey : bestKey));
    const pick = (key) => (best === key && options[key] > 0 ? options[key] : 0);
    const offerDiscount = pick("offer");
    const promoDiscount = pick("promo");
    const bundleDiscount = pick("bundle");
    const afterDiscount = Math.max(0, subtotal - bundleDiscount - offerDiscount - promoDiscount);
    const shipping = count === 0 || afterDiscount >= FREE_SHIPPING_OVER ? 0 : FLAT_SHIPPING;
    const tax = 0;
    const total = afterDiscount + shipping;

    return {
      count,
      subtotal,
      bundleDiscount,
      offerDiscount,
      promoDiscount,
      shipping,
      tax,
      total,
    };
  }, [items, offer, promo]);

  const current = quote?.key === linesKey ? quote : null;
  const totals = current?.totals ?? estimate;
  // True once the shown totals are the server's for exactly this cart.
  const totalsFromServer = Boolean(current?.totals);
  // A quote for this cart is still on its way.
  const checkingPrices = items.length > 0 && !current;
  // Lines the server says can't be ordered right now (409 details).
  const cartProblems = current?.problems?.length ? current.problems : NO_PROBLEMS;
  // The offer as the cart should show it: applied, or how many more pairs
  // it needs (from the server's quote, or worked out locally meanwhile).
  const offerState = offer
    ? {
        ...offer,
        applied: (totals.offerDiscount || 0) > 0,
        missingPairs: Math.max(0, offer.minPairs - totals.count),
      }
    : null;
  // The promo code as the cart shows it: applied, or why not yet.
  const promoState = promo
    ? {
        ...promo,
        checked: Boolean(promo.kind),
        applied: (totals.promoDiscount || 0) > 0,
        spendMore: promo.kind ? Math.max(0, (promo.minSubtotal || 0) - totals.subtotal) : 0,
      }
    : null;

  const value = useMemo(
    () => ({
      items,
      addItem,
      removeItem,
      setQty,
      changeSize,
      clear,
      totals,
      totalsFromServer,
      checkingPrices,
      cartProblems,
      offer: offerState,
      setOffer: (nextOffer) => {
        setOffer(nextOffer);
        setOfferNotice(null);
      },
      clearOffer: () => setOffer(null),
      offerNotice,
      dismissOfferNotice: () => setOfferNotice(null),
      promo: promoState,
      applyPromo: (code) => {
        setPromo({ code: String(code).trim().toUpperCase() });
        setPromoError(null);
      },
      removePromo: () => setPromo(null),
      promoError,
      setPromoError,
      drawerOpen,
      lastAdded,
      dismissAdded: () => setLastAdded(null),
      openDrawer: () => setDrawerOpen(true),
      closeDrawer: () => setDrawerOpen(false),
    }),
    [items, totals, totalsFromServer, checkingPrices, cartProblems, offerState?.applied, offerState?.missingPairs, offer, offerNotice, promo, promoState?.applied, promoState?.spendMore, promoError, drawerOpen, lastAdded]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

/* Money formatter used everywhere, so CAD formatting is consistent. */
export function money(amount) {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(amount);
}
