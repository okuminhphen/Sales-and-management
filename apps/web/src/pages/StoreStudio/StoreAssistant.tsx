import { useEffect, useState, type ReactNode } from "react";
import { AdminDialog } from "../../components/admin/AdminOperations/AdminOperations";
import { Button } from "../../components/ui";
import { studioProblem, type DesignCandidate, type DesignSession, type PagePart, type StoreDraft } from "../../services/storeStudio";
import type { StorefrontPage } from "../../services/storefrontPage";
import { PreviewFrame } from "./PreviewFrame";
import { useDesignSession } from "./useDesignSession";

const parts: Record<PagePart, string> = {
  palette: "Màu", fontPair: "Kiểu chữ", home: "Trang chủ", listing: "Trang danh sách", detail: "Trang chi tiết",
};
const partNames = Object.keys(parts) as PagePart[];
const enough = (text: string) => text.trim().length >= 2;

/** Pages of one request together with every page made from them, newest request first. */
function families(candidates: readonly DesignCandidate[]): DesignCandidate[][] {
  const roots = new Map<string, string>();
  const groups = new Map<string, DesignCandidate[]>();
  for (const candidate of candidates) {
    const root = (candidate.parentId && roots.get(candidate.parentId)) || candidate.runId;
    roots.set(candidate.candidateId, root);
    groups.set(root, [...groups.get(root) ?? [], candidate]);
  }
  return [...groups.values()].reverse();
}

type Props = {
  draft: StoreDraft;
  /** What the person is editing now, to compare a proposal with. */
  page: StorefrontPage;
  dirty: boolean;
  busy: boolean;
  stale: boolean;
  feedback: ReactNode;
  /** The session that was still open when the studio was opened. */
  opened?: DesignSession;
  /** What the owner said when creating the shop. It is asked at once, so nobody has to type it again. */
  description?: string;
  onApply: (sessionId: string, candidateId: string) => void;
  onClose: () => void;
  onSamples: (description: string) => void;
};

