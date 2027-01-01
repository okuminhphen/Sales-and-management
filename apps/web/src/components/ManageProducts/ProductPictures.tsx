import { useEffect, useId, useState, type ChangeEvent } from "react";
import { Button } from "../ui";

const MAX_PICTURES = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Chosen pictures are sent after the product is saved, and take the place of the current ones. */
export function ProductPictures({ current, files, name, onChoose }: { current: readonly { url: string }[]; files: readonly File[]; name: string; onChoose: (files: File[]) => void }) {
  const id = useId();
  const [previews, setPreviews] = useState<string[]>([]);
  const [refusal, setRefusal] = useState<string>();
  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL?.(file) ?? "");
    setPreviews(urls);
    return () => urls.forEach((url) => { if (url) URL.revokeObjectURL(url); });
  }, [files]);
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...event.target.files ?? []];
    const wrong = chosen.length > MAX_PICTURES ? `Mỗi sản phẩm có tối đa ${MAX_PICTURES} ảnh.`
      : chosen.some(({ type, size }) => !TYPES.includes(type) || size <= 0 || size > MAX_BYTES) ? "Chỉ nhận ảnh JPG, PNG hoặc WebP, mỗi ảnh tối đa 5 MB." : undefined;
    setRefusal(wrong);
    if (!wrong && chosen.length > 0) onChoose(chosen);
    // Choosing the same files again must be noticed too.
    event.target.value = "";
  };
  const shown = files.length > 0 ? previews : current.map(({ url }) => url);
  return (
    <section aria-labelledby={`${id}-title`} className="hs-product-form__section">
      <h2 id={`${id}-title`}>Ảnh</h2>
      {shown.length > 0 && <ul className="hs-product-form__pictures">{shown.map((url, index) => <li key={url || index}><img width="128" height="128" loading="lazy" alt={`${name || "Sản phẩm"}, ảnh ${index + 1}`} src={url || undefined} /></li>)}</ul>}
      <div className="hs-admin-form-field">
        <label htmlFor={id}>{current.length > 0 ? "Chọn ảnh mới thay cho tất cả ảnh hiện tại" : `Chọn ảnh, tối đa ${MAX_PICTURES}`}</label>
        <input accept={TYPES.join(",")} aria-describedby={refusal ? `${id}-error` : undefined} aria-invalid={refusal ? true : undefined} id={id} multiple onChange={choose} type="file" />
        {refusal && <p className="hs-admin-form-field__error" id={`${id}-error`} role="alert">{refusal}</p>}
      </div>
      {files.length > 0 && <p>{files.length} ảnh mới sẽ được tải lên khi bạn lưu. <Button onClick={() => onChoose([])} size="sm" variant="ghost">Bỏ ảnh mới</Button></p>}
    </section>
  );
}
