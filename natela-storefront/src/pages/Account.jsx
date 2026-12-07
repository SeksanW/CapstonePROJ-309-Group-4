import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { authErrorMessage, isSignInCancelled, isVerified, useAuth } from "../context/AuthContext";
import { money } from "../context/CartContext";
import { api } from "../lib/api";
import ShortsIcon from "../components/ShortsIcon";
import OrderTracker from "../components/OrderTracker";
import SupportTickets from "../components/SupportTickets";

/* /account — the signed-in shopper's page. A sidebar of tabs on the left,
   the chosen tab on the right, and "Delete account" in the bottom-right
   corner.

     Account information   email, name, phone (optional), saved addresses,
                         saved cards
     Order history         every past order
     Support tickets       open conversations with the team (components/
                           SupportTickets); the "we've replied" email links here
     Subscription         the Fight Card (newsletter) on or off; the same
                           list the footer's "Join Our Fight Card" adds to

   The tab is in the URL (?tab=orders), so it survives a refresh and can be
   linked to. Cards are added on Stripe's own page, so card numbers never
   pass through this site; Stripe sends the shopper back with
   ?card_session=, which is confirmed and then removed from the URL.

   Saved cards and the newsletter need a verified email (Google accounts
   already are).

   API calls (all to order-service through the gateway, with the
   shopper's Firebase token, via `call` in AccountPage):
     GET    /account/profile                     phone, addresses, newsletter
     PUT    /account/phone · /account/addresses · /account/newsletter
     GET    /account/payment-methods             saved cards (brand, last 4)
     POST   /account/payment-methods/setup       → Stripe's "add a card" page
     POST   /account/payment-methods/setup/:session/confirm   after Stripe
     DELETE /account/payment-methods/:id         remove a card
     GET    /orders/mine · /orders/claimable     order history + guest orders
     POST   /orders/guest/:id/claim              attach a guest order
     DELETE /account                             cards, addresses, newsletter
   Name, email and password changes go to Firebase (AuthContext), not here. */

const TABS = [
  { id: "info", label: "Account information" },
  { id: "orders", label: "Order history" },
  { id: "support", label: "Support tickets" },
  { id: "subscription", label: "Subscription" },
];

const STATUS_LABEL = { paid: "Paid", shipped: "Shipped", cancelled: "Cancelled", delivered: "Delivered" };

// Same codes as the backend's SHIPPING_COUNTRIES (order-service schemas.js):
// North America, Australia/New Zealand, Europe, Southeast Asia and East Asia.
const COUNTRY_CODES = [
  "CA", "US", "AU", "NZ",
  "AD", "AL", "AT", "AX", "BA", "BE", "BG", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FO", "FR",
  "GB", "GG", "GI", "GR", "HR", "HU", "IE", "IM", "IS", "IT", "JE", "LI", "LT", "LU", "LV", "MC", "MD",
  "ME", "MK", "MT", "NL", "NO", "PL", "PT", "RO", "RS", "SE", "SI", "SJ", "SK", "SM", "UA", "VA", "XK",
  "BN", "ID", "KH", "LA", "MM", "MY", "PH", "SG", "TH", "TL", "VN",
  "CN", "HK", "JP", "KR", "MN", "MO", "TW",
];
// [code, name] for the address form: Canada first, then A–Z by name. The
// names come from the browser (Intl.DisplayNames), so they're never misspelt.
const regionName = new Intl.DisplayNames(["en"], { type: "region" });
const COUNTRIES = COUNTRY_CODES.map((code) => [code, regionName.of(code) || code]).sort(([codeA, nameA], [codeB, nameB]) =>
  codeA === "CA" ? -1 : codeB === "CA" ? 1 : nameA.localeCompare(nameB)
);
const MAX_ADDRESSES = 5;

const dateFmt = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "short", day: "numeric" });

/* Waits for Firebase to restore the session, then shows the page or sends
   a signed-out visitor to sign in (and back here afterwards). Keyed by uid
   so switching accounts starts the page fresh. */
