import { combineReducers, configureStore, type Middleware, type UnknownAction } from "@reduxjs/toolkit";
import { forgetSession, shopKey } from "../config/shop";
import { sameLogin, renewable } from "../config/session";
import { adminApi } from "../middlewares/axiosConfig";
import cartReducer from "./slices/cartSlice"; // Nếu bạn có giỏ hàng
import userReducer, { logout } from "./slices/userSlice";
import orderReducer from "./slices/orderSlice";
import branchReducer from "./slices/branchSlice";
import adminReducer, { logoutAdmin } from "./slices/adminSlice";
import inventoryReducer from "./slices/inventorySlice";
import employeeReducer from "./slices/employeeSlice";
import stockRequestReducer from "./slices/stockRequestSlice";
import transferReceiptReducer from "./slices/transferReceiptSlice";

const reducers = combineReducers({
    cart: cartReducer, // Thêm nếu có giỏ hàng
    user: userReducer,
    orders: orderReducer,
    branch: branchReducer,
    admin: adminReducer,
    inventory: inventoryReducer,
    employee: employeeReducer,
    stockRequest: stockRequestReducer,
    transferReceipt: transferReceiptReducer,
});
type State = ReturnType<typeof reducers>;
const customerBoundary = new Set(["user/logout", "user/setUser", "user/login/fulfilled"]);
const adminBoundary = new Set(["admin/logoutAdmin", "admin/login/fulfilled"]);
const resetAction = { type: "session/reset" };
const reducer = (state: State | undefined, action: UnknownAction): State => {
  if (state && action.type === "session/renewed" && typeof action.payload === "string") {
    const token = action.payload;
    const { user, admin } = state;
    if (user.currentUser && sameLogin(user.currentUser.token, token)) {
      state = { ...state, user: { ...user, currentUser: { ...user.currentUser, token } } };
    }
    if (admin.adminInfo && sameLogin(admin.token, token)) {
      state = { ...state, admin: { ...admin, token, adminInfo: { ...admin.adminInfo, token } } };
    }
  }
  if (state && customerBoundary.has(action.type)) {
    state = { ...state, cart: cartReducer(undefined, resetAction), orders: orderReducer(undefined, resetAction) };
  }
  if (state && adminBoundary.has(action.type)) {
    state = { ...state, orders: orderReducer(undefined, resetAction), branch: branchReducer(undefined, resetAction),
      inventory: inventoryReducer(undefined, resetAction), employee: employeeReducer(undefined, resetAction),
      stockRequest: stockRequestReducer(undefined, resetAction), transferReceipt: transferReceiptReducer(undefined, resetAction) };
  }
  return reducers(state, action);
};

// A response belongs to the session that started it, including after logout + login to the same account.
const sessionGuard: Middleware<{}, State> = () => {
  let customerEpoch = 0;
  let adminEpoch = 0;
  const pending = new Map<string, { scope: "customer" | "admin" | "both"; customer: number; admin: number }>();
  return next => input => {
    const action = input as UnknownAction & { meta?: { requestId?: string; requestStatus?: string } };
    const requestId = action.meta?.requestId;
    if (requestId && action.meta?.requestStatus === "pending") {
      const scope = /^(cart\/|user\/(update|updatePassword)\/|order\/(fetchOrdersUser|createOrder)\/)/.test(action.type)
        ? "customer" : /^order\/fetchOrderDetail\//.test(action.type) ? "both"
        : /^(inventory|employee|stockRequest|transferReceipt|branch|order)\//.test(action.type) ? "admin" : null;
      if (scope) pending.set(requestId, { scope, customer: customerEpoch, admin: adminEpoch });
    } else if (requestId && pending.has(requestId)) {
      const owner = pending.get(requestId)!;
      pending.delete(requestId);
      if ((owner.scope !== "admin" && owner.customer !== customerEpoch)
        || (owner.scope !== "customer" && owner.admin !== adminEpoch)) return input;
    }
    if (customerBoundary.has(action.type)) customerEpoch++;
    if (adminBoundary.has(action.type)) adminEpoch++;
    return next(input);
  };
};

// Shops opened from the list share one sign-in, so signing out anywhere ends it everywhere in this tab.
// A back office that closes for a reason closes alone, because the person may still run the other shops.
const signOut: Middleware<{}, State> = ({ dispatch, getState }) => next => input => {
  const { user, admin } = getState();
  const token = logout.match(input) ? user.currentUser?.token
    : logoutAdmin.match(input) && input.payload === undefined ? admin.token : null;
  // Expiry already removed this shop's key. Only explicit sign-out closes sibling copies.
  const explicit = token && sameLogin(sessionStorage.getItem(shopKey(logout.match(input) ? "token" : "adminToken")), token);
  if (explicit && logoutAdmin.match(input) && renewable(token)) {
    void adminApi.post("/logout").catch(() => { /* Local sign-out must work offline. */ });
  }
  const result = next(input);
  if (token && explicit) {
    forgetSession(token);
    if (sameLogin(getState().admin.token, token)) dispatch(logoutAdmin());
    if (sameLogin(getState().user.currentUser?.token, token)) dispatch(logout());
  }
  return result;
};
const store = configureStore({
  reducer,
  middleware: getDefaultMiddleware => getDefaultMiddleware().concat(signOut, sessionGuard),
});

window.addEventListener("sales:session-renewed", event => {
  store.dispatch({ type: "session/renewed", payload: (event as CustomEvent<string>).detail });
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;
