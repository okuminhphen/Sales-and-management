import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, FeedbackState } from "../../components/ui";
import { designs, storeAssistantEnabled, storeStudio, studioError, studioProblem, type DesignSession, type StoreDraft } from "../../services/storeStudio";
import { isStorefrontPage, type StorefrontPage } from "../../services/storefrontPage";
import { unsavedForm } from "../../utils/unsavedForm";
import { BlockEditor } from "./BlockEditor";
import { DesignAssistant } from "./DesignAssistant";
import { pageOfChoice, problemsOf, serverProblems, tidy, type Problem } from "./pageEditing";
import { ShopPhotos } from "./ShopPhotos";
import { PreviewFrame } from "./PreviewFrame";
import { PublishPanel, type Asked } from "./PublishPanel";
import { preferences, type Preferences } from "./designGuide";
import { StoreAssistant } from "./StoreAssistant";
import "./StudioEditor.scss";

type Unsaved = { version: string; page: StorefrontPage };
type Command = Asked | { do: "save"; page: StorefrontPage } | { do: "design"; sessionId: string; candidateId: string };
/** What the assistant starts with. A description is answered by the AI service, the rest by the samples on this device. */
export type Start = Preferences & { description?: string };
const done = { save: "Đã lưu bản nháp.", publish: "Đã mở bán. Khách thấy trang này từ bây giờ.", unpublish: "Đã ngừng bán.", restore: "Đã đưa bản cũ vào bản nháp.",
  design: "Đã dùng phương án làm bản nháp. Khách chỉ thấy khi bạn mở bán." };
const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, sorted(item)])) : value;
const same = (one: StorefrontPage, other: StorefrontPage) => JSON.stringify(sorted(tidy(one))) === JSON.stringify(sorted(tidy(other)));

type Props = { storeId: string; accountId?: string; start?: Start };