export default function Account() {
  const { user, ready, version } = useAuth();
  if (!ready) return <div className="page account-page muted">Loading your account…</div>;
  if (!user) return <Navigate to="/account/sign-in?next=/account" replace />;
  return <AccountPage key={user.uid} user={user} version={version} />;
}

/* The sidebar + the chosen tab. Reads the tab from ?tab=, and builds the
   one `call` helper every tab uses to reach the backend as this shopper. */
function AccountPage({ user }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const verified = isVerified(user);
  // Older "we've replied" emails linked to ?tab=orders#support-tickets.
  const legacySupport = params.get("tab") === "orders" && window.location.hash === "#support-tickets";
  const asked = legacySupport ? "support" : params.get("tab");
  const tab = TABS.some((option) => option.id === asked) ? asked : "info";

  // Shared by every tab: a call to the backend as this shopper.
  const call = useCallback(
    async (path, options = {}) => api(path, { ...options, token: await user.getIdToken() }),
    [user]
  );

  function chooseTab(id) {
    setParams(id === "info" ? {} : { tab: id }, { replace: true });
  }

  return (
    <div className="page account-page">
      <div className="account-head">
        <div>
          <h1 className="h1">My account</h1>
          <p className="muted">{user.displayName ? `${user.displayName} · ${user.email}` : user.email}</p>
        </div>
        <button className="btn btn--quiet" onClick={() => signOut().then(() => navigate("/", { replace: true }))}>
          Sign out
        </button>
      </div>

      {!verified && <VerifyNotice email={user.email} />}

      <div className="panel account-shell">
        <nav className="account-nav" aria-label="Account sections">
          <div className="account-nav__title">Account</div>
          <ul role="tablist" aria-orientation="vertical">
            {TABS.map((option) => (
              <li key={option.id}>
                <button
                  type="button"
                  role="tab"
                  id={`acct-tab-${option.id}`}
                  aria-selected={tab === option.id}
                  aria-controls="acct-panel"
                  className={tab === option.id ? "is-active" : ""}
                  onClick={() => chooseTab(option.id)}
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="account-main" id="acct-panel" role="tabpanel" aria-labelledby={`acct-tab-${tab}`}>
          {tab === "info" && (
            <>
              <h2 className="h3 account-main__title">Account information</h2>
              <Details user={user} call={call} />
              <Addresses call={call} />
              <SavedCards call={call} verified={verified} />
            </>
          )}
          {tab === "orders" && (
            <>
              <h2 className="h3 account-main__title">Order history</h2>
              <Orders call={call} verified={verified} />
            </>
          )}
          {tab === "support" && (
            <>
              <h2 className="h3 account-main__title">Support tickets</h2>
              {/* Open (unresolved) conversations with the team, to pick up later. */}
              <SupportTickets call={call} />
            </>
          )}
          {tab === "subscription" && (
            <>
              <h2 className="h3 account-main__title">Subscription</h2>
              <Subscription call={call} verified={verified} email={user.email} />
            </>
          )}
        </div>

        <div className="account-shell__foot">
          <DeleteAccount user={user} call={call} />
        </div>
      </div>
    </div>
  );
}

/* ---------- unverified email ---------- */

/* Banner for email/password accounts that haven't clicked Firebase's
   verification link yet: resend the email, or re-check after clicking it
   (refreshUser also fetches a new token so the backend sees "verified"). */
function VerifyNotice({ email }) {
  const { resendVerification, refreshUser } = useAuth();
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(action) {
    setBusy(true);
    setMsg(null);
    try {
      setMsg(await action());
    } catch (err) {
      setMsg(authErrorMessage(err));
    }
    setBusy(false);
  }

  return (
    <div className="notice account-notice" role="status">
      <div>
        <strong>Check your inbox to verify {email}.</strong> Until you do, you can still shop and check out
        as a guest, but saved cards, account checkout and the newsletter stay off.
        <div className="account-notice__actions">
          <button
            className="btn btn--quiet"
            disabled={busy}
            onClick={() => run(async () => ((await refreshUser()) ? null : "Not verified yet. Click the link in the email, then try again."))}
          >
            I've verified it
          </button>
          <button
            className="btn btn--quiet"
            disabled={busy}
            onClick={() => run(async () => (await resendVerification(), "Sent. Check your inbox (and spam folder)."))}
          >
            Resend email
          </button>
        </div>
        {msg && <div className="account-notice__msg">{msg}</div>}
      </div>
    </div>
  );
}

/* ---------- tab 1: account information ---------- */

/* A titled box on the account page; `aside` sits on the right of the title. */
function Section({ title, children, aside }) {
  return (
    <section className="account-section">
      <div className="account-section__head">
        <h3>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/* Name, email and password. These live in Firebase, not our database, so
   they're saved through AuthContext. Google-only accounts can add a password
   through Firebase's reset email. */
function Details({ user, call }) {
  const { updateName, resetPassword } = useAuth();
  const [name, setName] = useState(user.displayName || "");
  const [msg, setMsg] = useState(null);
  const [changingEmail, setChangingEmail] = useState(false);
  const providers = user.providerData.map((provider) => provider.providerId);
  const hasPassword = providers.includes("password");

  async function save(event) {
    event.preventDefault();
    try {
      await updateName(name);
      setMsg("Name saved.");
    } catch (err) {
      setMsg(authErrorMessage(err));
    }
  }

  async function changePassword() {
    try {
      await resetPassword(user.email);
      setMsg(`We've emailed ${user.email} a link to ${hasPassword ? "change" : "set"} your password.`);
    } catch (err) {
      setMsg(authErrorMessage(err));
    }
  }

  return (
    <Section title="Email & name">
      <dl className="account-facts">
        <dt>Email</dt>
        <dd>
          {user.email}{" "}
          <span className={`account-badge${user.emailVerified ? " is-ok" : ""}`}>
            {user.emailVerified ? "Verified" : "Not verified"}
          </span>
          {!changingEmail && (
            <>
              {" · "}
              <button type="button" className="link-btn" onClick={() => (setChangingEmail(true), setMsg(null))}>
                Change email
              </button>
            </>
          )}
          {changingEmail && (
            <ChangeEmail
              user={user}
              hasPassword={hasPassword}
              onDone={(note) => (setChangingEmail(false), setMsg(note))}
            />
          )}
        </dd>
        <dt>Password</dt>
        <dd>
          {hasPassword ? "••••••••" : "Not set (signs in with Google)"}
          {" · "}
          <button type="button" className="link-btn" onClick={changePassword}>
            {hasPassword ? "Change password" : "Add a password"}
          </button>
        </dd>
      </dl>
      <form onSubmit={save} className="account-name-form">
        <label htmlFor="acct-name" className="account-field__label">
          Name
        </label>
        <div className="account-inline">
          <input id="acct-name" className="fld" value={name} onChange={(event) => (setName(event.target.value), setMsg(null))} />
          <button className="btn btn--quiet" disabled={!name.trim() || name.trim() === (user.displayName || "")}>
            Save
          </button>
        </div>
      </form>
      <PhoneForm call={call} onSaved={setMsg} />
      {msg && <div className="account-field__hint">{msg}</div>}
    </Section>
  );
}

/* Optional phone number, kept with the account (and on Stripe for
   receipts). Leave empty to remove it. */
function PhoneForm({ call, onSaved }) {
  const [saved, setSaved] = useState(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    call("/account/profile")
      .then((profile) => !cancelled && (setSaved(profile.phone), setPhone(profile.phone)))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [call]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await call("/account/phone", { method: "PUT", body: { phone } });
      setSaved(result.phone);
      setPhone(result.phone);
      onSaved(result.phone ? "Phone number saved." : "Phone number removed.");
    } catch (err) {
      setError(err.details?.[0]?.message || err.message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save} className="account-name-form" style={{ marginTop: 14 }}>
      <label htmlFor="acct-phone" className="account-field__label">
        <span>
          Phone <span className="muted">(optional)</span>
        </span>
      </label>
      <div className="account-inline">
        <input
          id="acct-phone"
          type="tel"
          className="fld"
          placeholder="+1 403 555 0123"
          value={phone}
          onChange={(event) => (setPhone(event.target.value), setError(null), onSaved(null))}
          autoComplete="tel"
          disabled={saved === null}
        />
        <button className="btn btn--quiet" disabled={busy || saved === null || phone.trim() === saved}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      {error && <div className="account-error" style={{ marginTop: 6 }}>{error}</div>}
    </form>
  );
}

const EMPTY_ADDRESS = { label: "", name: "", line1: "", line2: "", city: "", region: "", postalCode: "", country: "CA", phone: "" };

/* Up to MAX_ADDRESSES saved shipping addresses; the first is the default.
   Every change sends the whole list (PUT /account/addresses) and shows what
   the server saved, so the screen never drifts from the database. */
function Addresses({ call }) {
  const [addresses, setAddresses] = useState(null);
  const [editing, setEditing] = useState(null); // an address being added/edited
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    call("/account/profile")
      .then((profile) => !cancelled && setAddresses(profile.addresses))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [call]);

  // The whole list is saved each time; the first one is the default.
  async function saveList(next) {
    setBusy(true);
    setError(null);
    try {
      setAddresses(await call("/account/addresses", { method: "PUT", body: { addresses: next } }));
      setEditing(null);
    } catch (err) {
      setError(err.details?.[0]?.message || err.message);
    }
    setBusy(false);
  }

  function submit(event) {
    event.preventDefault();
    const exists = addresses.some((address) => address.id === editing.id);
    saveList(exists ? addresses.map((address) => (address.id === editing.id ? editing : address)) : [...addresses, editing]);
  }

  const makeDefault = (address) => saveList([address, ...addresses.filter((other) => other.id !== address.id)]);
  const remove = (address) => window.confirm("Remove this address?") && saveList(addresses.filter((other) => other.id !== address.id));
  const set = (key) => (event) => setEditing((prevEditing) => ({ ...prevEditing, [key]: event.target.value }));

  return (
    <Section
      title="Addresses"
      aside={
        addresses && !editing && addresses.length < MAX_ADDRESSES && (
          <button type="button" className="link-btn" onClick={() => setEditing({ ...EMPTY_ADDRESS, id: crypto.randomUUID() })}>
            + Add address
          </button>
        )
      }
    >
      {error && <p className="account-error">{error}</p>}
      {!addresses && !error && <p className="muted">Loading…</p>}
      {addresses?.length === 0 && !editing && <p className="muted">No saved addresses yet.</p>}

      {addresses?.length > 0 && (
        <ul className="address-list">
          {addresses.map((address, index) => (
            <li key={address.id}>
              <div>
                <div className="address-list__top">
                  {address.label && <strong>{address.label}</strong>}
                  {index === 0 && <span className="account-badge is-ok">Default</span>}
                </div>
                <address>
                  {address.name}
                  <br />
                  {address.line1}
                  {address.line2 && `, ${address.line2}`}
                  <br />
                  {[address.city, address.region, address.postalCode].filter(Boolean).join(", ")}
                  <br />
                  {COUNTRIES.find(([code]) => code === address.country)?.[1] ?? address.country}
                  {address.phone && ` · ${address.phone}`}
                </address>
              </div>
              <div className="address-list__actions">
                <button type="button" className="link-btn" disabled={busy} onClick={() => setEditing(address)}>
                  Edit
                </button>
                {index > 0 && (
                  <button type="button" className="link-btn" disabled={busy} onClick={() => makeDefault(address)}>
                    Make default
                  </button>
                )}
                <button type="button" className="link-btn" disabled={busy} onClick={() => remove(address)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <form className="address-form" onSubmit={submit}>
          <div className="address-form__grid">
            <AddrField label="Label (optional)" value={editing.label} onChange={set("label")} placeholder="Home, Work…" />
            <AddrField label="Full name" value={editing.name} onChange={set("name")} required autoComplete="name" />
            <AddrField label="Address" value={editing.line1} onChange={set("line1")} required autoComplete="address-line1" wide />
            <AddrField label="Apt, suite (optional)" value={editing.line2} onChange={set("line2")} autoComplete="address-line2" wide />
            <AddrField label="City" value={editing.city} onChange={set("city")} required autoComplete="address-level2" />
            <AddrField label="Province / state" value={editing.region} onChange={set("region")} autoComplete="address-level1" />
            <AddrField label="Postal code" value={editing.postalCode} onChange={set("postalCode")} required autoComplete="postal-code" />
            <label className="address-form__field">
              <span>Country</span>
              <select className="fld" value={editing.country} onChange={set("country")} autoComplete="country">
                {COUNTRIES.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <AddrField label="Phone (optional)" value={editing.phone} onChange={set("phone")} autoComplete="tel" />
          </div>
          <div className="address-form__actions">
            <button type="button" className="btn btn--quiet" onClick={() => setEditing(null)} disabled={busy}>
              Cancel
            </button>
            <button className="btn btn--grad" disabled={busy}>
              {busy ? "Saving…" : "Save address"}
            </button>
          </div>
        </form>
      )}
    </Section>
  );
}

/* One labelled input in the address form; `wide` spans both columns. */
function AddrField({ label, wide, ...input }) {
  return (
    <label className={`address-form__field${wide ? " is-wide" : ""}`}>
      <span>{label}</span>
      <input className="fld" {...input} />
    </label>
  );
}

/* Firebase emails a link to the new address and only switches the
   account over once it's clicked. Needs the password (or Google) again
   first, the same as deleting the account. */
function ChangeEmail({ user, hasPassword, onDone }) {
  const { reauthenticate, changeEmail } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const valid = /^\S+@\S+\.\S+$/.test(email.trim()) && email.trim().toLowerCase() !== user.email.toLowerCase();

  // Not async before reauthenticate, so a Google popup isn't blocked.
  function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const next = email.trim();
    reauthenticate(password)
      .then(() => changeEmail(next))
      .then(() =>
        onDone(
          `We've sent a link to ${next}. Your email changes once you click it; you'll then be signed out and can sign in with the new address. Until then, keep using ${user.email}.`
        )
      )
      .catch((err) => {
        if (!isSignInCancelled(err)) setError(authErrorMessage(err));
        setBusy(false);
      });
  }

  return (
    <form className="address-form account-email-form" onSubmit={submit}>
      <div className="address-form__grid">
        <label className="address-form__field is-wide">
          <span>New email</span>
          <input type="email" className="fld" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" autoFocus />
        </label>
        {hasPassword ? (
          <label className="address-form__field is-wide">
            <span>Current password</span>
            <input
              type="password"
              className="fld"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
            />
          </label>
        ) : (
          <p className="account-field__hint is-wide">You'll be asked to confirm with Google first.</p>
        )}
      </div>
      {error && <p className="account-error" style={{ marginTop: 12 }}>{error}</p>}
      <div className="address-form__actions">
        <button type="button" className="btn btn--quiet" onClick={() => onDone(null)} disabled={busy}>
          Cancel
        </button>
        <button className="btn btn--grad" disabled={busy || !valid || (hasPassword && !password)}>
          {busy ? "Sending…" : "Send confirmation link"}
        </button>
      </div>
    </form>
  );
}

/* Saved cards, held by Stripe. "Add a card" opens Stripe's own page, so card
   numbers never touch this site; on the way back (?card_session=) the card is
   confirmed, then listed with only brand, last 4 and expiry. */
function SavedCards({ call, verified }) {
  const [params, setParams] = useSearchParams();
  const cardSession = params.get("card_session");
  const [cards, setCards] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!verified) return;
    let cancelled = false;
    // Back from Stripe's "add a card" page: confirm it first, then drop
    // the session id from the URL so a refresh doesn't repeat it.
    const load = cardSession
      ? call(`/account/payment-methods/setup/${encodeURIComponent(cardSession)}/confirm`, { method: "POST" }).finally(() =>
          setParams((prevParams) => (prevParams.delete("card_session"), prevParams), { replace: true })
        )
      : call("/account/payment-methods");
    load.then((list) => !cancelled && setCards(list)).catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [verified, cardSession, call, setParams]);

  async function addCard() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await call("/account/payment-methods/setup", { method: "POST" });
      window.location.assign(url); // Stripe's page
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function remove(card) {
    if (!window.confirm(`Remove ${brandName(card.brand)} ending ${card.last4}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await call(`/account/payment-methods/${encodeURIComponent(card.id)}`, { method: "DELETE" });
      setCards((list) => list.filter((savedCard) => savedCard.id !== card.id));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <Section
      title="Payment methods"
      aside={
        verified && (
          <button type="button" className="link-btn" onClick={addCard} disabled={busy}>
            {busy ? "One moment…" : "+ Add a card"}
          </button>
        )
      }
    >
      {!verified ? (
        <p className="muted">Verify your email to save a card.</p>
      ) : (
        <>
          {error && <p className="account-error">{error}</p>}
          {!cards && !error && <p className="muted">Loading…</p>}
          {cards?.length === 0 && <p className="muted">No saved cards yet.</p>}
          {cards?.length > 0 && (
            <ul className="card-list">
              {cards.map((card) => (
                <li key={card.id}>
                  <span>
                    <strong>{brandName(card.brand)}</strong> •••• {card.last4}
                    <span className="muted">
                      {" "}
                      · expires {card.expMonth}/{String(card.expYear).slice(-2)}
                    </span>
                  </span>
                  <button className="link-btn" onClick={() => remove(card)} disabled={busy}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="account-field__hint">
            Cards are stored by our payment provider, Stripe, never by Natela Fit. You can also tick “save this
            card” when you check out.
          </p>
        </>
      )}
    </Section>
  );
}

/* Stripe's card brand id ("visa", "amex"…) as people write it. */
function brandName(brand) {
  const names = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover", jcb: "JCB", unionpay: "UnionPay" };
  return names[brand] || (brand ? brand[0].toUpperCase() + brand.slice(1) : "Card");
}

/* ---------- tab 2: order history ---------- */

/* The number customers see in their emails: "#" + the id's last 8. */
const shortRef = (id) => `#${String(id).slice(-8).toUpperCase()}`;

/* Your orders, and below them any orders placed as a guest (no account)
   with this account's email, each with a "Claim order" button that adds
   it to this account. Claiming needs a verified email, since that's the
   proof the inbox is yours. Once claimed an order belongs to this
   account: it moves up into your orders and can't be claimed by anyone
   again (the server refuses any order already linked to an account). */
function Orders({ call, verified }) {
  const [orders, setOrders] = useState(null);
  const [claimable, setClaimable] = useState([]);
  const [error, setError] = useState(null);
  const [claiming, setClaiming] = useState(null); // order id
  const [claimError, setClaimError] = useState(null); // { id, message }
  const [version, setVersion] = useState(0); // bump to reload both lists

  useEffect(() => {
    let cancelled = false;
    call("/orders/mine")
      .then((list) => !cancelled && setOrders(list))
      .catch((err) => !cancelled && setError(err.message));
    if (verified) {
      call("/orders/claimable")
        .then((list) => !cancelled && setClaimable(list))
        .catch(() => !cancelled && setClaimable([])); // the main list still shows
    }
    return () => {
      cancelled = true;
    };
  }, [call, verified, version]);

  // Orders claimed from the sign-in pop-up (components/ClaimPrompt): reload.
  useEffect(() => {
    const reload = () => setVersion((prevVersion) => prevVersion + 1);
    window.addEventListener("natela:orders-claimed", reload);
    return () => window.removeEventListener("natela:orders-claimed", reload);
  }, []);

  async function claim(order) {
    setClaiming(order.id);
    setClaimError(null);
    try {
      await call(`/orders/guest/${encodeURIComponent(order.id)}/claim`, { method: "POST" });
      setVersion((prevVersion) => prevVersion + 1);
    } catch (err) {
      setClaimError({
        id: order.id,
        message:
          err.status === 404
            ? "This order can't be claimed. It may already be linked to an account."
            : err.message,
      });
      setVersion((prevVersion) => prevVersion + 1); // refresh, so an order claimed elsewhere drops off
    } finally {
      setClaiming(null);
    }
  }

  if (error) return <p className="account-error">{error}</p>;
  if (!orders) return <p className="muted">Loading your orders…</p>;

  return (
    <>
      {orders.length === 0 ? (
        <div className="account-empty">
          <ShortsIcon size={48} />
          <p>No orders yet. Orders you place while signed in show up here.</p>
          <Link to="/" className="btn btn--grad">
            Shop all shorts
          </Link>
        </div>
      ) : (
        <ul className="order-list">
          {orders.map((order, index) => (
            <OrderRow key={order.id} order={order} defaultOpen={index === 0} />
          ))}
        </ul>
      )}

      {claimable.length > 0 && (
        <section className="account-section claim-section">
          <div className="account-section__head">
            <h3>Orders placed as a guest</h3>
          </div>
          <p className="account-copy">
            These orders were placed with your email address without signing in. Claim one to add it to your
            order history.
          </p>
          <ul className="order-list">
            {claimable.map((order) => (
              <OrderRow
                key={order.id}
                order={order}
                action={
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={() => claim(order)}
                    disabled={claiming !== null}
                  >
                    {claiming === order.id ? "Claiming…" : "Claim order"}
                  </button>
                }
                error={claimError?.id === order.id ? claimError.message : null}
              />
            ))}
          </ul>
        </section>
      )}
      {claimError && !claimable.some((order) => order.id === claimError.id) && (
        <p className="account-error">{claimError.message}</p>
      )}
    </>
  );
}

/* One order: a header you can tap (date, number, status, total) with the
   items and delivery progress folding open below it. The newest order
   starts open; the rest start closed so a long history stays short.
   The "Claim order" button (guest orders) stays outside, always visible. */
function OrderRow({ order, action, error, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = `order-${order.id}`;
  const count = order.items.reduce((total, item) => total + item.qty, 0);
  // A shipped order that has arrived says "Delivered".
  const shown = order.status === "shipped" && order.delivery?.stage === "delivered" ? "delivered" : order.status;

  return (
    <li className={`order-row${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="order-row__head order-row__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prevOpen) => !prevOpen)}
      >
        <div>
          <div className="order-row__date">{dateFmt.format(new Date(order.paidAt || order.createdAt))}</div>
          <div className="order-row__id" title={order.id}>
            Order {shortRef(order.id)} · {count} {count === 1 ? "item" : "items"}
          </div>
        </div>
        <div className="order-row__summary">
          <span className={`order-status order-status--${shown}`}>{STATUS_LABEL[shown] ?? shown}</span>
          <strong className="order-row__total">{money(order.totals.total)} CAD</strong>
          <span className="order-row__chev" aria-hidden="true" />
        </div>
      </button>

      <div id={panelId} className="order-row__panel" inert={open ? undefined : ""}>
        <div className="order-row__panel-inner">
          <ul className="order-row__items">
            {order.items.map((item) => (
              <li key={`${item.productId}__${item.size}`}>
                <div className="order-row__thumb">
                  {item.image ? <img src={item.image} alt="" /> : <ShortsIcon size={28} stroke={2} />}
                </div>
                <span>
                  {item.name} · size {item.size} × {item.qty}
                </span>
                <span>{money(item.price * item.qty)}</span>
              </li>
            ))}
          </ul>
          {/* Shipped: live delivery progress (components/OrderTracker). */}
          <OrderTracker delivery={order.delivery} trackingUrl={order.trackingUrl} orderId={order.id} />
          <div className="order-row__foot">
            <span className="muted">
              {order.shippingMethod ? `${order.shippingMethod.carrier} ${order.shippingMethod.service}`.trim() : ""}
              {order.trackingUrl && !order.delivery && (
                <>
                  {order.shippingMethod ? " · " : ""}
                  <a href={order.trackingUrl} target="_blank" rel="noreferrer">
                    Track package
                  </a>
                </>
              )}
            </span>
            <strong>{money(order.totals.total)} CAD</strong>
          </div>
        </div>
      </div>
      {action && <div className="order-row__action">{action}</div>}
      {error && <p className="account-error">{error}</p>}
    </li>
  );
}

/* ---------- tab 3: subscription ---------- */

/* The Fight Card (newsletter) switch. Same subscriber list as the footer's
   sign-up box; needs a verified email so nobody can subscribe someone else. */
function Subscription({ call, verified, email }) {
  const [subscribed, setSubscribed] = useState(null);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    call("/account/profile")
      .then((profile) => !cancelled && setSubscribed(profile.newsletter))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [call]);

  async function toggle() {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const { newsletter } = await call("/account/newsletter", { method: "PUT", body: { subscribed: !subscribed } });
      setSubscribed(newsletter);
      setMsg(newsletter ? "You're on the Fight Card. Welcome to the team!" : "You've left the Fight Card.");
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <Section title="Fight Card">
      <p className="account-copy">
        Be the first to know about new collections and exclusive offers, sent to <strong>{email}</strong>. No spam, and
        you can leave any time.
      </p>
      {error && <p className="account-error">{error}</p>}
      {!verified ? (
        <p className="muted">Verify your email to subscribe.</p>
      ) : subscribed === null && !error ? (
        <p className="muted">Loading…</p>
      ) : (
        subscribed !== null && (
          <div className="account-switch-row">
            <button
              type="button"
              role="switch"
              aria-checked={subscribed}
              className={`account-switch${subscribed ? " is-on" : ""}`}
              onClick={toggle}
              disabled={busy}
            >
              <span aria-hidden="true" />
            </button>
            <span>{subscribed ? "Subscribed to the Fight Card" : "Not subscribed"}</span>
          </div>
        )
      )}
      {msg && <div className="account-field__hint">{msg}</div>}
    </Section>
  );
}

/* ---------- delete account (bottom-right corner) ---------- */

/* Deletes the account in three steps, in this order: confirm the password
   (or Google) again, DELETE /account on our backend while the token still
   works, then delete the Firebase sign-in itself. Past orders are kept for
   the shop's records but unlinked from the account (like guest orders). */
function DeleteAccount({ user, call }) {
  const { reauthenticate, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const hasPassword = user.providerData.some((provider) => provider.providerId === "password");

  // Not async before reauthenticate: a Google account confirms in a popup,
  // which the browser may block if it isn't opened straight from the click.
  function confirmDelete() {
    setBusy(true);
    setError(null);
    reauthenticate(password)
      .then(() => call("/account", { method: "DELETE" })) // cards, addresses, newsletter
      .then(() => deleteAccount()) // the sign-in itself
      .then(() => navigate("/", { replace: true }))
      .catch((err) => {
        if (!isSignInCancelled(err)) setError(err.code ? authErrorMessage(err) : err.message);
        setBusy(false);
      });
  }

  if (!open) {
    return (
      <button type="button" className="account-delete-btn" onClick={() => setOpen(true)}>
        Delete account
      </button>
    );
  }

  return (
    <div className="account-delete" role="alertdialog" aria-labelledby="acct-delete-title">
      <h3 id="acct-delete-title">Delete your account?</h3>
      <p>
        This permanently removes your sign-in, saved addresses and saved cards, and unsubscribes you. Past orders are
        kept for the shop's records but are no longer linked to you. This can't be undone.
      </p>
      {hasPassword ? (
        <label className="account-field">
          <span className="account-field__label">Enter your password to confirm</span>
          <input
            type="password"
            className="fld"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
      ) : (
        <p className="account-field__hint">You'll be asked to confirm with Google.</p>
      )}
      {error && <p className="account-error">{error}</p>}
      <div className="account-delete__actions">
        <button type="button" className="btn btn--quiet" onClick={() => (setOpen(false), setPassword(""), setError(null))} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="account-delete__confirm" onClick={confirmDelete} disabled={busy || (hasPassword && !password)}>
          {busy ? "Deleting…" : "Delete my account"}
        </button>
      </div>
    </div>
  );
}
