import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { api } from "../lib/api";

/* Links in our marketing emails (welcome / post-purchase flows, back in
   stock, cart reminder) can carry a discount:

     ?offer=<id>.<token>   the shopper's own discount from that email
                           (backend email-offers.js); looked up, then kept
                           with the cart like the cart reminder's offer
     ?promo=CODE           a promo code attached to the email, filled in

   Works on any page the link opens. Both are taken out of the address bar
   afterwards (other parts, like ?size= or ?mk=, are left alone). A small
   note says the discount is waiting in the cart. */

const OFFER_PARAM = /^([A-Za-z0-9]{1,64})\.([a-f0-9]{32})$/;

export default function EmailDiscountLink() {
  const { setOffer, applyPromo } = useCart();
  const [params, setParams] = useSearchParams();
  const [note, setNote] = useState(null); // { text, tone }
  const handled = useRef("");
  const offerParam = params.get("offer");
  const promoParam = params.get("promo");

  useEffect(() => {
    if (!offerParam && !promoParam) return;
    const key = `${offerParam}|${promoParam}`;
    if (handled.current === key) return;
    handled.current = key;

    const strip = () =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete("offer");
          next.delete("promo");
          return next;
        },
        { replace: true }
      );

    if (promoParam && /^[A-Za-z0-9_-]{3,20}$/.test(promoParam)) applyPromo(promoParam);

    const match = offerParam ? OFFER_PARAM.exec(offerParam) : null;
    if (!match) {
      if (promoParam) setNote({ text: `Promo code ${promoParam.toUpperCase()} is in your cart.`, tone: "ok" });
      strip();
      return;
    }
    const [, id, token] = match;
    api(`/orders/offers/${encodeURIComponent(id)}/${encodeURIComponent(token)}`)
      .then(({ offer }) => {
        setOffer({ id, token, from: "email", ...offer });
        setNote({ text: "Your discount from our email is waiting in your cart.", tone: "ok" });
      })
      .catch((err) =>
        setNote({
          text: `${err.message || "That discount link isn't valid any more"}.${promoParam ? ` Promo code ${promoParam.toUpperCase()} is still in your cart.` : ""}`,
          tone: "warn",
        })
      )
      .finally(strip);
    // Runs once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerParam, promoParam]);

  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => setNote(null), 7000);
    return () => clearTimeout(timer);
  }, [note]);

  if (!note) return null;
  return (
    <div className={`email-discount-note email-discount-note--${note.tone}`} role="status">
      <span>{note.text}</span>
      {note.tone === "ok" && (
        <Link to="/cart" onClick={() => setNote(null)}>
          View cart
        </Link>
      )}
      <button type="button" onClick={() => setNote(null)} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
