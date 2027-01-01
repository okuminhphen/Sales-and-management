import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { AdminDialog, AdminFormField } from "../../components/admin/AdminOperations";
import { Button } from "../../components/ui";
import type { Voucher, VoucherInput, VoucherUpdateInput } from "../../services/voucherService";
import {
  buildVoucherUpdateInput,
  createEmptyVoucherForm,
  EMPTY_VOUCHER_FORM,
  normalizeVoucherCode,
  summarizeVoucherForm,
  validateVoucherForm,
  VOUCHER_DISCOUNT_TYPE_OPTIONS,
  VOUCHER_FIELD_ORDER,
  voucherToForm,
  type VoucherFieldErrors,
  type VoucherFieldName,
  type VoucherFormState,
} from "./voucherFormData";

export type VoucherFormSubmitResult =
  | { ok: true }
  | { ok: false; fieldError?: { field: VoucherFieldName; message: string }; formError?: string };

export type VoucherFormDialogProps = {
  open: boolean;
  saving: boolean;
  voucher: Voucher | null;
  onClose: () => void;
  onSubmitCreate: (payload: VoucherInput) => Promise<VoucherFormSubmitResult>;
  onSubmitEdit: (voucher: Voucher, payload: VoucherUpdateInput) => Promise<VoucherFormSubmitResult>;
};

