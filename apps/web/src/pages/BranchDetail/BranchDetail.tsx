import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaEdit, FaPlus, FaTrash } from "react-icons/fa";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  ConfirmDialog,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { Button, StatusBadge, Surface } from "../../components/ui";
import { formatV2Money } from "../../services/database-v2.contract";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import {
  createEmployeeThunk,
  deleteEmployeeThunk,
  fetchEmployeesByBranchThunk,
  updateEmployeeThunk,
} from "../../store/slices/employeeSlice";
import { fetchInventoryByBranch } from "../../store/slices/inventorySlice";
import type { CreateEmployeeInput, EmployeeDto, UpdateEmployeeInput } from "../../types/organization";
import { mapInventoryRows } from "../InventoryPage/InventoryPage";
import "./BranchDetailOperations.scss";
import { BranchManagerAssignment, EmployeeAssignments } from "../../components/admin/OrganizationAssignments";

type BranchDetailProps = { branchId: string };

export type EmployeeFormState = {
  code: string;
  email: string;
  fullName: string;
  phone: string;
  position: string;
};

type EmployeeFormErrors = Partial<Record<keyof EmployeeFormState, string>>;

const EMPTY_EMPLOYEE: EmployeeFormState = { code: "", email: "", fullName: "", phone: "", position: "" };

export const toEmployeeUpdateInput = (form: EmployeeFormState): Required<Pick<UpdateEmployeeInput, "email" | "fullName" | "phone" | "position">> => ({
  email: form.email.trim() || null,
  fullName: form.fullName.trim(),
  phone: form.phone.trim() || null,
  position: form.position.trim() || null,
});

export const toEmployeeCreateInput = (form: EmployeeFormState, branchId: string): CreateEmployeeInput => ({
  accountId: null,
  branchId,
  code: form.code.trim().toUpperCase(),
  ...toEmployeeUpdateInput(form),
});

const validateEmployee = (form: EmployeeFormState, editing: boolean): EmployeeFormErrors => {
  const errors: EmployeeFormErrors = {};
  if (!editing && !form.code.trim()) errors.code = "Vui lòng nhập mã nhân viên";
  if (!form.fullName.trim()) errors.fullName = "Vui lòng nhập họ tên";
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = "Email chưa đúng định dạng";
  return errors;
};

const employeeToForm = (employee: EmployeeDto): EmployeeFormState => ({
  code: employee.code,
  email: employee.email ?? "",
  fullName: employee.fullName,
  phone: employee.phone ?? "",
  position: employee.position ?? "",
});

const errorMessage = (value: unknown): string => {
  if (typeof value === "string" && value) return value;
  if (value instanceof Error && value.message) return value.message;
  return "Không thể hoàn tất thao tác. Vui lòng kiểm tra dữ liệu và thử lại.";
};

