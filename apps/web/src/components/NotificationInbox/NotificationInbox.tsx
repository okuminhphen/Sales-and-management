import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import { AdminDialog } from "../admin/AdminOperations";
import { Button, FeedbackState, IconButton, StatusBadge } from "../ui";
import {
  getMyNotifications,
  markNotificationRead,
  type NotificationCursor,
  type NotificationDto,
  type NotificationScope,
} from "../../services/notificationService";
import { vietnamDateTime } from "../../utils/vietnamDay";
import {
  formatUnreadBadge,
  notificationButtonLabel,
  useUnreadNotificationCount,
} from "./useUnreadNotificationCount";
import "./NotificationInbox.scss";

export type NotificationInboxProps = {
  scope: NotificationScope;
  enabled?: boolean;
  sessionKey?: string;
  onNavigate?: () => void;
  onUnreadCountChange?: (count: number) => void;
};

export default function NotificationInbox({
  scope,
  enabled = true,
  sessionKey,
  onNavigate,
  onUnreadCountChange,
}: NotificationInboxProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [cursor, setCursor] = useState<NotificationCursor | undefined>();
  const [next, setNext] = useState<NotificationCursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedMark, setFailedMark] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [marking, setMarking] = useState<string | null>(null);
  const [liveMessage, setLiveMessage] = useState("");
  const active = useRef(true);
  const generation = useRef(0);
  const scopeGeneration = useRef(0);
  const markBusy = useRef(false);
  const confirmedReads = useRef(new Map<string, string>());
  const currentScope = useRef(scope);
  currentScope.current = scope;

  const handleIncrease = useCallback((nextCount: number) => {
    if (scope !== "admin") return;
    toast.info("Có đơn mới");
    setLiveMessage(`Có đơn mới (${nextCount} thông báo chưa đọc)`);
  }, [scope]);

  const { unreadCount, decrement } = useUnreadNotificationCount({
    scope,
    enabled,
    sessionKey: sessionKey ?? scope,
    onIncrease: handleIncrease,
  });

  const onUnreadChangeRef = useRef(onUnreadCountChange);
  onUnreadChangeRef.current = onUnreadCountChange;
  useEffect(() => {
    onUnreadChangeRef.current?.(unreadCount);
  }, [unreadCount]);

  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    ++scopeGeneration.current;
    ++generation.current; markBusy.current = false; setMarking(null);
    confirmedReads.current.clear();
    setItems([]); setCursor(undefined); setNext(null); setError(null); setFailedMark(null); setLiveMessage("");
  }, [scope, sessionKey]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setLoading(true); setError(null); setFailedMark(null);
    getMyNotifications(scope, cursor).then(response => {
      if (!current) return;
      // Read state is monotonic. A snapshot started before a successful PATCH
      // must not turn that notification unread again when it arrives later.
      const rows = response.data.DT.map(row => ({ ...row, readAt: row.readAt ?? confirmedReads.current.get(row.id) ?? null }));
      setItems(values => cursor ? [...values, ...rows.filter(row => !values.some(item => item.id === row.id))] : rows);
      setNext(response.data.pagination.nextCursor);
    }).catch(() => { if (current) setError("Không tải được thông báo. Hãy thử lại."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [open, cursor, scope, retry]);

  const markRead = async (id: string, options?: { silent?: boolean }) => {
    if (markBusy.current) return;
    markBusy.current = true;
    const requestGeneration = generation.current;
    const requestScopeGeneration = scopeGeneration.current;
    const sameScope = () => active.current && scope === currentScope.current && requestScopeGeneration === scopeGeneration.current;
    const current = () => sameScope() && requestGeneration === generation.current;
    setMarking(id);
    if (!options?.silent) { setError(null); setFailedMark(null); }
    try {
      const response = await markNotificationRead(scope, id);
      if (Number(response.data.EC) !== 0) throw new Error("Notification was not acknowledged");
      // A committed acknowledgement belongs to this session, even if the dialog
      // was reopened. Only view-specific failures/pending state use generation.
      if (sameScope()) {
        const readAt = new Date().toISOString();
        const shouldDecrement = !response.data.DT?.alreadyRead && !confirmedReads.current.has(id);
        confirmedReads.current.set(id, readAt);
        setItems(values => values.map(row => row.id === id ? { ...row, readAt } : row));
        if (shouldDecrement) decrement();
      }
    } catch {
      if (current() && !options?.silent) { setFailedMark(id); setError("Chưa xác nhận đã đọc. Hãy thử lại."); }
    } finally {
      if (current()) { markBusy.current = false; setMarking(null); }
    }
  };

  const openOrder = async (row: NotificationDto) => {
    if (!row.order || markBusy.current) return;
    const requestScopeGeneration = scopeGeneration.current;
    const destination = scope === "admin"
      ? `/admin?tab=orders&order=${encodeURIComponent(row.order.id)}`
      : `/orders/details/${encodeURIComponent(row.order.id)}`;
    if (!row.readAt && !confirmedReads.current.has(row.id)) {
      await markRead(row.id, { silent: true });
    }
    if (!active.current || scope !== currentScope.current || requestScopeGeneration !== scopeGeneration.current) return;
    ++generation.current;
    markBusy.current = false;
    setMarking(null);
    setOpen(false);
    onNavigate?.();
    navigate(destination);
  };

  const openInbox = () => {
    ++generation.current; markBusy.current = false; setMarking(null); setCursor(undefined); setOpen(true);
  };
  const closeInbox = () => {
    ++generation.current; markBusy.current = false; setMarking(null); setOpen(false);
  };

  const label = notificationButtonLabel(unreadCount);
  const badge = unreadCount > 0 ? formatUnreadBadge(unreadCount) : null;

  return <>
    {scope === "admin" ? (
      <button aria-label={label} className="hs-notification-trigger hs-notification-trigger--admin" onClick={openInbox} type="button">
        <Bell aria-hidden="true" size={16} />
        {badge && <span aria-hidden="true" className="hs-notification-trigger__badge">{badge}</span>}
      </button>
    ) : (
      <IconButton className="hs-notification-trigger hs-notification-trigger--customer" label={label} onClick={openInbox}>
        <Bell size={18} strokeWidth={1.85} />
        {badge && <span aria-hidden="true" className="hs-notification-trigger__badge">{badge}</span>}
      </IconButton>
    )}
    {scope === "admin" && <span aria-atomic="true" aria-live="polite" className="hs-visually-hidden">{liveMessage}</span>}

    <AdminDialog open={open} portal onClose={closeInbox} title="Thông báo của bạn">
      {error && <p role="alert">{error} <Button disabled={loading || Boolean(marking)} onClick={() => failedMark ? void markRead(failedMark) : setRetry(value => value + 1)} variant="secondary">Thử lại</Button></p>}
      {loading && <p role="status">Đang tải thông báo...</p>}
      {!loading && !error && items.length === 0 && <FeedbackState state="empty" title="Chưa có thông báo" message="Thông báo mới sẽ xuất hiện tại đây." />}
      <ul className="hs-notification-inbox">{items.map(row => (
        <li className={`hs-notification-inbox__item${row.readAt ? "" : " is-unread"}`} key={row.id}>
          <div className="hs-notification-inbox__head">
            <h3>{row.title}</h3>
            {row.readAt
              ? <span className="hs-notification-inbox__status">Đã đọc</span>
              : <StatusBadge status="info">Chưa đọc</StatusBadge>}
          </div>
          <p>{row.content}</p>
          <time dateTime={row.createdAt}>{scope === "admin" ? vietnamDateTime(row.createdAt) : new Date(row.createdAt).toLocaleString("vi-VN")}</time>
          <div className="hs-notification-inbox__actions">
            {row.order && <Button disabled={Boolean(marking)} onClick={() => void openOrder(row)} size="sm" variant="primary">Xem đơn</Button>}
            {!row.readAt && <Button disabled={Boolean(marking)} loading={marking === row.id} onClick={() => void markRead(row.id)} size="sm" variant="secondary">Đánh dấu đã đọc</Button>}
          </div>
        </li>
      ))}</ul>
      {next && <Button disabled={loading} onClick={() => setCursor(next)} variant="secondary">Tải thông báo cũ hơn</Button>}
    </AdminDialog>
  </>;
}
