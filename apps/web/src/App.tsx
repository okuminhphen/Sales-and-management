import { sessionId } from "./config/session";
import { BrowserRouter as Router, useLocation } from "react-router-dom";
import { ToastContainer, Bounce, toast } from "react-toastify";
import { useState, useEffect, useRef } from "react";
import Bot from "./components/ChatBot/Bot";
import ChatRealTime from "./components/ChatRealTime/ChatRealTime";
import AppRoutes from "./routes/AppRoutes";
import { loadLocalStorageCart, fetchCart } from "./store/slices/cartSlice";
import { useAppDispatch, useAppSelector } from "./store/hooks";
import { managedStoreId, shopBase } from "./config/shop";
import { ShopProvider, useShop } from "./providers/ShopProvider";
import { RouteScopedRecaptchaProvider } from "./providers/RouteScopedRecaptchaProvider";
import "./index.css";
import "./styles/index.scss";
import { logout } from "./store/slices/userSlice";
import { logoutAdmin } from "./store/slices/adminSlice";

const AppContent = () => {
  const [openWidget, setOpenWidget] = useState<"bot" | "chat" | null>(null);
  const location = useLocation();
  const { preview, closed } = useShop();
  const dispatch = useAppDispatch();
  const userId = useAppSelector((state) => state.user.currentUser?.userId);
  const customerSid = useAppSelector((state) => sessionId(state.user.currentUser?.token));
  const sessionEpoch = useAppSelector((state) => state.user.sessionEpoch);
  const adminId = useAppSelector((state) => state.admin.adminInfo?.accountId);
  // Keep the key opaque and stable across profile edits, but reset private local
  // state for a new login, including a replacement session for the same account.
  const customerSession = useRef({ userId, sid: customerSid, sessionEpoch, epoch: 0 });
  if (customerSession.current.userId !== userId || customerSession.current.sid !== customerSid
      || customerSession.current.sessionEpoch !== sessionEpoch) {
    customerSession.current = { userId, sid: customerSid, sessionEpoch, epoch: customerSession.current.epoch + 1 };
  }
  const customerEpoch = customerSession.current.epoch;
  useEffect(() => { setOpenWidget(null); }, [userId, customerSid]);
  useEffect(() => {
    const expire = (event: Event) => {
      const scope = (event as CustomEvent<{ scope: string }>).detail?.scope;
      if (scope === "customer") { dispatch(logout()); setOpenWidget(null); }
      if (scope === "admin") dispatch(logoutAdmin("Phiên đã kết thúc hoặc quyền của bạn đã thay đổi. Hãy đăng nhập lại."));
    };
    const unavailable = (event: Event) => toast.error((event as CustomEvent<string>).detail, { toastId: "session-unavailable" });
    window.addEventListener("sales:session-expired", expire);
    window.addEventListener("sales:renewal-unavailable", unavailable);
    return () => {
      window.removeEventListener("sales:session-expired", expire);
      window.removeEventListener("sales:renewal-unavailable", unavailable);
    };
  }, [dispatch]);

  const authHiddenPaths = ["/login", "/register", "/admin/login"];
  const isAdminRoute = location.pathname.startsWith("/admin");
  const isStoreStudio = location.pathname === "/studio" || location.pathname.startsWith("/studio/");
  const hideChatOnThisPage =
    isAdminRoute || isStoreStudio || authHiddenPaths.includes(location.pathname);

  const showChatWidget = !hideChatOnThisPage && !preview && !closed;

  // Load cart on app initialization
  useEffect(() => {
    if (isStoreStudio || isAdminRoute || managedStoreId !== null || preview || closed) return;
    if (userId) {
      // If user is logged in, fetch from API
      dispatch(fetchCart());
    } else {
      // If user is not logged in, load from localStorage
      dispatch(loadLocalStorageCart());
    }
  }, [dispatch, userId, isStoreStudio, isAdminRoute, preview, closed]);

  return (
    <>
      <RouteScopedRecaptchaProvider>
        {/* Keep the login submit guard alive while authentication and guest-cart merge settle. */}
        <AppRoutes key={location.pathname === "/login" ? "customer-login" : `${customerEpoch}:${adminId ?? "guest"}`} />
      </RouteScopedRecaptchaProvider>
      <ToastContainer
        position="bottom-center"
        autoClose={5000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick={false}
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="light"
        transition={Bounce}
      />
      {showChatWidget && (
        <Bot
          key={`bot:${customerEpoch}`}
          isOpen={openWidget === "bot"}
          onToggle={(open: boolean) => setOpenWidget(open ? "bot" : null)}
          onOpen={() => setOpenWidget("bot")}
        />
      )}
      {showChatWidget && (
        <ChatRealTime
          key={`chat:${customerEpoch}`}
          isOpen={openWidget === "chat"}
          onToggle={(open: boolean) => setOpenWidget(open ? "chat" : null)}
          onOpen={() => setOpenWidget("chat")}
        />
      )}
    </>
  );
};

function App() {
  return (
    <ShopProvider>
      <Router basename={shopBase}>
        <AppContent />
      </Router>
    </ShopProvider>
  );
}

export default App;
