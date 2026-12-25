import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { isAxiosError } from "axios";
import {
  fetchAllOrders,
  fetchOrdersByBranch,
  getOrder,
  getOrdersByUserId,
  takeOrderStep,
  type OrderStep,
} from "../../services/orderService";
import { isAdminRole, isShopWideRole } from "../../config/adminRoles";
import type { UserSession } from "../../types/auth";
import type { ApiEnvelope, EntityId } from "../../types/http";
import type {
  FetchOrdersInput,
  OrderDto,
} from "../../types/order";

interface OrderState {
  orders: OrderDto[];
  status: "idle" | "loading" | "succeeded" | "failed";
  error: string | null;
  listRequestId: string | null;
  detailRequestId: string | null;
  branchScope: string | null;
  cacheScope: "customer" | "admin" | null;
}

interface OrderThunkState {
  user: { currentUser: UserSession | null };
}

interface OrderThunkConfig {
  state: OrderThunkState;
  rejectValue: string;
}

const apiErrorMessage = (error: unknown, fallback: string): string => {
  if (!isAxiosError<ApiEnvelope<unknown>>(error)) return fallback;
  return error.response?.data?.EM || fallback;
};

export const fetchOrdersThunk = createAsyncThunk<
  OrderDto[],
  FetchOrdersInput,
  OrderThunkConfig
>("order/fetchOrders", async ({ role, branchId }, { rejectWithValue }) => {
  try {
    if (!isAdminRole(role)) {
      return rejectWithValue("Role không hợp lệ!");
    }
    if (!isShopWideRole(role) && !branchId) {
      return rejectWithValue("Không xác định được chi nhánh!");
    }

    const response =
      isShopWideRole(role)
        ? await fetchAllOrders()
        : await fetchOrdersByBranch(branchId as string);
    if (Number(response.data.EC) !== 0) {
      return rejectWithValue(response.data.EM);
    }
    return response.data.DT;
  } catch (error) {
    return rejectWithValue(apiErrorMessage(error, "Lỗi khi lấy đơn hàng!"));
  }
});

/** `code` says why the server refused. Without a code nobody knows whether the step was taken. */
export const takeOrderStepThunk = createAsyncThunk<
  OrderDto,
  { orderId: EntityId; step: OrderStep },
  { rejectValue: { code?: string } }
>("order/takeStep", async ({ orderId, step }, { rejectWithValue }) => {
  try {
    return (await takeOrderStep(orderId, step)).data.DT;
  } catch (error) {
    return rejectWithValue({ code: isAxiosError<{ error?: { code?: string } }>(error) ? error.response?.data?.error?.code : undefined });
  }
});

export const fetchOrdersUserThunk = createAsyncThunk<
  OrderDto[],
  void,
  OrderThunkConfig
>("order/fetchOrdersUser", async (_, { getState, rejectWithValue }) => {
  try {
    const userId = getState().user.currentUser?.userId;
    if (!userId) return rejectWithValue("Người dùng chưa đăng nhập!");
    const response = await getOrdersByUserId(userId);
    if (Number(response.data.EC) !== 0 || !Array.isArray(response.data.DT)) {
      return rejectWithValue(response.data.EM || "Dữ liệu đơn hàng không hợp lệ");
    }
    return response.data.DT;
  } catch (error) {
    return rejectWithValue(
      apiErrorMessage(error, "Lỗi khi lấy danh sách đơn hàng!"),
    );
  }
});

export const fetchOrderDetailThunk = createAsyncThunk<
  OrderDto,
  EntityId,
  OrderThunkConfig
>("order/fetchOrderDetail", async (orderId, { rejectWithValue }) => {
  try {
    const response = await getOrder(orderId);
    if (Number(response.data.EC) !== 0) {
      return rejectWithValue(response.data.EM || "Không thể lấy chi tiết đơn hàng!");
    }
    return response.data.DT;
  } catch (error) {
    return rejectWithValue(apiErrorMessage(error, "Lỗi khi lấy chi tiết đơn hàng!"));
  }
});

const initialState: OrderState = {
  orders: [],
  status: "idle",
  error: null,
  listRequestId: null,
  detailRequestId: null,
  branchScope: null,
  cacheScope: null,
};

const upsertOrder = (state: OrderState, updatedOrder: OrderDto): void => {
  if (state.branchScope && state.branchScope !== updatedOrder.branchId) return;
  const index = state.orders.findIndex((order) => order.id === updatedOrder.id);
  if (index === -1) state.orders.push(updatedOrder);
  else state.orders[index] = updatedOrder;
};

const orderSlice = createSlice({
  name: "orders",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchOrdersThunk.pending, (state, action) => {
        state.detailRequestId = null;
        state.listRequestId = action.meta.requestId;
        const branchScope = isShopWideRole(action.meta.arg.role) ? null : action.meta.arg.branchId ?? null;
        if (state.cacheScope !== "admin" || state.branchScope !== branchScope) state.orders = [];
        state.cacheScope = "admin";
        state.branchScope = branchScope;
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchOrdersThunk.fulfilled, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "succeeded";
        state.orders = action.payload;
      })
      .addCase(fetchOrdersThunk.rejected, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "failed";
        state.error = action.payload ?? "Lỗi khi lấy đơn hàng";
      })
      .addCase(fetchOrdersUserThunk.pending, (state, action) => {
        state.detailRequestId = null;
        if (state.cacheScope === "admin") state.orders = [];
        state.cacheScope = "customer";
        state.listRequestId = action.meta.requestId;
        state.branchScope = null;
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchOrdersUserThunk.fulfilled, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "succeeded";
        state.orders = action.payload;
      })
      .addCase(fetchOrdersUserThunk.rejected, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "failed";
        state.error = action.payload ?? "Lỗi khi lấy đơn hàng";
      })
      .addCase(fetchOrderDetailThunk.pending, (state, action) => {
        state.listRequestId = null;
        if (state.cacheScope === "admin") state.orders = [];
        state.cacheScope = "customer";
        state.branchScope = null;
        state.detailRequestId = action.meta.requestId;
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchOrderDetailThunk.fulfilled, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        state.status = "succeeded";
        upsertOrder(state, action.payload);
      })
      .addCase(fetchOrderDetailThunk.rejected, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        state.status = "failed";
        state.error = action.payload ?? "Lỗi khi lấy chi tiết đơn hàng";
      })
      .addCase(takeOrderStepThunk.pending, (state) => {
        if (state.cacheScope === "customer") {
          state.orders = [];
          state.listRequestId = null; state.detailRequestId = null;
        }
        state.cacheScope = "admin";
      })
      .addCase(takeOrderStepThunk.fulfilled, (state, action) => {
        if (state.cacheScope !== "admin") return;
        state.listRequestId = null; state.detailRequestId = null; state.status = "succeeded";
        upsertOrder(state, action.payload);
        state.error = null;
      });
  },
});

export default orderSlice.reducer;
