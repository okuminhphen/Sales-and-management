import { useId } from "react";
import { FaSearch } from "react-icons/fa";

import { Button, FeedbackState, StatusBadge } from "../../components/ui";
import type { InboxConversation, InboxFilter } from "../../services/shopInboxService";
import { vietnamDateTime } from "../../utils/vietnamDay";
import { previewSenderPrefix } from "./inboxUtils";

export type ConversationListProps = {
  conversations: InboxConversation[];
  filter: InboxFilter;
  search: string;
  selectedId: string | null;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  moreError: string | null;
  hasMore: boolean;
  onFilterChange: (filter: InboxFilter) => void;
  onSearchChange: (value: string) => void;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onLoadMore: () => void;
};

export function ConversationList({
  conversations,
  filter,
  search,
  selectedId,
  loading,
  loadingMore,
  error,
  moreError,
  hasMore,
  onFilterChange,
  onSearchChange,
  onSelect,
  onRetry,
  onLoadMore,
}: ConversationListProps) {
  const searchId = useId();

  return (
    <section aria-label="Danh sách hội thoại" className="hs-shop-inbox__list-pane">
      <div className="hs-shop-inbox__list-controls">
        <div className="hs-shop-inbox__filters" role="group" aria-label="Lọc hội thoại">
          <Button
            aria-pressed={filter === "needs_reply"}
            onClick={() => onFilterChange("needs_reply")}
            size="sm"
            variant={filter === "needs_reply" ? "primary" : "secondary"}
          >
            Cần trả lời
          </Button>
          <Button
            aria-pressed={filter === "all"}
            onClick={() => onFilterChange("all")}
            size="sm"
            variant={filter === "all" ? "primary" : "secondary"}
          >
            Tất cả
          </Button>
        </div>

        <div className="hs-shop-inbox__search">
          <label className="hs-visually-hidden" htmlFor={searchId}>Tìm theo tên khách hàng</label>
          <FaSearch aria-hidden="true" />
          <input
            id={searchId}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Tìm theo tên khách"
            type="search"
            value={search}
          />
        </div>
      </div>

      <div className="hs-shop-inbox__list-scroll">
        {loading && <FeedbackState message="Đang tải danh sách hội thoại..." state="loading" title="Đang tải" />}
        {!loading && error && (
          <FeedbackState
            action={<Button onClick={onRetry} size="sm" variant="secondary">Thử lại</Button>}
            message={error}
            state="error"
            title="Không tải được hộp thư"
          />
        )}
        {!loading && !error && conversations.length === 0 && (
          <FeedbackState
            message={filter === "needs_reply" ? "Hiện không có hội thoại nào cần trả lời." : "Chưa có hội thoại nào phù hợp."}
            state="empty"
            title="Không có hội thoại"
          />
        )}

        {!loading && !error && conversations.length > 0 && (
          <ul className="hs-shop-inbox__list">
            {conversations.map((conversation) => {
              const active = conversation.id === selectedId;
              return (
                <li key={conversation.id}>
                  <button
                    aria-current={active ? "true" : undefined}
                    className={`hs-shop-inbox__row${active ? " is-active" : ""}${conversation.needsReply ? " is-unread" : ""}`}
                    data-conversation={conversation.id}
                    onClick={() => onSelect(conversation.id)}
                    type="button"
                  >
                    <div className="hs-shop-inbox__row-top">
                      <strong>{conversation.customer.name}</strong>
                      <time dateTime={conversation.lastMessage.createdAt}>
                        {vietnamDateTime(conversation.lastMessage.createdAt, "short")}
                      </time>
                    </div>
                    <p className="hs-shop-inbox__preview">
                      <span>{previewSenderPrefix(conversation.lastMessage.senderType)}: </span>
                      {conversation.lastMessage.preview}
                    </p>
                    {conversation.needsReply && (
                      <div className="hs-shop-inbox__row-meta">
                        <StatusBadge status="warning">Cần trả lời</StatusBadge>
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {!loading && !error && hasMore && (
          <div className="hs-shop-inbox__more">
            {moreError && <p className="hs-shop-inbox__alert" role="alert">{moreError}</p>}
            <Button loading={loadingMore} onClick={onLoadMore} size="sm" variant="secondary">
              Tải thêm
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