/** Three pages by the store assistant, changed in words. Nothing is saved until the owner uses one. */
export function StoreAssistant({ draft, page, dirty, busy, stale, feedback, opened, description = "", onApply, onClose, onSamples }: Props) {
  const { session, problem, busy: sending, lost, running, ask, cancel, discard } = useDesignSession(draft.storeId, opened);
  const [brief, setBrief] = useState(description);
  const [instruction, setInstruction] = useState("");
  const [locked, setLocked] = useState<PagePart[]>([]);
  const [original, setOriginal] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** A choice lasts until new pages arrive. */
  const [picked, setPicked] = useState<{ id: string; among: number }>();

  const candidates = session?.candidates ?? [];
  const [newest = [], ...earlier] = families(candidates);
  const latest = newest.filter(({ runId }) => runId === newest.at(-1)?.runId);
  const current = (picked?.among === candidates.length && candidates.find(({ candidateId }) => candidateId === picked.id))
    || latest.find(({ recommended }) => recommended) || latest[0];
  /** A page changed in words keeps its title, so a number tells the two apart. */
  const names = new Map(candidates.map(({ candidateId, title }, index) => {
    const before = candidates.slice(0, index).filter((other) => other.title === title).length;
    return [candidateId, before ? `${title} · bản ${before + 1}` : title];
  }));
  /** These pages were made for a draft that has changed since. */
  const outdated = Boolean(session && session.baseVersion !== draft.version);
  const within = session && !outdated ? session.sessionId : undefined;
  const run = session?.run;
  const failure = run?.status === "failed" ? studioProblem(run.errorCode ?? "ASSISTANT_UNAVAILABLE").message : undefined;
  const waiting = busy || sending || running;

  const propose = (words: string) => void ask({ kind: "options", description: words.trim() }, draft.version, within);
  useEffect(() => { if (session === null && enough(description)) propose(description); }, [session === null]);

  async function refine() {
    if (!current || !within) return;
    const candidateId = current.candidateId;
    setPicked({ id: candidateId, among: candidates.length });
    setOriginal(false);
    await ask({ kind: "refine", candidateId, instruction: instruction.trim(), locked }, draft.version, within);
  }
  const choose = (id: string) => { setPicked({ id, among: candidates.length }); setOriginal(false); };
  const use = () => { if (current && session) onApply(session.sessionId, current.candidateId); };

  const list = (items: readonly DesignCandidate[]) => items.map(({ candidateId, parentId, recommended, reason, tradeoff, changed }) =>
    <button aria-pressed={current?.candidateId === candidateId} key={candidateId} onClick={() => choose(candidateId)} type="button">
      <strong>{names.get(candidateId)}</strong>{" "}{recommended && <span>Đề xuất</span>}
      <small>{reason}</small>
      {tradeoff && <small>Cân nhắc: {tradeoff}</small>}
      {parentId && <small>Sửa từ “{names.get(parentId)}”{changed.length > 0 && `. Đã đổi: ${changed.map((part) => parts[part].toLowerCase()).join(", ")}`}</small>}
    </button>);

  return <div className="hs-studio__grid">
    <section aria-label="Trợ lý thiết kế" className="studio-guide">
      <h2>Trợ lý thiết kế</h2>
      <a className="studio-jump" href="#studio-sample" id="studio-adjust">Xem thử cửa hàng ↓</a>
      <p>Mô tả được gửi tới dịch vụ AI, nên đừng ghi thông tin riêng. Phương án chưa được lưu và khách chưa thấy.</p>
      {session === undefined ? <p role="status">Đang mở trợ lý…</p> : <>
        {outdated && <p role="alert">Bản nháp đã đổi từ khi trợ lý soạn các trang này. Hãy xin bộ mới cho bản nháp hiện tại.</p>}
        <form onSubmit={(event) => { event.preventDefault(); if (enough(brief)) propose(brief); }}>
          <label>Bạn muốn cửa hàng trông thế nào?
            <textarea disabled={waiting} maxLength={2000} onChange={(event) => setBrief(event.target.value)}
              placeholder="Ví dụ, khách của tôi ở căn hộ nhỏ và cần xem số đo trước" rows={3} value={brief} />
          </label>
          <Button disabled={waiting || !enough(brief)} loading={sending} type="submit" variant="secondary">
            {candidates.length > 0 ? "Xin 3 phương án mới" : "Xin 3 phương án"}
          </Button>
        </form>
        <div role="status">
          {running && <p>{lost ? "Mất kết nối. Trợ lý vẫn đang làm, trang sẽ tự hỏi lại." : run?.kind === "refine"
            ? "Trợ lý đang sửa trang, thường dưới một phút." : "Trợ lý đang soạn ba trang, thường dưới một phút."}</p>}
          {!running && run?.question && <p>Trợ lý cần hỏi lại: {run.question}</p>}
          {run?.status === "cancelled" && <p>Đã hủy yêu cầu.</p>}
        </div>
        {running && <Button disabled={sending} onClick={() => void cancel()} variant="ghost">Hủy yêu cầu</Button>}
        {(problem?.message ?? failure) && <p role="alert">{problem?.message ?? failure}</p>}
        {newest.length > 0 && <div aria-label="Các phương án" className="studio-guide__options" role="group">{list(newest)}</div>}
        {earlier.length > 0 && <details className="studio-guide__earlier">
          <summary>Các bộ trước ({earlier.flat().length})</summary>
          <div className="studio-guide__options">{list(earlier.flat())}</div>
        </details>}
        {current && within && <form onSubmit={(event) => { event.preventDefault(); if (enough(instruction)) void refine(); }}>
          <label>Sửa “{names.get(current.candidateId)}” bằng lời
            <input disabled={waiting} maxLength={500} onChange={(event) => setInstruction(event.target.value)}
              placeholder="Đưa phần tìm theo kích thước lên đầu" value={instruction} />
          </label>
          <fieldset className="studio-guide__locks" disabled={waiting}>
            <legend>Giữ nguyên</legend>
            {partNames.map((part) => <label key={part}><input checked={locked.includes(part)} type="checkbox"
              onChange={({ target }) => setLocked(target.checked ? [...locked, part] : locked.filter((one) => one !== part))} />{parts[part]}</label>)}
          </fieldset>
          <Button disabled={waiting || !enough(instruction) || locked.length === partNames.length} type="submit" variant="secondary">Sửa phương án</Button>
        </form>}
        {session && <p>Còn {session.runsLeft} lượt hỏi trong 24 giờ.</p>}
        {feedback}
        {current && <>
          <Button aria-pressed={original} onClick={() => setOriginal(!original)} variant="secondary">{original ? "Xem phương án" : "Xem bản hiện tại"}</Button>
          <Button disabled={original || stale || outdated || sending || running} loading={busy} onClick={() => dirty ? setConfirming(true) : use()}>Dùng phương án này làm bản nháp</Button>
        </>}
        <div className="studio-guide__actions">
          <Button disabled={busy} onClick={onClose} variant="ghost">Tự chỉnh trang</Button>
          <Button disabled={busy} onClick={() => onSamples(brief)} variant="ghost">Dùng mẫu có sẵn</Button>
          {session && <Button disabled={busy || sending} onClick={() => void discard().then((gone) => { if (gone) onClose(); })} variant="ghost">Bỏ các phương án</Button>}
        </div>
      </>}
    </section>
    <PreviewFrame page={current && !original ? current.config : page} storeId={draft.storeId} />
    {confirming && <AdminDialog description="Phương án thay cả trang, nên phần bạn đang sửa mà chưa lưu sẽ mất." onClose={() => setConfirming(false)} open title="Thay phần đang sửa?"
      footer={<><Button data-autofocus onClick={() => setConfirming(false)} variant="secondary">Để sau</Button>
        <Button onClick={() => { setConfirming(false); use(); }}>Dùng phương án</Button></>}>{null}</AdminDialog>}
  </div>;
}
