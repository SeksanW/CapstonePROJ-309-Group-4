import { useCallback, useEffect, useRef, useState } from "react";

/* "Support tickets" under My account → Orders: conversations the chat
   assistant handed to the team that aren't resolved yet
   (GET /chat/tickets). The shopper doesn't have to wait in the chat for
   an answer: they can come back here anytime to read the reply and
   answer it (we also email them when the team replies). When the team
   marks a ticket resolved it disappears from this list.

   Replies go through the same route as the chat widget
   (POST /chat/conversations/:id/messages), so the widget and this list
   always show the same conversation. */

const TOPIC = {
  return: "Return request",
  exchange: "Exchange request",
  refund: "Refund request",
  complaint: "Complaint",
};
const POLL_MS = 20_000;
const when = (iso) =>
  new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function SupportTickets({ call }) {
  const [tickets, setTickets] = useState(null); // null while loading
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => {
    call("/chat/tickets")
      .then((list) => setTickets(list || []))
      // Couldn't load: show the empty state rather than "Loading…" forever.
      .catch(() => setTickets((list) => list ?? []));
  }, [call]);

  useEffect(() => {
    load();
  }, [load]);

  // Opened from the "we've replied" email (…#support-tickets): scroll here.
  useEffect(() => {
    if (tickets?.length && window.location.hash === "#support-tickets") {
      document.getElementById("support-tickets")?.scrollIntoView({ block: "start" });
    }
  }, [tickets?.length]);

  // While a ticket is open, check for the team's reply now and then.
  useEffect(() => {
    if (!openId) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [openId, load]);

  function updated(conversation) {
    setTickets((list) =>
      conversation.status === "needs_human"
        ? (list || []).map((t) => (t.id === conversation.id ? { ...t, ...conversation } : t))
        : (list || []).filter((t) => t.id !== conversation.id)
    );
  }

  return (
    <section className="account-section tickets" id="support-tickets">
      <div className="account-section__head">
        <h3>Support tickets</h3>
      </div>
      <p className="account-copy">
        Questions you've passed to our team. No need to wait around: we'll email you when we reply, and you can
        answer here anytime. A ticket disappears once it's resolved.
      </p>
      {tickets === null ? (
        <p className="muted">Loading…</p>
      ) : tickets.length === 0 ? (
        <p className="tickets__empty">
          No open support tickets. If you ask our chat assistant something it needs our team for (like a return),
          it'll show up here.
        </p>
      ) : (
      <ul className="ticket-list">
        {tickets.map((t) => (
          <Ticket
            key={t.id}
            ticket={t}
            open={openId === t.id}
            onToggle={() => setOpenId((id) => (id === t.id ? null : t.id))}
            call={call}
            onUpdated={updated}
          />
        ))}
      </ul>
      )}
    </section>
  );
}

function Ticket({ ticket, open, onToggle, call, onUpdated }) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const msgsRef = useRef(null);
  const panelId = `ticket-${ticket.id}`;

  const visible = ticket.messages.filter((m) => m.text);
  const last = visible[visible.length - 1];
  const replied = last?.role === "owner";
  const firstAsk = visible.find((m) => m.role === "user");
  const title = TOPIC[ticket.flagTopic] || "Support request";

  // Newest message in view when it opens or a new one arrives.
  useEffect(() => {
    if (open && msgsRef.current) msgsRef.current.scrollTop = msgsRef.current.scrollHeight;
  }, [open, visible.length]);

  async function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setError(null);
    try {
      const conversation = await call(`/chat/conversations/${encodeURIComponent(ticket.id)}/messages`, {
        method: "POST",
        body: { text },
      });
      setDraft("");
      onUpdated(conversation);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <li className={`ticket${open ? " is-open" : ""}`}>
      <button type="button" className="ticket__head" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <div className="ticket__title">
          <strong>{title}</strong>
          <span className="ticket__sub">{ticket.flagReason || firstAsk?.text || ""}</span>
        </div>
        <div className="ticket__meta">
          <span className={`ticket__state${replied ? " is-replied" : ""}`}>{replied ? "New reply" : "Waiting for our reply"}</span>
          <span className="ticket__when">{when(ticket.updatedAt)}</span>
          <span className="order-row__chev" aria-hidden="true" />
        </div>
      </button>

      <div id={panelId} className="ticket__panel" inert={open ? undefined : ""}>
        <div className="ticket__panel-inner">
          <div className="ticket__msgs" ref={msgsRef}>
            {visible.map((m, i) => (
              <div key={i} className={`ticket__msg ticket__msg--${m.role}`}>
                <span className="ticket__who">{m.role === "user" ? "You" : m.role === "owner" ? "Natela Fit" : "Assistant"}</span>
                {m.text}
              </div>
            ))}
          </div>
          <form className="ticket__form" onSubmit={send}>
            <input
              className="fld"
              placeholder="Write a reply…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={sending}
              maxLength={2000}
              aria-label="Reply to this ticket"
            />
            <button className="btn btn--grad" type="submit" disabled={sending || !draft.trim()}>
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
          {error && <p className="account-error">{error}</p>}
        </div>
      </div>
    </li>
  );
}
