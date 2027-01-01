import { apiMessage } from "../../utils/apiMessage";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { deleteItemInCart, setCartLine } from "../../services/cartService";
import {
  addToLocalStorageCart,
  clearLocalStorageCart,
  getLocalStorageCart,
  removeFromLocalStorageCart,
  updateLocalStorageCartItem,
  type CartImage,
  type CartItem,
  type NewCartItem,
} from "../../utils/localStorageCart";
import type { UserSession } from "../../types/auth";
import { readCompleteCart } from "../../services/cartRead";
import { parseV2EntityId } from "../../services/database-v2.contract";
import { addToCustomerCart, reconcileCartAdds, cartSessionGuard, responseStatus, runCartOperation } from "../../services/cartOperations";
import { cartTotal } from "../../utils/cartMoney";

interface CartState {
  cartItems: CartItem[];
  totalQuantity: number;
  totalPrice: number;
  exactTotalPrice: string;
  status: "idle" | "loading" | "ready" | "error";
  pendingRequests: string[];
  error: string | null;
}

interface CartThunkState {
  user: { currentUser: UserSession | null };
  cart: CartState;
}

interface CartThunkConfig {
  state: CartThunkState;
  rejectValue: string;
}

const parseImages = (images: CartItem["images"]): CartImage[] => {
  if (Array.isArray(images)) return [...images];
  if (typeof images !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(images);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is CartImage =>
        typeof item === "string" || (typeof item === "object" && item !== null && typeof item.url === "string"),
      )
      : [images];
  } catch {
    return [images];
  }
};

const v2UserId = (session: UserSession | null): string | undefined =>
  parseV2EntityId(session?.userId) ?? undefined;

const normalizeCart = (items: CartItem[]): CartItem[] =>
  items.map((item) => ({ ...item, images: parseImages(item.images) }));

const replaceCart = (state: CartState, items: CartItem[]): void => {
  state.cartItems = normalizeCart(items);
  state.totalQuantity = state.cartItems.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );
  state.exactTotalPrice = cartTotal(state.cartItems);
  // Retained for compatibility; display and checkout use exact decimal values.
  state.totalPrice = Number(state.exactTotalPrice);
  state.error = null;
};

const loadCart = async (userId: string | undefined): Promise<CartItem[]> => {
  if (!userId) return getLocalStorageCart();
  const items = await readCompleteCart(userId);
  return items.map((item) => ({
    ...item,
    images: [...item.images],
  }));
};

export const fetchCart = createAsyncThunk<CartItem[], void, CartThunkConfig>(
  "cart/fetchCart",
  async (_, { getState, rejectWithValue }) => {
    try {
      const userId = v2UserId(getState().user.currentUser); const assertOwner = cartSessionGuard();
      return await runCartOperation(async () => {
        assertOwner();
        const rows = await loadCart(userId);
        assertOwner();
        if (userId) reconcileCartAdds(userId, rows);
        return rows;
      });
    } catch {
      return rejectWithValue("Lỗi khi lấy giỏ hàng!");
    }
  },
);

export const addToCartAsync = createAsyncThunk<
  CartItem[],
  NewCartItem,
  CartThunkConfig
>("cart/addToCart", async (cartItem, { getState, rejectWithValue }) => {
  try {
    const userId = v2UserId(getState().user.currentUser);
    const assertOwner = cartSessionGuard();
    return await runCartOperation(async () => { assertOwner();
      if (!userId) return addToLocalStorageCart(cartItem);
      return addToCustomerCart(userId, cartItem, assertOwner);
    });
  } catch (error) {
    return rejectWithValue(apiMessage(error instanceof Error ? error.message : null, "Lỗi khi thêm vào giỏ hàng!"));
  }
});

export const updateCartItemQuantityAsync = createAsyncThunk<
  CartItem[],
  { cartItemId: string; quantity: number },
  CartThunkConfig
