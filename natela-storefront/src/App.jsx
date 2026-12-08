import { useEffect, useLayoutEffect } from "react";
import { Routes, Route, Navigate, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { track, captureEmailClick } from "./lib/analytics";
import { isPreviewing, usePageContent } from "./context/PageContentContext";
import Header from "./components/Header";
import Footer from "./components/Footer";
import ChatWidget from "./components/ChatWidget";
import CartDrawer from "./components/CartDrawer";
import ClaimPrompt from "./components/ClaimPrompt";
import EmailDiscountLink from "./components/EmailDiscountLink";
import PreviewBar from "./components/PreviewBar";
import Store from "./pages/Store";
import Cart from "./pages/Cart";
import CheckoutSuccess from "./pages/CheckoutSuccess";
import Product from "./pages/Product";
import About from "./pages/About";
import Guides from "./pages/Guides";
import RefundPolicy from "./pages/RefundPolicy";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import Contact from "./pages/Contact";
import SignIn from "./pages/SignIn";
import Account from "./pages/Account";
import Unsubscribe from "./pages/Unsubscribe";

/* Storefront layout: header and footer around every page, plus the
   floating help/returns chat widget. The site opens straight on the
   store (no intro / loading screen). */

const TOP_BANNER_DEFAULT = "Serving to unleash the everyday warrior in you";

/* The frame around every page: announcement bar, header, the page itself,
   footer, chat widget, cookie banner and the "claim your guest orders"
   prompt. Also records a page view for analytics on every route change. */
function StoreLayout() {
  // Announcement bar text: admin → Main page edits → Top banner.
  // Until the real text is known (see PageContentContext `ready`), the bar
  // shows empty rather than flashing the default first.
  const { content, ready } = usePageContent();
  const topText = ready ? content.top?.heading?.trim() || TOP_BANNER_DEFAULT : "";

  // Anonymous analytics: which page each visit is on (where they leave).
  const { pathname } = useLocation();

  // A new page opens at the top (e.g. Checkout from the bottom of the
  // cart panel). Back/forward keeps the browser's own scroll position.
  // Layout effect, so links that then scroll to a homepage section
  // (#latest, #new) still land there afterwards.
  const navType = useNavigationType();
  useLayoutEffect(() => {
    if (navType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navType]);
  useEffect(() => {
    // The owner checking a preview isn't a shopper visit.
    if (isPreviewing()) return;
    track("page_view");
    // Arrived from a marketing email link (?mk=): count the click.
    captureEmailClick();
  }, [pathname]);

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100%" }}>
      {/* Previewing unsaved "Main page edits" from the admin (this tab only). */}
      <PreviewBar />
      <div className="topbar">{topText}</div>
      <Header />
      <main style={{ flex: 1 }}>
        <Outlet />
      </main>
      <Footer />
      <ChatWidget />
      <CartDrawer />
      {/* Signed in with guest orders under this email: offer to claim them. */}
      <ClaimPrompt />
      {/* A discount or promo code from an email link (?offer= / ?promo=). */}
      <EmailDiscountLink />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<StoreLayout />}>
        <Route path="/" element={<Store />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/product/:id" element={<Product />} />
        <Route path="/about" element={<About />} />
        <Route path="/size-guide" element={<Guides tab="size" />} />
        <Route path="/care-guide" element={<Guides tab="care" />} />
        <Route path="/refund-policy" element={<RefundPolicy />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/contact" element={<Contact />} />
        {/* Checkout is part of the cart page now; old links land there. */}
        <Route path="/checkout" element={<Navigate to="/cart" replace />} />
        <Route path="/checkout/success" element={<CheckoutSuccess />} />
        <Route path="/account" element={<Account />} />
        <Route path="/account/sign-in" element={<SignIn />} />
        <Route path="/unsubscribe" element={<Unsubscribe />} />
      </Route>
      <Route
        path="*"
        element={
          <div className="page empty" style={{ paddingBlock: 96 }}>
            <p style={{ fontWeight: 500, color: "var(--ink)", marginBottom: 6 }}>
              Page not found
            </p>
            <a href="/" className="btn btn--quiet">
              Back to the shop
            </a>
          </div>
        }
      />
    </Routes>
  );
}
