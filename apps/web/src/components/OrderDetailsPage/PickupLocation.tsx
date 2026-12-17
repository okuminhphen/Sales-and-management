import { useEffect, useState } from "react";
import { getPickupBranches } from "../../services/branchService";
import type { PickupBranchDto } from "../../types/organization";
import { Button } from "../ui";

/** Public current branch information; the order's historical branch ID stays authoritative. */
export default function PickupLocation({ branchId }: { branchId: string }) {
  const [branch, setBranch] = useState<PickupBranchDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setBranch(null); setLoading(true); setFailed(false);
    getPickupBranches().then(rows => { if (active) setBranch(rows.find(row => row.id === branchId) ?? null); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [branchId, retry]);
  if (loading) return <span role="status">Đang tải điểm nhận #{branchId}…</span>;
  if (branch) return <><strong>{branch.name}</strong><p>{branch.address}</p><small>Thông tin điểm nhận hiện tại · #{branchId}</small></>;
  return <>
    <p>{failed ? `Chưa tải được điểm nhận #${branchId}.` : `Điểm nhận #${branchId} hiện không có trong danh sách.`} Vui lòng liên hệ hỗ trợ để xác nhận nơi nhận hàng.</p>
    <Button size="sm" variant="ghost" onClick={() => setRetry(value => value + 1)}>Tải lại điểm nhận</Button>
  </>;
}
