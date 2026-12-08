import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useCurrency } from "../context/CurrencyContext";
import { sizesOf } from "../data/products";
import ShortsIcon from "./ShortsIcon";
import { imageSrcSet, sizedImage } from "../lib/images";

/* One product tile. Reused on the store grid and anywhere else
   products are listed — this is the most repeated piece in the app.

   Photo, name and price (sale price shown with the old price struck
   through), all linking to the product page. A small "+" square on the
   photo's bottom-right corner is a quick add: hover it (tap on touch
   screens) to show the sizes in an L around it (S, M to the left; L, XL
   above), click a size to add one to the cart.
   The square sits beside the links, not inside them — a button can't
   live inside a link. */

/* The gaps between the size squares let clicks through to the photo, so
   moving the mouse across one counts as leaving the menu. Closing waits
   this long and is cancelled when the mouse reaches another square, so
   going from "+" to a size doesn't snap the menu shut. */
const CLOSE_DELAY_MS = 250;

export default function ProductCard({ product }) {
  const { money } = useCurrency();
  const { addItem } = useCart();
  const [quickOpen, setQuickOpen] = useState(false);
  const closeTimer = useRef(null);

  function cancelClose() {
    clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }
  function openSoon() {
    cancelClose();
    setQuickOpen(true);
  }
  function closeSoon() {
    cancelClose();
    closeTimer.current = setTimeout(() => setQuickOpen(false), CLOSE_DELAY_MS);
  }
  useEffect(() => cancelClose, []); // no timer left running after the card goes away

  const onSale = product.comparePrice && product.comparePrice > product.price;
  const href = `/product/${product.id}`;
  const stockFor = (sizeName) => product.stock?.[sizeName] ?? 0;
  const sizes = sizesOf(product);
  const soldOut = sizes.every((size) => stockFor(size) === 0);
  // The quick-add fan has room for 4 sizes; more than that, pick on the product page.
  const quickAdd4 = sizes.length <= 4;

  function quickAdd(size) {
    // Shows the small "Added to cart" card under the header (AddedToast)
    // rather than opening the whole cart.
    addItem(product, size, 1, { openDrawer: false, notify: true });
    cancelClose();
    setQuickOpen(false);
  }

  return (
    <div className="card card--link">
      <div className="card__media">
        <Link to={href} className="card__photo-link" aria-label={product.name}>
          <div className="card__ph">
            {product.image ? (
              <img
                src={sizedImage(product.image, 800)}
                srcSet={imageSrcSet(product.image, [400, 600, 800, 1200])}
                sizes="(max-width: 760px) 50vw, 25vw"
                alt={product.name}
              />
            ) : (
              <ShortsIcon />
            )}
          </div>
        </Link>

        {!soldOut && quickAdd4 && (
          <div
            className={`quick-add${quickOpen ? " is-open" : ""}`}
            /* Hover only for a real mouse. On a phone a tap also fires an
               "enter", which opened the menu just before the tap's click
               toggled it shut again, so it took two taps. Taps now go
               only through the "+" button's click. */
            onPointerEnter={(event) => event.pointerType === "mouse" && openSoon()}
            onPointerLeave={(event) => event.pointerType === "mouse" && closeSoon()}
          >
            <div className="quick-add__sizes" role="group" aria-label={`Quick add ${product.name}`}>
              {sizes.map((size, slot) => {
                const inStock = stockFor(size) > 0;
                return (
                  <button
                    key={size}
                    type="button"
                    className={`quick-add__slot--${slot}`}
                    disabled={!inStock}
                    tabIndex={quickOpen ? 0 : -1}
                    aria-label={inStock ? `Add size ${size} to cart` : `Size ${size} is sold out`}
                    onClick={() => quickAdd(size)}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="quick-add__toggle"
              aria-label={quickOpen ? "Hide sizes" : `Quick add ${product.name}: choose a size`}
              aria-expanded={quickOpen}
              onClick={() => setQuickOpen((prevQuickOpen) => !prevQuickOpen)}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </div>
        )}
      </div>

      <Link to={href} className="card__text-link">
        <div className="card__name">{product.name}</div>

        <div className="card__price">
          {onSale ? (
            <>
              <span style={{ color: "var(--brand-red)", fontWeight: 600 }}>
                {money(product.price)}
              </span>{" "}
              <span
                style={{
                  color: "var(--ink-faint)",
                  textDecoration: "line-through",
                  fontSize: 13,
                }}
              >
                {money(product.comparePrice)}
              </span>
            </>
          ) : (
            money(product.price)
          )}
        </div>
      </Link>
    </div>
  );
}
