import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { FaBoxOpen, FaLayerGroup, FaWarehouse } from "react-icons/fa";

import {
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { StockDialog } from "../../components/ManageProducts/StockDialog";
import { Button, StatusBadge, Surface } from "../../components/ui";
import { canChangeStock } from "../../config/adminRoles";
import { formatV2Money } from "../../services/database-v2.contract";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchBranches } from "../../store/slices/branchSlice";
import { fetchInventoryByBranch } from "../../store/slices/inventorySlice";
import "./InventoryOperations.scss";

type UnknownRecord = Record<string, unknown>;

export type InventoryRow = {
  description: string;
  imageUrl: string;
  price: unknown;
  productId: string;
  productName: string;
  sizeName: string;
  stock: number;
  reservedStock: number;
  availableStock: number;
  variantId: string;
  variantKey: string;
};

const asRecord = (value: unknown): UnknownRecord | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as UnknownRecord : null;

const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : fallback;

const parseImageUrl = (value: unknown): string => {
  let images: unknown = value;
  try {
    while (typeof images === "string" && (images.trim().startsWith("[") || images.trim().startsWith("\""))) {
      images = JSON.parse(images);
    }
  } catch {
    images = typeof value === "string" ? value.split(",") : [];
  }
  const first = Array.isArray(images) ? images[0] : images;
  const candidate = asRecord(first)?.url ?? first;
  if (typeof candidate !== "string") return "";
  const url = candidate.trim();
  return /^https?:\/\//i.test(url) || url.startsWith("/") ? url : "";
};

const parseDescription = (value: unknown): string => {
  if (!value) return "Chưa có mô tả";
  if (Array.isArray(value)) {
    return value.map((item) => {
      const record = asRecord(item);
      return record ? text(record.content || record.title) : text(item);
    }).filter(Boolean).join(" · ") || "Chưa có mô tả";
  }
  if (typeof value !== "string") return "Chưa có mô tả";
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed !== value) return parseDescription(parsed);
  } catch {
    return value.trim() || "Chưa có mô tả";
  }
  return value.trim() || "Chưa có mô tả";
};

export const mapInventoryRows = (items: readonly unknown[]): InventoryRow[] =>
  items.flatMap((item, productIndex) => {
    const product = asRecord(item);
    if (!product) return [];
    const productId = text(product.id, `product-${productIndex}`);
    const sizes = Array.isArray(product.sizes) && product.sizes.length > 0
      ? product.sizes
      : [{ sizeName: "—", stock: product.stock }];
    return sizes.map((sizeValue, sizeIndex) => {
      const size = asRecord(sizeValue) ?? {};
      const nestedSize = asRecord(size.size);
      const inventories = Array.isArray(size.inventories) ? size.inventories : [];
      const firstInventory = asRecord(inventories[0]);
      const numericStock = Number(size.stock ?? firstInventory?.stock ?? 0);
      return {
        description: parseDescription(product.description),
        imageUrl: parseImageUrl(product.images),
        price: product.price,
        productId,
        productName: text(product.name, "Sản phẩm chưa đặt tên"),
        sizeName: text(size.sizeName ?? size.name ?? nestedSize?.name, "—"),
        stock: Number.isFinite(numericStock) ? numericStock : 0,
        reservedStock: Number(size.reserved ?? 0),
        availableStock: Number(size.available ?? numericStock),
        variantId: text(size.productSizeId),
        variantKey: `${productId}-${text(size.productSizeId ?? size.sizeId ?? size.id, String(sizeIndex))}`,
      };
    });
  });

export const filterInventoryRows = (rows: readonly InventoryRow[], search: string): InventoryRow[] => {
  const term = search.trim().toLocaleLowerCase("vi");
  if (!term) return [...rows];
  return rows.filter((row) =>
    [row.productId, row.productName, row.sizeName, row.description]
      .some((value) => value.toLocaleLowerCase("vi").includes(term)),
  );
};

