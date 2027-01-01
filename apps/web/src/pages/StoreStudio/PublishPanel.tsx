import { useEffect, useRef, useState } from "react";
import { AdminDialog } from "../../components/admin/AdminOperations/AdminOperations";
import { Button } from "../../components/ui";
import { storeStudio, type StoreDraft } from "../../services/storeStudio";
import { revisionSources, todoText } from "./pageEditing";

const when = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
type Asked = { do: "publish" | "unpublish" } | { do: "restore"; revisionId: string };
type Props = {
  draft: StoreDraft; dirty: boolean; busy: boolean; stale: boolean;
  onCommand: (asked: Asked) => void; onFix: (block: number) => void; onView: (revisionId: string | null) => void; viewing: string | null;
};

const questions: Record<Asked["do"], { title: string; text: (shop: StoreDraft, dirty: boolean) => string; yes: string }> = {
  publish: { title: "Mở bán trang này?", yes: "Mở bán", text: ({ slug, liveRevisionId }) => liveRevisionId
    ? `Khách ở /s/${slug} sẽ thấy trang mới ngay.` : `Ai có địa chỉ /s/${slug} cũng xem và đặt hàng được ngay.` },
  unpublish: { title: "Ngừng bán?", yes: "Ngừng bán", text: () => "Khách không mở được cửa hàng nữa. Bản nháp, sản phẩm và đơn hàng vẫn còn, và bạn có thể mở bán lại bất cứ lúc nào." },
  restore: { title: "Dùng lại bản này?", yes: "Dùng lại", text: (_shop, dirty) => `Bản này thành bản nháp mới. Khách chưa thấy cho tới khi bạn mở bán.${dirty ? " Phần bạn đang sửa mà chưa lưu sẽ mất." : ""}` },
};

/** Whether customers can visit, what is still missing, and the pages saved before. */
export function PublishPanel({ draft, dirty, busy, stale, onCommand, onFix, onView, viewing }: Props) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const [notice, setNotice] = useState("");
  const { slug, todo, history, liveRevisionId, draftRevisionId } = draft;
  const open = liveRevisionId !== null;
  const current = liveRevisionId === draftRevisionId;

  const entering = useRef<AbortController | null>(null);
  useEffect(() => () => entering.current?.abort(), []);
  async function visit(tab: string) {
    if (entering.current) return;
    const controller = new AbortController();
    entering.current = controller;
    setNotice("");
    try {
      const path = await storeStudio.enter(draft, controller.signal);
      if (!controller.signal.aborted) storeStudio.visit(`${path}?tab=${tab}`);
    } catch { if (!controller.signal.aborted) setNotice("Chưa mở được phần quản lý bán hàng. Hãy thử lại."); }
    finally { if (entering.current === controller) entering.current = null; }
  }
  if (slug === "happyshop") return <section className="studio-publish"><h2>Mở bán</h2>
    <p>HappyShop dùng trang riêng đã thiết kế sẵn, nên bản nháp ở đây chỉ để thử. <a href="/">Xem trang đang mở</a></p></section>;

  return <section aria-labelledby="studio-publish" className="studio-publish">
    <h2 id="studio-publish">Mở bán</h2>
    <p>{open ? <>Đang mở ở <a href={`/s/${slug}`} rel="noreferrer" target="_blank">/s/{slug}</a>{current ? "." : ". Bản nháp có thay đổi mà khách chưa thấy."}</> : "Cửa hàng chưa mở bán. Chỉ bạn xem được."}</p>
    {todo.length > 0 && <>
      <p>{open ? "Cần sửa trước khi mở bán trang mới:" : "Cần làm trước khi mở bán:"}</p>
      <ul>{todo.map((item, index) => {
        const { text, tab, link, block } = todoText(item);
        return <li key={index}>{text} {tab && <button onClick={() => void visit(tab)} type="button">{link}</button>}
          {block !== undefined && <button onClick={() => onFix(block)} type="button">{link}</button>}</li>;
      })}</ul>
    </>}
    {notice && <p role="alert">{notice}</p>}
    {dirty && !stale && <p>Lưu bản nháp trước khi mở bán.</p>}
    <div className="studio-guide__actions">
      <Button disabled={busy || stale || dirty || todo.length > 0 || current} onClick={() => setAsked({ do: "publish" })}>{open ? "Mở bán bản mới" : "Mở bán"}</Button>
      {open && <Button disabled={busy || stale} onClick={() => setAsked({ do: "unpublish" })} variant="ghost">Ngừng bán</Button>}
    </div>
    <details>
      <summary>Các bản đã lưu ({history.length})</summary>
      <ul>{history.map(({ revisionId, source, createdAt }) => <li key={revisionId}>
        <span>{when.format(new Date(createdAt))} · {revisionSources[source] ?? "Đã lưu"}
          {revisionId === liveRevisionId && <strong> · Khách đang thấy</strong>}{revisionId === draftRevisionId && <strong> · Bản nháp</strong>}</span>
        <button aria-pressed={viewing === revisionId} onClick={() => onView(viewing === revisionId ? null : revisionId)} type="button">{viewing === revisionId ? "Thôi xem" : "Xem"}</button>
        {revisionId !== draftRevisionId && <button disabled={busy || stale} onClick={() => setAsked({ do: "restore", revisionId })} type="button">Dùng lại</button>}
      </li>)}</ul>
    </details>
    {asked && <AdminDialog description={questions[asked.do].text(draft, dirty)} onClose={() => setAsked(null)} open title={questions[asked.do].title}
      footer={<><Button data-autofocus onClick={() => setAsked(null)} variant="secondary">Để sau</Button>
        <Button onClick={() => { setAsked(null); onCommand(asked); }}>{questions[asked.do].yes}</Button></>}>{null}</AdminDialog>}
  </section>;
}
export type { Asked };
