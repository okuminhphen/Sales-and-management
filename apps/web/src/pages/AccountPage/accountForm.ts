import { CUSTOMER_PHONE_ERROR, isValidCustomerPhone } from "../../utils/customerPhone";

export type ProfileFields = { fullname: string; phone: string };
export type ProfileErrors = Partial<Record<keyof ProfileFields, string>>;
export type PasswordFields = { currentPassword: string; newPassword: string; confirmPassword: string };
export type PasswordErrors = Partial<Record<keyof PasswordFields, string>>;

export const prepareProfileUpdate = (current: ProfileFields, baseline: ProfileFields) => {
  const updatedData: Partial<ProfileFields> = {};
  const errors: ProfileErrors = {};
  for (const field of ["fullname", "phone"] as const) {
    const value = current[field].trim();
    if (value === baseline[field].trim()) continue;
    if (field === "fullname" && (value.length < 1 || value.length > 255)) {
      errors.fullname = "Họ và tên cần từ 1 đến 255 ký tự.";
    } else if (field === "phone" && !isValidCustomerPhone(value)) {
      errors.phone = CUSTOMER_PHONE_ERROR;
    } else updatedData[field] = value;
  }
  return { updatedData, errors };
};

export const validatePassword = (values: PasswordFields): PasswordErrors => {
  const errors: PasswordErrors = {};
  if (!values.currentPassword) errors.currentPassword = "Vui lòng nhập mật khẩu hiện tại.";
  else if (values.currentPassword.length > 128) errors.currentPassword = "Mật khẩu hiện tại không được quá 128 ký tự.";
  if (!values.newPassword) errors.newPassword = "Vui lòng nhập mật khẩu mới.";
  else if (values.newPassword.length < 8 || values.newPassword.length > 128) errors.newPassword = "Mật khẩu mới cần từ 8 đến 128 ký tự.";
  if (!values.confirmPassword) errors.confirmPassword = "Vui lòng xác nhận mật khẩu mới.";
  else if (values.newPassword !== values.confirmPassword) errors.confirmPassword = "Mật khẩu xác nhận không khớp.";
  if (values.currentPassword && values.currentPassword === values.newPassword) errors.newPassword = "Mật khẩu mới phải khác mật khẩu hiện tại.";
  return errors;
};
