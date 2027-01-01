import { useCallback } from "react";

import { formatCountBadge, usePolledCount } from "../../hooks/usePolledCount";
import { getUnreadNotificationCount, type NotificationScope } from "../../services/notificationService";

export const formatUnreadBadge = formatCountBadge;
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
  intervalMs,
  onIncrease,
}: UseUnreadNotificationCountOptions): UseUnreadNotificationCountResult {
  const fetcher = useCallback(
    (signal: AbortSignal) => getUnreadNotificationCount(scope, signal),
    [scope],
  );
  const { count, decrement } = usePolledCount({
    scope,
    enabled,
    sessionKey,
    intervalMs,
    fetcher,
    onIncrease,
  });
  return { unreadCount: count, decrement };
}
