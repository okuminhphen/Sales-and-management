import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { StorefrontPage } from "../../services/storefrontPage";
import { usePhotos } from "./ShopPhotos";
import { previewOf } from "./pageEditing";

const wide = 1280;

type Props = { storeId: string; page: StorefrontPage; /** Shows this saved page and ignores what is being edited. */ revisionId?: string };

/** The storefront itself, in a frame, so what the owner sees is what customers will get. */
export function PreviewFrame({ storeId, page, revisionId }: Props) {
  const [phone, setPhone] = useState(false);
  const [scale, setScale] = useState(1);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const photos = usePhotos()?.photos;
  const latest = useRef(page);
  const images = Object.fromEntries(page.home.flatMap(block => {
    if (block.type !== "hero" && block.type !== "story") return [];
    const photo = photos?.find(item => item.id === block.imageAssetId);
    return photo ? [[photo.id, photo.url]] : [];
  }));
  latest.current = Object.keys(images).length ? { ...page, images: { ...page.images, ...images } } : page;
  const send = () => frame.current?.contentWindow?.postMessage({ type: "preview:page", page: previewOf(latest.current) }, window.location.origin);

  useLayoutEffect(() => {
    if (revisionId) return;
    const answer = ({ origin, source, data }: MessageEvent<{ type?: unknown } | null>) => {
      if (origin === window.location.origin && source === frame.current?.contentWindow && data?.type === "preview:ready") send();
    };
    window.addEventListener("message", answer);
    return () => window.removeEventListener("message", answer);
  }, [revisionId]);
  useEffect(() => {
    if (revisionId) return;
    // Waits for a pause in the typing, because every change draws the whole page again.
    const pause = window.setTimeout(send, 250);
    return () => window.clearTimeout(pause);
  }, [page, revisionId, photos]);
  // A desktop page keeps its real width and is made smaller, so its own rules for wide screens apply.
  useLayoutEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([{ contentRect }]) => { if (contentRect.width > 0) setScale(Math.min(1, contentRect.width / wide)); });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  return <section aria-label="Xem trước cửa hàng" className="studio-preview" id="studio-sample" tabIndex={-1}>
    <div className="studio-preview__bar">
      <strong>Xem trước</strong>
      <div aria-label="Khổ màn hình" role="group">
        <button aria-pressed={!phone} onClick={() => setPhone(false)} type="button">Máy tính</button>
        <button aria-pressed={phone} onClick={() => setPhone(true)} type="button">Điện thoại</button>
      </div>
    </div>
    <div className="studio-preview__box" data-phone={phone} ref={box}>
      <iframe key={revisionId ?? "draft"} ref={frame} title="Trang cửa hàng xem thử"
        src={`/stores/${encodeURIComponent(storeId)}/preview${revisionId ? `?revision=${encodeURIComponent(revisionId)}` : ""}`}
        style={phone ? undefined : { width: wide, transform: `scale(${scale})`, height: `${100 / scale}%` }} />
    </div>
    <p>Đây là trang thật. Khi cửa hàng chưa có sản phẩm, trang dùng hàng minh họa và không ai đặt được.</p>
    <a className="studio-jump" href="#studio-adjust">↑ Trở lại chỉnh sửa</a>
  </section>;
}
