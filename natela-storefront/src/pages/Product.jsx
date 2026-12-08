import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useProducts } from "../context/ProductsContext";
import { useCart, MAX_QTY_PER_LINE } from "../context/CartContext";
import { useCurrency } from "../context/CurrencyContext";
import { SIZES, sizesOf } from "../data/products";
import ShortsIcon from "../components/ShortsIcon";
import ProductDescription from "../components/ProductDescription";
import SizeCareModal from "../components/SizeCareModal";
import RestockNotice from "../components/RestockNotice";
import ShareButton from "../components/ShareButton";
import { imageSrcSet, sizedImage } from "../lib/images";

/* /product/:id — one product. Reached by clicking a product card.

   Layout: breadcrumb on top; the big photo with a scrollable "more
   photos" strip on its right; details on the right (name, price, sizes
   with stock, the "Size chart & product care" popup button, quantity,
   the low-stock warning for the chosen size, Add to cart, description).

   Photos = the main `image` first, then `images` (added in the admin's
   "More photos"). The strip only shows when there's more than one. */

const LOW_STOCK = 5; // show "Low stock" at or below this many in the chosen size

export default function Product() {
  const { id } = useParams();
  // ?size=M (the back-in-stock email's link) picks that size.
  const [params] = useSearchParams();
  const linkedSize = SIZES.includes(params.get("size")) ? params.get("size") : null;
  const navigate = useNavigate();
  const { products, loading } = useProducts();
  const { addItem, openDrawer } = useCart();
  const { money, currency } = useCurrency();

  const product = products.find((candidate) => String(candidate.id) === String(id) && candidate.status === "live");

  const photos = useMemo(() => {
    if (!product) return [];
    // Main photo first, then the extra ones from the admin's "More photos".
    const extra = Array.isArray(product.images) ? product.images : [];
    return [...new Set([product.image, ...extra].filter(Boolean))];
  }, [product]);

  const [photo, setPhoto] = useState(0);
  const [size, setSize] = useState(null);
  const [qty, setQty] = useState(1);
  const [guideOpen, setGuideOpen] = useState(false);
  // Add-to-cart button: "idle" → "filling" (bar sweeps left to right) →
  // "added" ("Added to cart ✓"), then the cart panel opens.
  const [addState, setAddState] = useState("idle");
  const addTimers = useRef([]);

  const thumbsRef = useRef(null);

  // New product → start fresh, at the top of the page.
  useEffect(() => {
    setPhoto(0);
    setSize(linkedSize);
    setQty(1);
    setAddState("idle");
    window.scrollTo(0, 0);
  }, [id]);

  // Cancel a running add animation if the page goes away.
  useEffect(() => () => addTimers.current.forEach(clearTimeout), []);

  /* Previous / next photo, wrapping round at either end. Used by tapping
     the left/right half of the big photo and by the ← → keys. */
  const count = photos.length;
  const step = (dir) => setPhoto((prevPhoto) => (prevPhoto + dir + count) % count);

  /* Swipe (finger, or drag with a mouse) across the big photo: left for
     the next photo, right for the previous one. A swipe isn't also
     counted as a tap on the half it ends on. */
  const swipe = useRef(null);
  const swiped = useRef(false);
  const SWIPE_PX = 40;

  function onSwipeStart(event) {
    swiped.current = false;
    swipe.current = { x: event.clientX, y: event.clientY };
  }
  function onSwipeEnd(event) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || count < 2) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      swiped.current = true;
      step(dx < 0 ? 1 : -1);
    }
  }
  function tap(dir) {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    step(dir);
  }

  useEffect(() => {
    if (count < 2) return;
    const onKey = (event) => {
      const tag = event.target.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (event.key === "ArrowLeft") setPhoto((prevPhoto) => (prevPhoto - 1 + count) % count);
      if (event.key === "ArrowRight") setPhoto((prevPhoto) => (prevPhoto + 1) % count);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  // Keep the current thumbnail in view in the strip.
  useEffect(() => {
    const strip = thumbsRef.current;
    const active = strip?.children[photo];
    if (!strip || !active) return;
    const vertical = strip.scrollHeight > strip.clientHeight;
    if (vertical) {
      const top = active.offsetTop - strip.offsetTop;
      if (top < strip.scrollTop || top + active.offsetHeight > strip.scrollTop + strip.clientHeight) {
        strip.scrollTo({ top: top - (strip.clientHeight - active.offsetHeight) / 2, behavior: "smooth" });
      }
    } else {
      const left = active.offsetLeft - strip.offsetLeft;
      strip.scrollTo({ left: left - (strip.clientWidth - active.offsetWidth) / 2, behavior: "smooth" });
    }
  }, [photo]);

  if (loading) {
    return (
      <div className="pdp-bg">
        <div className="page pdp-empty">Loading…</div>
      </div>
    );
  }
  if (!product) {
    return (
      <div className="pdp-bg">
        <div className="page pdp-empty">
          <p>This product isn't available.</p>
          <Link to="/" className="btn btn--outline">
            Back to the shop
          </Link>
        </div>
      </div>
    );
  }

  const onSale = product.comparePrice && product.comparePrice > product.price;
  const stockFor = (sizeName) => product.stock?.[sizeName] ?? 0;
  const sizes = sizesOf(product);
  const soldOut = sizes.every((eachSize) => stockFor(eachSize) === 0);
  const left = size ? stockFor(size) : null;
  const sizeSoldOut = size !== null && left === 0;
  const maxQty = size ? Math.min(MAX_QTY_PER_LINE, left) : MAX_QTY_PER_LINE;

  function chooseSize(nextSize) {
    setSize(nextSize);
    if (addState === "added") setAddState("idle");
    setQty((prevQty) => Math.max(1, Math.min(prevQty, Math.min(MAX_QTY_PER_LINE, stockFor(nextSize)))));
  }

  /* Adds straight away, then plays the button animation before opening
     the cart panel (so the panel doesn't cover it). Timings match
     .pdp__add in global.css. */
  function handleAdd() {
    if (!size || addState === "filling") return;
    addItem(product, size, qty, { openDrawer: false });
    addTimers.current.forEach(clearTimeout);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setAddState("added");
      openDrawer();
      return;
    }
    setAddState("filling");
    addTimers.current = [
      setTimeout(() => setAddState("added"), 600),
      setTimeout(openDrawer, 1050),
      setTimeout(() => setAddState("idle"), 3200),
    ];
  }

  function goToProducts(event) {
    event.preventDefault();
    navigate("/");
    let tries = 0;
    const scroll = () => {
      const el = document.getElementById("new");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      else if (tries++ < 30) requestAnimationFrame(scroll);
    };
    requestAnimationFrame(scroll);
  }

  return (
    // Same light grey page background as the home page (Store.jsx).
    <div className="pdp-bg">
      <div className="page pdp">
        <nav className="pdp__crumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden="true">/</span>
          <a href="/#new" onClick={goToProducts}>
            Products
          </a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{product.name}</span>
        </nav>

        <div className="pdp__layout">
          {/* ---------- photos ---------- */}
          {/* Main photo, with a scrollable strip of more photos on its right
              (only when the product has more than one). */}
          <div className={`pdp__gallery${photos.length > 1 ? " has-thumbs" : ""}`}>
            <div
              className={`pdp__main-photo${count > 1 ? " is-swipeable" : ""}`}
              onPointerDown={onSwipeStart}
              onPointerUp={onSwipeEnd}
              onPointerCancel={() => (swipe.current = null)}
            >
              {photos[photo] ? (
                <img
                  src={sizedImage(photos[photo], 1280)}
                  srcSet={imageSrcSet(photos[photo], [640, 960, 1280, 1920])}
                  sizes="(max-width: 760px) 100vw, 50vw"
                  alt={product.name}
                  draggable={false}
                />
              ) : (
                <ShortsIcon size={200} />
              )}
              {/* Tap/click the left or right half to go back / forward, or
                  swipe across the photo. */}
              {count > 1 && (
                <>
                  <button type="button" className="pdp__nav pdp__nav--prev" aria-label="Previous photo" onClick={() => tap(-1)}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="15 18 9 12 15 6" />
                    </svg>
                  </button>
                  <button type="button" className="pdp__nav pdp__nav--next" aria-label="Next photo" onClick={() => tap(1)}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>
                  <span className="pdp__count" aria-live="polite">
                    {photo + 1} / {count}
                  </span>
                </>
              )}
            </div>
            {photos.length > 1 && (
              <div className="pdp__thumbs" role="list" aria-label="More photos" ref={thumbsRef}>
                {photos.map((src, index) => (
                  <button
                    key={src}
                    type="button"
                    role="listitem"
                    className={index === photo ? "is-active" : ""}
                    aria-label={`Show photo ${index + 1} of ${photos.length}`}
                    aria-pressed={index === photo}
                    onClick={() => setPhoto(index)}
                  >
                    <img src={sizedImage(src, 240)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ---------- details ---------- */}
          <div className="pdp__info">
            {/* Name, with the share button on the same line (right). */}
            <div className="pdp__title-row">
              <h1 className="pdp__name">{product.name}</h1>
              <ShareButton product={product} />
            </div>

            {/* "Regular price $110.00 CAD" (or "Sale price … was …"), in the
                shopper's chosen currency with its code after it. */}
            <div className="pdp__price">
              <span className="pdp__price-label">{onSale ? "Sale price" : "Regular price"}</span>
              {onSale ? (
                <>
                  <span className="pdp__price-sale">
                    {money(product.price)} {currency}
                  </span>
                  <span className="pdp__price-was">{money(product.comparePrice)}</span>
                </>
              ) : (
                <span>
                  {money(product.price)} {currency}
                </span>
              )}
            </div>

            <div className="pdp__block">
              <span className="pdp__label" id="pdp-size-label">
                Size{size ? `: ${size}` : ""}
              </span>
              <div className="pdp__sizes" role="group" aria-labelledby="pdp-size-label">
                {sizes.map((sizeOption) => {
                  const inStock = stockFor(sizeOption) > 0;
                  return (
                    <button
                      key={sizeOption}
                      type="button"
                      /* Sold-out sizes stay crossed out but can be picked, to
                         show the restock notice instead of a dead end. */
                      className={`pdp__size${size === sizeOption ? " is-selected" : ""}${inStock ? "" : " is-soldout"}`}
                      aria-pressed={size === sizeOption}
                      aria-label={inStock ? `Size ${sizeOption}` : `Size ${sizeOption}, sold out`}
                      onClick={() => chooseSize(sizeOption)}
                    >
                      {sizeOption}
                    </button>
                  );
                })}
              </div>

              {/* Opens over the page; doesn't go anywhere. */}
              <button type="button" className="pdp__guide-btn" aria-haspopup="dialog" onClick={() => setGuideOpen(true)}>
                Size chart &amp; product care
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="8" width="20" height="8" rx="1" />
                  <path d="M6 8v3M10 8v4M14 8v3M18 8v4" />
                </svg>
              </button>
            </div>

            <div className="pdp__block">
              <span className="pdp__label" id="pdp-qty-label">
                Quantity
              </span>
              <div className="pdp__qty" role="group" aria-labelledby="pdp-qty-label">
                <button type="button" aria-label="One fewer" disabled={qty <= 1} onClick={() => setQty((prevQty) => prevQty - 1)}>
                  −
                </button>
                <span aria-live="polite">{qty}</span>
                <button type="button" aria-label="One more" disabled={qty >= maxQty} onClick={() => setQty((prevQty) => prevQty + 1)}>
                  +
                </button>
              </div>
            </div>

            {/* Only for the chosen size, once it's down to LOW_STOCK or fewer. */}
            {size && left > 0 && left <= LOW_STOCK && (
              <p className="pdp__low" role="status">
                <span className="pdp__low-dot" aria-hidden="true" />
                Low stock – {left} {left === 1 ? "item" : "items"} left
              </p>
            )}

            {/* Sold out (this size, or every size): the Fight Card / account
                prompt goes where the low-stock warning would. */}
            {(sizeSoldOut || (soldOut && !size)) && <RestockNotice key={`${product.id}-${size}`} productId={product.id} size={size} />}

            <button
              type="button"
              className={`btn btn--dark btn--block pdp__add pdp__add--${addState}`}
              disabled={soldOut || !size || sizeSoldOut}
              onClick={handleAdd}
              aria-live="polite"
            >
              <span className="pdp__add-fill" aria-hidden="true" />
              <span className="pdp__add-label">
                {soldOut || sizeSoldOut
                  ? "Sold out"
                  : addState === "added"
                  ? "Added to cart ✓"
                  : addState === "filling"
                  ? "Adding…"
                  : size
                  ? "Add to cart"
                  : "Choose a size"}
              </span>
            </button>

            <ProductDescription text={product.description} />
          </div>
        </div>

        {guideOpen && <SizeCareModal onClose={() => setGuideOpen(false)} />}
      </div>
    </div>
  );
}
