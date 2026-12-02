import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useCurrency } from "../context/CurrencyContext";
import ShortsIcon from "./ShortsIcon";
import BuyAnotherSize from "./BuyAnotherSize";
import CartSizePicker from "./CartSizePicker";

/* The slide-over cart preview that opens automatically whenever something
   is added to the cart (see CartContext's addItem). "Checkout" below just
   hands off to the full /cart page, where payment actually happens.

   Motion: the backdrop fades and the panel glides in, then its contents
   flow into place one after another (header, each item, footer — the
   order comes from --i). Closing plays it in reverse before unmounting. */

const LEAVE_MS = 260; // keep in step with .cart-drawer--leaving in global.css

export default function CartDrawer() {
  const { items, totals, drawerOpen, closeDrawer, setQty, removeItem } = useCart();
  const { money } = useCurrency();
  // Stay mounted for the exit animation after the cart says "closed".
  const [shown, setShown] = useState(drawerOpen);
  const leaving = shown && !drawerOpen;

  useEffect(() => {
    if (drawerOpen) {
      setShown(true);
      return;
    }
    if (!shown) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setShown(false), reduce ? 0 : LEAVE_MS);
    return () => clearTimeout(timer);
  }, [drawerOpen, shown]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event) => event.key === "Escape" && closeDrawer();
    document.addEventListener("keydown", onKeyDown);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
    };
  }, [drawerOpen, closeDrawer]);

  if (!shown) return null;

  return (
    <div className={`cart-drawer-overlay${leaving ? " cart-drawer--leaving" : ""}`} onClick={closeDrawer}>
      <div
        className="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Cart"
        onClick={(event) => event.stopPropagation()}
      >
        {/* NATELA, a line, "Cart", a line, then the items. */}
        <div className="cart-drawer__head cart-drawer__flow" style={{ "--i": 0 }}>
          {/* The logo goes to the homepage, like the header's, and closes the cart. */}
          <Link
            to="/"
            onClick={() => {
              closeDrawer();
              // Already on the homepage: back up to the top.
              if (window.location.pathname === "/") window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            aria-label="Natela Fit home"
            className="cart-drawer__logo"
          >
            <img src="/images/natela-logo.png" alt="" className="brand-logo brand-logo--sm" />
          </Link>
          <button type="button" className="cart-drawer__close" onClick={closeDrawer} aria-label="Close">
            ×
          </button>
        </div>
        <div className="cart-drawer__title cart-drawer__flow" style={{ "--i": 1 }}>
          <h2 className="h3">Cart</h2>
        </div>

        <div className="cart-drawer__items">
          {items.length === 0 ? (
            <p className="muted cart-drawer__flow" style={{ padding: "32px 0", textAlign: "center", "--i": 2 }}>
              Your cart is empty.
            </p>
          ) : (
            items.map((item, index) => (
              <div key={item.key} className="cart-item cart-drawer__flow" style={{ padding: "16px 0", "--i": index + 2 }}>
                {/* The photo opens that product's page (and closes the cart). */}
                <Link
                  to={`/product/${item.productId}`}
                  className="cart-thumb cart-thumb--link"
                  style={{ width: 72, height: 86 }}
                  onClick={closeDrawer}
                  aria-label={`View ${item.name}`}
                >
                  {item.image ? (
                    <img src={item.image} alt="" />
                  ) : (
                    <ShortsIcon size={34} stroke={2.4} />
                  )}
                </Link>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>{item.name}</span>
                    <span style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap" }}>
                      {money(item.price * item.qty)}
                    </span>
                  </div>
                  {/* Change the size here, just above the quantity. */}
                  <div style={{ marginTop: 8, marginBottom: "auto" }}>
                    <CartSizePicker item={item} compact />
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginTop: 10,
                    }}
                  >
                    <div className="qty">
                      <button onClick={() => setQty(item.key, item.qty - 1)} aria-label="Decrease quantity">
                        −
                      </button>
                      <span>{item.qty}</span>
                      <button onClick={() => setQty(item.key, item.qty + 1)} aria-label="Increase quantity">
                        +
                      </button>
                    </div>
                    <button
                      onClick={() => removeItem(item.key)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        fontSize: 11.5,
                        color: "var(--ink-muted)",
                        textDecoration: "underline",
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  <BuyAnotherSize item={item} />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Empty cart: "Back to shop" where Checkout would be. */}
        {items.length === 0 && (
          <div className="cart-drawer__footer cart-drawer__flow" style={{ "--i": 3 }}>
            <Link to="/" className="btn btn--grad btn--block" onClick={closeDrawer}>
              Back to shop
            </Link>
          </div>
        )}

        {items.length > 0 && (
          <div className="cart-drawer__footer cart-drawer__flow" style={{ "--i": items.length + 2 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 14.5,
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              <span>Subtotal</span>
              <span>{money(totals.subtotal)}</span>
            </div>
            <Link to="/cart" className="btn btn--grad btn--block" onClick={closeDrawer}>
              Checkout
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
