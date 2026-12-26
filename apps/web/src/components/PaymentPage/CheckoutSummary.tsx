import { useState } from "react";
import { FiImage, FiShoppingBag } from "react-icons/fi";

import type { CheckoutQuote } from "../../services/checkoutService";
import { cartLineTotal, cartTotal } from "../../utils/cartMoney";
import { choiceText } from "../../utils/choices";
import type { CartItem } from "../../utils/localStorageCart";
import { firstImageUrl } from "../storefront/ProductCard/ProductCard";
import { Surface } from "../ui";
import { formatMoney } from "./checkoutText";

/** The goods with the prices of the server. Until those arrive the cart shows what it remembers, without a total. */
const CheckoutSummary = ({ items, quote, title }: { items: readonly CartItem[]; quote: CheckoutQuote | null; title: string }) => {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const priceOf = (item: CartItem) => quote?.items.find(({ variantId }) => variantId === item.productVariantId)?.unitPrice ?? item.price ?? 0;
  return (
    <Surface as="aside" className="hs-checkout__summary" elevation="raised">
      <div className="hs-checkout__section-title"><FiShoppingBag aria-hidden="true" /><h2>{title}</h2></div>
      <div className="hs-checkout__items">
        {items.map((item) => {
          const imageUrl = firstImageUrl(item.images);
          const name = item.name || "Sản phẩm";
          return (
            <article className="hs-checkout-item" key={item.id}>
              {imageUrl && !failedImages.includes(imageUrl)
                ? <img width="96" height="96" loading="lazy" alt={name} src={imageUrl} onError={() => setFailedImages((current) => [...current, imageUrl])} />
                : <div aria-label={`Chưa có ảnh cho ${name}`} role="img"><FiImage aria-hidden="true" /></div>}
              <div><h3>{name}</h3>{item.choices && item.choices.length > 0 && <p>{choiceText(item.choices)}</p>}<p>{item.quantity} × {formatMoney(priceOf(item))}</p></div>
              <strong>{formatMoney(cartLineTotal(priceOf(item), Number(item.quantity)))}</strong>
            </article>
          );
        })}
      </div>
      <dl aria-live="polite" className="hs-checkout__totals">
        <div><dt>Tạm tính</dt><dd>{formatMoney(quote?.subtotalAmount ?? cartTotal(items))}</dd></div>
        {quote && quote.discountAmount !== "0.0000" && <div><dt>Giảm giá</dt><dd>− {formatMoney(quote.discountAmount)}</dd></div>}
        {quote && <div className="is-total"><dt>Tổng cộng</dt><dd>{formatMoney(quote.totalAmount)}</dd></div>}
      </dl>
    </Surface>
  );
};
export default CheckoutSummary;
