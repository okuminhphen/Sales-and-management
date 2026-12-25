import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { FiCreditCard, FiImage, FiMapPin, FiShoppingBag } from "react-icons/fi";
import { useNavigate } from "react-router-dom";

import { getPickupBranches } from "../../services/branchService";
import { getOrderPaymentStatus, getPaymentCapabilities } from "../../services/paymentService";
import { continueOrderPayment, newPaymentRequestKey, paymentFailureCode, paymentFailureMessage } from "../../services/orderPaymentFlow";
import { getOrder } from "../../services/orderService";
import { checkoutFingerprint, clearCheckoutRecovery, readCheckoutRecovery, saveCheckoutRecovery } from "../../utils/checkoutRecovery";
import { cartLineTotal, cartTotal, formatCartMoney } from "../../utils/cartMoney";
import { choiceText } from "../../utils/choices";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { createOrderThunk } from "../../store/slices/orderSlice";
import { fetchCart } from "../../store/slices/cartSlice";
import type { PickupBranchDto } from "../../types/organization";
import { firstImageUrl } from "../storefront/ProductCard/ProductCard";
import FormField from "../storefront/FormField";
import { Button, FeedbackState, Surface } from "../ui";

import "./PaymentPage.scss";

const makeRequestKey = (prefix: string): string => {
  const randomPart = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}:${randomPart}`;
};
const formatMoney = (value: unknown): string => {
  const formatted = formatCartMoney(value);
  return formatted === null ? "—" : `${formatted} ₫`;
};

const PaymentPage = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const cartItems = useAppSelector((state) => state.cart.cartItems);
  const cartStatus = useAppSelector(state => state.cart.status);
  const cartError = useAppSelector(state => state.cart.error);
  const userId = useAppSelector((state) => state.user.currentUser?.userId);
  const recoveryRef = useRef(readCheckoutRecovery(userId));
  const [pickupBranches, setPickupBranches] = useState<PickupBranchDto[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(true);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [branchId, setBranchId] = useState(recoveryRef.current?.draft?.branchId ?? "");
  const [voucherCode, setVoucherCode] = useState(recoveryRef.current?.draft?.voucherCode ?? "");
  const [vnPayEnabled, setVnPayEnabled] = useState(false);
  const [loadingCapabilities, setLoadingCapabilities] = useState(true);
  const [capabilityError, setCapabilityError] = useState(false);
  const branchBusy = useRef(false);
  const capabilityBusy = useRef(false);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [existingOrderId, setExistingOrderId] = useState(recoveryRef.current?.orderId ?? null);
  const submittingRef = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const resolvePrevious = async () => {
    if (!userId || !existingOrderId || submittingRef.current) return;
    submittingRef.current = true; setSubmitting(true);
    try {
      const [order, payment] = await Promise.all([getOrder(existingOrderId), getOrderPaymentStatus(existingOrderId)]);
      if (!active.current) return;
      if (payment.data.DT.paymentStatus === "paid" || (order.data.DT.status === "CANCELLED" && ["unpaid", "refunded"].includes(payment.data.DT.paymentStatus))) {
        clearCheckoutRecovery(userId); recoveryRef.current = null; setExistingOrderId(null);
        setFormError("Đơn cũ đã có kết quả rõ ràng. Bạn có thể tạo lần đặt mới từ giỏ hàng hiện tại.");
      } else setFormError("Đơn cũ vẫn chưa được giải quyết. Hãy tiếp tục đơn cũ hoặc liên hệ hỗ trợ; chưa tạo thêm đơn.");
    } catch { if (active.current) setFormError("Chưa xác minh được đơn cũ. Hãy thử kiểm tra lại."); }
    finally { submittingRef.current = false; if (active.current) setSubmitting(false); }
  };

  const subtotal = cartTotal(cartItems);
  const loadBranches = useCallback(async () => {
    if (branchBusy.current) return;
    branchBusy.current = true;
    setLoadingBranches(true);
    setBranchError(null);
    try { const branches = await getPickupBranches(); if (active.current) setPickupBranches(branches); }
    catch { if (active.current) setBranchError("Không thể tải danh sách điểm nhận hàng."); }
    finally { branchBusy.current = false; if (active.current) setLoadingBranches(false); }
  }, []);
  const loadCapabilities = useCallback(async () => {
    if (capabilityBusy.current) return;
    capabilityBusy.current = true; setLoadingCapabilities(true); setCapabilityError(false);
    try { const capabilities = await getPaymentCapabilities(); if (active.current) setVnPayEnabled(capabilities.vnPayEnabled); }
    catch { if (active.current) { setVnPayEnabled(false); setCapabilityError(true); } }
    finally { capabilityBusy.current = false; if (active.current) setLoadingCapabilities(false); }
  }, []);
  useEffect(() => { void loadBranches(); void loadCapabilities(); }, [loadBranches, loadCapabilities]);

  const handlePayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    if (!userId || loadingCapabilities || !vnPayEnabled) {
      setFormError("Thanh toán online chưa sẵn sàng. Chưa tạo đơn hàng; vui lòng thử lại sau."); return;
    }
    if (!existingOrderId && !recoveryRef.current && (cartStatus === "idle" || cartStatus === "loading" || cartError)) {
      setFormError("Giỏ hàng chưa đồng bộ. Hãy tải lại giỏ trước khi đặt hàng."); return;
    }
    const trimmedName = recipientName.trim();
    const trimmedPhone = recipientPhone.trim();
    const items = recoveryRef.current?.draft?.items ?? cartItems.map((item) => ({
      variantId: item.productVariantId,
      quantity: Number(item.quantity),
    }));

    if (!existingOrderId && (!trimmedName || !trimmedPhone || !branchId)) {
      setFormError("Vui lòng nhập người nhận, số điện thoại và điểm nhận hàng.");
      return;
    }
    if (!existingOrderId && !recoveryRef.current && (loadingBranches || branchError || !pickupBranches.some(branch => branch.id === branchId))) {
      setFormError("Vui lòng chọn điểm nhận hợp lệ sau khi danh sách tải xong."); return;
    }
    if (!existingOrderId && (trimmedName.length > 255 || trimmedPhone.length > 30 || (voucherCode.trim() && !/^[A-Za-z0-9_-]{1,50}$/.test(voucherCode.trim())))) {
      setFormError("Thông tin người nhận hoặc mã giảm giá không hợp lệ. Mã giảm giá chỉ gồm chữ, số, gạch ngang hoặc gạch dưới."); return;
    }
    if (!existingOrderId && (items.length === 0 || items.length > 100 || items.some((item) => !item.variantId || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 2_147_483_647))) {
      setFormError("Giỏ hàng có sản phẩm cũ hoặc không hợp lệ. Hãy cập nhật lại trước khi đặt hàng.");
      return;
    }
    if (!existingOrderId && !recoveryRef.current?.draft && cartItems.some((item) => item.catalogActive === false)) {
      setFormError("Có sản phẩm không còn được bán. Hãy cập nhật giỏ hàng trước khi đặt hàng.");
      return;
    }

    setFormError(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const input = {
        branchId,
        recipientName: trimmedName,
        recipientPhone: trimmedPhone,
        voucherCode: voucherCode.trim() || null,
        items: items.map(item => ({ variantId: item.variantId, quantity: item.quantity })),
      };
      const intent = checkoutFingerprint(input);
      let recovery = recoveryRef.current;
      if (recovery && !recovery.orderId && recovery.intent !== intent) {
        setFormError("Lần đặt trước chưa rõ kết quả. Hãy nhập lại đúng nội dung cũ hoặc kiểm tra lịch sử đơn trước khi đặt thêm."); return;
      }
      recovery ??= { intent, checkoutKey: makeRequestKey("checkout-online"), paymentKey: makeRequestKey("payment-vnpay"), orderId: null, createdAt: Date.now(), draft: { branchId: input.branchId, voucherCode: input.voucherCode, items: input.items } };
      // Persist before the network call: a lost response must reuse exactly the same intent/key.
      saveCheckoutRecovery(userId, recovery);
      recoveryRef.current = recovery;
      if (!recovery.orderId) {
        const receipt = await dispatch(createOrderThunk({ ...input, checkoutKey: recovery.checkoutKey })).unwrap();
        recovery = { ...recovery, orderId: receipt.DT.orderId };
        saveCheckoutRecovery(userId, recovery);
        if (!active.current) return;
        recoveryRef.current = recovery;
        setExistingOrderId(recovery.orderId);
        void dispatch(fetchCart());
      }
      const orderId = recovery.orderId!;
      const result = await continueOrderPayment(orderId, recovery.paymentKey, key => {
        recovery = { ...recovery!, paymentKey: key };
        saveCheckoutRecovery(userId, recovery);
        recoveryRef.current = recovery;
      }, () => active.current);
      if (!active.current) return;
      if (result.kind === "paid") { navigate(`/payment-status?orderId=${orderId}`); return; }
      if (result.kind === "blocked") { setFormError(result.message); return; }
      window.location.assign(result.url);

    } catch (failure) {
      if (!active.current) return;
      if (!recoveryRef.current?.orderId && typeof failure === "object" && failure !== null && "name" in failure && failure.name === "CheckoutRejected") {
        clearCheckoutRecovery(userId); recoveryRef.current = null;
        setFormError("Máy chủ đã từ chối lần đặt này và chưa tạo đơn. Hãy kiểm tra tồn kho, chi nhánh hoặc mã giảm giá rồi thử lại."); return;
      }
      if (paymentFailureCode(failure) === "PAYMENT_ATTEMPT_FAILED" && recoveryRef.current?.orderId) {
        const next = { ...recoveryRef.current, paymentKey: newPaymentRequestKey() };
        saveCheckoutRecovery(userId, next); recoveryRef.current = next;
      }
      setFormError(typeof failure === "string" ? failure : paymentFailureMessage(failure));
    } finally {
      if (active.current) setSubmitting(false);
      submittingRef.current = false;
    }
  };

  const needsCart = !existingOrderId && !recoveryRef.current;
  const cartLoading = cartStatus === "idle" || cartStatus === "loading";
  const cartFeedback = cartLoading ? <FeedbackState state="loading" title="Đang tải giỏ hàng" message="Đang đồng bộ sản phẩm trước khi đặt hàng." />
    : cartError || cartStatus === "error" ? <FeedbackState state="error" title="Chưa đồng bộ được giỏ hàng" message={cartError || "Vui lòng thử tải lại giỏ hàng."}
      action={<Button onClick={() => void dispatch(fetchCart())}>Thử tải lại giỏ hàng</Button>} /> : null;

  if (cartItems.length === 0 && needsCart && cartFeedback) return cartFeedback;
  if (cartItems.length === 0 && needsCart) {
    return <FeedbackState action={<Button onClick={() => navigate("/products")}>Xem sản phẩm</Button>} state="empty" title="Chưa có sản phẩm để đặt" message="Thêm sản phẩm vào giỏ trước khi tiếp tục thanh toán." />;
  }

  return (
    <main className="hs-checkout">
      <header className="hs-checkout__header">
        <p>Thanh toán</p>
        <h1>Hoàn tất đơn hàng</h1>
        <span>Nhận tại cửa hàng · Xác nhận giá từ máy chủ</span>
      </header>

      {needsCart && cartFeedback}

      <div className="hs-checkout__layout">
        <Surface as="aside" className="hs-checkout__summary" elevation="raised">
          <div className="hs-checkout__section-title"><FiShoppingBag aria-hidden="true" /><h2>{existingOrderId ? "Giỏ hiện tại · không thay đổi đơn cũ" : "Đơn hàng của bạn"}</h2></div>
          <div className="hs-checkout__items">
            {cartItems.map((item) => {
              const imageUrl = firstImageUrl(item.images);
              const name = item.name || "Sản phẩm";
              return (
                <article className="hs-checkout-item" key={item.id}>
                  {imageUrl && !failedImages.includes(imageUrl) ? <img alt={name} src={imageUrl} onError={() => setFailedImages(current => [...current, imageUrl])} /> : <div aria-label={`Chưa có ảnh cho ${name}`} role="img"><FiImage aria-hidden="true" /></div>}
                  <div><h3>{name}</h3>{item.choices && item.choices.length > 0 && <p>{choiceText(item.choices)}</p>}<p>{item.quantity} × {formatMoney(item.price ?? 0)}</p></div>
                  <strong>{formatMoney(cartLineTotal(item.price, item.quantity))}</strong>
                </article>
              );
            })}
          </div>
          <div className="hs-checkout__subtotal"><span>Tạm tính</span><strong>{formatMoney(subtotal)}</strong></div>
          <p className="hs-checkout__note">Giá cuối cùng và điều kiện mã giảm giá được máy chủ xác nhận khi đặt hàng.</p>
        </Surface>

        <Surface as="section" className="hs-checkout__form-card" elevation="raised">
          <form noValidate={Boolean(existingOrderId)} onSubmit={handlePayment}>
            <div className="hs-checkout__section-title"><FiMapPin aria-hidden="true" /><div><h2>Thông tin nhận hàng</h2><p>Đơn online hiện hỗ trợ nhận trực tiếp tại cửa hàng.</p></div></div>
            {formError && <p className="hs-checkout__error" role="alert">{formError}</p>}
            {recoveryRef.current && !existingOrderId && <p role="status">Lần đặt trước chưa rõ kết quả. Nhập lại đúng người nhận và số điện thoại để tiếp tục cùng mã lần đặt. Sản phẩm được giữ theo lần thử cũ. <Button onClick={() => navigate(`/orders/user/${userId}`)} variant="ghost">Kiểm tra lịch sử đơn</Button></p>}
            {existingOrderId && <p role="status">Đang tiếp tục thanh toán đơn #{existingOrderId}. Không tạo đơn mới. <Button onClick={() => navigate(`/payment-status?orderId=${existingOrderId}`)} variant="ghost">Kiểm tra đơn cũ</Button></p>}
            {existingOrderId && <Button disabled={submitting} onClick={() => void resolvePrevious()} variant="secondary">Đơn cũ đã thanh toán hoặc hủy? Kiểm tra để đặt mới</Button>}
            <fieldset disabled={submitting || Boolean(existingOrderId)}>
            <div className="hs-checkout__fields">
              <FormField autoComplete="name" label="Họ và tên" maxLength={255} onChange={(event) => setRecipientName(event.target.value)} required value={recipientName} />
              <FormField autoComplete="tel" label="Số điện thoại" maxLength={30} onChange={(event) => setRecipientPhone(event.target.value)} required type="tel" value={recipientPhone} />
            </div>
            <div className="hs-checkout__select-field">
              <label htmlFor="pickup-branch">Điểm nhận hàng <span aria-hidden="true">*</span></label>
              <select disabled={loadingBranches} id="pickup-branch" onChange={(event) => setBranchId(event.target.value)} required value={branchId}>
                <option value="">{loadingBranches ? "Đang tải điểm nhận hàng..." : "Chọn điểm nhận hàng"}</option>
                {pickupBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} — {branch.address}</option>)}
              </select>
              {branchError && <p role="alert">{branchError} <Button disabled={loadingBranches} onClick={() => void loadBranches()} variant="secondary">Thử tải lại điểm nhận</Button></p>}
            </div>
            <FormField label="Mã giảm giá" maxLength={50} onChange={(event) => setVoucherCode(event.target.value)} placeholder="Để trống nếu không có" value={voucherCode} />
            </fieldset>

            <fieldset className="hs-checkout__payment-methods">
              <legend><FiCreditCard aria-hidden="true" /> Phương thức thanh toán</legend>
              <label className="is-selected">
                <input checked disabled={!vnPayEnabled} name="paymentMethod" readOnly type="radio" />
                <span><strong>VNPay</strong><small>Chuyển sang cổng VNPay sau khi tạo đơn.</small></span>
              </label>
              {!vnPayEnabled && <p role="status">{loadingCapabilities ? "Đang kiểm tra cổng thanh toán..." : "VNPay chưa được cấu hình. Chức năng đặt hàng đang tạm khóa; chưa giữ hàng hoặc tạo đơn."}</p>}
              {capabilityError && <p role="alert">Không thể kiểm tra cổng thanh toán. Chưa tạo đơn hàng. <Button disabled={loadingCapabilities || submitting} onClick={() => void loadCapabilities()} variant="secondary">Thử kiểm tra lại VNPay</Button></p>}
            </fieldset>

            <Button className="hs-checkout__submit" disabled={!vnPayEnabled || loadingCapabilities || (!existingOrderId && !recoveryRef.current && (loadingBranches || Boolean(branchError) || cartStatus === "idle" || cartStatus === "loading" || Boolean(cartError)))} loading={submitting} type="submit">
              {existingOrderId ? "Tiếp tục thanh toán đơn cũ" : "Tiếp tục tới VNPay"}
            </Button>
          </form>
        </Surface>
      </div>
    </main>
  );
};

const SessionPaymentPage = () => {
  const userId = useAppSelector(state => state.user.currentUser?.userId);
  return <PaymentPage key={userId ?? "guest"} />;
};
export default SessionPaymentPage;
