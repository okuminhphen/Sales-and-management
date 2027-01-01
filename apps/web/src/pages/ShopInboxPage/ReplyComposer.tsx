import { useId, type FormEvent, type KeyboardEvent } from "react";
import { FaPaperPlane } from "react-icons/fa";

import { Button } from "../../components/ui";
import { MAX_REPLY_LENGTH, type DraftState } from "./inboxUtils";

export type ReplyComposerProps = {
  draft: DraftState;
  sending: boolean;
  disabled: boolean;
  onChange: (text: string) => void;
  onSend: () => void;
};

export function ReplyComposer({ draft, sending, disabled, onChange, onSend }: ReplyComposerProps) {
  const hintId = useId();
  const trimmed = draft.text.trim();
  const canSend = !disabled && !sending && trimmed.length > 0 && trimmed.length <= MAX_REPLY_LENGTH;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSend) onSend();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const native = event.nativeEvent as globalThis.KeyboardEvent & { isComposing?: boolean; keyCode?: number };
    const composing = Boolean(
      native.isComposing ||
      (event as unknown as { isComposing?: boolean }).isComposing ||
      event.key === "Process" ||
      native.keyCode === 229,
    );
    if (composing) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) onSend();
    }
  };

  return (
    <form className="hs-shop-inbox__composer" onSubmit={handleSubmit}>
      {draft.error && <div className="hs-shop-inbox__alert" role="alert">{draft.error}</div>}
      <div className="hs-shop-inbox__composer-row">
        <textarea
          aria-label="Nhập tin nhắn trả lời"
          disabled={disabled}
          maxLength={MAX_REPLY_LENGTH}
          onChange={(event) => { if (!sending) onChange(event.target.value); }}
          onKeyDown={handleKeyDown}
          aria-describedby={hintId}
          placeholder="Nhập tin nhắn"
          readOnly={sending}
          rows={2}
          value={draft.text}
        />
        <Button disabled={!canSend} loading={sending} type="submit" variant="primary">
          <FaPaperPlane aria-hidden="true" /> {draft.error ? "Gửi lại" : "Gửi"}
        </Button>
      </div>
      <small className="hs-shop-inbox__hint" id={hintId}>Enter để gửi, Shift + Enter để xuống dòng.</small>
    </form>
  );
}
