import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { AdminFormField } from "./AdminOperations";
import { Button } from "../ui";
import { assignBranchManager, getAllBranches, getBranchById } from "../../services/branchService";
import { isEmail } from "../../services/employee-v2.contract";
import { linkEmployeeAccount, transferEmployee } from "../../services/employeeService";
import { parseV2EntityId } from "../../services/database-v2.contract";
import type { BranchDto, EmployeeDto } from "../../types/organization";
import { StaffRole } from "./StaffRole";
import { assignmentMessage, assignmentFailure as failureMessage } from "./assignmentFailure";

type Operation = "account" | "unlink" | "transfer";
const OPERATIONS: Readonly<Record<Operation, { title: string; effect: string }>> = {
  account: { title: "Liên kết tài khoản nhân viên", effect: "Liên kết không tự cấp vai trò. Đổi sang tài khoản khác sẽ xóa vai trò của tài khoản cũ." },
  unlink: { title: "Gỡ tài khoản nhân viên", effect: "Nhân viên không vào được khu quản trị nữa và vai trò bị xóa. Hồ sơ vẫn còn." },
  transfer: { title: "Điều chuyển nhân viên", effect: "Vai trò ở chi nhánh hiện tại bị xóa. Hãy cấp lại vai trò sau khi chuyển." },
};

export function EmployeeAssignments({ employee, onChanged }: { employee: EmployeeDto; onChanged: () => Promise<void> }) {
  const [operation, setOperation] = useState<Operation | null>(null);
  const [email, setEmail] = useState(employee.email ?? "");
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const mutationBusy = useRef(false);
  const operationGeneration = useRef(0);
  useEffect(() => {
    if (operation !== "transfer") return;
    let active = true;
    getAllBranches().then(response => { if (active) setBranches(response.data.DT); })
      .catch(() => { if (active) setError("Không tải được chi nhánh. Đóng hộp thoại và thử lại."); });
    return () => { active = false; };
  }, [operation]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (mutationBusy.current || needsRefresh || !confirmed || !operation) return;
    const account = email.trim();
    if (operation === "account" && !isEmail(account)) { setError("Nhập email hợp lệ của tài khoản nhân viên."); return; }
    if (operation === "transfer" && (!parseV2EntityId(branchId) || branchId === employee.branchId)) {
      setError("Chọn chi nhánh đích khác chi nhánh hiện tại."); return;
    }
    const generation = operationGeneration.current;
    mutationBusy.current = true; setBusy(true); setError(null);
    try {
      const response = operation === "transfer" ? await transferEmployee(employee.id, branchId)
        : await linkEmployeeAccount(employee.id, operation === "account" ? account : null);
      if (+response.data.EC !== 0) throw new Error(assignmentMessage(response.data.EM));
      setNeedsRefresh(true);
      if (operationGeneration.current !== generation) return;
      setOperation(null);
      try { await onChanged(); setNeedsRefresh(false); }
      catch (failure) { setError(`Đã lưu phân công. ${failureMessage(failure)}`); }
    } catch (failure) {
      setError(operation === "account" && isAxiosError(failure) && failure.response?.status === 404
        ? "Không tìm thấy tài khoản dùng được với email này. Nhân viên cần đăng ký và xác minh email trước." : failureMessage(failure));
    }
    finally { mutationBusy.current = false; setBusy(false); }
  };
  const refresh = async () => {
    if (mutationBusy.current) return;
    mutationBusy.current = true; setBusy(true); setError(null);
    try { await onChanged(); setNeedsRefresh(false); }
    catch (failure) { setError(`Đã lưu phân công. ${failureMessage(failure)}`); }
    finally { mutationBusy.current = false; setBusy(false); }
  };
  const open = (next: Operation) => { operationGeneration.current++; setError(null); setConfirmed(false); setOperation(next); };
  if (employee.status !== "active") return <p>Hồ sơ đã ngừng hoạt động; không thể đổi liên kết hoặc điều chuyển.</p>;
  return <section aria-label="Phân công nhân viên" className="hs-staff-access">
    <p>Tài khoản liên kết: {employee.accountId ? `#${employee.accountId}` : "Chưa liên kết"}</p>
    {error && <p role="alert">{error}</p>}
    {needsRefresh && <p role="status">Phân công đã được lưu; cần tải lại hồ sơ trước khi cập nhật tiếp. <Button loading={busy} onClick={() => void refresh()} variant="secondary">Tải lại hồ sơ</Button></p>}
    <div className="hs-staff-access__actions">
      <Button disabled={needsRefresh} onClick={() => open("account")} variant="secondary">{employee.accountId ? "Đổi tài khoản" : "Liên kết tài khoản"}</Button>
      {employee.accountId && <Button disabled={needsRefresh} onClick={() => open("unlink")} variant="secondary">Gỡ tài khoản</Button>}
      <Button disabled={needsRefresh} onClick={() => open("transfer")} variant="secondary">Điều chuyển nhân viên</Button>
    </div>
    {operation && <section aria-label={OPERATIONS[operation].title}>
      <form onSubmit={save}>
        <p>{employee.code} · {employee.fullName}. {OPERATIONS[operation].effect}</p>
        {operation === "account" && <AdminFormField label="Email tài khoản" helperText="Email nhân viên đã dùng để đăng ký tài khoản mua hàng." name="email" required value={email} onChange={event => { setEmail(event.target.value); setConfirmed(false); }} />}
        {operation === "transfer" && <AdminFormField label="Chi nhánh đích" name="branchId" type="select" required value={branchId} onChange={event => { setBranchId(event.target.value); setConfirmed(false); }} options={[{ label: "Chọn chi nhánh đích", value: "" }, ...branches.filter(branch => branch.id !== employee.branchId).map(branch => ({ label: `${branch.code} · ${branch.name}`, value: branch.id }))]} />}
        <label><input checked={confirmed} onChange={event => setConfirmed(event.target.checked)} type="checkbox" /> Tôi đã kiểm tra hồ sơ và phạm vi quyền của tài khoản.</label>
        <div className="hs-staff-access__actions">
          <Button disabled={!confirmed || needsRefresh} loading={busy} type="submit">Xác nhận cập nhật</Button>
          <Button disabled={busy} onClick={() => setOperation(null)} variant="secondary">Hủy phân công</Button>
        </div>
      </form>
    </section>}
    <h3>Quyền truy cập</h3>
    {employee.accountId ? <StaffRole key={employee.accountId} employeeId={employee.id} /> : <p>Liên kết tài khoản trước, rồi chọn vai trò.</p>}
  </section>;
}

