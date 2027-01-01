import { useEffect, useRef, useState, type ReactNode } from "react";
import { FiAlertTriangle, FiCheckCircle, FiClock } from "react-icons/fi";
import { useLocation, useNavigate } from "react-router-dom";

import { shopKey } from "../../config/shop";
import { useShop } from "../../providers/ShopProvider";
import { formatV2Money, parseV2EntityId } from "../../services/database-v2.contract";
import { getOrderPaymentStatus, getPaymentCapabilities, type OrderPaymentStatus } from "../../services/paymentService";
import { continueOrderPayment, newPaymentRequestKey, paymentFailureCode, paymentFailureMessage } from "../../services/orderPaymentFlow";
import { clearCheckoutRecovery, readCheckoutRecovery } from "../../utils/checkoutRecovery";
import { Button, StatusBadge, Surface, type UiStatus } from "../ui";

import "./PaymentStatus.scss";

type StatusPresentation = {
  badge: string;
  icon: ReactNode;
  message: string;
  status: UiStatus;
  title: string;
};

const getPresentation = (payment: OrderPaymentStatus | null, loading: boolean, error: boolean): StatusPresentation => {
  if (loading) return { badge: "Đang kiểm tra", icon: <FiClock />, message: "Đang lấy trạng thái thanh toán từ máy chủ.", status: "info", title: "Đang xác minh thanh toán" };
  if (error || !payment) return { badge: "Chưa xác minh", icon: <FiAlertTriangle />, message: "Không thể xác minh đơn hàng. Hãy đăng nhập đúng tài khoản và thử kiểm tra lại; không thanh toán thêm khi chưa rõ giao dịch cũ.", status: "warning", title: "Chưa xác minh được thanh toán" };
  if (payment.paymentStatus === "paid") return { badge: payment.totalAmount === "0.0000" ? "Không cần thanh toán" : "Thành công", icon: <FiCheckCircle />, message: payment.totalAmount === "0.0000" ? "Đơn này không có số tiền phải thanh toán. Xem chi tiết để theo dõi trạng thái đơn hàng." : "Máy chủ đã xác nhận thanh toán đủ cho đơn hàng.", status: "success", title: payment.totalAmount === "0.0000" ? "Đơn hàng không cần thanh toán" : "Thanh toán thành công" };
  if (payment.paymentStatus === "refunded") return { badge: "Đã hoàn tiền", icon: <FiAlertTriangle />, message: "Đơn hàng có giao dịch hoàn tiền. Xem chi tiết đơn hoặc liên hệ hỗ trợ.", status: "warning", title: "Thanh toán có hoàn tiền" };
  return { badge: "Chưa hoàn tất", icon: <FiClock />, message: payment.paymentStatus === "partially_paid" ? "Đơn hàng chưa được thanh toán đủ." : "Chưa có xác nhận thanh toán hoàn tất. Nếu đã bị trừ tiền, hãy chờ đối soát và kiểm tra lại.", status: "info", title: "Thanh toán chưa hoàn tất" };
};

