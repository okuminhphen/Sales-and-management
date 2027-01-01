import { renewable, sameLogin } from "../../config/session";
import { renewSession } from "../../middlewares/sessionRenewal";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { io, type Socket } from "socket.io-client";
import { Card, Form, Button, InputGroup } from "react-bootstrap";
import { FaPaperPlane, FaComments, FaTimes } from "react-icons/fa";
import { useSelector } from "react-redux";
import { shopKey } from "../../config/shop";
import { useShop } from "../../providers/ShopProvider";
import {
  createConversation,
  getMessages,
  sendMessage,
  type ChatHistoryPage,
  type ChatMessageDto,
  type ConversationDto,
} from "../../services/chatService";
import { toast } from "react-toastify";
import { BACKEND_WEBHOOK } from "../../config/constants";
import type { RootState } from "../../store/store";
import { parseV2EntityId } from "../../services/database-v2.contract";
import "./ChatRealTime.scss";

interface ChatRealTimeProps {
  isOpen?: boolean;
  onToggle?: (open: boolean) => void;
  onOpen?: () => void;
}

const historyCursor = (data: ChatHistoryPage): string | null => {
  if (data.pagination && data.pagination.nextBeforeSeq === undefined) throw new TypeError("Invalid message history cursor");
  const cursor = data.pagination?.nextBeforeSeq;
  if (cursor === undefined || cursor === null) return null;
  if (!parseV2EntityId(cursor)) throw new TypeError("Invalid message history cursor");
  return cursor;
};

const messageSequence = (message: ChatMessageDto): bigint => {
  const seq = parseV2EntityId(message.seq);
  return seq ? BigInt(seq) : 0n;
};
const highestSequence = (messages: ChatMessageDto[]): bigint => messages.reduce((highest, message) => {
  const seq = messageSequence(message); return seq > highest ? seq : highest;
}, 0n);

