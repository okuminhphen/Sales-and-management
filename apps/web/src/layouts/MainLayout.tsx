import type { ReactNode } from "react";
import Nav from "../components/Navigation/Nav";
import Footer from "../components/Footer/Footer";
import "./MainLayout.scss";

interface MainLayoutProps {
  children: ReactNode;
}

const MainLayout = ({ children }: MainLayoutProps) => {
  return (
    <div className="hs-store-shell">
      <a className="hs-store-shell__skip-link" href="#main-content">
        Bỏ qua đến nội dung chính
      </a>
      <header className="app-header hs-store-shell__header">
        <p className="hs-store-shell__announcement">
          Đặt hàng trực tuyến · Nhận tại cửa hàng
        </p>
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
