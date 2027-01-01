import { type FormEvent, useEffect, useRef, useState } from "react";
import { FaRobot, FaTimes } from "react-icons/fa";
import { useShop } from "../../providers/ShopProvider";
import { shopPath } from "../../config/shop";
import { sendMessage } from "../../services/chatBotService";
import { formatV2Money, parseV2EntityId } from "../../services/database-v2.contract";
import type { ChatbotProductPayload } from "../../types/chatbot";
import "./Bot.scss";

type BotProps = {
  isOpen: boolean;
  onToggle: (open: boolean) => void;
  onOpen: () => void;
};

type ProductCard = {
  id: string;
  name: string;
  description: string;
  price: string | null;
  imageUrl: string | null;
};

type ChatMessage = {
  id: string;
  sender: "user" | "bot";
  text: string;
  products?: ProductCard[];
};

const toImageUrl = (value: unknown): string | null => {
  if (typeof value === "string") {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
    } catch {
      return null;
    }
  }

  if (Array.isArray(value)) return toImageUrl(value[0]);
  if (value && typeof value === "object" && "url" in value) {
    const url = (value as { url?: unknown }).url;
    return typeof url === "string" && url.trim() ? url : null;
  }
  return null;
};

const toProductCard = (product: ChatbotProductPayload): ProductCard | null => {
  const id = product.id ?? product.product_id;
  const parsedId = parseV2EntityId(id);
  if (!parsedId || !product.name) return null;

  return {
    id: parsedId,
    name: product.name,
    description: product.description ?? "",
    price: formatV2Money(product.price),
    imageUrl: toImageUrl(product.images ?? product.image),
  };
};

const Bot = ({ isOpen, onToggle, onOpen }: BotProps) => {
  const { name } = useShop();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const active = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
    else if (wasOpen.current) toggleRef.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  const handleSendMessage = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const message = inputMessage.trim();
    if (!message || message.length > 2000 || sendingRef.current) return;
    sendingRef.current = true;
    const outgoingId = crypto.randomUUID();

    setMessages((previous) => [
      ...previous,
      { id: outgoingId, text: message, sender: "user" },
    ]);
    setErrorMessage(null);
    setIsSending(true);

    try {
      const response = await sendMessage(message);
      if (!active.current) return;
      const products = response.data.products.map(toProductCard).filter(
        (product): product is ProductCard => product !== null,
      );
      setMessages((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          text: response.data.reply,
          sender: "bot",
          products,
        },
      ]);
      setInputMessage("");
    } catch {
      if (active.current) {
        setMessages(previous => previous.filter(item => item.id !== outgoingId));
        setErrorMessage("Không thể kết nối trợ lý lúc này. Nội dung được giữ lại để bạn thử lại.");
      }
    } finally {
      sendingRef.current = false;
      if (active.current) setIsSending(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[aria-modal="true"]')) onToggle(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onToggle]);

  return (
    <div className={`chatbot-container ${isOpen ? "open" : ""}`}>
      {isOpen && (
        <section className="chat-window" aria-label="Trợ lý tư vấn sản phẩm">
          <header className="chat-header">
            <h3>Trợ lý sản phẩm</h3>
            <button
              type="button"
              className="close-button"
              aria-label="Đóng trợ lý"
              onClick={() => onToggle(false)}
            >
              <FaTimes />
            </button>
          </header>
          <div className="chat-messages" aria-live="polite">
            {messages.length === 0 && !isSending && !errorMessage && (
              <p className="chat-empty-hint">
                Nhập nhu cầu hoặc tầm giá để tìm sản phẩm tại {name}.
              </p>
            )}
            {messages.map((message) => (
              <div key={message.id}>
                <div
                  className={`message ${
                    message.sender === "user" ? "user-message" : "bot-message"
                  }`}
                >
                  {message.text}
                </div>
                {message.products && message.products.length > 0 && (
                  <div className="products-container">
                    <h4>Gợi ý phù hợp</h4>
                    <div className="products-grid">
                      {message.products.map((product) => (
                        <article key={product.id} className="product-card">
                          <a href={shopPath(`/product/${product.id}`)}>
                            {product.imageUrl ? (
                              <img
                                width="80" height="80" loading="lazy"
                                src={product.imageUrl}
                                alt={product.name}
                                className="product-image"
                              />
                            ) : (
                              <span className="product-image" role="img" aria-label={product.name} style={{ alignItems: "center", display: "flex", justifyContent: "center" }}><FaRobot aria-hidden="true" /></span>
                            )}
                          </a>
                          <h5>{product.name}</h5>
                          {product.price !== null && (
                            <p className="product-price">
                              {product.price} VNĐ
                            </p>
                          )}
                          {product.description && (
                            <p className="product-description">{product.description}</p>
                          )}
                        </article>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
            {isSending && <div className="message bot-message">Đang tìm sản phẩm phù hợp…</div>}
            {errorMessage && <p className="chat-error" role="alert">{errorMessage}</p>}
          </div>
          <form onSubmit={handleSendMessage} className="chat-input-form">
            <input
              ref={inputRef}
              type="text"
              value={inputMessage}
              onChange={(event) => setInputMessage(event.target.value)}
              aria-label="Nội dung cần tư vấn"
              placeholder="Ví dụ: tìm sản phẩm dưới 300.000đ"
              className="chat-input"
              disabled={isSending}
              maxLength={2_000}
            />
            <button type="submit" className="send-button" disabled={isSending}>
              Gửi
            </button>
          </form>
        </section>
      )}
      <button
        ref={toggleRef}
        type="button"
        className="chat-icon"
        aria-label={isOpen ? "Đóng trợ lý sản phẩm" : "Mở trợ lý sản phẩm"}
        aria-expanded={isOpen}
        onClick={isOpen ? () => onToggle(false) : onOpen}
      >
        <FaRobot />
      </button>
    </div>
  );
};

export default Bot;
