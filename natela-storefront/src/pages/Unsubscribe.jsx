import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";

/* /unsubscribe — the "Unsubscribe" link at the bottom of our marketing
   emails (backend: order-service). Three kinds:

     ?order=<id>&t=<token>                       the abandoned-checkout
                                                 reminder (cart-reminders.js)
     ?list=fightcard&email=<email>&t=<token>     Sales & drops emails to the
                                                 Fight Card (campaigns.js)
     ?restock=<alert id>&t=<token>               one back-in-stock alert
                                                 (restock-alerts.js)

   A button rather than unsubscribing on page load, so an email scanner
   opening the link can't unsubscribe someone by accident.

   API calls (order-service, public; the token in the link is the proof):
     POST /orders/reminders/:order/:token/unsubscribe   reminder emails
     POST /newsletter/unsubscribe { email, token }      the Fight Card
     POST /restock-alerts/:id/:token/stop               one restock alert */

const KINDS = {
  reminder: {
    title: "Cart reminder emails",
    ask: 'Stop the "you left something behind" emails we send when a checkout isn\'t finished?',
    done: (who) => <>You're unsubscribed. We won't send {who} any more reminders about carts left behind.</>,
  },
  restock: {
    title: "Back-in-stock alert",
    ask: "Stop this alert? We won't email you when this item is back in stock.",
    done: (who) => <>Alert stopped. We won't email {who} about this item coming back.</>,
  },
  fightcard: {
    title: "The Fight Card",
    ask: "Leave the Fight Card? You'll stop getting our sales and new drops by email.",
    done: (who) => <>You're off the Fight Card. We won't send {who} any more sales or drops emails.</>,
  },
};

export default function Unsubscribe() {
  const [params] = useSearchParams();
  const token = params.get("t");
  const kind = params.get("list") === "fightcard" ? "fightcard" : params.get("restock") ? "restock" : "reminder";
  const restock = params.get("restock");
  const order = params.get("order");
  const listEmail = params.get("email");
  const [state, setState] = useState("ready"); // ready | working | done | error
  const [email, setEmail] = useState("");
  const key = KINDS[kind];

  async function unsubscribe() {
    setState("working");
    try {
      const res =
        kind === "fightcard"
          ? await api("/newsletter/unsubscribe", { method: "POST", body: { email: listEmail, token } })
          : kind === "restock"
          ? await api(`/restock-alerts/${encodeURIComponent(restock)}/${encodeURIComponent(token)}/stop`, { method: "POST" })
          : await api(`/orders/reminders/${encodeURIComponent(order)}/${encodeURIComponent(token)}/unsubscribe`, { method: "POST" });
      setEmail(res.email || "");
      setState("done");
    } catch {
      setState("error");
    }
  }

  const valid = Boolean(token && (kind === "fightcard" ? listEmail : kind === "restock" ? restock : order));
  return (
    <div className="page" style={{ paddingBlock: 64, maxWidth: 560 }}>
      <h1 className="h1" style={{ fontSize: "2rem", marginBottom: 12 }}>
        {key.title}
      </h1>
      {state === "done" ? (
        <>
          <p className="muted" style={{ marginBottom: 24 }}>
            {key.done(email ? <strong>{email}</strong> : "you")} Order confirmations and shipping updates still come as usual.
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
            {key.ask}
          </p>
          <button className="btn btn--grad" onClick={unsubscribe} disabled={state === "working"}>
            {state === "working" ? "One moment…" : kind === "restock" ? "Stop this alert" : "Unsubscribe"}
          </button>
        </>
      )}
    </div>
  );
}
