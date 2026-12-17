import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaArrowLeft, FaPlus, FaTrash } from "react-icons/fa";

import type { AdminTab } from "../../components/AdminShell/adminNavigation";
import { AdminFormField, AdminPageHeader } from "../../components/admin/AdminOperations";
import { Button, Surface } from "../../components/ui";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchBranches } from "../../store/slices/branchSlice";
import { fetchInventoryByBranch } from "../../store/slices/inventorySlice";
import { createStockRequestThunk } from "../../store/slices/stockRequestSlice";
import type { CreateStockRequestInput } from "../../types/inventory";
import "../StockOperations.scss";

type StockRequestCreatePageProps = { setActiveTab: (tab: AdminTab) => void };
type FormItem = { note: string; productSizeId: string; quantity: string };
type InventoryVariant = { id: string; label: string; stock: number };

const EMPTY_ITEM: FormItem = { note: "", productSizeId: "", quantity: "1" };

export const buildStockRequestPayload = (fromBranchId: string, toBranchId: string, items: readonly FormItem[]): CreateStockRequestInput => ({
  fromBranchId,
  toBranchId,
  items: items.filter((item) => item.productSizeId && Number.isSafeInteger(Number(item.quantity)) && Number(item.quantity) > 0).map((item) => ({ productSizeId: item.productSizeId, quantity: Number(item.quantity), note: item.note.trim() || null })),
});

export const mapInventoryVariants = (items: readonly unknown[]): InventoryVariant[] => items.flatMap((value) => {
  if (typeof value !== "object" || value === null) return [];
  const product = value as Record<string, unknown>;
  const sizes = Array.isArray(product.sizes) ? product.sizes : [];
  return sizes.map((sizeValue) => {
    if (typeof sizeValue !== "object" || sizeValue === null) return null;
    const size = sizeValue as Record<string, unknown>;
    const nested = typeof size.size === "object" && size.size !== null ? size.size as Record<string, unknown> : null;
    const id = typeof size.productSizeId === "string" ? size.productSizeId : typeof size.id === "string" ? size.id : "";
    if (!id) return null;
    const productName = typeof product.name === "string" ? product.name : "Sản phẩm";
    const sizeName = typeof size.sizeName === "string" ? size.sizeName : typeof size.name === "string" ? size.name : typeof nested?.name === "string" ? nested.name : "—";
    const inventories = Array.isArray(size.inventories) ? size.inventories : [];
    const inventory = typeof inventories[0] === "object" && inventories[0] !== null ? inventories[0] as Record<string, unknown> : null;
    const stock = Number(size.stock ?? inventory?.stock ?? 0);
    return { id, label: `${productName} · ${sizeName}`, stock: Number.isFinite(stock) ? stock : 0 };
  }).filter((item): item is InventoryVariant => item !== null);
});