const BranchDetail = ({ branchId }: BranchDetailProps) => {
  const dispatch = useAppDispatch();
  const { employees, status, error } = useAppSelector((state) => state.employee);
  const { items, status: inventoryStatus, error: inventoryError } = useAppSelector((state) => state.inventory);
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeDto | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeDto | null>(null);
  const [employeeToDelete, setEmployeeToDelete] = useState<EmployeeDto | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(EMPTY_EMPLOYEE);
  const [fieldErrors, setFieldErrors] = useState<EmployeeFormErrors>({});
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const mutationBusy = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  useEffect(() => {
    void dispatch(fetchEmployeesByBranchThunk(branchId));
    void dispatch(fetchInventoryByBranch(branchId));
  }, [branchId, dispatch]);

  const inventoryRows = useMemo(() => mapInventoryRows(items), [items]);
  const totalStock = useMemo(() => inventoryRows.reduce((sum, row) => sum + row.availableStock, 0), [inventoryRows]);

  const openCreate = () => {
    setEditingEmployee(null);
    setForm(EMPTY_EMPLOYEE);
    setFieldErrors({});
    setMutationError(null);
    setFormOpen(true);
  };

  const openEdit = (employee: EmployeeDto) => {
    if (mutationBusy.current) return;
    setEditingEmployee(employee);
    setForm(employeeToForm(employee));
    setFieldErrors({});
    setMutationError(null);
    setFormOpen(true);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
    setMutationError(null);
  };

  const saveEmployee = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutationBusy.current) return;
    const nextErrors = validateEmployee(form, Boolean(editingEmployee));
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    mutationBusy.current = true; setSaving(true);
    setMutationError(null);
    try {
      if (editingEmployee) {
        await dispatch(updateEmployeeThunk({ employeeId: editingEmployee.id, updatedData: toEmployeeUpdateInput(form) })).unwrap();
      } else {
        await dispatch(createEmployeeThunk(toEmployeeCreateInput(form, branchId))).unwrap();
      }
      if (active.current) setFormOpen(false);
    } catch (mutationFailure) {
      if (active.current) setMutationError(errorMessage(mutationFailure));
    } finally {
      mutationBusy.current = false; if (active.current) setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!employeeToDelete || mutationBusy.current) return;
    mutationBusy.current = true;
    setDeleting(true);
    try {
      await dispatch(deleteEmployeeThunk(employeeToDelete.id)).unwrap();
      setEmployeeToDelete(null);
    } catch (mutationFailure) {
      setMutationError(errorMessage(mutationFailure));
      setEmployeeToDelete(null);
    } finally {
      setDeleting(false);
      mutationBusy.current = false;
    }
  };

  return (
    <section className="hs-branch-detail">
      <AdminPageHeader
        action={<Button onClick={openCreate}><FaPlus aria-hidden="true" /> Thêm nhân viên</Button>}
        description={`Quản lý đội ngũ và tồn kho trong phạm vi chi nhánh #${branchId}.`}
        eyebrow="Chi tiết chi nhánh"
        title="Nhân sự và tồn kho"
      />

      {mutationError && !formOpen && <div className="hs-branch-detail__error" role="alert">{mutationError}</div>}
      <BranchManagerAssignment key={branchId} branchId={branchId} employees={employees} onChanged={async () => { await dispatch(fetchEmployeesByBranchThunk(branchId)).unwrap(); }} />

      <section className="hs-branch-detail__section" aria-labelledby="employees-title">
        <div className="hs-branch-detail__section-heading"><div><h2 id="employees-title">Nhân viên</h2><p>{employees.length} hồ sơ trong chi nhánh</p></div></div>
        <DataTableShell caption="Danh sách nhân viên" empty={employees.length === 0} error={error} loading={status === "loading"} onRetry={() => void dispatch(fetchEmployeesByBranchThunk(branchId))}>
          <thead><tr><th scope="col">Mã</th><th scope="col">Nhân viên</th><th scope="col">Liên hệ</th><th scope="col">Trạng thái</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
          <tbody>{employees.map((employee) => (
            <tr key={employee.id}>
              <td><code>{employee.code}</code></td>
              <td><button className="hs-branch-detail__employee-name" onClick={() => setSelectedEmployee(employee)} type="button">{employee.fullName}</button><small>{employee.position || "Chưa phân công chức vụ"}</small></td>
              <td><span>{employee.phone || "Chưa có SĐT"}</span><small>{employee.email || "Chưa có email"}</small></td>
              <td><StatusBadge status={employee.status === "active" ? "success" : "neutral"}>{employee.status === "active" ? "Đang làm việc" : "Ngừng làm việc"}</StatusBadge></td>
              <td><div className="hs-branch-detail__actions"><Button aria-label={`Sửa ${employee.fullName}`} onClick={() => openEdit(employee)} size="sm" variant="secondary"><FaEdit /></Button><Button aria-label={`Ngừng hoạt động ${employee.fullName}`} onClick={() => setEmployeeToDelete(employee)} size="sm" variant="danger"><FaTrash /></Button></div></td>
            </tr>
          ))}</tbody>
        </DataTableShell>
      </section>

      <section className="hs-branch-detail__section" aria-labelledby="inventory-title">
        <div className="hs-branch-detail__section-heading"><div><h2 id="inventory-title">Tồn kho</h2><p>{inventoryRows.length} biến thể · {totalStock} sản phẩm khả dụng</p></div></div>
        <DataTableShell caption="Tồn kho của chi nhánh" empty={inventoryRows.length === 0} error={inventoryError} loading={inventoryStatus === "loading"} onRetry={() => void dispatch(fetchInventoryByBranch(branchId))}>
          <thead><tr><th scope="col">Sản phẩm</th><th scope="col">Giá</th><th scope="col">Phân loại</th><th scope="col">Tồn thực tế</th><th scope="col">Đang giữ</th><th scope="col">Có thể bán</th></tr></thead>
          <tbody>{inventoryRows.map((row) => <tr key={row.variantId}><td><strong>{row.productName}</strong><small>Mã: {row.productId}</small></td><td>{formatV2Money(row.price) ? `${formatV2Money(row.price)} ₫` : "—"}</td><td>{row.choices}</td><td>{row.stock}</td><td>{row.reservedStock}</td><td><StatusBadge status={row.availableStock <= 5 ? "warning" : "success"}>{`${row.availableStock} sản phẩm`}</StatusBadge></td></tr>)}</tbody>
        </DataTableShell>
      </section>

      <AdminDialog
        description={editingEmployee ? "Mã nhân viên và chi nhánh được giữ nguyên." : "Tạo hồ sơ nhân viên thuộc chi nhánh hiện tại."}
        footer={<><Button data-autofocus disabled={saving} onClick={() => setFormOpen(false)} variant="secondary">Hủy</Button><Button form="employee-form" loading={saving} type="submit">{editingEmployee ? "Lưu thay đổi" : "Tạo nhân viên"}</Button></>}
        onClose={() => !saving && setFormOpen(false)}
        open={formOpen}
        title={editingEmployee ? "Sửa nhân viên" : "Thêm nhân viên"}
      >
        <form className="hs-branch-detail__form" id="employee-form" onSubmit={saveEmployee}>
          {mutationError && <div className="hs-branch-detail__error" role="alert">{mutationError}</div>}
          {!editingEmployee && <AdminFormField error={fieldErrors.code} label="Mã nhân viên" name="code" onChange={handleChange} required value={form.code} />}
          <AdminFormField error={fieldErrors.fullName} label="Họ và tên" name="fullName" onChange={handleChange} required value={form.fullName} />
          <AdminFormField label="Chức vụ" name="position" onChange={handleChange} value={form.position} />
          <div className="hs-branch-detail__form-grid"><AdminFormField label="Số điện thoại" name="phone" onChange={handleChange} type="tel" value={form.phone} /><AdminFormField error={fieldErrors.email} label="Email" name="email" onChange={handleChange} type="email" value={form.email} /></div>
        </form>
      </AdminDialog>

      <AdminDialog onClose={() => setSelectedEmployee(null)} open={Boolean(selectedEmployee)} title="Thông tin nhân viên">
        {selectedEmployee && <EmployeeAssignments key={selectedEmployee.id} employee={selectedEmployee} onChanged={async () => { const id = selectedEmployee.id; const latest = await dispatch(fetchEmployeesByBranchThunk(branchId)).unwrap(); if (active.current) setSelectedEmployee(current => current?.id === id ? latest.find(employee => employee.id === id) ?? null : current); }} />}
        {selectedEmployee && <Surface className="hs-branch-detail__profile"><dl><div><dt>Mã nhân viên</dt><dd>{selectedEmployee.code}</dd></div><div><dt>Họ tên</dt><dd>{selectedEmployee.fullName}</dd></div><div><dt>Chức vụ</dt><dd>{selectedEmployee.position || "Chưa phân công"}</dd></div><div><dt>Điện thoại</dt><dd>{selectedEmployee.phone || "Chưa có"}</dd></div><div><dt>Email</dt><dd>{selectedEmployee.email || "Chưa có"}</dd></div></dl></Surface>}
      </AdminDialog>

      <ConfirmDialog confirmLabel="Ngừng hoạt động" description={`Ngừng hoạt động hồ sơ ${employeeToDelete?.fullName ?? "nhân viên"}? Lịch sử và hồ sơ vẫn được lưu.`} loading={deleting} onCancel={() => setEmployeeToDelete(null)} onConfirm={confirmDelete} open={Boolean(employeeToDelete)} title="Xác nhận ngừng hoạt động nhân viên" />
    </section>
  );
};

export default function ScopedBranchDetail({ branchId }: BranchDetailProps) { return <BranchDetail key={branchId} branchId={branchId} />; }