const PaymentStatus = () => {
  const { search } = useLocation();
  const navigate = useNavigate();
  const { closed } = useShop();
  const orderId = parseV2EntityId(new URLSearchParams(search).get("orderId"));
  const [payment, setPayment] = useState<OrderPaymentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [providerReady, setProviderReady] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const requestKey = useRef("");
  const operation = useRef(0);
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    ++operation.current; busy.current = false; setPaying(false);
    setPayment(null); setLoading(true); setError(false); setProviderReady(false); setPaymentError(null);
    requestKey.current = "";
    if (!orderId) { setLoading(false); setError(true); return; }
    getOrderPaymentStatus(orderId).then(async response => {
      if (!active) return;
      setPayment(response.data.DT);
      let customerId: string | null = null;
      try { customerId = JSON.parse(sessionStorage.getItem(shopKey("userId")) ?? "null"); } catch { /* No recovery identity */ }
      if (customerId && response.data.DT.paymentStatus === "paid" && readCheckoutRecovery(customerId)?.orderId === orderId) {
        clearCheckoutRecovery(customerId);
      }
      if (["pay", "resume"].includes(response.data.DT.recovery?.action ?? "")) {
        if (closed) { setPaymentError("Cửa hàng đang tạm đóng nên không nhận thanh toán. Nếu đã bị trừ tiền, hãy bấm Kiểm tra lại sau ít phút."); return; }
        try {
          const capabilities = await getPaymentCapabilities();
          if (active) {
            setProviderReady(capabilities.vnPayEnabled);
            if (!capabilities.vnPayEnabled) setPaymentError("VNPay chưa sẵn sàng. Hãy kiểm tra lại sau.");
          }
        } catch { if (active) setPaymentError("Chưa kiểm tra được cổng thanh toán. Hãy bấm Kiểm tra lại."); }
      }
    })
      .catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; ++operation.current; };
  }, [orderId, refresh, closed]);
  const continuePayment = async () => {
    if (!orderId || busy.current || !providerReady || loading) return;
    const version = operation.current;
    busy.current = true; setPaying(true); setPaymentError(null);
    requestKey.current ||= newPaymentRequestKey();
    try {
      const result = await continueOrderPayment(orderId, requestKey.current,
        key => { requestKey.current = key; }, () => version === operation.current);
      if (version !== operation.current) return;
      if (result.kind === "paid") { setRefresh(value => value + 1); return; }
      if (result.kind === "blocked") {
        setPaymentError(result.message); setProviderReady(false); return;
      }
      window.location.assign(result.url);
    } catch (failure) {
      if (version !== operation.current) return;
      if (paymentFailureCode(failure) === "PAYMENT_ATTEMPT_FAILED") requestKey.current = newPaymentRequestKey();
      setPaymentError(paymentFailureMessage(failure));
    } finally { if (version === operation.current) { busy.current = false; setPaying(false); } }
  };
  const Wrapper = closed ? "div" : "main";
  const presentation = getPresentation(payment, loading, error);

  return (
    <Wrapper className="hs-payment-result">
      <Surface as="section" className={`hs-payment-result__card hs-payment-result__card--${presentation.status}`} elevation="overlay">
        <div aria-hidden="true" className="hs-payment-result__icon">{presentation.icon}</div>
        <StatusBadge status={presentation.status}>{presentation.badge}</StatusBadge>
        <h1>{presentation.title}</h1>
        <p className="hs-payment-result__message">{presentation.message}</p>

        <dl className="hs-payment-result__details">
          <div><dt>Mã đơn hàng</dt><dd>{orderId || "Không có dữ liệu"}</dd></div>
          <div><dt>Tổng đơn hàng</dt><dd>{payment ? `${formatV2Money(payment.totalAmount)} ₫` : "—"}</dd></div>
          <div><dt>Đã thanh toán (sau hoàn tiền)</dt><dd>{payment ? `${formatV2Money(payment.amountPaid)} ₫` : "—"}</dd></div>
        </dl>

        {paymentError && <p role="alert">{paymentError}</p>}
        <div className="hs-payment-result__actions">
          {!closed && ["pay", "resume"].includes(payment?.recovery?.action ?? "") && <Button disabled={loading || !providerReady} loading={paying} onClick={() => void continuePayment()}>Tiếp tục thanh toán</Button>}
          {orderId && <Button onClick={() => navigate(`/orders/details/${orderId}`)}>Xem đơn hàng</Button>}
          {orderId && <Button disabled={loading || paying} onClick={() => setRefresh(value => value + 1)} variant="secondary">Kiểm tra lại</Button>}
          <Button onClick={() => navigate(presentation.status === "danger" ? "/cart" : "/")} variant="secondary">
            {presentation.status === "danger" ? "Quay lại giỏ hàng" : "Về trang chủ"}
          </Button>
        </div>
      </Surface>
    </Wrapper>
  );
};

export default PaymentStatus;
