import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";

/* /unsubscribe?order=<id>&t=<token> — the "Unsubscribe" link in the
   abandoned-checkout reminder email. One click stops those emails to the
   address (backend: order-service cart-reminders.js). A button rather
   than unsubscribing on page load, so an email scanner opening the link
   can't unsubscribe someone by accident. */

export default function Unsubscribe() {
  const [params] = useSearchParams();
  const order = params.get("order");
  const token = params.get("t");
  const [state, setState] = useState("ready"); // ready | working | done | error
  const [email, setEmail] = useState("");

  async function unsubscribe() {
    setState("working");
    try {
      const res = await api(`/orders/reminders/${encodeURIComponent(order)}/${encodeURIComponent(token)}/unsubscribe`, {
        method: "POST",
      });
      setEmail(res.email || "");
      setState("done");
    } catch {
      setState("error");
    }
  }

  const valid = Boolean(order && token);
  return (
    <div className="page" style={{ paddingBlock: 64, maxWidth: 560 }}>
      <h1 className="h1" style={{ fontSize: "2rem", marginBottom: 12 }}>
        Cart reminder emails
      </h1>
      {state === "done" ? (
        <>
          <p className="muted" style={{ marginBottom: 24 }}>
            You're unsubscribed. We won't send {email ? <strong>{email}</strong> : "you"} any more reminders about
            carts left behind. Order confirmations and shipping updates still come as usual.
          </p>
          <Link to="/" className="btn btn--grad">
            Back to the store
          </Link>
        </>
      ) : !valid || state === "error" ? (
        <p className="muted">
          This unsubscribe link isn't valid. If you keep getting these emails, write to us from the{" "}
          <Link to="/contact">contact page</Link> and we'll take you off the list.
        </p>
      ) : (
        <>
          <p className="muted" style={{ marginBottom: 24 }}>
            Stop the "you left something behind" emails we send when a checkout isn't finished?
          </p>
          <button className="btn btn--grad" onClick={unsubscribe} disabled={state === "working"}>
            {state === "working" ? "Unsubscribing…" : "Unsubscribe"}
          </button>
        </>
      )}
    </div>
  );
}
