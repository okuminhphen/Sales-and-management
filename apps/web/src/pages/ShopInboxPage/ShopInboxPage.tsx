import { AdminPageHeader } from "../../components/admin/AdminOperations";
import { FeedbackState, Surface } from "../../components/ui";
import { ConversationList } from "./ConversationList";
import { ConversationThread } from "./ConversationThread";
import { useShopInbox } from "./useShopInbox";
import "./ShopInboxPage.scss";

export type ShopInboxPageProps = {
  onCountSync?: () => void;
};

const ShopInboxPage = ({ onCountSync }: ShopInboxPageProps) => {
  const inbox = useShopInbox(onCountSync);

  return (
    <section className="hs-shop-inbox">
      <AdminPageHeader
        description="Trả lời tin nhắn khách hàng và đánh dấu các hội thoại đã xử lý."
        eyebrow="Hỗ trợ khách hàng"
        title="Tin nhắn"
      />

      <Surface className={`hs-shop-inbox__shell${inbox.selectedId ? " is-thread-open" : ""}`}>
        <ConversationList
          conversations={inbox.conversations}
          error={inbox.listError}
          moreError={inbox.moreError}
          filter={inbox.filter}
          hasMore={Boolean(inbox.nextCursor)}
          loading={inbox.listLoading}
          loadingMore={inbox.listLoadingMore}
          onFilterChange={inbox.setFilter}
          onLoadMore={inbox.loadMoreList}
          onRetry={inbox.retryList}
          onSearchChange={inbox.setTypedSearch}
          onSelect={inbox.selectConversation}
          search={inbox.typedSearch}
          selectedId={inbox.selectedId}
        />

        {inbox.selectedId ? (
          <ConversationThread
            conversation={inbox.activeConversation}
            conversationId={inbox.selectedId}
            draft={inbox.activeDraft}
            error={inbox.threadError}
            olderError={inbox.olderError}
            handledBusy={inbox.handledBusy}
            handledError={inbox.handledError}
            hasOlder={Boolean(inbox.nextBeforeSeq)}
            loading={inbox.threadLoading}
            loadingOlder={inbox.loadingOlder}
            messages={inbox.messages}
            onBack={inbox.closeConversation}
            onDraftChange={(text) => inbox.updateDraft(inbox.selectedId!, text)}
            onLoadOlder={inbox.loadOlderMessages}
            onMarkHandled={() => void inbox.markHandled()}
            onRetry={inbox.retryThread}
            onSend={() => void inbox.sendReply()}
            sending={inbox.sending}
          />
        ) : (
          <div className="hs-shop-inbox__empty-thread">
            <FeedbackState
              message="Chọn một hội thoại bên trái để xem nội dung và trả lời khách hàng."
              state="empty"
              title="Chưa chọn hội thoại"
            />
          </div>
        )}
      </Surface>
    </section>
  );
};

export default ShopInboxPage;