const ChatRealTime = ({ isOpen: isOpenProp, onToggle, onOpen }: ChatRealTimeProps) => {
  const { storeId } = useShop();
  const { currentUser } = useSelector((state: RootState) => state.user);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [selectedConversation, setSelectedConversation] = useState<ConversationDto | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const messagesRef = useRef<ChatMessageDto[]>([]);
  const [nextBeforeSeq, setNextBeforeSeq] = useState<string | null>(null);
  const [olderLoading, setOlderLoading] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const olderBusy = useRef(false);
  const syncBusy = useRef(false);
  const syncRequested = useRef(false);
  const syncAnchor = useRef<bigint | null>(null);
  const scrollForUpdate = useRef(true);
  const initialBusy = useRef(false);
  const loadRequest = useRef(0);
  const generation = useRef(0);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const pendingMessage = useRef<{ message: string; clientMessageId: string } | null>(null);
  const conversationRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const [loadError, setLoadError] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);
  const currentUserId = currentUser?.userId;
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; ++generation.current; }; }, []);

  const mergeMessages = (incoming: ChatMessageDto[], conversationId: string, scroll = true) => {
    const values = [...new Map([...messagesRef.current, ...incoming]
      .filter(message => message.conversationId === conversationId).map(message => [message.id, message])).values()]
      .sort((left, right) => {
        const a = messageSequence(left); const b = messageSequence(right);
        return a < b ? -1 : a > b ? 1 : 0;
      });
    messagesRef.current = values;
    scrollForUpdate.current = scroll;
    setMessages(values);
  };

  const readHistory = async (conversationId: string, beforeSeq?: string) => {
    const response = beforeSeq === undefined ? await getMessages(conversationId) : await getMessages(conversationId, beforeSeq);
    if (Number(response.data.EC) !== 0 || !Array.isArray(response.data.DT)) throw new TypeError("Invalid message history");
    const next = historyCursor(response.data);
    if (next && beforeSeq && BigInt(next) >= BigInt(beforeSeq)) throw new TypeError("Message history cursor did not advance");
    return { messages: response.data.DT, next };
  };

  /** Resolves to true once every missed message is on screen. */
  const reconcileHistory = async (conversationId: string): Promise<boolean> => {
    if (!active.current || conversationRef.current !== conversationId) return false;
    if (initialBusy.current || syncBusy.current) { syncRequested.current = true; return false; }
    syncRequested.current = false; syncBusy.current = true;
    const requestGeneration = generation.current;
    const current = () => active.current && requestGeneration === generation.current && conversationRef.current === conversationId;
    const lastKnown = syncAnchor.current ?? highestSequence(messagesRef.current);
    syncAnchor.current = lastKnown;
    setSyncLoading(true); setSyncError(false);
    try {
      let cursor: string | undefined;
      // Fetch sequential pages only until the already loaded messages overlap.
      // This recovers an offline gap larger than 50 without loading all history.
      do {
        const page = await readHistory(conversationId, cursor);
        if (!current()) return false;
        mergeMessages(page.messages, conversationId);
        if (lastKnown === 0n) { setNextBeforeSeq(page.next); break; }
        if (!page.next || BigInt(page.next) <= lastKnown) break;
        cursor = page.next;
      } while (current());
      if (current() && !syncRequested.current) syncAnchor.current = null;
      return current();
    } catch { if (current()) setSyncError(true); return false; }
    finally {
      if (current()) {
        syncBusy.current = false; setSyncLoading(false);
        if (syncRequested.current) void reconcileHistory(conversationId);
      }
    }
  };

  const retrySync = async () => {
    // HTTP answers first: an expired session goes to the usual sign-in flow.
    if (conversationRef.current && await reconcileHistory(conversationRef.current)) socket?.connect();
  };

  const loadOlder = async () => {
    const conversationId = conversationRef.current;
    if (!conversationId || !nextBeforeSeq || olderBusy.current || initialBusy.current) return;
    olderBusy.current = true; setOlderLoading(true); setOlderError(false);
    const requestGeneration = generation.current;
    const current = () => active.current && requestGeneration === generation.current && conversationRef.current === conversationId;
    try {
      const page = await readHistory(conversationId, nextBeforeSeq);
      if (!current()) return;
      mergeMessages(page.messages, conversationId, false);
      setNextBeforeSeq(page.next);
    } catch { if (current()) setOlderError(true); }
    finally { if (current()) { olderBusy.current = false; setOlderLoading(false); } }
  };

  // Sử dụng prop từ App.js hoặc fallback về state nội bộ
  const isOpen = isOpenProp !== undefined ? isOpenProp : false;

  // Kết nối socket khi component mount
  useEffect(() => {
    const token = sessionStorage.getItem(shopKey("token"));
    if (!currentUserId || !token) {
      setSocket(null);
      return;
    }

    let disposed = false;
    let lastAction = 0;
    let expired = false;
    let triedRenewal = false;
    let connectedToken = token;
    const activity = () => { lastAction = Date.now(); };
    const actions = ["pointerdown", "keydown", "input", "wheel", "touchstart"];
    actions.forEach(name => window.addEventListener(name, activity, { passive: true }));
    const s = io(BACKEND_WEBHOOK, {
      transports: ["websocket"],
      auth: {
        // Socket.IO serializes auth again for every handshake, including automatic reconnection.
        get token() {
          const current = sessionStorage.getItem(shopKey("token"));
          connectedToken = current && sameLogin(current, token) ? current : "";
          return connectedToken;
        },
        ...(storeId && { storeId }),
      },
      withCredentials: true,
      autoConnect: false,
    });

    s.on("newMessage", (msg: ChatMessageDto) => {
      if (!active.current || !conversationRef.current || msg?.conversationId !== conversationRef.current) return;
      mergeMessages([msg], msg.conversationId);
    });
    // The library reconnects after a network failure, but not once the server
    // ended or refused the connection.
    let connectTimer = window.setTimeout(() => s.connect(), 0);
    const connectIn = (delay: number) => {
      window.clearTimeout(connectTimer);
      connectTimer = window.setTimeout(() => s.connect(), delay);
    };
    const resume = async () => {
      if (triedRenewal || !lastAction || Date.now() - lastAction >= 7_200_000 || !renewable(connectedToken)) {
        setSyncError(true);
        return;
      }
      triedRenewal = true;
      try {
        await renewSession("customer", connectedToken, "socket");
        if (!disposed) s.connect();
      } catch { if (!disposed) setSyncError(true); }
    };
    s.on("session_expired", () => { expired = true; });
    if (renewable(token)) s.on("connect", () => { triedRenewal = false; expired = false; });
    s.on("disconnect", (reason) => {
      if (reason === "io server disconnect") {
        if (expired) void resume();
        else connectIn(1_000);
      }
      // HTTP acknowledgements can arrive while the socket is offline. They
      // must not move the boundary past replies we still need to recover.
      if (active.current && syncAnchor.current === null) syncAnchor.current = highestSequence(messagesRef.current);
    });

    s.on("connect_error", (error) => {
      if (s.active) return;
      if (error.message === "AUTHORIZATION_UNAVAILABLE") connectIn(5_000);
      else if (error.message === "UNAUTHORIZED" && renewable(connectedToken)) void resume();
      else setSyncError(true);
    });

    setSocket(s);
    return () => {
      disposed = true;
      actions.forEach(name => window.removeEventListener(name, activity));
      window.clearTimeout(connectTimer);
      s.disconnect();
    };
  }, [currentUserId]);

  // Load conversations khi có user
  useEffect(() => {
    if (currentUserId) {
      loadConversation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId]);

  // Join room khi chọn conversation
  useEffect(() => {
    if (!socket || !selectedConversation) return;

    const join = () => {
      if (active.current && conversationRef.current === selectedConversation.id) socket.emit("join", selectedConversation.id);
    };
    const reconnect = () => {
      join();
      void reconcileHistory(selectedConversation.id);
    };
    socket.on("connect", reconnect);
    join();

    return () => {
      socket.off?.("connect", reconnect);
      socket.emit("leave", selectedConversation.id);
    };
  }, [socket, selectedConversation]);

  // Auto scroll to bottom khi có message mới
  useEffect(() => {
    if (scrollForUpdate.current) scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const loadConversation = async () => {
    const request = ++loadRequest.current;
    const requestGeneration = generation.current;
    const current = () => active.current && request === loadRequest.current && requestGeneration === generation.current;
    initialBusy.current = true;
    try {
      setLoading(true);
      setLoadError(false);
      // Opening is idempotent for the authenticated customer and replaces the
      // removed legacy /conversation/user/:id lookup.
      const created = await createConversation();
      if (!current()) return;
      if (Number(created.data.EC) !== 0 || !created.data.DT?.id) {
        setLoadError(true);
        toast.error("Không thể tải cuộc trò chuyện");
        return;
      }
      const conversation = created.data.DT;
      conversationRef.current = conversation.id;
      setSelectedConversation(conversation);
      const history = await readHistory(conversation.id);
      if (!current()) return;
      if (syncAnchor.current === 0n) syncAnchor.current = highestSequence(history.messages);
      mergeMessages(history.messages, conversation.id);
      setNextBeforeSeq(history.next);
    } catch (error) {
      if (current()) { setLoadError(true); toast.error("Không thể tải cuộc trò chuyện"); }
    } finally {
      if (current()) {
        initialBusy.current = false; setLoading(false);
        if (syncRequested.current && conversationRef.current) void reconcileHistory(conversationRef.current);
      }
    }
  };

  const handleSendMessage = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newMessage.trim() || newMessage.trim().length > 5000 || sendingRef.current || loading || loadError) return;
    sendingRef.current = true;

    setSending(true);
    try {
      let conversation = selectedConversation;
      if (!conversation && currentUserId) {
        const created = await createConversation();
        if (!active.current) return;
        if (Number(created.data.EC) === 0 && created.data.DT?.id) {
          conversation = created.data.DT;
          conversationRef.current = conversation.id;
          setSelectedConversation(conversation);
        } else {
          toast.error("Không thể tạo cuộc trò chuyện");
          return;
        }
      }

      if (!conversation) return;

      const messageData = pendingMessage.current?.message === newMessage.trim() ? pendingMessage.current : {
        message: newMessage.trim(),
        clientMessageId: `chat:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
      };
      pendingMessage.current = messageData;
      // HTTP acknowledgement owns delivery; Socket.IO still streams incoming messages.
      const result = await sendMessage(conversation.id, messageData);
      if (!active.current) return;
      if (+result.data.EC !== 0 || !result.data.DT?.id) throw new Error("Message was not acknowledged");
      const message = result.data.DT as ChatMessageDto;
      mergeMessages([message], conversation.id);
      setNewMessage("");
      pendingMessage.current = null;
      scrollToBottom();
    } catch (error) {
      if (active.current) toast.error("Không thể gửi tin nhắn");
    } finally {
      sendingRef.current = false;
      if (active.current) setSending(false);
    }
  };

  const formatTime = (dateString: string): string => {
    if (!dateString) return "";
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);

    if (minutes < 1) return "Vừa xong";
    if (minutes < 60) return `${minutes} phút trước`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;

    return date.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const isMyMessage = (message: ChatMessageDto): boolean => {
    return message.senderType === "customer";
  };

  const senderText = (senderType: ChatMessageDto["senderType"]): string | null =>
    senderType === "staff" ? "Cửa hàng" : senderType === "assistant" ? "Trợ lý" : senderType === "system" ? "Hệ thống" : null;

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
      if (!wasOpen.current && conversationRef.current && !initialBusy.current) {
        void reconcileHistory(conversationRef.current);
      }
    } else if (wasOpen.current) {
      toggleRef.current?.focus();
    }
    wasOpen.current = Boolean(isOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!currentUserId) return;
    const handleOnline = () => {
      if (conversationRef.current && !initialBusy.current) {
        void reconcileHistory(conversationRef.current);
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[aria-modal="true"]')) onToggle?.(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onToggle]);

  if (!currentUserId) return null;

  return (
    <div className={`chat-widget ${isOpen ? "open" : "closed"}`}>
      {/* Nút toggle */}
      {!isOpen && (
        <Button
          ref={toggleRef}
          aria-label="Mở hỗ trợ trực tuyến"
          className="chat-toggle-btn"
          variant="primary"
          onClick={() => {
            if (onOpen) {
              onOpen();
            } else if (onToggle) {
              onToggle(true);
            }
          }}
        >
          <FaComments aria-hidden="true" size={18} />
          <span className="chat-toggle-btn__label">Hỗ trợ</span>
        </Button>
      )}

      {isOpen && (
        <Card className="chat-box shadow">
          <Card.Header className="d-flex justify-content-between align-items-center">
            <div className="d-flex align-items-center">
              <FaComments aria-hidden="true" className="me-2" />
              <div>
                <div className="fw-bold">Hỗ trợ trực tuyến</div>
                <small className="text-muted">Kết nối với hỗ trợ</small>
              </div>
            </div>
            <Button
              aria-label="Đóng hỗ trợ trực tuyến"
              size="sm"
              variant="light"
              onClick={() => {
                if (onToggle) {
                  onToggle(false);
                }
              }}
              className="btn-close-chat"
            >
              <FaTimes aria-hidden="true" />
            </Button>
          </Card.Header>

          <Card.Body className="p-0 d-flex flex-column">
            {/* Messages area */}
            <div className="messages-container flex-grow-1 p-3" aria-live="polite">
              {nextBeforeSeq && !olderError && <Button disabled={olderLoading || loading} onClick={() => void loadOlder()} size="sm" variant="light">{olderLoading ? "Đang tải tin nhắn cũ..." : "Tải tin nhắn cũ hơn"}</Button>}
              {olderError && <p role="alert">Chưa tải được tin nhắn cũ. <Button disabled={olderLoading} onClick={() => void loadOlder()} size="sm" variant="light">Thử tải lại tin nhắn cũ</Button></p>}
              {syncLoading && <p role="status">Đang đồng bộ hội thoại...</p>}
              {messages.length > 0 ? (
                messages.map((message) => {
                  const isMyMsg = isMyMessage(message);
                  return (
                    <div
                      key={message.id}
                      className={`message-wrapper mb-3 ${
                        isMyMsg ? "my-message" : "other-message"
                      }`}
                    >
                      <div
                        className={`message-bubble ${
                          isMyMsg ? "sent" : "received"
                        }`}
                      >
                        {senderText(message.senderType) && (
                          <div className="message-sender">{senderText(message.senderType)}</div>
                        )}
                        <div className="message-content">{message.message}</div>
                        <div className="message-time">
                          {formatTime(message.createdAt)}
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-4 text-muted small">
                  Bắt đầu cuộc trò chuyện với chúng tôi!
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input area */}
            <div className="message-input-area p-3 border-top">
              <Form onSubmit={handleSendMessage}>
                <InputGroup>
                  <Form.Control
                    ref={inputRef}
                    maxLength={5000}
                    aria-label="Tin nhắn hỗ trợ"
                    type="text"
                    placeholder="Nhập tin nhắn..."
                    value={newMessage}
                    disabled={sending}
                    onChange={(e) => setNewMessage(e.target.value)}
                  />
                  <Button
                    aria-label="Gửi tin nhắn"
                    variant="primary"
                    type="submit"
                    disabled={loading || loadError || sending || !newMessage.trim()}
                  >
                    <FaPaperPlane aria-hidden="true" />
                  </Button>
                </InputGroup>
              </Form>
              {syncError && <p role="alert">Chưa đồng bộ được các tin nhắn mới. <Button disabled={syncLoading} onClick={() => void retrySync()} size="sm" variant="light">Thử đồng bộ hội thoại</Button></p>}
              {loadError && <p role="alert">Chưa tải được hội thoại. <Button disabled={loading} onClick={() => void loadConversation()}>Thử tải lại hội thoại</Button></p>}
            </div>
          </Card.Body>
        </Card>
      )}
    </div>
  );
};

const SessionChat = (props: ChatRealTimeProps) => {
  const { currentUser } = useSelector((state: RootState) => state.user);
  return <ChatRealTime key={currentUser?.userId ?? "guest"} {...props} />;
};
export default SessionChat;
