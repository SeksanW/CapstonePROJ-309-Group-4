import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isVerified, useAuth } from "../context/AuthContext";
import { money } from "../context/CartContext";
import { api } from "../lib/api";

/* "Looks like you bought something as a guest with this email."

   Right after a shopper signs in, checks for paid orders placed with
   their email without an account (GET /orders/claimable) and, if there
   are any, offers to add them all to the account in one click. Same
   claim as the "Orders placed as a guest" list on the account page
   (POST /orders/guest/:id/claim), which still works if they say Not now.

   - Needs a verified email (the backend's proof that the inbox is theirs),
     so it waits until the account is verified.
   - Asked once per sign-in: "Not now" isn't repeated on every page, but
     comes back next time they sign in.
   - Tells the account page to refresh its lists after claiming
     ("natela:orders-claimed").                                          */

const shortRef = (id) => `#${String(id).slice(-8).toUpperCase()}`;
const dateFmt = new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric", year: "numeric" });

/* "Already asked this account during this browser session" is remembered in
   sessionStorage, so it resets when the tab is closed (next sign-in asks again). */
const seenKey = (uid) => `natela:claim-asked:${uid}`;
function alreadyAsked(uid) {
  try {
    return sessionStorage.getItem(seenKey(uid)) === "1";
  } catch {
    return false;
  }
}
function markAsked(uid) {
  try {
    sessionStorage.setItem(seenKey(uid), "1");
  } catch {
    /* private mode: it may ask again on reload, which is fine */
  }
}

export default function ClaimPrompt() {
  const { user, ready } = useAuth();
  const { pathname } = useLocation();
  const [orders, setOrders] = useState([]);
  const [state, setState] = useState("idle"); // idle | claiming | done
  const [error, setError] = useState(null);
  const claimBtn = useRef(null);
  const verified = isVerified(user);
  const uid = user?.uid;

  // Signed out: forget it, so signing in again asks again. (Waits for
  // `ready`: on a page reload there's no user for a moment while Firebase
  // restores the sign-in, which isn't a sign-out.)
  useEffect(() => {
    if (!ready || uid) return;
    setOrders([]);
    setState("idle");
    try {
      Object.keys(sessionStorage)
        .filter((key) => key.startsWith("natela:claim-asked:"))
        .forEach((key) => sessionStorage.removeItem(key));
    } catch {
      /* nothing to clear */
    }
  }, [ready, uid]);

  useEffect(() => {
    if (!uid || !verified || alreadyAsked(uid)) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await api("/orders/claimable", { token: await user.getIdToken() });
        if (cancelled) return;
        markAsked(uid);
        if (list?.length) setOrders(list);
      } catch {
        /* the account page's list is still there */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, verified, user]);

  const open = orders.length > 0 && !pathname.startsWith("/account/sign-in");

  function close() {
    setOrders([]);
    setState("idle");
    setError(null);
  }

  useEffect(() => {
    if (!open) return;
    claimBtn.current?.focus();
    const onKey = (event) => event.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function claimAll() {
    setState("claiming");
    setError(null);
    const token = await user.getIdToken();
    const failed = [];
    for (const order of orders) {
      try {
        await api(`/orders/guest/${encodeURIComponent(order.id)}/claim`, { method: "POST", token });
      } catch {
        failed.push(order);
      }
    }
    window.dispatchEvent(new Event("natela:orders-claimed"));
    if (failed.length) {
      setOrders(failed);
      setState("idle");
      setError(
        failed.length === orders.length
          ? "We couldn't add these just now. Try again, or claim them from your account's Orders tab."
          : "Some orders were added. These ones couldn't be: try again, or claim them from your account's Orders tab."
      );
    } else {
      setState("done");
    }
  }

  if (!open) return null;
  const many = orders.length > 1;

  return (
    <div className="content-modal__overlay" onClick={close}>
      <div
        className="content-modal claim-prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-prompt-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="size-care__close claim-prompt__close" onClick={close} aria-label="Close">
          ×
        </button>

        {state === "done" ? (
          <>
            <h2 id="claim-prompt-title" className="claim-prompt__title">
              {many ? "Orders added" : "Order added"} to your account
            </h2>
            <p className="claim-prompt__copy">You can track {many ? "them" : "it"} anytime from My account → Orders.</p>
            <div className="claim-prompt__actions">
              <Link to="/account?tab=orders" className="btn btn--grad" onClick={close}>
                View my orders
              </Link>
              <button type="button" className="btn btn--quiet" onClick={close}>
                Keep shopping
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="claim-prompt-title" className="claim-prompt__title">
              Looks like you bought {many ? "items" : "an item"} as a guest with this email
            </h2>
            <p className="claim-prompt__copy">
              Claim {many ? "them" : "it"} now to see {many ? "these orders" : "this order"} and {many ? "their" : "its"}{" "}
              delivery progress in your account.
            </p>

            <ul className="claim-prompt__list">
              {orders.map((order) => (
                <li key={order.id}>
                  <span>
                    <strong>Order {shortRef(order.id)}</strong>
                    <span className="muted"> · {dateFmt.format(new Date(order.paidAt || order.createdAt))}</span>
                  </span>
                  {typeof order.totals?.total === "number" && <span>{money(order.totals.total)} CAD</span>}
                </li>
              ))}
            </ul>

            {error && <p className="account-error">{error}</p>}

            <div className="claim-prompt__actions">
              <button ref={claimBtn} type="button" className="btn btn--grad" onClick={claimAll} disabled={state === "claiming"}>
                {state === "claiming" ? "Claiming…" : many ? `Claim ${orders.length} orders now` : "Claim order now"}
              </button>
              <button type="button" className="btn btn--quiet" onClick={close} disabled={state === "claiming"}>
                Not now
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
