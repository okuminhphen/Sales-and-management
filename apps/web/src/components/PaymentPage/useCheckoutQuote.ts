import { useCallback, useEffect, useRef, useState } from "react";

import { checkoutProblem, readQuote, type CheckoutItem, type CheckoutProblem, type CheckoutQuote } from "../../services/checkoutService";

type State = { key: string; quote: CheckoutQuote | null; failed: boolean };

/** Asks the server for a price whenever the question changes, and forgets the answers to earlier questions. */
export const useCheckoutQuote = (question: { items: readonly CheckoutItem[]; voucherCode: string | null; branchId: string }, enabled: boolean,
  onProblem: (problem: CheckoutProblem) => void) => {
  const [state, setState] = useState<State>({ key: "", quote: null, failed: false });
  const [round, setRound] = useState(0);
  const report = useRef(onProblem);
  useEffect(() => { report.current = onProblem; });
  const text = JSON.stringify({ ...question, branchId: question.branchId || null });
  const key = `${round}:${text}`;
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    readQuote(JSON.parse(text)).then(
      (quote) => { if (current) setState({ key, quote, failed: false }); },
      (error) => {
        if (!current) return;
        setState({ key, quote: null, failed: true });
        report.current(checkoutProblem(error));
      });
    return () => { current = false; };
  }, [key, text, enabled, round]);
  const fresh = state.key === key;
  return { quote: fresh && !state.failed ? state.quote : null, loading: enabled && !fresh, failed: fresh && state.failed, again: useCallback(() => setRound((value) => value + 1), []) };
};
