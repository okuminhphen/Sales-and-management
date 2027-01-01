import { useEffect, useRef, useState, type FormEvent } from "react";
import { FiCreditCard, FiMapPin } from "react-icons/fi";
import { useNavigate } from "react-router-dom";

import { useShop } from "../../providers/ShopProvider";
import { checkoutProblem, isRefusal, placeOrder, type CheckoutProblem, type PaymentMode } from "../../services/checkoutService";
import { continueOrderPayment, newPaymentRequestKey, paymentFailureCode, paymentFailureMessage } from "../../services/orderPaymentFlow";
import { getOrder } from "../../services/orderService";
import { getOrderPaymentStatus } from "../../services/paymentService";
import { recordVisit } from "../../services/visitService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchCart } from "../../store/slices/cartSlice";
import { clearCheckoutRecovery, readCheckoutRecovery, saveCheckoutRecovery, type CheckoutRecovery } from "../../utils/checkoutRecovery";
import { CUSTOMER_PHONE_ERROR, isValidCustomerPhone } from "../../utils/customerPhone";
import FormField from "../storefront/FormField";
import { Button, FeedbackState, Surface } from "../ui";
import { formatMoney, paymentModeText, problemText, voucherReason } from "./checkoutText";
import CheckoutSummary from "./CheckoutSummary";
import { useCheckoutQuote } from "./useCheckoutQuote";

import "./PaymentPage.scss";

