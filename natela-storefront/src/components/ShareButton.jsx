import { useEffect, useRef, useState } from "react";
import { gaEvent } from "../lib/ga";

/* ---------------------------------------------------------
   Share button beside the product name (product page).

   Phones (and browsers that have it): opens the device's own share
   sheet — Messages, WhatsApp, Instagram, AirDrop… — with a link straight
   to this product page.
   Otherwise: copies the link and shows "Link copied ✓" for a moment.

   Counted in Google Analytics as its standard `share` event (only when
   the shopper has accepted analytics, like the other GA events).
   --------------------------------------------------------- */

const COPIED_MS = 2000;

export default function ShareButton({ product }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function share() {
    const url = `${window.location.origin}/product/${product.id}`;
    const data = { title: `${product.name} | Natela Fit`, text: `Check out the ${product.name} from Natela Fit`, url };

    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        gaEvent("share", { method: "share_sheet", content_type: "product", item_id: String(product.id) });
      } catch {
        /* closed the share sheet without sharing — nothing to do */
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard blocked (old browser / not https): let them copy it by hand.
      window.prompt("Copy this link:", url);
      return;
    }
    gaEvent("share", { method: "copy_link", content_type: "product", item_id: String(product.id) });
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <button type="button" className={`pdp__share${copied ? " is-copied" : ""}`} onClick={share} aria-label={`Share ${product.name}`}>
      {copied ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12" />
          <polyline points="7 8 12 3 17 8" />
          <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
        </svg>
      )}
      <span className="pdp__share-label" aria-live="polite">
        {copied ? "Link copied" : "Share"}
      </span>
    </button>
  );
}
