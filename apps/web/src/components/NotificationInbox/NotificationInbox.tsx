import { useEffect, useRef, useState } from "react";
import { AdminDialog } from "../admin/AdminOperations";
import { Button, FeedbackState } from "../ui";
import { getMyNotifications, markNotificationRead, type NotificationCursor, type NotificationDto, type NotificationScope } from "../../services/notificationService";
import { vietnamDateTime } from "../../utils/vietnamDay";
import "./NotificationInbox.scss";

export default function NotificationInbox({ scope }: { scope: NotificationScope }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [cursor, setCursor] = useState<NotificationCursor | undefined>();
  const [next, setNext] = useState<NotificationCursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedMark, setFailedMark] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [marking, setMarking] = useState<string | null>(null);
  const active = useRef(true);
  const generation = useRef(0);
  const scopeGeneration = useRef(0);
  const markBusy = useRef(false);
  const confirmedReads = useRef(new Map<string, string>());
  const currentScope = useRef(scope);
  currentScope.current = scope;
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    ++scopeGeneration.current;
    ++generation.current; markBusy.current = false; setMarking(null);
    confirmedReads.current.clear();
    setItems([]); setCursor(undefined); setNext(null); setError(null); setFailedMark(null);
  }, [scope]);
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
  const markRead = async (id: string) => {
    if (markBusy.current) return;
    markBusy.current = true;
    const requestGeneration = generation.current;
    const requestScopeGeneration = scopeGeneration.current;
    const sameScope = () => active.current && scope === currentScope.current && requestScopeGeneration === scopeGeneration.current;
    const current = () => sameScope() && requestGeneration === generation.current;
    setMarking(id); setError(null); setFailedMark(null);
    try {
      const response = await markNotificationRead(scope, id);
      if (Number(response.data.EC) !== 0) throw new Error("Notification was not acknowledged");
      // A committed acknowledgement belongs to this session, even if the dialog
      // was reopened. Only view-specific failures/pending state use generation.
      if (sameScope()) {
        const readAt = new Date().toISOString();
        confirmedReads.current.set(id, readAt);
        setItems(values => values.map(row => row.id === id ? { ...row, readAt } : row));
      }
    } catch { if (current()) { setFailedMark(id); setError("Chưa xác nhận đã đọc. Hãy thử lại."); } }
    finally { if (current()) { markBusy.current = false; setMarking(null); } }
  };
  return <>
    <Button onClick={() => { ++generation.current; markBusy.current = false; setMarking(null); setCursor(undefined); setOpen(true); }} size="sm" variant="ghost">Thông báo</Button>
    <AdminDialog open={open} portal onClose={() => { ++generation.current; markBusy.current = false; setOpen(false); }} title="Thông báo của bạn">
      {error && <p role="alert">{error} <Button disabled={loading || Boolean(marking)} onClick={() => failedMark ? void markRead(failedMark) : setRetry(value => value + 1)} variant="secondary">Thử lại</Button></p>}
      {loading && <p role="status">Đang tải thông báo...</p>}
      {!loading && !error && items.length === 0 && <FeedbackState state="empty" title="Chưa có thông báo" message="Thông báo mới sẽ xuất hiện tại đây." />}
      <ul className="hs-notification-inbox">{items.map(row => <li key={row.id}><h3>{row.title}</h3><p>{row.content}</p><time dateTime={row.createdAt}>{scope === "admin" ? vietnamDateTime(row.createdAt) : new Date(row.createdAt).toLocaleString("vi-VN")}</time>{row.readAt ? <p>Đã đọc</p> : <Button disabled={Boolean(marking)} loading={marking === row.id} onClick={() => void markRead(row.id)} size="sm">Đánh dấu đã đọc</Button>}</li>)}</ul>
      {next && <Button disabled={loading} onClick={() => setCursor(next)} variant="secondary">Tải thông báo cũ hơn</Button>}
    </AdminDialog>
  </>;
}
