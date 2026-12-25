import { useCallback, useEffect, useRef, useState } from "react";

import { checkoutProblem, readQuote, type CheckoutItem, type CheckoutProblem, type CheckoutQuote } from "../../services/checkoutService";

type State = { quote: CheckoutQuote | null; loading: boolean; failed: boolean };

/** Asks the server for a price whenever the question changes, and forgets the answers to earlier questions. */
export const useCheckoutQuote = (question: { items: readonly CheckoutItem[]; voucherCode: string | null; branchId: string }, enabled: boolean,
  onProblem: (problem: CheckoutProblem) => void) => {
  const [state, setState] = useState<State>({ quote: null, loading: enabled, failed: false });
  const [round, setRound] = useState(0);
  const report = useRef(onProblem);
  useEffect(() => { report.current = onProblem; });
  const text = JSON.stringify({ ...question, branchId: question.branchId || null });
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    setState((before) => ({ ...before, loading: true, failed: false }));
    readQuote(JSON.parse(text)).then(
      (quote) => { if (current) setState({ quote, loading: false, failed: false }); },
      (error) => {
        if (!current) return;
        setState((before) => ({ ...before, loading: false, failed: true }));
        report.current(checkoutProblem(error));
      });
    return () => { current = false; };
  }, [text, enabled, round]);
  return { ...state, again: useCallback(() => setRound((value) => value + 1), []) };
};
