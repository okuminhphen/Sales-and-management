import { combineReducers, configureStore, type Middleware, type UnknownAction } from "@reduxjs/toolkit";
import { forgetSession } from "../config/shop";
import productReducer from "./slices/productSlice";
import cartReducer from "./slices/cartSlice"; // Nếu bạn có giỏ hàng
import userReducer, { logout } from "./slices/userSlice";
import orderReducer from "./slices/orderSlice";
import branchReducer from "./slices/branchSlice";
import adminReducer, { logoutAdmin } from "./slices/adminSlice";
import sizeReducer from "./slices/sizeSlice";
import inventoryReducer from "./slices/inventorySlice";
import employeeReducer from "./slices/employeeSlice";
import stockRequestReducer from "./slices/stockRequestSlice";
import transferReceiptReducer from "./slices/transferReceiptSlice";

const reducers = combineReducers({
    product: productReducer,
    cart: cartReducer, // Thêm nếu có giỏ hàng
    user: userReducer,
    orders: orderReducer,
    branch: branchReducer,
    admin: adminReducer,
    size: sizeReducer,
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
  const result = next(input);
  if (token) {
    forgetSession(token);
    if (getState().admin.token === token) dispatch(logoutAdmin());
    if (getState().user.currentUser?.token === token) dispatch(logout());
  }
  return result;
};
const store = configureStore({
  reducer,
  middleware: getDefaultMiddleware => getDefaultMiddleware().concat(signOut, sessionGuard),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;