/** The page of one shop: what is saved, what is being edited and what customers see. */
export function DraftEditor({ storeId, accountId, start }: Props) {
  const [suggestions, setSuggestions] = useState(start);
  const [samples, setSamples] = useState(!storeAssistantEnabled || Boolean(start && !start.description));
  /** Proposals that were still open when this page was opened. */
  const [opened, setOpened] = useState<DesignSession>();
  const [draft, setDraft] = useState<StoreDraft>();
  const [page, setPage] = useState<StorefrontPage>();
  /** The saved version the edits started from. */
  const [base, setBase] = useState("");
  const [error, setError] = useState<ReturnType<typeof studioError>>();
  const [refused, setRefused] = useState<Problem[]>([]);
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState(0);
  const blocked = busy || uploads > 0;
  const working = useRef<AbortController | null>(null);
  const intent = useRef<{ input: string; key: string } | null>(null);
  const unsaved = useMemo(() => unsavedForm<Unsaved>(`page:${storeId}`, accountId, ({ version, page: kept }) => typeof version === "string" && isStorefrontPage(kept)), [storeId, accountId]);

  useEffect(() => {
    const controller = new AbortController();
    setDraft(undefined);
    setError(undefined);
    setMessage("");
    // The assistant is an extra. The draft opens without it.
    const proposals = storeAssistantEnabled && !start ? designs.latest(storeId, controller.signal).catch(() => null) : null;
    Promise.all([storeStudio.read(storeId, controller.signal), proposals]).then(([result, session]) => {
      if (controller.signal.aborted) return;
      const kept = unsaved.read();
      const edited = kept && !same(kept.page, result.config) ? kept : null;
      setDraft(result);
      setPage(edited?.page ?? result.config);
      setBase(edited?.version ?? result.version);
      if (edited && edited.version !== result.version) setError(studioProblem("STALE_DRAFT"));
      else if (edited) setMessage("Đã giữ lại phần bạn sửa mà chưa lưu.");
      else if (session?.run && session.baseVersion === result.version) { setOpened(session); setSuggestions({}); }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(studioError(cause));
    });
    return () => {
      controller.abort();
      working.current?.abort();
    };
  }, [storeId, attempt, unsaved]);

  const dirty = Boolean(draft && page && !same(page, draft.config));
  const stale = error?.code === "STALE_DRAFT";
  useEffect(() => {
    if (!page) return;
    if (dirty) unsaved.save({ version: base, page });
    else unsaved.clear();
  }, [page, base, dirty, unsaved]);

  function edit(next: StorefrontPage) {
    setViewing(null);
    setPage(next);
    setMessage("");
    setRefused([]);
  }

  async function run(command: Command) {
    if (!draft || working.current || uploads > 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    working.current = controller;
    setBusy(true);
    setMessage("");
    setError(undefined);
    setRefused([]);
    const { version: expectedVersion, draftRevisionId } = draft;
    const input = JSON.stringify([command, expectedVersion]);
    // The same request keeps its key, so trying again after a lost answer never does it twice.
    if (intent.current?.input !== input) intent.current = { input, key: crypto.randomUUID() };
    const { key } = intent.current;
    try {
      switch (command.do) {
        case "save": await storeStudio.save(storeId, { config: command.page, expectedVersion }, key, signal); break;
        case "publish": await storeStudio.publish(storeId, { expectedVersion, revisionId: draftRevisionId }, key, signal); break;
        case "unpublish": await storeStudio.unpublish(storeId, { expectedVersion }, key, signal); break;
        case "design": await designs.apply(storeId, command.sessionId, { expectedVersion, candidateId: command.candidateId }, key, signal); break;
        case "restore": await storeStudio.restore(storeId, { expectedVersion, revisionId: command.revisionId }, key, signal); break;
      }
      const next = await storeStudio.read(storeId, signal);
      if (signal.aborted) return;
      setDraft(next);
      setBase(next.version);
      if (command.do !== "unpublish") setPage(next.config);
      closeAssistant();
      setViewing(null);
      setChecking(false);
      setMessage(done[command.do]);
    } catch (cause) {
      if (signal.aborted) return;
      const problem = studioError(cause);
      if (command.do === "design" && problem.code === "INVALID_INPUT") {
        // The places named belong to the proposal and not to the page being edited.
        setError({ ...problem, message: "Phương án này dẫn tới nhóm hàng hoặc sản phẩm không còn trong cửa hàng. Hãy chọn phương án khác hoặc xin bộ mới." });
        return;
      }
      const places = serverProblems(problem.details);
      setError(problem);
      setRefused(places);
      if (typeof places[0]?.path[1] === "number") setOpen(places[0].path[1]);
      // Something changed since the list of things to do was read.
      if (problem.code === "NOT_READY") setDraft({ ...draft, todo: problem.details });
    } finally {
      if (!signal.aborted) setBusy(false);
      working.current = null;
    }
  }

  function closeAssistant() {
    setSuggestions(undefined);
    setOpened(undefined);
    setSamples(!storeAssistantEnabled);
  }

  function save(next: StorefrontPage) {
    const [first] = problemsOf(next);
    if (first) {
      setChecking(true);
      setOpen(first.path[1] as number);
      return;
    }
    void run({ do: "save", page: tidy(next) });
  }

  const reload = <Button variant="secondary" disabled={blocked} onClick={() => {
    unsaved.clear();
    closeAssistant();
    setAttempt(attempt + 1);
  }}>Tải bản mới nhất</Button>;
  // The server does not tell a shop of someone else from one that does not exist, and neither does this page.
  if (!draft && (error?.code === "STORE_NOT_FOUND" || error?.code === "INVALID_INPUT")) {
    return <FeedbackState state="error" title="Không tìm thấy cửa hàng" message="Địa chỉ này không thuộc cửa hàng nào của bạn, hoặc quyền của bạn đã thay đổi."
      action={<Link to="/studio">Về danh sách cửa hàng</Link>} />;
  }
  if (!draft || !page) return error
    ? <FeedbackState state="error" title="Không mở được bản nháp" message={error.message} action={<Button variant="secondary" onClick={() => setAttempt(attempt + 1)}>Thử lại</Button>} />
    : <FeedbackState state="loading" title="Studio" message="Đang tải bản nháp…" />;

  async function keepMine() {
    if (!page || working.current || uploads > 0) return;
    const controller = new AbortController();
    working.current = controller;
    // Reading again takes the new version, and what the person typed is then saved on top of it.
    setBusy(true);
    try {
      const latest = await storeStudio.read(storeId, controller.signal);
      if (controller.signal.aborted) return;
      setDraft(latest);
      setBase(latest.version);
      setError(undefined);
      setMessage("Đang sửa tiếp trên bản mới nhất. Khi lưu, nội dung của bạn sẽ thay bản đó.");
    } catch (cause) {
      if (!controller.signal.aborted) setError({ ...studioError(cause), code: "STALE_DRAFT" });
    } finally {
      working.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const feedback = <>
    {error && <p role="alert">{error.message}</p>}
    {message && <p role="status">{message}</p>}
    {stale && <div className="studio-guide__actions">{reload}{!suggestions && <Button disabled={blocked} variant="ghost" onClick={() => void keepMine()}>Giữ nội dung của tôi</Button>}</div>}
  </>;
  const problems = [...(checking ? problemsOf(page) : []), ...refused];
  return <ShopPhotos key={storeId} storeId={storeId} onUpload={delta => setUploads(count => count + delta)} home={page.home}>
    <h1>{draft.name}</h1>
    {suggestions && !samples ? <StoreAssistant busy={busy} description={suggestions.description} dirty={dirty} draft={draft} feedback={feedback}
      onApply={(sessionId, candidateId) => void run({ do: "design", sessionId, candidateId })} onClose={closeAssistant}
      onSamples={(description) => { setSuggestions(preferences(description)); setSamples(true); }} opened={opened} page={page} stale={stale} />
    : suggestions ? <DesignAssistant dirty={dirty} draft={draft} page={page} start={suggestions} busy={busy} stale={stale}
      feedback={feedback} onApply={(choice) => save(pageOfChoice(draft, choice))} onClose={closeAssistant} />
    : <div className="hs-studio__grid hs-studio__grid--editor">
      <div className="studio-column">
        <PublishPanel busy={blocked} dirty={dirty} draft={draft} onCommand={(asked) => void run(asked)} onFix={setOpen} onView={setViewing} stale={stale} viewing={viewing} />
        <form noValidate onSubmit={(event) => { event.preventDefault(); if (!stale) save(page); }}>
          <h2>Chỉnh trang</h2>
          <a className="studio-jump" id="studio-adjust" href="#studio-sample">Xem thử cửa hàng ↓</a>
          <Button variant="secondary" disabled={blocked || stale}
            onClick={() => { setMessage(""); setError(undefined); setViewing(null); setSuggestions({}); }}>
            Gợi ý 3 phương án
          </Button>
          <fieldset disabled={busy}>
            <BlockEditor key={draft.draftRevisionId} draft={draft} onChange={edit} onOpen={setOpen} open={open} page={page} problems={problems} />
          </fieldset>
          <div className="studio-save" data-active={dirty || Boolean(error) || undefined}>
            {feedback}
            {checking && problems.length > 0 && <p role="alert">Còn {problems.length} chỗ cần sửa trước khi lưu.</p>}
            {!stale && <Button disabled={!dirty || uploads > 0} loading={busy} type="submit">{dirty ? "Lưu bản nháp" : "Đã lưu"}</Button>}
          </div>
        </form>
      </div>
      <PreviewFrame page={page} revisionId={viewing ?? undefined} storeId={storeId} />
    </div>}
  </ShopPhotos>;
}
