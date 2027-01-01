import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaEdit, FaPlus } from "react-icons/fa";

import type { AdminTab } from "../../components/AdminShell/adminNavigation";
import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { Button, StatusBadge } from "../../components/ui";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import {
  createBranchThunk,
  fetchBranches,
  updateBranchThunk,
} from "../../store/slices/branchSlice";
import type { BranchCreateInput, BranchDto, BranchUpdateInput } from "../../types/organization";
import "./BranchManager.scss";

export type BranchFormState = {
  address: string;
  code: string;
  email: string;
  name: string;
  phone: string;
  /** Whether customers collect their orders here. */
  pickup: "yes" | "no";
  type: BranchDto["type"];
};

type BranchFormErrors = Partial<Record<keyof BranchFormState, string>>;

type BranchManagerProps = {
  setActiveTab: (tab: AdminTab) => void;
  setSelectedBranchId: (id: string) => void;
};

const EMPTY_FORM: BranchFormState = {
  address: "",
  code: "",
  email: "",
  name: "",
  phone: "",
  pickup: "yes",
  type: "branch",
};

export const toBranchUpdateInput = (form: BranchFormState): BranchUpdateInput => ({
  address: form.address.trim(),
  email: form.email.trim() || null,
  name: form.name.trim(),
  phone: form.phone.trim() || null,
  pickupEnabled: form.pickup === "yes",
  type: form.type,
});

export const toBranchCreateInput = (form: BranchFormState): BranchCreateInput => ({
  code: form.code.trim(),
  ...toBranchUpdateInput(form),
});

export const validateBranchForm = (form: BranchFormState, isEditing: boolean): BranchFormErrors => {
  const errors: BranchFormErrors = {};
  if (!isEditing && !form.code.trim()) errors.code = "Vui lòng nhập mã chi nhánh";
  if (!form.name.trim()) errors.name = "Vui lòng nhập tên chi nhánh";
  if (!form.address.trim()) errors.address = "Vui lòng nhập địa chỉ";
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = "Email chưa đúng định dạng";
  return errors;
};

const branchToForm = (branch: BranchDto): BranchFormState => ({
  address: branch.address,
  code: branch.code,
  email: branch.email ?? "",
  name: branch.name,
  phone: branch.phone ?? "",
  pickup: branch.pickupEnabled ? "yes" : "no",
  type: branch.type,
});

const mutationMessage = (error: unknown): string => {
  if (typeof error === "string" && error.trim()) return error;
  if (error instanceof Error && error.message) return error.message;
  return "Không thể lưu chi nhánh. Hãy kiểm tra lại thông tin và thử lại.";
};

