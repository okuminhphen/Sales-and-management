import { useEffect, useRef, useState } from "react";
import { FaArrowLeft, FaCheck } from "react-icons/fa";

import { Button, FeedbackState, StatusBadge } from "../../components/ui";
import type { InboxConversation, InboxMessage } from "../../services/shopInboxService";
import { vietnamDateTime } from "../../utils/vietnamDay";
import { highestMessageSeq, senderLabel, seqAsBigInt, type DraftState } from "./inboxUtils";
import { ReplyComposer } from "./ReplyComposer";

export type ConversationThreadProps = {
  conversation: InboxConversation | null;
  conversationId: string;
  messages: InboxMessage[];
  loading: boolean;
  loadingOlder: boolean;
  hasOlder: boolean;
  error: string | null;
  olderError: string | null;
  draft: DraftState;
  sending: boolean;
  handledBusy: boolean;
  handledError: string | null;
  onBack: () => void;
  onRetry: () => void;
  onLoadOlder: () => void;
  onMarkHandled: () => void;
  onDraftChange: (text: string) => void;
  onSend: () => void;
};

const NEAR_BOTTOM_PX = 64;

export function ConversationThread({
  conversation,
  conversationId,
  messages,
  loading,
  loadingOlder,
  hasOlder,
  error,
  olderError,
  draft,
  sending,
  handledBusy,
  handledError,
  onBack,
  onRetry,
  onLoadOlder,
  onMarkHandled,
  onDraftChange,
  onSend,
}: ConversationThreadProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const prevConvRef = useRef<string | null>(null);
  const prevHighestSeqRef = useRef<bigint>(0n);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    nearBottomRef.current = true;
    setHasNewMessages(false);
  };

  useEffect(() => {
    const highestStr = highestMessageSeq(messages);
    const highest = highestStr ? seqAsBigInt(highestStr) : 0n;
    const switched = prevConvRef.current !== conversationId;

    if (switched) {
      prevConvRef.current = conversationId;
      prevHighestSeqRef.current = highest;
      nearBottomRef.current = true;
      setHasNewMessages(false);
      if (messages.length > 0) scrollToBottom();
      return;
    }

    if (highest > prevHighestSeqRef.current) {
      const newest = messages.at(-1);
      const isInitialFill = prevHighestSeqRef.current === 0n;
      prevHighestSeqRef.current = highest;
      if (isInitialFill || nearBottomRef.current || newest?.senderType === "staff") {
        scrollToBottom();
      } else {
        setHasNewMessages(true);
      }
    }
  }, [conversationId, messages]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
    nearBottomRef.current = nearBottom;
    if (nearBottom) setHasNewMessages(false);
  };

  return (
    <section aria-label="Nội dung hội thoại" className="hs-shop-inbox__thread-pane">
      <header className="hs-shop-inbox__thread-header">
        <Button
          aria-label="Quay lại danh sách hội thoại"
          className="hs-shop-inbox__back"
          onClick={onBack}
          size="sm"
          variant="secondary"
        >
          <FaArrowLeft aria-hidden="true" />
        </Button>

        <div className="hs-shop-inbox__thread-title">
          <h3 ref={titleRef} tabIndex={-1}>{conversation?.customer.name ?? `Hội thoại #${conversationId}`}</h3>
          {conversation && (
            <StatusBadge status={conversation.needsReply ? "warning" : "success"}>
              {conversation.needsReply ? "Cần trả lời" : "Đã xử lý"}
            </StatusBadge>
          )}
        </div>

        {conversation?.needsReply && (
          <Button
            disabled={loading || sending}
            loading={handledBusy}
            // The button goes away once this works. Keep the keyboard in the conversation.
            onClick={() => { titleRef.current?.focus(); onMarkHandled(); }}
            size="sm"
            variant="secondary"
          >
            <FaCheck aria-hidden="true" /> Đã xử lý
          </Button>
        )}
      </header>

      {handledError && <div className="hs-shop-inbox__alert" role="alert">{handledError}</div>}

      <div className="hs-shop-inbox__messages-wrap">
        <div
          aria-live="polite"
          className="hs-shop-inbox__messages"
          onScroll={handleScroll}
          ref={scrollRef}
          tabIndex={0}
        >
          {loading && <FeedbackState message="Đang tải tin nhắn..." state="loading" title="Đang tải" />}
          {!loading && error && (
            <FeedbackState
              action={<Button onClick={onRetry} size="sm" variant="secondary">Thử lại</Button>}
              message={error}
              state="error"
              title="Không tải được hội thoại"
            />
          )}

          {!loading && !error && hasOlder && (
            <div className="hs-shop-inbox__older">
              {olderError && <p className="hs-shop-inbox__alert" role="alert">{olderError}</p>}
              <Button loading={loadingOlder} onClick={onLoadOlder} size="sm" variant="secondary">
                Tải tin cũ hơn
              </Button>
            </div>
          )}

          {!loading && !error && messages.length === 0 && (
            <FeedbackState message="Hội thoại chưa có tin nhắn nào." state="empty" title="Chưa có tin nhắn" />
          )}

          {!loading && !error && messages.length > 0 && (
            <ol className="hs-shop-inbox__message-list">
              {messages.map((message) => (
                <li
                  className={`hs-shop-inbox__msg hs-shop-inbox__msg--${message.senderType}`}
                  key={message.id}
                >
                  <div className="hs-shop-inbox__msg-meta">
                    <span className="hs-shop-inbox__sender">{senderLabel(message.senderType, message.senderName)}</span>
                    <time dateTime={message.createdAt}>{vietnamDateTime(message.createdAt, "short")}</time>
                  </div>
                  <p className="hs-shop-inbox__msg-body">{message.content}</p>
                </li>
              ))}
            </ol>
          )}
        </div>

        {hasNewMessages && (
          <Button className="hs-shop-inbox__new-btn" onClick={scrollToBottom} size="sm" variant="primary">
            Tin mới
          </Button>
        )}
      </div>

      <ReplyComposer
        disabled={loading || Boolean(error)}
        draft={draft}
        onChange={onDraftChange}
        onSend={onSend}
        sending={sending}
      />
    </section>
  );
}
