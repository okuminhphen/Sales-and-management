import { isAxiosError } from "axios";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { Button, FeedbackState } from "../../components/ui";
import { ADMIN_ROLE_LABELS, isAdminRole } from "../../config/adminRoles";
import { backOffice } from "../../config/shop";
import { storeStudio, studioError, type Industry, type MyStore } from "../../services/storeStudio";
import { CreateStore } from "./CreateStore";
import type { Start } from "./DraftEditor";

const roleLabel = (role: string) => isAdminRole(role) ? ADMIN_ROLE_LABELS[role] : "Nhân viên";

type PortfolioProps = { accountId?: string; onSuggest?: (id: string, choice: Start) => void };

/** The one place to choose, open and create a shop. */
export function PortfolioPage({ accountId, onSuggest }: PortfolioProps) {
  const [portfolio, setPortfolio] = useState<{ stores: MyStore[]; industries: Industry[] }>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    storeStudio.home(controller.signal).then((value) => {
      if (!controller.signal.aborted) setPortfolio(value);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(studioError(cause).message);
    });
    return () => controller.abort();
  }, [retry]);

  if (!portfolio) return error
    ? <FeedbackState state="error" title="Không tải được cửa hàng" message={error}
        action={<Button onClick={() => setRetry(retry + 1)}>Thử lại</Button>} />
    : <FeedbackState state="loading" title="Cửa hàng của tôi" message="Đang tải cửa hàng…" />;

  return <>
    <h1>Cửa hàng của tôi</h1>
    <StoreList stores={portfolio.stores} onRead={(stores) => setPortfolio((value) => value && { ...value, stores })} />
    <CreateStore accountId={accountId} industries={portfolio.industries} onSuggest={onSuggest} />
  </>;
}

function StoreList({ stores, onRead }: { stores: MyStore[]; onRead: (stores: MyStore[]) => void }) {
  const [opening, setOpening] = useState<string>();
  const [notice, setNotice] = useState("");
  const page = useRef<AbortController | null>(null);
  const entering = useRef(false);
  // Made on first use and not in the effect, because a quick click can come before the effect has run.
  const untilClosed = () => (page.current ??= new AbortController()).signal;
  const read = useRef(onRead);
  read.current = onRead;

  useEffect(() => {
    // Roles change and shops open while the person works in another tab or shop. The browser may also bring this page back as it was left.
    const reread = () => {
      if (document.visibilityState !== "visible") return;
      entering.current = false;
      page.current?.abort();
      page.current = null;
      setOpening(undefined);
      const signal = untilClosed();
      storeStudio.stores(signal).then((value) => { if (!signal.aborted) read.current(value); }, () => undefined);
    };
    document.addEventListener("visibilitychange", reread);
    return () => {
      document.removeEventListener("visibilitychange", reread);
      page.current?.abort();
      page.current = null;
    };
  }, []);

  async function open(event: MouseEvent, store: MyStore) {
    // A new tab has no session to take along, so the browser follows the link and that shop asks for a sign-in.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (opening || entering.current) return;
    entering.current = true;
    const signal = untilClosed();
    setOpening(store.storeId);
    setNotice("");
    let message = `Chưa mở được ${store.name}. Hãy thử lại.`;
    try {
      const path = await storeStudio.enter(store, signal);
      // The list stays busy until the next page has loaded.
      if (!signal.aborted) storeStudio.visit(path);
      return;
    } catch (cause) {
      // The shop answers alike for a lost role and an ended session. Reading the list again tells them apart,
      // and an ended session leads to the sign-in by itself.
      if (!signal.aborted && isAxiosError(cause) && cause.response?.status === 401) {
        const current = await storeStudio.stores(signal).catch(() => undefined);
        if (current && !signal.aborted) {
          onRead(current);
          if (!current.some(({ storeId }) => storeId === store.storeId)) message = `Bạn không còn quyền vào ${store.name}.`;
        }
      }
    }
    if (signal.aborted) return;
    setNotice(message);
    entering.current = false;
    setOpening(undefined);
  }

  return <section className="hs-studio__portfolio">
    <h2>Danh sách cửa hàng</h2>
    {notice && <p role="alert">{notice}</p>}
    {!stores.length && <p>Bạn chưa có cửa hàng nào. Tạo cửa hàng đầu tiên bên dưới, chỉ mình bạn thấy bản nháp.</p>}
    {stores.map((store) => <article key={store.storeId}>
      <div><strong>{store.name}</strong><p>{roleLabel(store.role)} · /s/{store.slug}</p></div>
      {store.status !== "active" ? <span>Tạm ngưng</span> : store.role === "STORE_OWNER"
        && <Link aria-label={"Soạn trang " + store.name} to={"/studio/" + store.storeId}>Soạn trang</Link>}
      <a aria-busy={opening === store.storeId || undefined} aria-disabled={opening ? true : undefined}
        aria-label={"Quản lý bán hàng " + store.name} href={backOffice(store).path}
        onClick={(event) => void open(event, store)}>{opening === store.storeId ? "Đang mở…" : "Quản lý bán hàng"}</a>
    </article>)}
  </section>;
}
