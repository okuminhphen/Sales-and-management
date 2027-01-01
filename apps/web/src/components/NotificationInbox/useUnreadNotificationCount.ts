import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";

import { SESSION_IDLE_MS } from "../../config/session";
import { expire, tokenKey } from "../../middlewares/sessionRenewal";
import { getUnreadNotificationCount, type NotificationScope } from "../../services/notificationService";
import { idleDurationMs } from "../../utils/userActivity";

const DEFAULT_POLL_MS = 60_000;

export const formatUnreadBadge = (count: number): string => (count > 99 ? "99+" : String(count));
export const notificationButtonLabel = (count: number): string =>
  count > 0 ? `Thông báo, ${count} chưa đọc` : "Thông báo";

export type UseUnreadNotificationCountOptions = {
  scope: NotificationScope;
  enabled?: boolean;
  sessionKey?: string;
  intervalMs?: number;
  onIncrease?: (nextCount: number, previousCount: number) => void;
};

export type UseUnreadNotificationCountResult = {
  unreadCount: number;
  decrement: () => void;
};

export function useUnreadNotificationCount({
  scope,
  enabled = true,
  sessionKey = scope,
  intervalMs = DEFAULT_POLL_MS,
  onIncrease,
}: UseUnreadNotificationCountOptions): UseUnreadNotificationCountResult {
  const [unreadCount, setUnreadCount] = useState(0);
  const countRef = useRef(0);
  const baselineLoadedRef = useRef(false);
  const versionRef = useRef(0);
  const inFlightRef = useRef<AbortController | null>(null);
  const stoppedRef = useRef(false);
  const onIncreaseRef = useRef(onIncrease);
  onIncreaseRef.current = onIncrease;

  const decrement = useCallback(() => {
    versionRef.current += 1;
    inFlightRef.current?.abort();
    inFlightRef.current = null;
    const next = Math.max(0, countRef.current - 1);
    countRef.current = next;
    setUnreadCount(next);
  }, []);

  useEffect(() => {
    versionRef.current += 1;
    inFlightRef.current?.abort();
    inFlightRef.current = null;
    countRef.current = 0;
    baselineLoadedRef.current = false;
    stoppedRef.current = !enabled;
    setUnreadCount(0);

    if (!enabled) return;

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

      void getUnreadNotificationCount(scope, controller.signal)
        .then((nextCount) => {
          if (!active || stoppedRef.current || controller.signal.aborted || pollVersion !== versionRef.current) return;
          const previous = countRef.current;
          const hadBaseline = baselineLoadedRef.current;
          baselineLoadedRef.current = true;
          countRef.current = nextCount;
          setUnreadCount(nextCount);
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
      clearTimer();
      inFlightRef.current?.abort();
      inFlightRef.current = null;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("sales:session-expired", handleSessionExpired);
    };
  }, [scope, enabled, sessionKey, intervalMs]);

  return { unreadCount, decrement };
}
