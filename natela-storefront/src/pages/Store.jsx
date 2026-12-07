import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useProducts } from "../context/ProductsContext";
import { usePageContent, usePageSection } from "../context/PageContentContext";
import { useCurrency } from "../context/CurrencyContext";
import { BUNDLE_DEAL_ENABLED } from "../context/CartContext";
import ProductCard from "../components/ProductCard";
import ShortsIcon from "../components/ShortsIcon";
import { track } from "../lib/analytics";
import { imageSrcSet, sizedImage } from "../lib/images";

/* Hero photo widths offered to the browser. It fills half the screen on
   desktop and the whole width on phones (.hero__photo in global.css). */
const HERO_WIDTHS = [640, 960, 1280, 1920, 2560];

/* SCRUM-8 — Store page.
   The main page: hero, product grid, sale row, bundle deal (when on).

   The hero's text and photo, and the section titles below it, are edited
   in the admin's "Main page edits" (page content `hero` and `home`).
   Empty fields there fall back to these built-in defaults — keep them in
   sync with the admin's DEFAULTS. */

export const HERO_DEFAULTS = {
  badge: "Koi Fish Series",
  heading: "Built for the ring. Made to last.",
  body: "Hand-finished Muay Thai shorts with a four-way stretch panel and a waistband that stays put through every round.",
  primaryLabel: "Our story",
  image: "",
};

export const HOME_DEFAULTS = {
  latestTitle: "Latest release",
  productsTitle: "Products",
  saleTitle: "On sale",
  saleBadge: "UP TO 30% OFF",
  saleNote: "End of season — while stock lasts.",
};

export default function Store() {
  useEffect(() => {
    track("store_view");
  }, []);
  const { products } = useProducts();
  const { money } = useCurrency();
  const [productsOpen, setProductsOpen] = useState(true);

  /* Page content, not tied to any product — a product's photo should
     never end up in the hero. */
  const hero = usePageSection("hero", HERO_DEFAULTS);
  const home = usePageSection("home", HOME_DEFAULTS);
  // False only on a first-ever visit while the saved hero is still on its
  // way: the hero keeps its size but hides the built-in defaults.
  const { ready } = usePageContent();

  /* The API only returns live products; the filter stays as a guard. */
  const live = useMemo(
    () => products.filter((product) => product.status === "live"),
    [products]
  );

  const onSale = useMemo(
    () => live.filter((product) => product.comparePrice && product.comparePrice > product.price),
    [live]
  );

  /* "Latest release": the two newest live products (newest first). */
  const latest = useMemo(
    () =>
      [...live]
        .sort((first, second) => String(second.createdAt || "").localeCompare(String(first.createdAt || "")) || second.id - first.id)
        .slice(0, 2),
    [live]
  );

  return (
    // Light grey page background below the hero (the hero fades into it).
    <div style={{ background: "var(--surface-grey)" }}>
      {/* ---------- HERO ---------- */}
      {/* Computer: split down the middle, text centred in the left half,
          photo filling the right half edge to edge.
          Phone (with a photo): one banner, the photo fills it and the text
          sits on top over a dark fade (see .hero in global.css). */}
      <section className={`hero${hero.image ? " hero--photo" : ""}${ready ? "" : " hero--waiting"}`}>
        <div className="hero__text">
          <div className="hero__inner">
            <span className="hero__badge">{hero.badge}</span>
            <h1 className="h1 hero__heading">{hero.heading}</h1>
            <p className="hero__body">{hero.body}</p>
            <Link to="/about" className="btn btn--grad">
              {hero.primaryLabel}
            </Link>
          </div>
        </div>

        <div className="hero__photo">
          {hero.image ? (
            // Fades in once downloaded rather than popping in (global.css).
            // `ref` covers a photo the browser already had cached, which can
            // finish loading before onLoad would fire.
            // Resized copies, not the full-size upload (D-SW-053), and
            // fetched first: it's the biggest thing on the page.
            <img
              src={sizedImage(hero.image, 1600)}
              srcSet={imageSrcSet(hero.image, HERO_WIDTHS)}
              sizes="(max-width: 760px) 100vw, 50vw"
              fetchpriority="high"
              alt=""
              onLoad={(event) => event.currentTarget.classList.add("is-loaded")}
              ref={(el) => el?.complete && el.naturalWidth > 0 && el.classList.add("is-loaded")}
            />
          ) : (
            <ShortsIcon size={360} color="#DCDCD7" stroke={1.1} />
          )}
        </div>
      </section>

      {/* ---------- LATEST RELEASE ---------- */}
      {/* The two newest products, side by side (one on its own is centred at
          the same size). Older ones are in the full grid below. */}
      {latest.length > 0 && (
        <section id="latest" className="page latest">
          <h2 className="latest__title">{home.latestTitle}</h2>
          <div className="latest__grid">
            {latest.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* ---------- ALL PRODUCTS ---------- */}
      {/* "Products" title like "Latest release"; click it to collapse or
          expand the grid (starts open). Hidden until there are 2+ products. */}
      {live.length >= 2 && (
        <section id="new" className="page products">
          <h2 className="latest__title">
            <button
              type="button"
              className="products__toggle"
              aria-expanded={productsOpen}
              aria-controls="products-grid"
              onClick={() => setProductsOpen((prevProductsOpen) => !prevProductsOpen)}
            >
              {home.productsTitle}
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </h2>
          <div id="products-grid" className={`products__collapse${productsOpen ? " is-open" : ""}`}>
            <div className="products__inner" inert={productsOpen ? undefined : ""}>
              <div className="grid grid--3">
                {live.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ---------- ON SALE ---------- */}
      {onSale.length > 0 && (
        <section
          id="sale"
          style={{
            marginTop: 72,
            background: "var(--surface-soft)",
            paddingBlock: 56,
          }}
        >
          <div className="page">
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
              <h2 className="h2">{home.saleTitle}</h2>
              <span
                style={{
                  background: "var(--brand-gradient)",
                  color: "#fff",
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  padding: "5px 11px",
                  borderRadius: "var(--radius)",
                }}
              >
                {home.saleBadge}
              </span>
            </div>
            <p className="muted" style={{ marginBottom: 26 }}>
              {home.saleNote}
            </p>

            <div className="grid grid--3">
              {onSale.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- BUNDLE ---------- */}
      {/* Hidden while the bundle deal is switched off (CartContext). */}
      {BUNDLE_DEAL_ENABLED && (
      <section className="page" style={{ paddingBottom: 76 }}>
        <div
          style={{
            background: "var(--brand-gradient)",
            borderRadius: "var(--radius-lg)",
            padding: "38px 44px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 28,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.12em",
                color: "rgba(255,255,255,0.85)",
                marginBottom: 10,
              }}
            >
              BUNDLE DEAL
            </div>
            <h3
              style={{
                fontSize: "1.5rem",
                fontWeight: 700,
                color: "#fff",
                letterSpacing: "-0.02em",
                marginBottom: 6,
              }}
            >
              Any two pairs — save {money(30)}
            </h3>
            <p style={{ fontSize: 14, color: "rgba(255,255,255,0.9)" }}>
              Mix any colours or sizes. Applied automatically in your cart.
            </p>
          </div>
          <a
            href="#new"
            className="btn"
            style={{ background: "#fff", color: "var(--ink)", whiteSpace: "nowrap" }}
          >
            Build your bundle
          </a>
        </div>
      </section>
      )}

    </div>
  );
}
