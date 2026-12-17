export const VNPAY_DEFINITIVE_FAILURE_EVENT = "vnpay.payment.failed.definitive";

// PAY response/status tables: https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html
// In particular response 07 can mean money was debited, and status 01/04/05/06/07
// is not a definitive rejection. Unknown combinations remain unresolved.
const rejectedResponses = new Set(["09", "10", "11", "12", "13", "24", "51", "65", "75", "79"]);
export const vnPayOutcome = (responseCode: string, transactionStatus: string): "completed" | "failed" | "processing" =>
    responseCode === "00" && transactionStatus === "00" ? "completed"
        : transactionStatus === "02" && rejectedResponses.has(responseCode) ? "failed" : "processing";

/** Older failed rows discarded provider codes and cannot prove that retry is safe. */
export const hasUnresolvedVnPayFailure = (payment: {
    provider?: string; status: string; definitiveFailure?: unknown;
}): boolean => payment.provider === "vnpay" && ["failed", "cancelled"].includes(payment.status)
    && !(payment.definitiveFailure === true || payment.definitiveFailure === 1 || payment.definitiveFailure === "1");