>(
  "cart/updateQuantity",
  async ({ cartItemId, quantity }, { dispatch, getState, rejectWithValue }) => {
    try {
      const line = getState().cart.cartItems.find(({ id }) => id === cartItemId);
      const userId = v2UserId(getState().user.currentUser);
      const assertOwner = cartSessionGuard();
      return await runCartOperation(async () => { assertOwner();
        if (!userId) return updateLocalStorageCartItem(cartItemId, quantity);
        if (!line) throw new Error("Unknown cart line");
        await setCartLine({ variantId: line.productVariantId, quantity, from: line.quantity }); assertOwner();
        const rows = await loadCart(userId); assertOwner(); return rows;
      });
    } catch (error) {
      const status = responseStatus(error);
      if (status === 409) {
        await dispatch(fetchCart());
        return rejectWithValue("Giỏ hàng đã được đổi ở nơi khác. Đây là số lượng mới nhất, hãy kiểm tra rồi đổi lại nếu cần.");
      }
      return rejectWithValue(status === 404 ? "Sản phẩm này đã ngừng bán. Hãy xóa khỏi giỏ để tiếp tục." : "Chưa cập nhật được số lượng. Vui lòng thử lại.");
    }
  },
);

export const removeCartItemAsync = createAsyncThunk<
  CartItem[],
  string,
  CartThunkConfig
>("cart/removeCartItem", async (itemId, { getState, rejectWithValue }) => {
  try {
    const userId = v2UserId(getState().user.currentUser);
    const assertOwner = cartSessionGuard();
    return await runCartOperation(async () => { assertOwner();
      if (!userId) return removeFromLocalStorageCart(itemId);
      const response = await deleteItemInCart(itemId); assertOwner();
      if (Number(response.data.EC) !== 0) throw new Error("Không thể xóa sản phẩm khỏi giỏ hàng.");
      const rows = await loadCart(userId); assertOwner(); return rows;
    });
  } catch {
    return rejectWithValue("Lỗi khi xóa sản phẩm khỏi giỏ hàng!");
  }
});

const initialState: CartState = {
  cartItems: [],
  totalQuantity: 0,
  totalPrice: 0,
  exactTotalPrice: "0.0000",
  status: "idle",
  pendingRequests: [],
  error: null,
};

const cartSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    clearCart: (state) => {
      replaceCart(state, []);
      state.status = "ready";
      clearLocalStorageCart();
    },
    loadLocalStorageCart: (state) => {
      replaceCart(state, getLocalStorageCart());
      state.status = "ready";
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCart.fulfilled, (state, action) => {
        replaceCart(state, action.payload);
      })
      .addCase(addToCartAsync.fulfilled, (state, action) => {
        replaceCart(state, action.payload);
      })
      .addCase(updateCartItemQuantityAsync.fulfilled, (state, action) => {
        replaceCart(state, action.payload);
      })
      .addCase(removeCartItemAsync.fulfilled, (state, action) => {
        replaceCart(state, action.payload);
      })
      .addMatcher(
        (action): action is { type: string; meta: { requestId: string } } => action.type.startsWith("cart/") && action.type.endsWith("/pending"),
        (state, action) => { state.pendingRequests.push(action.meta.requestId); state.status = "loading"; state.error = null; },
      )
      .addMatcher(
        (action): action is { type: string; meta: { requestId: string } } => action.type.startsWith("cart/") && /\/(fulfilled|rejected)$/.test(action.type),
        (state, action) => { state.pendingRequests = state.pendingRequests.filter(id => id !== action.meta.requestId); state.status = state.pendingRequests.length ? "loading" : action.type.endsWith("/rejected") ? "error" : "ready"; },
      )
      .addMatcher(
        (action): action is { type: string; payload?: string } =>
          action.type.startsWith("cart/") && action.type.endsWith("/rejected"),
        (state, action) => {
          state.error = action.payload ?? "Thao tác giỏ hàng thất bại";
        },
      );
  },
});

export const { clearCart, loadLocalStorageCart } = cartSlice.actions;
export default cartSlice.reducer;
