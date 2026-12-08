import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import { load, save } from "../lib/localStore";

/* ---------------------------------------------------------
   ChatWidget — the floating help/returns chatbot.

   Works signed out or signed in: anonymous visitors are identified
   by a sessionId generated once and kept in localStorage (same
   pattern CartContext uses for the guest cart); signed-in shoppers
   are identified by their Firebase token, the same way Cart.jsx and
   CheckoutSuccess.jsx authenticate other calls.

   The bot answers on its own until it hands the conversation off to
   the owner. It's a scripted bot (support-service bot.js, no AI): its
   messages can carry `options`, quick-reply buttons shown under the
   newest one, which send their label as the shopper's message. Typing
   works too. From then on this just polls for the owner's reply —
   there's no push mechanism on the backend.

   API calls (support-service, through the gateway; always with the
   X-Session-Id header, plus the Firebase token when signed in):
     POST /chat/conversations                start a chat (greeting)
     GET  /chat/conversations/:id            reopen it / poll every 12 s
     POST /chat/conversations/:id/messages   send a message; the bot's
                                             reply comes back in the answer
   --------------------------------------------------------- */

const SESSION_KEY = "natela.chatSession";
const CONVERSATION_KEY = "natela.chatConversation";
const POLL_EVERY_MS = 12000;

/* Starter buttons for an older chat whose greeting has no `options`. */
const PRESET_QUESTIONS = ["Where's my order?", "Help me choose a size", "I'd like to return something"];

/* The quick replies to show: the newest message's own options while the
   bot is answering, or the starter buttons on an old-style greeting. */
function quickReplies(conversation) {
  if (!conversation || conversation.status !== "bot") return [];
  const last = conversation.messages[conversation.messages.length - 1];
  if (last?.role !== "assistant") return [];
  if (last.options?.length) return last.options;
  return conversation.messages.some((message) => message.role === "user") ? [] : PRESET_QUESTIONS;
}

/* This browser's anonymous chat id: made once, then reused, so a signed-out
   visitor can come back to the same conversation. */
function getSessionId() {
  let id = load(SESSION_KEY, null);
  if (!id) {
    id = crypto.randomUUID();
    save(SESSION_KEY, id);
  }
  return id;
}

