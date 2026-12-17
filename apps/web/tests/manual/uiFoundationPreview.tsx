import React from "react";
import ReactDOM from "react-dom/client";
import { FiHeart, FiShoppingBag, FiTrash2 } from "react-icons/fi";

import "bootstrap/dist/css/bootstrap.min.css";
import "../../src/styles/index.scss";
import {
  Button,
  FeedbackState,
  IconButton,
  StatusBadge,
  Surface,
  Tooltip,
} from "../../src/components/ui";
import "./uiFoundationPreview.scss";

function UiFoundationPreview() {
  return (
    <main className="hs-preview">
      <header className="hs-preview__header">
        <div>
          <p className="hs-preview__eyebrow">HappyShop design system</p>
          <h1>Modern luxury, built for real commerce.</h1>
          <p className="hs-preview__intro">
            Primitive foundation cho storefront thời trang và dashboard vận hành.
          </p>
        </div>
        <StatusBadge status="success">Foundation ready</StatusBadge>
      </header>

      <section aria-labelledby="actions-title" className="hs-preview__section">
        <h2 id="actions-title">Actions</h2>
        <div className="hs-preview__row">
          <Button>Mua ngay</Button>
          <Button variant="secondary">Xem bộ sưu tập</Button>
          <Button variant="ghost">Lưu để xem sau</Button>
          <Button variant="danger">Xóa</Button>
          <Button loading>Đang lưu</Button>
        </div>
        <div className="hs-preview__row">
          <Tooltip content="Mở giỏ hàng" delayDuration={0}>
            <IconButton label="Mở giỏ hàng">
              <FiShoppingBag />
            </IconButton>
          </Tooltip>
          <IconButton label="Thêm vào yêu thích">
            <FiHeart />
          </IconButton>
          <IconButton disabled label="Không thể xóa">
            <FiTrash2 />
          </IconButton>
        </div>
      </section>

      <section aria-labelledby="surfaces-title" className="hs-preview__section">
        <h2 id="surfaces-title">Surfaces & status</h2>
        <div className="hs-preview__grid">
          <Surface as="article" className="hs-preview__card">
            <p className="hs-preview__eyebrow">New arrival</p>
            <h3>Áo sơ mi Oxford</h3>
            <p>Form hiện đại, chất liệu thoáng và phù hợp phong cách tối giản.</p>
            <StatusBadge status="info">Mới</StatusBadge>
          </Surface>
          <Surface as="article" className="hs-preview__card" elevation="raised">
            <p className="hs-preview__eyebrow">Inventory</p>
            <h3>Quần jean Slim Fit</h3>
            <p>24 biến thể đang sẵn sàng cho storefront và điểm bán.</p>
            <div className="hs-preview__row">
              <StatusBadge status="success">Còn hàng</StatusBadge>
              <StatusBadge status="warning">Sắp hết</StatusBadge>
              <StatusBadge status="danger">Cần xử lý</StatusBadge>
            </div>
          </Surface>
        </div>
      </section>

      <section aria-labelledby="feedback-title" className="hs-preview__section">
        <h2 id="feedback-title">Feedback states</h2>
        <div className="hs-preview__grid hs-preview__grid--feedback">
          <FeedbackState
            message="Sản phẩm sẽ xuất hiện ngay sau khi tải xong."
            state="loading"
            title="Đang tải sản phẩm"
          />
          <FeedbackState
            action={<Button variant="secondary">Đổi bộ lọc</Button>}
            message="Hãy thử một danh mục hoặc khoảng giá khác."
            state="empty"
            title="Chưa có kết quả"
          />
          <FeedbackState
            action={<Button>Thử lại</Button>}
            message="Không thể kết nối tới máy chủ."
            state="error"
            title="Tải dữ liệu thất bại"
          />
        </div>
      </section>
    </main>
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("UI foundation preview root was not found");

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <UiFoundationPreview />
  </React.StrictMode>,
);
