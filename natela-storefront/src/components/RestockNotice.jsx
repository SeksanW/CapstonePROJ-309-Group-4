import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";

/* ---------------------------------------------------------
   Shown on the product page, where the "Low stock" warning goes, when the
   chosen size (or the whole product) is sold out. Instead of a dead end it
   offers the Fight Card, the shop's newsletter, for restocks and new drops:

     Signed in   one button, using the account's email (linked to it).
     Signed out  an email box, plus a link to create an account.

   Same sign-up as the footer's "Join Our Fight Card" (POST
   /newsletter/subscribe), so it lands in the admin's Subscribers tab.
   --------------------------------------------------------- */

export default function RestockNotice({ size }) {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [state, setState] = useState("idle"); // idle | sending | done | error
  const [error, setError] = useState(null);

  async function join(e) {
    e?.preventDefault();
    const address = user ? user.email : email.trim();
    if (!address) return;
    setState("sending");
    setError(null);
    try {
      const token = user ? await user.getIdToken() : undefined;
      await api("/newsletter/subscribe", { method: "POST", body: { email: address }, token });
      setState("done");
    } catch (err) {
      setError(err.status === 400 ? "That email doesn't look right." : err.message);
      setState("error");
    }
  }

  return (
    <div className="pdp__restock" role="status">
      <p className="pdp__restock-title">{size ? `Size ${size} is sold out.` : "This one is sold out."}</p>

      {state === "done" ? (
        <p className="pdp__restock-text">You're on the Fight Card. We'll let you know about restocks and new drops.</p>
      ) : (
        <>
          <p className="pdp__restock-text">
            Join the Fight Card to hear first about restocks and new drops
            {user ? "." : <>, or <Link to="/account/sign-in">create an account</Link>.</>}
          </p>

          {user ? (
            <button type="button" className="btn btn--dark pdp__restock-btn" onClick={join} disabled={state === "sending"}>
              {state === "sending" ? "Joining…" : "Join the Fight Card"}
            </button>
          ) : (
            <form className="pdp__restock-form" onSubmit={join} noValidate>
              <label htmlFor="restock-email" className="visually-hidden">
                Email
              </label>
              <input
                id="restock-email"
                type="email"
                className="fld"
                placeholder="Your email"
                autoComplete="email"
                value={email}
                onChange={(e) => (setEmail(e.target.value), state === "error" && setState("idle"))}
              />
              <button type="submit" className="btn btn--dark pdp__restock-btn" disabled={state === "sending" || !email.trim()}>
                {state === "sending" ? "Joining…" : "Join"}
              </button>
            </form>
          )}
          {state === "error" && <p className="pdp__restock-error">{error}</p>}
        </>
      )}
    </div>
  );
}
