export const CUSTOMER_PHONE_ERROR = "Số điện thoại cần 8–30 ký tự, ít nhất 8 chữ số; chỉ dùng số, + ở đầu, dấu cách, ngoặc hoặc gạch nối.";

export const isValidCustomerPhone = (phone: string): boolean => {
  const value = phone.trim();
  return value.length >= 8 && value.length <= 30
    && /^\+?\d[\d ()-]*$/.test(value) && value.replace(/\D/g, "").length >= 8;
};