const StockRequestCreatePage = ({ setActiveTab }: StockRequestCreatePageProps) => {
  const dispatch = useAppDispatch();
  const { branches } = useAppSelector((state) => state.branch);
  const { items: inventoryItems, status: inventoryStatus } = useAppSelector((state) => state.inventory);
  const { adminInfo } = useAppSelector((state) => state.admin);
  const { loading } = useAppSelector((state) => state.stockRequest);
  const branchId = adminInfo?.branchId ?? "";
  const [toBranchId, setToBranchId] = useState("");
  const [items, setItems] = useState<FormItem[]>([EMPTY_ITEM]);
  const [formError, setFormError] = useState<string | null>(null);
  const submitBusy = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  useEffect(() => {
    void dispatch(fetchBranches());
    if (branchId) void dispatch(fetchInventoryByBranch(branchId));
  }, [branchId, dispatch]);

  const centralBranches = useMemo(() => branches.filter((branch) => branch.type === "central" && branch.id !== branchId), [branchId, branches]);
  const variants = useMemo(() => mapInventoryVariants(inventoryItems), [inventoryItems]);
  const currentBranch = branches.find((branch) => branch.id === branchId);

  const updateItem = (index: number, field: keyof FormItem, value: string) => {
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item));
    setFormError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitBusy.current) return;
    if (!branchId) {
      setFormError("Tài khoản hiện tại không có phạm vi chi nhánh.");
      return;
    }
    if (!centralBranches.some((branch) => branch.id === toBranchId)) {
      setFormError("Vui lòng chọn một kho tổng hợp lệ.");
      return;
    }
    const payload = buildStockRequestPayload(branchId, toBranchId, items);
    if (payload.items.length === 0 || payload.items.length > 100 || payload.items.length !== items.length || payload.items.some(item => item.quantity > 2_147_483_647 || (item.note?.length ?? 0) > 500)) {
      setFormError("Mỗi dòng cần có sản phẩm và số lượng nguyên lớn hơn 0.");
      return;
    }
    if (new Set(payload.items.map((item) => item.productSizeId)).size !== payload.items.length) {
      setFormError("Không thể thêm trùng một biến thể sản phẩm.");
      return;
    }
    submitBusy.current = true; setSubmitting(true);
    try {
      await dispatch(createStockRequestThunk(payload)).unwrap();
      if (active.current) setActiveTab("stock-request");
    } catch (createError) {
      if (active.current) setFormError(typeof createError === "string" ? createError : "Không thể tạo yêu cầu tồn kho.");
    } finally {
      submitBusy.current = false; if (active.current) setSubmitting(false);
    }
  };

  const handleBranch = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setToBranchId(event.target.value);
    setFormError(null);
  };

  return (
    <section className="hs-stock-operation">
      <AdminPageHeader action={<Button onClick={() => setActiveTab("stock-request")} variant="secondary"><FaArrowLeft /> Quay lại</Button>} description="Chọn kho tổng và các biến thể cần bổ sung cho chi nhánh hiện tại." eyebrow="Vận hành kho" title="Tạo yêu cầu tồn kho" />
      <Surface className="hs-stock-operation__form-card">
        <form className="hs-stock-operation__form" onSubmit={submit}>
          {formError && <div className="hs-stock-operation__error" role="alert">{formError}</div>}
          <div className="hs-stock-operation__scope"><div><span>Chi nhánh yêu cầu</span><strong>{currentBranch?.name ?? (branchId ? `Chi nhánh #${branchId}` : "Không xác định")}</strong></div><div><span>Dữ liệu tồn kho</span><strong>{inventoryStatus === "loading" ? "Đang tải" : `${variants.length} biến thể`}</strong></div></div>
          <AdminFormField label="Kho tổng cung cấp" name="toBranchId" onChange={handleBranch} options={[{ label: "Chọn kho tổng", value: "" }, ...centralBranches.map((branch) => ({ label: `${branch.code} · ${branch.name}`, value: branch.id }))]} required type="select" value={toBranchId} />
          <fieldset className="hs-stock-operation__items"><legend>Sản phẩm yêu cầu</legend>{items.map((item, index) => <div className="hs-stock-operation__form-row" key={index}><AdminFormField label={`Biến thể ${index + 1}`} name={`productSizeId-${index}`} onChange={(event) => updateItem(index, "productSizeId", event.target.value)} options={[{ label: "Chọn sản phẩm · kích thước", value: "" }, ...variants.map((variant) => ({ label: `${variant.label} · tồn ${variant.stock}`, value: variant.id }))]} required type="select" value={item.productSizeId} /><AdminFormField label="Số lượng" name={`quantity-${index}`} onChange={(event) => updateItem(index, "quantity", event.target.value)} required value={item.quantity} /><AdminFormField label="Ghi chú" name={`note-${index}`} onChange={(event) => updateItem(index, "note", event.target.value)} value={item.note} /><Button aria-label={`Xóa dòng ${index + 1}`} disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} size="sm" variant="danger"><FaTrash /></Button></div>)}</fieldset>
          <div className="hs-stock-operation__form-actions"><Button onClick={() => setItems((current) => [...current, { ...EMPTY_ITEM }])} size="sm" variant="secondary"><FaPlus /> Thêm dòng</Button></div>
          <div className="hs-stock-operation__submit"><Button disabled={!branchId} loading={loading || submitting} type="submit">Gửi yêu cầu</Button></div>
        </form>
      </Surface>
    </section>
  );
};

export default StockRequestCreatePage;
