import { useEffect, useState } from "react";

/** Reads what one block shows. `question` names it, so another question starts again. */
export const useLoaded = <T>(question: string, load: (signal: AbortSignal) => Promise<T>) => {
  const [answer, setAnswer] = useState<{ question: string; data?: T; failed?: true } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const keep = (next: { data?: T; failed?: true }) => { if (!controller.signal.aborted) setAnswer({ question, ...next }); };
    load(controller.signal).then((data) => keep({ data }), () => keep({ failed: true }));
    return () => controller.abort();
  }, [question, attempt]);
  const current = answer?.question === question ? answer : null;
  return { data: current?.data, failed: current?.failed ?? false, loading: !current, retry: () => { setAnswer(null); setAttempt((value) => value + 1); } };
};
