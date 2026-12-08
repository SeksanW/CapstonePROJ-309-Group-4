import { sizesOf } from "../data/products";
import { useProducts } from "../context/ProductsContext";
import { useCart } from "../context/CartContext";

/* The size of one cart line, changeable right in the cart (page and
   drawer), just above the quantity. Sold-out sizes are crossed out and
   can't be picked. Picking a size the cart already has merges the two
   lines (CartContext changeSize). */

export default function CartSizePicker({ item, compact = false }) {
  const { products } = useProducts();
  const { changeSize } = useCart();
  const product = products.find((candidate) => String(candidate.id) === String(item.productId));
  const left = (sizeName) => product?.stock?.[sizeName] ?? 0;

  return (
    <div className={`cart-sizes${compact ? " cart-sizes--compact" : ""}`} role="group" aria-label={`Size for ${item.name}`}>
      <span className="cart-sizes__label">Size</span>
      {/* The product's sizes; the line's own size stays even if it's no
          longer sold (or the product hasn't loaded). */}
      {(product ? [...new Set([...sizesOf(product), item.size])] : [item.size]).map((size) => {
        const current = size === item.size;
        // No product info (still loading, or no longer sold): only the current size.
        const soldOut = !current && (!product || left(size) < 1);
        return (
          <button
            key={size}
            type="button"
            className={`cart-sizes__btn${current ? " is-on" : ""}${soldOut ? " is-soldout" : ""}`}
            aria-pressed={current}
            aria-label={soldOut ? `Size ${size}, sold out` : `Size ${size}`}
            disabled={soldOut}
            onClick={() => !current && changeSize(item.key, size, left(size))}
          >
            {size}
          </button>
        );
      })}
    </div>
  );
}
