import { useState } from "react";

/* ---------------------------------------------------------
   Delivery progress for a shipped order, on the account page's order
   history (Account.jsx → OrderRow):

     Shipped ── In transit ── Out for delivery ── Delivered
     "Arriving Tue, Dec 1 – Thu, Dec 3"  ·  latest carrier scan
     See all updates ▾

   `delivery` comes from the backend (order-service tracking.js →
   deliveryView): from Canada Post / UPS tracking (checked every few
   hours) or Easyship's, or set by the shop for parcels shipped by hand.
   --------------------------------------------------------- */

const STEPS = [
  { id: "shipped", label: "Shipped" },
  { id: "in_transit", label: "In transit" },
  { id: "out_for_delivery", label: "Out for delivery" },
  { id: "delivered", label: "Delivered" },
];

const dayFmt = (ymd) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });

const when = (iso) =>
  iso ? new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

function headline(d) {
  if (d.stage === "delivered") return { text: `Delivered${d.deliveredAt ? ` ${when(d.deliveredAt)}` : ""}`, tone: "done" };
  if (d.stage === "problem")
    return { text: `There's a delivery issue${d.status ? `: ${d.status}` : ""}. Check the tracking link or contact us.`, tone: "problem" };
  if (d.stage === "out_for_delivery") return { text: "Out for delivery today", tone: "now" };
  if (d.estimate) {
    const { from, to } = d.estimate;
    return { text: `Arriving ${from === to ? dayFmt(from) : `${dayFmt(from)} – ${dayFmt(to)}`}`, tone: "" };
  }
  return { text: d.stage === "in_transit" ? "On its way" : "Shipped, waiting for the first carrier scan", tone: "" };
}

export default function OrderTracker({ delivery, trackingUrl, orderId }) {
  const [open, setOpen] = useState(false);
  if (!delivery) return null;

  const problem = delivery.stage === "problem";
  // For a problem, show how far it got before it (any scans = in transit).
  const reached = problem ? (delivery.checkpoints.length > 1 ? 1 : 0) : STEPS.findIndex((s) => s.id === delivery.stage);
  const head = headline(delivery);
  const [latest, ...older] = delivery.checkpoints || [];
  const panelId = `order-track-${orderId}`;

  return (
    <div className="order-track">
      <ol className={`order-track__steps${problem ? " is-problem" : ""}`} aria-label="Delivery progress">
        {STEPS.map((s, i) => (
          <li
            key={s.id}
            className={i < reached ? "is-done" : i === reached ? "is-current" : ""}
            aria-current={i === reached ? "step" : undefined}
          >
            <span className="order-track__dot" aria-hidden="true" />
            <span className="order-track__label">{s.label}</span>
          </li>
        ))}
      </ol>

      <p className={`order-track__headline${head.tone ? ` is-${head.tone}` : ""}`} role="status">
        {head.text}
      </p>

      {latest && (
        <p className="order-track__latest">
          <span className="order-track__when">{when(latest.time)}</span> {latest.message}
          {latest.location && <span className="muted"> · {latest.location}</span>}
        </p>
      )}

      <div className="order-track__links">
        {older.length > 0 && (
          <button
            type="button"
            className="order-track__toggle"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? "Hide updates" : `See all updates (${older.length + 1})`}
          </button>
        )}
        {trackingUrl && (
          <a href={trackingUrl} target="_blank" rel="noreferrer">
            Track with the carrier
          </a>
        )}
      </div>

      {older.length > 0 && (
        <div id={panelId} className={`order-track__panel${open ? " is-open" : ""}`} inert={open ? undefined : ""}>
          <ul className="order-track__history">
            {older.map((c, i) => (
              <li key={`${c.time}-${i}`}>
                <span className="order-track__when">{when(c.time)}</span>
                <span>
                  {c.message}
                  {c.location && <span className="muted"> · {c.location}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
