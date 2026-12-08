import { useState } from "react";
import { useCart } from "../context/CartContext";
import { COUNTRIES, postalOk, postalRule } from "../lib/countries";

/* The cart's shipping box: where it ships, then the delivery options with
   their live price and estimated delivery time (CartContext asks
   order-service, which asks Canada Post / UPS and applies the owners' cap
   for that country). Checkout charges the option picked here at exactly
   this price, so the total doesn't change between the cart and paying.
   fields={false}: just the options (the checkout page has its own address
   form, which sets the same country and postal code). */

const daysText = (days) => {
  if (!days?.min) return null;
  return days.min === days.max || !days.max ? `${days.min} business day${days.min === 1 ? "" : "s"}` : `${days.min}–${days.max} business days`;
};

export default function ShippingPicker({ money, fields = true }) {
  const { shipTo, setShipTo, shipToReady, shipping, shippingMethod, chooseShipping, shippingError } = useCart();
  const [postalTouched, setPostalTouched] = useState(false);
  const rule = postalRule(shipTo.country);
  const postalProblem = postalTouched && shipTo.postalCode.trim() && !postalOk(shipTo.country, shipTo.postalCode) ? rule.hint : null;

  return (
    <section className={`ship-box${fields ? "" : " ship-box--bare"}`} aria-labelledby={fields ? "ship-box-title" : undefined} aria-label={fields ? undefined : "Delivery options"}>
      {fields && (
        <h2 id="ship-box-title" className="ship-box__title">
          Shipping
        </h2>
      )}
      {fields && (
      <div className="ship-box__fields">
        <label className="ship-box__field">
          <span>Country</span>
          <select
            className="fld"
            value={shipTo.country}
            onChange={(event) => {
              // Postal formats differ by country: start the code fresh.
              setShipTo({ country: event.target.value, postalCode: "" });
              setPostalTouched(false);
            }}
            autoComplete="shipping country"
          >
            {COUNTRIES.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="ship-box__field">
          <span>{rule.label}</span>
          <input
            className="fld"
            value={shipTo.postalCode}
            placeholder={rule.placeholder}
            maxLength={12}
            onChange={(event) => setShipTo({ postalCode: event.target.value })}
            onBlur={() => setPostalTouched(true)}
            autoComplete="shipping postal-code"
            aria-invalid={Boolean(postalProblem)}
            aria-describedby={postalProblem ? "ship-postal-error" : undefined}
          />
        </label>
      </div>
      )}
      {fields && postalProblem && (
        <p id="ship-postal-error" className="account-error ship-box__note" role="alert">
          {postalProblem}
        </p>
      )}
      {shippingError && (
        <p className="account-error ship-box__note" role="alert">
          {shippingError}
        </p>
      )}

      {!shipToReady ? (
        <p className="ship-box__note muted">Enter your {rule.label.replace(" (optional)", "").toLowerCase()}{fields ? "" : " above"} to see delivery options and prices.</p>
      ) : !shipping ? (
        <p className="ship-box__note muted" aria-live="polite">
          Getting shipping prices…
        </p>
      ) : (
        <div className="ship-options" role="radiogroup" aria-label="Delivery options">
          {shipping.options.map((option) => {
            const days = daysText(option.days);
            return (
              <label key={option.id} className={`ship-option${option.id === shippingMethod ? " is-chosen" : ""}`}>
                <input type="radio" name="shipping-option" checked={option.id === shippingMethod} onChange={() => chooseShipping(option.id)} />
                <span className="ship-option__text">
                  <span className="ship-option__name">{[option.carrier, option.service].filter(Boolean).join(" ")}</span>
                  <span className="ship-option__days">{days ? `Estimated ${days}` : "Delivery time confirmed when it ships"}</span>
                </span>
                <span className="ship-option__price">{option.price === 0 ? "Free" : money(option.price)}</span>
              </label>
            );
          })}
          {shipping.freeOver != null && shipping.awayFromFree > 0 && (
            <p className="ship-box__note muted">Free shipping to this country on orders over {money(shipping.freeOver)}.</p>
          )}
        </div>
      )}
    </section>
  );
}
