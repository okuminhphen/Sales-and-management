import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, FeedbackState } from "../../components/ui";
import { ADMIN_ROLE_LABELS, isAdminRole } from "../../config/adminRoles";
import { storeStudio, studioError, type Industry, type MyStore } from "../../services/storeStudio";
import { useAppSelector } from "../../store/hooks";
import { DraftEditor } from "./DraftEditor";
import { examples, intake, preferences, type Preferences, type Solution } from "./designGuide";
import "./StoreStudio.scss";

const roleLabel = (role: string) => isAdminRole(role) ? ADMIN_ROLE_LABELS[role] : "Nhân viên";
type Portfolio = { stores: MyStore[]; industries: Industry[] };
const slugify = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replaceAll("đ", "d").replace(/[^a-z0-9]+/g, "-").slice(0, 48).replace(/^-+|-+$/g, "");

export default function StoreStudio() {
  const { storeId } = useParams();
  const epoch = useAppSelector((state) => state.user.sessionEpoch);
  const [initial, setInitial] = useState<{ epoch: number; id: string; choice: Preferences }>();
  useEffect(() => {
    // BrowserRouter may commit the new URL after the intake state update.
    // Consume only once the editor has mounted, or drop it on session change.
    if (initial && (initial.id === storeId || initial.epoch !== epoch)) setInitial(undefined);
  }, [storeId, epoch, initial]);
  return (
    <main className="hs-studio">
      <header>
        <Link to="/">HappyShop</Link>
        {storeId && <Link to="/studio">← Cửa hàng của tôi</Link>}
        <span>Studio · Bản nháp riêng tư</span>
      </header>
      {storeId
        ? <DraftEditor key={epoch + "-" + storeId} storeId={storeId}
            start={initial?.id === storeId && initial.epoch === epoch ? initial.choice : undefined} />
        : <PortfolioPage key={epoch} onSuggest={(id, choice) => setInitial({ epoch, id, choice })} />}
    </main>
  );
}

