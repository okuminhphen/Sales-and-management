import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import FormField from "../../components/storefront/FormField";
import { Button } from "../../components/ui";
import { storeAssistantEnabled, storeStudio, studioError, type Industry, type IntakeAnswer, type StoreInput } from "../../services/storeStudio";
import { clearStoreCreate, readStoreCreate, saveStoreCreate, type StoreCreateForm } from "../../utils/storeCreateRecovery";
import type { Start } from "./DraftEditor";
import { examples, intake, preferences } from "./designGuide";

type Field = keyof StoreInput;
type Errors = Partial<Record<Field | "form", string>>;

const slugify = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replaceAll("đ", "d").replace(/[^a-z0-9]+/g, "-").slice(0, 48).replace(/^-+|-+$/g, "");

/** Everything the server checks, except the few addresses it keeps for the system. */
const check = ({ name, slug, industryCode }: StoreInput): Errors => ({
  ...(!industryCode && { industryCode: "Hãy chọn một giải pháp." }),
  ...((name.length < 2 || name.length > 100 || /[<>\p{Cc}]/u.test(name)) && { name: "Tên dài từ 2 đến 100 ký tự, không có dấu < hoặc >." }),
  ...((slug.length < 3 || slug.length > 48 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    && { slug: "Địa chỉ dài từ 3 đến 48 ký tự, chỉ gồm chữ thường không dấu, số và dấu gạch nối ở giữa." }),
});
const refusal = (cause: unknown): Errors => {
  const { code, message } = studioError(cause);
  if (code === "SLUG_TAKEN") return { slug: message };
  if (code === "INVALID_INPUT") return { slug: "Địa chỉ này dành riêng cho hệ thống. Hãy chọn địa chỉ khác." };
  return code === "SOLUTION_UNAVAILABLE" ? { industryCode: message } : { form: message };
};

type CreateStoreProps = { accountId?: string; industries: Industry[]; onSuggest?: (id: string, choice: Start) => void };

/** Starts from the assistant or from a solution card. Both end at the same form, and only that form creates a shop. */
export function CreateStore({ accountId, industries, onSuggest }: CreateStoreProps) {
  const navigate = useNavigate();
  const [saved] = useState(() => readStoreCreate(accountId));
  const [name, setName] = useState(saved?.name ?? "");
  const [customSlug, setCustomSlug] = useState(saved?.slug);
  const [industryCode, setIndustryCode] = useState(industries.some(({ code }) => code === saved?.industryCode) ? saved!.industryCode : "");
  const suggestedName = useRef("");
  const [brief, setBrief] = useState("");
  const [guide, setGuide] = useState(false);
  const [hint, setHint] = useState("");
  const [question, setQuestion] = useState<Extract<IntakeAnswer, { outcome: "question" }>>();
  const [asking, setAsking] = useState(false);
  const asked = useRef<AbortController | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [jump, setJump] = useState<{ to?: Field }>({});
  const [busy, setBusy] = useState(false);
  const inflight = useRef<AbortController | null>(null);
  const sent = useRef<StoreCreateForm["sent"]>(saved?.sent);
  const fields = { industryCode: useRef<HTMLInputElement>(null), name: useRef<HTMLInputElement>(null), slug: useRef<HTMLInputElement>(null) };
  const cards = useId();
  const slug = customSlug ?? slugify(name);

  const keep = () => saveStoreCreate(accountId, { name, slug: customSlug, industryCode, sent: sent.current });
  useEffect(keep, [accountId, name, customSlug, industryCode]);
  useEffect(() => () => { inflight.current?.abort(); asked.current?.abort(); }, []);
  // After the render, because a field of a busy form is disabled and cannot take the focus.
  useEffect(() => { if (jump.to) fields[jump.to].current?.focus(); }, [jump]);

  const settle = (field: Field) => setErrors(({ [field]: _settled, form: _form, ...rest }) => rest);
  const report = (found: Errors) => {
    setErrors(found);
    // A new object each time, so the same field gets the focus again.
    setJump({ to: (["industryCode", "name", "slug"] as const).find((field) => found[field]) });
  };

  /** New words make an answer to the old ones worthless. */
  function forget() {
    asked.current?.abort();
    asked.current = null;
    setAsking(false);
    setQuestion(undefined);
    setHint("");
  }

  function fill(solution: string | undefined, suggestion: string | null | undefined, reason: string) {
    setGuide(true);
    setErrors({});
    if (!name || name === suggestedName.current) {
      suggestedName.current = suggestion ?? "";
      setName(suggestedName.current);
    }
    const industry = industries.find(({ code }) => code === solution);
    setIndustryCode(industry?.code ?? "");
    setHint(industry ? `${reason}Gợi ý ${industry.label}. Kiểm tra tên và địa chỉ trước khi tạo.`
      : `${reason}Bạn bán mặt hàng nào? Hãy bổ sung mô tả hoặc chọn một trong bốn giải pháp.`);
  }

  /** Answers with the samples on this device. */
  function suggest(description: string, why = "") {
    forget();
    setBrief(description);
    const { name: suggestion, solution, mixed } = intake(description);
    fill(solution, suggestion, why + (mixed ? "Có nhiều nhóm hàng trong cùng một shop. " : ""));
  }

  async function ask() {
    if (!storeAssistantEnabled) return suggest(brief);
    if (asked.current) return;
    forget();
    const controller = new AbortController();
    asked.current = controller;
    setAsking(true);
    try {
      const answer = await storeStudio.intake(brief, controller.signal);
      if (controller.signal.aborted) return;
      if (answer.outcome === "question") { setIndustryCode(""); setQuestion(answer); }
      else fill(answer.industryCode, answer.name, answer.reason + " ");
    } catch (cause) {
      if (controller.signal.aborted) return;
      const { code, message } = studioError(cause);
      if (code === "UNSUPPORTED_INDUSTRY") { setIndustryCode(""); setHint(message); }
      else suggest(brief, `${code === "RATE_LIMITED" ? message : "Trợ lý chưa trả lời được."} Đây là mẫu có sẵn trên thiết bị. `);
    } finally {
      if (asked.current === controller) { asked.current = null; setAsking(false); }
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inflight.current) return;
    asked.current?.abort();
    const input = { name: name.trim(), slug, industryCode };
    const found = check(input);
    if (Object.keys(found).length) return report(found);
    const controller = new AbortController();
    inflight.current = controller;
    setBusy(true);
    setErrors({});
    const payload = JSON.stringify(input);
    if (sent.current?.payload !== payload) sent.current = { payload, key: crypto.randomUUID() };
    keep();
    try {
      const { storeId } = await storeStudio.create(input, sent.current.key, controller.signal);
      if (!controller.signal.aborted) {
        clearStoreCreate(accountId);
        // The example shops promise to stay on this device.
        const toAssistant = storeAssistantEnabled && !Object.values(examples).includes(brief);
        if (guide) onSuggest?.(storeId, { ...preferences(brief), ...(toAssistant && { description: brief.trim() }) });
        navigate("/studio/" + storeId);
      }
    } catch (cause) {
      if (!controller.signal.aborted) report(refusal(cause));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      inflight.current = null;
    }
  }

  return <div className="hs-studio__grid">
    <section className="studio-intake">
      <h2>Trợ lý thiết kế</h2>
      <p>Mô tả shop của bạn hoặc thử một shop mẫu. {storeAssistantEnabled
        ? "Mô tả được gửi tới dịch vụ AI để gợi ý, nên đừng ghi thông tin riêng. Shop mẫu chạy ngay trên thiết bị."
        : "Trợ lý gợi ý mẫu có sẵn ngay trên thiết bị."}</p>
      <fieldset disabled={busy}>
        <label>Mô tả cửa hàng
          <textarea rows={3} maxLength={2000} value={brief} placeholder="Tôi bán bàn ghế cho căn hộ nhỏ, thích nền kem…"
            onChange={(event) => { setBrief(event.target.value); setGuide(false); forget(); }} />
        </label>
        <Button variant="secondary" disabled={!brief.trim()} loading={asking} onClick={ask}>Gợi ý từ mô tả</Button>
        <div aria-label="Shop mẫu" className="studio-intake__examples" role="group">
          {Object.entries(examples).filter(([code]) => industries.some((industry) => industry.code === code)).map(([code, text]) =>
            <button type="button" key={code} aria-pressed={brief === text} onClick={() => suggest(text)}>{intake(text).name}</button>)}
        </div>
        <p role="status">{asking ? "Trợ lý đang đọc mô tả…" : question ? question.question : hint}</p>
        {question && <div aria-label={question.question} className="studio-intake__examples" role="group">
          {question.choices.map(({ label, industryCode: code }) => <button type="button" key={label}
            onClick={() => { setQuestion(undefined); fill(code, undefined, ""); }}>{label}</button>)}
        </div>}
      </fieldset>
    </section>
    <form noValidate onSubmit={submit}>
      <h2>{guide ? "Kiểm tra thông tin" : "Tạo cửa hàng"}</h2>
      {!guide && <p>Bạn có thể tự điền thông tin và chỉnh trang sau khi tạo.</p>}
      <fieldset disabled={busy}>
        <div aria-describedby={errors.industryCode ? cards + "error" : undefined} aria-invalid={errors.industryCode ? true : undefined}
          aria-labelledby={cards} aria-required="true" className="studio-industries" role="radiogroup">
          <span id={cards}>Giải pháp</span>
          {industries.map(({ code, label, categories }, index) => <label key={code}>
            <input aria-describedby={cards + code} aria-labelledby={cards + code + "name"} checked={industryCode === code} name={cards}
              onChange={() => {
                setIndustryCode(code); settle("industryCode");
                if (guide) setHint("Sẽ dùng giải pháp bạn chọn.");
              }} ref={index === 0 ? fields.industryCode : undefined} type="radio" value={code} />
            <strong id={cards + code + "name"}>{label}</strong>
            <small id={cards + code}>{categories.join(" · ")}</small>
          </label>)}
          {errors.industryCode && <p className="hs-form-field__error" id={cards + "error"} role="alert">{errors.industryCode}</p>}
        </div>
        <FormField autoComplete="off" error={errors.name} label="Tên cửa hàng" maxLength={100} onChange={(event) => {
          setName(event.target.value); settle("name"); if (customSlug === undefined) settle("slug");
        }} placeholder="Góc Phố" ref={fields.name} value={name} />
        <FormField autoCapitalize="none" autoComplete="off" error={errors.slug} helperText={slug && `Khách sẽ mở cửa hàng ở /s/${slug}`}
          label="Địa chỉ dự kiến" maxLength={48} onChange={(event) => { setCustomSlug(event.target.value.toLowerCase()); settle("slug"); }}
          placeholder="goc-pho" ref={fields.slug} spellCheck={false} value={slug} />
      </fieldset>
      {errors.form && <p role="alert">{errors.form}</p>}
      <Button type="submit" loading={busy}>{guide ? "Tạo bản nháp và xem 3 phương án" : "Tạo bản nháp"}</Button>
    </form>
  </div>;
}
