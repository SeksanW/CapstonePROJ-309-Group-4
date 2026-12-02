import { API_URL } from "./api";
import { gaEvent } from "./ga";

/* ---------------------------------------------------------
   Anonymous shopper analytics (order-service /analytics/events).

   Each browser visit gets a random id, kept in localStorage and renewed
   after 30 quiet minutes, so the owners can see how far visits get and
   where they leave. No names, emails or other personal details are
   sent — just the step and the page path.

   Fire-and-forget: it never throws, never blocks the page, and keeps
   working as the page unloads (keepalive).
   --------------------------------------------------------- */

const KEY = "natela.visit";
const VISIT_GAP_MS = 30 * 60 * 1000;

/* A random visit id. Falls back for old browsers without crypto.randomUUID. */
function newId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* The current visit id (a new one after 30 quiet minutes). */
export function visitId() {
  const now = Date.now();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    const id = saved && now - saved.lastAt < VISIT_GAP_MS ? saved.id : newId();
    localStorage.setItem(KEY, JSON.stringify({ id, lastAt: now }));
    return id;
  } catch {
    // Storage blocked: still count the event, just not across pages.
    return newId();
  }
}

/* Our steps → GA4's standard event names (and their parameters). */
function sendToGA(type, extra) {
  const items = extra.productId ? [{ item_id: String(extra.productId), item_name: extra.name, price: extra.price }] : undefined;
  const money = extra.value != null ? { currency: "CAD", value: extra.value } : {};
  switch (type) {
    case "page_view":
      return gaEvent("page_view", { page_path: window.location.pathname, page_title: document.title });
    case "store_view":
      return gaEvent("view_item_list", { item_list_name: "Store" });
    case "add_to_cart":
      return gaEvent("add_to_cart", { ...money, items });
    case "cart_view":
      return gaEvent("view_cart", money);
    case "checkout_start":
      return gaEvent("begin_checkout", money);
    case "checkout_paid":
      return gaEvent("purchase", { transaction_id: extra.orderId, ...money });
    default:
      return undefined;
  }
}

/* type: page_view | store_view | add_to_cart | cart_view | checkout_start | checkout_paid
   extra: productId / orderId go to our backend too; name / price / value
   are only used for Google Analytics (our backend ignores them). */
export function track(type, extra = {}) {
  sendToGA(type, extra);
  try {
    const body = JSON.stringify({
      sessionId: visitId(),
      type,
      path: window.location.pathname,
      ...extra,
    });
    fetch(`${API_URL}/analytics/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* never let analytics break the shop */
  }
}

/* ---------- marketing email links ----------
   Links in our marketing emails carry ?mk=<workflow>.<ref>.<link>
   (order-service marketing.js). On arrival the click is recorded once per
   visit, and the tag is kept for 7 days so a purchase in that time counts
   for the email that brought them (checkout sends it). Anonymous: only
   the visit id and the tag. */

const MK_KEY = "natela.mk";
const MK_DAYS = 7;
const MK_RE = /^(reminder|drop|restock)\.[A-Za-z0-9_-]{1,64}\.[a-z0-9-]{1,32}$/;

/* Runs on page load (App.jsx): if the URL has a valid ?mk= tag, remember it
   for 7 days and tell the backend (POST /analytics/email-click). */
export function captureEmailClick(search = window.location.search) {
  try {
    const mk = new URLSearchParams(search).get("mk");
    if (!mk || !MK_RE.test(mk)) return;
    localStorage.setItem(MK_KEY, JSON.stringify({ mk, at: Date.now() }));
    fetch(`${API_URL}/analytics/email-click`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: visitId(), mk }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* never let analytics break the shop */
  }
}

/* The email link they came from in the last 7 days, or undefined. */
export function emailClick() {
  try {
    const saved = JSON.parse(localStorage.getItem(MK_KEY) || "null");
    return saved && Date.now() - saved.at < MK_DAYS * 86_400_000 ? saved.mk : undefined;
  } catch {
    return undefined;
  }
}

/* After a paid order: that email has had its sale. */
export function clearEmailClick() {
  try {
    localStorage.removeItem(MK_KEY);
  } catch {
    /* ignore */
  }
}
