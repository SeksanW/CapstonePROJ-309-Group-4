import { SIZES } from "../data/products";
import { useProducts } from "../context/ProductsContext";
import { useCart } from "../context/CartContext";

/* The size of one cart line, changeable right in the cart (page and
   drawer), just above the quantity. Sold-out sizes are crossed out and
   can't be picked. Picking a size the cart already has merges the two
   lines (CartContext changeSize). */

export default function CartSizePicker({ item, compact = false }) {
  const { products } = useProducts();
  const { changeSize } = useCart();
  const product = products.find((p) => String(p.id) === String(item.productId));
  const left = (s) => product?.stock?.[s] ?? 0;

  return (
    <div className={`cart-sizes${compact ? " cart-sizes--compact" : ""}`} role="group" aria-label={`Size for ${item.name}`}>
      <span className="cart-sizes__label">Size</span>
      {SIZES.map((s) => {
        const current = s === item.size;
        // No product info (still loading, or no longer sold): only the current size.
        const soldOut = !current && (!product || left(s) < 1);
        return (
          <button
            key={s}
            type="button"
            className={`cart-sizes__btn${current ? " is-on" : ""}${soldOut ? " is-soldout" : ""}`}
            aria-pressed={current}
            aria-label={soldOut ? `Size ${s}, sold out` : `Size ${s}`}
            disabled={soldOut}
            onClick={() => !current && changeSize(item.key, s, left(s))}
          >
            {s}
          </button>
        );
      })}
    </div>
  );
}