const PaymentPage = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const shop = useShop();
  const { cartItems, status: cartStatus, error: cartError } = useAppSelector((state) => state.cart);
  const userId = useAppSelector((state) => state.user.currentUser?.userId);
  const [recovery, setRecovery] = useState(() => readCheckoutRecovery(userId));
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [branchId, setBranchId] = useState("");
  const [voucherText, setVoucherText] = useState("");
  const [voucher, setVoucher] = useState<string | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [chosenMode, setChosenMode] = useState<PaymentMode>("cash_pickup");
  const [notice, setNotice] = useState<string | null>(null);
  const [refused, setRefused] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const busy = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const refreshed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!userId || refreshed.current === userId || recovery) return;
    refreshed.current = userId;
    if (cartStatus !== "loading" && cartStatus !== "error" && !cartError) void dispatch(fetchCart());
  }, [dispatch, userId, recovery, cartStatus, cartError]);

  const cartLoading = cartStatus === "idle" || cartStatus === "loading";
  const cartReady = !cartLoading && !cartError && cartStatus !== "error" && cartItems.length > 0;
  useEffect(() => {
    if (!userId || !cartReady || shop.preview || shop.samples || shop.closed) return;
    recordVisit("checkout");
  }, [userId, cartReady, shop.preview, shop.samples, shop.closed]);
  const items = cartItems.map((item) => ({ variantId: item.productVariantId, quantity: Number(item.quantity) }));
  const nameOf = (variantId: string) => cartItems.find((item) => item.productVariantId === variantId)?.name || "Sản phẩm";

  /** One answer to every refusal, whether it came with a price or with an order. */
  const explain = (problem: CheckoutProblem, asked = items) => {
    if (problem.code === "VOUCHER_NOT_ELIGIBLE") { setVoucherError(voucherReason(problem.reason)); setVoucher(null); return; }
    if (problem.code === "OUT_OF_STOCK" || problem.code === "BRANCH_UNAVAILABLE") setBranchId("");
    setRefused(problem.code);
    setNotice(problemText(problem, problem.lines.map((line) => nameOf(asked[line]?.variantId ?? ""))));
  };
  const { quote, loading, failed, again } = useCheckoutQuote({ items, voucherCode: voucher, branchId }, cartReady && !recovery, explain);
  const mode = quote?.paymentModes.includes(chosenMode) ? chosenMode : quote?.paymentModes[0];
  const short = quote?.branches.filter(({ missing }) => missing.length > 0) ?? [];
  const nowhere = quote !== null && short.length === quote.branches.length;

  const remember = (next: CheckoutRecovery | null) => {
    if (next) saveCheckoutRecovery(userId!, next); else clearCheckoutRecovery(userId!);
    if (active.current) setRecovery(next);
  };
  const run = async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true; setSubmitting(true); setNotice(null); setRefused(undefined);
    try { await action(); } finally { busy.current = false; if (active.current) setSubmitting(false); }
  };

  const pay = async (order: CheckoutRecovery & { orderId: string }) => {
    let current = order;
    try {
      const result = await continueOrderPayment(order.orderId, order.paymentKey, (paymentKey) => { current = { ...current, paymentKey }; remember(current); }, () => active.current);
      if (!active.current) return;
      if (result.kind === "paid") navigate(`/payment-status?orderId=${order.orderId}`);
      else if (result.kind === "blocked") setNotice(result.message);
      else window.location.assign(result.url);
    } catch (failure) {
      if (!active.current) return;
      if (paymentFailureCode(failure) === "PAYMENT_ATTEMPT_FAILED") remember({ ...current, paymentKey: newPaymentRequestKey() });
      setNotice(paymentFailureMessage(failure));
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (recovery?.orderId) { void run(() => pay(recovery)); return; }
    const contact = { recipientName: recipientName.trim(), recipientPhone: recipientPhone.trim() };
    if (!contact.recipientName || !contact.recipientPhone || (!recovery && !branchId)) { setNotice("Vui lòng nhập người nhận, số điện thoại và điểm nhận hàng."); return; }
    if (!isValidCustomerPhone(contact.recipientPhone)) { setPhoneError(CUSTOMER_PHONE_ERROR); return; }
    if (!recovery && voucherText.trim() && !voucher && !voucherError) { applyVoucher(); return; }
    if (!recovery && (loading || failed)) return;
    if (!recovery && (!quote?.quoteToken || !mode)) { setNotice("Chưa có báo giá hoặc cách trả tiền phù hợp. Hãy chọn lại điểm nhận hàng hoặc thử lại."); return; }
    void run(async () => {
      const attempt: CheckoutRecovery = recovery ?? { checkoutKey: `checkout-online:${crypto.randomUUID()}`, paymentKey: newPaymentRequestKey(), createdAt: Date.now(), orderId: null,
        draft: { items, branchId, voucherCode: voucher, quoteToken: quote!.quoteToken!, paymentMode: mode! } };
      const { checkoutKey, paymentKey, createdAt, draft } = attempt;
      try {
        // Kept before the request: after a lost answer the same request must be sent again.
        saveCheckoutRecovery(userId!, attempt);
        const placed = await placeOrder({ ...draft!, ...contact, checkoutKey });
        void dispatch(fetchCart());
        if (placed.paymentMode === "vnpay") {
          const order = { checkoutKey, paymentKey, createdAt, orderId: placed.id };
          remember(order);
          if (active.current) await pay(order);
          return;
        }
        clearCheckoutRecovery(userId!);
        if (active.current) navigate(`/orders/details/${placed.id}`, { replace: true });
      } catch (failure) {
        const problem = checkoutProblem(failure);
        if (isRefusal(problem) && (!recovery || problem.code !== "INVALID_INPUT")) {
          remember(null);
          if (active.current) { explain(problem, [...draft!.items]); again(); }
        } else if (active.current) {
          setRecovery(attempt);
          setNotice(["RATE_LIMITED", "INVALID_INPUT"].includes(problem.code ?? "") ? problemText(problem, []) : null);
        }
      }
    });
  };

  const applyVoucher = () => {
    const code = voucherText.trim();
    setVoucherError(null); setNotice(null);
    if (!/^[A-Za-z0-9_-]{1,50}$/.test(code)) { setVoucherError("Mã giảm giá chỉ gồm chữ, số, gạch ngang hoặc gạch dưới."); return; }
    setVoucher(code.toUpperCase());
  };

  const resolvePrevious = (orderId: string) => run(async () => {
    try {
      const [order, payment] = await Promise.all([getOrder(orderId), getOrderPaymentStatus(orderId)]);
      if (!active.current) return;
      const paid = payment.data.DT.paymentStatus;
      if (paid === "paid" || (order.data.DT.status === "CANCELLED" && ["unpaid", "refunded"].includes(paid))) {
        refreshed.current = userId;
        remember(null);
        void dispatch(fetchCart());
        setNotice("Đơn cũ đã có kết quả rõ ràng. Bạn có thể đặt đơn mới từ giỏ hàng hiện tại.");
      } else setNotice("Đơn cũ vẫn chưa thanh toán xong. Hãy tiếp tục đơn cũ hoặc liên hệ hỗ trợ; chưa tạo thêm đơn.");
    } catch { if (active.current) setNotice("Chưa xác minh được đơn cũ. Hãy thử kiểm tra lại."); }
  });

  const cartFeedback = cartLoading ? <FeedbackState state="loading" title="Đang tải giỏ hàng" message="Đang đồng bộ sản phẩm trước khi đặt hàng." />
    : cartError || cartStatus === "error" ? <FeedbackState state="error" title="Chưa đồng bộ được giỏ hàng" message={cartError || "Vui lòng thử tải lại giỏ hàng."}
      action={<Button onClick={() => void dispatch(fetchCart())}>Thử tải lại giỏ hàng</Button>} /> : null;
  if (cartItems.length === 0 && !recovery) {
    return (
      <div className="hs-checkout">
        <div className="hs-checkout__state">
          {cartFeedback ?? <FeedbackState action={<Button onClick={() => navigate("/products")}>Xem sản phẩm</Button>} state="empty" title="Chưa có sản phẩm để đặt" message="Thêm sản phẩm vào giỏ trước khi tiếp tục đặt hàng." />}
        </div>
      </div>
    );
  }
  const orderId = recovery?.orderId;

  return (
    <div className="hs-checkout">
      <header className="hs-checkout__header">
        <p>Đặt hàng</p>
        <h1>Hoàn tất đơn hàng</h1>
        <span>Nhận tại cửa hàng</span>
      </header>

      {!recovery && cartFeedback}

      <div className="hs-checkout__layout">
        <CheckoutSummary items={cartItems} quote={recovery ? null : quote} title={recovery ? "Giỏ hiện tại · không thuộc đơn cũ" : "Đơn hàng của bạn"} />

        <Surface as="section" className="hs-checkout__form-card" elevation="raised">
          <form noValidate onSubmit={submit}>
            <div className="hs-checkout__section-title"><FiMapPin aria-hidden="true" /><div><h2>Thông tin nhận hàng</h2><p>Bạn đến lấy hàng tại một điểm nhận của cửa hàng.</p></div></div>
            {recovery && !orderId && <p className="hs-checkout__error" role="alert">Chưa rõ lần đặt trước đã tạo đơn hay chưa. Nhập lại người nhận và số điện thoại như cũ rồi bấm gửi lại. Nếu đơn đã có, bạn sẽ nhận đúng đơn đó, không tạo thêm. <Button onClick={() => navigate(`/orders/user/${userId}`)} variant="ghost">Kiểm tra lịch sử đơn</Button></p>}
            {orderId && <p role="status">Đang tiếp tục thanh toán đơn #{orderId}. Không tạo đơn mới. <Button onClick={() => navigate(`/payment-status?orderId=${orderId}`)} variant="ghost">Kiểm tra đơn cũ</Button></p>}
            {orderId && <Button disabled={submitting} onClick={() => void resolvePrevious(orderId)} variant="secondary">Đơn cũ đã thanh toán hoặc hủy? Kiểm tra để đặt mới</Button>}

            {!orderId && <fieldset aria-label="Thông tin đặt hàng" disabled={submitting}>
              <div className="hs-checkout__fields">
                <FormField autoComplete="name" label="Họ và tên" maxLength={255} onChange={(event) => setRecipientName(event.target.value)} required value={recipientName} />
                <FormField autoComplete="tel" label="Số điện thoại" maxLength={30} error={phoneError} onChange={(event) => { setRecipientPhone(event.target.value); setPhoneError(null); }} required type="tel" value={recipientPhone} />
              </div>
              {!recovery && <>
                <div className="hs-checkout__select-field">
                  <label htmlFor="pickup-branch">Điểm nhận hàng <span aria-hidden="true">*</span></label>
                  <select disabled={!quote} id="pickup-branch" onChange={(event) => { setNotice(null); setBranchId(event.target.value); }} required value={branchId}>
                    <option value="">{quote ? "Chọn điểm nhận hàng" : "Đang kiểm tra điểm nhận còn hàng..."}</option>
                    {quote?.branches.map(({ id, name, address, missing }) =>
                      <option disabled={missing.length > 0} key={id} value={id}>{name} — {address}{missing.length > 0 && " (chưa đủ hàng)"}</option>)}
                  </select>
                  {quote?.branches.length === 0 && <p>Cửa hàng chưa mở điểm nhận hàng nên chưa đặt được.</p>}
                  {nowhere && short.length > 0 && <div className="hs-checkout__short"><p>Chưa điểm nhận nào đủ tất cả các món. Hãy bớt món, giảm số lượng hoặc đặt thành nhiều đơn.</p><Button onClick={() => navigate("/cart")} variant="secondary">Sửa giỏ hàng</Button></div>}
                  {short.length > 0 && <p className="hs-checkout__note">{short.slice(0, 3).map(({ name, missing }) => `${name} thiếu ${missing.map(nameOf).join(", ")}`).join(" · ")}{short.length > 3 && ` · và ${short.length - 3} điểm nhận khác`}</p>}
                </div>
                <div className="hs-checkout__voucher">
                  <FormField disabled={Boolean(voucher)} error={voucherError} label="Mã giảm giá" maxLength={50} onChange={(event) => { setVoucherText(event.target.value); setVoucherError(null); }} placeholder="Để trống nếu không có" value={voucherText} />
                  {voucher ? <Button onClick={() => { setVoucher(null); setVoucherText(""); }} variant="secondary">Bỏ mã {voucher}</Button>
                    : <Button disabled={!voucherText.trim()} onClick={applyVoucher} variant="secondary">Áp dụng</Button>}
                </div>
              </>}
            </fieldset>}

            {!recovery && quote && mode && (mode === "none" ? <p role="status">{paymentModeText.none.note} Bạn không phải trả gì khi nhận hàng.</p>
              : <fieldset className="hs-checkout__payment-methods" disabled={submitting}>
                <legend><FiCreditCard aria-hidden="true" /> Cách trả tiền</legend>
                {quote.paymentModes.map((option) => <label className={option === mode ? "is-selected" : undefined} key={option}>
                  <input checked={option === mode} name="paymentMode" onChange={() => setChosenMode(option)} type="radio" />
                  <span><strong>{paymentModeText[option].label}</strong>{" "}<small>{paymentModeText[option].note}</small></span>
                </label>)}
              </fieldset>)}

            {/* Beside the button that was pressed: at the top of the form a phone would not show it. */}
            {notice && <div className="hs-checkout__error" role="alert"><p>{notice}</p>{(refused === "TOO_MANY_OPEN_ORDERS" || refused === "CHECKOUT_KEY_REUSED") && <Button onClick={() => navigate(`/orders/user/${userId}`)} variant="secondary">Xem đơn của tôi</Button>}
              {refused === "PRODUCT_UNAVAILABLE" && <Button onClick={() => navigate("/cart")} variant="secondary">Sửa giỏ hàng</Button>}
              {failed && !loading && <Button onClick={() => { setNotice(null); again(); }} variant="secondary">Thử lại</Button>}</div>}
            <Button className="hs-checkout__submit" disabled={!recovery && (!cartReady || loading || failed || !quote || !mode || nowhere)} loading={submitting} type="submit">
              {orderId ? "Tiếp tục thanh toán đơn cũ" : recovery ? "Gửi lại lần đặt trước"
                : quote && mode === "cash_pickup" ? `Đặt hàng · ${formatMoney(quote.totalAmount)}` : mode === "vnpay" ? "Đặt hàng và tới VNPay" : "Đặt hàng"}
            </Button>
          </form>
        </Surface>
      </div>
    </div>
  );
};

const SessionPaymentPage = () => {
  const userId = useAppSelector((state) => state.user.currentUser?.userId);
  return <PaymentPage key={userId ?? "guest"} />;
};
export default SessionPaymentPage;