export default function ChatWidget() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [conversation, setConversation] = useState(null);
  const [input, setInput] = useState("");
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const bodyRef = useRef(null);
  const sessionId = useRef(getSessionId()).current;

  // The browser's chat id goes along even when signed in, so a chat
  // started signed out stays reachable and joins the account (it then
  // shows under My account → Orders → Support tickets).
  async function authOptions() {
    const headers = { "X-Session-Id": sessionId };
    if (user) return { token: await user.getIdToken(), headers };
    return { headers };
  }

  async function ensureConversation() {
    const existingId = load(CONVERSATION_KEY, null);
    if (existingId) {
      try {
        return await api(`/chat/conversations/${existingId}`, { ...(await authOptions()) });
      } catch {
        save(CONVERSATION_KEY, null); // gone or no longer ours — start fresh below
      }
    }
    const created = await api("/chat/conversations", { method: "POST", ...(await authOptions()) });
    save(CONVERSATION_KEY, created.id);
    return created;
  }

  async function openPanel() {
    setOpen(true);
    if (conversation) return;
    setStarting(true);
    setError(null);
    try {
      setConversation(await ensureConversation());
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  }

  /* "New chat": forget this conversation and start a fresh one (greeting
     and preset questions again). The old one stays on the server, so if
     it was handed to the owner they can still see it in the admin. */
  async function resetChat() {
    if (starting || sending) return;
    save(CONVERSATION_KEY, null);
    setConversation(null);
    setInput("");
    setError(null);
    setStarting(true);
    try {
      const created = await api("/chat/conversations", { method: "POST", ...(await authOptions()) });
      save(CONVERSATION_KEY, created.id);
      setConversation(created);
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  }

  async function send(preset) {
    const text = (preset ?? input).trim();
    if (!text || sending || !conversation) return;
    if (!preset) setInput("");
    setSending(true);
    setError(null);
    setConversation((prevConversation) => ({ ...prevConversation, messages: [...prevConversation.messages, { role: "user", text }] }));
    try {
      const updated = await api(`/chat/conversations/${conversation.id}/messages`, {
        method: "POST",
        body: { text },
        ...(await authOptions()),
      });
      setConversation(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  // Pick up the owner's reply while handed off and the panel is open.
  useEffect(() => {
    if (!open || !conversation || conversation.status !== "needs_human") return undefined;
    const id = conversation.id;
    const timer = setInterval(async () => {
      try {
        setConversation(await api(`/chat/conversations/${id}`, { ...(await authOptions()) }));
      } catch {
        /* a missed poll just tries again next tick */
      }
    }, POLL_EVERY_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, conversation?.status, conversation?.id]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [conversation?.messages.length]);

  return (
    <>
      <button className="chat-bubble" onClick={() => (open ? setOpen(false) : openPanel())} aria-label={open ? "Close chat" : "Chat with us"}>
        {/* Outline speech bubble: brand orange → red line, white inside
            (the --brand-orange / --brand-red hexes; SVG attributes can't
            use CSS vars). Three dots when closed, an ✕ when open. */}
        <svg width="46" height="46" viewBox="0 0 48 48" aria-hidden="true">
          <defs>
            <linearGradient id="chat-bubble-line" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fbb040" />
              <stop offset="1" stopColor="#e93e3a" />
            </linearGradient>
          </defs>
          <path
            d="M10 7h28a6 6 0 0 1 6 6v15a6 6 0 0 1-6 6H22l-9 8v-8h-3a6 6 0 0 1-6-6V13a6 6 0 0 1 6-6z"
            fill="#fff"
            stroke="url(#chat-bubble-line)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {open ? (
            <path d="M19 15l10 10M29 15l-10 10" stroke="#e93e3a" strokeWidth="2.5" strokeLinecap="round" />
          ) : (
            <g fill="#e93e3a">
              <circle cx="16" cy="20.5" r="2" />
              <circle cx="24" cy="20.5" r="2" />
              <circle cx="32" cy="20.5" r="2" />
            </g>
          )}
        </svg>
      </button>

      {open && (
        <div className="chat-panel">
          <div className="chat-panel__head">
            <span className="chat-panel__title">Natela Fit help</span>
            <div className="chat-panel__actions">
              <button
                type="button"
                className="chat-panel__new"
                onClick={resetChat}
                disabled={starting || sending || !conversation || conversation.messages.length <= 1}
              >
                New chat
              </button>
              <button className="chat-panel__close" onClick={() => setOpen(false)} aria-label="Close chat">
                ✕
              </button>
            </div>
          </div>

          <div className="chat-panel__body" ref={bodyRef}>
            {starting && <p className="muted" style={{ fontSize: 13 }}>Connecting…</p>}
            {conversation?.messages.map((message, index) => (
              <div key={index} className={`chat-msg chat-msg--${message.role}`}>
                {message.text}
              </div>
            ))}
            {quickReplies(conversation).length > 0 && !sending && (
              <div className="chat-presets" role="group" aria-label="Quick replies">
                {quickReplies(conversation).map((option) => (
                  <button key={option} type="button" className="chat-preset" onClick={() => send(option)}>
                    {option}
                  </button>
                ))}
              </div>
            )}
          </div>

          {conversation?.status === "needs_human" && (
            <div className="chat-panel__notice">
              You're connected with our team. No need to wait: they'll reply here
              {user ? " and under My account → Orders → Support tickets" : ""}.
            </div>
          )}
          {error && (
            <div className="chat-panel__notice" style={{ color: "var(--brand-red)", borderTopColor: "var(--brand-red)" }}>
              {error}
            </div>
          )}

          <form
            className="chat-panel__form"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <input
              className="fld"
              placeholder="Type a message or tap an option…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={starting || sending}
            />
            <button className="btn btn--grad" type="submit" disabled={starting || sending || !input.trim()}>
              Send
            </button>
          </form>
        </div>
      )}
    </>
  );
}
