/* Where the shop ships. Same codes as the backend's SHIPPING_COUNTRIES
   (order-service schemas.js): North America, Australia/New Zealand,
   Europe, Southeast Asia and East Asia. Used by the cart's shipping box
   and the account page's saved addresses. */

export const COUNTRY_CODES = [
  "CA", "US", "AU", "NZ",
  "AD", "AL", "AT", "AX", "BA", "BE", "BG", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FO", "FR",
  "GB", "GG", "GI", "GR", "HR", "HU", "IE", "IM", "IS", "IT", "JE", "LI", "LT", "LU", "LV", "MC", "MD",
  "ME", "MK", "MT", "NL", "NO", "PL", "PT", "RO", "RS", "SE", "SI", "SJ", "SK", "SM", "UA", "VA", "XK",
  "BN", "ID", "KH", "LA", "MM", "MY", "PH", "SG", "TH", "TL", "VN",
  "CN", "HK", "JP", "KR", "MN", "MO", "TW",
];

// Country names come from the browser (Intl.DisplayNames), so they're never misspelt.
const regionName = new Intl.DisplayNames(["en"], { type: "region" });
export const countryName = (code) => regionName.of(code) || code;

/* [code, name]: Canada first, then A–Z by name. */
export const COUNTRIES = COUNTRY_CODES.map((code) => [code, countryName(code)]).sort(([codeA, nameA], [codeB, nameB]) =>
  codeA === "CA" ? -1 : codeB === "CA" ? 1 : nameA.localeCompare(nameB)
);

/* Canada and the US need a full postal / ZIP code for shipping prices (the
   backend checks the same rule); elsewhere it's optional. */
const POSTAL = {
  CA: { pattern: /^[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d$/, label: "Postal code", placeholder: "T2P 1J9", hint: "Enter a full postal code, like T2P 1J9" },
  US: { pattern: /^\d{5}(-\d{4})?$/, label: "ZIP code", placeholder: "10001", hint: "Enter a 5-digit ZIP code" },
};

export function postalRule(country) {
  return POSTAL[country] || { pattern: /^[A-Za-z0-9 -]{0,12}$/, label: "Postcode (optional)", placeholder: "", hint: "Letters, numbers, spaces and dashes only", optional: true };
}

export const postalOk = (country, code) => postalRule(country).pattern.test(String(code || "").trim());
