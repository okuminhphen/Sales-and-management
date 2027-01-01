import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { FeedbackState } from "../components/ui";
import AdminLayout from "../layouts/AdminLayout";
import AuthLayout from "../layouts/AuthLayout";
import ClosedShopLayout from "../layouts/ClosedShopLayout";
import MainLayout from "../layouts/MainLayout";
import PrivateRoutes from "./PrivateRoutes";
import RouteErrorBoundary from "./RouteErrorBoundary";
import { ADMIN_ROLES } from "../config/adminRoles";
import { managedStoreId } from "../config/shop";
import { useShop } from "../providers/ShopProvider";
import { storeStudioEnabled } from "../services/storeStudio";

const Login = lazy(() => import("../components/Login/Login"));
const Register = lazy(() => import("../components/Register/Register"));
const Home = lazy(() => import("../components/Home/Home"));
const ProductsPage = lazy(() => import("../components/ProductsPage/ProductsPage"));
const ProductDetails = lazy(() => import("../components/ProductDetails/ProductDetails"));
const Cart = lazy(() => import("../components/Cart/Cart"));
const FavoritesPage = lazy(() => import("../pages/FavoritesPage/FavoritesPage"));
const AdminPage = lazy(() => import("../pages/AdminPage/AdminPage"));
const PaymentPage = lazy(() => import("../components/PaymentPage/PaymentPage"));
const PaymentStatus = lazy(() => import("../components/PaymentStatusPage/PaymentStatus"));
const OrdersPage = lazy(() => import("../components/OrdersPage/OrdersPage"));
const OrderDetailsPage = lazy(() => import("../components/OrderDetailsPage/OrderDetailsPage"));
const AccountPage = lazy(() => import("../pages/AccountPage/AccountPage"));
const AdminLoginPage = lazy(() => import("../pages/AdminLoginPage/AdminLoginPage"));
const AboutPage = lazy(() => import("../pages/AboutPage/AboutPage"));
const ContactPage = lazy(() => import("../pages/ContactPage/ContactPage"));
const NotFoundPage = lazy(() => import("../pages/NotFoundPage/NotFoundPage"));
const ClosedShopPage = lazy(() => import("../pages/ClosedShopPage/ClosedShopPage"));
const StoreStudio = lazy(() => import("../pages/StoreStudio/StoreStudio"));

const StorePage = ({ children, trackVisit = true }: { children: ReactNode; trackVisit?: boolean }) => (
  <MainLayout trackVisit={trackVisit}>{children}</MainLayout>
);

/** All that is left of a shop that closed. */
const ClosedShopRoutes = () => (
  <Routes>
    <Route path="/login" element={<AuthLayout><Login /></AuthLayout>} />
    <Route element={<ClosedShopLayout />}>
      <Route element={<PrivateRoutes />}>
        <Route path="/orders/user/:userId" element={<OrdersPage />} />
        <Route path="/orders/details/:orderId" element={<OrderDetailsPage />} />
        <Route path="/payment-status" element={<PaymentStatus />} />
      </Route>
      <Route path="*" element={<ClosedShopPage />} />
    </Route>
  </Routes>
);

const AppRoutes = () => {
  // The studio and the story of happyshop have no address inside another shop.
  const { isHappyshop, preview, closed } = useShop();
  return (
    <RouteErrorBoundary>
      <Suspense fallback={<FeedbackState state="loading" title="Đang tải giao diện" message="Trang bạn chọn đang được chuẩn bị." />}>
        {closed ? <ClosedShopRoutes /> : <Routes>
          {(isHappyshop || managedStoreId !== null) && <>
            <Route path="/admin" element={<AdminLayout allowedRoles={ADMIN_ROLES}><AdminPage /></AdminLayout>} />
            <Route path="/admin/login" element={<AuthLayout><AdminLoginPage /></AuthLayout>} />
            <Route path="/admin/products" element={<AdminLayout allowedRoles={ADMIN_ROLES}><Navigate replace to="/admin?tab=products" /></AdminLayout>} />
            <Route path="/admin/stock-request" element={<AdminLayout allowedRoles={ADMIN_ROLES}><Navigate replace to="/admin?tab=stock-request" /></AdminLayout>} />
          </>}
          {isHappyshop && <>
            <Route path="/about" element={<StorePage><AboutPage /></StorePage>} />
            <Route path="/contact" element={<StorePage><ContactPage /></StorePage>} />
          </>}

          {managedStoreId !== null ? <Route path="*" element={<Navigate replace to="/admin" />} /> : <>
            <Route path="/" element={<StorePage><Home /></StorePage>} />
            <Route path="/products" element={<StorePage><ProductsPage /></StorePage>} />
            <Route path="/product/:id" element={<StorePage><ProductDetails /></StorePage>} />
            {preview && <Route path="*" element={<Navigate replace to="/" />} />}
          </>}
          {managedStoreId === null && !preview && <>
            <Route path="/login" element={<AuthLayout><Login /></AuthLayout>} />
            <Route path="/register" element={<AuthLayout><Register /></AuthLayout>} />

            <Route path="/cart" element={<StorePage><Cart /></StorePage>} />

            <Route element={<PrivateRoutes />}>
              {isHappyshop && storeStudioEnabled && <Route path="/studio/:storeId?" element={<StoreStudio />} />}
              <Route path="/favorites" element={<StorePage><FavoritesPage /></StorePage>} />
              <Route path="/payment" element={<StorePage><PaymentPage /></StorePage>} />
              <Route path="/orders/user/:userId" element={<StorePage><OrdersPage /></StorePage>} />
              <Route path="/orders/details/:orderId" element={<StorePage><OrderDetailsPage /></StorePage>} />
              <Route path="/payment-status" element={<PaymentStatus />} />
              <Route path="/user-account/:userId" element={<StorePage><AccountPage /></StorePage>} />
            </Route>

            <Route path="*" element={<StorePage trackVisit={false}><NotFoundPage /></StorePage>} />
          </>}
        </Routes>}
      </Suspense>
    </RouteErrorBoundary>
  );
};

export default AppRoutes;
