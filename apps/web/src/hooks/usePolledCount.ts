import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";

import { SESSION_IDLE_MS } from "../config/session";
import { expire, tokenKey, type SessionScope } from "../middlewares/sessionRenewal";
import { idleDurationMs } from "../utils/userActivity";

const DEFAULT_POLL_MS = 60_000;

export const formatCountBadge = (count: number): string => (count > 99 ? "99+" : String(count));

export type UsePolledCountOptions = {
  scope: SessionScope;
  enabled?: boolean;
  sessionKey?: string;
  intervalMs?: number;
  fetcher: (signal: AbortSignal) => Promise<number>;
  onIncrease?: (nextCount: number, previousCount: number) => void;
};

export type UsePolledCountResult = {
  count: number;
  decrement: () => void;
  refresh: () => void;
};

/** Polls an integer counter while visible, active (<2h idle), and signed in without overlapping requests. */
export function usePolledCount({
  scope,
  enabled = true,
  sessionKey = scope,
  intervalMs = DEFAULT_POLL_MS,
  fetcher,
  onIncrease,
}: UsePolledCountOptions): UsePolledCountResult {
  const [count, setCount] = useState(0);
  const countRef = useRef(0);
  const baselineLoadedRef = useRef(false);
  const versionRef = useRef(0);
  const inFlightRef = useRef<AbortController | null>(null);
  const stoppedRef = useRef(false);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const onIncreaseRef = useRef(onIncrease);
  onIncreaseRef.current = onIncrease;
  const triggerPollRef = useRef<() => void>(() => {});

  const decrement = useCallback(() => {
    versionRef.current += 1;
    inFlightRef.current?.abort();
    inFlightRef.current = null;
    const next = Math.max(0, countRef.current - 1);
    countRef.current = next;
    setCount(next);
  }, []);

  /** Reads again now. An answer already on its way may be older than what the caller just changed. */
  const refresh = useCallback(() => {
    versionRef.current += 1;
    inFlightRef.current?.abort();
    inFlightRef.current = null;
    triggerPollRef.current();
  }, []);

  useEffect(() => {
    versionRef.current += 1;
    inFlightRef.current?.abort();
    inFlightRef.current = null;
    countRef.current = 0;
    baselineLoadedRef.current = false;
    stoppedRef.current = !enabled;
    setCount(0);

    if (!enabled) {
      triggerPollRef.current = () => {};
      return;
    }

    let active = true;
    let timerId: number | null = null;

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const stopAll = () => {
      stoppedRef.current = true;
      clearTimer();
      inFlightRef.current?.abort();
      inFlightRef.current = null;
    };

    const poll = () => {
      if (!active || stoppedRef.current || document.visibilityState === "hidden" || inFlightRef.current) return;
      if (idleDurationMs() >= SESSION_IDLE_MS) {
        stopAll();
        const token = sessionStorage.getItem(tokenKey(scope));
        if (token) expire(scope, token);
        return;
      }
      const controller = new AbortController();
      const pollVersion = versionRef.current;
      inFlightRef.current = controller;

      void fetcherRef.current(controller.signal)
        .then((nextCount) => {
          if (!active || stoppedRef.current || controller.signal.aborted || pollVersion !== versionRef.current) return;
          const previous = countRef.current;
          const hadBaseline = baselineLoadedRef.current;
          baselineLoadedRef.current = true;
          countRef.current = nextCount;
          setCount(nextCount);
          if (hadBaseline && nextCount > previous) {
            onIncreaseRef.current?.(nextCount, previous);
          }
        })
        .catch((error: unknown) => {
          if (!active || controller.signal.aborted) return;
          if (isAxiosError(error) && error.response?.status === 401) {
            stopAll();
          }
        })
        .finally(() => {
          if (inFlightRef.current === controller) inFlightRef.current = null;
        });
    };

    triggerPollRef.current = poll;

    const startPolling = () => {
      if (!active || stoppedRef.current || document.visibilityState === "hidden") return;
      clearTimer();
      poll();
      if (!stoppedRef.current) {
        timerId = window.setInterval(poll, intervalMs);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        clearTimer();
        inFlightRef.current?.abort();
        inFlightRef.current = null;
      } else {
        startPolling();
      }
    };

    const handleSessionExpired = (event: Event) => {
      const expiredScope = (event as CustomEvent<{ scope?: string }>).detail?.scope;
      if (expiredScope === scope) stopAll();
    };

    startPolling();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("sales:session-expired", handleSessionExpired);

    return () => {
      active = false;
      triggerPollRef.current = () => {};
      clearTimer();
      inFlightRef.current?.abort();
      inFlightRef.current = null;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("sales:session-expired", handleSessionExpired);
    };
  }, [scope, enabled, sessionKey, intervalMs]);

  return { count, decrement, refresh };
}

/** Runs `callback` on an interval while the tab is visible and stops on tab hide or admin/customer session expiry. */
export function useVisibleInterval(
  callback: () => void,
  intervalMs: number,
  options: { enabled?: boolean; scope?: SessionScope } = {},
) {
  const { enabled = true, scope = "admin" } = options;
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (!enabled) return;
    let timerId: number | null = null;
    let stopped = false;

    const clear = () => {
      if (timerId !== null) { window.clearInterval(timerId); timerId = null; }
    };
    const start = () => {
      clear();
      if (stopped || document.visibilityState === "hidden") return;
      timerId = window.setInterval(() => callbackRef.current(), intervalMs);
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") clear(); else start(); };
    const onExpired = (event: Event) => {
      if ((event as CustomEvent<{ scope?: string }>).detail?.scope === scope) { stopped = true; clear(); }
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("sales:session-expired", onExpired);
    return () => {
      clear();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("sales:session-expired", onExpired);
    };
  }, [enabled, intervalMs, scope]);
}
