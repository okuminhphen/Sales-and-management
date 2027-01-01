import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useShop } from "../providers/ShopProvider";
import { recordVisit } from "../services/visitService";
import Nav from "../components/Navigation/Nav";
import Footer from "../components/Footer/Footer";
import { Eye, Truck } from "lucide-react";
import "./MainLayout.scss";

interface MainLayoutProps {
  children: ReactNode;
  trackVisit?: boolean;
}

const MainLayout = ({ children, trackVisit = true }: MainLayoutProps) => {
  const { preview, samples, closed } = useShop();
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!trackVisit || preview || samples || closed) return;
    recordVisit("visit");
  }, [trackVisit, preview, samples, closed]);
  useLayoutEffect(() => {
    const element = header.current;
    if (!element) return;
    const measure = () => element.parentElement?.style.setProperty("--hs-sticky-top", element.offsetHeight + "px");
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="hs-store-shell">
      <a className="hs-store-shell__skip-link" href="#main-content">
        Bỏ qua đến nội dung chính
      </a>
      <header ref={header} className="app-header hs-store-shell__header">
        <div className="hs-store-shell__announcement">
          <div className="hs-store-shell__announcement-inner">
            <span>
              {preview || samples ? <Eye aria-hidden="true" size={14} /> : <Truck aria-hidden="true" size={14} />}
              {samples ? "Xem thử · Hàng minh họa, không phải hàng của bạn" : preview ? "Xem thử · Khách chưa thấy trang này và chưa thể đặt hàng" : "Đặt hàng trực tuyến · Nhận tại cửa hàng"}
            </span>
          </div>
        </div>
        <Nav />
      </header>
      <main
        className="app-container hs-store-shell__main"
        id="main-content"
        tabIndex={-1}
      >
        {children}
      </main>
      <footer className="app-footer hs-store-shell__footer">
        <Footer />
      </footer>
    </div>
  );
};

export default MainLayout;