export function VoucherFormDialog({
  open, saving, voucher, onClose, onSubmitCreate, onSubmitEdit,
}: VoucherFormDialogProps) {
  const isEdit = Boolean(voucher);
  const [form, setForm] = useState<VoucherFormState>(EMPTY_VOUCHER_FORM);
  const [fieldErrors, setFieldErrors] = useState<VoucherFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ field: VoucherFieldName; seq: number } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!open) return;
    setForm(voucher ? voucherToForm(voucher) : createEmptyVoucherForm());
    setFieldErrors({});
    setFormError(null);
    setFocusRequest(null);
  }, [open, voucher]);

  useEffect(() => {
    if (!open || saving || !focusRequest) return;
    formRef.current?.querySelector<HTMLElement>(`[name="${focusRequest.field}"]`)?.focus();
  }, [open, saving, focusRequest]);

  const requestFocus = (field: VoucherFieldName) =>
    setFocusRequest((current) => ({ field, seq: (current?.seq ?? 0) + 1 }));

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const name = event.target.name as VoucherFieldName;
    const value = name === "code" ? normalizeVoucherCode(event.target.value) : event.target.value;
    setForm((current) => (name === "discountType" && value === "fixed"
      ? { ...current, discountType: "fixed", maxDiscountAmount: "" }
      : { ...current, [name]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[name];
      if (name === "discountType") { delete next.discountValue; delete next.maxDiscountAmount; }
      if (name === "startsAt") delete next.endsAt;
      return next;
    });
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const checked = validateVoucherForm(form, isEdit ? "edit" : "create");
    if (!checked.ok) {
      setFieldErrors(checked.errors);
      setFormError(null);
      const firstInvalid = VOUCHER_FIELD_ORDER.find((field) => Boolean(checked.errors[field]));
      if (firstInvalid) requestFocus(firstInvalid);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    const result = checked.mode === "edit" && voucher
      ? await onSubmitEdit(voucher, buildVoucherUpdateInput(checked.payload, voucher.updatedAt))
      : checked.mode === "create"
        ? await onSubmitCreate(checked.payload)
        : { ok: false as const };

    if (!result.ok) {
      if (result.fieldError) {
        setFieldErrors({ [result.fieldError.field]: result.fieldError.message });
        requestFocus(result.fieldError.field);
      }
      if (result.formError) setFormError(result.formError);
    }
  };

  const isPercent = form.discountType === "percent";

  return (
    <AdminDialog
      description={isEdit ? "Cập nhật ưu đãi và thời gian áp dụng. Mã giảm giá không thể đổi sau khi tạo." : "Thiết lập mức giảm, điều kiện áp dụng và thời gian hiệu lực theo giờ Việt Nam."}
      footer={
        <>
          <Button data-autofocus disabled={saving} onClick={onClose} variant="secondary">Hủy</Button>
          <Button form="voucher-form" loading={saving} type="submit">{isEdit ? "Lưu thay đổi" : "Tạo mã"}</Button>
        </>
      }
      onClose={() => !saving && onClose()}
      open={open}
      title={isEdit ? "Sửa mã giảm giá" : "Tạo mã giảm giá"}
    >
      <form className="hs-voucher-form" id="voucher-form" noValidate onSubmit={(event) => void handleSubmit(event)} ref={formRef}>
        <div aria-live="polite" className="hs-voucher-form__summary" role="status">
          <span>Tóm tắt ưu đãi</span>
          <strong>{summarizeVoucherForm(form)}</strong>
        </div>

        <AdminFormField
          disabled={isEdit || saving} error={fieldErrors.code}
          helperText={isEdit ? "Mã giảm giá cố định sau khi tạo." : "3–50 ký tự gồm A-Z, 0-9, _ hoặc - (tự đổi chữ hoa)."}
          label="Mã giảm giá" name="code" onChange={handleChange} placeholder="VD: GIAM10" required value={form.code}
        />
        <AdminFormField
          disabled={saving} error={fieldErrors.description} label="Mô tả" name="description"
          onChange={handleChange} placeholder="Ghi chú ngắn cho chương trình" rows={2} type="textarea" value={form.description}
        />

        <div className="hs-voucher-form__grid">
          <AdminFormField
            disabled={saving} error={fieldErrors.discountType} label="Loại ưu đãi" name="discountType"
            onChange={handleChange} options={VOUCHER_DISCOUNT_TYPE_OPTIONS} required type="select" value={form.discountType}
          />
          <AdminFormField
            disabled={saving} error={fieldErrors.discountValue}
            helperText={isPercent ? "Số nguyên từ 1 đến 100." : "Số nguyên đồng lớn hơn 0, VD: 50000."}
            label={isPercent ? "Phần trăm giảm (%)" : "Số tiền giảm (₫)"} name="discountValue"
            onChange={handleChange} placeholder={isPercent ? "10" : "50000"} required value={form.discountValue}
          />
        </div>

        <div className="hs-voucher-form__grid">
          <AdminFormField
            disabled={saving} error={fieldErrors.minOrderAmount} helperText="Số nguyên đồng. Để 0 nếu áp dụng mọi đơn."
            label="Đơn tối thiểu (₫)" name="minOrderAmount" onChange={handleChange} placeholder="200000" value={form.minOrderAmount}
          />
          {isPercent && (
            <AdminFormField
              disabled={saving} error={fieldErrors.maxDiscountAmount} helperText="Để trống nếu không giới hạn mức giảm tối đa."
              label="Giảm tối đa (₫)" name="maxDiscountAmount" onChange={handleChange} placeholder="50000" value={form.maxDiscountAmount}
            />
          )}
        </div>

        <div className="hs-voucher-form__grid">
          <AdminFormField
            disabled={saving} error={fieldErrors.usageLimit} helperText="Để trống nếu không giới hạn tổng lượt."
            label="Tổng lượt dùng" name="usageLimit" onChange={handleChange} placeholder="Không giới hạn" value={form.usageLimit}
          />
          <AdminFormField
            disabled={saving} error={fieldErrors.perCustomerLimit} helperText="Để trống nếu không giới hạn mỗi khách."
            label="Giới hạn mỗi khách" name="perCustomerLimit" onChange={handleChange} placeholder="Không giới hạn" value={form.perCustomerLimit}
          />
        </div>

        <div className="hs-voucher-form__grid">
          <AdminFormField
            disabled={saving} error={fieldErrors.startsAt} helperText="Theo giờ Việt Nam (UTC+7)."
            label="Bắt đầu" name="startsAt" onChange={handleChange} required type="datetime-local" value={form.startsAt}
          />
          <AdminFormField
            disabled={saving} error={fieldErrors.endsAt} helperText="Theo giờ Việt Nam (UTC+7)."
            label="Kết thúc" name="endsAt" onChange={handleChange} required type="datetime-local" value={form.endsAt}
          />
        </div>

        {formError && <div className="hs-voucher-page__alert" role="alert">{formError}</div>}
      </form>
    </AdminDialog>
  );
}
