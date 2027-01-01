import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { SESSION_IDLE_MS } from "../../config/session";
import { useVisibleInterval } from "../../hooks/usePolledCount";
import { expire, tokenKey } from "../../middlewares/sessionRenewal";
import { parseV2EntityId } from "../../services/database-v2.contract";
import {
  getShopConversationMessages,
  listShopConversations,
  markShopConversationHandled,
  sendShopReply,
  shopInboxProblem,
  type InboxConversation,
  type InboxFilter,
  type InboxMessage,
} from "../../services/shopInboxService";
import { idleDurationMs } from "../../utils/userActivity";
import {
  applyConversationListUpdate,
  applyThreadRefresh,
  EMPTY_DRAFT,
  highestMessageSeq,
  MAX_REPLY_LENGTH,
  mergeConversationPages,
  mergeSortedMessages,
  newClientMessageId,
  patchConversationAfterReply,
  seqAsBigInt,
  type DraftState,
} from "./inboxUtils";

const LIST_REFRESH_MS = 30_000;
const THREAD_REFRESH_MS = 10_000;

export function useShopInbox(onCountSync?: () => void) {
  const [params, setParams] = useSearchParams();
  const selectedId = parseV2EntityId(params.get("conversation"));
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const [filter, setFilter] = useState<InboxFilter>("needs_reply");
  const [typedSearch, setTypedSearch] = useState("");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listLoadingMore, setListLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);

  const [activeConversation, setActiveConversation] = useState<InboxConversation | null>(null);
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [nextBeforeSeq, setNextBeforeSeq] = useState<string | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [handledBusy, setHandledBusy] = useState(false);
  const [handledError, setHandledError] = useState<string | null>(null);
  const [sendingByConv, setSendingByConv] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});

  const listReqRef = useRef(0);
  const threadReqRef = useRef(0);
  const listInFlightRef = useRef<AbortController | null>(null);
  const threadInFlightRef = useRef<AbortController | null>(null);
  const conversationsRef = useRef<InboxConversation[]>([]);
  conversationsRef.current = conversations;
  const messagesRef = useRef<InboxMessage[]>([]);
  messagesRef.current = messages;
  const nextBeforeSeqRef = useRef<string | null>(null);
  nextBeforeSeqRef.current = nextBeforeSeq;
  const activeConvRef = useRef<InboxConversation | null>(null);
  activeConvRef.current = activeConversation;
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const sendingRef = useRef<Set<string>>(new Set());
  const handledRef = useRef(false);
  const onCountSyncRef = useRef(onCountSync);
  onCountSyncRef.current = onCountSync;

  useEffect(() => {
    const trimmed = typedSearch.trim();
    if (trimmed === search) return;
    const timer = window.setTimeout(() => setSearch(trimmed), 300);
    return () => window.clearTimeout(timer);
  }, [typedSearch, search]);

  const checkIdle = useCallback((): boolean => {
    if (idleDurationMs() < SESSION_IDLE_MS) return false;
    const token = sessionStorage.getItem(tokenKey("admin"));
    if (token) expire("admin", token);
    return true;
  }, []);

  const fetchList = useCallback(async (mode: "initial" | "refresh" | "more", before?: string) => {
    if (mode === "refresh" && (listInFlightRef.current || document.visibilityState === "hidden" || checkIdle())) return;
    if (mode !== "refresh") listInFlightRef.current?.abort();
    const controller = new AbortController();
    const reqId = ++listReqRef.current;
    listInFlightRef.current = controller;
    if (mode === "initial") { setListLoading(true); setListError(null); }
    if (mode !== "refresh") setMoreError(null);
    if (mode === "more") setListLoadingMore(true);
    try {
      const limit = mode === "refresh" ? Math.min(100, Math.max(20, conversationsRef.current.length)) : 20;
      const page = await listShopConversations({ filter, q: search, before, limit }, controller.signal);
      if (controller.signal.aborted || reqId !== listReqRef.current) return;
      setConversations((current) => mode === "more" ? mergeConversationPages(current, page.conversations) : page.conversations);
      setNextCursor(page.nextCursor);
      setListError(null);
    } catch (error) {
      if (controller.signal.aborted || reqId !== listReqRef.current) return;
      const problem = shopInboxProblem(error, "Chưa tải được danh sách hội thoại.");
      if (mode === "initial") setListError(problem);
      if (mode === "more") setMoreError(problem);
    } finally {
      if (listInFlightRef.current === controller) listInFlightRef.current = null;
      if (reqId === listReqRef.current) { setListLoading(false); setListLoadingMore(false); }
    }
  }, [filter, search, checkIdle]);

  useEffect(() => {
    void fetchList("initial");
    return () => { listInFlightRef.current?.abort(); listInFlightRef.current = null; };
  }, [fetchList]);

  useVisibleInterval(() => void fetchList("refresh"), LIST_REFRESH_MS, { scope: "admin" });

  const fetchThread = useCallback(async (conversationId: string, mode: "initial" | "refresh" | "older", beforeSeq?: string) => {
    if (mode === "refresh" && (threadInFlightRef.current || document.visibilityState === "hidden" || checkIdle())) return;
    if (mode === "initial") threadInFlightRef.current?.abort();
    const controller = new AbortController();
    const reqId = ++threadReqRef.current;
    threadInFlightRef.current = controller;
    if (mode === "initial") { setThreadLoading(true); setThreadError(null); setHandledError(null); }
    if (mode !== "refresh") setOlderError(null);
    if (mode === "older") setLoadingOlder(true);
    try {
      const page = await getShopConversationMessages(conversationId, beforeSeq, controller.signal);
      if (controller.signal.aborted || reqId !== threadReqRef.current || selectedIdRef.current !== conversationId) return;
      setActiveConversation(page.conversation);
      if (mode === "refresh") {
        const refreshed = applyThreadRefresh(messagesRef.current, page.messages, page.nextBeforeSeq, nextBeforeSeqRef.current);
        setMessages(refreshed.messages);
        setNextBeforeSeq(refreshed.nextBeforeSeq);
      } else {
        setMessages((current) => mode === "initial" ? mergeSortedMessages([], page.messages) : mergeSortedMessages(current, page.messages));
        setNextBeforeSeq(page.nextBeforeSeq);
      }
      setThreadError(null);
    } catch (error) {
      if (controller.signal.aborted || reqId !== threadReqRef.current || selectedIdRef.current !== conversationId) return;
      const problem = shopInboxProblem(error, "Chưa tải được tin nhắn của hội thoại này.");
      if (mode === "initial") setThreadError(problem);
      if (mode === "older") setOlderError(problem);
    } finally {
      if (threadInFlightRef.current === controller) threadInFlightRef.current = null;
      if (reqId === threadReqRef.current && selectedIdRef.current === conversationId) { setThreadLoading(false); setLoadingOlder(false); }
    }
  }, [checkIdle]);

  useEffect(() => {
    threadInFlightRef.current?.abort();
    threadInFlightRef.current = null;
    threadReqRef.current += 1;
    setMessages([]);
    setNextBeforeSeq(null);
    setThreadError(null);
    setHandledError(null);
    if (!selectedId) { setActiveConversation(null); setThreadLoading(false); return; }
    setActiveConversation((current) => current?.id === selectedId ? current : conversations.find((item) => item.id === selectedId) ?? null);
    void fetchThread(selectedId, "initial");
    return () => { threadInFlightRef.current?.abort(); threadInFlightRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, fetchThread]);

  useVisibleInterval(
    () => { if (selectedId) void fetchThread(selectedId, "refresh"); },
    THREAD_REFRESH_MS,
    { enabled: Boolean(selectedId), scope: "admin" },
  );

  const selectConversation = (id: string) => setParams({ tab: "messages", conversation: id });
  const closeConversation = () => setParams({ tab: "messages" });

  const updateDraft = (conversationId: string, text: string) => {
    setDrafts((current) => {
      const prev = current[conversationId] ?? EMPTY_DRAFT;
      return { ...current, [conversationId]: { ...prev, text, error: null } };
    });
  };

  const sendReply = async () => {
    const convId = selectedIdRef.current;
    if (!convId || sendingRef.current.has(convId)) return;
    const currentDraft = draftsRef.current[convId] ?? EMPTY_DRAFT;
    const trimmed = currentDraft.text.trim();
    if (!trimmed || trimmed.length > MAX_REPLY_LENGTH) return;

    const pending = currentDraft.pending && currentDraft.pending.content === trimmed
      ? currentDraft.pending
      : { content: trimmed, clientMessageId: newClientMessageId() };
    const seenSeq = highestMessageSeq(messagesRef.current) ?? activeConvRef.current?.lastMessage.seq;

    sendingRef.current.add(convId);
    setSendingByConv((current) => ({ ...current, [convId]: true }));
    setDrafts((current) => ({ ...current, [convId]: { text: currentDraft.text, pending, error: null } }));
    try {
      const created = await sendShopReply(convId, { clientMessageId: pending.clientMessageId, content: trimmed, ...(seenSeq ? { seenSeq } : {}) });
      // Any other number means messages we have not read, or a retry of a reply that was already stored.
      const isNext = !seenSeq || seqAsBigInt(created.seq) === seqAsBigInt(seenSeq) + 1n;
      setDrafts((current) => ({ ...current, [convId]: EMPTY_DRAFT }));
      if (isNext) {
        if (selectedIdRef.current === convId) {
          setMessages((current) => mergeSortedMessages(current, [created]));
          setActiveConversation((current) => current?.id === convId ? patchConversationAfterReply(current, created) : current);
        }
        setConversations((current) => {
          const target = current.find((item) => item.id === convId);
          return target ? applyConversationListUpdate(current, filter, patchConversationAfterReply(target, created)) : current;
        });
      } else {
        void fetchList("refresh");
      }
      onCountSyncRef.current?.();
      if (selectedIdRef.current === convId) {
        threadInFlightRef.current?.abort();
        threadInFlightRef.current = null;
        void fetchThread(convId, "refresh");
      }
    } catch (error) {
      const message = shopInboxProblem(error, "Không gửi được tin nhắn. Hãy thử gửi lại.");
      setDrafts((current) => ({ ...current, [convId]: { text: current[convId]?.text ?? currentDraft.text, pending, error: message } }));
    } finally {
      sendingRef.current.delete(convId);
      setSendingByConv((current) => ({ ...current, [convId]: false }));
    }
  };

  const markHandled = async () => {
    const conv = activeConvRef.current;
    if (!conv || handledRef.current) return;
    const seq = highestMessageSeq(messagesRef.current) ?? conv.lastMessage.seq;
    handledRef.current = true; setHandledBusy(true); setHandledError(null);
    try {
      const updated = await markShopConversationHandled(conv.id, seq);
      if (selectedIdRef.current === conv.id) setActiveConversation(updated);
      setConversations((current) => applyConversationListUpdate(current, filter, updated));
      onCountSyncRef.current?.();
    } catch (error) {
      setHandledError(shopInboxProblem(error, "Chưa đánh dấu đã xử lý được. Hãy thử lại."));
    } finally {
      handledRef.current = false; setHandledBusy(false);
    }
  };

  const activeDraft = selectedId ? drafts[selectedId] ?? EMPTY_DRAFT : EMPTY_DRAFT;
  const sending = Boolean(selectedId && sendingByConv[selectedId]);

  return {
    selectedId, filter, setFilter, typedSearch, setTypedSearch,
    conversations, nextCursor, listLoading, listLoadingMore, listError, moreError,
    activeConversation, messages, nextBeforeSeq, threadLoading, loadingOlder, threadError, olderError,
    activeDraft, sending, handledBusy, handledError,
    selectConversation, closeConversation, updateDraft, sendReply, markHandled,
    retryList: () => void fetchList("initial"),
    loadMoreList: () => { if (nextCursor && !listLoadingMore) void fetchList("more", nextCursor); },
    retryThread: () => { if (selectedId) void fetchThread(selectedId, "initial"); },
    loadOlderMessages: () => { if (selectedId && nextBeforeSeq && !loadingOlder) void fetchThread(selectedId, "older", nextBeforeSeq); },
  };
}