function BranchManager({ setSelectedBranchId, setActiveTab }: BranchManagerProps) {
  const dispatch = useAppDispatch();
  const { branches, error, loading } = useAppSelector((state) => state.branch);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<BranchFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<BranchFormErrors>({});
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [search, setSearch] = useState("");
  const saveLock = useRef(false);

  useEffect(() => {
    void dispatch(fetchBranches());
  }, [dispatch]);

  const filteredBranches = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    if (!term) return branches;
    return branches.filter((branch) =>
      [branch.code, branch.name, branch.address].some((value) => value.toLocaleLowerCase("vi").includes(term)),
    );
  }, [branches, search]);

  const openCreateDialog = () => {
    setEditId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setMutationError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (branch: BranchDto) => {
    setEditId(branch.id);
    setForm(branchToForm(branch));
    setFieldErrors({});
    setMutationError(null);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (!isSaving) setDialogOpen(false);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: value,
      // A new warehouse is usually closed to customers. A saved place keeps what was chosen for it.
      ...(name === "type" && editId === null && { pickup: value === "branch" ? "yes" : "no" }),
    }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
    setMutationError(null);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saveLock.current) return;
    const isEditing = editId !== null;
    const nextErrors = validateBranchForm(form, isEditing);
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    saveLock.current = true;
    setIsSaving(true);
    setMutationError(null);
    try {
      if (editId) {
        await dispatch(updateBranchThunk({ branchId: editId, branchData: toBranchUpdateInput(form) })).unwrap();
      } else {
        await dispatch(createBranchThunk(toBranchCreateInput(form))).unwrap();
      }
      setDialogOpen(false);
      await dispatch(fetchBranches());
    } catch (saveError) {
      setMutationError(mutationMessage(saveError));
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  const viewBranch = (id: string) => {
    setSelectedBranchId(id);
    setActiveTab("branch-detail");
  };

  return (
    <section className="hs-branch-manager">
      <AdminPageHeader
        action={<Button onClick={openCreateDialog}><FaPlus aria-hidden="true" /> Thêm chi nhánh</Button>}
        description="Theo dõi thông tin liên hệ, loại điểm vận hành và mở chi tiết từng chi nhánh."
        eyebrow="Tổ chức"
        title="Quản lý chi nhánh"
      />

      <AdminToolbar
        onClear={() => setSearch("")}
        onSearchChange={setSearch}
        resultCount={filteredBranches.length}
        searchPlaceholder="Tên, mã hoặc địa chỉ chi nhánh"
        searchValue={search}
      />

      <DataTableShell
        caption="Danh sách chi nhánh"
        empty={filteredBranches.length === 0}
        emptyMessage={search ? "Không có chi nhánh khớp từ khóa." : "Chưa có chi nhánh nào."}
        error={branches.length === 0 ? error : null}
        loading={loading && branches.length === 0}
        onRetry={() => void dispatch(fetchBranches())}
      >
        <thead>
          <tr>
            <th scope="col">Mã</th>
            <th scope="col">Chi nhánh</th>
            <th scope="col">Liên hệ</th>
            <th scope="col">Loại</th>
            <th scope="col"><span className="hs-visually-hidden">Thao tác</span></th>
          </tr>
        </thead>
        <tbody>
          {filteredBranches.map((branch) => (
            <tr key={branch.id}>
              <td><code>{branch.code}</code></td>
              <td><button className="hs-branch-manager__name" onClick={() => viewBranch(branch.id)} type="button">{branch.name}</button><small>{branch.address}</small></td>
              <td><span>{branch.phone || "Chưa có SĐT"}</span><small>{branch.email || "Chưa có email"}</small></td>
              <td><StatusBadge status={branch.type === "central" ? "info" : "neutral"}>{branch.type === "central" ? "Kho tổng" : "Chi nhánh"}</StatusBadge>{branch.pickupEnabled && <small>Khách nhận hàng</small>}</td>
              <td><Button aria-label={`Sửa ${branch.name}`} onClick={() => openEditDialog(branch)} size="sm" variant="secondary"><FaEdit aria-hidden="true" /> Sửa</Button></td>
            </tr>
          ))}
        </tbody>
      </DataTableShell>

      <AdminDialog
        description={editId ? "Mã chi nhánh được giữ nguyên; cập nhật các thông tin còn lại." : "Tạo một điểm vận hành mới trong hệ thống."}
        footer={
          <>
            <Button data-autofocus disabled={isSaving} onClick={closeDialog} variant="secondary">Hủy</Button>
            <Button form="branch-form" loading={isSaving} type="submit">{editId ? "Lưu thay đổi" : "Tạo chi nhánh"}</Button>
          </>
        }
        onClose={closeDialog}
        open={dialogOpen}
        title={editId ? "Sửa thông tin chi nhánh" : "Thêm chi nhánh"}
      >
        <form className="hs-branch-manager__form" id="branch-form" onSubmit={handleSave}>
          {mutationError && <div className="hs-branch-manager__error" role="alert"><strong>Không thể lưu thay đổi</strong><p>{mutationError}</p></div>}
          {!editId && <AdminFormField error={fieldErrors.code} label="Mã chi nhánh" name="code" onChange={handleChange} required value={form.code} />}
          <AdminFormField error={fieldErrors.name} label="Tên chi nhánh" name="name" onChange={handleChange} required value={form.name} />
          <AdminFormField error={fieldErrors.address} label="Địa chỉ" name="address" onChange={handleChange} required type="textarea" value={form.address} />
          <div className="hs-branch-manager__form-grid">
            <AdminFormField autoComplete="tel" error={fieldErrors.phone} label="Số điện thoại" name="phone" onChange={handleChange} type="tel" value={form.phone} />
            <AdminFormField autoComplete="email" error={fieldErrors.email} label="Email" name="email" onChange={handleChange} type="email" value={form.email} />
          </div>
          <AdminFormField label="Loại điểm vận hành" name="type" onChange={handleChange} options={[{ label: "Chi nhánh", value: "branch" }, { label: "Kho tổng", value: "central" }]} type="select" value={form.type} />
          <AdminFormField helperText="Cửa hàng cần ít nhất một nơi nhận hàng để mở bán." label="Khách nhận hàng tại đây" name="pickup" onChange={handleChange} options={[{ label: "Có", value: "yes" }, { label: "Không", value: "no" }]} type="select" value={form.pickup} />
        </form>
      </AdminDialog>
    </section>
  );
}

export default BranchManager;
