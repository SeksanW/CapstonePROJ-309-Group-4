import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";

/* ---------------------------------------------------------
   Shown on the product page, where the "Low stock" warning goes, when the
   chosen size (or the whole product) is sold out. Instead of a dead end it
   offers an email when that size is back:

     Signed in   one button, using the account's email.
     Signed out  an email box, plus a link to create an account.

   POST /restock-alerts { email, productId, size } (order-service
   restock-alerts.js) saves the alert and joins the Fight Card, so they
   show up in the admin's Subscribers tab too. Once the size is back in
   stock they get one email with a link straight to it. No size chosen
   (the whole product is sold out) = whichever size comes back first.
   --------------------------------------------------------- */

export default function RestockNotice({ productId, size }) {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [state, setState] = useState("idle"); // idle | sending | done | error
  const [error, setError] = useState(null);

  async function join(event) {
    event?.preventDefault();
    const address = user ? user.email : email.trim();
    if (!address) return;
    setState("sending");
    setError(null);
    try {
      const token = user ? await user.getIdToken() : undefined;
      await api("/restock-alerts", { method: "POST", body: { email: address, productId, size }, token });
      setState("done");
    } catch (err) {
      setError(err.status === 400 ? "That email doesn't look right." : err.message);
      setState("error");
    }
  }

  const what = size ? `size ${size}` : "it";

  return (
    <div className="pdp__restock" role="status">
      <p className="pdp__restock-title">{size ? `Size ${size} is sold out.` : "This one is sold out."}</p>

      {state === "done" ? (
        <p className="pdp__restock-text">
          You're on the list. We'll email {user ? user.email : "you"} as soon as {what} is back in stock, and you're on the
          Fight Card for new drops too.
        </p>
      ) : (
        <>
          <p className="pdp__restock-text">
            Get an email when {what} is back in stock. You'll also join the Fight Card for restocks and new drops
            {user ? "." : <>, or <Link to="/account/sign-in">create an account</Link>.</>}
          </p>

          {user ? (
            <button type="button" className="btn btn--dark pdp__restock-btn" onClick={join} disabled={state === "sending"}>
              {state === "sending" ? "Signing up…" : "Email me when it's back"}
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
                onChange={(event) => (setEmail(event.target.value), state === "error" && setState("idle"))}
              />
              <button type="submit" className="btn btn--dark pdp__restock-btn" disabled={state === "sending" || !email.trim()}>
                {state === "sending" ? "Signing up…" : "Notify me"}
              </button>
            </form>
          )}
          {state === "error" && <p className="pdp__restock-error">{error}</p>}
        </>
      )}
    </div>
  );
}
