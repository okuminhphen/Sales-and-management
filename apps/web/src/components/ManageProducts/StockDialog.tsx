import { useEffect, useId, useRef, useState } from "react";
import { getAllBranches } from "../../services/branchService";
import { productProblem, storeProducts, type StockChange } from "../../services/storeProductService";
import { AdminDialog, AdminFormField } from "../admin/AdminOperations";
import { Button } from "../ui";
import "./Products.scss";

const directions = { in: { label: "Nhập thêm", reason: "Nhập hàng" }, out: { label: "Giảm bớt", reason: "Kiểm kê" } };
type Direction = keyof typeof directions;
type Props = {
  variantId: string; title: string;
  /** Set when the person works at one branch, or already chose one. */
  branchId?: string;
  onClose: () => void; onDone: () => void;
};

/** Corrects the stock of one SKU at one branch. */
export function StockDialog({ variantId, title, branchId, onClose, onDone }: Props) {
  const [branches, setBranches] = useState<{ value: string; label: string }[]>();
  const [branch, setBranch] = useState(branchId ?? "");
  const [direction, setDirection] = useState<Direction>("in");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [problem, setProblem] = useState<"branch" | "quantity">();
  const [busy, setBusy] = useState(false);
  const sent = useRef<{ content: string; key: string }>(undefined);
  const group = useId();
  const lock = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    if (branchId) return;
    let current = true;
    getAllBranches().then(({ data }) => {
      if (!current) return;
      const found = data.DT.map(({ id, code, name }) => ({ value: id, label: `${code} · ${name}` }));
      setBranches(found);
      if (found.length === 1) setBranch(found[0].value);
    }).catch(() => { if (current) setFailure("Không tải được danh sách chi nhánh. Đóng hộp thoại rồi thử lại."); });
    return () => { current = false; };
  }, [branchId]);

  const save = async () => {
    if (lock.current) return;
    const count = /^\d{1,7}$/.test(quantity.trim()) ? Number(quantity) : 0;
    const wrong = !branch ? "branch" : count < 1 || count > 1_000_000 ? "quantity" : undefined;
    setProblem(wrong); setFailure(undefined);
    if (wrong) return;
    const change: StockChange = { branchId: branch, variantId, quantityDelta: direction === "in" ? count : -count, reason: (reason ?? directions[direction].reason).trim() || directions[direction].reason };
    // The same change keeps its key, so sending it again after a lost answer never counts twice.
    const content = JSON.stringify(change);
    if (sent.current?.content !== content) sent.current = { content, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    try {
      await storeProducts.changeStock(change, sent.current.key);
      lock.current = false;
      if (alive.current) onDone();
    } catch (cause) {
      lock.current = false;
      if (!alive.current) return;
      const { message, sure } = productProblem(cause);
      if (sure) sent.current = undefined;
      setFailure(sure ? message : "Chưa rõ đã ghi nhận hay chưa. Bấm Ghi nhận lần nữa, cùng một lần nhập chỉ được tính một lần.");
      setBusy(false);
    }
  };

  return (
    <AdminDialog description={title} onClose={() => { if (!busy) onClose(); }} open title="Sửa tồn kho"
      footer={<><Button disabled={busy} onClick={onClose} variant="secondary">Đóng</Button><Button form={`${group}-form`} loading={busy} type="submit">Ghi nhận</Button></>}>
      <form className="hs-product-form__fields" id={`${group}-form`} noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {!branchId && <AdminFormField disabled={busy} error={problem === "branch" ? "Chọn chi nhánh." : undefined} label="Chi nhánh" name="branch"
          onChange={(event) => setBranch(event.target.value)} options={[{ value: "", label: branches ? "Chọn chi nhánh" : "Đang tải…" }, ...branches ?? []]} type="select" value={branch} />}
        <fieldset className="hs-product-form__direction" disabled={busy}>
          <legend>Thay đổi</legend>
          {(Object.keys(directions) as Direction[]).map((one) => <label key={one}>
            <input checked={direction === one} name={group} onChange={() => setDirection(one)} type="radio" />{directions[one].label}</label>)}
        </fieldset>
        <AdminFormField disabled={busy} error={problem === "quantity" ? "Nhập số nguyên từ 1 đến 1.000.000." : undefined} label="Số lượng" name="quantity"
          onChange={(event) => setQuantity(event.target.value)} type="number" value={quantity} />
        <AdminFormField disabled={busy} label="Lý do" name="reason" onChange={(event) => setReason(event.target.value)} value={reason ?? directions[direction].reason} />
      </form>
      {failure && <p className="hs-product-form__failure" role="alert">{failure}</p>}
    </AdminDialog>
  );
}