export function PortfolioPage({ onSuggest }: { onSuggest?: (id: string, choice: Preferences) => void }) {
  const navigate = useNavigate();
  const [portfolio, setPortfolio] = useState<Portfolio>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [name, setName] = useState("");
  const suggestedName = useRef("");
  const [customSlug, setCustomSlug] = useState<string>();
  const [industry, setIndustry] = useState("");
  const [brief, setBrief] = useState("");
  const [guide, setGuide] = useState(false);
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const inflight = useRef<AbortController | null>(null);
  const last = useRef<{ payload: string; key: string } | null>(null);
  const slug = customSlug ?? slugify(name);

  function suggest(description: string) {
    const { name: suggestion, solution, mixed } = intake(description);
    setBrief(description);
    setGuide(true);
    setError("");
    if (!name || name === suggestedName.current) {
      suggestedName.current = suggestion ?? "";
      setName(suggestedName.current);
    }
    const industry = portfolio?.industries.find((item) => item.code === solution);
    setIndustry(industry?.code ?? "");
    setHint(industry
      ? (mixed ? "Có nhiều nhóm hàng trong cùng một shop. " : "") + "Gợi ý " + industry.label + ". Kiểm tra tên và địa chỉ trước khi tạo."
      : "Bạn bán mặt hàng nào? Hãy bổ sung mô tả hoặc chọn một trong bốn giải pháp.");
  }

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    storeStudio.home(controller.signal).then((value) => {
      if (!controller.signal.aborted) setPortfolio(value);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(studioError(cause).message);
    });
    return () => {
      controller.abort();
      inflight.current?.abort();
    };
  }, [retry]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inflight.current || !industry) return;
    const controller = new AbortController();
    inflight.current = controller;
    setBusy(true);
    setError("");
    const input = { name: name.trim(), slug, industryCode: industry };
    const payload = JSON.stringify(input);
    try {
      if (last.current?.payload !== payload) last.current = { payload, key: crypto.randomUUID() };
      const result = await storeStudio.create(input, last.current.key, controller.signal);
      if (!controller.signal.aborted) {
        if (guide) onSuggest?.(result.storeId, preferences(brief));
        navigate("/studio/" + result.storeId);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(studioError(cause).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      inflight.current = null;
    }
  }

  if (!portfolio) return error
    ? <FeedbackState state="error" title="Không tải được cửa hàng" message={error}
        action={<Button onClick={() => setRetry(retry + 1)}>Thử lại</Button>} />
    : <FeedbackState state="loading" title="Cửa hàng của tôi" message="Đang tải cửa hàng…" />;

  return <>
    <h1>Cửa hàng của tôi</h1>
    {!!portfolio.stores.length && <section className="hs-studio__portfolio">
      <h2>Danh sách cửa hàng</h2>
      {portfolio.stores.map((store) => <article key={store.storeId}>
        <div><strong>{store.name}</strong><p>{roleLabel(store.role)} · /s/{store.slug}</p></div>
        {store.status !== "active" ? <span>Tạm ngưng</span> : store.role === "STORE_OWNER"
          && <Link aria-label={"Mở bản nháp " + store.name} to={"/studio/" + store.storeId}>Mở bản nháp</Link>}
        {/* The back office signs in on its own and is another page load. */}
        <a aria-label={"Quản lý bán hàng " + store.name} href={store.slug === "happyshop" ? "/admin" : `/stores/${store.storeId}/admin`}>Quản lý bán hàng</a>
      </article>)}
    </section>}
    <div className="hs-studio__grid">
      <section className="studio-intake">
        <h2>Trợ lý thiết kế</h2>
        <p>Chọn một ví dụ hoặc mô tả shop của bạn. Trợ lý gợi ý mẫu có sẵn ngay trên thiết bị.</p>
        <fieldset disabled={busy}>
          <div className="studio-intake__examples">
            {portfolio.industries.map(({ code, label }) => <button type="button" key={code}
              aria-pressed={brief === examples[code as Solution]}
              onClick={() => suggest(examples[code as Solution])}>{label}</button>)}
          </div>
          <label>Mô tả cửa hàng
            <textarea rows={3} maxLength={2000} value={brief} placeholder="Tôi bán bàn ghế cho căn hộ nhỏ, thích nền kem…"
              onChange={(event) => { setBrief(event.target.value); setGuide(false); setHint(""); }} />
          </label>
          <Button variant="secondary" disabled={!brief.trim()} onClick={() => suggest(brief)}>Gợi ý từ mô tả</Button>
          {hint && <p role="status">{hint}</p>}
        </fieldset>
      </section>
      <form onSubmit={submit}>
        <h2>{guide ? "Kiểm tra thông tin" : "Tạo cửa hàng"}</h2>
        {!guide && <p>Bạn có thể tự điền thông tin và chỉnh trang sau khi tạo.</p>}
        <fieldset disabled={busy}>
          <label>Tên cửa hàng<input required minLength={2} maxLength={100} value={name}
            onChange={(event) => setName(event.target.value)} placeholder="Góc Phố" /></label>
          <label>Địa chỉ dự kiến<input required minLength={3} maxLength={48} value={slug}
            onChange={(event) => setCustomSlug(event.target.value.toLowerCase())}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="goc-pho" /></label>
          <label>Giải pháp<select required value={industry} onChange={(event) => {
            setIndustry(event.target.value);
            if (guide) setHint("Sẽ dùng giải pháp bạn chọn.");
          }}>
            <option value="">Chọn giải pháp</option>
            {portfolio.industries.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
          </select></label>
          {industry && <p>{portfolio.industries.find((item) => item.code === industry)?.categories.join(" · ")}</p>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <Button type="submit" loading={busy}>{guide ? "Tạo bản nháp và xem 3 phương án" : "Tạo bản nháp"}</Button>
      </form>
    </div>
  </>;
}
