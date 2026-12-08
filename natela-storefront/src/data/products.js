/* ---------------------------------------------------------
   Shared constants for the storefront. The products themselves
   now come from product-service (see ProductsContext.jsx).

   SIZES and the sport names must match packages/shared/src/catalog.js
   in the backend repo.
   --------------------------------------------------------- */

/* Every size the shop can sell, smallest first. Each product is sold in
   the sizes that are keys of its `stock` (set in the admin's product
   form), so use sizesOf(product) to list a product's sizes. */
export const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];

/* The sizes `product` is sold in, in SIZES order. */
export function sizesOf(product) {
  const stock = product?.stock || {};
  return SIZES.filter((size) => Object.prototype.hasOwnProperty.call(stock, size));
}

export const sports = [
  { name: "Muay Thai", slug: "muay-thai" },
  { name: "Boxing", slug: "boxing" },
  { name: "MMA", slug: "mma" },
  { name: "Training", slug: "training" },
];
