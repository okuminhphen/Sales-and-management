import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getFavorites, setLikeAPI, type FavoriteProduct } from "../../services/behaviorService";
import { useAppSelector } from "../../store/hooks";
import ProductCard from "../../components/storefront/ProductCard/ProductCard";
import { Button, FeedbackState } from "../../components/ui";
import "./FavoritesPage.scss";

const FavoritesList = () => {
  const [items, setItems] = useState<FavoriteProduct[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState("");
  const active = useRef(false); const busy = useRef(false); const failedPage = useRef(1);
  const load = async (next: number) => {
    if (busy.current) return; busy.current = true; failedPage.current = next; setStatus("loading");
    try {
      const result = await getFavorites(next);
      if (!active.current) return;
      setItems(current => next === 1 ? result.items : [...new Map([...current, ...result.items].map(item => [item.id, item])).values()]);
      setPage(next); setTotalPages(result.pagination.totalPages); setStatus("ready");
    } catch { if (active.current) setStatus("error"); }
    finally { busy.current = false; }
  };
  useEffect(() => { active.current = true; void load(1); return () => { active.current = false; }; }, []);
  const remove = async (id: string) => {
    if (busy.current) return; busy.current = true; setRemoving(id); setRemoveError("");
    try {
      const response = await setLikeAPI(id, false);
      if (Number(response.data?.EC) !== 0 || response.data.DT !== false) throw new Error("Not acknowledged");
      if (active.current) { setItems(current => current.filter(item => item.id !== id)); setPage(0); }
      busy.current = false;
      // Restart pagination because removing an earlier row changes offset boundaries.
      if (active.current) await load(1);
    } catch { if (active.current) setRemoveError("Chưa xác nhận được việc bỏ thích. Bạn có thể thử lại an toàn hoặc tải lại danh sách."); }
    finally { busy.current = false; if (active.current) setRemoving(null); }
  };
  return <section className="hs-favorites"><h1>Sản phẩm yêu thích</h1>
    {removeError && <p role="alert">{removeError}</p>}
    <Button disabled={status === "loading" || Boolean(removing)} onClick={() => void load(1)} variant="secondary">Làm mới yêu thích</Button>
    <div className="hs-favorites__grid">{items.map(item => <article key={item.id}><ProductCard product={item} /><Button disabled={Boolean(removing) || status === "loading"} loading={removing === item.id} onClick={() => void remove(item.id)} variant="secondary">Bỏ thích {item.name}</Button></article>)}</div>
    {status === "loading" && <FeedbackState state="loading" title="Đang tải yêu thích" message="Vui lòng đợi trong giây lát." />}
    {status === "error" && <FeedbackState state="error" title="Không thể tải yêu thích" message="Danh sách đã tải được giữ lại." action={<Button onClick={() => void load(failedPage.current)}>Thử lại yêu thích</Button>} />}
    {status === "ready" && items.length === 0 && <FeedbackState state="empty" title="Chưa có sản phẩm yêu thích" message="Bấm trái tim tại chi tiết để lưu sản phẩm." action={<Link to="/products">Khám phá sản phẩm</Link>} />}
    {status === "ready" && page < totalPages && <Button disabled={Boolean(removing)} onClick={() => void load(page + 1)}>Xem thêm yêu thích</Button>}
  </section>;
};
export default function FavoritesPage() {
  const userId = useAppSelector(state => state.user.currentUser?.userId);
  return <FavoritesList key={userId} />;
}
