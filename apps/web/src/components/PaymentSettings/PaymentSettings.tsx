import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { paymentConfig, paymentConfigProblem, type PaymentConfig } from "../../services/paymentConfigService";
import { AdminDialog, AdminFormField, AdminPageHeader } from "../admin/AdminOperations";
import { vietnamDateTime } from "../../utils/vietnamDay";
import { Button, FeedbackState, StatusBadge, Surface } from "../ui";
import "./PaymentSettings.scss";

const empty = { tmnCode: "", hashSecret: "" };
type Fields = typeof empty;

const mistakesIn = ({ tmnCode, hashSecret }: Fields): Partial<Fields> => ({
  ...(/^[A-Za-z0-9]{8}$/.test(tmnCode) ? {} : { tmnCode: "Mã kết nối có đúng 8 chữ cái hoặc chữ số." }),
  ...(/^[\x21-\x7e]{16,128}$/.test(hashSecret) ? {} : { hashSecret: "Chuỗi bí mật có ít nhất 16 ký tự và không có dấu cách." }),
});

const standing = ({ source }: PaymentConfig): string => ({
  shop: "Khách chọn được VNPay khi đặt hàng. Tiền về thẳng tài khoản VNPay của shop.",
  platform: "Shop đang nhận tiền bằng tài khoản của nền tảng. Kết nối tài khoản riêng để tiền về thẳng shop.",
  none: "Khách hiện chỉ trả được tiền mặt khi nhận hàng.",
}[source ?? "none"]);

export default function PaymentSettings() {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [fields, setFields] = useState(empty);
  const [mistakes, setMistakes] = useState<Partial<Fields>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const busy = useRef(false);

  const load = useCallback((isCurrent: () => boolean = () => true) => {
    setFailed(false);
    paymentConfig.load().then((loaded) => { if (isCurrent()) setConfig(loaded); }, () => { if (isCurrent()) setFailed(true); });
  }, []);
  useEffect(() => {
    let current = true;
    load(() => current);
    return () => { current = false; };
  }, [load]);
  const closeDialog = useCallback(() => { if (!busy.current) setAsking(false); }, []);

  /** One change at a time, so that two clicks never become two questions to VNPay. */
  const change = async (work: () => Promise<PaymentConfig>, done: (config: PaymentConfig) => string) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true); setProblem(null); setNote(null);
    try {
      const saved = await work();
      setConfig(saved); setFields(empty); setNote(done(saved));
    } catch (error) { setProblem(paymentConfigProblem(error)); }
    finally { busy.current = false; setSaving(false); setAsking(false); }
  };

  const connect = (event: FormEvent) => {
    event.preventDefault();
    const merchant = { tmnCode: fields.tmnCode.trim(), hashSecret: fields.hashSecret.trim() };
    const wrong = mistakesIn(merchant);
    setMistakes(wrong);
    if (Object.keys(wrong).length > 0) return;
    void change(() => paymentConfig.connect(merchant), ({ tmnCode }) => `VNPay đã xác nhận. Đơn mới nhận tiền bằng mã ${tmnCode}.`);
  };
  const type = (name: keyof Fields) => (event: { target: { value: string } }) => {
    setFields((old) => ({ ...old, [name]: event.target.value }));
    setMistakes((old) => ({ ...old, [name]: undefined }));
  };

  if (failed) {
    return <FeedbackState action={<Button onClick={() => load()} variant="secondary">Thử lại</Button>} message="Chưa đọc được nơi nhận tiền của shop." state="error" title="Không tải được" />;
  }
  if (!config) return <FeedbackState message="Đang đọc nơi nhận tiền của shop." state="loading" title="Đang tải" />;

  return (
    <div className="hs-payment-settings">
      <AdminPageHeader description="Tiền mặt khi nhận hàng luôn dùng được. Muốn khách trả trước, hãy kết nối tài khoản VNPay của shop." title="Nhận tiền" />
      {note && <p className="hs-payment-settings__note" role="status">{note}</p>}

      <Surface as="section" aria-labelledby="payment-now" className="hs-payment-settings__card">
        <div className="hs-payment-settings__heading">
          <h2 id="payment-now">VNPay</h2>
          <StatusBadge status={config.source ? "success" : "neutral"}>{config.source ? "Đang nhận tiền" : "Chưa kết nối"}</StatusBadge>
        </div>
        <p>{standing(config)}</p>
        {config.source === "shop" && (
          <dl>
            <div><dt>Mã đang dùng</dt><dd>{config.tmnCode}</dd></div>
            {config.verifiedAt && <div><dt>VNPay xác nhận lúc</dt><dd>{vietnamDateTime(config.verifiedAt, "short")}</dd></div>}
          </dl>
        )}
        {config.source === "shop" && <Button disabled={saving} onClick={() => { setProblem(null); setAsking(true); }} variant="secondary">Ngừng nhận VNPay</Button>}
      </Surface>

      <Surface as="section" aria-labelledby="payment-connect" className="hs-payment-settings__card">
        <h2 id="payment-connect">{config.source === "shop" ? "Đổi tài khoản" : "Kết nối tài khoản"}</h2>
        <div className="hs-payment-settings__ipn">
          <h3>1. Khai địa chỉ này với VNPay</h3>
          <p>Trong trang merchant của VNPay, đặt địa chỉ IPN như dưới đây. Thiếu bước này thì khách đã trả tiền mà đơn vẫn báo chưa trả.</p>
          <code>{config.ipnUrl}</code>
        </div>
        {config.available ? (
          <form noValidate onSubmit={connect}>
            <h3>2. Nhập thông tin VNPay cấp cho shop</h3>
            <AdminFormField autoComplete="off" disabled={saving} error={mistakes.tmnCode} helperText="VNPay gọi là vnp_TmnCode." label="Mã kết nối" name="tmnCode" onChange={type("tmnCode")} required value={fields.tmnCode} />
            <AdminFormField autoComplete="new-password" disabled={saving} error={mistakes.hashSecret} helperText="VNPay gọi là vnp_HashSecret. Lưu xong thì không ai xem lại được, kể cả bạn." label="Chuỗi bí mật" name="hashSecret" onChange={type("hashSecret")} required type="password" value={fields.hashSecret} />
            {problem && <p className="hs-payment-settings__problem" role="alert">{problem}</p>}
            <Button loading={saving && !asking} type="submit">{config.source === "shop" ? "Kiểm tra và đổi" : "Kiểm tra và kết nối"}</Button>
          </form>
        ) : <p>Máy chủ chưa được cài khóa để giữ chuỗi bí mật, nên chưa kết nối được. Hãy báo người quản trị hệ thống.</p>}
      </Surface>

      <AdminDialog
        footer={<>
          <Button data-autofocus disabled={saving} onClick={closeDialog} variant="secondary">Quay lại</Button>
          <Button loading={saving} onClick={() => void change(paymentConfig.stop, () => "Shop đã ngừng nhận VNPay.")} variant="danger">Ngừng nhận VNPay</Button>
        </>}
        onClose={closeDialog} open={asking} title="Ngừng nhận VNPay?">
        <p>Đơn mới sẽ không còn lựa chọn VNPay. Khoản mà khách đang trả dở vẫn được ghi nhận. Muốn dùng lại, bạn phải nhập lại chuỗi bí mật.</p>
      </AdminDialog>
    </div>
  );
}
