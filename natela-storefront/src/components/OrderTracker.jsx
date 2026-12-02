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

/* The one-line summary above the progress bar, with a tone for its colour:
   delivered, a problem, out for delivery, the arrival estimate, or simply
   "on its way" / "waiting for the first carrier scan". */
function headline(delivery) {
  if (delivery.stage === "delivered") return { text: `Delivered${delivery.deliveredAt ? ` ${when(delivery.deliveredAt)}` : ""}`, tone: "done" };
  if (delivery.stage === "problem")
    return { text: `There's a delivery issue${delivery.status ? `: ${delivery.status}` : ""}. Check the tracking link or contact us.`, tone: "problem" };
  if (delivery.stage === "out_for_delivery") return { text: "Out for delivery today", tone: "now" };
  if (delivery.estimate) {
    const { from, to } = delivery.estimate;
    return { text: `Arriving ${from === to ? dayFmt(from) : `${dayFmt(from)} – ${dayFmt(to)}`}`, tone: "" };
  }
  return { text: delivery.stage === "in_transit" ? "On its way" : "Shipped, waiting for the first carrier scan", tone: "" };
}

export default function OrderTracker({ delivery, trackingUrl, orderId }) {
  const [open, setOpen] = useState(false);
  if (!delivery) return null;

  const problem = delivery.stage === "problem";
  // For a problem, show how far it got before it (any scans = in transit).
  const reached = problem ? (delivery.checkpoints.length > 1 ? 1 : 0) : STEPS.findIndex((step) => step.id === delivery.stage);
  const head = headline(delivery);
  const [latest, ...older] = delivery.checkpoints || [];
  const panelId = `order-track-${orderId}`;

  return (
    <div className="order-track">
      <ol className={`order-track__steps${problem ? " is-problem" : ""}`} aria-label="Delivery progress">
        {STEPS.map((step, index) => (
          <li
            key={step.id}
            className={index < reached ? "is-done" : index === reached ? "is-current" : ""}
            aria-current={index === reached ? "step" : undefined}
          >
            <span className="order-track__dot" aria-hidden="true" />
            <span className="order-track__label">{step.label}</span>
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
            onClick={() => setOpen((prevOpen) => !prevOpen)}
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
            {older.map((checkpoint, index) => (
              <li key={`${checkpoint.time}-${index}`}>
                <span className="order-track__when">{when(checkpoint.time)}</span>
                <span>
                  {checkpoint.message}
                  {checkpoint.location && <span className="muted"> · {checkpoint.location}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
