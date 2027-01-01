import { useMemo, useState, type ReactNode } from "react";
import { AdminDialog } from "../../components/admin/AdminOperations";
import { Button } from "../../components/ui";
import { layouts, palettes, type DesignChoice, type StoreDraft } from "../../services/storeStudio";
import type { StorefrontPage } from "../../services/storefrontPage";
import { directions, preferences, refine, type Direction, type Preferences } from "./designGuide";
import { pageOfChoice } from "./pageEditing";
import { PreviewFrame } from "./PreviewFrame";

type Props = {
  draft: StoreDraft;
  /** What the person is editing now, to compare a suggestion with. */
  page: StorefrontPage;
  start?: Preferences;
  busy: boolean;
  dirty: boolean;
  stale: boolean;
  feedback: ReactNode;
  onClose: () => void;
  onApply: (config: DesignChoice) => void;
};

export function DesignAssistant({ draft, page, start, busy, stale, dirty, feedback, onClose, onApply }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [brief, setBrief] = useState("");
  const [options, setOptions] = useState(() => directions(draft, start ?? {}));
  const [history, setHistory] = useState<Direction[]>([options[0]]);
  const [instruction, setInstruction] = useState("");
  const [message, setMessage] = useState("");
  const [original, setOriginal] = useState(false);
  const current = history[history.length - 1];
  const tried = useMemo(() => pageOfChoice(draft, current.config), [draft, current]);

  function show(next: Direction) {
    setHistory((previous) => [...previous.slice(-19), next]);
    setOriginal(false);
    setInstruction("");
    setMessage("");
  }
  function suggest() {
    const next = directions(draft, preferences(brief));
    setOptions(next);
    show(next[0]);
  }
  function adjust() {
    const config = refine(current.config, instruction);
    if (!config) {
      setMessage("Chưa thay đổi. Hãy thử “Đổi nền sang xanh lá”, “Dùng ảnh lớn” hoặc “Đổi tiêu đề thành Góc nhỏ”.");
      return;
    }
    show({ ...current, config });
  }

  return <div className="hs-studio__grid">
    <section className="studio-guide" aria-label="Trợ lý thiết kế">
      <h2>Trợ lý thiết kế</h2>
      <a className="studio-jump" id="studio-adjust" href="#studio-sample">Xem thử cửa hàng ↓</a>
      <p>Mẫu có sẵn · Gợi ý trên thiết bị. Mô tả chỉ dùng trong lần xem này.</p>
      <fieldset disabled={busy}>
        <form onSubmit={(event) => { event.preventDefault(); suggest(); }}>
          <label>Bạn muốn khách thấy gì đầu tiên?
            <textarea rows={2} maxLength={2000} value={brief} onChange={(event) => setBrief(event.target.value)}
              placeholder="Ví dụ, tôi muốn xem nhanh thông số, nền kem" />
          </label>
          <Button type="submit" variant="secondary">Gợi ý theo mô tả</Button>
        </form>
        <div className="studio-guide__options" role="group" aria-label="Ba hướng thiết kế">
          {options.map((option, index) => <button type="button" key={option.config.layout}
            aria-pressed={current.config.layout === option.config.layout} onClick={() => show(option)}>
            <strong>{option.title}</strong>{" "}{index === 0 && <span>Đề xuất</span>}
            <small>{option.reason}</small>
          </button>)}
        </div>
        <Button variant="secondary" onClick={() => show(options[0])}>Chọn giúp tôi</Button>
        <form onSubmit={(event) => { event.preventDefault(); adjust(); }}>
          <label>Chỉnh thêm bằng lời
            <input maxLength={200} value={instruction} onChange={(event) => setInstruction(event.target.value)}
              placeholder="Đổi nền sang xanh lá" required />
          </label>
          <Button variant="secondary" type="submit">Áp dụng thử</Button>
          {message && <p role="alert">{message}</p>}
        </form>
        <p aria-live="polite">Đang thử {layouts[current.config.layout].toLowerCase()} · {palettes[current.config.palette]} · Chưa lưu</p>
        <div className="studio-guide__actions">
          <Button variant="secondary" aria-pressed={original} onClick={() => setOriginal(!original)}>
            {original ? "Xem phương án" : "Xem bản trước"}
          </Button>
          <Button variant="ghost" disabled={history.length < 2} onClick={() => {
            setHistory(history.slice(0, -1)); setOriginal(false); setMessage("");
          }}>Hoàn tác</Button>
        </div>
      </fieldset>
      {feedback}
      <Button disabled={original || stale} loading={busy} onClick={() => dirty ? setConfirming(true) : onApply(current.config)}>Dùng bản này và lưu nháp</Button>
      {confirming && <AdminDialog description="Phần đang sửa chưa lưu sẽ được thay bằng phương án này."
        title="Thay phần đang sửa?" open onClose={() => setConfirming(false)}
        footer={<><Button variant="ghost" onClick={() => setConfirming(false)}>Quay lại</Button>
          <Button disabled={busy || stale} onClick={() => { setConfirming(false); onApply(current.config); }}>Dùng phương án</Button></>}>{null}</AdminDialog>}
      <Button variant="ghost" disabled={busy} onClick={onClose}>Bỏ đề xuất</Button>
    </section>
    <PreviewFrame page={original ? page : tried} storeId={draft.storeId} />
  </div>;
}
