import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, FeedbackState } from "../../components/ui";
import { layouts, palettes, storeStudio, studioError, type DraftConfig, type StoreDraft } from "../../services/storeStudio";

import { DesignAssistant } from "./DesignAssistant";
import { SamplePreview } from "./SamplePreview";
import type { Preferences } from "./designGuide";

export function DraftEditor({ storeId, start }: { storeId: string; start?: Preferences }) {
  const [suggestions, setSuggestions] = useState(start);
  const [draft, setDraft] = useState<StoreDraft>();
  const [error, setError] = useState<ReturnType<typeof studioError>>();
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const writing = useRef<AbortController | null>(null);
  const intent = useRef<{ input: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setDraft(undefined);
    setError(undefined);
    setSaved(false);
    storeStudio.read(storeId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setDraft(result);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(studioError(cause));
    });
    return () => {
      controller.abort();
      writing.current?.abort();
    };
  }, [storeId, attempt]);

  async function save(selection: DraftConfig) {
    if (!draft || writing.current) return;
    const controller = new AbortController();
    writing.current = controller;
    setBusy(true);
    setSaved(false);
    setError(undefined);
    const body = { config: { ...selection, headline: selection.headline.trim() }, expectedVersion: draft.version };
    const input = JSON.stringify(body);
    try {
      if (intent.current?.input !== input) intent.current = { input, key: crypto.randomUUID() };
      const result = await storeStudio.save(storeId, body, intent.current.key, controller.signal);
      if (!controller.signal.aborted) {
        setDraft({ ...draft, ...result, config: body.config });
        setSuggestions(undefined);
        setSaved(true);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(studioError(cause));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      writing.current = null;
    }
  }

  const reload = <Button variant="secondary" onClick={() => {
    setSuggestions(undefined);
    setAttempt(attempt + 1);
  }}>Tải bản mới nhất</Button>;
  // The server does not tell a shop of someone else from one that does not exist, and neither does this page.
  if (!draft && (error?.code === "STORE_NOT_FOUND" || error?.code === "INVALID_STUDIO_INPUT")) {
    return <FeedbackState state="error" title="Không tìm thấy cửa hàng" message="Địa chỉ này không thuộc cửa hàng nào của bạn, hoặc quyền của bạn đã thay đổi."
      action={<Link to="/studio">Về danh sách cửa hàng</Link>} />;
  }
  if (!draft) return error
    ? <FeedbackState state="error" title="Không mở được bản nháp" message={error.message} action={reload} />
    : <FeedbackState state="loading" title="Studio" message="Đang tải bản nháp…" />;
  const { config } = draft;
  function edit(change: Partial<DraftConfig>) {
    setSaved(false);
    setDraft((value) => value && { ...value, config: { ...value.config, ...change } });
  }
  const stale = error?.code === "STALE_DRAFT";
  const feedback = <>
    {error && <p role="alert">{error.message}</p>}
    {saved && <p role="status">Đã lưu bản nháp.</p>}
    {stale && reload}
  </>;
  return <>
    <h1>{draft.name}</h1>
    <p>Phiên bản {draft.version} · Chỉ bạn xem được. Cửa hàng chưa mở bán.</p>
    {suggestions ? <DesignAssistant draft={draft} start={suggestions} busy={busy} stale={stale}
      feedback={feedback} onApply={save} onClose={() => setSuggestions(undefined)} />
    : <div className="hs-studio__grid">
      <form onSubmit={(event) => { event.preventDefault(); if (!stale) void save(config); }}>
        <h2>Chỉnh trang chủ</h2>
        <a className="studio-jump" id="studio-adjust" href="#studio-sample">Xem thử cửa hàng ↓</a>
        <Button variant="secondary" disabled={busy || stale}
          onClick={() => { setSaved(false); setError(undefined); setSuggestions({}); }}>
          Gợi ý 3 phương án
        </Button>
        <fieldset disabled={busy}>
          <label>Tiêu đề<input required minLength={2} maxLength={100} value={config.headline}
            onChange={(event) => edit({ headline: event.target.value })} /></label>
          <label>Bố cục<select value={config.layout}
            onChange={(event) => edit({ layout: event.target.value as DraftConfig["layout"] })}>
            {Object.entries(layouts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>Màu chủ đạo<select value={config.palette}
            onChange={(event) => edit({ palette: event.target.value as DraftConfig["palette"] })}>
            {Object.entries(palettes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </fieldset>
        {feedback}
        {!stale && <Button type="submit" loading={busy}>Lưu bản nháp</Button>}
      </form>
      <SamplePreview draft={draft} config={config} />
    </div>}
  </>;
}
