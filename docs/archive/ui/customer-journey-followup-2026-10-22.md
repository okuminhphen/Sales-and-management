# Customer journey follow-up — 2026-10-22

User approved the seven cases in the preceding storefront audit with “thực thi các case đấy đi”. Spec and plan: `.phunglm/{specs,plans}/customer-journey-followup.md`. Existing changes were preserved on `develop`; no commit, push, PR or deployment.

## Implemented behavior

| Case | Result | Evidence |
| --- | --- | --- |
| CJ01 Checkout pending/failed cart | Pending/idle cart is loading, failed read has read-only retry, confirmed successful empty cart is empty. Cached rows and recipient/voucher inputs remain during retry. An existing checkout recovery can continue independently of the current cart read. | `customerReadRecovery.test.tsx`: five checkout cases; browser `/payment` 503 → retry → loading → product/form, never submitted an order. |
| CJ02 Google guest merge | Both login completion paths await existing guest-cart reconciliation, warn on partial merge and then refresh the server cart. | Simulated enabled Google branch in `customerLoginRecovery.test.tsx`; no actual Google request. **Production Google remains deliberately disabled** because V2 lacks immutable provider-subject support. This is conditional-path correctness, not a claim that live Google login is available. |
| CJ03 Return after login | Protected route pathname/query/hash is retained in router state. Both login handlers return to the allowed customer path with replace; unsafe external, protocol-relative, backslash, admin/auth paths fall back home. | Login/PrivateRoutes/real user reducer tests and browser requested `/orders/details/9?source=notification#items` → login → exact original URL. Server ownership policy unchanged. |
| CJ04 Detail read recovery | A failed valid-ID detail read has an error and retry instead of claiming the order is missing. Cached details stay visible with an explicit stale-data warning and retry. Invalid IDs still use missing/invalid feedback. | Two Redux/thunk detail recovery cases; browser fixture 503 displays retry and retry issues another read. No real database order used in browser. |
| CJ05 Login single-flight | Ref guard starts before reCAPTCHA and remains through authentication and guest merge; visual busy state covers this full duration. CAPTCHA and credential errors unlock retry and retain input. | Delayed CAPTCHA/merge and failure tests. Actual `App` transition regression proved the session-key remount allowed two logins; preserving the route key on `/login` fixes it while retaining session keys elsewhere. |
| CJ06 Hierarchy refresh | Explicit product refresh reloads categories too, marks hierarchy pending immediately and preserves URL/draft. Parent filters/counts use the new descendant tree. Failed hierarchy hides incomplete category-filtered results and supports retry. | Three HTTP-adapter UI regressions; browser parent count25 → move child → refresh → parent1 / other24; unsent search draft preserved. |
| CJ07 Owned read cancellation | Optional AbortSignal reaches catalog HTTP requests and queued pages through services/thunk. ProductsPage aborts its current initial/refresh task and categories on unmount; aborted Redux reads are silent idle/cached success. StrictMode starts a fresh valid read after cleanup. | Unit adapter captures five aborted active requests and no subsequent queued pages; StrictMode regression. Browser 10k/5s fixture: product/category connections closed with `ended:false` before response; returning to catalog starts a fresh successful read. |

## Validation

- Reproduction: `.local-runtime/customer-catalog-red.json` 4fail/1pass before production fixes. `.local-runtime/customer-journey-red.json` 12fail/8pass; one existing-recovery assertion required waiting for async capabilities and was corrected as a test timing issue, not called a production defect.
- First GREEN: `.local-runtime/customer-journey-green.json` **26/26pass**, command exit0.
- Broader focused set: `.local-runtime/customer-journey-focused.json` **87/87pass**, command exit0, before the subsequent App-level regression.
- App-level regression: `.local-runtime/customer-app-login-red.json` **1fail/14pass**, duplicate login reproduced; after App key fix `.local-runtime/customer-app-login-green.json` **15/15pass**, command exit0.
- Final root `npm run typecheck`: API normal/strict and web pass, exit0; `.local-runtime/customer-journey-typecheck-final.log`.
- Root `npm run build`: API/web pass, exit0; `.local-runtime/customer-journey-build.log`. Pre-existing approximately530kB React chunk warning remains.
- First full web suite: **497/500pass,3fail,0skip**, exit1; `.local-runtime/customer-journey-full-web.json`. All three failures were the existing `productsPage.test.tsx` mock returning undefined instead of the abortable promise returned by real Redux thunk dispatch. Updated only the mock contract, preserving every existing assertion. The real Redux/HTTP-adapter cancellation tests were already green. Focused legacy+new catalog cases then **8/8pass**, exit0 (`customer-catalog-mock-contract-green.json`); web typecheck after this test-only edit passed exit0 (`customer-journey-typecheck-web-final.log`).
- **Final full web suite:500/500pass,119files,0fail,0skip, JSONsuccess=true, command exit0.** Evidence: `.local-runtime/customer-journey-full-web-final.json` and `.log`. No source/assertion/timeout/runner config changes after correcting the mock contract.
- `git diff --check`: pass exit0; `.local-runtime/customer-journey-diff-check.log`, repeated after final report update.

The sandbox runner exited before test assertions even for an existing test; no such exit was treated as RED evidence. The web-only typecheck in the sandbox made no progress and was stopped. Test/typecheck/build commands outside the sandbox produced the evidence above without changing timeouts, skipping tests or changing runner configuration. Logs remain under `.local-runtime/customer-*`.

## Browser scope and limits

Ran the actual React application at localhost5184 with **local HTTP fixtures**, not API/MySQL or live OAuth, reCAPTCHA or VNPay. Fixture never submitted an order/payment. Tested login return, detail error/retry, checkout loading/error/read recovery, moved hierarchy, network cancellation and return navigation. Server-side HTTP close events are retained in `.local-runtime/customer-browser-requests.jsonl`.

The initial browser create call timed out; browser inventory subsequently showed the intended page had reached login, and the same tab was reused successfully. Unimplemented fixture chat endpoints caused unrelated chat warnings; these are not recorded as production defects or a clean-console claim. Saved screenshot: `.local-runtime/customer-journey-catalog.png`. Temporary tab closed and Vite fixture server stopped.

![Updated parent filter](../../.local-runtime/customer-journey-catalog.png)

Full-catalog payload size and absence of server snapshot versions remain the previously documented limits. No schema/API/dependency or authorization/cancellation/refund business policy changed. No Python/AI or API source changed in this batch, and their runtime test suites were not rerun for these frontend-only changes.

## Files changed in this batch

Production under `apps/web/src/`: `App.tsx`, `routes/PrivateRoutes.tsx`, `components/Login/Login.tsx`, `components/PaymentPage/PaymentPage.tsx`, `components/OrderDetailsPage/OrderDetailsPage.tsx`, `components/ProductsPage/ProductsPage.tsx`, `services/catalogDirectory.ts`, `services/productService.ts`, `store/slices/productSlice.ts`.

Tests: new `apps/web/tests/unit/commerce/customer{Login,Read,Catalog}Recovery.test.tsx`; existing `productsPage.test.tsx` dispatch mock updated to the actual async-thunk contract, with assertions unchanged. Spec, plan and review use the matching `customer-journey-followup` name. Git diff against HEAD includes substantial earlier work; the list above describes this batch, not the entire dirty checkout.
