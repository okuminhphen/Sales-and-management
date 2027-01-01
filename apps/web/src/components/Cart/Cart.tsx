import { useEffect, useRef, useState } from "react";
import { FaArrowRight, FaImage, FaTrash } from "react-icons/fa";
import { Link } from "react-router-dom";

import { useShop } from "../../providers/ShopProvider";
import { getProductAvailability } from "../../services/productService";
import { choiceText } from "../../utils/choices";
import { cartLineTotal, cartTotal, formatCartMoney } from "../../utils/cartMoney";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchCart, removeCartItemAsync, updateCartItemQuantityAsync } from "../../store/slices/cartSlice";
import { firstImageUrl } from "../storefront/ProductCard/ProductCard";
import QuantityControl from "../storefront/QuantityControl/QuantityControl";
import { Button, FeedbackState, IconButton } from "../ui";
import "./StoreCart.scss";

const formatMoney = (value: unknown): string => {
  const exact = formatCartMoney(value);
  if (exact) return `${exact} ₫`;
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(numeric)} ₫`
    : "—";
};

const CartContent = () => {
  const shop = useShop();
  const dispatch = useAppDispatch();
  const { cartItems, totalQuantity, error, status, pendingRequests } = useAppSelector((state) => state.cart);
  const [pendingItems, setPendingItems] = useState<string[]>([]);
  const pendingRef = useRef(new Set<string>());
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [stock, setStock] = useState<Record<string, number | null>>({});
  const [stockAttempt, setStockAttempt] = useState(0);
  const stockProducts = [...new Set(cartItems.map(item => item.productId))].sort().join(",");
  useEffect(() => {
    let active = true; setStock({});
    const ids = stockProducts ? stockProducts.split(",") : [];
    // Bound concurrent stock lookups for large carts.
    let index = 0;
    const worker = async () => { while (active && index < ids.length) {
      const id = ids[index++];
      try { const rows = await getProductAvailability(id); if (active) setStock(current => ({ ...current, ...Object.fromEntries(rows.map(row => [row.variantId, row.available])), [`product:${id}`]: 1 })); }
      catch { if (active) setStock(current => ({ ...current, [`product:${id}`]: null })); }
    } };
    void Promise.all(Array.from({ length: Math.min(4, ids.length) }, worker));
    return () => { active = false; };
  }, [stockProducts, stockAttempt]);
  const isLoading = status === "idle" || status === "loading";
  const checkoutBlocked = isLoading || Boolean(error) || pendingItems.length > 0 || Boolean(pendingRequests?.length) || cartItems.some(item => item.catalogActive === false);

  useEffect(() => { void dispatch(fetchCart()); }, [dispatch]);

  const updateQuantity = async (itemId: string, quantity: number) => {
    if (pendingRef.current.has(itemId)) return;
    pendingRef.current.add(itemId); setPendingItems([...pendingRef.current]);
    try { await dispatch(updateCartItemQuantityAsync({ cartItemId: itemId, quantity })); }
    finally { pendingRef.current.delete(itemId); setPendingItems([...pendingRef.current]); }
  };

  const removeItem = async (itemId: string) => {
    if (pendingRef.current.has(itemId)) return;
    pendingRef.current.add(itemId); setPendingItems([...pendingRef.current]);
    try { await dispatch(removeCartItemAsync(itemId)); }
    finally { pendingRef.current.delete(itemId); setPendingItems([...pendingRef.current]); }
  };

  return (
    <div className="hs-cart">
      <header className="hs-cart__header">
        <div><p>Giỏ hàng · {shop.name}</p><h1>Giỏ hàng của bạn</h1></div>
        <span>{totalQuantity} sản phẩm</span>
      </header>
      {isLoading && <FeedbackState state="loading" title="Đang tải giỏ hàng" message="Đang đồng bộ giỏ với máy chủ." />}
      {error && <FeedbackState state="error" title="Chưa đồng bộ được giỏ hàng" message={error} action={<Button disabled={isLoading} onClick={() => void dispatch(fetchCart())}>Thử tải lại giỏ hàng</Button>} />}
      {!isLoading && !error && cartItems.length === 0 ? (
        <FeedbackState action={<Link className="hs-cart__link-button" to="/products">Tiếp tục mua sắm</Link>} message="Hãy thêm sản phẩm bạn yêu thích để bắt đầu đơn hàng." state="empty" title="Giỏ hàng đang trống" />
      ) : cartItems.length > 0 ? (
        <div className="hs-cart__layout">
          <section aria-label="Sản phẩm trong giỏ" className="hs-cart__items">
            {cartItems.map((item) => {
              const imageUrl = firstImageUrl(item.images);
              const itemName = item.name || "Sản phẩm";
              const isPending = pendingItems.includes(item.id) || isLoading;
              const inactive = item.catalogActive === false;
              const available = stock[item.productVariantId] ?? (stock[`product:${item.productId}`] === 1 ? 0 : null);
              return (
                <article className="hs-cart-item" key={item.id}>
                  <Link className="hs-cart-item__media" to={`/product/${item.productId}`}>
                    {imageUrl && !failedImages.includes(imageUrl) ? <img width="96" height="96" loading="lazy" alt={itemName} src={imageUrl} onError={() => setFailedImages(current => [...current, imageUrl])} /> : <span aria-label={`Chưa có ảnh cho ${itemName}`} role="img"><FaImage aria-hidden="true" /></span>}
                  </Link>
                  <div className="hs-cart-item__details">
                    <Link to={`/product/${item.productId}`}><h2>{itemName}</h2></Link>
                    {item.choices && item.choices.length > 0 && <p>{choiceText(item.choices)}</p>}
                    <p className="hs-cart-item__unit-price">{formatMoney(item.price)}</p>
                    {inactive && <p role="alert">Sản phẩm này đã ngừng bán. Hãy xóa khỏi giỏ để tiếp tục.</p>}
                    {!inactive && available !== null && item.quantity > available && <p role="status">Số lượng vượt tồn khả dụng: hiện tối đa {available} tại một điểm nhận. Vui lòng giảm số lượng hoặc kiểm tra lại khi đặt hàng.</p>}
                    {!inactive && stock[`product:${item.productId}`] === null && <p>Chưa kiểm tra được tồn kho. <Button onClick={() => setStockAttempt(value => value + 1)} variant="ghost">Thử lại tồn kho giỏ</Button></p>}
                  </div>
                  <div className="hs-cart-item__quantity"><span>Số lượng</span><QuantityControl disabled={isPending || inactive} max={available === null ? Math.max(99, item.quantity) : Math.max(1, available)} onChange={(quantity) => void updateQuantity(item.id, quantity)} value={item.quantity} /></div>
                  <div className="hs-cart-item__total"><span>Thành tiền</span><strong>{formatMoney(cartLineTotal(item.price, item.quantity))}</strong></div>
                  <IconButton className="hs-cart-item__remove" disabled={isPending} label={`Xóa ${itemName} khỏi giỏ hàng`} onClick={() => void removeItem(item.id)}><FaTrash /></IconButton>
                </article>
              );
            })}
          </section>
          <aside className="hs-cart__summary">
            <p className="hs-cart__eyebrow">Tóm tắt đơn hàng</p><h2>Tổng cộng</h2>
            <dl><div><dt>Sản phẩm</dt><dd>{totalQuantity}</dd></div><div><dt>Tạm tính</dt><dd>{formatMoney(cartTotal(cartItems))}</dd></div></dl>
            <p>Phí và ưu đãi cuối cùng được máy chủ xác nhận khi đặt hàng.</p>
            {checkoutBlocked ? <Button disabled>Tiến hành thanh toán</Button> : <Link className="hs-cart__checkout" to="/payment">Tiến hành thanh toán <FaArrowRight aria-hidden="true" /></Link>}
            <Link className="hs-cart__continue" to="/products">Tiếp tục mua sắm</Link>
          </aside>
        </div>
      ) : null}
    </div>
  );
};

export default function Cart() {
  const userId = useAppSelector(state => state.user.currentUser?.userId);
  return <CartContent key={userId ?? "guest"} />;
}
export { formatMoney };