const InventoryPage = () => {
  const dispatch = useAppDispatch();
  const { adminInfo } = useAppSelector((state) => state.admin);
  const { branches } = useAppSelector((state) => state.branch);
  const { items, status, error } = useAppSelector((state) => state.inventory);
  const scopedBranchId = adminInfo?.branchId ?? null;
  const [selectedBranchId, setSelectedBranchId] = useState(scopedBranchId ?? "");
  const [search, setSearch] = useState("");
  const [changing, setChanging] = useState<InventoryRow | null>(null);
  const mayChange = canChangeStock(adminInfo?.role ?? "");

  useEffect(() => {
    if (scopedBranchId) setSelectedBranchId(scopedBranchId);
    else void dispatch(fetchBranches());
  }, [dispatch, scopedBranchId]);

  useEffect(() => {
    if (selectedBranchId) void dispatch(fetchInventoryByBranch(selectedBranchId));
  }, [dispatch, selectedBranchId]);

  const allRows = useMemo(() => mapInventoryRows(items), [items]);
  const rows = useMemo(() => filterInventoryRows(allRows, search), [allRows, search]);
  const totalStock = useMemo(() => allRows.reduce((sum, row) => sum + row.availableStock, 0), [allRows]);
  const branchOptions = useMemo(() => [
    { label: "Chọn chi nhánh", value: "" },
    ...branches.map((branch) => ({ label: `${branch.code} · ${branch.name}`, value: branch.id })),
  ], [branches]);

  const handleBranchChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setSelectedBranchId(event.target.value);
  };

  return (
    <section className="hs-inventory-page">
      <AdminPageHeader
        description="Theo dõi số lượng khả dụng của từng SKU theo chi nhánh bạn được cấp quyền."
        eyebrow="Vận hành kho"
        title="Quản lý tồn kho"
      />

      <AdminToolbar
        onClear={() => setSearch("")}
        onSearchChange={setSearch}
        resultCount={rows.length}
        searchPlaceholder="Sản phẩm, mã hoặc phân loại"
        searchValue={search}
      >
        {!scopedBranchId && (
          <AdminFormField
            label="Chi nhánh"
            name="branchId"
            onChange={handleBranchChange}
            options={branchOptions}
            type="select"
            value={selectedBranchId}
          />
        )}
      </AdminToolbar>

      {selectedBranchId && (
        <div className="hs-inventory-page__metrics">
          <Surface><FaLayerGroup aria-hidden="true" /><div><span>Số SKU</span><strong>{allRows.length}</strong></div></Surface>
          <Surface><FaBoxOpen aria-hidden="true" /><div><span>Tổng tồn khả dụng</span><strong>{totalStock}</strong></div></Surface>
        </div>
      )}

      {!selectedBranchId ? (
        <Surface className="hs-inventory-page__scope" role="status">
          <FaWarehouse aria-hidden="true" />
          <div><h2>Chọn chi nhánh để xem tồn kho</h2><p>Tài khoản quản trị toàn hệ thống cần chọn phạm vi dữ liệu trước khi tải.</p></div>
        </Surface>
      ) : (
        <DataTableShell
          caption="Tồn kho theo SKU"
          empty={rows.length === 0}
          emptyMessage={search ? "Không có sản phẩm khớp từ khóa." : "Chi nhánh chưa có dữ liệu tồn kho."}
          error={error}
          loading={status === "loading"}
          onRetry={() => void dispatch(fetchInventoryByBranch(selectedBranchId))}
        >
          <thead><tr><th scope="col">Sản phẩm</th><th scope="col">Mô tả</th><th scope="col">Giá</th><th scope="col">Phân loại</th><th scope="col">Tồn thực tế</th><th scope="col">Đang giữ</th><th scope="col">Có thể bán</th>{mayChange && <th scope="col"><span className="visually-hidden">Thao tác</span></th>}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.variantKey}>
                <td><div className="hs-inventory-page__product">{row.imageUrl ? <img alt="" src={row.imageUrl} /> : <span aria-hidden="true"><FaBoxOpen /></span>}<div><strong>{row.productName}</strong><small>Mã: {row.productId}</small></div></div></td>
                <td className="hs-inventory-page__description">{row.description}</td>
                <td>{formatV2Money(row.price) ? `${formatV2Money(row.price)} ₫` : "—"}</td>
                <td><strong>{row.sizeName}</strong></td>
                <td>{row.stock}</td><td>{row.reservedStock}</td><td><StatusBadge status={row.availableStock === 0 ? "danger" : row.availableStock <= 5 ? "warning" : "success"}>{`${row.availableStock} sản phẩm`}</StatusBadge></td>
                {mayChange && <td>{row.variantId && <Button aria-label={`Sửa tồn ${row.productName} ${row.sizeName}`} onClick={() => setChanging(row)} size="sm" variant="secondary">Sửa tồn</Button>}</td>}
              </tr>
            ))}
          </tbody>
        </DataTableShell>
      )}
      {changing && <StockDialog branchId={selectedBranchId} onClose={() => setChanging(null)} title={`${changing.productName} · ${changing.sizeName}`} variantId={changing.variantId}
        onDone={() => { setChanging(null); void dispatch(fetchInventoryByBranch(selectedBranchId)); }} />}
    </section>
  );
};

export default InventoryPage;
