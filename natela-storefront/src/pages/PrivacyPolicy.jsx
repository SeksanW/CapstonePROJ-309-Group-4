import { Link } from "react-router-dom";
import { CONTACT_EMAIL } from "./Contact";

/* /privacy-policy — what the store collects, why, and who it's shared
   with. Linked from the footer and under the Pay button.
   Written to match what the code actually does; keep it in step if a
   service is added or removed (payments, carriers, email, hosting).
   The owners should have it reviewed before launch. */

const UPDATED = "December 7, 2026";

export default function PrivacyPolicy() {
  return (
    <div className="page guide policy">
      <span className="eyebrow">Privacy policy</span>
      <h1 className="about-h1">Your privacy</h1>
      <p className="about-body policy__note">Last updated {UPDATED}.</p>
      <p className="about-body">
        Natela Fit Wear ("Natela Fit", "we") is based in Calgary, Alberta. This page explains what personal information we
        collect when you shop with us, why we need it, who we share it with, and the choices you have. We only collect what
        we need to sell and deliver your order and to help you if something goes wrong.
      </p>

      <h2 className="about-h2">What we collect</h2>
      <ul className="policy__list">
        <li>
          <strong>When you order:</strong> your name, email, shipping address and phone number, what you bought, and the
          totals. Your phone number is given to the carrier for the delivery.
        </li>
        <li>
          <strong>Payment details:</strong> card, Apple Pay, Google Pay and PayPal details go straight to our payment
          providers (Stripe and PayPal). <strong>We never see or store your card number.</strong> We only keep a reference
          to the payment so we can match it to your order or refund it.
        </li>
        <li>
          <strong>If you create an account:</strong> your email and name, and anything you choose to save: phone number,
          shipping addresses, saved cards (kept by Stripe, not us), and your newsletter choice.
        </li>
        <li>
          <strong>If you contact us or use the help chat:</strong> your messages and the email you give us.
        </li>
        <li>
          <strong>Store statistics:</strong> an anonymous visit number kept in your browser and which pages and checkout
          steps were reached (for example "viewed cart" or "started checkout"). This is not linked to your name or email
          unless you place an order, and is only used to see how the store is doing and where shoppers get stuck.
        </li>
      </ul>

      <h2 className="about-h2">Why we use it</h2>
      <ul className="policy__list">
        <li>To take payment, pack and ship your order, and give you tracking.</li>
        <li>To email your receipt and order updates (shipped, out for delivery, delivered).</li>
        <li>To handle returns, refunds and questions.</li>
        <li>
          If you started a checkout but didn't finish, we may send you a reminder about that order. Every reminder has an
          unsubscribe link.
        </li>
        <li>
          Marketing emails (new collections, offers) <strong>only if you sign up</strong>. You can unsubscribe at any time
          from the link in any email or on your account page.
        </li>
        <li>To prevent fraud and keep the store secure.</li>
      </ul>
      <p className="about-body">We don't sell your information, and we don't use advertising or tracking cookies.</p>

      <h2 className="about-h2">Who we share it with</h2>
      <p className="about-body">
        Only the companies that help us run the store, and only what each one needs to do its job:
      </p>
      <ul className="policy__list">
        <li>
          <strong>Stripe</strong> and <strong>PayPal</strong>: payments (your name, email, shipping address and order
          total).
        </li>
        <li>
          <strong>Canada Post</strong> and <strong>UPS</strong>: shipping prices and delivery (your name, address and
          phone).
        </li>
        <li>
          <strong>Resend</strong> and <strong>Amazon Web Services (SES)</strong>: sending our emails (your email address and
          the message).
        </li>
        <li>
          <strong>Google Firebase</strong>: sign-in and the database where orders and accounts are stored.
        </li>
        <li>
          <strong>DigitalOcean</strong>: the servers that run the store.
        </li>
      </ul>
      {/* The help chat is our own scripted bot, so chat messages aren't sent to
          anyone else. If the optional Claude version is switched on
          (support-service CHAT_BOT=claude), add Anthropic back to this list. */}
      <p className="about-body">
        Some of these companies store information outside Canada (for example in the United States), where it may be
        accessed by authorities under local law. We may also share information if the law requires it.
      </p>

      <h2 className="about-h2">How long we keep it</h2>
      <p className="about-body">
        We keep order records for as long as we need them for taxes, accounting, returns and warranty questions (in Canada,
        usually up to 7 years). Account details are kept until you delete your account. Unfinished checkouts and store
        statistics are kept only as long as they're useful for running the store.
      </p>

      <h2 className="about-h2">Your choices</h2>
      <ul className="policy__list">
        <li>
          <strong>See or correct your information:</strong> on your <Link to="/account">account page</Link>, or by
          emailing us.
        </li>
        <li>
          <strong>Delete your account:</strong> from the account page. This removes your sign-in, saved addresses, saved
          cards and newsletter subscription. Past orders are kept for our records as described above.
        </li>
        <li>
          <strong>Stop emails:</strong> use the unsubscribe link in any marketing or reminder email. Receipts and delivery
          updates for an order you placed are still sent.
        </li>
        <li>
          <strong>Ask us anything</strong> about your information, or make a complaint, by emailing us (below). If you're
          not satisfied, you can contact the Office of the Information and Privacy Commissioner of Alberta or the Office of
          the Privacy Commissioner of Canada.
        </li>
      </ul>

      <h2 className="about-h2">Security</h2>
      <p className="about-body">
        The store only runs over secure (https) connections, payments are handled by Stripe and PayPal, and access to order
        information is limited to the store owners. No system is perfectly secure, but if a breach ever puts your
        information at real risk, we'll tell you as the law requires.
      </p>

      <div className="policy__help">
        <strong>Privacy questions?</strong> Email us at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We may
        update this policy from time to time; the date at the top shows the latest version.
      </div>
    </div>
  );
}