export function BranchManagerAssignment({ branchId, employees, onChanged }: { branchId: string; employees: EmployeeDto[]; onChanged: () => Promise<void> }) {
  const [managerId, setManagerId] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const mutationBusy = useRef(false);
  useEffect(() => {
    let active = true;
    getBranchById(branchId).then(response => { if (active) { setManagerId(response.data.DT.managerEmployeeId ?? ""); setReady(true); } })
      .catch(() => { if (active) setError("Không tải được quản lý hiện tại. Tải lại trang trước khi phân công."); });
    return () => { active = false; };
  }, [branchId]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (mutationBusy.current || !ready || needsRefresh) return;
    mutationBusy.current = true; setBusy(true); setError(null); setSaved(false);
    try {
      await assignBranchManager(branchId, managerId || null);
      setSaved(true); setNeedsRefresh(true);
      try { await onChanged(); setNeedsRefresh(false); }
      catch (failure) { setError(`Đã lưu quản lý chi nhánh. ${failureMessage(failure)}`); }
    }
    catch (failure) { setError(failureMessage(failure)); }
    finally { mutationBusy.current = false; setBusy(false); }
  };
  const refresh = async () => {
    if (mutationBusy.current) return;
    mutationBusy.current = true; setBusy(true); setError(null);
    try { await onChanged(); setNeedsRefresh(false); }
    catch (failure) { setError(`Đã lưu quản lý chi nhánh. ${failureMessage(failure)}`); }
    finally { mutationBusy.current = false; setBusy(false); }
  };
  return <form aria-label="Phân công quản lý chi nhánh" onSubmit={save}>
    <h2>Quản lý chi nhánh</h2><p>Chọn nhân viên đang hoạt động tại chi nhánh. Quyền truy cập vẫn được quản lý riêng theo vai trò tài khoản.</p>
    {error && <p role="alert">{error}</p>}{saved && <p role="status">Đã lưu quản lý chi nhánh.</p>}
    {needsRefresh && <Button loading={busy} onClick={() => void refresh()} variant="secondary">Tải lại danh sách nhân viên</Button>}
    <AdminFormField disabled={!ready || busy || needsRefresh} label="Nhân viên quản lý" name="managerEmployeeId" type="select" value={employees.some(employee => employee.id === managerId && employee.status === "active" && employee.branchId === branchId) ? managerId : ""} onChange={event => { setManagerId(event.target.value); setSaved(false); }} options={[{ label: "Chưa phân công / gỡ phân công", value: "" }, ...employees.filter(employee => employee.status === "active" && employee.branchId === branchId).map(employee => ({ label: `${employee.code} · ${employee.fullName}`, value: employee.id }))]} />
    <Button disabled={!ready || needsRefresh} loading={busy} type="submit">Lưu quản lý</Button>
  </form>;
}
