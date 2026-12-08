import { useCallback, useEffect, useRef, useState } from "react";

/* My account → Support tickets (its own tab): conversations the chat
   assistant handed to the team that aren't resolved yet
   (GET /chat/tickets). The shopper doesn't have to wait in the chat for
   an answer: they can come back here anytime to read the reply and
   answer it (we also email them when the team replies). When the team
   marks a ticket resolved it disappears from this list, and so does one
   the shopper closes themselves ("Mark as resolved", which moves it to
   the admin's Resolved tab).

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

  // While a ticket is open, check for the team's reply now and then.
  useEffect(() => {
    if (!openId) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [openId, load]);

  function updated(conversation) {
    setTickets((list) =>
      conversation.status === "needs_human"
        ? (list || []).map((ticket) => (ticket.id === conversation.id ? { ...ticket, ...conversation } : ticket))
        : (list || []).filter((ticket) => ticket.id !== conversation.id)
    );
  }

  return (
    <section className="tickets" id="support-tickets">
      <p className="account-copy">
        Questions you've passed to our team. No need to wait around: we'll email you when we reply, and you can
        answer here anytime. A ticket disappears once it's resolved. All sorted? Mark it resolved yourself.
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
        {tickets.map((ticket) => (
          <Ticket
            key={ticket.id}
            ticket={ticket}
            open={openId === ticket.id}
            onToggle={() => setOpenId((id) => (id === ticket.id ? null : ticket.id))}
            call={call}
            onUpdated={updated}
          />
        ))}
      </ul>
      )}
    </section>
  );
}

/* One ticket: a summary row that folds open into the conversation and a
   reply box. A reply posts to the same messages route as the chat widget. */
function Ticket({ ticket, open, onToggle, call, onUpdated }) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState(null);
  const msgsRef = useRef(null);
  const panelId = `ticket-${ticket.id}`;

  const visible = ticket.messages.filter((message) => message.text);
  const last = visible[visible.length - 1];
  const replied = last?.role === "owner";
  const firstAsk = visible.find((message) => message.role === "user");
  const title = TOPIC[ticket.flagTopic] || "Support request";

  // Newest message in view when it opens or a new one arrives.
  useEffect(() => {
    if (open && msgsRef.current) msgsRef.current.scrollTop = msgsRef.current.scrollHeight;
  }, [open, visible.length]);

  async function send(event) {
    event.preventDefault();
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

  /* All sorted: close the ticket. It moves to the team's Resolved list
     and drops off this one. */
  async function resolve() {
    if (!window.confirm("Mark this ticket as resolved? It will be closed. You can always start a new chat if you need us again.")) return;
    setResolving(true);
    setError(null);
    try {
      const conversation = await call(`/chat/conversations/${encodeURIComponent(ticket.id)}/resolve`, { method: "POST" });
      onUpdated(conversation);
    } catch (err) {
      setError(err.message);
      setResolving(false);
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
            {visible.map((message, index) => (
              <div key={index} className={`ticket__msg ticket__msg--${message.role}`}>
                <span className="ticket__who">{message.role === "user" ? "You" : message.role === "owner" ? "Natela Fit" : "Assistant"}</span>
                {message.text}
              </div>
            ))}
          </div>
          <form className="ticket__form" onSubmit={send}>
            <input
              className="fld"
              placeholder="Write a reply…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={sending}
              maxLength={2000}
              aria-label="Reply to this ticket"
            />
            <button className="btn btn--grad" type="submit" disabled={sending || resolving || !draft.trim()}>
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
          <div className="ticket__resolve">
            <span>Question answered?</span>
            <button type="button" className="btn btn--outline" onClick={resolve} disabled={sending || resolving}>
              {resolving ? "Closing…" : "Mark as resolved"}
            </button>
          </div>
          {error && <p className="account-error">{error}</p>}
        </div>
      </div>
    </li>
  );
}
