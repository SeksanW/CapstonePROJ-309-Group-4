import { useEffect, useRef, useState } from "react";
import { useCart } from "../context/CartContext";
import ShortsIcon from "./ShortsIcon";

/* ---------------------------------------------------------
   The small "Added to cart" card that pops in from the right, just under
   the header's cart and account icons, after a quick add from a product
   card (CartContext addItem with `notify`). It shows the photo, name and
   size with a Cart button, then slides away after SHOW_MS. Hovering or
   focusing it pauses the timer, so it doesn't vanish under the mouse.

   Rendered inside the sticky <header>, so it stays under the icons even
   when the page is scrolled.
   --------------------------------------------------------- */

const SHOW_MS = 2000;
const LEAVE_MS = 220; // keep in step with .added-toast--leaving in global.css

export default function AddedToast() {
  const { lastAdded, dismissAdded, openDrawer } = useCart();
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const timer = useRef(null);

  // Each new add starts the card fresh (visible again, full 2 seconds).
  useEffect(() => {
    setLeaving(false);
    setPaused(false);
  }, [lastAdded?.id]);

  // Count down while shown and not hovered, then play the exit and remove.
  useEffect(() => {
    if (!lastAdded || paused) return undefined;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    timer.current = setTimeout(() => {
      setLeaving(true);
      timer.current = setTimeout(dismissAdded, reduce ? 0 : LEAVE_MS);
    }, SHOW_MS);
    return () => clearTimeout(timer.current);
    // dismissAdded is recreated each render; the id is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastAdded?.id, paused]);

  if (!lastAdded) return null;

  function goToCart() {
    clearTimeout(timer.current);
    dismissAdded();
    openDrawer();
  }

  return (
    <div
      className={`added-toast${leaving ? " added-toast--leaving" : ""}`}
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="added-toast__thumb">
        {lastAdded.image ? <img src={lastAdded.image} alt="" /> : <ShortsIcon size={22} stroke={2.2} />}
      </div>
      <div className="added-toast__text">
        <div className="added-toast__label">Added to cart</div>
        <div className="added-toast__name">{lastAdded.name}</div>
        <div className="added-toast__size">Size {lastAdded.size}</div>
      </div>
      <button type="button" className="btn btn--dark added-toast__btn" onClick={goToCart}>
        Cart
      </button>
    </div>
  );
}
