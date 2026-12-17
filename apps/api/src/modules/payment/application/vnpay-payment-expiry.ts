const PAYMENT_URL_TTL_MS = 15 * 60 * 1000;

/** VNPay timestamps have second precision; status and signed redirects use the same deadline. */
export const vnPayPaymentExpiresAt = (createdAt: Date | string): Date => {
    const timestamp = new Date(createdAt).getTime();
    if (!Number.isFinite(timestamp)) throw new TypeError("VNPay payment timestamp is invalid.");
    return new Date(Math.floor(timestamp / 1000) * 1000 + PAYMENT_URL_TTL_MS);
};
