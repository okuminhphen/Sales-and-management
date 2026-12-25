import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { shopPath } from "../../config/shop";
import { fetchStaffAccess, replaceStaffRole } from "../../services/employeeService";
import type { StaffAccessDto } from "../../types/organization";
import { Button } from "../ui";
import { AdminFormField } from "./AdminOperations";
import { assignmentFailure } from "./assignmentFailure";

/** The one role of an employee. It is all that decides what their account can do in the back office. */
export function StaffRole({ employeeId }: { employeeId: string }) {
  const [access, setAccess] = useState<StaffAccessDto | null>(null);
  const [roleCode, setRoleCode] = useState("");
  const [message, setMessage] = useState<{ role: "alert" | "status"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mutationBusy = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  const show = (next: StaffAccessDto) => { setAccess(next); setRoleCode(next.grants[0]?.roleCode ?? ""); };
  const load = useCallback(async () => {
    setMessage(null);
    try {
      const next = await fetchStaffAccess(employeeId);
      if (active.current) show(next);
    } catch {
      if (active.current) setMessage({ role: "alert", text: "Chưa tải được vai trò." });
    }
  }, [employeeId]);
  useEffect(() => { void load(); }, [load]);

  if (!access) return message
    ? <div className="hs-staff-access"><p role="alert">{message.text}</p><div className="hs-staff-access__actions"><Button onClick={() => void load()} variant="secondary">Thử lại</Button></div></div>
    : <p role="status">Đang tải vai trò…</p>;
  if (access.roles.length === 0) return <p>Chưa có vai trò nào để cấp. Quản trị hệ thống cần chạy lại lệnh <code>db:seed</code>.</p>;

  const held = access.grants[0]?.roleCode ?? "";
  const known = access.roles.some(({ code }) => code === held);
  const choices = [{ label: "Không có quyền", value: "" }, ...access.roles.map(({ code, name }) => ({ label: name, value: code })),
    // A role from outside this screen is shown as it is, and is replaced only when the owner chooses another.
    ...(held && !known ? [{ label: held, value: held }] : [])];
  const allowed = roleCode === "" ? "Tài khoản này chưa vào được khu quản trị." : access.roles.find(({ code }) => code === roleCode)?.description;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (mutationBusy.current || roleCode === held) return;
    mutationBusy.current = true; setBusy(true); setMessage(null);
    try {
      const next = await replaceStaffRole(employeeId, roleCode ? { roleCode, branchId: access.branchId } : null);
      if (!active.current) return;
      show(next);
      setMessage({ role: "status", text: next.grants.length > 0
        ? `Đã lưu vai trò, có hiệu lực ngay. Nhân viên đăng nhập bằng email của họ tại ${window.location.origin}${shopPath("/admin")}`
        : "Đã thu hồi quyền. Nhân viên không vào được khu quản trị nữa." });
    } catch (failure) {
      if (active.current) setMessage({ role: "alert", text: assignmentFailure(failure) });
    } finally { mutationBusy.current = false; if (active.current) setBusy(false); }
  };

  return <form aria-label="Quyền truy cập" onSubmit={save}>
    <AdminFormField disabled={busy} helperText={allowed ?? undefined} label="Vai trò" name="roleCode" type="select" value={roleCode}
      onChange={(event) => { setRoleCode(event.target.value); setMessage(null); }} options={choices} />
    {message && <p role={message.role}>{message.text}</p>}
    <div className="hs-staff-access__actions"><Button disabled={roleCode === held} loading={busy} type="submit">Lưu vai trò</Button></div>
  </form>;
}
